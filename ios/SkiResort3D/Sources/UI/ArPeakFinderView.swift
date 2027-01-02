import SwiftUI
import AVFoundation
import CoreMotion

struct ArPeakFinderView: View {
    @EnvironmentObject private var viewModel: MainViewModel
    @Environment(\.dismiss) private var dismiss
    @StateObject private var motion = ArMotionTracker()
    @State private var manualAzimuthOffset: Double = 0
    /// Angle across the long side of the camera image; replaced by the real value once the camera runs.
    @State private var cameraFovDeg: Double = 68
    /// Kept here so a new position redraws the labels even when no motion samples arrive.
    @State private var observedLocation: BridgeLocationPayload?

    var body: some View {
        let s = viewModel.strings
        let lang = viewModel.settingsStore.settings.language.resolvedCode
        let units = viewModel.settingsStore.settings.unitSystem
        let fallbackResort = viewModel.activeResortSession?.resort
            ?? viewModel.catalog.resorts.first { $0.id == TripConfig.currentTripResortId }
            ?? viewModel.catalog.resorts.first
        let loc = observedLocation ?? viewModel.locationManager.userLocation
        let obsLat = loc?.lat ?? fallbackResort?.lat ?? 42.862
        let obsLon = loc?.lon ?? fallbackResort?.lon ?? 140.699
        let obsEle = loc?.ele ?? fallbackResort?.topEle ?? 1000.0
        // The location's heading only changes when the position does, so the motion sensor comes first.
        let heading = ArPeakMath.normalizeAzimuth((motion.azimuthDeg ?? loc?.heading ?? 0) + manualAzimuthOffset)
        let peaks = ArPeakRepository.peaks(from: viewModel.catalog)

        ZStack {
            CameraPreviewLayerView { cameraFovDeg = $0 }
                .ignoresSafeArea()

            GeometryReader { geo in
                let fov = ArPeakMath.visibleFov(
                    viewWidth: geo.size.width,
                    viewHeight: geo.size.height,
                    longSideFovDeg: cameraFovDeg
                )
                let pose = ObserverPose(
                    lat: obsLat,
                    lon: obsLon,
                    elevationM: obsEle,
                    azimuthDeg: heading,
                    pitchDeg: motion.pitchDeg,
                    hfovDeg: fov.hfovDeg,
                    vfovDeg: fov.vfovDeg
                )
                let projected = ArPeakMath.projectPeaks(peaks: peaks, pose: pose)

                // Horizon reference line
                let horizonY = geo.size.height * (0.5 + pose.pitchDeg / pose.vfovDeg)
                Path { path in
                    path.move(to: CGPoint(x: 0, y: horizonY))
                    path.addLine(to: CGPoint(x: geo.size.width, y: horizonY))
                }
                .stroke(Color.white.opacity(0.35), style: StrokeStyle(lineWidth: 1, dash: [6, 6]))

                ForEach(projected.prefix(18)) { item in
                    let x = item.screenX * geo.size.width
                    let y = item.screenY * geo.size.height
                    let ly = item.labelY * geo.size.height

                    Path { p in
                        p.move(to: CGPoint(x: x, y: y))
                        p.addLine(to: CGPoint(x: x, y: ly))
                    }
                    .stroke(Color.cyan.opacity(0.7), lineWidth: 1)

                    Circle()
                        .fill(Color.cyan)
                        .frame(width: 6, height: 6)
                        .position(x: x, y: y)

                    VStack(spacing: 1) {
                        Text(item.peak.localizedName(localeCode: lang))
                            .font(GS.Font.footnote.weight(.bold))
                        Text("\(UnitFormatter.formatElevation(item.peak.elevationM, units: units)) · \(UnitFormatter.formatDistance(item.distanceM, units: units))")
                            .font(GS.Font.footnote.monospacedDigit())
                            .opacity(0.9)
                    }
                    .foregroundColor(.white)
                    .padding(.horizontal, GS.Space.s8)
                    .padding(.vertical, GS.Space.s4)
                    .background(Color.black.opacity(0.65))
                    .clipShape(RoundedRectangle(cornerRadius: GS.Radius.xs))
                    .accessibilityElement(children: .combine)
                    .position(x: x, y: ly)
                }

                if projected.isEmpty {
                    Text(s.arNoPeaks)
                        .font(GS.Font.subhead)
                        .foregroundColor(.white)
                        .multilineTextAlignment(.center)
                        .padding(.horizontal, GS.Space.s16)
                        .padding(.vertical, GS.Space.s12)
                        .background(Color.black.opacity(0.65))
                        .clipShape(RoundedRectangle(cornerRadius: GS.Radius.lg))
                        .padding(.horizontal, GS.Space.s16)
                        .frame(width: geo.size.width, height: geo.size.height)
                        .allowsHitTesting(false)
                }
            }
            // Same area as the camera image, so labels line up with it.
            .ignoresSafeArea()

            VStack(spacing: 0) {
                HStack(alignment: .top, spacing: GS.Space.s8) {
                    // AR1: 48 tall, overlay color, no blur.
                    Button {
                        dismiss()
                    } label: {
                        HStack(spacing: GS.Space.s4) {
                            Image(systemName: "xmark")
                                .font(.system(size: 17, weight: .semibold))
                                .accessibilityHidden(true)
                            Text(s.close)
                                .font(GS.Font.headline)
                        }
                        .foregroundColor(GS.Color.text)
                        .padding(.leading, GS.Space.s12)
                        .padding(.trailing, GS.Space.s16)
                        .frame(minHeight: GS.Size.tapMin)
                        .background(RoundedRectangle(cornerRadius: 24, style: .continuous).fill(GS.Color.overlay))
                        .overlay(RoundedRectangle(cornerRadius: 24, style: .continuous).strokeBorder(GS.Color.overlayBorder, lineWidth: 1))
                        .contentShape(RoundedRectangle(cornerRadius: 24, style: .continuous))
                    }
                    .buttonStyle(.plain)

                    Spacer(minLength: 0)

                    // AR2: heading read-out.
                    let headingInt = Int(heading.rounded()) % 360
                    Text(String(format: "%.0f\u{00B0}", heading))
                        .font(GS.Font.headline.monospacedDigit())
                        .foregroundColor(GS.Color.text)
                        .padding(.horizontal, GS.Space.s16)
                        .frame(minHeight: GS.Size.tapMin)
                        .background(Capsule().fill(GS.Color.overlay))
                        .overlay(Capsule().strokeBorder(GS.Color.overlayBorder, lineWidth: 1))
                        .accessibilityElement(children: .ignore)
                        .accessibilityLabel(Text(
                            s.a11yHeading(headingInt) + s.t("，", "、", ", ")
                                + s.compassPointName(GSActivityFormat.compassIndex(heading))
                        ))
                }
                .padding(.horizontal, GS.Space.s16)
                .padding(.top, GS.Space.s8)

                Spacer()

                // AR3: calibration card.
                VStack(alignment: .leading, spacing: GS.Space.s4) {
                    HStack {
                        Text(s.arCalibrate)
                            .font(GS.Font.subhead)
                            .foregroundColor(GS.Color.text)
                        HelpButton(topic: "ar", strings: s)
                        Spacer(minLength: GS.Space.s8)
                        Text(String(format: "%+.0f\u{00B0}", manualAzimuthOffset))
                            .font(GS.Font.headline.monospacedDigit())
                            .foregroundColor(GS.Color.text)
                            .accessibilityHidden(true)
                    }
                    Slider(value: $manualAzimuthOffset, in: -45...45)
                        .tint(GS.Color.accent)
                        .accessibilityLabel(Text(s.arCalibrate))
                        .accessibilityValue(Text(String(format: "%+.0f\u{00B0}", manualAzimuthOffset)))
                }
                .padding(.horizontal, GS.Space.s16)
                .padding(.vertical, GS.Space.s12)
                .frame(maxWidth: GS.Size.contentMaxWidth, minHeight: 64)
                .background(RoundedRectangle(cornerRadius: GS.Radius.lg, style: .continuous).fill(GS.Color.overlay))
                .overlay(RoundedRectangle(cornerRadius: GS.Radius.lg, style: .continuous).strokeBorder(GS.Color.overlayBorder, lineWidth: 1))
                .padding(.horizontal, GS.Space.s16)
                .padding(.bottom, GS.Space.s16)
            }
            // Controls sit on the camera image: always the dark overlay values (NATIVE-SCREENS 14.2).
            .environment(\.colorScheme, .dark)
        }
        .onAppear {
            let status = viewModel.locationManager.authorizationStatus
            motion.start(hasLocation: status == .authorizedWhenInUse || status == .authorizedAlways)
        }
        .onDisappear { motion.stop() }
        .onReceive(viewModel.locationManager.$userLocation) { observedLocation = $0 }
    }
}

@MainActor
private final class ArMotionTracker: ObservableObject {
    @Published var pitchDeg: Double = 0
    /// nil until the first sensor sample.
    @Published var azimuthDeg: Double?
    private let manager = CMMotionManager()

    /// True north needs the location; without it the compass stays magnetic.
    func start(hasLocation: Bool) {
        guard manager.isDeviceMotionAvailable else { return }
        let frames = CMMotionManager.availableAttitudeReferenceFrames()
        let frame: CMAttitudeReferenceFrame
        if hasLocation, frames.contains(.xTrueNorthZVertical) {
            frame = .xTrueNorthZVertical
        } else if frames.contains(.xMagneticNorthZVertical) {
            frame = .xMagneticNorthZVertical
        } else {
            return // No compass: a heading would be made up.
        }
        manager.deviceMotionUpdateInterval = 1.0 / 20.0
        manager.startDeviceMotionUpdates(using: frame, to: .main) { [weak self] motion, _ in
            guard let motion else { return }
            let m = motion.attitude.rotationMatrix
            let direction = ArPeakMath.cameraDirection(m31: m.m31, m32: m.m32, m33: m.m33)
            self?.pitchDeg = max(-80, min(80, direction.pitchDeg))
            self?.azimuthDeg = direction.azimuthDeg
        }
    }

    func stop() {
        manager.stopDeviceMotionUpdates()
    }
}

private struct CameraPreviewLayerView: UIViewRepresentable {
    let onFieldOfView: (Double) -> Void

    func makeUIView(context: Context) -> CameraContainerView {
        let view = CameraContainerView()
        view.backgroundColor = .black
        view.onFieldOfView = onFieldOfView
        return view
    }

    func updateUIView(_ uiView: CameraContainerView, context: Context) {}
}

private final class CameraContainerView: UIView {
    var onFieldOfView: ((Double) -> Void)?
    private var session: AVCaptureSession?
    private var previewLayer: AVCaptureVideoPreviewLayer?

    override init(frame: CGRect) {
        super.init(frame: frame)
        #if !targetEnvironment(simulator)
        setupCamera()
        #endif
    }

    required init?(coder: NSCoder) {
        super.init(coder: coder)
    }

    private func setupCamera() {
        guard AVCaptureDevice.authorizationStatus(for: .video) != .denied else { return }
        guard let device = AVCaptureDevice.default(.builtInWideAngleCamera, for: .video, position: .back),
              let input = try? AVCaptureDeviceInput(device: device) else {
            return
        }
        let capture = AVCaptureSession()
        capture.sessionPreset = .high
        if capture.canAddInput(input) {
            capture.addInput(input)
        }
        let layer = AVCaptureVideoPreviewLayer(session: capture)
        layer.videoGravity = .resizeAspectFill
        self.layer.addSublayer(layer)
        self.session = capture
        self.previewLayer = layer
        DispatchQueue.global(qos: .userInitiated).async { [weak self] in
            capture.startRunning()
            let fov = Double(device.activeFormat.videoFieldOfView)
            DispatchQueue.main.async {
                if fov > 0 { self?.onFieldOfView?(fov) }
            }
        }
    }

    override func layoutSubviews() {
        super.layoutSubviews()
        previewLayer?.frame = bounds
    }

    deinit {
        session?.stopRunning()
    }
}
