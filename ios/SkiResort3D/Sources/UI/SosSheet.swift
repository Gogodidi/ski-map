import SwiftUI
import UIKit

struct SosSheet: View {
    @EnvironmentObject private var viewModel: MainViewModel

    var body: some View {
        // Observe the location manager directly so the "no location" line and the message
        // refresh as soon as a fix arrives (MainViewModel does not forward its changes).
        SosSheetContent(locationManager: viewModel.locationManager, family: viewModel.familyWatch, team: viewModel.teamBackend)
    }
}

private struct SosSheetContent: View {
    @EnvironmentObject private var viewModel: MainViewModel
    @ObservedObject var locationManager: LocationRecordingManager
    @ObservedObject var family: FamilyWatchSharing
    @ObservedObject var team: LiveTeamBackend
    @State private var confirmTeamSos = false
    @State private var endedTeamSos = false
    @Environment(\.dismiss) private var dismiss
    @AccessibilityFocusState private var firstContactFocused: Bool
    @State private var copied = false
    @State private var copiedResetTask: Task<Void, Never>?
    @State private var openWatchAfterDismiss = false

    private var batteryPercent: Int? {
        UIDevice.current.isBatteryMonitoringEnabled = true
        let level = UIDevice.current.batteryLevel
        return level >= 0 ? Int(level * 100) : nil
    }

    var body: some View {
        let s = viewModel.strings
        let lang = viewModel.settingsStore.settings.language.resolvedCode
        let loc = locationManager.userLocation
        let resort = viewModel.activeResortSession?.resort
        // Where the phone is wins over the map that happens to be open: someone in Hokkaido who is
        // looking at Les Arcs needs 119, not 112
        let nearbyResortId = viewModel.nearestResort().flatMap { $0.distanceKm <= 100 ? $0.resort.id : nil }
        let contactsResortId = nearbyResortId ?? resort?.id
        let isAtOpenResort = loc == nil || nearbyResortId == resort?.id
        let msg = SosMessageBuilder.buildSosMessage(
            resortName: isAtOpenResort ? resort?.localizedName(for: lang) : nil,
            lat: loc?.lat,
            lon: loc?.lon,
            elevationM: loc?.ele,
            accuracyM: loc?.accuracy,
            batteryPct: batteryPercent,
            // When the position was taken, which rescuers need if it is not fresh
            timestampMs: Int64((loc == nil ? Date() : locationManager.userLocationAt).timeIntervalSince1970 * 1000),
            localeCode: lang,
            watchShareURL: family.url?.absoluteString
        )
        let contacts = ResortEmergencyDirectory.contacts(for: contactsResortId)

        let notice = teamSosNotice(s)

        NavigationStack {
            ScrollViewReader { scroll in
                ScrollView {
                    VStack(alignment: .leading, spacing: GS.Space.s24) {
                        if let notice {
                            Text(notice.text)
                                .font(GS.Font.footnote)
                                .foregroundColor(GS.Color.text)
                                .fixedSize(horizontal: false, vertical: true)
                                .padding(GS.Space.s12)
                                .frame(maxWidth: .infinity, alignment: .leading)
                                .background(RoundedRectangle(cornerRadius: GS.Radius.md, style: .continuous).fill(GS.Color.surface))
                                .overlay(RoundedRectangle(cornerRadius: GS.Radius.md, style: .continuous).strokeBorder(GS.Color.danger, lineWidth: 1))
                        }

                        // Emergency numbers first: calling is the first thing to do (NATIVE-SCREENS 8.1).
                        section(title: s.emergencyContacts) {
                            VStack(spacing: 0) {
                                ForEach(Array(contacts.enumerated()), id: \.element.id) { index, contact in
                                    if index > 0 {
                                        Divider().overlay(GS.Color.border).padding(.leading, 68)
                                    }
                                    if let telURL = URL(string: "tel:\(contact.phone)") {
                                        if index == 0 {
                                            contactRow(contact: contact, telURL: telURL, lang: lang, strings: s)
                                                .accessibilityFocused($firstContactFocused)
                                        } else {
                                            contactRow(contact: contact, telURL: telURL, lang: lang, strings: s)
                                        }
                                    }
                                }
                            }
                            .background(RoundedRectangle(cornerRadius: GS.Radius.lg, style: .continuous).fill(GS.Color.surface))
                            .overlay(RoundedRectangle(cornerRadius: GS.Radius.lg, style: .continuous).strokeBorder(GS.Color.border, lineWidth: 1))
                        }

                        section(title: s.sosMessage) {
                            VStack(alignment: .leading, spacing: GS.Space.s12) {
                                if loc == nil {
                                    HStack(alignment: .top, spacing: GS.Space.s8) {
                                        Image(systemName: "location.slash")
                                            .font(GS.Font.subhead)
                                            .accessibilityHidden(true)
                                        Text(s.sosNoLocation)
                                            .font(GS.Font.subhead)
                                            .fixedSize(horizontal: false, vertical: true)
                                    }
                                    .foregroundColor(GS.Color.text2)
                                    .padding(.horizontal, GS.Space.s12)
                                    .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
                                    .background(RoundedRectangle(cornerRadius: GS.Radius.md, style: .continuous).fill(GS.Color.surface2))
                                    .accessibilityElement(children: .combine)
                                }

                                if loc != nil {
                                    positionAge(since: locationManager.userLocationAt, strings: s)
                                }

                                Text(msg)
                                    .font(.system(.body, design: .monospaced))
                                    .foregroundColor(GS.Color.text)
                                    .textSelection(.enabled)
                                    .fixedSize(horizontal: false, vertical: true)
                                    .frame(maxWidth: .infinity, alignment: .leading)
                                    .padding(GS.Space.s12)
                                    .background(RoundedRectangle(cornerRadius: GS.Radius.md, style: .continuous).fill(GS.Color.sunken))

                                if let encoded = msg.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed),
                                   let smsURL = URL(string: "sms:&body=\(encoded)") {
                                    Link(destination: smsURL) {
                                        Label(s.sendSms, systemImage: "message.fill")
                                    }
                                    .buttonStyle(.gsPrimary)
                                }

                                ViewThatFits(in: .horizontal) {
                                    HStack(spacing: GS.Space.s8) {
                                        copyButton(msg: msg, strings: s)
                                        shareButton(msg: msg, strings: s)
                                    }
                                    VStack(spacing: GS.Space.s8) {
                                        copyButton(msg: msg, strings: s)
                                        shareButton(msg: msg, strings: s)
                                    }
                                }
                            }
                            .gsCard(cornerRadius: GS.Radius.lg)
                        }

                        if team.activeRoom != nil {
                            Button {
                                if team.isSos {
                                    endedTeamSos = true
                                    viewModel.setTeamSos(false)
                                } else {
                                    confirmTeamSos = true
                                }
                            } label: {
                                Label(team.isSos ? s.teamSosEnd : s.teamSosSend, systemImage: "person.2.wave.2")
                            }
                            .buttonStyle(.gsSecondary)
                            .alert(s.teamSosSend, isPresented: $confirmTeamSos) {
                                Button(s.teamSosButton, role: .destructive) {
                                    endedTeamSos = false
                                    viewModel.setTeamSos(true)
                                }
                                Button(s.cancel, role: .cancel) {}
                            } message: {
                                Text(s.teamSosConfirm)
                            }
                        }

                        if family.link != nil {
                            Button {
                                family.setSos(true)
                            } label: {
                                Label(
                                    family.isSos ? s.familySosMarked : s.familyMarkSos,
                                    systemImage: family.isSos ? "checkmark" : "exclamationmark.triangle"
                                )
                            }
                            .buttonStyle(.gsSecondary)
                            .disabled(family.isSos)
                        }

                        // The map has no dedicated safety-watch button, so it is reachable from here.
                        Button {
                            openWatchAfterDismiss = true
                            dismiss()
                        } label: {
                            Label(s.watchTitle, systemImage: "timer")
                        }
                        .buttonStyle(.gsSecondary)
                    }
                    .padding(.horizontal, GS.Space.s16)
                    .padding(.vertical, GS.Space.s16)
                    .frame(maxWidth: GS.Size.contentMaxWidth)
                    .frame(maxWidth: .infinity)
                    .id(Self.topId)
                }
                // Only the short line stays above the part that scrolls: with the largest text the rest would push
                // the emergency numbers off the screen.
                .safeAreaInset(edge: .top, spacing: 0) {
                    if let notice {
                        Text(notice.title)
                            .font(GS.Font.headline)
                            .foregroundColor(GS.Color.danger)
                            .lineLimit(2)
                            .dynamicTypeSize(...DynamicTypeSize.accessibility2)
                            .padding(.horizontal, GS.Space.s16)
                            .padding(.vertical, GS.Space.s8)
                            .frame(maxWidth: GS.Size.contentMaxWidth, alignment: .leading)
                            .frame(maxWidth: .infinity)
                            .background(GS.Color.bg)
                    }
                }
                // The button is at the bottom, and what became of the SOS is said at the top.
                .onChange(of: team.isSos) { _ in
                    withAnimation { scroll.scrollTo(Self.topId, anchor: .top) }
                }
            }
            .background(GS.Color.bg.ignoresSafeArea())
            .navigationBarTitleDisplayMode(.inline)
            .toolbarBackground(GS.Color.surface, for: .navigationBar)
            .toolbarBackground(.visible, for: .navigationBar)
            .toolbar {
                ToolbarItem(placement: .principal) {
                    HStack(spacing: GS.Space.s8) {
                        Image(systemName: "sos.circle.fill")
                            .foregroundColor(GS.Color.sos)
                            .accessibilityHidden(true)
                        Text(s.sosTitle)
                            .font(GS.Font.headline)
                            .foregroundColor(GS.Color.text)
                    }
                    .accessibilityElement(children: .combine)
                    .accessibilityAddTraits(.isHeader)
                }
                ToolbarItem(placement: .navigationBarLeading) {
                    HelpButton(topic: "sos", strings: s, compact: false)
                }
                ToolbarItem(placement: .navigationBarTrailing) {
                    Button(s.close) { dismiss() }
                        .frame(minWidth: GS.Size.tapMin, minHeight: GS.Size.tapMin)
                }
            }
        }
        .presentationDetents([.large])
        .onAppear {
            // Someone who never used the map's locate button has not been asked yet
            locationManager.requestLocationPermission()
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.6) { firstContactFocused = true }
        }
        .onDisappear {
            copiedResetTask?.cancel()
            // Two sheets cannot be up at once: open the watch sheet only after this one is gone.
            if openWatchAfterDismiss {
                openWatchAfterDismiss = false
                DispatchQueue.main.async { viewModel.showWatchSheet = true }
            }
        }
    }

    private static let topId = "top"

    private func teamSosNotice(_ s: AppStrings) -> (title: String, text: String)? {
        if team.isSos { return (s.teamSosOn, s.teamSosProgress(team.sosDelivery)) }
        guard endedTeamSos, team.activeRoom != nil else { return nil }
        if team.sosDelivery == .ended { return (s.teamSosEndedByMe, s.teamSosEndedByMeBody) }
        return (s.teamSosEnding, s.teamSosEndingBody)
    }

    /// Says so when the position is two minutes old or more.
    private func positionAge(since date: Date, strings s: AppStrings) -> some View {
        TimelineView(.periodic(from: .now, by: 15)) { context in
            let minutes = Int(context.date.timeIntervalSince(date) / 60)
            if minutes >= 2 {
                Text(s.sosLocationAge(minutes))
                    .font(GS.Font.subhead)
                    .foregroundColor(GS.Color.warning)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
    }

    private func section<Content: View>(title: String, @ViewBuilder content: () -> Content) -> some View {
        VStack(alignment: .leading, spacing: GS.Space.s8) {
            Text(title)
                .font(GS.Font.subhead)
                .foregroundColor(GS.Color.text2)
                .accessibilityAddTraits(.isHeader)
            content()
        }
    }

    /// Whole row dials; there is deliberately no confirmation in front of the call.
    private func contactRow(contact: EmergencyContact, telURL: URL, lang: String, strings s: AppStrings) -> some View {
        let name = contact.localizedLabel(for: lang)
        return Link(destination: telURL) {
            HStack(spacing: GS.Space.s12) {
                Image(systemName: "phone.fill")
                    .font(.system(size: 18, weight: .semibold))
                    .foregroundColor(GS.Color.onSos)
                    .frame(width: 40, height: 40)
                    .background(Circle().fill(GS.Color.sos))
                VStack(alignment: .leading, spacing: GS.Space.s2) {
                    Text(name)
                        .font(GS.Font.headline)
                        .foregroundColor(GS.Color.text)
                        .fixedSize(horizontal: false, vertical: true)
                    Text(contact.phone)
                        .font(GS.Font.title3.monospacedDigit())
                        .foregroundColor(GS.Color.text)
                        .fixedSize(horizontal: false, vertical: true)
                }
                Spacer(minLength: 0)
            }
            .padding(.horizontal, GS.Space.s16)
            .padding(.vertical, GS.Space.s8)
            .frame(maxWidth: .infinity, minHeight: 64, alignment: .leading)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        // Label only: the Link keeps its native activation, so VoiceOver double-tap dials.
        .accessibilityLabel(Text(s.a11yCallContact(name, GSActivityFormat.spacedDigits(contact.phone))))
    }

    private func copyButton(msg: String, strings s: AppStrings) -> some View {
        Button {
            UIPasteboard.general.string = msg
            copied = true
            copiedResetTask?.cancel()
            copiedResetTask = Task { @MainActor in
                try? await Task.sleep(nanoseconds: 2_000_000_000)
                if !Task.isCancelled { copied = false }
            }
        } label: {
            Label(copied ? s.copied : s.copyMessage, systemImage: copied ? "checkmark" : "doc.on.doc")
                .animation(nil, value: copied)
        }
        .buttonStyle(.gsSecondary)
    }

    private func shareButton(msg: String, strings s: AppStrings) -> some View {
        ShareLink(item: msg) {
            Label(s.share, systemImage: "square.and.arrow.up")
        }
        .buttonStyle(.gsSecondary)
    }
}
