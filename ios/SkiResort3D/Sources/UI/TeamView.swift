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
    @State private var scannedCode: String?
    @State private var confirmLeave = false
    /// The button that goes with the text field in use. The keyboard must not cover it.
    @State private var keepVisible: String?

    var body: some View {
        let s = viewModel.strings

        NavigationStack {
            ScrollViewReader { page in
                ScrollView {
                    VStack(alignment: .leading, spacing: GS.Space.s12) {
                        safetyCard(strings: s)
                        TeamSharingCard(
                            backend: viewModel.teamBackend,
                            strings: s,
                            roomNameInput: $roomNameInput,
                            joinCodeInput: $joinCodeInput,
                            keepVisible: $keepVisible,
                            onCreate: { viewModel.createTeam(name: roomNameInput) },
                            onJoin: { viewModel.useInviteCode(joinCodeInput, agreed: true) },
                            onScan: { showQrScanner = true },
                            onShowQr: { showQrShare = true },
                            onEditProfile: { viewModel.showTeamProfile = true },
                            onLeave: { confirmLeave = true }
                        )
                        if viewModel.teamBackend.activeRoom != nil {
                            MeetupCard(center: viewModel.teamBackend.meetups, backend: viewModel.teamBackend, strings: s)
                            BleSafetyRopeCard(
                                manager: viewModel.bleSafetyRope,
                                team: viewModel.teamBackend,
                                units: viewModel.settingsStore.settings.unitSystem,
                                strings: s
                            )
                        }
                    }
                    .padding(.horizontal, GS.Space.s16)
                    .padding(.vertical, GS.Space.s8)
                    .frame(maxWidth: GS.Size.contentMaxWidth)
                    .frame(maxWidth: .infinity)
                }
                .onReceive(NotificationCenter.default.publisher(for: UIResponder.keyboardDidShowNotification)) { _ in
                    if let keepVisible { withAnimation { page.scrollTo(keepVisible) } }
                }
                .onChange(of: keepVisible) { button in
                    if let button { withAnimation { page.scrollTo(button) } }
                }
            }
            .scrollDismissesKeyboard(.interactively)
            .background(GS.Color.bg.ignoresSafeArea())
            .modifier(TabBottomBars())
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
                } else if let code = scannedCode {
                    scannedCode = nil
                    viewModel.useInviteCode(code, agreed: true)
                }
            }) {
                QrScannerSheet { scanned in
                    if let code = TeamQrHelper.parseJoinCode(from: scanned) {
                        scannedCode = code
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
            .sheet(isPresented: $viewModel.showTeamProfile, onDismiss: viewModel.teamProfileClosed) {
                TeamProfileSheet(backend: viewModel.teamBackend, strings: s)
            }
            .modifier(TripProblemAlert(model: viewModel.trips, strings: s, isFront: viewModel.selectedTab == .team))
            .modifier(TeamAlerts(backend: viewModel.teamBackend, strings: s))
            .alert(s.teamQrInvalid, isPresented: $showInvalidQrAlert) {
                Button(s.confirm, role: .cancel) {}
            }
            .confirmationDialog(
                viewModel.teamIsTrip ? s.tripStopUsingConfirm : s.teamLeaveConfirm(viewModel.teamBackend.activeRoom?.name ?? ""),
                isPresented: $confirmLeave,
                titleVisibility: .visible
            ) {
                if viewModel.teamIsTrip {
                    Button(s.tripStopUsing, role: .destructive) { viewModel.stopUsingTripAsTeam() }
                } else {
                    Button(s.teamLeaveTeam, role: .destructive) { viewModel.leaveTeam() }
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
                        .layoutPriority(1)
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
                    systemImage: watch.remindersOff ? "bell.slash.fill" : "timer",
                    tone: watch.remindersOff || watch.remainingSec < 15 * 60 ? .warning : .success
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
    @ObservedObject var backend: LiveTeamBackend
    let strings: AppStrings
    @Binding var roomNameInput: String
    @Binding var joinCodeInput: String
    @Binding var keepVisible: String?
    let onCreate: () -> Void
    let onJoin: () -> Void
    let onScan: () -> Void
    let onShowQr: () -> Void
    let onEditProfile: () -> Void
    let onLeave: () -> Void
    @State private var memberToRemove: TeamMember?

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
        .confirmationDialog(
            s.teamRemoveConfirm(memberToRemove?.name ?? ""),
            isPresented: Binding(get: { memberToRemove != nil }, set: { if !$0 { memberToRemove = nil } }),
            titleVisibility: .visible,
            presenting: memberToRemove
        ) { member in
            Button(s.teamRemoveMember, role: .destructive) {
                Task { await backend.remove(member.id) }
            }
            Button(s.cancel, role: .cancel) {}
        } message: { _ in
            Text(s.teamRemoveNewCode)
        }
    }

    @ViewBuilder
    private func header(strings s: AppStrings) -> some View {
        Text(s.teamSharingTitle)
            .font(GS.Font.title3)
            .foregroundColor(GS.Color.text)
            .fixedSize(horizontal: false, vertical: true)
            .accessibilityAddTraits(.isHeader)
        HelpButton(topic: "team", strings: s)
        if backend.activeRoom != nil {
            switch backend.connection {
            case .online: GSChip(text: s.teamOnline, systemImage: "checkmark.circle.fill", tone: .success)
            case .connecting: GSChip(text: s.teamConnecting, systemImage: "arrow.triangle.2.circlepath")
            case .offline: GSChip(text: s.teamOffline, systemImage: "wifi.slash", tone: .warning)
            }
        }
    }

    // Joined: team name, invite code, my sharing switch, members, leave.
    @ViewBuilder
    private func joined(room: TeamRoom, strings s: AppStrings) -> some View {
        if !room.name.isEmpty {
            Text(room.name)
                .font(GS.Font.title3)
                .foregroundColor(GS.Color.text)
                .fixedSize(horizontal: false, vertical: true)
        }

        ViewThatFits(in: .horizontal) {
            HStack(spacing: GS.Space.s12) { inviteCode(room: room, strings: s); qrButton(strings: s) }
            VStack(alignment: .leading, spacing: GS.Space.s8) { inviteCode(room: room, strings: s); qrButton(strings: s) }
        }
        .padding(GS.Space.s12)
        .background(RoundedRectangle(cornerRadius: GS.Radius.md, style: .continuous).fill(GS.Color.sunken))

        if backend.isSos {
            TeamSosNotice(strings: s, delivery: backend.sosDelivery) { viewModel.setTeamSos(false) }
        }

        Toggle(isOn: Binding(get: { backend.sharesWhileRecording }, set: { backend.setSharesWhileRecording($0) })) {
            VStack(alignment: .leading, spacing: GS.Space.s2) {
                Text(s.teamShareMine)
                    .font(GS.Font.headline)
                    .foregroundColor(GS.Color.text)
                Text(sharingDetail(strings: s))
                    .font(GS.Font.footnote)
                    .foregroundColor(GS.Color.text2)
            }
            .fixedSize(horizontal: false, vertical: true)
        }
        .tint(GS.Color.accent)
        .frame(minHeight: GS.Size.tapMin)

        if backend.recording == .idle && backend.sharesWhileRecording {
            Button { viewModel.startRecording(activityType: .ski) } label: {
                Label(s.startRecording, systemImage: "record.circle.fill")
            }
            .buttonStyle(.gsSecondary)
        }

        if backend.connection == .offline {
            Text(s.teamOfflineHint)
                .font(GS.Font.footnote)
                .foregroundColor(GS.Color.warning)
                .fixedSize(horizontal: false, vertical: true)
        }

        // Redrawn every 30 s so "5 min ago" stays true without new data.
        TimelineView(.periodic(from: .now, by: 30)) { timeline in
            VStack(spacing: 0) {
                ForEach(Array(backend.members.enumerated()), id: \.element.id) { index, member in
                    if index > 0 {
                        Divider().overlay(GS.Color.border).padding(.leading, 52)
                    }
                    memberRow(member, now: timeline.date, strings: s)
                }
            }
        }

        if viewModel.teamIsTrip {
            Text(s.tripTripTeamNote)
                .font(GS.Font.footnote)
                .foregroundColor(GS.Color.text2)
                .fixedSize(horizontal: false, vertical: true)
        }

        Button(action: onLeave) {
            Label(viewModel.teamIsTrip ? s.tripStopUsing : s.teamLeaveTeam, systemImage: "rectangle.portrait.and.arrow.right")
                .foregroundColor(GS.Color.danger)
        }
        .buttonStyle(.gsSecondary)
        .disabled(backend.isBusy)
    }

    private func sharingDetail(strings s: AppStrings) -> String {
        if backend.isSos { return s.teamShareSos }
        if backend.isSharing { return s.teamShareMineOn }
        if backend.isRemovingPosition { return s.teamShareMineRemoving }
        if !backend.sharesWhileRecording { return s.teamShareMineOff }
        return backend.recording == .paused ? s.teamShareMinePaused : s.teamShareMineWaiting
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

    private func memberRow(_ member: TeamMember, now: Date, strings s: AppStrings) -> some View {
        let isMe = member.id == backend.myId
        let name = isMe ? s.teamYou(member.name) : member.name
        let detail = memberDetail(member, isMe: isMe, now: now, strings: s)
        let spokenName = member.isLeader ? name + s.t("，", "、", ", ", ", ") + s.teamLeaderTag : name

        return HStack(spacing: GS.Space.s12) {
            HStack(spacing: GS.Space.s12) {
                TeamAvatarView(
                    name: member.name,
                    color: member.color,
                    emoji: member.emoji,
                    photo: member.photoVersion.isEmpty ? nil : backend.photos[member.photoVersion]
                )
                VStack(alignment: .leading, spacing: GS.Space.s2) {
                    Text(name)
                        .font(GS.Font.headline)
                        .foregroundColor(GS.Color.text)
                        .fixedSize(horizontal: false, vertical: true)
                    Text(detail)
                        .font(GS.Font.subhead.monospacedDigit())
                        .foregroundColor(member.isSos ? GS.Color.danger : GS.Color.text2)
                        .fixedSize(horizontal: false, vertical: true)
                }
                Spacer(minLength: GS.Space.s8)
                if member.isLeader {
                    GSChip(text: s.teamLeaderTag, systemImage: "star.fill", tone: .accent)
                }
            }
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(Text(spokenName + s.t("，", "、", ", ", ", ") + detail))

            if isMe {
                Button(action: onEditProfile) { rowIcon("pencil") }
                    .buttonStyle(.plain)
                    .accessibilityLabel(Text(s.teamProfileTitle))
            } else if backend.isLeader {
                Menu {
                    Button {
                        Task { await backend.makeLeader(member.id) }
                    } label: {
                        Label(s.teamMakeLeader, systemImage: "star")
                    }
                    Button(role: .destructive) {
                        memberToRemove = member
                    } label: {
                        Label(s.teamRemoveMember, systemImage: "person.badge.minus")
                    }
                } label: {
                    rowIcon("ellipsis")
                }
                .accessibilityLabel(Text(s.a11yMemberActions(member.name)))
            }
        }
        .frame(maxWidth: .infinity, minHeight: 60, alignment: .leading)
    }

    private func rowIcon(_ systemImage: String) -> some View {
        Image(systemName: systemImage)
            .font(.system(size: GS.Size.iconSm, weight: .semibold))
            .foregroundColor(GS.Color.text2)
            .frame(width: GS.Size.tapMin, height: GS.Size.tapMin)
            .contentShape(Rectangle())
    }

    private func memberDetail(_ member: TeamMember, isMe: Bool, now: Date, strings s: AppStrings) -> String {
        let called = ["SOS", member.sosAt.map { s.teamSosSentAt(MeetupTime.clock(Date(timeIntervalSince1970: Double($0) / 1000))) }]
        let sos = member.isSos ? called.compactMap { $0 }.joined(separator: " · ") + " · " : ""
        guard let position = member.position else {
            if member.isSos { return sos + s.teamNoPositionYet }
            return isMe && backend.isSharing ? s.teamLocating : s.teamNotSharing
        }
        let minutes = Int((now.timeIntervalSince1970 * 1000 - Double(position.updatedAtMs)) / 60_000)
        let time = minutes < 2 ? s.teamPositionNow : s.teamPositionMinutesAgo(minutes)
        let shown = member.isSos ? sos + s.teamPositionFrom(time) : time
        let age = position.isNearby ? shown + " · " + s.teamPositionNearby : shown
        guard !isMe, let mine = viewModel.locationManager.userLocation else { return age }
        let meters = GeoUtils.haversineDistanceMeters(lat1: mine.lat, lon1: mine.lon, lat2: position.lat, lon2: position.lon)
        return age + " · " + UnitFormatter.formatDistance(meters, units: viewModel.settingsStore.settings.unitSystem)
    }

    // Not joined: create, or join with a code / QR.
    @ViewBuilder
    private func notJoined(strings s: AppStrings) -> some View {
        Button(action: onEditProfile) {
            HStack {
                TeamProfileRow(backend: backend, strings: s)
                Spacer(minLength: GS.Space.s8)
                rowIcon("pencil")
            }
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityHint(Text(s.teamProfileTitle))

        Text(s.teamInviteBody)
            .font(GS.Font.footnote)
            .foregroundColor(GS.Color.text2)
            .fixedSize(horizontal: false, vertical: true)

        TeamTextField(placeholder: s.teamRoomNamePlaceholder, text: $roomNameInput, monospaced: false, button: "create", keepVisible: $keepVisible)

        Button(action: onCreate) {
            Label(s.teamCreate, systemImage: "person.badge.plus")
        }
        .buttonStyle(.gsPrimary)
        .id("create")
        .disabled(backend.isBusy)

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
        TeamTextField(placeholder: s.teamJoinCodePlaceholder, text: $joinCodeInput, monospaced: true, button: "join", keepVisible: $keepVisible)
            .frame(minWidth: 140)
        HStack(spacing: GS.Space.s8) {
            Button(s.teamJoin, action: onJoin)
                .buttonStyle(GSSecondaryButtonStyle(fullWidth: false))
                .disabled(backend.isBusy)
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
        .id("join")
    }
}

/// Input field: 48 tall, sunken fill plus a strong border (DESIGN 2.3: the border alone is < 3:1).
private struct TeamTextField: View {
    let placeholder: String
    @Binding var text: String
    let monospaced: Bool
    /// The id of the button that goes with it.
    let button: String
    @Binding var keepVisible: String?
    @FocusState private var isInUse: Bool

    var body: some View {
        TextField(placeholder, text: $text)
            .focused($isInUse)
            .onChange(of: isInUse) { inUse in
                if inUse { keepVisible = button } else if keepVisible == button { keepVisible = nil }
            }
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

/// While I call for help, and only with this ends the call.
private struct TeamSosNotice: View {
    let strings: AppStrings
    let delivery: SosDelivery
    let onEnd: () -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: GS.Space.s8) {
            Label(strings.teamSosOn, systemImage: "sos.circle.fill")
                .font(GS.Font.headline)
                .foregroundColor(GS.Color.danger)
                .fixedSize(horizontal: false, vertical: true)
            Text(strings.teamSosProgress(delivery))
                .font(GS.Font.footnote)
                .foregroundColor(GS.Color.text)
                .fixedSize(horizontal: false, vertical: true)
            Button(strings.teamSosEnd, action: onEnd)
                .buttonStyle(.gsSecondary)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(GS.Space.s12)
        .background(RoundedRectangle(cornerRadius: GS.Radius.md, style: .continuous).fill(GS.Color.sunken))
    }
}

// MARK: QR share sheet (QS1–QS5)

private struct QrShareSheet: View {
    @EnvironmentObject private var viewModel: MainViewModel
    let code: String
    let title: String
    let closeLabel: String
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        let s = viewModel.strings
        let link = TeamQrHelper.inviteURL(for: code)
        NavigationStack {
            ScrollView {
                VStack(spacing: GS.Space.s16) {
                    if let img = TeamQrHelper.generateQrImage(for: link.absoluteString) {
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
                    Text(s.tripInviteHint)
                        .font(GS.Font.body)
                        .foregroundColor(GS.Color.text2)
                        .multilineTextAlignment(.center)
                        .fixedSize(horizontal: false, vertical: true)
                    ShareLink(item: "\(s.teamInviteMessage)\n\(link.absoluteString)") { Label(s.tripShare, systemImage: "square.and.arrow.up") }
                        .buttonStyle(.gsPrimary)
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
        .presentationDetents([.medium, .large])
    }
}

// MARK: Alerts

/// What went wrong, and an invite link waiting for a yes.
private struct TeamAlerts: ViewModifier {
    @EnvironmentObject private var viewModel: MainViewModel
    @ObservedObject var backend: LiveTeamBackend
    let strings: AppStrings

    func body(content: Content) -> some View {
        let s = strings
        content
            .alert(
                backend.notice.map { s.teamNotice($0) } ?? "",
                isPresented: Binding(get: { backend.notice != nil }, set: { if !$0 { backend.notice = nil } })
            ) {
                Button(s.confirm, role: .cancel) {}
            }
            .alert(
                s.teamInviteTitle(viewModel.invitedTeamCode ?? ""),
                isPresented: Binding(
                    get: { viewModel.invitedTeamCode != nil },
                    set: { if !$0 { viewModel.invitedTeamCode = nil } }
                ),
                presenting: viewModel.invitedTeamCode
            ) { code in
                Button(s.teamJoin) { viewModel.joinTeam(code: code) }
                Button(s.cancel, role: .cancel) {}
            } message: { _ in
                Text(s.teamInviteBody)
            }
    }
}
