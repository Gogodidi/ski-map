import SwiftUI

struct GarminRow: View {
    @ObservedObject var garmin: GarminConnect
    let strings: AppStrings

    var body: some View {
        HStack(spacing: GS.Space.s12) {
            Label {
                Text(strings.garminTitle)
                    .font(GS.Font.body)
                    .foregroundColor(GS.Color.text)
            } icon: {
                Image(systemName: "stopwatch")
                    .foregroundColor(GS.Color.accent)
            }
            Spacer(minLength: GS.Space.s8)
            Text(status)
                .font(GS.Font.footnote)
                .foregroundColor(GS.Color.text2)
        }
        .frame(minHeight: GS.Size.tapMin)
        .accessibilityElement(children: .combine)
    }

    private var status: String {
        if !garmin.isConnected { return strings.garminOff }
        return garmin.problem == .badKey ? strings.garminNeedsKey : strings.garminOn
    }
}

/// Connects the person's own Garmin Connect account, and shows what came from it.
struct GarminView: View {
    @ObservedObject var garmin: GarminConnect
    let strings: AppStrings
    @State private var key = ""

    private var asksForKey: Bool { !garmin.isConnected || garmin.problem == .badKey }

    var body: some View {
        let s = strings
        Form {
            Section {
                note(s.garminIntro)
            } footer: {
                Text(s.garminRules).font(GS.Font.footnote)
            }
            .listRowBackground(GS.Color.surface)

            if garmin.isConnected { connected }
            if asksForKey { keyForm }

            if garmin.isConnected {
                Section {
                    Button(role: .destructive) {
                        garmin.disconnect()
                    } label: {
                        Text(s.garminDisconnect).font(GS.Font.body).frame(maxWidth: .infinity, minHeight: GS.Size.tapMin, alignment: .leading)
                    }
                } footer: {
                    Text(s.garminDisconnectNote).font(GS.Font.footnote)
                }
                .listRowBackground(GS.Color.surface)
            }
        }
        .scrollContentBackground(.hidden)
        .background(GS.Color.bg.ignoresSafeArea())
        .navigationTitle(s.garminTitle)
        .navigationBarTitleDisplayMode(.inline)
    }

    private var connected: some View {
        Section {
            if let last = garmin.lastSync {
                HStack {
                    Text(strings.garminLastSync).foregroundColor(GS.Color.text)
                    Spacer(minLength: GS.Space.s8)
                    Text(last, format: .dateTime.month().day().hour().minute()).foregroundColor(GS.Color.text2)
                }
                .font(GS.Font.body)
                .frame(minHeight: GS.Size.tapMin)
            }
            Button {
                Task { await garmin.sync() }
            } label: {
                Text(garmin.isSyncing ? strings.garminSyncing : strings.garminSyncNow)
                    .font(GS.Font.body)
                    .frame(maxWidth: .infinity, minHeight: GS.Size.tapMin, alignment: .leading)
            }
            .disabled(garmin.isSyncing)
        } footer: {
            VStack(alignment: .leading, spacing: GS.Space.s4) {
                if let problem = garmin.problem { warning(problem) }
                if let result = garmin.lastResult, garmin.problem == nil || result.added + result.filledIn > 0 {
                    Text(strings.garminResult(result)).font(GS.Font.footnote)
                }
            }
        }
        .listRowBackground(GS.Color.surface)
    }

    private var keyForm: some View {
        Section {
            ForEach(Array(strings.garminSteps.enumerated()), id: \.offset) { index, step in
                note("\(index + 1). \(step)")
            }
            Link(destination: GarminConnect.keyPage) {
                Label(strings.garminOpenPage, systemImage: "arrow.up.right")
                    .font(GS.Font.body)
                    .frame(minHeight: GS.Size.tapMin)
            }
            SecureField(strings.garminKeyField, text: $key)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
                .frame(minHeight: GS.Size.tapMin)
            Button {
                let typed = key
                Task {
                    await garmin.connect(key: typed)
                    if garmin.isConnected, garmin.problem != .badKey { key = "" }
                }
            } label: {
                Text(garmin.isSyncing ? strings.garminSyncing : strings.garminConnect)
                    .font(GS.Font.body.weight(.semibold))
                    .frame(maxWidth: .infinity, minHeight: GS.Size.tapMin)
            }
            .disabled(garmin.isSyncing || key.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
        } header: {
            Text(strings.garminStepsTitle).font(GS.Font.footnote).textCase(nil)
        } footer: {
            VStack(alignment: .leading, spacing: GS.Space.s4) {
                if !garmin.isConnected, let problem = garmin.problem { warning(problem) }
                Text(strings.garminKeyNote).font(GS.Font.footnote)
            }
        }
        .listRowBackground(GS.Color.surface)
    }

    private func note(_ text: String) -> some View {
        Text(text)
            .font(GS.Font.footnote)
            .foregroundColor(GS.Color.text2)
            .fixedSize(horizontal: false, vertical: true)
            .padding(.vertical, GS.Space.s4)
    }

    private func warning(_ problem: GarminProblem) -> some View {
        Label(strings.garminProblem(problem), systemImage: "exclamationmark.triangle")
            .font(GS.Font.footnote)
            .foregroundColor(GS.Color.danger)
    }
}
