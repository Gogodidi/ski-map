import SwiftUI

extension PisteTone {
    /// For lines and dots on a page; readable in light and dark mode.
    var lineColor: Color {
        switch self {
        case .green: return GS.Color.Trail.green
        case .blue: return GS.Color.Trail.blue
        case .red: return GS.Color.Trail.red
        case .black: return GS.Color.Trail.blackRing
        case .other: return GS.Color.text3
        }
    }

    /// Behind white text.
    var badgeColor: Color {
        switch self {
        case .green: return GS.Color.Trail.Map.green
        case .blue: return GS.Color.Trail.Map.blue
        case .red: return GS.Color.Trail.Map.red
        case .black: return GS.Color.Trail.Map.black
        case .other: return GS.Color.Trail.Map.unknown
        }
    }
}

/// Run number on the color of its piste.
struct RunBadge: View {
    let run: RideLeg
    var size: CGFloat = 36

    var body: some View {
        let tone = PisteTone(run.mainDifficulty)
        Text("\(run.runNumber)")
            .font(GS.Font.headline.monospacedDigit())
            .foregroundColor(.white)
            .minimumScaleFactor(0.5)
            .lineLimit(1)
            .padding(4)
            .frame(width: size, height: size)
            .background(Circle().fill(tone.badgeColor))
            .overlay(Circle().strokeBorder(tone.lineColor, lineWidth: 1))
    }
}

struct RideMarks: View {
    let marks: [String]

    var body: some View {
        ViewThatFits(in: .horizontal) {
            HStack(spacing: GS.Space.s4) { chips }
            VStack(alignment: .leading, spacing: GS.Space.s4) { chips }
        }
    }

    private var chips: some View {
        ForEach(marks, id: \.self) { GSChip(text: $0, tone: .accent) }
    }
}

/// The whole day as one elevation line: runs in their piste color with their number, lifts in gray.
struct DayTimelineView: View {
    private struct Sample {
        let index: Int
        let timeMs: Int64
        let ele: Double
    }

    let units: UnitSystem
    let strings: AppStrings
    let onOpenRun: (Int) -> Void
    private let analysis: RideAnalysis
    private let samples: [Sample]
    private let low: Double
    private let high: Double

    init(day: TrackDayAnalysis, units: UnitSystem, strings: AppStrings, onOpenRun: @escaping (Int) -> Void) {
        self.units = units
        self.strings = strings
        self.onOpenRun = onOpenRun
        analysis = day.analysis
        // Every leg keeps its own end points, so short runs do not vanish on a long day.
        let step = max(1, day.points.count / 500)
        var wanted = Set(stride(from: 0, to: day.points.count, by: step))
        for leg in day.analysis.legs { wanted.formUnion([leg.startIndex, leg.endIndex]) }
        samples = wanted.sorted().compactMap { i in
            day.drawnElevation(at: i).map { Sample(index: i, timeMs: day.points[i].timestampMs, ele: $0) }
        }
        low = samples.map(\.ele).min() ?? 0
        high = samples.map(\.ele).max() ?? 0
    }

    private var startMs: Int64 { samples.first?.timeMs ?? 0 }
    private var spanMs: Double { max(1, Double((samples.last?.timeMs ?? 1) - startMs)) }

    var body: some View {
        if samples.count >= 2 {
            VStack(alignment: .leading, spacing: GS.Space.s8) {
                HStack(alignment: .firstTextBaseline) {
                    Text(strings.rideTimelineTitle)
                        .font(GS.Font.headline)
                        .foregroundColor(GS.Color.text)
                    Spacer(minLength: GS.Space.s8)
                    Text("\(UnitFormatter.formatElevation(low, units: units))\u{2013}\(UnitFormatter.formatElevation(high, units: units))")
                        .font(GS.Font.subhead.monospacedDigit())
                        .foregroundColor(GS.Color.text2)
                }
                GeometryReader { geo in
                    Canvas { context, size in draw(in: &context, size: size) }
                        .contentShape(Rectangle())
                        .onTapGesture { location in
                            if let run = run(atX: location.x, width: geo.size.width) { onOpenRun(run.runNumber) }
                        }
                }
                .frame(height: 170)
                .accessibilityHidden(true) // the list below says the same, run by run
                HStack {
                    let middle = startMs + Int64(spanMs / 2)
                    Text(clock(startMs))
                    Spacer()
                    Text(clock(middle))
                    Spacer()
                    Text(clock(startMs + Int64(spanMs)))
                }
                .font(GS.Font.footnote.monospacedDigit())
                .foregroundColor(GS.Color.text3)
                .accessibilityHidden(true)
                Text(strings.rideTimelineHint)
                    .font(GS.Font.footnote)
                    .foregroundColor(GS.Color.text2)
                    .accessibilityHidden(true)
            }
        }
    }

    private func clock(_ ms: Int64) -> String { GSActivityFormat.timeRange(startMs: ms, endMs: nil) }

    private func run(atX x: CGFloat, width: CGFloat) -> RideLeg? {
        let t = startMs + Int64(Double(x / max(width, 1)) * spanMs)
        func distance(_ run: RideLeg) -> Int64 {
            if t >= run.startTimeMs && t <= run.endTimeMs { return 0 }
            return min(abs(t - run.startTimeMs), abs(t - run.endTimeMs))
        }
        guard let nearest = analysis.runs.min(by: { distance($0) < distance($1) }) else { return nil }
        return Double(distance(nearest)) <= spanMs / 30 ? nearest : nil
    }

    private func draw(in context: inout GraphicsContext, size: CGSize) {
        let top: CGFloat = 24
        let bottom = size.height - 2
        let range = max(high - low, 1)
        func point(_ s: Sample) -> CGPoint {
            CGPoint(
                x: CGFloat(Double(s.timeMs - startMs) / spanMs) * size.width,
                y: bottom - CGFloat((s.ele - low) / range) * (bottom - top)
            )
        }
        func line(_ part: [Sample]) -> Path {
            Path { p in p.addLines(part.map(point)) }
        }
        for g in 0...2 {
            let y = top + (bottom - top) * CGFloat(g) / 2
            context.stroke(Path { $0.move(to: CGPoint(x: 0, y: y)); $0.addLine(to: CGPoint(x: size.width, y: y)) },
                           with: .color(GS.Color.border), lineWidth: 1)
        }
        context.stroke(line(samples), with: .color(GS.Color.borderStrong), lineWidth: 1.5)

        let thick = StrokeStyle(lineWidth: 2.5, lineCap: .round, lineJoin: .round)
        var nextFree: CGFloat = 0
        for leg in analysis.legs {
            let part = samples.filter { $0.index >= leg.startIndex && $0.index <= leg.endIndex }
            guard let first = part.first, let last = part.last, part.count >= 2 else { continue }
            guard leg.kind == .run else {
                context.stroke(line(part), with: .color(GS.Color.text3), style: thick)
                continue
            }
            let color = PisteTone(leg.mainDifficulty).lineColor
            var fill = line(part)
            fill.addLine(to: CGPoint(x: point(last).x, y: bottom))
            fill.addLine(to: CGPoint(x: point(first).x, y: bottom))
            fill.closeSubpath()
            context.fill(fill, with: .color(color.opacity(GS.Color.Data.elevationFillOpacity)))
            context.stroke(line(part), with: .color(color), style: thick)

            let label = context.resolve(
                Text("\(leg.runNumber)").font(.system(size: 12, weight: .bold)).foregroundColor(GS.Color.text)
            )
            let box = label.measure(in: size)
            let center = (point(first).x + point(last).x) / 2
            let x = min(max(center - box.width / 2, 0), size.width - box.width)
            if x >= nextFree {
                context.draw(label, at: CGPoint(x: x, y: max(point(first).y - box.height - 3, 0)), anchor: .topLeading)
                nextFree = x + box.width + 3
            }
        }
    }
}

/// The run seen from above, colored by speed.
struct RunRouteView: View {
    let run: RideLeg
    let units: UnitSystem
    let strings: AppStrings
    private let path: [(x: Double, y: Double, speed: Double)]

    /// Slow to fast. The palest step of the scale is left out: it disappears on a white card.
    private static let ramp = Array(GS.Color.Data.speed.dropFirst())
    private static let rampHex: [UInt32] = [0x7FA8EE, 0x3F6FD8, 0x5B3FB8, 0x8E2C8A]

    init(run: RideLeg, points: [TrackPoint], units: UnitSystem, strings: AppStrings) {
        self.run = run
        self.units = units
        self.strings = strings
        let step = max(1, (run.endIndex - run.startIndex) / 500)
        var indices = Array(stride(from: run.startIndex, to: run.endIndex, by: step))
        indices.append(run.endIndex)
        let k = cos(points[run.startIndex].lat * .pi / 180)
        let raw: [Double] = indices.enumerated().map { n, i in
            if let speed = points[i].speedMps { return speed * 3.6 }
            let q = points[indices[max(n - 1, 0)]]
            let sec = Double(points[i].timestampMs - q.timestampMs) / 1000
            guard sec > 0 else { return 0 }
            return GeoUtils.haversineDistanceMeters(lat1: q.lat, lon1: q.lon, lat2: points[i].lat, lon2: points[i].lon) / sec * 3.6
        }
        path = indices.enumerated().map { n, i in
            // Median of three, so one GPS glitch does not paint a fast spot.
            let speed = n == 0 || n == raw.count - 1 ? raw[n] : [raw[n - 1], raw[n], raw[n + 1]].sorted()[1]
            return (points[i].lon * k, -points[i].lat, speed)
        }
    }

    var body: some View {
        VStack(alignment: .leading, spacing: GS.Space.s8) {
            Text(strings.rideRouteTitle)
                .font(GS.Font.headline)
                .foregroundColor(GS.Color.text)
            Canvas { context, size in draw(in: &context, size: size) }
                .frame(height: 230)
                .accessibilityHidden(true)
            HStack(spacing: GS.Space.s8) {
                Text(strings.rideSlow)
                Capsule()
                    .fill(LinearGradient(colors: Self.ramp, startPoint: .leading, endPoint: .trailing))
                    .frame(width: 110, height: 6)
                Text(UnitFormatter.formatSpeed(run.maxSpeedKmh, units: units))
            }
            .font(GS.Font.footnote.monospacedDigit())
            .foregroundColor(GS.Color.text2)
            .accessibilityHidden(true)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private func draw(in context: inout GraphicsContext, size: CGSize) {
        let xs = path.map(\.x)
        let ys = path.map(\.y)
        guard let minX = xs.min(), let maxX = xs.max(), let minY = ys.min(), let maxY = ys.max() else { return }
        let pad: CGFloat = 14
        let w = max(maxX - minX, 1e-7)
        let h = max(maxY - minY, 1e-7)
        let scale = min(Double(size.width - 2 * pad) / w, Double(size.height - 2 * pad) / h)
        let ox = (Double(size.width) - w * scale) / 2
        let oy = (Double(size.height) - h * scale) / 2
        let pts = path.map { CGPoint(x: ox + ($0.x - minX) * scale, y: oy + ($0.y - minY) * scale) }
        let top = max(run.maxSpeedKmh, 1)
        let style = StrokeStyle(lineWidth: 5, lineCap: .round)
        for i in pts.indices.dropFirst() {
            let piece = Path { $0.move(to: pts[i - 1]); $0.addLine(to: pts[i]) }
            context.stroke(piece, with: .color(Self.color(share: path[i].speed / top)), style: style)
        }
        func circle(_ c: CGPoint, _ r: CGFloat) -> Path { Path(ellipseIn: CGRect(x: c.x - r, y: c.y - r, width: 2 * r, height: 2 * r)) }
        if let start = pts.first, let end = pts.last {
            context.fill(circle(start, 8), with: .color(GS.Color.surface))
            context.stroke(circle(start, 5), with: .color(GS.Color.text), lineWidth: 2.5)
            context.fill(circle(end, 8), with: .color(GS.Color.surface))
            context.fill(circle(end, 6), with: .color(GS.Color.text))
        }
    }

    private static func color(share: Double) -> Color {
        let pos = min(max(share, 0), 1) * Double(rampHex.count - 1)
        let i = min(Int(pos), rampHex.count - 2)
        let f = pos - Double(i)
        func channel(_ shift: UInt32) -> Double {
            let a = Double((rampHex[i] >> shift) & 0xFF)
            let b = Double((rampHex[i + 1] >> shift) & 0xFF)
            return (a + (b - a) * f) / 255
        }
        return Color(red: channel(16), green: channel(8), blue: channel(0))
    }
}

/// The list of the day: numbered runs, slim lift rows and longer breaks.
struct RideListView: View {
    let analysis: RideAnalysis
    let units: UnitSystem
    let strings: AppStrings
    let onOpenRun: (Int) -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: GS.Space.s8) {
            ViewThatFits(in: .horizontal) {
                HStack(alignment: .firstTextBaseline) {
                    title
                    Spacer(minLength: GS.Space.s8)
                    times
                }
                VStack(alignment: .leading, spacing: GS.Space.s2) {
                    title
                    times
                }
            }
            ForEach(RideRow.rows(for: analysis)) { row in
                switch row {
                case .leg(let leg) where leg.kind == .run:
                    runRow(leg)
                case .leg(let lift):
                    slimRow(
                        icon: "cablecar",
                        text: lift.liftName ?? strings.rideLift,
                        detail: UnitFormatter.formatDuration(lift.durationSec)
                            + (lift.climbM >= 1 ? " · " + GSActivityFormat.signedElevation(lift.climbM, units: units) : "")
                    )
                case .rest(let startMs, let minutes):
                    slimRow(
                        icon: "cup.and.saucer",
                        text: strings.rideRest(minutes: minutes),
                        detail: GSActivityFormat.timeRange(startMs: startMs, endMs: nil)
                    )
                }
            }
        }
    }

    private var title: some View {
        Text(strings.rideRunsTitle)
            .font(GS.Font.title3)
            .foregroundColor(GS.Color.text)
            .accessibilityAddTraits(.isHeader)
    }

    private var times: some View {
        Text("\(strings.rideSkiTime) \(UnitFormatter.formatDuration(analysis.skiingSec)) · \(strings.rideLiftTime) \(UnitFormatter.formatDuration(analysis.liftSec))")
            .font(GS.Font.footnote.monospacedDigit())
            .foregroundColor(GS.Color.text2)
    }

    private func runRow(_ run: RideLeg) -> some View {
        let marks = strings.rideMarks(run, in: analysis)
        return Button {
            onOpenRun(run.runNumber)
        } label: {
            HStack(spacing: GS.Space.s12) {
                RunBadge(run: run)
                VStack(alignment: .leading, spacing: GS.Space.s4) {
                    Text(strings.ridePlace(run))
                        .font(GS.Font.headline)
                        .foregroundColor(GS.Color.text)
                        .lineLimit(2)
                    Text("\(GSActivityFormat.timeRange(startMs: run.startTimeMs, endMs: nil)) · \(UnitFormatter.formatDuration(run.durationSec)) · \(UnitFormatter.formatDistance(run.distanceM, units: units))")
                        .font(GS.Font.footnote.monospacedDigit())
                        .foregroundColor(GS.Color.text2)
                    if !marks.isEmpty { RideMarks(marks: marks) }
                }
                .multilineTextAlignment(.leading)
                Spacer(minLength: 0)
                VStack(alignment: .trailing, spacing: GS.Space.s2) {
                    Text(GSActivityFormat.signedElevation(-run.dropM, units: units))
                        .font(GS.Font.headline.monospacedDigit())
                        .foregroundColor(GS.Color.text)
                    Text(UnitFormatter.formatSpeed(run.maxSpeedKmh, units: units))
                        .font(GS.Font.footnote.monospacedDigit())
                        .foregroundColor(GS.Color.text2)
                }
                .fixedSize()
                Image(systemName: "chevron.right")
                    .font(.system(size: 13, weight: .semibold))
                    .foregroundColor(GS.Color.text3)
                    .accessibilityHidden(true)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .gsCard(padding: GS.Space.s12)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityElement(children: .combine)
    }

    private func slimRow(icon: String, text: String, detail: String) -> some View {
        HStack(spacing: GS.Space.s12) {
            Image(systemName: icon)
                .font(.system(size: 15, weight: .medium))
                .frame(width: 36)
                .accessibilityHidden(true)
            Text(text)
                .lineLimit(2)
            Spacer(minLength: GS.Space.s8)
            Text(detail)
                .monospacedDigit()
        }
        .font(GS.Font.subhead)
        .foregroundColor(GS.Color.text2)
        .padding(.horizontal, GS.Space.s12)
        .frame(minHeight: 32)
        .accessibilityElement(children: .combine)
    }
}
