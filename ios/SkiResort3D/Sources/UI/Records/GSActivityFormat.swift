import Foundation

/// Pure formatting helpers for the Records, Team, navigation and AR screens.
/// No UI state here, so it is unit-tested in SkiResort3DTests/ActivityFormatTests.swift.
enum GSActivityFormat {
    // MARK: Locale

    /// Locale that matches the in-app language (not the system language).
    static func locale(for languageCode: String) -> Locale {
        switch languageCode {
        case "zh-TW": return Locale(identifier: "zh_Hant_TW")
        case "ja": return Locale(identifier: "ja_JP")
        case "fr": return Locale(identifier: "fr_FR")
        default: return Locale(identifier: "en_US")
        }
    }

    private static func calendar(for languageCode: String) -> Calendar {
        var cal = Calendar(identifier: .gregorian)
        cal.locale = locale(for: languageCode)
        cal.timeZone = .current
        return cal
    }

    // MARK: Numbers and units

    /// Splits a `UnitFormatter` result ("12.40 km") into the number and the unit,
    /// so a tile can show the unit in its label row. A string without a space has no unit.
    static func splitValueUnit(_ formatted: String) -> (value: String, unit: String?) {
        guard let space = formatted.lastIndex(of: " ") else { return (formatted, nil) }
        let value = String(formatted[..<space])
        let unit = String(formatted[formatted.index(after: space)...])
        return (value, unit.isEmpty ? nil : unit)
    }

    /// Elevation change with a sign, following the unit setting: "+312 m", "−312 m" (U+2212).
    static func signedElevation(_ deltaM: Double, units: UnitSystem) -> String {
        let magnitude = UnitFormatter.formatElevation(abs(deltaM), units: units)
        let number = splitValueUnit(magnitude).value
        if number == "0" { return magnitude }
        return (deltaM < 0 ? "\u{2212}" : "+") + magnitude
    }

    // MARK: Dates

    /// Tracks grouped by local start day, newest day first; tracks inside a day newest first.
    static func groupByDay(_ tracks: [TrackRecord], calendar: Calendar = .current) -> [(day: Date, tracks: [TrackRecord])] {
        var buckets: [Date: [TrackRecord]] = [:]
        for track in tracks {
            let start = Date(timeIntervalSince1970: TimeInterval(track.startTimeMs) / 1000)
            buckets[calendar.startOfDay(for: start), default: []].append(track)
        }
        return buckets.keys.sorted(by: >).map { day in
            (day, buckets[day]!.sorted { $0.startTimeMs > $1.startTimeMs })
        }
    }

    /// Section header such as "1月1日 週五" / "1月1日(金)" / "Fri, Jan 1".
    static func dayHeader(_ day: Date, languageCode: String) -> String {
        formatted(day, template: "MMMdEEE", languageCode: languageCode)
    }

    /// Detail subtitle date such as "2027年1月1日 週五".
    static func fullDate(_ day: Date, languageCode: String) -> String {
        formatted(day, template: "yMMMdEEE", languageCode: languageCode)
    }

    private static func formatted(_ date: Date, template: String, languageCode: String) -> String {
        let loc = locale(for: languageCode)
        let formatter = DateFormatter()
        formatter.locale = loc
        formatter.calendar = calendar(for: languageCode)
        formatter.dateFormat = DateFormatter.dateFormat(fromTemplate: template, options: 0, locale: loc) ?? template
        return formatter.string(from: date)
    }

    /// "09:12–15:40"; only the start time when the recording has no end (interrupted).
    static func timeRange(startMs: Int64, endMs: Int64?, timeZone: TimeZone = .current) -> String {
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.timeZone = timeZone
        formatter.dateFormat = "HH:mm"
        let start = formatter.string(from: Date(timeIntervalSince1970: TimeInterval(startMs) / 1000))
        guard let endMs else { return start }
        let end = formatter.string(from: Date(timeIntervalSince1970: TimeInterval(endMs) / 1000))
        return "\(start)\u{2013}\(end)"
    }

    // MARK: Durations

    /// Spoken duration for VoiceOver, e.g. "1 小時 12 分鐘 8 秒" / "1 hour, 12 minutes, 8 seconds".
    static func spokenDuration(_ seconds: Int64, languageCode: String) -> String {
        let formatter = DateComponentsFormatter()
        formatter.calendar = calendar(for: languageCode)
        formatter.unitsStyle = .full
        formatter.allowedUnits = seconds >= 3600 ? [.hour, .minute, .second] : [.minute, .second]
        formatter.zeroFormattingBehavior = .dropAll
        return formatter.string(from: TimeInterval(max(0, seconds))) ?? UnitFormatter.formatDuration(seconds)
    }

    /// Safety-watch duration in the app language, e.g. "2 小時 15 分" (abbreviated style).
    static func watchDuration(minutes: Int, languageCode: String) -> String {
        let formatter = DateComponentsFormatter()
        formatter.calendar = calendar(for: languageCode)
        formatter.unitsStyle = .abbreviated
        formatter.allowedUnits = [.hour, .minute]
        formatter.zeroFormattingBehavior = .dropAll
        return formatter.string(from: TimeInterval(max(0, minutes) * 60)) ?? "\(minutes)"
    }

    // MARK: Chart axis

    /// Up to 5 x-axis ticks for elapsed minutes, on a "nice" step (0.5, 1, 2, 5, 10, 15, 30 min, 1, 2, 3, 4, 6 h…).
    static func elapsedTicks(totalMinutes: Double, maxTicks: Int = 5) -> [Double] {
        guard totalMinutes > 0, maxTicks >= 2 else { return [0] }
        let steps: [Double] = [0.5, 1, 2, 5, 10, 15, 20, 30, 60, 120, 180, 240, 360, 480, 720, 1440]
        let rawStep = totalMinutes / Double(maxTicks - 1)
        let step = steps.first { $0 >= rawStep } ?? (ceil(rawStep / 1440) * 1440)
        var ticks: [Double] = []
        var value = 0.0
        while value <= totalMinutes + 0.0001 && ticks.count < maxTicks {
            ticks.append(value)
            value += step
        }
        return ticks
    }

    /// "0:00", "1:30" for elapsed minutes: hours and minutes, or minutes and seconds for a single run.
    static func elapsedLabel(minutes: Double, showsSeconds: Bool = false) -> String {
        let total = max(0, Int((showsSeconds ? minutes * 60 : minutes).rounded()))
        return String(format: "%d:%02d", total / 60, total % 60)
    }

    // MARK: Direction

    enum RelativeDirection: Equatable {
        case ahead, aheadRight, right, behindRight, behind, behindLeft, left, aheadLeft
    }

    /// Relative bearing (degrees, clockwise from straight ahead) to a direction word and
    /// the absolute angle off the nose, in -180…180.
    static func relativeDirection(_ degrees: Double) -> (direction: RelativeDirection, degrees: Int) {
        var d = degrees.truncatingRemainder(dividingBy: 360)
        if d > 180 { d -= 360 }
        if d <= -180 { d += 360 }
        let a = abs(d)
        let angle = Int(a.rounded())
        let direction: RelativeDirection
        if a < 15 {
            direction = .ahead
        } else if a > 165 {
            direction = .behind
        } else if d > 0 {
            direction = a < 67.5 ? .aheadRight : (a <= 112.5 ? .right : .behindRight)
        } else {
            direction = a < 67.5 ? .aheadLeft : (a <= 112.5 ? .left : .behindLeft)
        }
        return (direction, angle)
    }

    /// Eight-point compass index (0 = N, 1 = NE … 7 = NW) for an azimuth in degrees.
    static func compassIndex(_ azimuth: Double) -> Int {
        var a = azimuth.truncatingRemainder(dividingBy: 360)
        if a < 0 { a += 360 }
        return Int((a + 22.5) / 45) % 8
    }

    // MARK: Colors

    /// true when dark text (#0E1621) reads better than white on a member color "#RRGGBB".
    /// Compares WCAG contrast of both options and picks the higher one.
    static func prefersDarkText(onHex hex: String) -> Bool {
        let cleaned = hex.trimmingCharacters(in: CharacterSet.alphanumerics.inverted)
        var value: UInt64 = 0
        guard cleaned.count == 6, Scanner(string: cleaned).scanHexInt64(&value) else { return false }
        func channel(_ shift: UInt64) -> Double {
            let c = Double((value >> shift) & 0xFF) / 255
            return c <= 0.03928 ? c / 12.92 : pow((c + 0.055) / 1.055, 2.4)
        }
        let lum = 0.2126 * channel(16) + 0.7152 * channel(8) + 0.0722 * channel(0)
        let darkLum = 0.2126 * pow((0x0E / 255.0 + 0.055) / 1.055, 2.4)
            + 0.7152 * pow((0x16 / 255.0 + 0.055) / 1.055, 2.4)
            + 0.0722 * pow((0x21 / 255.0 + 0.055) / 1.055, 2.4)
        let contrastWhite = 1.05 / (lum + 0.05)
        let contrastDark = (lum + 0.05) / (darkLum + 0.05)
        return contrastDark > contrastWhite
    }

    // MARK: Accessibility

    /// Phone number read digit by digit ("04 79" → "0 4 7 9").
    static func spacedDigits(_ phone: String) -> String {
        phone.filter { !$0.isWhitespace }.map(String.init).joined(separator: " ")
    }
}
