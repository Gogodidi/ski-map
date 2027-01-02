import SwiftUI

/// Left and right turns of a run. The bar shows how the turning time was shared between the sides.
struct TurnsView: View {
    let turns: RunTurns
    let strings: AppStrings

    /// Fewer turns than this say nothing about rhythm or balance.
    static let minimumShown = 4

    var body: some View {
        let left = turns.left.reduce(0) { $0 + $1.seconds }
        let right = turns.right.reduce(0) { $0 + $1.seconds }
        return VStack(alignment: .leading, spacing: GS.Space.s12) {
            Text(strings.rideTurnsTitle)
                .font(GS.Font.headline)
                .foregroundColor(GS.Color.text)
                .accessibilityAddTraits(.isHeader)
            Text(strings.rideTurnRhythm(Self.seconds(turns.averageSec)))
                .font(GS.Font.body)
                .foregroundColor(GS.Color.text)
            HStack(alignment: .top, spacing: GS.Space.s12) {
                side(strings.rideLeftTurns, turns.left, .leading)
                Spacer(minLength: 0)
                side(strings.rideRightTurns, turns.right, .trailing)
            }
            GeometryReader { geo in
                let usable = geo.size.width - 2
                HStack(spacing: 2) {
                    Rectangle().fill(GS.Color.accent).frame(width: max(usable * left / max(left + right, 0.1), 2))
                    Rectangle().fill(GS.Color.text2)
                }
            }
            .frame(height: 10)
            .clipShape(Capsule())
            .accessibilityHidden(true)
            Text(strings.rideTurnsNote)
                .font(GS.Font.footnote)
                .foregroundColor(GS.Color.text2)
                .fixedSize(horizontal: false, vertical: true)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private func side(_ label: String, _ list: [SkiTurn], _ alignment: HorizontalAlignment) -> some View {
        VStack(alignment: alignment, spacing: GS.Space.s4) {
            Text(label)
                .font(GS.Font.footnote)
                .foregroundColor(GS.Color.text2)
            Text(strings.rideTurnCount(list.count))
                .font(GS.Font.title3)
                .foregroundColor(GS.Color.text)
            if !list.isEmpty {
                let count = Double(list.count)
                Text(strings.rideTurnAverage(
                    Self.seconds(list.reduce(0) { $0 + $1.seconds } / count),
                    Int((list.reduce(0) { $0 + $1.angleDeg } / count).rounded())
                ))
                .font(GS.Font.footnote)
                .foregroundColor(GS.Color.text2)
                .multilineTextAlignment(alignment == .leading ? .leading : .trailing)
            }
        }
        .accessibilityElement(children: .combine)
    }

    private static func seconds(_ value: Double) -> String { String(format: "%.1f", value) }
}
