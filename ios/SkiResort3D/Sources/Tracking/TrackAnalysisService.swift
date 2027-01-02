import Foundation

/// Computes a track together with the resort's terrain, pistes and lifts.
enum TrackAnalysisService {
    private static let resortMatchRadiusKm = 4.5
    /// Linked areas are far wider than one resort: Arc 2000 is 8 km from the middle of Paradiski.
    private static let wideResortRadiusKm = [
        "paradiski": 13.0,
        "trois-vallees": 18.0,
        "tignes-val-disere": 12.0,
        "portes-du-soleil": 17.0,
        "chamonix": 16.0,
        "grand-massif": 9.5,
        "alpe-dhuez": 10.5,
        "les-2-alpes": 12.0,
        "serre-chevalier": 9.0
    ]

    /// The resort a recording belongs to, judged by its middle point; the start may be in the valley.
    static func resortId(for points: [TrackPoint], resorts: [ResortItem]) -> String? {
        guard !points.isEmpty else { return nil }
        let middle = points[points.count / 2]
        guard let nearest = GeoUtils.findNearestResort(lat: middle.lat, lon: middle.lon, resorts: resorts) else { return nil }
        let limit = max(resortMatchRadiusKm, wideResortRadiusKm[nearest.resort.id] ?? 0)
        return nearest.distanceKm <= limit ? nearest.resort.id : nil
    }

    static func turns(track: TrackRecord, points: [TrackPoint], analysis: RideAnalysis?) -> [Int: RunTurns] {
        guard let analysis else { return [:] }
        let motion = MotionLog.load(trackId: track.id)
        guard !motion.isEmpty else { return [:] }
        return Dictionary(uniqueKeysWithValues: analysis.runs.compactMap { run in
            TurnDetector.analyze(points: Array(points[run.startIndex...run.endIndex]), motion: motion).map { (run.runNumber, $0) }
        })
    }

    private static func loadTrails(resortId: String, repository: PackRepository) -> ResortTrailIndex? {
        repository.readPisteFile(resortId: resortId).flatMap { ResortTrailIndex.parse($0) }
    }

    /// Terrain and lines around a recording that still runs; nil when it is not in a known resort.
    static func map(resortId known: String?, points: [TrackPoint], repository: PackRepository) -> LiveDayCounter.ResortMap? {
        guard let id = known ?? resortId(for: points, resorts: repository.loadCatalog().resorts) else { return nil }
        return (ResortDemGrid.load(resortId: id, repository: repository), loadTrails(resortId: id, repository: repository))
    }

    static func compute(track: TrackRecord, points: [TrackPoint], repository: PackRepository) -> ComputedTrackStats {
        var track = track
        if track.resortId == nil {
            track.resortId = resortId(for: points, resorts: repository.loadCatalog().resorts)
        }
        let demGrid = track.resortId.flatMap { ResortDemGrid.load(resortId: $0, repository: repository) }
        let trails = track.activityType == "ski" ? track.resortId.flatMap { loadTrails(resortId: $0, repository: repository) } : nil
        return TrackStatsCalculator.compute(track: track, points: points, demGrid: demGrid, trails: trails)
    }
}
