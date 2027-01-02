import CoreMotion
import Foundation

/// Writes the phone's movement to the file next to a ski recording, for the turns.
/// With the screen locked it only keeps going because the location session keeps the app running.
final class MotionRecorder {
    private let manager = CMMotionManager()
    private let queue: OperationQueue = {
        let queue = OperationQueue()
        queue.maxConcurrentOperationCount = 1
        queue.qualityOfService = .utility
        return queue
    }()
    // Only touched on `queue`.
    private var buffer: [MotionSample] = []
    private var handle: FileHandle?

    private static let block = 125 // five seconds

    /// Does nothing on devices without a gyroscope.
    func start(trackId: String) {
        guard manager.isDeviceMotionAvailable, !manager.isDeviceMotionActive, let url = MotionLog.url(trackId: trackId) else { return }
        queue.addOperation { [self] in
            try? FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
            if !FileManager.default.fileExists(atPath: url.path) {
                // Readable while the phone is locked in the pocket.
                FileManager.default.createFile(
                    atPath: url.path, contents: nil, attributes: [.protectionKey: FileProtectionType.completeUntilFirstUserAuthentication]
                )
            }
            handle = try? FileHandle(forWritingTo: url)
            _ = try? handle?.seekToEnd()
        }
        manager.deviceMotionUpdateInterval = 1.0 / 25
        manager.startDeviceMotionUpdates(to: queue) { [weak self] motion, _ in
            if let self, let motion { self.add(motion) }
        }
    }

    /// Stops at once; what is left is written in the background.
    func pause() {
        manager.stopDeviceMotionUpdates()
        queue.addOperation { [self] in
            write()
            try? handle?.close()
            handle = nil
        }
    }

    /// Returns when everything is in the file.
    func stop() async {
        pause()
        await withCheckedContinuation { done in
            queue.addOperation { done.resume() }
        }
    }

    private func add(_ motion: CMDeviceMotion) {
        // Sensor times count from the last restart.
        let seconds = Date().timeIntervalSince1970 - ProcessInfo.processInfo.systemUptime + motion.timestamp
        let timeMs = Int64(seconds * 1000)
        // A break starts a new block: times inside a block are evenly spread.
        if let last = buffer.last, timeMs - last.timeMs > 200 || timeMs < last.timeMs { write() }
        let r = motion.rotationRate
        let g = motion.gravity
        let a = motion.userAcceleration
        buffer.append(MotionSample(
            timeMs: timeMs,
            rot: SIMD3(Float(r.x), Float(r.y), Float(r.z)),
            up: -SIMD3(Float(g.x), Float(g.y), Float(g.z)),
            accel: SIMD3(Float(a.x), Float(a.y), Float(a.z)) * 9.81
        ))
        if buffer.count >= Self.block { write() }
    }

    private func write() {
        guard !buffer.isEmpty else { return }
        // A full disk must not stop the GPS recording.
        try? handle?.write(contentsOf: MotionLog.encode(buffer))
        buffer.removeAll(keepingCapacity: true)
    }
}
