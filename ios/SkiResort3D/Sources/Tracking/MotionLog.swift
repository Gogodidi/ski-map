import Foundation

/// Phone movement at about 25 Hz. All vectors are in the phone's own axes.
struct MotionSample {
    let timeMs: Int64
    /// Rotation speed in rad/s, right-hand rule.
    let rot: SIMD3<Float>
    /// Unit vector that points up, away from the ground.
    let up: SIMD3<Float>
    /// Acceleration without gravity, in m/s².
    let accel: SIMD3<Float>

    /// Turning speed seen from above, in rad/s: left turns are positive, however the phone lies in the pocket.
    var yaw: Float { (rot * up).sum() }
}

/// The sensor file next to a recording: `motion/<track id>.skm`, about 1.6 MB an hour.
/// It is a row of blocks, each appended in one write, so a recording that was cut off stays readable.
/// Block, little endian: "SKM1", start time (int64 epoch ms), duration to the last sample (int32 ms),
/// count (int32), then per sample nine int16: rotation ×1000, up ×10000, acceleration ×100.
/// Keep in step with android/.../data/tracking/MotionLog.kt.
enum MotionLog {
    private static let magic: UInt32 = 0x314D_4B53 // "SKM1"
    private static let header = 20
    private static let row = 18
    private static let maxCount = 10_000

    static func url(trackId: String) -> URL? {
        FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask).first?
            .appendingPathComponent("motion", isDirectory: true)
            .appendingPathComponent("\(trackId).skm")
    }

    static func encode(_ samples: [MotionSample]) -> Data {
        guard let first = samples.first, let last = samples.last else { return Data() }
        var out = Data(capacity: header + samples.count * row)
        func put<T: FixedWidthInteger>(_ value: T) {
            withUnsafeBytes(of: value.littleEndian) { out.append(contentsOf: $0) }
        }
        func put(_ v: SIMD3<Float>, _ scale: Float) {
            for i in 0..<3 {
                let scaled = v[i] * scale
                put(Int16(scaled.isFinite ? min(max(scaled, -32767), 32767) : 0))
            }
        }
        put(magic)
        put(first.timeMs)
        put(Int32(last.timeMs - first.timeMs))
        put(Int32(samples.count))
        for s in samples {
            put(s.rot, 1000)
            put(s.up, 10000)
            put(s.accel, 100)
        }
        return out
    }

    /// Stops at the first damaged block and returns what came before it.
    static func decode(_ data: Data) -> [MotionSample] {
        let bytes = [UInt8](data)
        var at = 0
        func read<T: FixedWidthInteger>(_ type: T.Type) -> T {
            var value: T = 0
            for k in 0..<MemoryLayout<T>.size { value |= T(truncatingIfNeeded: UInt64(bytes[at + k]) << UInt64(8 * k)) }
            at += MemoryLayout<T>.size
            return value
        }
        func vector(_ scale: Float) -> SIMD3<Float> {
            let x = Float(read(Int16.self)), y = Float(read(Int16.self)), z = Float(read(Int16.self))
            return SIMD3(x, y, z) / scale
        }
        var out: [MotionSample] = []
        out.reserveCapacity(bytes.count / row)
        while bytes.count - at >= header {
            guard read(UInt32.self) == magic else { break }
            let start = read(Int64.self)
            let span = read(Int32.self)
            let count = Int(read(Int32.self))
            guard (1...maxCount).contains(count), span >= 0, bytes.count - at >= count * row else { break }
            for i in 0..<count {
                let t = count == 1 ? start : start + Int64(span) * Int64(i) / Int64(count - 1)
                let rot = vector(1000), up = vector(10000), accel = vector(100)
                out.append(MotionSample(timeMs: t, rot: rot, up: up, accel: accel))
            }
        }
        return out
    }

    static func load(trackId: String) -> [MotionSample] {
        guard let url = url(trackId: trackId), let data = try? Data(contentsOf: url) else { return [] }
        return decode(data)
    }

    static func delete(trackId: String) {
        if let url = url(trackId: trackId) { try? FileManager.default.removeItem(at: url) }
    }
}
