import SwiftUI
import Charts
import Accessibility

/// Elevation and speed charts for the day detail (NATIVE-SCREENS 5.5 item 4, TD9–TD11).
/// X axis is elapsed time (h:mm, at most 5 ticks), Y axis 3 ticks in the user's units.
/// Touch and hold, then drag, to read a value (iOS 16: chartOverlay + gesture).
struct TrackChartsView: View {
    let points: [TrackPoint]
    let units: UnitSystem
    let strings: AppStrings
    var languageCode: String = "en"
    /// Corrected elevations, one per point; the phone's own readings when nil.
    var elevations: [Double?]? = nil
    /// TD9: the track's elevation range in meters, shown beside the elevation title.
    var elevationRangeM: (Double, Double)? = nil
    /// Track average speed in km/h for the "Avg 32.1 km/h" note on the speed chart.
    var avgSpeedKmh: Double? = nil
    /// iPhone landscape: the two charts side by side.
    var sideBySide: Bool = false
    /// A single run: the time axis reads minutes and seconds.
    var showsSeconds: Bool = false

    fileprivate struct Sample: Identifiable {
        let id: Int
        let minute: Double
        let ele: Double
        let speed: Double
    }

    /// Speed line: data.speed[4] in light mode, data.speed[0] in dark mode (DESIGN 2.4).
    private static let speedColor = Color(uiColor: GS.UIPalette.dynamic(
        light: GS.UIPalette.hex(0x8E2C8A),
        dark: GS.UIPalette.hex(0xC9DCF7)
    ))

    private var samples: [Sample] {
        guard let startMs = points.first?.timestampMs, !points.isEmpty else { return [] }
        let strideStep = max(1, points.count / 120)
        let speeds = TrackStatsCalculator.speedsMps(points: points)
        var out: [Sample] = []
        for idx in stride(from: 0, to: points.count, by: strideStep) {
            let p = points[idx]
            let minute = Double(p.timestampMs - startMs) / 60_000.0
            let rawEle = elevations?[idx] ?? p.rawGpsEleM ?? out.last?.ele ?? 0
            let displayEle = units == .imperial ? rawEle * 3.28084 : rawEle
            let rawSpd = speeds[idx] * 3.6
            let displaySpd = units == .imperial ? rawSpd * 0.621371 : rawSpd
            out.append(Sample(id: idx, minute: minute, ele: displayEle, speed: displaySpd))
        }
        return out
    }

    private var eleUnit: String { units == .imperial ? "ft" : "m" }
    private var speedUnit: String { units == .imperial ? "mph" : "km/h" }

    var body: some View {
        let data = samples
        if data.count >= 2 {
            let layout = sideBySide
                ? AnyLayout(HStackLayout(alignment: .top, spacing: GS.Space.s16))
                : AnyLayout(VStackLayout(alignment: .leading, spacing: GS.Space.s16))
            layout {
                elevationChart(data)
                speedChart(data)
            }
        }
    }

    // MARK: Charts

    private func elevationChart(_ data: [Sample]) -> some View {
        let s = strings
        let rangeText = elevationRangeM.map {
            "\(UnitFormatter.formatElevation($0.0, units: units))\u{2013}\(UnitFormatter.formatElevation($0.1, units: units))"
        }
        let eles = data.map(\.ele)
        let lo = eles.min() ?? 0
        let hi = eles.max() ?? 0
        return TrackChartPanel(
            title: s.recordsElevationNow,
            note: rangeText,
            samples: data,
            value: \.ele,
            unit: eleUnit,
            color: GS.Color.accent,
            fillsArea: true,
            height: 160,
            showsSeconds: showsSeconds,
            accessibilityLabel: s.a11yElevationChart,
            accessibilityValue: s.a11yChartRange("\(Int(lo.rounded())) \(eleUnit)", "\(Int(hi.rounded())) \(eleUnit)"),
            descriptor: TrackChartDescriptor(
                title: s.a11yElevationChart,
                xTitle: s.duration,
                yTitle: "\(s.recordsElevationNow) (\(eleUnit))",
                samples: data.map { ($0.minute, $0.ele) },
                showsSeconds: showsSeconds
            )
        )
    }

    private func speedChart(_ data: [Sample]) -> some View {
        let s = strings
        let speeds = data.map(\.speed)
        let lo = speeds.min() ?? 0
        let hi = speeds.max() ?? 0
        let avgText = avgSpeedKmh.map { s.detailAvgValue(UnitFormatter.formatSpeed($0, units: units)) }
        var value = s.a11yChartRange(String(format: "%.1f %@", lo, speedUnit), String(format: "%.1f %@", hi, speedUnit))
        if let avgText { value += s.t("，", "、", ", ", ", ") + avgText }
        return TrackChartPanel(
            title: s.detailSpeedChart,
            note: avgText,
            samples: data,
            value: \.speed,
            unit: speedUnit,
            color: Self.speedColor,
            fillsArea: false,
            height: 120,
            showsSeconds: showsSeconds,
            accessibilityLabel: s.a11ySpeedChart,
            accessibilityValue: value,
            descriptor: TrackChartDescriptor(
                title: s.a11ySpeedChart,
                xTitle: s.duration,
                yTitle: "\(s.detailSpeedChart) (\(speedUnit))",
                samples: data.map { ($0.minute, $0.speed) },
                showsSeconds: showsSeconds
            )
        )
    }
}

/// One chart with its title row, touch read-out and VoiceOver description.
private struct TrackChartPanel: View {
    let title: String
    let note: String?
    let samples: [TrackChartsView.Sample]
    let value: KeyPath<TrackChartsView.Sample, Double>
    let unit: String
    let color: Color
    let fillsArea: Bool
    let height: CGFloat
    let showsSeconds: Bool
    let accessibilityLabel: String
    let accessibilityValue: String
    let descriptor: TrackChartDescriptor

    @State private var selected: TrackChartsView.Sample?

    /// Speed starts at 0. Elevation starts just below the lowest point: from 0 m a run looks flat.
    private var yDomain: ClosedRange<Double> {
        let values = samples.map { $0[keyPath: value] }
        let high = values.max() ?? 1
        guard fillsArea else { return 0...max(high * 1.1, 1) }
        let low = values.min() ?? 0
        let margin = max((high - low) * 0.08, 5)
        return (low - margin)...(high + margin)
    }

    var body: some View {
        let totalMinutes = samples.last?.minute ?? 0
        let ticks = GSActivityFormat.elapsedTicks(totalMinutes: totalMinutes)

        VStack(alignment: .leading, spacing: GS.Space.s8) {
            ViewThatFits(in: .horizontal) {
                HStack(alignment: .firstTextBaseline, spacing: GS.Space.s8) { titleRow }
                VStack(alignment: .leading, spacing: GS.Space.s2) { titleRow }
            }

            Chart {
                ForEach(samples) { item in
                    if fillsArea {
                        AreaMark(
                            x: .value("t", item.minute),
                            yStart: .value("v", yDomain.lowerBound),
                            yEnd: .value("v", item[keyPath: value])
                        )
                        .foregroundStyle(color.opacity(GS.Color.Data.elevationFillOpacity))
                    }
                    LineMark(
                        x: .value("t", item.minute),
                        y: .value("v", item[keyPath: value])
                    )
                    .foregroundStyle(color)
                    .lineStyle(StrokeStyle(lineWidth: 2))
                }
                if let selected {
                    RuleMark(x: .value("t", selected.minute))
                        .foregroundStyle(GS.Color.text3)
                        .lineStyle(StrokeStyle(lineWidth: 1))
                        .annotation(position: .top, alignment: .center, spacing: 4) {
                            readout(for: selected)
                        }
                    PointMark(
                        x: .value("t", selected.minute),
                        y: .value("v", selected[keyPath: value])
                    )
                    .foregroundStyle(color)
                }
            }
            .chartXScale(domain: 0...max(totalMinutes, 1))
            .chartYScale(domain: yDomain)
            .chartXAxis {
                AxisMarks(values: ticks) { mark in
                    AxisGridLine().foregroundStyle(GS.Color.border)
                    AxisValueLabel {
                        if let minutes = mark.as(Double.self) {
                            Text(GSActivityFormat.elapsedLabel(minutes: minutes, showsSeconds: showsSeconds))
                                .font(GS.Font.footnote.monospacedDigit())
                                .foregroundColor(GS.Color.text3)
                        }
                    }
                }
            }
            .chartYAxis {
                AxisMarks(position: .leading, values: .automatic(desiredCount: 3)) { mark in
                    AxisGridLine().foregroundStyle(GS.Color.border)
                    AxisValueLabel {
                        if let v = mark.as(Double.self) {
                            Text("\(Int(v.rounded()))")
                                .font(GS.Font.footnote.monospacedDigit())
                                .foregroundColor(GS.Color.text3)
                        }
                    }
                }
            }
            .chartOverlay { proxy in
                GeometryReader { geo in
                    Rectangle()
                        .fill(Color.clear)
                        .contentShape(Rectangle())
                        // Hold first so vertical scrolling of the page still works.
                        .gesture(
                            LongPressGesture(minimumDuration: 0.2)
                                .sequenced(before: DragGesture(minimumDistance: 0))
                                .onChanged { state in
                                    if case .second(true, let drag?) = state {
                                        select(at: drag.location, proxy: proxy, geo: geo)
                                    }
                                }
                                .onEnded { _ in selected = nil }
                        )
                }
            }
            .frame(height: height)
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(Text(accessibilityLabel))
            .accessibilityValue(Text(accessibilityValue))
            .accessibilityChartDescriptor(descriptor)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    @ViewBuilder
    private var titleRow: some View {
        Text(title)
            .font(GS.Font.headline)
            .foregroundColor(GS.Color.text)
        if let note {
            Spacer(minLength: 0)
            Text(note)
                .font(GS.Font.subhead.monospacedDigit())
                .foregroundColor(GS.Color.text2)
        }
    }

    private func readout(for sample: TrackChartsView.Sample) -> some View {
        VStack(spacing: 0) {
            Text(String(format: "%.0f %@", sample[keyPath: value], unit))
                .font(GS.Font.footnote.weight(.semibold).monospacedDigit())
                .foregroundColor(GS.Color.text)
            Text(GSActivityFormat.elapsedLabel(minutes: sample.minute, showsSeconds: showsSeconds))
                .font(GS.Font.footnote.monospacedDigit())
                .foregroundColor(GS.Color.text2)
        }
        .padding(.horizontal, GS.Space.s8)
        .padding(.vertical, GS.Space.s4)
        .background(RoundedRectangle(cornerRadius: GS.Radius.xs, style: .continuous).fill(GS.Color.surface))
        .overlay(RoundedRectangle(cornerRadius: GS.Radius.xs, style: .continuous).strokeBorder(GS.Color.border, lineWidth: 1))
    }

    private func select(at location: CGPoint, proxy: ChartProxy, geo: GeometryProxy) {
        let plot = geo[proxy.plotAreaFrame]
        let x = location.x - plot.origin.x
        guard let minute: Double = proxy.value(atX: x) else { return }
        selected = samples.min { abs($0.minute - minute) < abs($1.minute - minute) }
    }
}

/// VoiceOver audio-graph description of a chart (AXChartDescriptor, iOS 15+).
private struct TrackChartDescriptor: AXChartDescriptorRepresentable {
    let title: String
    let xTitle: String
    let yTitle: String
    let samples: [(Double, Double)]
    let showsSeconds: Bool

    func makeChartDescriptor() -> AXChartDescriptor {
        let xs = samples.map(\.0)
        let ys = samples.map(\.1)
        let xAxis = AXNumericDataAxisDescriptor(
            title: xTitle,
            range: (xs.min() ?? 0)...(max(xs.max() ?? 1, (xs.min() ?? 0) + 1)),
            gridlinePositions: []
        ) { GSActivityFormat.elapsedLabel(minutes: $0, showsSeconds: showsSeconds) }
        let yAxis = AXNumericDataAxisDescriptor(
            title: yTitle,
            range: (ys.min() ?? 0)...(max(ys.max() ?? 1, (ys.min() ?? 0) + 1)),
            gridlinePositions: []
        ) { String(format: "%.0f", $0) }
        let series = AXDataSeriesDescriptor(
            name: title,
            isContinuous: true,
            dataPoints: samples.map { AXDataPoint(x: $0.0, y: $0.1) }
        )
        return AXChartDescriptor(title: title, summary: nil, xAxis: xAxis, yAxis: yAxis, additionalAxes: [], series: [series])
    }
}
