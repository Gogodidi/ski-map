import SwiftUI

/// What changed in this version: art, version, title and the notes as a list. Shown once after an
/// update, and from Settings.
struct WhatsNewView: View {
    @EnvironmentObject private var viewModel: MainViewModel
    @Environment(\.colorScheme) private var colorScheme
    @Environment(\.verticalSizeClass) private var verticalSizeClass
    let release: WhatsNewRelease
    /// Nil inside Settings, where Back closes the page.
    var onDone: (() -> Void)?

    var body: some View {
        let s = viewModel.strings
        let points = release.points(languageCode: s.languageCode)

        ScrollView {
            VStack(alignment: .leading, spacing: GS.Space.s16) {
                if let art = release.art(dark: colorScheme == .dark) {
                    Image(uiImage: art)
                        .resizable()
                        .aspectRatio(contentMode: .fit)
                        // On its side, a phone is too low for the whole picture and the text
                        .frame(maxWidth: verticalSizeClass == .compact ? 150 : .infinity)
                        .clipShape(RoundedRectangle(cornerRadius: GS.Radius.md, style: .continuous))
                        .accessibilityHidden(true)
                }
                GSChip(text: String(format: s.whatsNewVersion, release.version), tone: .accent)
                Text(s.whatsNewTitle)
                    .font(.title.bold())
                    .foregroundColor(GS.Color.text)
                    .accessibilityAddTraits(.isHeader)
                VStack(alignment: .leading, spacing: GS.Space.s12) {
                    ForEach(points, id: \.self) { point in
                        HStack(alignment: .firstTextBaseline, spacing: GS.Space.s8) {
                            Text(verbatim: "•")
                                .foregroundColor(GS.Color.accent)
                                .accessibilityHidden(true)
                            Text(point)
                                .foregroundColor(GS.Color.text)
                                .fixedSize(horizontal: false, vertical: true)
                        }
                        .font(GS.Font.body)
                    }
                }
            }
            .padding(GS.Space.s16)
            .frame(maxWidth: GS.Size.contentMaxWidth, alignment: .leading)
            .frame(maxWidth: .infinity)
        }
        .background(GS.Color.bg.ignoresSafeArea())
        .safeAreaInset(edge: .bottom) {
            if let onDone {
                Button(s.whatsNewDone, action: onDone)
                    .buttonStyle(.gsPrimary)
                    .padding(GS.Space.s16)
                    .frame(maxWidth: GS.Size.contentMaxWidth)
                    .frame(maxWidth: .infinity)
                    .background(GS.Color.bg)
            }
        }
    }
}
