import SwiftUI

struct TeamView: View {
    @EnvironmentObject private var viewModel: MainViewModel
    @State private var roomNameInput = ""
    @State private var joinCodeInput = ""
    @State private var showQrScanner = false
    @State private var showQrShare = false

    var body: some View {
        let s = viewModel.strings
        let units = viewModel.settingsStore.settings.unitSystem
        let backend = viewModel.teamBackend

        NavigationStack {
            List {
                // Quick Safety & AR Tools
                Section(s.safetyToolsTitle) {
                    Button {
                        viewModel.showArPeakFinder = true
                    } label: {
                        Label(s.arTitle, systemImage: "camera.viewfinder")
                    }

                    Button {
                        viewModel.showWatchSheet = true
                    } label: {
                        HStack {
                            Label(s.watchTitle, systemImage: "timer")
                            Spacer()
                            if viewModel.watchSessionManager.isActive {
                                Text(s.watchActive)
                                    .font(.caption.weight(.semibold))
                                    .foregroundColor(.green)
                            }
                        }
                    }

                    Button(role: .destructive) {
                        viewModel.showSosSheet = true
                    } label: {
                        Label(s.sosTitle, systemImage: "sos.circle.fill")
                    }
                }

                // Team Live Sharing (Local Demo Mode)
                Section(s.teamTitle) {
                    if let room = backend.activeRoom {
                        VStack(alignment: .leading, spacing: 6) {
                            HStack {
                                Text(room.name)
                                    .font(.headline)
                                Spacer()
                                Text(room.inviteCode)
                                    .font(.caption.weight(.bold).monospaced())
                                    .padding(.horizontal, 8)
                                    .padding(.vertical, 3)
                                    .background(Color.accentColor.opacity(0.15))
                                    .clipShape(Capsule())
                            }
                            HStack(spacing: 12) {
                                Button {
                                    showQrShare = true
                                } label: {
                                    Label(s.teamShowQr, systemImage: "qrcode")
                                }
                                .buttonStyle(.bordered)
                                Button {
                                    viewModel.launchTeamMultiReplay()
                                } label: {
                                    Label(s.teamMultiReplay, systemImage: "play.circle")
                                }
                                .buttonStyle(.bordered)
                                Spacer()
                                Button(s.teamLeave, role: .destructive) {
                                    viewModel.leaveTeam()
                                }
                            }
                            .font(.caption)
                        }

                        ForEach(backend.members) { member in
                            HStack {
                                Circle()
                                    .fill(Color(hex: member.color))
                                    .frame(width: 10, height: 10)
                                Text(member.name)
                                    .font(.subheadline.weight(.medium))
                                if member.isLeader {
                                    Text("★")
                                        .font(.caption)
                                        .foregroundColor(.orange)
                                }
                                Spacer()
                                if let myLoc = viewModel.locationManager.userLocation, member.id != "ios-me" {
                                    let d = GeoUtils.haversineDistanceMeters(lat1: myLoc.lat, lon1: myLoc.lon, lat2: member.lat, lon2: member.lon)
                                    Text(UnitFormatter.formatDistance(d, units: units))
                                        .font(.caption.monospacedDigit())
                                        .foregroundColor(.secondary)
                                }
                            }
                        }
                    } else {
                        TextField(s.teamRoomNamePlaceholder, text: $roomNameInput)
                        Button {
                            viewModel.createTeam(name: roomNameInput)
                        } label: {
                            Label(s.teamCreate, systemImage: "person.badge.plus")
                        }
                        .buttonStyle(.borderedProminent)

                        HStack(spacing: 8) {
                            TextField(s.teamJoinCodePlaceholder, text: $joinCodeInput)
                                .textFieldStyle(.roundedBorder)
                                .textInputAutocapitalization(.characters)
                            Button(s.teamJoin) {
                                viewModel.joinTeam(code: joinCodeInput)
                            }
                            .buttonStyle(.bordered)
                            Button {
                                showQrScanner = true
                            } label: {
                                Image(systemName: "qrcode.viewfinder")
                            }
                            .buttonStyle(.bordered)
                        }
                    }
                }

                // Offline BLE Safety Rope
                Section {
                    BleSafetyRopeCard(
                        manager: viewModel.bleSafetyRope,
                        units: units,
                        strings: s
                    )
                }
            }
            .navigationTitle(s.tabTeam)
            .toolbar {
                ToolbarItem(placement: .navigationBarTrailing) {
                    Button {
                        viewModel.showSettings = true
                    } label: {
                        Image(systemName: "gearshape")
                    }
                }
            }
            .sheet(isPresented: $showQrScanner) {
                QrScannerSheet { scanned in
                    if let code = TeamQrHelper.parseJoinCode(from: scanned) {
                        viewModel.joinTeam(code: code)
                    }
                }
            }
            .sheet(isPresented: $showQrShare) {
                if let code = backend.activeRoom?.inviteCode {
                    QrShareSheet(code: code, title: s.teamShowQr, closeLabel: s.close)
                }
            }
        }
    }
}

private struct QrShareSheet: View {
    let code: String
    let title: String
    let closeLabel: String
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        let joinURL = TeamQrHelper.joinURL(for: code)
        NavigationStack {
            VStack(spacing: 16) {
                if let img = TeamQrHelper.generateQrImage(for: joinURL) {
                    Image(uiImage: img)
                        .interpolation(.none)
                        .resizable()
                        .scaledToFit()
                        .frame(width: 220, height: 220)
                        .padding()
                        .background(Color.white)
                        .clipShape(RoundedRectangle(cornerRadius: 12))
                }
                Text(code)
                    .font(.title2.weight(.bold).monospaced())
                Text(joinURL)
                    .font(.caption)
                    .foregroundColor(.secondary)
            }
            .navigationTitle(title)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .navigationBarTrailing) {
                    Button(closeLabel) { dismiss() }
                }
            }
        }
        .presentationDetents([.medium])
    }
}

private extension Color {
    init(hex: String) {
        let cleaned = hex.trimmingCharacters(in: CharacterSet.alphanumerics.inverted)
        var int: UInt64 = 0
        Scanner(string: cleaned).scanHexInt64(&int)
        let r = Double((int >> 16) & 0xFF) / 255.0
        let g = Double((int >> 8) & 0xFF) / 255.0
        let b = Double(int & 0xFF) / 255.0
        self.init(red: r, green: g, blue: b)
    }
}
