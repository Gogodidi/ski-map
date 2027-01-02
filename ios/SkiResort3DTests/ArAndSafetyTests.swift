import XCTest
@testable import SkiResort3D

final class ArAndSafetyTests: XCTestCase {
    func testArPeakMathCurvatureAndProjection() {
        let yotei = ArPeak(id: "mt-yotei", nameZh: "羊蹄山", nameJa: "羊蹄山", nameEn: "Mt. Yotei", lat: 42.8267, lon: 140.8114, elevationM: 1898)
        let pose = ObserverPose(lat: 42.862, lon: 140.699, elevationM: 1000, azimuthDeg: 113, pitchDeg: 4)
        let projected = ArPeakMath.projectPeaks(peaks: [yotei], pose: pose)
        XCTAssertEqual(projected.count, 1)
        XCTAssertGreaterThan(projected[0].distanceM, 9000)
        XCTAssertLessThan(projected[0].distanceM, 11000)
        XCTAssertTrue(projected[0].screenX > 0.2 && projected[0].screenX < 0.8)
    }

    /// Build 3 crashed here: opening the finder with no listed peak in view.
    func testArProjectionWithNoPeakInViewIsEmpty() {
        let yotei = ArPeak(id: "mt-yotei", nameZh: "羊蹄山", nameJa: "羊蹄山", nameEn: "Mt. Yotei", lat: 42.8267, lon: 140.8114, elevationM: 1898)
        let away = ObserverPose(lat: 42.862, lon: 140.699, elevationM: 1000, azimuthDeg: 293, pitchDeg: 0)
        let farOff = ObserverPose(lat: 25.03, lon: 121.56, elevationM: 10, azimuthDeg: 0, pitchDeg: 0)
        XCTAssertTrue(ArPeakMath.projectPeaks(peaks: [yotei], pose: away).isEmpty)
        XCTAssertTrue(ArPeakMath.projectPeaks(peaks: ArPeakRepository.iconicJapanPeaks + ArPeakRepository.alpinePeaks, pose: farOff).isEmpty)
        XCTAssertTrue(ArPeakMath.projectPeaks(peaks: [], pose: away).isEmpty)
    }

    func testArCameraDirectionWithPhoneUpright() {
        // Third matrix row = the screen's outward axis in (north, west, up); the camera looks the other way.
        let north = ArPeakMath.cameraDirection(m31: -1, m32: 0, m33: 0)
        XCTAssertEqual(north.azimuthDeg, 0, accuracy: 0.001)
        XCTAssertEqual(north.pitchDeg, 0, accuracy: 0.001)
        let east = ArPeakMath.cameraDirection(m31: 0, m32: 1, m33: 0)
        XCTAssertEqual(east.azimuthDeg, 90, accuracy: 0.001)
        let westUp = ArPeakMath.cameraDirection(m31: 0, m32: -cos(Double.pi / 6), m33: -0.5)
        XCTAssertEqual(westUp.azimuthDeg, 270, accuracy: 0.001)
        XCTAssertEqual(westUp.pitchDeg, 30, accuracy: 0.001)
        let flat = ArPeakMath.cameraDirection(m31: 0, m32: 0, m33: 1)
        XCTAssertEqual(flat.pitchDeg, -90, accuracy: 0.001)
    }

    func testArVisibleFovFollowsTheCrop() {
        let portrait = ArPeakMath.visibleFov(viewWidth: 393, viewHeight: 852, longSideFovDeg: 68)
        XCTAssertEqual(portrait.vfovDeg, 68, accuracy: 0.001)
        XCTAssertEqual(portrait.hfovDeg, 34.5, accuracy: 0.5)
        let landscape = ArPeakMath.visibleFov(viewWidth: 852, viewHeight: 393, longSideFovDeg: 68)
        XCTAssertEqual(landscape.hfovDeg, portrait.vfovDeg, accuracy: 0.001)
        // An iPad is less elongated than the image, so the long side is cropped instead.
        let tablet = ArPeakMath.visibleFov(viewWidth: 820, viewHeight: 1180, longSideFovDeg: 68)
        XCTAssertLessThan(tablet.vfovDeg, 68)
        XCTAssertEqual(tablet.hfovDeg, 41.6, accuracy: 0.5)
    }

    func testSosMessageBuilderDecimalDmsAndLanguages() {
        XCTAssertEqual(SosMessageBuilder.formatDecimal(lat: 42.862, lon: 140.699), "42.862000, 140.699000")
        XCTAssertTrue(SosMessageBuilder.formatDms(42.862, isLat: true).hasSuffix("N"))
        XCTAssertTrue(SosMessageBuilder.formatDms(140.699, isLat: false).hasSuffix("E"))

        let zh = SosMessageBuilder.buildSosMessage(
            resortName: "二世谷", lat: 42.862, lon: 140.699, elevationM: 1000,
            accuracyM: 8, batteryPct: 72, timestampMs: 1_700_000_000_000, localeCode: "zh-TW"
        )
        let ja = SosMessageBuilder.buildSosMessage(
            resortName: "ニセコ", lat: 42.862, lon: 140.699, elevationM: 1000,
            accuracyM: 8, batteryPct: 72, timestampMs: 1_700_000_000_000, localeCode: "ja"
        )
        let en = SosMessageBuilder.buildSosMessage(
            resortName: "Niseko", lat: 42.862, lon: 140.699, elevationM: 1000,
            accuracyM: 8, batteryPct: 72, timestampMs: 1_700_000_000_000, localeCode: "en"
        )
        let fr = SosMessageBuilder.buildSosMessage(
            resortName: "La Plagne", lat: 45.507, lon: 6.677, elevationM: 2000,
            accuracyM: 8, batteryPct: 72, timestampMs: 1_700_000_000_000, localeCode: "fr"
        )
        XCTAssertTrue(fr.contains("[SOS URGENCE]"))
        XCTAssertTrue(fr.contains("Lieu\u{00A0}: La Plagne"))
        XCTAssertTrue(ResortEmergencyDirectory.france112.localizedLabel(for: "fr").hasPrefix("Urgences"))
        XCTAssertTrue(zh.contains("SOS 緊急求助"))
        XCTAssertTrue(ja.contains("SOS 緊急救助要請"))
        XCTAssertTrue(en.contains("[SOS EMERGENCY]"))
        XCTAssertTrue(en.contains("https://maps.google.com/?q=42.862000,140.699000"))
    }
}
