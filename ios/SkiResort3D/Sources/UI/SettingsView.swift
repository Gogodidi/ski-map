import SwiftUI

/// Settings sheet (NATIVE-SCREENS section 7). Sections: General → GPS Power Mode → Offline Storage →
/// Advanced → About → Version.
struct SettingsView: View {
    @EnvironmentObject private var viewModel: MainViewModel
    @Environment(\.dismiss) private var dismiss
    @Environment(\.horizontalSizeClass) private var horizontalSizeClass
    @Environment(\.verticalSizeClass) private var verticalSizeClass

    private var isWideLayout: Bool {
        horizontalSizeClass == .regular || verticalSizeClass == .compact
    }

    private static let originalSourceURL = URL(string: "https://github.com/cheanlee0321/3d_ski_resort_map_ios")!

    var body: some View {
        let s = viewModel.strings

        NavigationStack {
            Form {
                Section {
                    languageRow(strings: s)
                    unitsRow(strings: s)
                } header: {
                    SettingsSectionHeader(title: s.settingsGeneral)
                }
                .listRowBackground(GS.Color.surface)

                Section {
                    powerOption(
                        .standard,
                        title: s.settingsPowerStandard,
                        note: s.settingsPowerStandardNote
                    )
                    powerOption(
                        .batterySaver,
                        title: s.settingsPowerSaver,
                        note: s.settingsPowerSaverNote
                    )
                } header: {
                    SettingsSectionHeader(title: s.powerMode)
                }
                .listRowBackground(GS.Color.surface)

                Section {
                    SettingsValueRow(title: s.offlineStorage, value: viewModel.totalOfflineStorageText())
                    SettingsValueRow(
                        title: s.settingsPacksCount,
                        value: "\(viewModel.catalog.bundledPacks) / \(viewModel.catalog.totalResorts)"
                    )
                } header: {
                    SettingsSectionHeader(title: s.offlineStorage)
                }
                .listRowBackground(GS.Color.surface)

                Section {
                    NavigationLink {
                        TeamServerSettingsView()
                    } label: {
                        Label {
                            Text(s.settingsTeamServer)
                                .font(GS.Font.body)
                                .foregroundColor(GS.Color.text)
                        } icon: {
                            Image(systemName: "server.rack")
                                .foregroundColor(GS.Color.accent)
                        }
                        .frame(minHeight: GS.Size.tapMin)
                    }
                } header: {
                    SettingsSectionHeader(title: s.settingsAdvanced)
                }
                .listRowBackground(GS.Color.surface)

                Section {
                    Text(s.aboutBody)
                        .font(GS.Font.footnote)
                        .foregroundColor(GS.Color.text2)
                        .fixedSize(horizontal: false, vertical: true)
                        .padding(.vertical, GS.Space.s4)
                    Link(destination: Self.originalSourceURL) {
                        HStack {
                            Text(s.originalSource)
                                .font(GS.Font.body)
                                .underline()
                            Spacer(minLength: GS.Space.s8)
                            Image(systemName: "arrow.up.right")
                                .font(.system(size: 15, weight: .semibold))
                                .accessibilityHidden(true)
                        }
                        .foregroundColor(GS.Color.accent)
                        .frame(minHeight: GS.Size.tapMin)
                        .contentShape(Rectangle())
                    }
                } header: {
                    SettingsSectionHeader(title: s.about)
                }
                .listRowBackground(GS.Color.surface)

                Section {
                    SettingsValueRow(
                        title: s.appVersion,
                        value: String(
                            format: s.updateBuild,
                            AppUpdateManager.currentVersionName,
                            String(AppUpdateManager.currentBuildNumber)
                        )
                    )
                    if let release = WhatsNewRelease.current {
                        NavigationLink {
                            WhatsNewView(release: release)
                                .navigationBarTitleDisplayMode(.inline)
                        } label: {
                            Text(s.whatsNewTitle)
                                .font(GS.Font.body)
                                .foregroundColor(GS.Color.text)
                                .frame(minHeight: GS.Size.tapMin)
                        }
                    }
                    if AppUpdateManager.isEnabled {
                        Button {
                            Task { await viewModel.checkForAppUpdate(auto: false) }
                        } label: {
                            Text(s.checkUpdate)
                                .font(GS.Font.body)
                                .foregroundColor(GS.Color.accent)
                                .frame(maxWidth: .infinity, minHeight: GS.Size.tapMin, alignment: .leading)
                                .contentShape(Rectangle())
                        }
                    }
                } header: {
                    SettingsSectionHeader(title: s.appVersion)
                } footer: {
                    if let msg = viewModel.updateStatusMessage {
                        Text(msg)
                            .font(GS.Font.footnote)
                            .foregroundColor(GS.Color.text2)
                    }
                }
                .listRowBackground(GS.Color.surface)
            }
            .scrollContentBackground(.hidden)
            .frame(maxWidth: GS.Size.contentMaxWidth)
            .frame(maxWidth: .infinity)
            .background(GS.Color.bg.ignoresSafeArea())
            .navigationTitle(s.settings)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .navigationBarTrailing) {
                    Button(s.close) { dismiss() }
                        .frame(minWidth: GS.Size.tapMin, minHeight: GS.Size.tapMin)
                }
            }
        }
        .presentationDetents([.large])
    }

    // MARK: - General

    private func languageRow(strings s: AppStrings) -> some View {
        Picker(
            selection: Binding(
                get: { viewModel.settingsStore.settings.language },
                set: { viewModel.settingsStore.settings.language = $0 }
            )
        ) {
            ForEach(AppLanguage.allCases) { lang in
                Text(Self.languageName(lang, strings: s)).tag(lang)
            }
        } label: {
            Label {
                Text(s.language)
                    .font(GS.Font.body)
                    .foregroundColor(GS.Color.text)
            } icon: {
                Image(systemName: "globe")
                    .foregroundColor(GS.Color.accent)
            }
        }
        .pickerStyle(.menu)
        .tint(GS.Color.text2)
        .frame(minHeight: GS.Size.tapMin)
    }

    /// "System" is localized; the other languages keep their own names.
    static func languageName(_ lang: AppLanguage, strings s: AppStrings) -> String {
        lang == .system ? s.settingsLanguageSystem : lang.displayName
    }

    private func unitsRow(strings s: AppStrings) -> some View {
        let selection = Binding(
            get: { viewModel.settingsStore.settings.unitSystem },
            set: { viewModel.settingsStore.settings.unitSystem = $0 }
        )
        let options: [(UnitSystem, String)] = [(.metric, s.settingsMetric), (.imperial, s.settingsImperial)]
        let label = Label {
            Text(s.units)
                .font(GS.Font.body)
                .foregroundColor(GS.Color.text)
        } icon: {
            Image(systemName: "ruler")
                .foregroundColor(GS.Color.accent)
        }

        return ViewThatFits(in: .horizontal) {
            // Label and segments share a line only in landscape / iPad (NATIVE-SCREENS 7.2).
            if isWideLayout {
                HStack(spacing: GS.Space.s12) {
                    label.fixedSize()
                    SettingsSegmentedControl(title: s.units, options: options, selection: selection)
                        .fixedSize()
                }
            }
            VStack(alignment: .leading, spacing: GS.Space.s8) {
                label
                SettingsSegmentedControl(title: s.units, options: options, selection: selection)
                    .fixedSize(horizontal: true, vertical: false)
            }
            Picker(selection: selection) {
                ForEach(options, id: \.0) { option in
                    Text(option.1).tag(option.0)
                }
            } label: {
                label
            }
            .pickerStyle(.menu)
            .tint(GS.Color.text2)
        }
        .padding(.vertical, GS.Space.s4)
    }

    // MARK: - Power mode

    private func powerOption(_ mode: RecordingPowerMode, title: String, note: String) -> some View {
        let isSelected = viewModel.settingsStore.settings.powerMode == mode
        return Button {
            viewModel.settingsStore.settings.powerMode = mode
        } label: {
            HStack(spacing: GS.Space.s12) {
                VStack(alignment: .leading, spacing: GS.Space.s2) {
                    Text(title)
                        .font(GS.Font.body)
                        .foregroundColor(GS.Color.text)
                    Text(note)
                        .font(GS.Font.footnote)
                        .foregroundColor(GS.Color.text2)
                }
                .fixedSize(horizontal: false, vertical: true)
                Spacer(minLength: GS.Space.s8)
                Image(systemName: "checkmark")
                    .font(.system(size: 17, weight: .semibold))
                    .foregroundColor(GS.Color.accent)
                    .opacity(isSelected ? 1 : 0)
                    .accessibilityHidden(true)
            }
            .frame(maxWidth: .infinity, minHeight: GS.Size.tapMin, alignment: .leading)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityElement(children: .combine)
        .accessibilityAddTraits(isSelected ? [.isButton, .isSelected] : .isButton)
    }
}

// MARK: - Team server sub-page

/// Advanced > Team Server: Firebase Realtime Database URL and optional auth token.
private struct TeamServerSettingsView: View {
    @EnvironmentObject private var viewModel: MainViewModel

    var body: some View {
        let s = viewModel.strings

        Form {
            Section {
                VStack(alignment: .leading, spacing: GS.Space.s4) {
                    Text(s.settingsServerURL)
                        .font(GS.Font.subhead)
                        .foregroundColor(GS.Color.text2)
                        .accessibilityHidden(true)
                    TextField(
                        s.settingsServerURL,
                        text: Binding(
                            get: { viewModel.settingsStore.settings.firebaseDatabaseURL },
                            set: { viewModel.settingsStore.settings.firebaseDatabaseURL = $0 }
                        ),
                        prompt: Text(verbatim: "https://<project>.firebaseio.com")
                    )
                    .font(GS.Font.body)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
                    .keyboardType(.URL)
                    .submitLabel(.done)
                    .frame(minHeight: GS.Size.tapMin)
                }
                .padding(.vertical, GS.Space.s4)

                VStack(alignment: .leading, spacing: GS.Space.s4) {
                    Text(s.settingsServerToken)
                        .font(GS.Font.subhead)
                        .foregroundColor(GS.Color.text2)
                        .accessibilityHidden(true)
                    SecureField(
                        s.settingsServerToken,
                        text: Binding(
                            get: { viewModel.settingsStore.settings.firebaseAuthToken },
                            set: { viewModel.settingsStore.settings.firebaseAuthToken = $0 }
                        )
                    )
                    .font(GS.Font.body)
                    .submitLabel(.done)
                    .frame(minHeight: GS.Size.tapMin)
                }
                .padding(.vertical, GS.Space.s4)
            } footer: {
                Text(s.settingsServerFooter)
                    .font(GS.Font.footnote)
                    .foregroundColor(GS.Color.text2)
            }
            .listRowBackground(GS.Color.surface)
        }
        .scrollContentBackground(.hidden)
        .frame(maxWidth: GS.Size.contentMaxWidth)
        .frame(maxWidth: .infinity)
        .scrollDismissesKeyboard(.interactively)
        .background(GS.Color.bg.ignoresSafeArea())
        .navigationTitle(s.settingsTeamServer)
        .navigationBarTitleDisplayMode(.inline)
    }
}

// MARK: - Small pieces

private struct SettingsSectionHeader: View {
    let title: String

    var body: some View {
        Text(title)
            .font(GS.Font.footnote)
            .foregroundColor(GS.Color.text2)
            .textCase(nil)
    }
}

/// Label on the left, value on the right; stacks when the two do not fit on one line.
private struct SettingsValueRow: View {
    let title: String
    let value: String

    var body: some View {
        ViewThatFits(in: .horizontal) {
            HStack(spacing: GS.Space.s12) {
                titleText
                Spacer(minLength: GS.Space.s8)
                valueText
            }
            VStack(alignment: .leading, spacing: GS.Space.s2) {
                titleText
                valueText
            }
        }
        .frame(minHeight: GS.Size.tapMin)
        .accessibilityElement(children: .combine)
    }

    private var titleText: some View {
        Text(title)
            .font(GS.Font.body)
            .foregroundColor(GS.Color.text)
    }

    private var valueText: some View {
        Text(value)
            .font(GS.Font.body.monospacedDigit())
            .foregroundColor(GS.Color.text2)
    }
}

/// Segmented control with 48 pt segments: sunken track, selected segment surface (light) / surface2 (dark).
private struct SettingsSegmentedControl<Value: Hashable>: View {
    let title: String
    let options: [(Value, String)]
    @Binding var selection: Value

    @Environment(\.colorScheme) private var colorScheme

    var body: some View {
        HStack(spacing: GS.Space.s4) {
            ForEach(options, id: \.0) { option in
                let isSelected = option.0 == selection
                Button {
                    selection = option.0
                } label: {
                    Text(option.1)
                        .font(GS.Font.subhead)
                        .foregroundColor(isSelected ? GS.Color.text : GS.Color.text2)
                        .lineLimit(1)
                        .padding(.horizontal, GS.Space.s12)
                        .frame(maxWidth: .infinity, minHeight: GS.Size.tapMin - GS.Space.s8)
                        .background(
                            RoundedRectangle(cornerRadius: GS.Radius.sm, style: .continuous)
                                .fill(isSelected ? selectedFill : Color.clear)
                        )
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityAddTraits(isSelected ? [.isButton, .isSelected] : .isButton)
            }
        }
        .padding(GS.Space.s4)
        .frame(minHeight: GS.Size.tapMin)
        .background(
            RoundedRectangle(cornerRadius: GS.Radius.md, style: .continuous)
                .fill(GS.Color.sunken)
        )
        .accessibilityElement(children: .contain)
        .accessibilityLabel(Text(title))
    }

    private var selectedFill: Color {
        colorScheme == .dark ? GS.Color.surface2 : GS.Color.surface
    }
}
