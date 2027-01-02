import Foundation

/// A day on the calendar at the resort, without a time or a time zone: `2027-02-13`.
struct CalendarDay: Hashable, Comparable, Identifiable {
    let text: String
    var id: String { text }

    private static let utc = TimeZone(identifier: "UTC")!

    private static func calendar(_ timeZone: TimeZone) -> Calendar {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = timeZone
        return calendar
    }

    /// nil for anything that is not a real day.
    init?(_ text: String) {
        let parts = text.split(separator: "-", omittingEmptySubsequences: false).map { Int($0) }
        guard text.count == 10, parts.count == 3, let y = parts[0], let m = parts[1], let d = parts[2],
              let date = Self.calendar(Self.utc).date(from: DateComponents(year: y, month: m, day: d)) else { return nil }
        self.init(date, in: Self.utc)
        if self.text != text { return nil }
    }

    init(_ date: Date, in timeZone: TimeZone = .current) {
        let c = Self.calendar(timeZone).dateComponents([.year, .month, .day], from: date)
        text = String(format: "%04d-%02d-%02d", c.year ?? 0, c.month ?? 0, c.day ?? 0)
    }

    static var today: CalendarDay { CalendarDay(Date()) }

    static func < (a: CalendarDay, b: CalendarDay) -> Bool { a.text < b.text }

    /// Noon, so that no clock change moves it to another day.
    func noon(in timeZone: TimeZone = .current) -> Date {
        let parts = text.split(separator: "-").compactMap { Int($0) }
        return Self.calendar(timeZone).date(from: DateComponents(year: parts[0], month: parts[1], day: parts[2], hour: 12)) ?? Date()
    }

    func adding(_ days: Int) -> CalendarDay {
        let date = noon(in: Self.utc)
        return CalendarDay(Self.calendar(Self.utc).date(byAdding: .day, value: days, to: date) ?? date, in: Self.utc)
    }

    /// Negative when `other` is earlier.
    func days(to other: CalendarDay) -> Int {
        Int((other.noon(in: Self.utc).timeIntervalSince(noon(in: Self.utc)) / 86_400).rounded())
    }

    /// In the app's language. - Parameter template: for example `MMMdEEE`.
    func formatted(_ template: String, languageCode: String) -> String {
        let formatter = DateFormatter()
        formatter.calendar = Self.calendar(Self.utc)
        formatter.timeZone = Self.utc
        formatter.locale = Self.locale(languageCode)
        formatter.setLocalizedDateFormatFromTemplate(template)
        return formatter.string(from: noon(in: Self.utc))
    }

    static func locale(_ languageCode: String) -> Locale {
        Locale(identifier: languageCode == "zh-TW" ? "zh-Hant-TW" : languageCode)
    }
}
