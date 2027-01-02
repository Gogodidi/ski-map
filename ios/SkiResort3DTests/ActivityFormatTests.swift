import XCTest
@testable import SkiResort3D

/// Pure formatting logic behind the Records, Team, navigation and AR screens
/// (GSActivityFormat). Written with the R2 redesign; not yet run on a simulator.
final class ActivityFormatTests: XCTestCase {
    func testSplitValueUnit() {
        XCTAssertEqual(GSActivityFormat.splitValueUnit("12.40 km").value, "12.40")
        XCTAssertEqual(GSActivityFormat.splitValueUnit("12.40 km").unit, "km")
        XCTAssertEqual(GSActivityFormat.splitValueUnit("38.2 km/h").unit, "km/h")
        XCTAssertEqual(GSActivityFormat.splitValueUnit("1:12:08").value, "1:12:08")
        XCTAssertNil(GSActivityFormat.splitValueUnit("1:12:08").unit)
    }

    func testSignedElevationFollowsUnitsAndUsesMinusSign() {
        XCTAssertEqual(GSActivityFormat.signedElevation(-312, units: .metric), "\u{2212}312 m")
        XCTAssertEqual(GSActivityFormat.signedElevation(120, units: .metric), "+120 m")
        XCTAssertEqual(GSActivityFormat.signedElevation(100, units: .imperial), "+328 ft")
        XCTAssertEqual(GSActivityFormat.signedElevation(0.2, units: .metric), "0 m")
    }

    func testGroupByDayNewestFirst() {
        var cal = Calendar(identifier: .gregorian)
        cal.timeZone = TimeZone(identifier: "UTC")!
        let day1Morning: Int64 = 1_798_761_600_000 + 9 * 3_600_000 // 2027-01-01 09:00 UTC
        let day1Afternoon = day1Morning + 5 * 3_600_000
        let day2 = day1Morning + 24 * 3_600_000
        let tracks = [
            Self.track(id: "a", start: day1Morning),
            Self.track(id: "b", start: day2),
            Self.track(id: "c", start: day1Afternoon),
        ]
        let groups = GSActivityFormat.groupByDay(tracks, calendar: cal)
        XCTAssertEqual(groups.count, 2)
        XCTAssertEqual(groups[0].tracks.map(\.id), ["b"])
        XCTAssertEqual(groups[1].tracks.map(\.id), ["c", "a"])
    }

    func testTimeRange() {
        let utc = TimeZone(identifier: "UTC")!
        let start: Int64 = 1_798_761_600_000 + (9 * 60 + 12) * 60_000
        let end: Int64 = 1_798_761_600_000 + (15 * 60 + 40) * 60_000
        XCTAssertEqual(GSActivityFormat.timeRange(startMs: start, endMs: end, timeZone: utc), "09:12\u{2013}15:40")
        XCTAssertEqual(GSActivityFormat.timeRange(startMs: start, endMs: nil, timeZone: utc), "09:12")
    }

    func testElapsedTicksAtMostFiveOnNiceSteps() {
        let ticks = GSActivityFormat.elapsedTicks(totalMinutes: 388)
        XCTAssertLessThanOrEqual(ticks.count, 5)
        XCTAssertEqual(ticks.first, 0)
        XCTAssertEqual(ticks, [0, 120, 240, 360])
        XCTAssertEqual(GSActivityFormat.elapsedTicks(totalMinutes: 40), [0, 10, 20, 30, 40])
        XCTAssertEqual(GSActivityFormat.elapsedTicks(totalMinutes: 0), [0])
        XCTAssertEqual(GSActivityFormat.elapsedTicks(totalMinutes: 3), [0, 1, 2, 3])
    }

    func testElapsedLabel() {
        XCTAssertEqual(GSActivityFormat.elapsedLabel(minutes: 0), "0:00")
        XCTAssertEqual(GSActivityFormat.elapsedLabel(minutes: 90), "1:30")
        XCTAssertEqual(GSActivityFormat.elapsedLabel(minutes: 605), "10:05")
        XCTAssertEqual(GSActivityFormat.elapsedLabel(minutes: 1.5, showsSeconds: true), "1:30")
    }

    func testRelativeDirection() {
        XCTAssertEqual(GSActivityFormat.relativeDirection(5).direction, .ahead)
        XCTAssertEqual(GSActivityFormat.relativeDirection(30).direction, .aheadRight)
        XCTAssertEqual(GSActivityFormat.relativeDirection(30).degrees, 30)
        XCTAssertEqual(GSActivityFormat.relativeDirection(90).direction, .right)
        XCTAssertEqual(GSActivityFormat.relativeDirection(-90).direction, .left)
        XCTAssertEqual(GSActivityFormat.relativeDirection(330).direction, .aheadLeft)
        XCTAssertEqual(GSActivityFormat.relativeDirection(330).degrees, 30)
        XCTAssertEqual(GSActivityFormat.relativeDirection(180).direction, .behind)
        XCTAssertEqual(GSActivityFormat.relativeDirection(140).direction, .behindRight)
    }

    func testCompassIndex() {
        XCTAssertEqual(GSActivityFormat.compassIndex(0), 0)
        XCTAssertEqual(GSActivityFormat.compassIndex(359), 0)
        XCTAssertEqual(GSActivityFormat.compassIndex(214), 5) // southwest
        XCTAssertEqual(GSActivityFormat.compassIndex(-90), 6) // west
        XCTAssertEqual(GSActivityFormat.compassIndex(44), 1)
    }

    func testAvatarTextColorPicksHigherContrast() {
        XCTAssertTrue(GSActivityFormat.prefersDarkText(onHex: "#FFD60A"))   // yellow → dark text
        XCTAssertTrue(GSActivityFormat.prefersDarkText(onHex: "#FFFFFF"))
        XCTAssertFalse(GSActivityFormat.prefersDarkText(onHex: "#0A5BD0"))  // blue → white text
        XCTAssertFalse(GSActivityFormat.prefersDarkText(onHex: "#000000"))
        XCTAssertFalse(GSActivityFormat.prefersDarkText(onHex: "bad"))
    }

    func testSpacedDigits() {
        XCTAssertEqual(GSActivityFormat.spacedDigits("04 79 07"), "0 4 7 9 0 7")
        XCTAssertEqual(GSActivityFormat.spacedDigits("112"), "1 1 2")
    }

    func testWatchDurationUsesAppLanguage() {
        let en = GSActivityFormat.watchDuration(minutes: 135, languageCode: "en")
        XCTAssertTrue(en.contains("2"))
        XCTAssertTrue(en.contains("15"))
    }

    func testBleStateLabelIsLocalized() {
        let zh = AppStrings(code: "zh-TW")
        XCTAssertEqual(zh.watchReminderBody("野雪"), "「野雪」的時間到了。請確認你平安，或延長時間。")
        XCTAssertTrue(zh.watchPrivacyNote.contains("沒有給家人連結時，不會傳出位置"))
        XCTAssertEqual(zh.bleStateLabel("poweredOn"), "藍牙已開啟")
        XCTAssertEqual(zh.bleStateLabel("something-new"), "無法使用藍牙")
        XCTAssertEqual(AppStrings(code: "en").recordsRunsCount(1), "1 run")
        XCTAssertEqual(AppStrings(code: "en").recordsRunsCount(18), "18 runs")
        XCTAssertEqual(AppStrings(code: "ja").recordsRunsCount(18), "18本")
        XCTAssertEqual(AppStrings(code: "fr").recordsRunsCount(1), "1 descente")
        XCTAssertEqual(AppStrings(code: "fr").recordsRunsCount(18), "18 descentes")
    }

    private static func track(id: String, start: Int64) -> TrackRecord {
        TrackRecord(
            id: id, title: id, activityType: "ski", resortId: nil,
            startTimeMs: start, endTimeMs: start + 3_600_000, isRecording: false, pointCount: 0,
            totalDistanceM: 0, skiDescentDistanceM: 0, skiVerticalDropM: 0, skiRunCount: 0,
            liftAscentM: 0, walkAscentM: 0, hikeAscentM: 0, hikeDescentM: 0,
            durationSec: 3600, movingSec: 0, maxSpeedKmh: 0, avgSpeedKmh: 0,
            minEleM: nil, maxEleM: nil, demCorrected: false
        )
    }
}
