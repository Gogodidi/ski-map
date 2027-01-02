import Foundation

/// Computes a track together with the resort's terrain, pistes and lifts.
enum TrackAnalysisService {
    private static let resortMatchRadiusKm = 4.5
    /// Linked areas are far wider than one resort: Arc 2000 is 8 km from the middle of Paradiski.
    private static let wideResortRadiusKm = ["paradiski": 13.0]

    /// The resort a recording belongs to, judged by its middle point; the start may be in the valley.
    static func resortId(for points: [TrackPoint], resorts: [ResortItem]) -> String? {
        guard !points.isEmpty else { return nil }
        let middle = points[points.count / 2]
        guard let nearest = GeoUtils.findNearestResort(lat: middle.lat, lon: middle.lon, resorts: resorts) else { return nil }
        let limit = max(resortMatchRadiusKm, wideResortRadiusKm[nearest.resort.id] ?? 0)
        return nearest.distanceKm <= limit ? nearest.resort.id : nil
    }

    static func compute(track: TrackRecord, points: [TrackPoint], repository: PackRepository) -> ComputedTrackStats {
        var track = track
        if track.resortId == nil {
            track.resortId = resortId(for: points, resorts: repository.loadCatalog().resorts)
        }
        let demGrid = track.resortId.flatMap { ResortDemGrid.load(resortId: $0, repository: repository) }
        let trails = track.activityType == "ski"
            ? track.resortId.flatMap { repository.readPisteFile(resortId: $0) }.flatMap { ResortTrailIndex.parse($0) }
            : nil
        return TrackStatsCalculator.compute(track: track, points: points, demGrid: demGrid, trails: trails)
    }
}
