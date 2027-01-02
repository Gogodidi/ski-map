import CoreLocation
import XCTest
@testable import SkiResort3D

/// A recording without usable positions was saved as an empty track.
@MainActor
final class RecordingPermissionTests: XCTestCase {
    func testRecordsOnlyWithPrecisePositions() {
        XCTAssertNil(LocationRecordingManager.canRecord(status: .notDetermined, accuracy: .fullAccuracy))
        XCTAssertEqual(LocationRecordingManager.canRecord(status: .denied, accuracy: .fullAccuracy), false)
        XCTAssertEqual(LocationRecordingManager.canRecord(status: .restricted, accuracy: .fullAccuracy), false)
        XCTAssertEqual(LocationRecordingManager.canRecord(status: .authorizedWhenInUse, accuracy: .reducedAccuracy), false)
        XCTAssertEqual(LocationRecordingManager.canRecord(status: .authorizedWhenInUse, accuracy: .fullAccuracy), true)
        XCTAssertEqual(LocationRecordingManager.canRecord(status: .authorizedAlways, accuracy: .fullAccuracy), true)
    }
}
