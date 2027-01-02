import SwiftUI
import UIKit

/// Teammates nearby without a signal. Nothing to set up: it runs by itself while positions are shared.
struct BleSafetyRopeCard: View {
    @ObservedObject var manager: BleSafetyRopeManager
    @ObservedObject var team: LiveTeamBackend
    let units: UnitSystem
    let strings: AppStrings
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
            Text(s.bleAutomatic)
                .font(GS.Font.footnote)
                .foregroundColor(GS.Color.text2)
                .fixedSize(horizontal: false, vertical: true)

            Toggle(isOn: $manager.alertsWhenLost) {
                VStack(alignment: .leading, spacing: GS.Space.s2) {
                    Text(s.bleLostSwitch)
                        .font(GS.Font.headline)
                        .foregroundColor(GS.Color.text)
                    Text(s.bleLostSwitchBody)
                        .font(GS.Font.footnote)
                        .foregroundColor(GS.Color.text2)
                }
                .fixedSize(horizontal: false, vertical: true)
            }
            .tint(GS.Color.accent)
            .frame(minHeight: GS.Size.tapMin)

            if manager.isActive {
                waitButton(strings: s)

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
    }

    private func stateChip(strings s: AppStrings) -> some View {
        GSChip(
            text: manager.isActive ? s.bleStateLabel(manager.bluetoothStateText) : s.bleStateIdle,
            systemImage: "antenna.radiowaves.left.and.right"
        )
    }

    private func waitButton(strings s: AppStrings) -> some View {
        RopeToggleButton(
            title: s.bleWait,
            systemImage: manager.waitForMe ? "hand.raised.fill" : "hand.raised",
            isOn: manager.waitForMe,
            strings: s
        ) {
            manager.waitForMe.toggle()
        }
    }

    private func name(_ slot: Int) -> String {
        team.members.first { $0.slot == slot }?.name ?? strings.a11yPeerSlot(slot)
    }

    private func peerRow(_ peer: SafetyRopePeer, strings s: AppStrings) -> some View {
        let distance = peer.distanceM.map { UnitFormatter.formatDistance($0, units: units) }
        let reach = distance ?? s.bleSignal(peer.rssi)
        let proximity = Self.proximityStyle(peer.proximity, strings: s)
        var spoken = [name(peer.memberSlot)]
        if peer.packet.sosAlert { spoken.append("SOS") } else if peer.packet.waitForMe { spoken.append(s.bleWait) }
        spoken.append(distance.map { s.t("距離 ", "距離 ", "", "") + $0 } ?? reach)
        spoken.append(proximity.text)

        return HStack(spacing: GS.Space.s8) {
            Text(name(peer.memberSlot))
                .font(GS.Font.headline)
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
        .accessibilityLabel(Text(spoken.joined(separator: s.t("，", "、", ", ", ", "))))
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
        guard manager.alertsWhenLost, !newlyLost.isEmpty else { return }
        UINotificationFeedbackGenerator().notificationOccurred(.warning)
        let text = newlyLost
            .map { name($0) + s.t("，", "、", ", ", ", ") + s.bleProximityLost }
            .joined(separator: s.t("；", "。", "; ", " ; "))
        UIAccessibility.post(notification: .announcement, argument: text)
    }
}

/// Toggle button, 48 tall. Label never holds the state; value says on/off.
private struct RopeToggleButton: View {
    let title: String
    let systemImage: String
    let isOn: Bool
    let strings: AppStrings
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            Label(title, systemImage: systemImage)
                .font(GS.Font.headline)
                .foregroundColor(isOn ? GS.Color.warning : GS.Color.text)
                .multilineTextAlignment(.center)
                .padding(.horizontal, GS.Space.s12)
                .frame(maxWidth: .infinity, minHeight: GS.Size.tapMin)
                .background(RoundedRectangle(cornerRadius: GS.Radius.md, style: .continuous).fill(GS.Color.surface2))
                .overlay(
                    RoundedRectangle(cornerRadius: GS.Radius.md, style: .continuous)
                        .strokeBorder(isOn ? GS.Color.warning : GS.Color.border, lineWidth: isOn ? 2 : 1)
                )
                .contentShape(RoundedRectangle(cornerRadius: GS.Radius.md, style: .continuous))
        }
        .buttonStyle(.plain)
        .accessibilityLabel(Text(title))
        .accessibilityValue(Text(isOn ? strings.a11yToggleOn : strings.a11yToggleOff))
        .accessibilityAddTraits(isOn ? [.isSelected] : [])
    }
}
