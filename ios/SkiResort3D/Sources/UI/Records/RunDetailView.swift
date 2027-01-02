import SwiftUI

/// Everything about one run, with its own 3D replay. Pushed from the day page; previous and next
/// change the run in place, so Back always returns to the day.
struct RunDetailView: View {
    @EnvironmentObject private var viewModel: MainViewModel
    @Environment(\.dismiss) private var dismiss
    @Environment(\.dynamicTypeSize) private var dynamicTypeSize
    let trackId: String
    @State private var runNumber: Int

    init(trackId: String, runNumber: Int) {
        self.trackId = trackId
        _runNumber = State(initialValue: runNumber)
    }

    var body: some View {
        if let day = viewModel.dayAnalysis, day.trackId == trackId,
           let run = day.analysis.runs.first(where: { $0.runNumber == runNumber }) {
            content(day: day, run: run)
        } else {
            Color.clear
                .background(GS.Color.bg.ignoresSafeArea())
                .onAppear { dismiss() }
        }
    }

    private func content(day: TrackDayAnalysis, run: RideLeg) -> some View {
        let s = viewModel.strings
        let units = viewModel.settingsStore.settings.unitSystem
        let range = run.startIndex...run.endIndex
        return ScrollView {
            VStack(alignment: .leading, spacing: GS.Space.s16) {
                header(run: run, day: day, strings: s)
                Button {
                    Task { await viewModel.launchReplay(trackId: trackId, run: run) }
                } label: {
                    Label(s.rideReplayRun, systemImage: "play.fill")
                }
                .buttonStyle(.gsPrimary)

                RunRouteView(run: run, points: day.points, units: units, strings: s, turnPath: day.turns[run.runNumber]?.path)
                    .gsCard(cornerRadius: GS.Radius.lg)
                if let turns = day.turns[run.runNumber], turns.turns.count >= TurnsView.minimumShown {
                    TurnsView(turns: turns, strings: s)
                        .gsCard(cornerRadius: GS.Radius.lg)
                }
                stats(run: run, strings: s, units: units)
                if !run.pistes.isEmpty { pistes(run: run, strings: s, units: units) }
                TrackChartsView(
                    points: Array(day.points[range]),
                    units: units,
                    strings: s,
                    languageCode: viewModel.settingsStore.settings.language.resolvedCode,
                    elevations: Array(day.elevations[range]),
                    avgSpeedKmh: run.avgSpeedKmh,
                    showsSeconds: true
                )
                .gsCard(cornerRadius: GS.Radius.lg)
            }
            .padding(GS.Space.s16)
            .frame(maxWidth: GS.Size.contentMaxWidth)
            .frame(maxWidth: .infinity)
        }
        .id(run.runNumber) // a new run starts at the top of the page again
        .background(GS.Color.bg.ignoresSafeArea())
        .navigationTitle(s.rideRunName(run.runNumber))
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItemGroup(placement: .navigationBarTrailing) {
                Button { runNumber -= 1 } label: { Image(systemName: "chevron.up") }
                    .disabled(run.runNumber <= 1)
                    .accessibilityLabel(Text(s.ridePrevious))
                Button { runNumber += 1 } label: { Image(systemName: "chevron.down") }
                    .disabled(run.runNumber >= day.analysis.runs.count)
                    .accessibilityLabel(Text(s.rideNext))
            }
        }
    }

    private func header(run: RideLeg, day: TrackDayAnalysis, strings s: AppStrings) -> some View {
        let marks = s.rideMarks(run, in: day.analysis)
        return HStack(spacing: GS.Space.s12) {
            RunBadge(run: run, size: 44)
            VStack(alignment: .leading, spacing: GS.Space.s4) {
                Text(s.ridePlace(run))
                    .font(GS.Font.title3)
                    .foregroundColor(GS.Color.text)
                    .fixedSize(horizontal: false, vertical: true)
                    .accessibilityAddTraits(.isHeader)
                Text(GSActivityFormat.timeRange(startMs: run.startTimeMs, endMs: run.endTimeMs))
                    .font(GS.Font.subhead.monospacedDigit())
                    .foregroundColor(GS.Color.text2)
                if !marks.isEmpty { RideMarks(marks: marks) }
            }
            Spacer(minLength: 0)
            HelpButton(topic: "run", strings: s)
        }
    }

    private func stats(run: RideLeg, strings s: AppStrings, units: UnitSystem) -> some View {
        var tiles: [(String, String)] = [
            (s.rideDrop, UnitFormatter.formatElevation(run.dropM, units: units)),
            (s.distance, UnitFormatter.formatDistance(run.distanceM, units: units)),
            (s.maxSpeed, UnitFormatter.formatSpeed(run.maxSpeedKmh, units: units)),
            (s.avgSpeed, UnitFormatter.formatSpeed(run.avgSpeedKmh, units: units)),
            (s.rideMoving, UnitFormatter.formatDuration(run.movingSec)),
            (s.rideStopped, UnitFormatter.formatDuration(max(0, run.durationSec - run.movingSec))),
        ]
        if let avg = run.avgSlopeDeg { tiles.append((s.rideAvgSlope, "\(Int(avg.rounded()))°")) }
        if let steepest = run.maxSlopeDeg { tiles.append((s.rideMaxSlope, "\(Int(steepest.rounded()))°")) }
        if let start = run.startEleM { tiles.append((s.rideStartElevation, UnitFormatter.formatElevation(start, units: units))) }
        if let end = run.endEleM { tiles.append((s.rideEndElevation, UnitFormatter.formatElevation(end, units: units))) }
        let columns = Array(
            repeating: GridItem(.flexible(), spacing: GS.Space.s8, alignment: .top),
            count: dynamicTypeSize.isAccessibilitySize ? 1 : 2
        )
        return LazyVGrid(columns: columns, alignment: .leading, spacing: GS.Space.s8) {
            ForEach(tiles.indices, id: \.self) { i in
                let parts = GSActivityFormat.splitValueUnit(tiles[i].1)
                GSStatTile(label: tiles[i].0, value: parts.value, unit: parts.unit)
            }
        }
    }

    private func pistes(run: RideLeg, strings s: AppStrings, units: UnitSystem) -> some View {
        VStack(alignment: .leading, spacing: GS.Space.s12) {
            Text(s.ridePistesTitle)
                .font(GS.Font.headline)
                .foregroundColor(GS.Color.text)
                .accessibilityAddTraits(.isHeader)
            ForEach(run.pistes.indices, id: \.self) { i in
                let piste = run.pistes[i]
                let color = s.ridePisteColor(piste.difficulty)
                HStack(spacing: GS.Space.s8) {
                    Circle()
                        .fill(PisteTone(piste.difficulty).lineColor)
                        .frame(width: 12, height: 12)
                        .accessibilityHidden(true)
                    Text(piste.name ?? s.rideUnnamed(color))
                        .font(GS.Font.body)
                        .foregroundColor(GS.Color.text)
                    Spacer(minLength: GS.Space.s8)
                    if piste.name != nil {
                        Text(color)
                            .font(GS.Font.footnote)
                            .foregroundColor(GS.Color.text2)
                    }
                    Text(UnitFormatter.formatDistance(piste.distanceM, units: units))
                        .font(GS.Font.subhead.monospacedDigit())
                        .foregroundColor(GS.Color.text)
                }
                .accessibilityElement(children: .combine)
            }
            if run.otherDistanceM >= 50 {
                HStack(spacing: GS.Space.s8) {
                    Circle()
                        .strokeBorder(GS.Color.text2, lineWidth: 1.5)
                        .frame(width: 12, height: 12)
                        .accessibilityHidden(true)
                    Text(s.rideOtherGround)
                        .font(GS.Font.body)
                        .foregroundColor(GS.Color.text)
                    Spacer(minLength: GS.Space.s8)
                    Text(UnitFormatter.formatDistance(run.otherDistanceM, units: units))
                        .font(GS.Font.subhead.monospacedDigit())
                        .foregroundColor(GS.Color.text)
                }
                .accessibilityElement(children: .combine)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .gsCard(cornerRadius: GS.Radius.lg)
    }
}
