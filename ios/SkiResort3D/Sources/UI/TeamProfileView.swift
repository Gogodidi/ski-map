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
    @State private var pickedItem: PhotosPickerItem?
    @State private var photoFailed = false

    static let emojis = ["⛷️", "🏂", "🎿", "🦊", "🐻", "🐼", "🐧", "🐰", "🐯", "🦁", "🐸", "🦄", "🐺", "🦉", "🐳", "🔥", "⭐️", "🍜"]

    init(backend: LiveTeamBackend, strings: AppStrings) {
        self.backend = backend
        self.strings = strings
        _draft = State(initialValue: backend.profile)
    }

    var body: some View {
        let s = strings
        Form {
            Section {
                VStack(spacing: GS.Space.s12) {
                    TeamAvatarView(
                        name: draft.trimmedName,
                        color: backend.members.first { $0.id == backend.myId }?.color ?? TeamAvatarView.defaultColor,
                        emoji: draft.emoji,
                        photo: draft.photo,
                        size: 96
                    )
                    HStack(spacing: GS.Space.s8) {
                        PhotosPicker(selection: $pickedItem, matching: .images) {
                            Label(s.teamProfileChoosePhoto, systemImage: "photo")
                        }
                        .buttonStyle(GSSecondaryButtonStyle(fullWidth: false))
                        if draft.photo != nil {
                            Button(s.teamProfileRemovePhoto) {
                                draft.photo = nil
                                pickedItem = nil
                            }
                            .buttonStyle(GSSecondaryButtonStyle(fullWidth: false))
                        }
                    }
                }
                .frame(maxWidth: .infinity)
                .padding(.vertical, GS.Space.s8)
            }
            .listRowBackground(GS.Color.surface)

            Section {
                TextField(s.teamProfileNamePlaceholder, text: $draft.name)
                    .font(GS.Font.body)
                    .textContentType(.nickname)
                    .submitLabel(.done)
                    .frame(minHeight: GS.Size.tapMin)
                    .onChange(of: draft.name) { value in
                        if value.count > TeamProfile.maxNameLength {
                            draft.name = String(value.prefix(TeamProfile.maxNameLength))
                        }
                    }
            } header: {
                Text(s.teamProfileName)
                    .font(GS.Font.footnote)
                    .foregroundColor(GS.Color.text2)
                    .textCase(nil)
            }
            .listRowBackground(GS.Color.surface)

            Section {
                LazyVGrid(columns: [GridItem(.adaptive(minimum: GS.Size.tapMin), spacing: GS.Space.s4)], spacing: GS.Space.s4) {
                    ForEach(Self.emojis, id: \.self) { emoji in
                        let selected = draft.photo == nil && draft.emoji == emoji
                        Button {
                            draft.emoji = selected ? "" : emoji
                            draft.photo = nil
                            pickedItem = nil
                        } label: {
                            Text(emoji)
                                .font(.system(size: 28))
                                .frame(width: GS.Size.tapMin, height: GS.Size.tapMin)
                                .background(Circle().fill(selected ? GS.Color.accentSoft : Color.clear))
                                .overlay(Circle().strokeBorder(selected ? GS.Color.accent : Color.clear, lineWidth: 2))
                                .contentShape(Rectangle())
                        }
                        .buttonStyle(.plain)
                        .accessibilityLabel(Text(s.a11yPickEmoji(emoji)))
                        .accessibilityAddTraits(selected ? [.isButton, .isSelected] : .isButton)
                    }
                }
                .padding(.vertical, GS.Space.s4)
            } header: {
                Text(s.teamProfileEmoji)
                    .font(GS.Font.footnote)
                    .foregroundColor(GS.Color.text2)
                    .textCase(nil)
            } footer: {
                Text(s.teamProfileFooter)
                    .font(GS.Font.footnote)
                    .foregroundColor(GS.Color.text2)
            }
            .listRowBackground(GS.Color.surface)
        }
        .scrollContentBackground(.hidden)
        .scrollDismissesKeyboard(.interactively)
        .background(GS.Color.bg.ignoresSafeArea())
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
        .onChange(of: pickedItem) { item in
            guard let item else { return }
            Task {
                let data = try? await item.loadTransferable(type: Data.self)
                guard pickedItem == item else { return }
                if let data, let photo = TeamPhoto.prepare(data) {
                    draft.photo = photo
                } else {
                    photoFailed = true
                }
            }
        }
        .alert(s.teamProfilePhotoFailed, isPresented: $photoFailed) {
            Button(s.confirm, role: .cancel) {}
        }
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
