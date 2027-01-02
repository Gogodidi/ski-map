import Foundation
import CoreBluetooth
import Combine
import UIKit
import UserNotifications

/// Finds teammates over Bluetooth for the offline safety rope.
///
/// - iPhone to iPhone: an iPhone cannot put its packet in the advertisement, so each iPhone
///   connects to the others, subscribes to their packets and keeps the connection open.
/// - Android to iPhone: the packet is in the advertisement. iOS only delivers that on screen.
/// - iPhone to Android: Android connects and reads the packet (`didReceiveRead`).
@MainActor
final class BleSafetyRopeManager: NSObject, ObservableObject {
    static let serviceUUID = CBUUID(string: "53523344-0000-1000-8000-00805F9B34FB")
    static let packetCharacteristicUUID = CBUUID(string: "53523344-0001-1000-8000-00805F9B34FB")
    /// Each packet wakes the locked phones that receive it, so send less often from the background.
    private static let backgroundSendGapMs: Int64 = 5_000

    @Published private(set) var isActive = false
    @Published private(set) var ropeCode: String = ""
    @Published private(set) var peers: [SafetyRopePeer] = []
    @Published var sosAlert = false
    /// Friends often ski apart on purpose, so an alert about each lost contact is only for those who ask for it.
    @Published var alertsWhenLost: Bool {
        didSet {
            defaults.set(alertsWhenLost, forKey: Self.alertsKey)
            if !alertsWhenLost { alerts.cancelAllLost() }
        }
    }
    @Published var waitForMe = false
    @Published private(set) var bluetoothStateText: String = "idle"
    @Published private(set) var notificationsOff = false

    /// Looks for iPhones and holds the connections. Works in the background.
    private var centralManager: CBCentralManager?
    /// Looks for Android phones. A manager has only one scan, and iOS reports locked iPhones
    /// only to a scan for exactly their service, so the two searches cannot share one.
    private var androidScanner: CBCentralManager?
    private var peripheralManager: CBPeripheralManager?
    private var characteristic: CBMutableCharacteristic?
    private var stateMachine: SafetyRopeStateMachine?
    private var broadcastTimer: Timer?
    private var seqCounter = 0
    private var memberSlot = 1
    private var isCaptain = false
    private let defaults: UserDefaults
    private static let alertsKey = "rope.v1.alertsWhenLost"
    /// Phones that ask during this time still hear that I left.
    private static let goodbyeNs: UInt64 = 10_000_000_000
    private var goodbye: Task<Void, Never>?
    private var latestLocation: BridgeLocationPayload?
    private var latestLocationAt = Date.distantPast

    private var table = RopeLinkTable()
    /// Core Bluetooth drops a connection when nobody holds on to its peripheral.
    private var phones: [UUID: CBPeripheral] = [:]
    private var readReplies: [UUID: Data] = [:]
    private var calling: [Int: Bool] = [:]
    /// The same call can come over Bluetooth and through the team service.
    private var lastSosAlert: [Int: Date] = [:]
    /// The name of the teammate with this number.
    var nameOf: ((Int) -> String?)?
    private var lastSendMs: Int64 = 0
    private var awakeTask: UIBackgroundTaskIdentifier = .invalid
    private let alerts: RopeAlerts
    private let center: ReminderCenter
    private var cancellables = Set<AnyCancellable>()

    init(center: ReminderCenter = UNUserNotificationCenter.current(), defaults: UserDefaults = .standard) {
        self.center = center
        self.defaults = defaults
        self.alertsWhenLost = defaults.bool(forKey: Self.alertsKey)
        self.alerts = RopeAlerts(center: center)
        super.init()
        NotificationCenter.default.publisher(for: UIApplication.didEnterBackgroundNotification)
            .sink { [weak self] _ in self?.androidScanner?.stopScan() }
            .store(in: &cancellables)
        NotificationCenter.default.publisher(for: UIApplication.didBecomeActiveNotification)
            .sink { [weak self] _ in self?.cameToForeground() }
            .store(in: &cancellables)
    }

    private var nowMs: Int64 { Int64(Date().timeIntervalSince1970 * 1000) }
    private var inBackground: Bool { UIApplication.shared.applicationState == .background }

    func updateLocation(_ loc: BridgeLocationPayload?, at: Date) {
        latestLocation = loc
        latestLocationAt = at
    }

    /// Starting the key that already runs changes nothing. Another key or number replaces it.
    /// - Parameter slot: this phone's number, which the team service gives each member.
    func start(ropeCode: String, slot: Int, isCaptain: Bool, strings: AppStrings) {
        let cleaned = ropeCode.trimmingCharacters(in: .whitespacesAndNewlines).uppercased()
        self.isCaptain = isCaptain
        guard !cleaned.isEmpty, !(isActive && cleaned == self.ropeCode && slot == memberSlot) else { return }
        if isActive { stop() }
        endGoodbye()
        self.ropeCode = cleaned
        self.memberSlot = slot
        self.stateMachine = SafetyRopeStateMachine(
            expectedTeamHash: SafetyRopePacket.computeTeamHash(ropeCode: cleaned),
            mySlot: memberSlot
        )
        self.peers = []
        self.calling = [:]
        self.alerts.strings = strings
        self.isActive = true

        #if !targetEnvironment(simulator)
        if let centralManager {
            if centralManager.state == .poweredOn { scanForIPhones() }
        } else {
            centralManager = CBCentralManager(delegate: self, queue: .main)
        }
        if androidScanner == nil {
            androidScanner = CBCentralManager(delegate: self, queue: .main)
        } else {
            scanForAndroid()
        }
        if let peripheralManager {
            if peripheralManager.state == .poweredOn { beginAdvertising() }
        } else {
            peripheralManager = CBPeripheralManager(delegate: self, queue: .main)
        }
        Task { self.notificationsOff = !(await self.alerts.askToNotify()) }
        #else
        bluetoothStateText = "simulator"
        #endif

        broadcastTimer?.invalidate()
        broadcastTimer = Timer.scheduledTimer(withTimeInterval: 3.0, repeats: true) { [weak self] _ in
            MainActor.assumeIsolated { self?.tick() }
        }
    }

    /// Tells the teammates first, so that they get no alert about a lost contact.
    func stop() {
        guard isActive else { return }
        isActive = false
        sosAlert = false
        waitForMe = false
        broadcastTimer?.invalidate()
        broadcastTimer = nil
        centralManager?.stopScan()
        androidScanner?.stopScan()
        if centralManager?.state == .poweredOn {
            for phone in phones.values { centralManager?.cancelPeripheralConnection(phone) }
        }
        phones = [:]
        table.removeAll()
        sayGoodbye()
        alerts.cancelAll()
        peers = []
        stateMachine = nil
        bluetoothStateText = "stopped"
    }

    /// iPhones are told at once. Android phones come and ask every few seconds, so the answer stays a little longer.
    private func sayGoodbye() {
        guard let char = characteristic, let pm = peripheralManager, pm.state == .poweredOn else {
            endGoodbye()
            return
        }
        pm.updateValue(currentReply().encode(), for: char, onSubscribedCentrals: nil)
        stayAwakeUntilNextSend()
        goodbye = Task { [weak self] in
            try? await Task.sleep(nanoseconds: Self.goodbyeNs)
            if !Task.isCancelled { self?.endGoodbye() }
        }
    }

    private func endGoodbye() {
        goodbye?.cancel()
        goodbye = nil
        guard !isActive else { return }
        if let pm = peripheralManager, pm.state == .poweredOn {
            pm.stopAdvertising()
            pm.removeAllServices()
        }
        characteristic = nil
        readReplies = [:]
        endAwakeTask()
    }

    /// After the stop the packet says only that I left, not where I am.
    private func currentReply() -> SafetyRopePacket {
        var packet = buildCurrentPacket()
        packet.isLeaving = !isActive
        return packet
    }

    private func cameToForeground() {
        guard isActive else { return }
        scanForAndroid()
        // A new scan reports phones again that the old one already reported once.
        if centralManager?.state == .poweredOn { scanForIPhones() }
        Task { self.notificationsOff = await self.center.notificationsDenied() }
    }

    // MARK: - Sending

    private func buildCurrentPacket() -> SafetyRopePacket {
        seqCounter = (seqCounter + 1) & 0xFF
        let hash = SafetyRopePacket.computeTeamHash(ropeCode: ropeCode)
        let location = isActive ? latestLocation : nil
        let age = location == nil ? 0 : Date().timeIntervalSince(latestLocationAt)
        return SafetyRopePacket(
            teamHash: hash,
            memberSlot: memberSlot,
            seq: seqCounter,
            ttl: SafetyRopePacket.maxTtl,
            isCaptain: isCaptain,
            sosAlert: sosAlert,
            waitForMe: waitForMe,
            hasGps: location != nil,
            lat: location?.lat ?? 0,
            lon: location?.lon ?? 0,
            eleM: Int(location?.ele ?? 0),
            ageSec: Int(min(max(age, 0), 65_535)),
            batteryPct: nil
        )
    }

    private func tick() {
        guard isActive else { return }
        let now = nowMs
        checkLinks(now)
        stateMachine?.pruneStale(nowMs: now, linkedSlots: table.linkedSlots)
        peers = stateMachine?.sortedPeers() ?? []

        if inBackground && now - lastSendMs < Self.backgroundSendGapMs { return }
        lastSendMs = now
        if let characteristic, let peripheralManager, peripheralManager.state == .poweredOn {
            peripheralManager.updateValue(buildCurrentPacket().encode(), for: characteristic, onSubscribedCentrals: nil)
        }
        endAwakeTask()
    }

    /// A packet wakes a locked phone for a few seconds. Stay awake until our own packet is out:
    /// that one wakes the teammate, so two locked phones keep hearing each other.
    private func stayAwakeUntilNextSend() {
        guard inBackground, awakeTask == .invalid else { return }
        awakeTask = UIApplication.shared.beginBackgroundTask(withName: "safety rope") { [weak self] in
            MainActor.assumeIsolated { self?.endAwakeTask() }
        }
    }

    private func endAwakeTask() {
        guard awakeTask != .invalid else { return }
        UIApplication.shared.endBackgroundTask(awakeTask)
        awakeTask = .invalid
    }

    private func beginAdvertising() {
        guard let pm = peripheralManager else { return }
        let char = CBMutableCharacteristic(
            type: Self.packetCharacteristicUUID,
            properties: [.read, .notify],
            value: nil,
            permissions: [.readable]
        )
        let service = CBMutableService(type: Self.serviceUUID, primary: true)
        service.characteristics = [char]
        self.characteristic = char
        pm.stopAdvertising()
        pm.removeAllServices()
        pm.add(service)
        pm.startAdvertising([
            CBAdvertisementDataServiceUUIDsKey: [Self.serviceUUID],
        ])
    }

    // MARK: - Finding and connecting

    private func scanForIPhones() {
        centralManager?.scanForPeripherals(withServices: [Self.serviceUUID], options: nil)
        bluetoothStateText = "scanning"
    }

    /// Android sends no service, and iOS ignores such a scan in the background.
    private func scanForAndroid() {
        guard isActive, !inBackground, androidScanner?.state == .poweredOn else { return }
        androidScanner?.scanForPeripherals(
            withServices: nil,
            options: [CBCentralManagerScanOptionAllowDuplicatesKey: true]
        )
    }

    private func connect(_ id: UUID) {
        guard let phone = phones[id], centralManager?.state == .poweredOn else { return }
        centralManager?.connect(phone, options: nil)
    }

    private func disconnect(_ id: UUID) {
        guard let phone = phones[id], centralManager?.state == .poweredOn else { return }
        centralManager?.cancelPeripheralConnection(phone)
    }

    /// Ends a connection on purpose and comes back later.
    private func rest(_ id: UUID, forMs: Int64) {
        table.rest(id, untilMs: nowMs + forMs)
        disconnect(id)
    }

    private func checkLinks(_ now: Int64) {
        guard centralManager?.state == .poweredOn else { return }
        let check = table.check(nowMs: now)
        for id in check.ask {
            if let phone = phones[id], let char = Self.packetCharacteristic(of: phone) {
                phone.readValue(for: char)
            }
        }
        for id in check.dead {
            linkBroke(id)
            disconnect(id)
        }
        for id in table.due(nowMs: now) { connect(id) }

        let forgotten = table.forgetOld(nowMs: now)
        for id in forgotten {
            disconnect(id)
            phones[id] = nil
        }
        if !forgotten.isEmpty { scanForIPhones() }

        if !inBackground {
            for (id, link) in table.links where link.phase == .linked && phones[id]?.state == .connected {
                phones[id]?.readRSSI()
            }
        }
    }

    /// Returns true when the phone should be connected again.
    @discardableResult
    private func linkBroke(_ id: UUID) -> Bool {
        let result = table.dropped(id)
        if let slot = result.lostSlot {
            stateMachine?.contactEnded(slot: slot, nowMs: nowMs)
            planLost(slot)
        }
        return result.reconnect
    }

    private func planLost(_ slot: Int) {
        let timeout = stateMachine?.lostTimeoutMs ?? 45_000
        guard alertsWhenLost else { return }
        alerts.planLost(slot: slot, who: who(slot), afterSec: TimeInterval(timeout) / 1000)
    }

    private static func packetCharacteristic(of phone: CBPeripheral) -> CBCharacteristic? {
        phone.services?.first { $0.uuid == serviceUUID }?
            .characteristics?.first { $0.uuid == packetCharacteristicUUID }
    }

    // MARK: - Receiving

    private func receive(_ packet: SafetyRopePacket, rssi: Int) {
        guard isActive, let stateMachine, packet.teamHash == stateMachine.expectedTeamHash else { return }
        if packet.isLeaving {
            if packet.memberSlot != memberSlot { forget(slot: packet.memberSlot) }
            return
        }
        let locationIsFresh = Date().timeIntervalSince(latestLocationAt) <= Double(SafetyRopeStateMachine.maxPositionAgeSec)
        guard stateMachine.ingest(
            packet: packet, rssi: rssi, nowMs: nowMs, myLocation: locationIsFresh ? latestLocation : nil
        ) else { return }
        peers = stateMachine.sortedPeers()
        alerts.cancelLost(slot: packet.memberSlot)

        // Once per call: when it starts, and when "wait" turns into SOS.
        let calls = packet.sosAlert || packet.waitForMe
        if calls, calling[packet.memberSlot] == nil || (packet.sosAlert && calling[packet.memberSlot] == false) {
            if packet.sosAlert {
                teammateCallsForHelp(slot: packet.memberSlot, strings: alerts.strings)
            } else {
                alerts.teammateAsks(slot: packet.memberSlot, who: who(packet.memberSlot), sos: false)
            }
        }
        calling[packet.memberSlot] = calls ? packet.sosAlert : nil
    }

    private func who(_ slot: Int) -> String { nameOf?(slot) ?? "#\(slot)" }

    func teammateCallsForHelp(slot: Int, strings: AppStrings?) {
        alerts.strings = strings ?? alerts.strings
        if let last = lastSosAlert[slot], Date().timeIntervalSince(last) < 600 { return }
        lastSosAlert[slot] = Date()
        alerts.teammateAsks(slot: slot, who: who(slot), sos: true)
    }

    private func forget(slot: Int) {
        stateMachine?.removePeer(slot: slot)
        peers = stateMachine?.sortedPeers() ?? []
        alerts.cancelLost(slot: slot)
        calling[slot] = nil
        lastSosAlert[slot] = nil
    }

    private func receive(_ data: Data, from phone: CBPeripheral) {
        let id = phone.identifier
        guard isActive, let link = table.links[id], link.phase == .linked else { return }
        guard let packet = SafetyRopePacket.decode(data) else {
            // A notification is cut to the size of one Bluetooth message. A read is not.
            if data.count < SafetyRopePacket.packetSize, let char = Self.packetCharacteristic(of: phone) {
                phone.readValue(for: char)
            }
            return
        }
        guard packet.teamHash == stateMachine?.expectedTeamHash else {
            rest(id, forMs: RopeLinkTable.otherTeamPauseMs)
            return
        }
        if packet.isLeaving {
            rest(id, forMs: RopeLinkTable.visitPauseMs)
            forget(slot: packet.memberSlot)
            return
        }
        if let unused = table.heard(id, slot: packet.memberSlot, nowMs: nowMs) { forget(slot: unused) }
        receive(packet, rssi: link.rssi)
        stayAwakeUntilNextSend()
        if table.isOverLimit() { rest(id, forMs: RopeLinkTable.visitPauseMs) }
    }
}

// The managers are created with the main queue, so every callback below is on the main actor.

// MARK: - CBCentralManagerDelegate

extension BleSafetyRopeManager: CBCentralManagerDelegate {
    nonisolated func centralManagerDidUpdateState(_ central: CBCentralManager) {
        MainActor.assumeIsolated {
            if central === androidScanner {
                scanForAndroid()
                return
            }
            guard central.state == .poweredOn else {
                // Bluetooth is gone, and iOS reports no disconnects for it.
                for id in table.links.keys { linkBroke(id) }
                table.removeAll()
                phones = [:]
                switch central.state {
                case .unauthorized: bluetoothStateText = "unauthorized"
                case .poweredOff: bluetoothStateText = "poweredOff"
                default: bluetoothStateText = "unavailable"
                }
                return
            }
            bluetoothStateText = "poweredOn"
            if isActive { scanForIPhones() }
        }
    }

    nonisolated func centralManager(
        _ central: CBCentralManager,
        didDiscover peripheral: CBPeripheral,
        advertisementData: [String: Any],
        rssi RSSI: NSNumber
    ) {
        MainActor.assumeIsolated {
            guard isActive else { return }
            if central === centralManager {
                guard table.discovered(peripheral.identifier, rssi: RSSI.intValue, nowMs: nowMs) else { return }
                phones[peripheral.identifier] = peripheral
                connect(peripheral.identifier)
                return
            }
            guard let mfgData = advertisementData[CBAdvertisementDataManufacturerDataKey] as? Data,
                  let packet = SafetyRopePacket.decode(manufacturerData: mfgData) else { return }
            receive(packet, rssi: RSSI.intValue)
        }
    }

    nonisolated func centralManager(_ central: CBCentralManager, didConnect peripheral: CBPeripheral) {
        MainActor.assumeIsolated {
            guard isActive, phones[peripheral.identifier] != nil else {
                central.cancelPeripheralConnection(peripheral)
                return
            }
            table.connected(peripheral.identifier, nowMs: nowMs)
            peripheral.delegate = self
            peripheral.discoverServices([Self.serviceUUID])
        }
    }

    nonisolated func centralManager(_ central: CBCentralManager, didFailToConnect peripheral: CBPeripheral, error: Error?) {
        MainActor.assumeIsolated {
            table.rest(peripheral.identifier, untilMs: nowMs + RopeLinkTable.visitPauseMs)
        }
    }

    nonisolated func centralManager(_ central: CBCentralManager, didDisconnectPeripheral peripheral: CBPeripheral, error: Error?) {
        MainActor.assumeIsolated {
            guard isActive, linkBroke(peripheral.identifier) else { return }
            connect(peripheral.identifier)
        }
    }
}

// MARK: - CBPeripheralDelegate

extension BleSafetyRopeManager: CBPeripheralDelegate {
    nonisolated func peripheral(_ peripheral: CBPeripheral, didDiscoverServices error: Error?) {
        MainActor.assumeIsolated {
            guard let service = peripheral.services?.first(where: { $0.uuid == Self.serviceUUID }) else {
                rest(peripheral.identifier, forMs: RopeLinkTable.missingServicePauseMs)
                return
            }
            peripheral.discoverCharacteristics([Self.packetCharacteristicUUID], for: service)
        }
    }

    nonisolated func peripheral(_ peripheral: CBPeripheral, didDiscoverCharacteristicsFor service: CBService, error: Error?) {
        MainActor.assumeIsolated {
            guard let char = Self.packetCharacteristic(of: peripheral) else {
                rest(peripheral.identifier, forMs: RopeLinkTable.missingServicePauseMs)
                return
            }
            peripheral.readValue(for: char)
            peripheral.setNotifyValue(true, for: char)
        }
    }

    nonisolated func peripheral(_ peripheral: CBPeripheral, didUpdateValueFor characteristic: CBCharacteristic, error: Error?) {
        MainActor.assumeIsolated {
            guard error == nil, let data = characteristic.value else { return }
            receive(data, from: peripheral)
        }
    }

    nonisolated func peripheral(_ peripheral: CBPeripheral, didReadRSSI RSSI: NSNumber, error: Error?) {
        MainActor.assumeIsolated {
            if error == nil { table.measured(peripheral.identifier, rssi: RSSI.intValue) }
        }
    }

    /// The teammate stopped the rope or closed the app.
    nonisolated func peripheral(_ peripheral: CBPeripheral, didModifyServices invalidatedServices: [CBService]) {
        MainActor.assumeIsolated {
            guard invalidatedServices.contains(where: { $0.uuid == Self.serviceUUID }) else { return }
            linkBroke(peripheral.identifier)
            rest(peripheral.identifier, forMs: RopeLinkTable.visitPauseMs)
        }
    }
}

// MARK: - CBPeripheralManagerDelegate

extension BleSafetyRopeManager: CBPeripheralManagerDelegate {
    nonisolated func peripheralManagerDidUpdateState(_ peripheral: CBPeripheralManager) {
        MainActor.assumeIsolated {
            if peripheral.state == .poweredOn && isActive { beginAdvertising() }
        }
    }

    nonisolated func peripheralManager(_ peripheral: CBPeripheralManager, didReceiveRead request: CBATTRequest) {
        MainActor.assumeIsolated {
            guard isActive || goodbye != nil, request.characteristic.uuid == Self.packetCharacteristicUUID else {
                peripheral.respond(to: request, withResult: .attributeNotFound)
                return
            }
            // A long value is fetched in parts. They must all come from the same packet.
            let central = request.central.identifier
            let data = request.offset == 0 ? currentReply().encode() : readReplies[central] ?? Data()
            guard request.offset <= data.count else {
                peripheral.respond(to: request, withResult: .invalidOffset)
                return
            }
            readReplies[central] = data
            request.value = data.subdata(in: request.offset..<data.count)
            peripheral.respond(to: request, withResult: .success)
            stayAwakeUntilNextSend()
        }
    }
}
