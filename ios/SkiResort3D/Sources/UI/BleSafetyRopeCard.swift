import SwiftUI
import UIKit

/// BLE safety rope card on the Team tab (NATIVE-SCREENS 6.1, BL1–BL10).
struct BleSafetyRopeCard: View {
    @ObservedObject var manager: BleSafetyRopeManager
    let units: UnitSystem
    let strings: AppStrings
    @State private var codeInput = "SNOW01"
    @State private var confirmSos = false
    @State private var lastProximity: [Int: RopeProximity] = [:]

    var body: some View {
        let s = strings
        VStack(alignment: .leading, spacing: GS.Space.s12) {
            ViewThatFits(in: .horizontal) {
                HStack(spacing: GS.Space.s8) {
                    header(strings: s)
                    Spacer(minLength: 0)
                    stateChip(strings: s)
                }
                VStack(alignment: .leading, spacing: GS.Space.s8) {
                    header(strings: s)
                    stateChip(strings: s)
                }
            }

            if !manager.isActive {
                ViewThatFits(in: .horizontal) {
                    HStack(spacing: GS.Space.s8) { startControls(strings: s) }
                    VStack(alignment: .leading, spacing: GS.Space.s8) { startControls(strings: s) }
                }
            } else {
                HStack(spacing: GS.Space.s8) {
                    Text("\(s.bleCodeLabel) \(manager.ropeCode)")
                        .font(GS.Font.headline.monospaced())
                        .foregroundColor(GS.Color.text)
                    Spacer(minLength: GS.Space.s8)
                    Button(role: .destructive) {
                        manager.stop()
                    } label: {
                        Text(s.bleStop)
                            .font(GS.Font.headline)
                            .foregroundColor(GS.Color.danger)
                            .padding(.horizontal, GS.Space.s12)
                            .frame(minWidth: GS.Size.tapMin, minHeight: GS.Size.tapMin)
                            .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                }

                ViewThatFits(in: .horizontal) {
                    HStack(spacing: GS.Space.s8) { toggles(strings: s) }
                    VStack(spacing: GS.Space.s8) { toggles(strings: s) }
                }

                if manager.peers.isEmpty {
                    VStack(spacing: GS.Space.s4) {
                        Image(systemName: "dot.radiowaves.left.and.right")
                            .font(.system(size: GS.Size.iconLg, weight: .regular))
                            .foregroundColor(GS.Color.text3)
                            .accessibilityHidden(true)
                        Text(s.bleNoPeersR2)
                            .font(GS.Font.headline)
                            .foregroundColor(GS.Color.text)
                        Text(s.bleNoPeersHint)
                            .font(GS.Font.subhead)
                            .foregroundColor(GS.Color.text2)
                    }
                    .multilineTextAlignment(.center)
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, GS.Space.s12)
                    .accessibilityElement(children: .combine)
                } else {
                    VStack(spacing: 0) {
                        ForEach(Array(manager.peers.enumerated()), id: \.element.id) { index, peer in
                            if index > 0 { Divider().overlay(GS.Color.border) }
                            peerRow(peer, strings: s)
                        }
                    }
                }
            }

            if manager.isActive && manager.notificationsOff {
                limitRow(s.bleNotificationsOff, systemImage: "bell.slash", color: GS.Color.warning)
            }
            limits(strings: s)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .gsCard(cornerRadius: GS.Radius.lg)
        .confirmationDialog(s.bleSosConfirm, isPresented: $confirmSos, titleVisibility: .visible) {
            Button(s.bleSosSend, role: .destructive) {
                manager.sosAlert = true
            }
            Button(s.cancel, role: .cancel) {}
        }
        .onChange(of: manager.peers) { peers in
            announceLostPeers(peers, strings: s)
        }
    }

    // MARK: Pieces

    private func limits(strings s: AppStrings) -> some View {
        VStack(alignment: .leading, spacing: GS.Space.s4) {
            ForEach(s.bleLimits, id: \.self) { line in
                limitRow(line, systemImage: "circle.fill", color: GS.Color.text2)
            }
        }
    }

    private func limitRow(_ text: String, systemImage: String, color: Color) -> some View {
        HStack(alignment: .firstTextBaseline, spacing: GS.Space.s8) {
            Image(systemName: systemImage)
                .font(systemImage == "circle.fill" ? .system(size: 5) : GS.Font.footnote)
                .accessibilityHidden(true)
            Text(text)
                .font(GS.Font.footnote)
                .fixedSize(horizontal: false, vertical: true)
        }
        .foregroundColor(color)
    }

    @ViewBuilder
    private func header(strings s: AppStrings) -> some View {
        Text(s.bleTitleR2)
            .font(GS.Font.title3)
            .foregroundColor(GS.Color.text)
            .fixedSize(horizontal: false, vertical: true)
            .accessibilityAddTraits(.isHeader)
        HelpButton(topic: "rope-ios", strings: s)
        GSChip(text: s.bleOfflineTag, systemImage: "wifi.slash")
    }

    private func stateChip(strings s: AppStrings) -> some View {
        GSChip(text: s.bleStateLabel(manager.bluetoothStateText), systemImage: "antenna.radiowaves.left.and.right")
    }

    @ViewBuilder
    private func startControls(strings s: AppStrings) -> some View {
        TextField(s.bleCodePlaceholder, text: $codeInput)
            .font(GS.Font.body.monospaced())
            .textInputAutocapitalization(.characters)
            .autocorrectionDisabled()
            .submitLabel(.done)
            .foregroundColor(GS.Color.text)
            .padding(.horizontal, GS.Space.s12)
            .frame(minWidth: 140, minHeight: GS.Size.tapMin)
            .background(RoundedRectangle(cornerRadius: GS.Radius.md, style: .continuous).fill(GS.Color.sunken))
            .overlay(RoundedRectangle(cornerRadius: GS.Radius.md, style: .continuous).strokeBorder(GS.Color.borderStrong, lineWidth: 1))
        Button(s.bleStart) {
            manager.start(ropeCode: codeInput, strings: s)
        }
        .buttonStyle(GSSecondaryButtonStyle(fullWidth: false))
    }

    @ViewBuilder
    private func toggles(strings s: AppStrings) -> some View {
        // BL7 wait for me: warning outline and filled icon when on.
        RopeToggleButton(
            title: s.bleWait,
            systemImage: manager.waitForMe ? "hand.raised.fill" : "hand.raised",
            isOn: manager.waitForMe,
            onStyle: .warning,
            strings: s
        ) {
            manager.waitForMe.toggle()
        }
        // BL8 SOS alert: confirm before broadcasting; turning it off needs no confirmation.
        RopeToggleButton(
            title: s.bleSosAlert,
            systemImage: "sos",
            isOn: manager.sosAlert,
            onStyle: .sos,
            strings: s
        ) {
            if manager.sosAlert {
                manager.sosAlert = false
            } else {
                confirmSos = true
            }
        }
    }

    private func peerRow(_ peer: SafetyRopePeer, strings s: AppStrings) -> some View {
        let distance = peer.distanceM.map { UnitFormatter.formatDistance($0, units: units) }
        let reach = distance ?? s.bleSignal(peer.rssi)
        let proximity = Self.proximityStyle(peer.proximity, strings: s)
        var spoken = [s.a11yPeerSlot(peer.memberSlot)]
        if peer.packet.sosAlert { spoken.append("SOS") } else if peer.packet.waitForMe { spoken.append(s.bleWait) }
        spoken.append(distance.map { s.t("距離 ", "距離 ", "") + $0 } ?? reach)
        spoken.append(proximity.text)

        return HStack(spacing: GS.Space.s8) {
            Text("#\(peer.memberSlot)")
                .font(GS.Font.headline.monospacedDigit())
                .foregroundColor(GS.Color.text)
            if peer.packet.sosAlert {
                Text("SOS")
                    .font(GS.Font.footnote.weight(.bold))
                    .foregroundColor(GS.Color.onSos)
                    .padding(.horizontal, GS.Space.s8)
                    .frame(minHeight: 28)
                    .background(Capsule().fill(GS.Color.sos))
            } else if peer.packet.waitForMe {
                GSChip(text: s.bleWait, systemImage: "hand.raised.fill", tone: .warning)
            }
            Spacer(minLength: GS.Space.s8)
            Text(reach)
                .font(GS.Font.subhead.monospacedDigit())
                .foregroundColor(GS.Color.text2)
            GSChip(text: proximity.text, systemImage: proximity.icon, tone: proximity.tone)
        }
        .frame(maxWidth: .infinity, minHeight: 56, alignment: .leading)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(Text(spoken.joined(separator: s.t("，", "、", ", "))))
    }

    private static func proximityStyle(_ proximity: RopeProximity, strings s: AppStrings) -> (text: String, icon: String, tone: GSChip.Tone) {
        switch proximity {
        case .near: return (s.bleProximityNear, "checkmark", .success)
        case .caution: return (s.bleProximityCaution, "exclamationmark", .warning)
        case .far: return (s.bleProximityFar, "exclamationmark", .warning)
        case .lost: return (s.bleProximityLost, "xmark", .danger)
        }
    }

    /// Announce and buzz when a teammate changes to "lost" (NATIVE-SCREENS 6.4).
    private func announceLostPeers(_ peers: [SafetyRopePeer], strings s: AppStrings) {
        var next: [Int: RopeProximity] = [:]
        var newlyLost: [Int] = []
        for peer in peers {
            next[peer.memberSlot] = peer.proximity
            if peer.proximity == .lost, let before = lastProximity[peer.memberSlot], before != .lost {
                newlyLost.append(peer.memberSlot)
            }
        }
        lastProximity = next
        guard !newlyLost.isEmpty else { return }
        UINotificationFeedbackGenerator().notificationOccurred(.warning)
        let text = newlyLost
            .map { s.a11yPeerSlot($0) + s.t("，", "、", ", ") + s.bleProximityLost }
            .joined(separator: s.t("；", "。", "; "))
        UIAccessibility.post(notification: .announcement, argument: text)
    }
}

/// Two side-by-side toggle buttons, 48 tall. Label never holds the state; value says on/off.
private struct RopeToggleButton: View {
    enum OnStyle {
        case warning
        case sos
    }

    let title: String
    let systemImage: String
    let isOn: Bool
    let onStyle: OnStyle
    let strings: AppStrings
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            Label(title, systemImage: systemImage)
                .font(GS.Font.headline)
                .foregroundColor(foreground)
                .multilineTextAlignment(.center)
                .padding(.horizontal, GS.Space.s12)
                .frame(maxWidth: .infinity, minHeight: GS.Size.tapMin)
                .background(RoundedRectangle(cornerRadius: GS.Radius.md, style: .continuous).fill(background))
                .overlay(
                    RoundedRectangle(cornerRadius: GS.Radius.md, style: .continuous)
                        .strokeBorder(border, lineWidth: isOn && onStyle == .warning ? 2 : 1)
                )
                .contentShape(RoundedRectangle(cornerRadius: GS.Radius.md, style: .continuous))
        }
        .buttonStyle(.plain)
        .accessibilityLabel(Text(title))
        .accessibilityValue(Text(isOn ? strings.a11yToggleOn : strings.a11yToggleOff))
        .accessibilityAddTraits(isOn ? [.isSelected] : [])
    }

    private var foreground: Color {
        guard isOn else { return GS.Color.text }
        return onStyle == .sos ? GS.Color.onSos : GS.Color.warning
    }

    private var background: Color {
        guard isOn else { return GS.Color.surface2 }
        return onStyle == .sos ? GS.Color.sos : GS.Color.surface2
    }

    private var border: Color {
        guard isOn else { return GS.Color.border }
        return onStyle == .sos ? GS.Color.sos : GS.Color.warning
    }
}
