import Foundation

/// One line in the list of the day. Android: ui/records/RideList.kt.
enum RideRow: Identifiable, Equatable {
    case leg(RideLeg)
    case rest(startMs: Int64, minutes: Int64)

    var id: Int64 {
        switch self {
        case .leg(let leg): return leg.startTimeMs * 2
        case .rest(let startMs, _): return startMs * 2 + 1
        }
    }

    private static let minRestMs: Int64 = 10 * 60_000

    /// Runs and lifts in order, with the breaks of 10 minutes or more between them.
    static func rows(for analysis: RideAnalysis) -> [RideRow] {
        var rows: [RideRow] = []
        var previousEnd: Int64?
        for leg in analysis.legs {
            if let end = previousEnd, leg.startTimeMs - end >= minRestMs {
                rows.append(.rest(startMs: end, minutes: (leg.startTimeMs - end) / 60_000))
            }
            rows.append(.leg(leg))
            previousEnd = leg.endTimeMs
        }
        return rows
    }
}

/// Everything the day and run pages show, worked out once per opened track.
struct TrackDayAnalysis {
    let trackId: String
    let points: [TrackPoint]
    /// Same count as `points`.
    let elevations: [Double?]
    let analysis: RideAnalysis
    /// By run number; empty for recordings without sensor data.
    var turns: [Int: RunTurns] = [:]

    /// The ground drops away under a cable car, so a lift counts as straight from station to station.
    func drawnElevation(at index: Int) -> Double? {
        if let lift = analysis.lifts.first(where: { index >= $0.startIndex && index <= $0.endIndex }),
           let e0 = lift.startEleM, let e1 = lift.endEleM, lift.endTimeMs > lift.startTimeMs {
            let share = Double(points[index].timestampMs - lift.startTimeMs) / Double(lift.endTimeMs - lift.startTimeMs)
            return e0 + (e1 - e0) * share
        }
        return elevations[index]
    }
}
