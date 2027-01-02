import Foundation

/// The time of a running recording without its pauses.
struct RecordingClock {
    private var start: Date
    private var pausedAt: Date?

    init(startedAt: Date) {
        start = startedAt
    }

    /// The start, moved on by every pause so far. Nil while paused.
    var runningSince: Date? { pausedAt == nil ? start : nil }

    mutating func pause(at now: Date) {
        if pausedAt == nil { pausedAt = now }
    }

    mutating func resume(at now: Date) {
        guard let pausedAt else { return }
        start += max(0, now.timeIntervalSince(pausedAt))
        self.pausedAt = nil
    }

    func elapsedSec(at now: Date) -> Int64 {
        Int64(max(0, (pausedAt ?? now).timeIntervalSince(start)))
    }
}
