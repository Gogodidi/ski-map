import Foundation

struct ImportedTrackResult {
    let track: TrackRecord
    let points: [TrackPoint]
    let segments: [TrackSegment]
    /// False when the file had none and the importer made them up. They say nothing about when this was.
    var hasTimes: Bool { points.first?.timestampMs != TrackFileImporter.madeUpStartMs }
}

enum TrackImportError: Error, LocalizedError {
    case unsupportedFormat(String)
    case noPointsFound

    var errorDescription: String? {
        switch self {
        case .unsupportedFormat(let ext): return "Unsupported track format: .\(ext)"
        case .noPointsFound: return "No valid GPS points found in file"
        }
    }
}

/// Pure Swift importer for GPX, TCX, and basic FIT binary track files.
enum TrackFileImporter {
    /// Where the times of a file without any start.
    static let madeUpStartMs: Int64 = 1_700_000_001_000

    /// Two real days never have the same points at the same places. Time is left out on purpose:
    /// a file without times gets new ones at every import.
    static func isSameRoute(_ a: [TrackPoint], _ b: [TrackPoint]) -> Bool {
        let samePlaceDeg = 0.000002
        return !a.isEmpty && a.count == b.count && zip(a, b).allSatisfy { p, q in
            abs(p.lat - q.lat) < samePlaceDeg && abs(p.lon - q.lon) < samePlaceDeg
        }
    }

    static func importFile(at url: URL, activityType: String = "ski", repository: PackRepository = .shared) throws -> ImportedTrackResult {
        let accessed = url.startAccessingSecurityScopedResource()
        defer { if accessed { url.stopAccessingSecurityScopedResource() } }
        let data = try Data(contentsOf: url)
        let title = url.deletingPathExtension().lastPathComponent
        var ext = url.pathExtension.lowercased()
        var content = data
        if ext == "zip" {
            // What Garmin Connect gives as "the original file".
            guard let inside = try unpack(data) else { throw TrackImportError.unsupportedFormat(ext) }
            (content, ext) = inside
        }
        return try importData(content, fileExtension: ext, title: title, activityType: activityType, repository: repository)
    }

    /// The first track file in a ZIP archive, or nil without one.
    static func unpack(_ zip: Data) throws -> (Data, String)? {
        let folder = FileManager.default.temporaryDirectory.appendingPathComponent("track-\(UUID().uuidString)")
        defer { try? FileManager.default.removeItem(at: folder) }
        try ZipExtractor.extract(data: zip, to: folder)
        let files = FileManager.default.enumerator(at: folder, includingPropertiesForKeys: nil)?.compactMap { $0 as? URL } ?? []
        for ext in ["fit", "tcx", "gpx"] {
            if let file = files.first(where: { $0.pathExtension.lowercased() == ext }) { return (try Data(contentsOf: file), ext) }
        }
        return nil
    }

    static func importData(
        _ data: Data,
        fileExtension: String,
        title: String,
        activityType: String = "ski",
        trackId: String = UUID().uuidString,
        repository: PackRepository = .shared
    ) throws -> ImportedTrackResult {
        let ext = fileExtension.lowercased()
        let rawPoints: [TrackPoint]
        switch ext {
        case "gpx":
            rawPoints = parseGpx(data: data, trackId: trackId)
        case "tcx":
            rawPoints = parseTcx(data: data, trackId: trackId)
        case "fit":
            rawPoints = parseFit(data: data, trackId: trackId)
        default:
            throw TrackImportError.unsupportedFormat(ext)
        }
        guard !rawPoints.isEmpty else {
            throw TrackImportError.noPointsFound
        }

        let baseTrack = TrackRecord(
            id: trackId,
            title: title.isEmpty ? "Imported Track" : title,
            activityType: activityType,
            resortId: nil,
            startTimeMs: rawPoints.first?.timestampMs ?? Int64(Date().timeIntervalSince1970 * 1000),
            endTimeMs: rawPoints.last?.timestampMs,
            isRecording: false,
            pointCount: rawPoints.count,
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
        let computed = TrackAnalysisService.compute(track: baseTrack, points: rawPoints, repository: repository)
        return ImportedTrackResult(track: computed.updatedTrack, points: rawPoints, segments: computed.segments)
    }

    static func parseGpx(data: Data, trackId: String) -> [TrackPoint] {
        let delegate = SimpleGpxParser(trackId: trackId)
        let parser = XMLParser(data: data)
        parser.delegate = delegate
        parser.parse()
        return delegate.points
    }

    static func parseTcx(data: Data, trackId: String) -> [TrackPoint] {
        let delegate = SimpleTcxParser(trackId: trackId)
        let parser = XMLParser(data: data)
        parser.delegate = delegate
        parser.parse()
        return delegate.points
    }

    /// Reads the positions (message 20) of a FIT file. Newer Garmin watches write only the "enhanced"
    /// altitude and speed, add fields of their own, and may shorten times to five bits.
    static func parseFit(data: Data, trackId: String) -> [TrackPoint] {
        let data = Data(data)
        guard data.count >= 14 else { return [] }
        let headerSize = Int(data[0])
        guard headerSize >= 12, headerSize <= data.count,
              data.subdata(in: 8..<12) == Data(".FIT".utf8) else { return [] }

        let end = min(headerSize + Int(readU32LE(data, at: 4)), data.count)
        let fitEpochSec: Int64 = 631_065_600 // 1989-12-31T00:00:00Z
        let semicirclesToDeg = 180.0 / 2_147_483_648.0

        struct FieldDef { let num: UInt8; let size: Int }
        struct MesgDef { let globalNum: UInt16; let bigEndian: Bool; let fields: [FieldDef]; let size: Int }

        var defs: [UInt8: MesgDef] = [:]
        var points: [TrackPoint] = []
        var cursor = headerSize
        var lastTime: UInt32 = 0

        while cursor < end {
            let header = data[cursor]
            cursor += 1
            let isShortTime = header & 0x80 != 0

            if !isShortTime && header & 0x40 != 0 {
                guard cursor + 5 <= end else { break }
                let bigEndian = data[cursor + 1] != 0
                let globalNum = bigEndian ? readU16BE(data, at: cursor + 2) : readU16LE(data, at: cursor + 2)
                let count = Int(data[cursor + 4])
                cursor += 5
                guard cursor + count * 3 <= end else { break }
                let fields = (0..<count).map { FieldDef(num: data[cursor + $0 * 3], size: Int(data[cursor + $0 * 3 + 1])) }
                cursor += count * 3
                var size = fields.reduce(0) { $0 + $1.size }
                if header & 0x20 != 0 {
                    guard cursor < end else { break }
                    let extra = Int(data[cursor])
                    cursor += 1
                    guard cursor + extra * 3 <= end else { break }
                    size += (0..<extra).reduce(0) { $0 + Int(data[cursor + $1 * 3 + 1]) }
                    cursor += extra * 3
                }
                defs[header & 0x0F] = MesgDef(globalNum: globalNum, bigEndian: bigEndian, fields: fields, size: size)
                continue
            }

            guard let def = defs[isShortTime ? (header >> 5) & 0x03 : header & 0x0F], cursor + def.size <= end else { break }
            if isShortTime {
                let offset = UInt32(header & 0x1F)
                lastTime = lastTime &+ ((offset &- (lastTime & 0x1F)) & 0x1F)
            }

            var at = cursor
            cursor += def.size
            func u16() -> Double? {
                let raw = def.bigEndian ? readU16BE(data, at: at) : readU16LE(data, at: at)
                return raw == .max ? nil : Double(raw)
            }
            func u32() -> UInt32? {
                let raw = def.bigEndian ? readU32BE(data, at: at) : readU32LE(data, at: at)
                return raw == .max ? nil : raw
            }
            func degrees() -> Double? {
                let raw = def.bigEndian ? readI32BE(data, at: at) : readI32LE(data, at: at)
                return raw == .max ? nil : Double(raw) * semicirclesToDeg
            }

            var lat: Double?, lon: Double?
            var ele: Double?, enhancedEle: Double?
            var speed: Double?, enhancedSpeed: Double?
            for field in def.fields {
                switch (field.num, field.size) {
                case (253, 4):
                    if let time = u32() { lastTime = time }
                case (0, 4) where def.globalNum == 20: lat = degrees()
                case (1, 4) where def.globalNum == 20: lon = degrees()
                case (2, 2) where def.globalNum == 20: ele = u16().map { $0 / 5 - 500 }
                case (6, 2) where def.globalNum == 20: speed = u16().map { $0 / 1000 }
                case (73, 4) where def.globalNum == 20: enhancedSpeed = u32().map { Double($0) / 1000 }
                case (78, 4) where def.globalNum == 20: enhancedEle = u32().map { Double($0) / 5 - 500 }
                default: break
                }
                at += field.size
            }
            guard let lat, let lon, abs(lat) <= 90, abs(lon) <= 180, lastTime > 0 else { continue }
            points.append(
                TrackPoint(
                    id: 0,
                    trackId: trackId,
                    seq: points.count,
                    timestampMs: (fitEpochSec + Int64(lastTime)) * 1000,
                    lat: lat,
                    lon: lon,
                    rawGpsEleM: enhancedEle ?? ele,
                    baroRelEleM: nil,
                    speedMps: enhancedSpeed ?? speed,
                    accuracyM: nil,
                    isPauseResumeBreak: false
                )
            )
        }
        return points
    }

    private static func readU16LE(_ d: Data, at i: Int) -> UInt16 {
        UInt16(d[i]) | (UInt16(d[i + 1]) << 8)
    }
    private static func readU16BE(_ d: Data, at i: Int) -> UInt16 {
        (UInt16(d[i]) << 8) | UInt16(d[i + 1])
    }
    private static func readU32LE(_ d: Data, at i: Int) -> UInt32 {
        UInt32(d[i]) | (UInt32(d[i + 1]) << 8) | (UInt32(d[i + 2]) << 16) | (UInt32(d[i + 3]) << 24)
    }
    private static func readU32BE(_ d: Data, at i: Int) -> UInt32 {
        (UInt32(d[i]) << 24) | (UInt32(d[i + 1]) << 16) | (UInt32(d[i + 2]) << 8) | UInt32(d[i + 3])
    }
    private static func readI32LE(_ d: Data, at i: Int) -> Int32 {
        Int32(bitPattern: readU32LE(d, at: i))
    }
    private static func readI32BE(_ d: Data, at i: Int) -> Int32 {
        Int32(bitPattern: readU32BE(d, at: i))
    }
}

private final class SimpleGpxParser: NSObject, XMLParserDelegate {
    let trackId: String
    var points: [TrackPoint] = []
    private var inPoint = false
    private var curLat: Double?
    private var curLon: Double?
    private var curEle: Double?
    private var curTimeMs: Int64?
    private var currentElement = ""
    private var textBuffer = ""
    private let iso = ISO8601DateFormatter()
    private let isoFrac: ISO8601DateFormatter = {
        let f = ISO8601DateFormatter()
        f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return f
    }()

    init(trackId: String) {
        self.trackId = trackId
    }

    func parser(_ parser: XMLParser, didStartElement elementName: String, namespaceURI: String?, qualifiedName qName: String?, attributes attributeDict: [String: String] = [:]) {
        currentElement = elementName
        textBuffer = ""
        if elementName == "trkpt" || elementName == "rtept" {
            inPoint = true
            curLat = attributeDict["lat"].flatMap(Double.init)
            curLon = attributeDict["lon"].flatMap(Double.init)
            curEle = nil
            curTimeMs = nil
        }
    }

    func parser(_ parser: XMLParser, foundCharacters string: String) {
        if inPoint { textBuffer += string }
    }

    func parser(_ parser: XMLParser, didEndElement elementName: String, namespaceURI: String?, qualifiedName qName: String?) {
        let trimmed = textBuffer.trimmingCharacters(in: .whitespacesAndNewlines)
        if inPoint {
            if elementName == "ele" {
                curEle = Double(trimmed)
            } else if elementName == "time" {
                let d = isoFrac.date(from: trimmed) ?? iso.date(from: trimmed)
                if let d { curTimeMs = Int64(d.timeIntervalSince1970 * 1000) }
            } else if elementName == "trkpt" || elementName == "rtept" {
                if let lat = curLat, let lon = curLon {
                    let fallbackTs = points.last.map { $0.timestampMs + 1000 } ?? TrackFileImporter.madeUpStartMs
                    points.append(
                        TrackPoint(
                            id: 0,
                            trackId: trackId,
                            seq: points.count,
                            timestampMs: curTimeMs ?? fallbackTs,
                            lat: lat,
                            lon: lon,
                            rawGpsEleM: curEle,
                            baroRelEleM: nil,
                            speedMps: nil,
                            accuracyM: nil,
                            isPauseResumeBreak: false
                        )
                    )
                }
                inPoint = false
            }
        }
        currentElement = ""
        textBuffer = ""
    }
}

private final class SimpleTcxParser: NSObject, XMLParserDelegate {
    let trackId: String
    var points: [TrackPoint] = []
    private var inPoint = false
    private var curLat: Double?
    private var curLon: Double?
    private var curEle: Double?
    private var curTimeMs: Int64?
    private var textBuffer = ""
    private let iso = ISO8601DateFormatter()
    private let isoFrac: ISO8601DateFormatter = {
        let f = ISO8601DateFormatter()
        f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return f
    }()

    init(trackId: String) {
        self.trackId = trackId
    }

    func parser(_ parser: XMLParser, didStartElement elementName: String, namespaceURI: String?, qualifiedName qName: String?, attributes attributeDict: [String: String] = [:]) {
        textBuffer = ""
        if elementName == "Trackpoint" {
            inPoint = true
            curLat = nil; curLon = nil; curEle = nil; curTimeMs = nil
        }
    }

    func parser(_ parser: XMLParser, foundCharacters string: String) {
        if inPoint { textBuffer += string }
    }

    func parser(_ parser: XMLParser, didEndElement elementName: String, namespaceURI: String?, qualifiedName qName: String?) {
        let trimmed = textBuffer.trimmingCharacters(in: .whitespacesAndNewlines)
        if inPoint {
            switch elementName {
            case "LatitudeDegrees": curLat = Double(trimmed)
            case "LongitudeDegrees": curLon = Double(trimmed)
            case "AltitudeMeters": curEle = Double(trimmed)
            case "Time":
                let d = isoFrac.date(from: trimmed) ?? iso.date(from: trimmed)
                if let d { curTimeMs = Int64(d.timeIntervalSince1970 * 1000) }
            case "Trackpoint":
                if let lat = curLat, let lon = curLon {
                    let fallbackTs = points.last.map { $0.timestampMs + 1000 } ?? TrackFileImporter.madeUpStartMs
                    points.append(
                        TrackPoint(
                            id: 0,
                            trackId: trackId,
                            seq: points.count,
                            timestampMs: curTimeMs ?? fallbackTs,
                            lat: lat,
                            lon: lon,
                            rawGpsEleM: curEle,
                            baroRelEleM: nil,
                            speedMps: nil,
                            accuracyM: nil,
                            isPauseResumeBreak: false
                        )
                    )
                }
                inPoint = false
            default: break
            }
        }
        textBuffer = ""
    }
}
