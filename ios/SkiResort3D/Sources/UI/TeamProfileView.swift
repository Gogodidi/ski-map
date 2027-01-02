import PhotosUI
import SwiftUI

/// Round photo, emoji or initial on the member's color.
struct TeamAvatarView: View {
    let name: String
    let color: String
    let emoji: String
    let photo: Data?
    var size: CGFloat = 40

    /// The color of someone who is not in a team yet.
    static let defaultColor = "#0284c7"

    var body: some View {
        ZStack {
            Circle().fill(Color(teamHex: color))
            if let photo, let image = UIImage(data: photo) {
                Image(uiImage: image)
                    .resizable()
                    .scaledToFill()
                    .frame(width: size - 4, height: size - 4)
                    .clipShape(Circle())
            } else if !emoji.isEmpty {
                Text(emoji).font(.system(size: size * 0.55))
            } else {
                Text(name.first.map { String($0).uppercased() } ?? "?")
                    .font(.system(size: size * 0.42, weight: .bold))
                    .foregroundColor(
                        GSActivityFormat.prefersDarkText(onHex: color)
                            ? Color(uiColor: GS.UIPalette.hex(0x0E1621))
                            : .white
                    )
            }
        }
        .frame(width: size, height: size)
        .accessibilityHidden(true)
    }
}

/// Avatar and name on one line; opens the profile form.
struct TeamProfileRow: View {
    @ObservedObject var backend: LiveTeamBackend
    let strings: AppStrings

    var body: some View {
        let profile = backend.profile
        let named = !profile.trimmedName.isEmpty
        HStack(spacing: GS.Space.s12) {
            TeamAvatarView(
                name: profile.trimmedName,
                color: backend.members.first { $0.id == backend.myId }?.color ?? TeamAvatarView.defaultColor,
                emoji: profile.emoji,
                photo: profile.photo
            )
            Text(named ? profile.trimmedName : strings.teamProfileNameMissing)
                .font(GS.Font.headline)
                .foregroundColor(named ? GS.Color.text : GS.Color.accent)
                .fixedSize(horizontal: false, vertical: true)
        }
        .frame(minHeight: GS.Size.tapMin)
    }
}

/// Name and avatar. Changes are saved with the button, so teammates never see half a name.
struct TeamProfileForm: View {
    @ObservedObject var backend: LiveTeamBackend
    let strings: AppStrings

    @Environment(\.dismiss) private var dismiss
    @State private var draft: TeamProfile

    init(backend: LiveTeamBackend, strings: AppStrings) {
        self.backend = backend
        self.strings = strings
        _draft = State(initialValue: backend.profile)
    }

    var body: some View {
        let s = strings
        AvatarEditor(
            draft: $draft,
            strings: s,
            color: backend.members.first { $0.id == backend.myId }?.color ?? TeamAvatarView.defaultColor
        ) { EmptyView() }
        .navigationTitle(s.teamProfileTitle)
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .confirmationAction) {
                Button(s.teamProfileSave) {
                    backend.saveProfile(draft)
                    dismiss()
                }
                .disabled(draft.trimmedName.isEmpty)
            }
        }
    }
}

/// The first screen of a new install, and of an update for people who never set a name and avatar.
struct ProfileSetupView: View {
    let strings: AppStrings
    let onDone: (TeamProfile) -> Void
    @State private var draft: TeamProfile

    init(profile: TeamProfile, strings: AppStrings, onDone: @escaping (TeamProfile) -> Void) {
        self.strings = strings
        self.onDone = onDone
        _draft = State(initialValue: profile)
    }

    var body: some View {
        let s = strings
        AvatarEditor(draft: $draft, strings: s, color: TeamAvatarView.defaultColor) {
            VStack(alignment: .leading, spacing: GS.Space.s4) {
                Text(s.profileSetupTitle)
                    .font(GS.Font.title1)
                    .foregroundColor(GS.Color.text)
                    .accessibilityAddTraits(.isHeader)
                Text(s.profileSetupBody)
                    .font(.subheadline)
                    .foregroundColor(GS.Color.text2)
            }
            .fixedSize(horizontal: false, vertical: true)
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .onAppear {
            if !draft.hasAvatar, let id = AvatarLibrary.shared.randomPicture() { draft.use(picture: id) }
        }
        .safeAreaInset(edge: .bottom, spacing: 0) {
            Button(s.profileSetupDone) { onDone(draft) }
                .buttonStyle(GSPrimaryButtonStyle())
                .disabled(draft.trimmedName.isEmpty)
                .padding(.horizontal, GS.Size.edge)
                .padding(.vertical, GS.Space.s8)
                .frame(maxWidth: GS.Size.contentMaxWidth)
                .frame(maxWidth: .infinity)
                .background(GS.Color.surface.ignoresSafeArea(edges: .bottom))
        }
    }
}

/// Avatar and name on top, and below them the picture library with search and categories.
struct AvatarEditor<Intro: View>: View {
    @Binding var draft: TeamProfile
    let strings: AppStrings
    let color: String
    let intro: Intro

    @Environment(\.verticalSizeClass) private var verticalSizeClass
    @Environment(\.dynamicTypeSize) private var dynamicTypeSize
    @State private var categoryId = AvatarLibrary.shared.categories.first?.id ?? ""
    @State private var query = ""
    @State private var pickedItem: PhotosPickerItem?
    @State private var photoFailed = false
    /// While searching, the keyboard needs the room.
    @FocusState private var searching: Bool

    private let library = AvatarLibrary.shared
    private static var picturesTop: String { "picturesTop" }

    init(draft: Binding<TeamProfile>, strings: AppStrings, color: String, @ViewBuilder intro: () -> Intro) {
        _draft = draft
        self.strings = strings
        self.color = color
        self.intro = intro()
    }

    /// On a low screen or with very large text, the top part would leave no room for the pictures.
    private var headerScrolls: Bool { verticalSizeClass == .compact || dynamicTypeSize.isAccessibilitySize }

    var body: some View {
        VStack(spacing: 0) {
            if headerScrolls {
                ScrollViewReader { scroll in
                    ScrollView {
                        header
                        grid { filters }
                            .id(Self.picturesTop)
                    }
                    .scrollDismissesKeyboard(.immediately)
                    // Otherwise the first new pictures stay above, behind the pinned search bar
                    .onChange(of: query) { _ in scroll.scrollTo(Self.picturesTop, anchor: .top) }
                    .onChange(of: categoryId) { _ in scroll.scrollTo(Self.picturesTop, anchor: .top) }
                }
            } else {
                header
                filters.padding(.horizontal, GS.Size.edge)
                // A new list for each search and category, so that it always starts at the top. Scrolling the old
                // one there can miss while the keyboard opens and the rows above it change their height.
                ScrollView { grid { EmptyView() } }
                    .scrollDismissesKeyboard(.immediately)
                    .id([categoryId, query])
            }
        }
        .frame(maxWidth: GS.Size.contentMaxWidth)
        .frame(maxWidth: .infinity)
        .background(GS.Color.bg.ignoresSafeArea())
        .onChange(of: pickedItem) { item in
            guard let item else { return }
            Task {
                let data = try? await item.loadTransferable(type: Data.self)
                guard pickedItem == item else { return }
                if let data, let photo = TeamPhoto.prepare(data) {
                    draft.use(photo: photo)
                } else {
                    photoFailed = true
                }
            }
        }
        .alert(strings.teamProfilePhotoFailed, isPresented: $photoFailed) {
            Button(strings.confirm, role: .cancel) {}
        }
    }

    private func grid<Pinned: View>(@ViewBuilder pinned: () -> Pinned) -> some View {
        LazyVGrid(
            columns: [GridItem(.adaptive(minimum: 60), spacing: GS.Space.s8)],
            spacing: GS.Space.s8,
            pinnedViews: .sectionHeaders
        ) {
            Section {
                ForEach(shown, id: \.self) { id in pictureButton(id) }
            } header: {
                pinned()
            } footer: {
                VStack(alignment: .leading, spacing: GS.Space.s12) {
                    if shown.isEmpty {
                        Text(strings.avatarNoResults).font(GS.Font.body).foregroundColor(GS.Color.text)
                    }
                    Text(strings.teamProfileFooter).font(GS.Font.footnote).foregroundColor(GS.Color.text2)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(.vertical, GS.Space.s12)
            }
        }
        .padding(.horizontal, GS.Size.edge)
    }

    private var shown: [String] {
        if !query.trimmingCharacters(in: .whitespaces).isEmpty { return library.search(query).map(\.id) }
        return library.categories.first { $0.id == categoryId }?.pictures ?? []
    }

    private var header: some View {
        VStack(spacing: GS.Space.s12) {
            if !searching { intro }
            HStack(spacing: GS.Space.s16) {
                TeamAvatarView(name: draft.trimmedName, color: color, emoji: draft.emoji, photo: draft.photo, size: 88)
                VStack(alignment: .leading, spacing: GS.Space.s8) {
                    TextField(strings.teamProfileNamePlaceholder, text: $draft.name)
                        .font(GS.Font.body)
                        .textContentType(.nickname)
                        .submitLabel(.done)
                        .padding(.horizontal, GS.Space.s12)
                        .frame(minHeight: GS.Size.tapMin)
                        .background(RoundedRectangle(cornerRadius: GS.Radius.sm).fill(GS.Color.surface))
                        .overlay(RoundedRectangle(cornerRadius: GS.Radius.sm).strokeBorder(GS.Color.borderStrong))
                        .accessibilityLabel(Text(strings.teamProfileName))
                        .onChange(of: draft.name) { value in
                            if value.count > TeamProfile.maxNameLength {
                                draft.name = String(value.prefix(TeamProfile.maxNameLength))
                            }
                        }
                    PhotosPicker(selection: $pickedItem, matching: .images) {
                        Label(strings.teamProfileChoosePhoto, systemImage: "photo")
                            .font(GS.Font.subhead)
                            .frame(minHeight: 44)
                            .contentShape(Rectangle())
                    }
                    .foregroundColor(GS.Color.accent)
                }
            }
            if let picture = draft.picture, !searching { backgroundRow(picture) }
        }
        .padding(.horizontal, GS.Size.edge)
        .padding(.vertical, GS.Space.s12)
    }

    private func backgroundRow(_ picture: String) -> some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 0) {
                ForEach(Array(library.backgrounds.enumerated()), id: \.element) { index, hex in
                    let selected = draft.pictureBackground == hex
                    Button { draft.use(picture: picture, background: hex) } label: {
                        Circle()
                            .fill(Color(teamHex: hex))
                            .overlay(Circle().strokeBorder(GS.Color.borderStrong, lineWidth: 1))
                            .frame(width: 30, height: 30)
                            .padding(4)
                            .overlay(Circle().strokeBorder(selected ? GS.Color.accent : .clear, lineWidth: 3))
                            .frame(width: 44, height: 44)
                            .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel(Text(strings.a11yAvatarBackground(index + 1)))
                    .accessibilityAddTraits(selected ? [.isButton, .isSelected] : .isButton)
                }
            }
        }
        .accessibilityLabel(Text(strings.avatarBackground))
    }

    private var filters: some View {
        VStack(spacing: GS.Space.s8) {
            HStack(spacing: GS.Space.s8) {
                Image(systemName: "magnifyingglass").foregroundColor(GS.Color.text2).accessibilityHidden(true)
                TextField(strings.avatarSearch, text: $query)
                    .font(GS.Font.body)
                    .autocorrectionDisabled()
                    .focused($searching)
                    .submitLabel(.search)
                if !query.isEmpty {
                    Button { query = "" } label: {
                        Image(systemName: "xmark.circle.fill")
                            .foregroundColor(GS.Color.text2)
                            .frame(width: 44, height: 44)
                    }
                    .accessibilityLabel(Text(strings.avatarClearSearch))
                }
            }
            .padding(.leading, GS.Space.s12)
            .frame(minHeight: 44)
            .background(RoundedRectangle(cornerRadius: GS.Radius.sm).fill(GS.Color.surface2))
            if query.isEmpty {
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: GS.Space.s8) {
                        ForEach(library.categories) { category in categoryChip(category) }
                    }
                }
            }
        }
        .padding(.vertical, GS.Space.s8)
        .background(GS.Color.bg)
    }

    private func categoryChip(_ category: AvatarLibrary.Category) -> some View {
        let selected = category.id == categoryId
        return Button { categoryId = category.id } label: {
            HStack(spacing: GS.Space.s4) {
                if let id = category.pictures.first, let image = AvatarLibrary.image(id) {
                    Image(uiImage: image).resizable().frame(width: 28, height: 28).accessibilityHidden(true)
                }
                Text(category.title(strings)).font(GS.Font.subhead)
            }
            .foregroundColor(selected ? GS.Color.onAccent : GS.Color.text)
            .padding(.leading, GS.Space.s4)
            .padding(.trailing, GS.Space.s12)
            .frame(minHeight: 44)
            .background(Capsule().fill(selected ? GS.Color.accent : GS.Color.surface))
            .overlay(Capsule().strokeBorder(selected ? .clear : GS.Color.border))
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(selected ? [.isButton, .isSelected] : .isButton)
    }

    private func pictureButton(_ id: String) -> some View {
        let selected = draft.picture == id
        let background = selected ? draft.pictureBackground : nil
        return Button {
            draft.use(picture: id)
            pickedItem = nil
        } label: {
            ZStack {
                Circle().fill(Color(teamHex: background ?? library.suggestedBackground(for: id)))
                if let image = AvatarLibrary.image(id) {
                    Image(uiImage: image).resizable().scaledToFit().clipShape(Circle())
                }
            }
            .aspectRatio(1, contentMode: .fit)
            .padding(4)
            .overlay(Circle().strokeBorder(selected ? GS.Color.accent : .clear, lineWidth: 3))
            .contentShape(Circle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(Text(AvatarLibrary.byId[id]?.name(strings) ?? id))
        .accessibilityAddTraits(selected ? [.isButton, .isSelected] : .isButton)
    }
}

/// The form on its own, for the Team tab.
struct TeamProfileSheet: View {
    @ObservedObject var backend: LiveTeamBackend
    let strings: AppStrings
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        NavigationStack {
            TeamProfileForm(backend: backend, strings: strings)
                .toolbar {
                    ToolbarItem(placement: .cancellationAction) {
                        Button(strings.cancel) { dismiss() }
                    }
                }
        }
    }
}

extension Color {
    init(teamHex hex: String) {
        let cleaned = hex.trimmingCharacters(in: CharacterSet.alphanumerics.inverted)
        var int: UInt64 = 0
        Scanner(string: cleaned).scanHexInt64(&int)
        self.init(
            red: Double((int >> 16) & 0xFF) / 255.0,
            green: Double((int >> 8) & 0xFF) / 255.0,
            blue: Double(int & 0xFF) / 255.0
        )
    }
}
