import SwiftUI

/// Team tab (NATIVE-SCREENS 6): Safety card (SOS, safety watch, AR) → team location sharing →
/// BLE safety rope. Content 640 wide at most, centered.
struct TeamView: View {
    @EnvironmentObject private var viewModel: MainViewModel
    @State private var roomNameInput = ""
    @State private var joinCodeInput = ""
    @State private var showQrScanner = false
    @State private var showQrShare = false
    @State private var scannedInvalidQr = false
    @State private var showInvalidQrAlert = false
    @State private var confirmLeave = false

    var body: some View {
        let s = viewModel.strings

        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: GS.Space.s12) {
                    safetyCard(strings: s)
                    TeamSharingCard(
                        backend: viewModel.teamBackend,
                        strings: s,
                        roomNameInput: $roomNameInput,
                        joinCodeInput: $joinCodeInput,
                        onCreate: { viewModel.createTeam(name: roomNameInput) },
                        onJoin: { viewModel.joinTeam(code: joinCodeInput) },
                        onScan: { showQrScanner = true },
                        onShowQr: { showQrShare = true },
                        onMultiReplay: { viewModel.launchTeamMultiReplay() },
                        onLeave: { confirmLeave = true }
                    )
                    BleSafetyRopeCard(
                        manager: viewModel.bleSafetyRope,
                        units: viewModel.settingsStore.settings.unitSystem,
                        strings: s
                    )
                }
                .padding(.horizontal, GS.Space.s16)
                .padding(.vertical, GS.Space.s8)
                .frame(maxWidth: GS.Size.contentMaxWidth)
                .frame(maxWidth: .infinity)
            }
            .scrollDismissesKeyboard(.interactively)
            .background(GS.Color.bg.ignoresSafeArea())
            .navigationTitle(s.tabTeam)
            .toolbar {
                ToolbarItem(placement: .navigationBarTrailing) {
                    Button {
                        viewModel.showSettings = true
                    } label: {
                        Image(systemName: "gearshape")
                            .frame(minWidth: GS.Size.tapMin, minHeight: GS.Size.tapMin)
                    }
                    .accessibilityLabel(Text(s.settings))
                }
            }
            .sheet(isPresented: $showQrScanner, onDismiss: {
                // The scanner calls back and then dismisses itself; show the error only after.
                if scannedInvalidQr {
                    scannedInvalidQr = false
                    showInvalidQrAlert = true
                }
            }) {
                QrScannerSheet { scanned in
                    if let code = TeamQrHelper.parseJoinCode(from: scanned) {
                        viewModel.joinTeam(code: code)
                    } else {
                        scannedInvalidQr = true
                    }
                }
            }
            .sheet(isPresented: $showQrShare) {
                if let code = viewModel.teamBackend.activeRoom?.inviteCode {
                    QrShareSheet(code: code, title: s.teamShowQr, closeLabel: s.close)
                }
            }
            .alert(s.teamQrInvalid, isPresented: $showInvalidQrAlert) {
                Button(s.confirm, role: .cancel) {}
            }
            .confirmationDialog(
                s.teamLeaveConfirm(viewModel.teamBackend.activeRoom?.name ?? ""),
                isPresented: $confirmLeave,
                titleVisibility: .visible
            ) {
                Button(s.teamLeaveTeam, role: .destructive) {
                    viewModel.leaveTeam()
                }
                Button(s.cancel, role: .cancel) {}
            }
        }
    }

    // MARK: Safety card (TM1–TM3, TM16)

    private func safetyCard(strings s: AppStrings) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            Text(s.teamSafetyTitle)
                .font(GS.Font.title3)
                .foregroundColor(GS.Color.text)
                .accessibilityAddTraits(.isHeader)
                .padding(.bottom, GS.Space.s12)

            // DESIGN 5.3a SOS bar: red, 56 tall, 16 away from everything else.
            Button {
                viewModel.presentSos()
            } label: {
                HStack(spacing: GS.Space.s8) {
                    Image(systemName: "sos.circle.fill")
                        .font(.system(size: GS.Size.iconMd, weight: .bold))
                        .accessibilityHidden(true)
                    Text(s.sosTitle)
                        .font(GS.Font.headline.weight(.bold))
                        .multilineTextAlignment(.center)
                }
                .foregroundColor(GS.Color.onSos)
                .padding(.horizontal, GS.Space.s16)
                .frame(maxWidth: .infinity, minHeight: GS.Size.tapPrimary)
                .background(RoundedRectangle(cornerRadius: GS.Radius.md, style: .continuous).fill(GS.Color.sos))
                .contentShape(RoundedRectangle(cornerRadius: GS.Radius.md, style: .continuous))
            }
            .buttonStyle(.plain)
            .padding(.bottom, GS.Space.s16)

            Button {
                viewModel.showWatchSheet = true
            } label: {
                TeamToolRow(systemImage: "timer", title: s.watchTitle) {
                    WatchStatusTrailing(watch: viewModel.watchSessionManager, strings: s)
                }
            }
            .buttonStyle(.plain)

            Divider().overlay(GS.Color.border).padding(.leading, 52)

            Button {
                viewModel.showArPeakFinder = true
            } label: {
                TeamToolRow(systemImage: "camera.viewfinder", title: s.teamArTitle) {
                    Image(systemName: "chevron.right")
                        .font(.system(size: 13, weight: .semibold))
                        .foregroundColor(GS.Color.text3)
                        .accessibilityHidden(true)
                }
            }
            .buttonStyle(.plain)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .gsCard(cornerRadius: GS.Radius.lg)
    }
}

/// A tappable row in the Safety card: 28 pt icon, title, one trailing control.
private struct TeamToolRow<Trailing: View>: View {
    let systemImage: String
    let title: String
    @ViewBuilder let trailing: () -> Trailing

    var body: some View {
        HStack(spacing: GS.Space.s12) {
            Image(systemName: systemImage)
                .font(.system(size: GS.Size.iconSm, weight: .semibold))
                .foregroundColor(GS.Color.accent)
                .frame(width: 40, height: 40)
                .background(Circle().fill(GS.Color.accentSoft))
                .accessibilityHidden(true)
            Text(title)
                .font(GS.Font.headline)
                .foregroundColor(GS.Color.text)
                .fixedSize(horizontal: false, vertical: true)
            Spacer(minLength: GS.Space.s8)
            trailing()
        }
        .frame(maxWidth: .infinity, minHeight: 56, alignment: .leading)
        .contentShape(Rectangle())
        .accessibilityElement(children: .combine)
    }
}

/// TM2 trailing: "Active · 1:20 left" (success; warning in the last 15 min), overdue (danger),
/// or a chevron when no watch runs. Observes the manager for the per-second countdown.
private struct WatchStatusTrailing: View {
    @ObservedObject var watch: WatchSessionManager
    let strings: AppStrings

    var body: some View {
        if watch.isActive {
            if watch.remainingSec >= 0 {
                GSChip(
                    text: strings.teamWatchRemaining(UnitFormatter.formatDuration(watch.remainingSec)),
                    systemImage: "timer",
                    tone: watch.remainingSec < 15 * 60 ? .warning : .success
                )
            } else {
                GSChip(
                    text: strings.watchOverdue(UnitFormatter.formatDuration(-watch.remainingSec)),
                    systemImage: "exclamationmark.triangle.fill",
                    tone: .danger
                )
            }
        } else {
            Image(systemName: "chevron.right")
                .font(.system(size: 13, weight: .semibold))
                .foregroundColor(GS.Color.text3)
                .accessibilityHidden(true)
        }
    }
}

// MARK: Team location sharing card (TM4–TM13, TM15)

private struct TeamSharingCard: View {
    @EnvironmentObject private var viewModel: MainViewModel
    @ObservedObject var backend: LocalDemoTeamBackend
    let strings: AppStrings
    @Binding var roomNameInput: String
    @Binding var joinCodeInput: String
    let onCreate: () -> Void
    let onJoin: () -> Void
    let onScan: () -> Void
    let onShowQr: () -> Void
    let onMultiReplay: () -> Void
    let onLeave: () -> Void

    var body: some View {
        let s = strings
        VStack(alignment: .leading, spacing: GS.Space.s12) {
            ViewThatFits(in: .horizontal) {
                HStack(spacing: GS.Space.s8) { header(strings: s) }
                VStack(alignment: .leading, spacing: GS.Space.s8) { header(strings: s) }
            }

            if let room = backend.activeRoom {
                joined(room: room, strings: s)
            } else {
                notJoined(strings: s)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .gsCard(cornerRadius: GS.Radius.lg)
    }

    @ViewBuilder
    private func header(strings s: AppStrings) -> some View {
        Text(s.teamSharingTitle)
            .font(GS.Font.title3)
            .foregroundColor(GS.Color.text)
            .fixedSize(horizontal: false, vertical: true)
            .accessibilityAddTraits(.isHeader)
        GSChip(text: s.teamDemoTag, systemImage: "testtube.2")
    }

    // Joined: team name, invite code, members, group replay, leave.
    @ViewBuilder
    private func joined(room: TeamRoom, strings s: AppStrings) -> some View {
        Text(room.name)
            .font(GS.Font.title3)
            .foregroundColor(GS.Color.text)
            .fixedSize(horizontal: false, vertical: true)

        ViewThatFits(in: .horizontal) {
            HStack(spacing: GS.Space.s12) { inviteCode(room: room, strings: s); qrButton(strings: s) }
            VStack(alignment: .leading, spacing: GS.Space.s8) { inviteCode(room: room, strings: s); qrButton(strings: s) }
        }
        .padding(GS.Space.s12)
        .background(RoundedRectangle(cornerRadius: GS.Radius.md, style: .continuous).fill(GS.Color.sunken))

        VStack(spacing: 0) {
            ForEach(Array(backend.members.enumerated()), id: \.element.id) { index, member in
                if index > 0 {
                    Divider().overlay(GS.Color.border).padding(.leading, 44)
                }
                memberRow(member, strings: s)
            }
        }

        Button(action: onMultiReplay) {
            Label(s.teamMultiReplay, systemImage: "play.circle")
        }
        .buttonStyle(.gsSecondary)

        Button(action: onLeave) {
            Label(s.teamLeaveTeam, systemImage: "rectangle.portrait.and.arrow.right")
                .foregroundColor(GS.Color.danger)
        }
        .buttonStyle(.gsSecondary)
    }

    private func inviteCode(room: TeamRoom, strings s: AppStrings) -> some View {
        VStack(alignment: .leading, spacing: GS.Space.s2) {
            Text(s.teamInviteCode)
                .font(GS.Font.statLabel)
                .foregroundColor(GS.Color.text2)
            Text(room.inviteCode)
                .font(GS.Font.title2.monospaced())
                .foregroundColor(GS.Color.text)
                .textSelection(.enabled)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .combine)
    }

    private func qrButton(strings s: AppStrings) -> some View {
        Button(action: onShowQr) {
            Label(s.teamShowQr, systemImage: "qrcode")
        }
        .buttonStyle(GSSecondaryButtonStyle(fullWidth: false))
    }

    private func memberRow(_ member: TeamMember, strings s: AppStrings) -> some View {
        let units = viewModel.settingsStore.settings.unitSystem
        var distanceText: String?
        if let myLoc = viewModel.locationManager.userLocation, member.id != "ios-me" {
            let d = GeoUtils.haversineDistanceMeters(lat1: myLoc.lat, lon1: myLoc.lon, lat2: member.lat, lon2: member.lon)
            distanceText = UnitFormatter.formatDistance(d, units: units)
        }
        let spokenName = member.isLeader ? member.name + s.t("，", "、", ", ") + s.teamLeaderTag : member.name
        let initial = member.name.first.map { String($0).uppercased() } ?? "?"
        let darkText = GSActivityFormat.prefersDarkText(onHex: member.color)

        return HStack(spacing: GS.Space.s12) {
            Text(initial)
                .font(GS.Font.subhead.weight(.bold))
                .foregroundColor(darkText ? GS.Color.Avatar.dark : GS.Color.Avatar.light)
                .frame(width: 32, height: 32)
                .background(Circle().fill(Color(teamHex: member.color)))
            Text(member.name)
                .font(GS.Font.headline)
                .foregroundColor(GS.Color.text)
                .fixedSize(horizontal: false, vertical: true)
            if member.isLeader {
                GSChip(text: s.teamLeaderTag, systemImage: "star.fill", tone: .accent)
            }
            Spacer(minLength: GS.Space.s8)
            if let distanceText {
                Text(distanceText)
                    .font(GS.Font.subhead.monospacedDigit())
                    .foregroundColor(GS.Color.text2)
            }
        }
        .frame(maxWidth: .infinity, minHeight: 56, alignment: .leading)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(Text(distanceText.map { s.a11yMemberDistance(spokenName, $0) } ?? spokenName))
    }

    // Not joined: create, or join with a code / QR.
    @ViewBuilder
    private func notJoined(strings s: AppStrings) -> some View {
        TeamTextField(placeholder: s.teamRoomNamePlaceholder, text: $roomNameInput, monospaced: false)

        Button(action: onCreate) {
            Label(s.teamCreate, systemImage: "person.badge.plus")
        }
        .buttonStyle(.gsPrimary)

        Text(s.teamJoinDivider)
            .font(GS.Font.subhead)
            .foregroundColor(GS.Color.text2)
            .frame(maxWidth: .infinity)
            .padding(.top, GS.Space.s4)

        ViewThatFits(in: .horizontal) {
            HStack(spacing: GS.Space.s8) { joinControls(strings: s) }
            VStack(alignment: .leading, spacing: GS.Space.s8) { joinControls(strings: s) }
        }
    }

    @ViewBuilder
    private func joinControls(strings s: AppStrings) -> some View {
        TeamTextField(placeholder: s.teamJoinCodePlaceholder, text: $joinCodeInput, monospaced: true)
            .frame(minWidth: 140)
        HStack(spacing: GS.Space.s8) {
            Button(s.teamJoin, action: onJoin)
                .buttonStyle(GSSecondaryButtonStyle(fullWidth: false))
            Button(action: onScan) {
                Image(systemName: "qrcode.viewfinder")
                    .font(.system(size: GS.Size.iconSm, weight: .semibold))
                    .foregroundColor(GS.Color.text)
                    .frame(width: GS.Size.tapMin, height: GS.Size.tapMin)
                    .background(RoundedRectangle(cornerRadius: GS.Radius.md, style: .continuous).fill(GS.Color.surface2))
                    .overlay(RoundedRectangle(cornerRadius: GS.Radius.md, style: .continuous).strokeBorder(GS.Color.border, lineWidth: 1))
                    .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityLabel(Text(s.a11yScanQr))
        }
    }
}

/// Input field: 48 tall, sunken fill plus a strong border (DESIGN 2.3: the border alone is < 3:1).
private struct TeamTextField: View {
    let placeholder: String
    @Binding var text: String
    let monospaced: Bool

    var body: some View {
        TextField(placeholder, text: $text)
            .font(monospaced ? GS.Font.body.monospaced() : GS.Font.body)
            .textInputAutocapitalization(monospaced ? .characters : .sentences)
            .autocorrectionDisabled(monospaced)
            .submitLabel(.done)
            .foregroundColor(GS.Color.text)
            .padding(.horizontal, GS.Space.s12)
            .frame(minHeight: GS.Size.tapMin)
            .background(RoundedRectangle(cornerRadius: GS.Radius.md, style: .continuous).fill(GS.Color.sunken))
            .overlay(RoundedRectangle(cornerRadius: GS.Radius.md, style: .continuous).strokeBorder(GS.Color.borderStrong, lineWidth: 1))
    }
}

// MARK: QR share sheet (QS1–QS5)

private struct QrShareSheet: View {
    let code: String
    let title: String
    let closeLabel: String
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        let joinURL = TeamQrHelper.joinURL(for: code)
        NavigationStack {
            ScrollView {
                VStack(spacing: GS.Space.s16) {
                    if let img = TeamQrHelper.generateQrImage(for: joinURL) {
                        // Always on white, also in dark mode: scanners need the contrast.
                        Image(uiImage: img)
                            .interpolation(.none)
                            .resizable()
                            .scaledToFit()
                            .frame(width: 220, height: 220)
                            .padding(GS.Space.s16)
                            .background(Color.white)
                            .clipShape(RoundedRectangle(cornerRadius: GS.Radius.md, style: .continuous))
                            .accessibilityLabel(Text(title))
                    }
                    Text(code)
                        .font(GS.Font.title2.monospaced())
                        .foregroundColor(GS.Color.text)
                        .textSelection(.enabled)
                    Text(joinURL)
                        .font(GS.Font.footnote)
                        .foregroundColor(GS.Color.text2)
                        .multilineTextAlignment(.center)
                        .textSelection(.enabled)
                }
                .padding(GS.Space.s16)
                .frame(maxWidth: .infinity)
            }
            .background(GS.Color.bg.ignoresSafeArea())
            .navigationTitle(title)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .navigationBarTrailing) {
                    Button(closeLabel) { dismiss() }
                        .frame(minWidth: GS.Size.tapMin, minHeight: GS.Size.tapMin)
                }
            }
        }
        .presentationDetents([.medium])
    }
}

private extension GS.Color {
    /// Avatar initials: dark #0E1621 or white, whichever contrasts more with the member color.
    enum Avatar {
        static let dark = SwiftUI.Color(uiColor: GS.UIPalette.hex(0x0E1621))
        static let light = SwiftUI.Color(uiColor: GS.UIPalette.hex(0xFFFFFF))
    }
}

private extension Color {
    init(teamHex hex: String) {
        let cleaned = hex.trimmingCharacters(in: CharacterSet.alphanumerics.inverted)
        var int: UInt64 = 0
        Scanner(string: cleaned).scanHexInt64(&int)
        let r = Double((int >> 16) & 0xFF) / 255.0
        let g = Double((int >> 8) & 0xFF) / 255.0
        let b = Double(int & 0xFF) / 255.0
        self.init(red: r, green: g, blue: b)
    }
}
