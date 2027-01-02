import Foundation
import CoreLocation
import CoreMotion
import Combine

enum RecordingState: Equatable {
    case idle
    case recording
    case paused
}

/// Manages CoreLocation GPS/heading + CMAltimeter barometer updates and dual-mode track recording.
@MainActor
final class LocationRecordingManager: NSObject, ObservableObject, CLLocationManagerDelegate {
    @Published private(set) var authorizationStatus: CLAuthorizationStatus = .notDetermined
    @Published private(set) var userLocation: BridgeLocationPayload?
    /// When `userLocation` was measured.
    private(set) var userLocationAt = Date.distantPast
    @Published private(set) var recordingState: RecordingState = .idle
    @Published private(set) var activeTrack: TrackRecord?
    @Published private(set) var livePointCount: Int = 0
    @Published private(set) var liveDistanceM: Double = 0
    @Published private(set) var liveSpeedKmh: Double = 0
    @Published private(set) var liveElevationM: Double?
    @Published private(set) var liveElapsedSec: Int64 = 0
    /// Counted again every `LiveDayCounter.intervalMs`; stays empty for a hike.
    @Published private(set) var liveTotals = LiveDayTotals()

    private let locationManager = CLLocationManager()
    private let altimeter = CMAltimeter()
    private let motion = MotionRecorder()
    /// Turns are only for skiing, and not in battery saver mode.
    private var recordsMotion = false
    private let database: SkiResortDatabase
    private let packRepository: PackRepository

    private var lastBaroRelEleM: Double?
    private var lastHeadingDeg: Double?
    private var lastRecordedLocation: CLLocation?
    private var pendingBreakFlag = false
    private var recordingTimer: Timer?
    private var seqCounter = 0
    private var isTeamSharing = false
    private var powerMode = RecordingPowerMode.standard
    private var forgotten: ForgottenRecording?
    private var clock: RecordingClock?
    private var counter: LiveDayCounter?
    /// The recording should be ended, because the person seems to have forgotten it.
    var onForgotten: (() -> Void)?
    /// With battery saver iOS says nothing while the phone stays in place. After this long it is asked
    /// again, so that teammates do not take someone who stands still for someone without a connection.
    private static let quietTooLong: TimeInterval = 45
    private var isFamilySharing = false

    /// From here the recorded time counts up to now: the start, moved on by every pause. Nil while paused.
    var runningSince: Date? { clock?.runningSince }

    init(database: SkiResortDatabase = .shared, packRepository: PackRepository = .shared) {
        self.database = database
        self.packRepository = packRepository
        super.init()
        locationManager.delegate = self
        locationManager.activityType = .fitness
        locationManager.pausesLocationUpdatesAutomatically = false
        locationManager.distanceFilter = kCLDistanceFilterNone
        authorizationStatus = locationManager.authorizationStatus
    }

    func requestLocationPermission() {
        switch locationManager.authorizationStatus {
        case .notDetermined:
            locationManager.requestWhenInUseAuthorization()
        case .authorizedWhenInUse:
            locationManager.startUpdatingLocation()
            locationManager.startUpdatingHeading()
        case .authorizedAlways:
            locationManager.startUpdatingLocation()
            locationManager.startUpdatingHeading()
        default:
            break
        }
    }

    func applyPowerMode(_ mode: RecordingPowerMode) {
        powerMode = mode
        switch mode {
        case .standard:
            locationManager.desiredAccuracy = kCLLocationAccuracyBest
            locationManager.distanceFilter = kCLDistanceFilterNone
        case .batterySaver:
            locationManager.desiredAccuracy = kCLLocationAccuracyNearestTenMeters
            locationManager.distanceFilter = 5.0
        }
    }

    /// Keeps location running with the screen off while the user shares it with their team.
    func setTeamSharing(_ on: Bool) {
        isTeamSharing = on
        if on { requestLocationPermission() }
        updateBackgroundUse(recording: recordingState != .idle)
    }

    /// The same while family can follow a safety watch.
    func setFamilySharing(_ on: Bool) {
        isFamilySharing = on
        if on { startLocationUpdates() }
        updateBackgroundUse(recording: recordingState != .idle)
    }

    private func updateBackgroundUse(recording: Bool) {
        let needed = recording || isTeamSharing || isFamilySharing
        locationManager.allowsBackgroundLocationUpdates = needed
        locationManager.showsBackgroundLocationIndicator = needed
        // Also someone who lies still must keep getting new positions, whatever a recording has set.
        if isFamilySharing || (isTeamSharing && !recording) { locationManager.distanceFilter = kCLDistanceFilterNone }
    }

    /// Whether a recording would get usable positions. Nil while the user has not been asked.
    /// With Precise Location off, iOS gives positions that are kilometres wide, and a recording drops those.
    static func canRecord(status: CLAuthorizationStatus, accuracy: CLAccuracyAuthorization) -> Bool? {
        switch status {
        case .notDetermined: return nil
        case .authorizedAlways, .authorizedWhenInUse: return accuracy == .fullAccuracy
        default: return false
        }
    }

    var canRecord: Bool? {
        Self.canRecord(status: locationManager.authorizationStatus, accuracy: locationManager.accuracyAuthorization)
    }

    func startLocationUpdates() {
        if authorizationStatus == .authorizedWhenInUse || authorizationStatus == .authorizedAlways {
            locationManager.startUpdatingLocation()
            locationManager.startUpdatingHeading()
        }
    }

    func startRecording(
        activityType: RecordingActivityType,
        resortId: String?,
        resortTitle: String?,
        powerMode: RecordingPowerMode
    ) {
        guard recordingState == .idle else { return }
        requestLocationPermission()
        if authorizationStatus == .authorizedWhenInUse {
            locationManager.requestAlwaysAuthorization()
        }
        applyPowerMode(powerMode)
        updateBackgroundUse(recording: true)
        locationManager.startUpdatingLocation()

        if CMAltimeter.isRelativeAltitudeAvailable() {
            altimeter.startRelativeAltitudeUpdates(to: .main) { [weak self] data, _ in
                if let rel = data?.relativeAltitude.doubleValue {
                    self?.lastBaroRelEleM = rel
                }
            }
        }

        let nowMs = Int64(Date().timeIntervalSince1970 * 1000)
        let formatter = DateFormatter()
        formatter.dateFormat = "yyyy-MM-dd HH:mm"
        let prefix = activityType == .ski ? "Ski" : "Hike"
        let title = resortTitle.map { "\(prefix) · \($0) · \(formatter.string(from: Date()))" }
            ?? "\(prefix) · \(formatter.string(from: Date()))"

        let track = TrackRecord(
            id: UUID().uuidString,
            title: title,
            activityType: activityType.rawValue,
            resortId: resortId,
            startTimeMs: nowMs,
            endTimeMs: nil,
            isRecording: true,
            pointCount: 0,
            totalDistanceM: 0,
            skiDescentDistanceM: 0,
            skiVerticalDropM: 0,
            skiRunCount: 0,
            liftAscentM: 0,
            walkAscentM: 0,
            hikeAscentM: 0,
            hikeDescentM: 0,
            durationSec: 0,
            movingSec: 0,
            maxSpeedKmh: 0,
            avgSpeedKmh: 0,
            minEleM: nil,
            maxEleM: nil,
            demCorrected: false
        )

        activeTrack = track
        clock = RecordingClock(startedAt: Date(timeIntervalSince1970: Double(nowMs) / 1000))
        recordingState = .recording
        recordsMotion = activityType == .ski && powerMode == .standard
        if recordsMotion { motion.start(trackId: track.id) }
        seqCounter = 0
        livePointCount = 0
        liveDistanceM = 0
        liveSpeedKmh = 0
        liveElapsedSec = 0
        liveTotals = LiveDayTotals()
        counter = activityType == .ski ? LiveDayCounter(track: track, repository: packRepository) : nil
        lastRecordedLocation = nil
        pendingBreakFlag = false
        forgotten = ForgottenRecording(startedAt: Date())

        Task {
            await database.upsertTrack(track)
        }

        recordingTimer?.invalidate()
        recordingTimer = Timer.scheduledTimer(withTimeInterval: 1.0, repeats: true) { [weak self] _ in
            Task { @MainActor in
                guard let self else { return }
                self.checkEverySecond()
                guard self.recordingState == .recording, let clock = self.clock else { return }
                self.liveElapsedSec = clock.elapsedSec(at: Date())
            }
        }
    }

    private func checkEverySecond() {
        guard recordingState != .idle else { return }
        let now = Date()
        if forgotten?.isOver(at: now) == true {
            forgotten = nil
            onForgotten?()
        } else if isTeamSharing, powerMode == .batterySaver, now.timeIntervalSince(userLocationAt) > Self.quietTooLong {
            locationManager.distanceFilter = kCLDistanceFilterNone
        }
    }

    func pauseRecording() {
        guard recordingState == .recording else { return }
        let now = Date()
        clock?.pause(at: now)
        if let clock { liveElapsedSec = clock.elapsedSec(at: now) }
        recordingState = .paused
        forgotten?.paused(true, at: now)
        pendingBreakFlag = true
        motion.pause()
        // Everything skied up to the pause, not only up to the last count.
        if let counter { Task { show(await counter.count(), from: counter) } }
    }

    /// The counting takes a moment, and the recording may have ended meanwhile.
    private func show(_ totals: LiveDayTotals, from source: LiveDayCounter) {
        if counter === source { liveTotals = totals }
    }

    func resumeRecording() {
        guard recordingState == .paused else { return }
        let now = Date()
        clock?.resume(at: now)
        recordingState = .recording
        forgotten?.paused(false, at: now)
        pendingBreakFlag = true
        if recordsMotion, let track = activeTrack { motion.start(trackId: track.id) }
    }

    func stopRecording() async -> TrackRecord? {
        guard var track = activeTrack else { return nil }
        recordingState = .idle
        forgotten = nil
        clock = nil
        counter = nil
        recordingTimer?.invalidate()
        recordingTimer = nil
        altimeter.stopRelativeAltitudeUpdates()
        await motion.stop()
        updateBackgroundUse(recording: false)

        track.endTimeMs = Int64(Date().timeIntervalSince1970 * 1000)
        track.isRecording = false

        let points = await database.fetchPoints(trackId: track.id)
        let repository = packRepository
        let finished = track
        let computed = await Task.detached(priority: .userInitiated) {
            TrackAnalysisService.compute(track: finished, points: points, repository: repository)
        }.value

        await database.upsertTrack(computed.updatedTrack)
        await database.replaceSegments(trackId: track.id, segments: computed.segments)

        activeTrack = nil
        livePointCount = 0
        liveDistanceM = 0
        liveSpeedKmh = 0
        liveElapsedSec = 0
        liveTotals = LiveDayTotals()
        lastRecordedLocation = nil
        return computed.updatedTrack
    }

    // MARK: - CLLocationManagerDelegate

    nonisolated func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
        let status = manager.authorizationStatus
        Task { @MainActor in
            self.authorizationStatus = status
            if status == .authorizedWhenInUse || status == .authorizedAlways {
                self.locationManager.startUpdatingLocation()
                self.locationManager.startUpdatingHeading()
            }
        }
    }

    nonisolated func locationManager(_ manager: CLLocationManager, didUpdateHeading newHeading: CLHeading) {
        let heading = newHeading.trueHeading >= 0 ? newHeading.trueHeading : newHeading.magneticHeading
        guard heading >= 0 else { return }
        Task { @MainActor in
            self.lastHeadingDeg = heading
        }
    }

    nonisolated func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        guard let latest = locations.last else { return }
        Task { @MainActor in
            let ele = latest.verticalAccuracy >= 0 ? latest.altitude : nil
            let acc = latest.horizontalAccuracy >= 0 ? latest.horizontalAccuracy : nil
            self.userLocationAt = latest.timestamp
            self.userLocation = BridgeLocationPayload(
                lat: latest.coordinate.latitude,
                lon: latest.coordinate.longitude,
                ele: ele,
                heading: self.lastHeadingDeg,
                accuracy: acc
            )
            if self.recordingState == .recording {
                self.forgotten?.moved(toLat: latest.coordinate.latitude, lon: latest.coordinate.longitude, at: latest.timestamp)
                // The question of `checkEverySecond` is answered.
                if self.powerMode == .batterySaver && !self.isFamilySharing { self.locationManager.distanceFilter = 5 }
            }
            self.liveElevationM = ele
            if latest.speed >= 0 {
                self.liveSpeedKmh = latest.speed * 3.6
            }

            if self.recordingState == .recording, let track = self.activeTrack {
                for loc in locations {
                    if loc.horizontalAccuracy < 0 || loc.horizontalAccuracy > 65 { continue }
                    let tsMs = Int64(loc.timestamp.timeIntervalSince1970 * 1000)
                    let pt = TrackPoint(
                        id: 0,
                        trackId: track.id,
                        seq: self.seqCounter,
                        timestampMs: tsMs,
                        lat: loc.coordinate.latitude,
                        lon: loc.coordinate.longitude,
                        rawGpsEleM: loc.verticalAccuracy >= 0 ? loc.altitude : nil,
                        baroRelEleM: self.lastBaroRelEleM,
                        speedMps: loc.speed >= 0 ? loc.speed : nil,
                        accuracyM: loc.horizontalAccuracy,
                        isPauseResumeBreak: self.pendingBreakFlag
                    )
                    self.pendingBreakFlag = false
                    self.seqCounter += 1
                    self.livePointCount = self.seqCounter
                    if let prev = self.lastRecordedLocation, !pt.isPauseResumeBreak {
                        self.liveDistanceM += loc.distance(from: prev)
                    }
                    self.lastRecordedLocation = loc
                    await self.database.insertPoint(pt)
                    if let counter = self.counter, let totals = await counter.add(pt) {
                        self.show(totals, from: counter)
                    }
                }
            }
        }
    }
}
