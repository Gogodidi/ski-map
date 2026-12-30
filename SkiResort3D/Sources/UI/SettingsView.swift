import SwiftUI

struct SettingsView: View {
    @EnvironmentObject private var viewModel: MainViewModel
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        let s = viewModel.strings

        NavigationStack {
            Form {
                Section(s.language) {
                    Picker(s.language, selection: $viewModel.settingsStore.settings.language) {
                        ForEach(AppLanguage.allCases) { lang in
                            Text(lang.displayName).tag(lang)
                        }
                    }
                }

                Section(s.units) {
                    Picker(s.units, selection: $viewModel.settingsStore.settings.unitSystem) {
                        Text(s.metric).tag(UnitSystem.metric)
                        Text(s.imperial).tag(UnitSystem.imperial)
                    }
                }

                Section(s.powerMode) {
                    Picker(s.powerMode, selection: $viewModel.settingsStore.settings.powerMode) {
                        Text(s.powerStandard).tag(RecordingPowerMode.standard)
                        Text(s.powerSaver).tag(RecordingPowerMode.batterySaver)
                    }
                }

                Section(s.offlineStorage) {
                    LabeledContent(s.offlineStorage, value: viewModel.totalOfflineStorageText())
                    LabeledContent("Packs", value: "\(viewModel.catalog.bundledPacks) / \(viewModel.catalog.totalResorts)")
                }

                Section(s.appVersion) {
                    LabeledContent(
                        s.appVersion,
                        value: "v\(AppUpdateManager.currentVersionName) (build \(AppUpdateManager.currentBuildNumber))"
                    )
                    Button {
                        Task { await viewModel.checkForAppUpdate(auto: false) }
                    } label: {
                        Text(s.checkUpdate)
                    }
                    if let msg = viewModel.updateStatusMessage {
                        Text(msg)
                            .font(.caption)
                            .foregroundColor(.secondary)
                    }
                }
            }
            .navigationTitle(s.settings)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .navigationBarTrailing) {
                    Button(s.close) { dismiss() }
                }
            }
        }
    }
}
