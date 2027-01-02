import SwiftUI

/// Texts of the help cards, from the same bundled file as the 3D map page (`web/public/help/cards.json`).
struct HelpLibrary: Decodable {
    struct Card: Decodable, Equatable {
        let title: String
        let what: String
        let how: [String]
        let know: [String]
    }

    struct Labels: Decodable {
        let open: String
        let how: String
        let know: String
        let close: String
    }

    private struct Entry: Decodable {
        let art: String?
        let texts: [String: Card]

        private struct Key: CodingKey {
            let stringValue: String
            var intValue: Int? { nil }
            init(stringValue: String) { self.stringValue = stringValue }
            init?(intValue: Int) { nil }
        }

        init(from decoder: Decoder) throws {
            let box = try decoder.container(keyedBy: Key.self)
            art = try box.decodeIfPresent(String.self, forKey: Key(stringValue: "art"))
            texts = try box.allKeys.filter { $0.stringValue != "art" }.reduce(into: [:]) {
                $0[$1.stringValue] = try box.decode(Card.self, forKey: $1)
            }
        }
    }

    private let ui: [String: Labels]
    private let cards: [String: Entry]

    private static let folder = Bundle.main.resourceURL?.appendingPathComponent("WebAssets/help")
    /// Nil when the build has no web files; the buttons then stay away.
    static let bundled: HelpLibrary? = folder
        .flatMap { try? Data(contentsOf: $0.appendingPathComponent("cards.json")) }
        .flatMap { try? JSONDecoder().decode(HelpLibrary.self, from: $0) }

    func card(_ topic: String, languageCode: String) -> Card? {
        cards[topic]?.texts[languageCode] ?? cards[topic]?.texts["en"]
    }

    func labels(languageCode: String) -> Labels? { ui[languageCode] ?? ui["en"] }

    func art(_ topic: String, dark: Bool) -> UIImage? {
        guard let name = cards[topic]?.art, let folder = Self.folder else { return nil }
        return UIImage(contentsOfFile: folder.appendingPathComponent("\(name)-\(dark ? "dark" : "light").webp").path)
    }
}

/// The small "?" next to a feature's title. Opens the card that explains the feature.
struct HelpButton: View {
    let topic: String
    let strings: AppStrings
    /// False in toolbars and list headers, which cut off touches outside the button's own room.
    var compact = true
    /// Settings key for a card that also opens by itself, the first time only.
    var opensOnceKey: String?
    @State private var isOpen = false

    var body: some View {
        if let library = HelpLibrary.bundled,
           let card = library.card(topic, languageCode: strings.languageCode),
           let labels = library.labels(languageCode: strings.languageCode) {
            Button {
                isOpen = true
            } label: {
                Image(systemName: "questionmark.circle")
                    .font(.system(size: 18, weight: .medium))
                    .foregroundColor(GS.Color.text3)
                    .frame(width: GS.Size.tapMin, height: GS.Size.tapMin)
                    .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            // 48 pt to touch, but it takes only the room of its icon next to the title
            .padding(compact ? -GS.Space.s12 : 0)
            .accessibilityLabel(Text(labels.open.replacingOccurrences(of: "{title}", with: card.title)))
            .task {
                guard let opensOnceKey, !UserDefaults.standard.bool(forKey: opensOnceKey) else { return }
                // The screen that holds the button may still be sliding in, and then iOS drops a second sheet
                guard (try? await Task.sleep(nanoseconds: 700_000_000)) != nil else { return }
                UserDefaults.standard.set(true, forKey: opensOnceKey)
                isOpen = true
            }
            .sheet(isPresented: $isOpen) {
                HelpCardView(topic: topic, card: card, labels: labels, library: library)
            }
        }
    }
}

private struct HelpCardView: View {
    let topic: String
    let card: HelpLibrary.Card
    let labels: HelpLibrary.Labels
    let library: HelpLibrary
    @Environment(\.dismiss) private var dismiss
    @Environment(\.colorScheme) private var colorScheme
    @Environment(\.verticalSizeClass) private var verticalSizeClass

    var body: some View {
        VStack(spacing: 0) {
            HStack(spacing: GS.Space.s8) {
                Text(card.title)
                    .font(GS.Font.title2)
                    .foregroundColor(GS.Color.text)
                    .fixedSize(horizontal: false, vertical: true)
                    .accessibilityAddTraits(.isHeader)
                Spacer(minLength: 0)
                Button {
                    dismiss()
                } label: {
                    Image(systemName: "xmark")
                        .font(.system(size: 17, weight: .semibold))
                        .foregroundColor(GS.Color.text2)
                        .frame(width: GS.Size.tapMin, height: GS.Size.tapMin)
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityLabel(Text(labels.close))
            }
            .padding(.leading, GS.Space.s20)
            .padding(.trailing, GS.Space.s8)
            .padding(.top, GS.Space.s16)

            ScrollView {
                VStack(alignment: .leading, spacing: GS.Space.s16) {
                    if let art = library.art(topic, dark: colorScheme == .dark) {
                        Image(uiImage: art)
                            .resizable()
                            .aspectRatio(contentMode: .fit)
                            // On its side, a phone is too low for the whole picture and the text
                            .frame(maxWidth: verticalSizeClass == .compact ? 240 : .infinity)
                            .clipShape(RoundedRectangle(cornerRadius: GS.Radius.md, style: .continuous))
                            .accessibilityHidden(true)
                    }
                    Text(card.what)
                        .font(GS.Font.body)
                        .foregroundColor(GS.Color.text)
                        .fixedSize(horizontal: false, vertical: true)
                    section(labels.how, card.how)
                    section(labels.know, card.know)
                }
                .padding(.horizontal, GS.Space.s20)
                .padding(.top, GS.Space.s4)
                .padding(.bottom, GS.Space.s24)
                .frame(maxWidth: GS.Size.contentMaxWidth, alignment: .leading)
                .frame(maxWidth: .infinity)
            }
        }
        .background(GS.Color.surface.ignoresSafeArea())
        .presentationDetents([.medium, .large])
        .presentationDragIndicator(.visible)
    }

    private func section(_ title: String, _ lines: [String]) -> some View {
        VStack(alignment: .leading, spacing: GS.Space.s8) {
            Text(title)
                .font(GS.Font.footnote.weight(.bold))
                .foregroundColor(GS.Color.text2)
                .accessibilityAddTraits(.isHeader)
            ForEach(lines, id: \.self) { line in
                HStack(alignment: .firstTextBaseline, spacing: GS.Space.s8) {
                    Text(verbatim: "•")
                        .foregroundColor(GS.Color.accent)
                        .accessibilityHidden(true)
                    Text(line)
                        .foregroundColor(GS.Color.text)
                        .fixedSize(horizontal: false, vertical: true)
                }
                .font(GS.Font.body)
            }
        }
    }
}
