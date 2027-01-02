import SwiftUI
import UIKit

struct WatchSessionSheet: View {
    @EnvironmentObject private var viewModel: MainViewModel

    var body: some View {
        // Observe the manager itself: MainViewModel forwards session start/stop but not the
        // per-second remaining time.
        WatchSessionContent(watch: viewModel.watchSessionManager, family: viewModel.familyWatch)
    }
}

private struct WatchSessionContent: View {
    @EnvironmentObject private var viewModel: MainViewModel
    @ObservedObject var watch: WatchSessionManager
    @ObservedObject var family: FamilyWatchSharing
    @Environment(\.dismiss) private var dismiss
    @State private var labelText = ""
    @State private var didSeedLabel = false
    @State private var durationMinutes = 120
    @State private var confirmStop = false
    @State private var nameText = ""
    @AppStorage("watchIntroSeen") private var introSeen = false
    @State private var showsIntro = false

    var body: some View {
        let s = viewModel.strings
        let lang = viewModel.settingsStore.settings.language.resolvedCode

        NavigationStack {
            Form {
                if watch.remindersOff {
                    Section {
                        Label(s.watchRemindersOff, systemImage: "bell.slash.fill")
                            .font(GS.Font.subhead)
                            .foregroundColor(GS.Color.warning)
                            .fixedSize(horizontal: false, vertical: true)
                        Button(s.teamOpenSettings) {
                            if let url = URL(string: UIApplication.openSettingsURLString) { UIApplication.shared.open(url) }
                        }
                        .frame(minHeight: GS.Size.tapMin)
                    }
                    .listRowBackground(GS.Color.surface)
                }

                if let session = watch.activeSession {
                    Section {
                        VStack(alignment: .leading, spacing: GS.Space.s12) {
                            Text(session.label)
                                .font(GS.Font.title3)
                                .foregroundColor(GS.Color.text)
                                .fixedSize(horizontal: false, vertical: true)
                            remainingView(strings: s, lang: lang)
                        }
                        .padding(.vertical, GS.Space.s8)
                        .listRowBackground(GS.Color.surface)

                        VStack(spacing: GS.Space.s8) {
                            Button {
                                watch.extendSession(minutes: 30, strings: s)
                            } label: {
                                Label(s.watchExtend, systemImage: "plus.circle")
                            }
                            .buttonStyle(.gsSecondary)

                            Button {
                                confirmStop = true
                            } label: {
                                Label(s.watchStop, systemImage: "stop.circle")
                                    .foregroundColor(GS.Color.danger)
                            }
                            .buttonStyle(.gsSecondary)
                        }
                        .padding(.vertical, GS.Space.s8)
                        .listRowBackground(GS.Color.surface)
                    } header: {
                        Text(s.watchActive)
                    } footer: {
                        Text(watch.remindersOff ? s.watchPrivacyOnlyNote : s.watchPrivacyNote)
                    }

                    if family.link != nil {
                        linkSection(strings: s, lang: lang)
                    } else {
                        makeLinkSection(strings: s)
                    }
                } else {
                    introSection(strings: s)

                    Section {
                        TextField(s.watchLabel, text: $labelText)
                            .font(GS.Font.body)
                            .submitLabel(.done)
                            .frame(minHeight: GS.Size.tapMin)
                            .listRowBackground(GS.Color.surface)

                        Stepper(value: $durationMinutes, in: 15...720, step: 15) {
                            Text(GSActivityFormat.watchDuration(minutes: durationMinutes, languageCode: lang))
                                .font(GS.Font.body.monospacedDigit())
                                .foregroundColor(GS.Color.text)
                        }
                        .frame(minHeight: GS.Size.tapMin)
                        .listRowBackground(GS.Color.surface)

                        nameField(strings: s)
                    } header: {
                        Text(s.watchStartTitle)
                    }

                    Section {
                        VStack(spacing: GS.Space.s8) {
                            Button {
                                start(strings: s)
                                family.start(name: nameText)
                            } label: {
                                Label(s.familyStart, systemImage: "location.fill")
                            }
                            .buttonStyle(.gsPrimary)

                            Button {
                                start(strings: s)
                            } label: {
                                Label(s.familyTimerOnly, systemImage: "timer")
                            }
                            .buttonStyle(.gsSecondary)
                        }
                        .padding(.vertical, GS.Space.s8)
                        .listRowBackground(GS.Color.surface)
                    } footer: {
                        Text(s.familyIntro)
                    }

                    if family.isRemoving { notice(family.isSafeUntold ? s.familySafeUntold : s.familyRemoving) }
                }
            }
            .scrollContentBackground(.hidden)
            .scrollDismissesKeyboard(.interactively)
            .background(GS.Color.bg.ignoresSafeArea())
            .navigationTitle(s.watchTitle)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .navigationBarTrailing) {
                    Button(s.close) { dismiss() }
                        .frame(minWidth: GS.Size.tapMin, minHeight: GS.Size.tapMin)
                }
            }
            .confirmationDialog(s.watchStopConfirm, isPresented: $confirmStop, titleVisibility: .visible) {
                if family.link != nil {
                    Button(s.familySafe) {
                        family.end(safe: true)
                        watch.stopSession()
                    }
                    Button(s.familyEndQuietly, role: .destructive) {
                        family.end(safe: false)
                        watch.stopSession()
                    }
                } else {
                    Button(s.watchStop, role: .destructive) {
                        watch.stopSession()
                    }
                }
                Button(s.cancel, role: .cancel) {}
            }
        }
        .presentationDetents([.medium, .large])
        .task { await watch.checkReminder(strings: s) }
        .onAppear {
            // Open the first time, and one tap away after that.
            if !introSeen {
                showsIntro = true
                introSeen = true
            }
            // Localized default name; only once, so a name the user cleared stays cleared.
            if !didSeedLabel {
                didSeedLabel = true
                if labelText.isEmpty { labelText = s.watchDefaultLabel }
                nameText = viewModel.teamBackend.profile.trimmedName
            }
        }
        .onChange(of: watch.remainingSec < 0) { overdue in
            guard overdue, watch.isActive else { return }
            UINotificationFeedbackGenerator().notificationOccurred(.warning)
            UIAccessibility.post(
                notification: .announcement,
                argument: s.watchOverdue(UnitFormatter.formatDuration(-watch.remainingSec))
            )
        }
    }

    private func start(strings s: AppStrings) {
        watch.startSession(label: labelText, durationMinutes: durationMinutes, strings: s)
        // At once, without waiting for the view model to pass it on: a link needs a running watch.
        family.follow(watch.activeSession)
    }

    private func introSection(strings s: AppStrings) -> some View {
        Section {
            DisclosureGroup(isExpanded: $showsIntro) {
                ForEach(s.watchIntro(graceMinutes: FamilyWatchSharing.graceMinutes), id: \.self) { text in
                    Text(text)
                        .font(GS.Font.subhead)
                        .foregroundColor(GS.Color.text2)
                        .fixedSize(horizontal: false, vertical: true)
                }
            } label: {
                Label(s.watchIntroTitle, systemImage: "questionmark.circle")
                    .font(GS.Font.body)
                    .foregroundColor(GS.Color.text)
                    .frame(minHeight: GS.Size.tapMin)
            }
            .listRowBackground(GS.Color.surface)
        }
    }

    private func nameField(strings s: AppStrings) -> some View {
        TextField(s.familyName, text: $nameText)
            .font(GS.Font.body)
            .textContentType(.givenName)
            .submitLabel(.done)
            .frame(minHeight: GS.Size.tapMin)
            .listRowBackground(GS.Color.surface)
    }

    private func notice(_ text: String) -> some View {
        Section {
            Label(text, systemImage: "exclamationmark.triangle")
                .font(GS.Font.subhead)
                .foregroundColor(GS.Color.warning)
                .listRowBackground(GS.Color.surface)
        }
    }

    /// The link, and what family can see with it right now.
    private func linkSection(strings s: AppStrings, lang: String) -> some View {
        Section {
            let isSeen = family.positionAt != nil && !family.isFailing
            Label(linkStatus(strings: s, lang: lang), systemImage: isSeen ? "checkmark.circle.fill" : "exclamationmark.triangle")
                .font(GS.Font.subhead)
                .foregroundColor(isSeen ? GS.Color.success : GS.Color.warning)
                .fixedSize(horizontal: false, vertical: true)
                .listRowBackground(GS.Color.surface)

            if family.isPlanUnsent {
                Text(s.familyPlanUnsent)
                    .font(GS.Font.subhead)
                    .fixedSize(horizontal: false, vertical: true)
                    .listRowBackground(GS.Color.surface)
            }

            VStack(spacing: GS.Space.s8) {
                if let url = family.url {
                    ShareLink(item: s.familyMessage(family.name, url.absoluteString)) {
                        Label(s.familySendLink, systemImage: "square.and.arrow.up")
                    }
                    .buttonStyle(.gsPrimary)
                }
                if family.isSos {
                    Button(s.familyClearSos) { family.setSos(false) }
                        .buttonStyle(.gsSecondary)
                }
                Button {
                    family.end(safe: false)
                } label: {
                    Label(s.familyStop, systemImage: "location.slash")
                        .foregroundColor(GS.Color.danger)
                }
                .buttonStyle(.gsSecondary)
            }
            .padding(.vertical, GS.Space.s8)
            .listRowBackground(GS.Color.surface)
        } header: {
            Text(s.familyTitle)
        } footer: {
            Text(s.familyLinkHint)
        }
    }

    private func linkStatus(strings s: AppStrings, lang: String) -> String {
        guard let at = family.positionAt else {
            return family.sentAt != nil && !family.isFailing ? s.familyWaitingGps : s.familyWaitingFirst
        }
        let time = at.formatted(Date.FormatStyle(date: .omitted, time: .shortened, locale: Locale(identifier: lang)))
        return family.isFailing ? s.familyNotSent(time) : s.familySeen(time)
    }

    private func makeLinkSection(strings s: AppStrings) -> some View {
        Section {
            if let problem = family.lacksLocation ? s.familyNoLocation : family.hasEnded ? s.familyEnded : family.isRemoving ? s.familyRemoving : nil {
                Label(problem, systemImage: "exclamationmark.triangle")
                    .font(GS.Font.subhead)
                    .foregroundColor(GS.Color.warning)
                    .fixedSize(horizontal: false, vertical: true)
                    .listRowBackground(GS.Color.surface)
            }
            nameField(strings: s)
            Button {
                family.start(name: nameText)
            } label: {
                Label(s.familyMakeLink, systemImage: "location.fill")
            }
            .buttonStyle(.gsSecondary)
            .padding(.vertical, GS.Space.s8)
            .listRowBackground(GS.Color.surface)
        } header: {
            Text(s.familyTitle)
        } footer: {
            Text(s.familyIntro)
        }
    }

    @ViewBuilder
    private func remainingView(strings s: AppStrings, lang: String) -> some View {
        if watch.remainingSec >= 0 {
            VStack(alignment: .leading, spacing: GS.Space.s2) {
                Text(s.watchRemaining)
                    .font(GS.Font.statLabel)
                    .foregroundColor(GS.Color.text2)
                Text(UnitFormatter.formatDuration(watch.remainingSec))
                    .gsHero()
                    .foregroundColor(watch.remainingSec < 15 * 60 ? GS.Color.warning : GS.Color.text)
            }
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(Text(s.watchRemaining))
            .accessibilityValue(Text(GSActivityFormat.spokenDuration(watch.remainingSec, languageCode: lang)))
            .accessibilityAddTraits(.updatesFrequently)
        } else {
            let overdue = UnitFormatter.formatDuration(-watch.remainingSec)
            HStack(alignment: .firstTextBaseline, spacing: GS.Space.s8) {
                Image(systemName: "exclamationmark.triangle.fill")
                    .font(GS.Font.title2)
                    .accessibilityHidden(true)
                Text(s.watchOverdue(overdue))
                    .gsHero()
                    .fixedSize(horizontal: false, vertical: true)
            }
            .foregroundColor(GS.Color.danger)
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(Text(s.watchOverdue(GSActivityFormat.spokenDuration(-watch.remainingSec, languageCode: lang))))
            .accessibilityAddTraits(.updatesFrequently)
        }
    }
}
