import CoreLocation
import SwiftUI

/// Resorts tab (NATIVE-SCREENS section 2): always-visible search, the "This Trip" card, the nearest
/// resort, region sections and a count footer.
struct ResortsListView: View {
    @EnvironmentObject private var viewModel: MainViewModel
    @StateObject private var availabilityCache = ResortPackAvailabilityCache()
    @State private var searchText = ""
    @State private var resortToDelete: ResortItem?
    /// Where distances are measured from. Follows the location in steps of 500 m, so the order
    /// doesn't change under the finger with every GPS fix.
    @State private var sortOrigin: BridgeLocationPayload?
    @State private var locationDenied = false

    var body: some View {
        let s = viewModel.strings
        let lang = viewModel.settingsStore.settings.language.resolvedCode
        let catalog = viewModel.catalog
        let availability = availabilityCache.availability(for: catalog, repository: viewModel.packRepository)
        let nearest = viewModel.nearestResort()
        let sort = ResortSortContext(
            mode: viewModel.resortSortStore.mode,
            recentIds: viewModel.resortSortStore.recentIds,
            offlineIds: availability.offline,
            origin: sortOrigin.map { (lat: $0.lat, lon: $0.lon) },
            languageCode: lang
        )
        let layout = ResortListLayout.build(
            catalog: catalog,
            searchText: searchText,
            tripResortId: viewModel.tripResortId,
            nearest: nearest.map { (id: $0.resort.id, distanceKm: $0.distanceKm) },
            sort: sort
        )

        NavigationStack {
            listWithActions(
                resortList(layout: layout, sort: sort, availability: availability, nearest: nearest, strings: s, lang: lang)
                    .modifier(TabBottomBars()),
                strings: s,
                lang: lang
            )
            .onAppear {
                ResortTripLog.reportMissing(layout.missingTripId)
            }
            .onReceive(viewModel.$catalog) { _ in
                availabilityCache.invalidate()
            }
            .onReceive(viewModel.locationManager.$userLocation) { (location: BridgeLocationPayload?) in
                updateSortOrigin(location)
            }
            .onReceive(viewModel.locationManager.$authorizationStatus) { (status: CLAuthorizationStatus) in
                locationDenied = status == .denied || status == .restricted
            }
        }
    }

    // `body` is split into the parts below: as one expression, the compiler gives up on slower machines.

    private func listWithActions<Content: View>(_ content: Content, strings s: AppStrings, lang: String) -> some View {
        let deleteTitle: String = resortToDelete.map { String(format: s.listDeleteConfirm, $0.localizedName(for: lang)) } ?? ""
        let confirmsDelete = Binding<Bool>(
            get: { resortToDelete != nil },
            set: { if !$0 { resortToDelete = nil } }
        )
        return content
            .navigationTitle(s.listTitle)
            .refreshable {
                await viewModel.refreshRemoteManifest(force: true)
                viewModel.refreshCatalog()
            }
            .toolbar { toolbarItems(strings: s) }
            .confirmationDialog(
                deleteTitle,
                isPresented: confirmsDelete,
                titleVisibility: .visible,
                presenting: resortToDelete
            ) { resort in
                Button(s.deletePack, role: .destructive) {
                    viewModel.deletePack(resortId: resort.id)
                }
                Button(s.cancel, role: .cancel) {}
            }
    }

    @ToolbarContentBuilder
    private func toolbarItems(strings s: AppStrings) -> some ToolbarContent {
        ToolbarItem(placement: .navigationBarLeading) {
            HelpButton(topic: "resorts", strings: s, compact: false)
        }
        ToolbarItem(placement: .navigationBarTrailing) {
            sortMenu(strings: s)
        }
        ToolbarItem(placement: .navigationBarTrailing) {
            Button {
                viewModel.showSettings = true
            } label: {
                Image(systemName: "gearshape")
                    .font(.system(size: GS.Size.iconSm, weight: .semibold))
                    .frame(minWidth: GS.Size.tapMin, minHeight: GS.Size.tapMin)
                    .contentShape(Rectangle())
            }
            .accessibilityLabel(Text(s.a11ySettings))
        }
    }

    private func resortList(
        layout: ResortListLayout,
        sort: ResortSortContext,
        availability: ResortPackAvailability,
        nearest: (resort: ResortItem, distanceKm: Double)?,
        strings s: AppStrings,
        lang: String
    ) -> some View {
        List {
            if let trip = layout.tripResort {
                Section {
                    tripCard(trip, layout: layout, availability: availability, strings: s, lang: lang)
                        .listRowInsets(EdgeInsets())
                        .listRowBackground(Color.clear)
                } header: {
                    sectionHeader(s.listSectionTrip)
                }
            }

            if layout.showsNearestRow, let nearest {
                Section {
                    row(
                        nearest.resort,
                        availability: availability,
                        strings: s,
                        lang: lang,
                        from: "nearest",
                        distanceText: formatDistance(km: nearest.distanceKm)
                    )
                } header: {
                    sectionHeader(s.nearestResort)
                }
            }

            if let hint = sortHint(sort: sort) {
                Section {
                    sortHintRow(hint, strings: s)
                }
            }

            if layout.sections.isEmpty && layout.tripResort == nil {
                emptyState(strings: s)
                    .listRowBackground(Color.clear)
                    .listRowSeparator(.hidden)
            } else {
                ForEach(layout.sections) { section in
                    Section {
                        ForEach(section.resorts) { resort in
                            row(resort, availability: availability, strings: s, lang: lang, from: "list", distanceText: sortValueText(resort, sort: sort, strings: s))
                        }
                    } header: {
                        sectionHeader(sectionTitle(section.kind, strings: s, lang: lang), count: section.resorts.count)
                    }
                }
            }

            Section {
                Text(String(format: s.listFooterCount, viewModel.catalog.totalResorts, viewModel.catalog.bundledPacks))
                    .font(GS.Font.footnote)
                    .foregroundColor(GS.Color.text3)
                    .multilineTextAlignment(.center)
                    .frame(maxWidth: .infinity)
                    .listRowBackground(Color.clear)
                    .listRowSeparator(.hidden)
            }
        }
        // A new order is a new list, so it starts at the top.
        .id(sort.mode)
        .listStyle(.insetGrouped)
        .scrollContentBackground(.hidden)
        .scrollDismissesKeyboard(.immediately)
        .frame(maxWidth: GS.Size.contentMaxWidth)
        .frame(maxWidth: .infinity)
        .background(GS.Color.bg.ignoresSafeArea())
        .searchable(
            text: $searchText,
            placement: .navigationBarDrawer(displayMode: .always),
            prompt: s.listSearchPrompt
        )
    }

    // MARK: - Order

    private func updateSortOrigin(_ location: BridgeLocationPayload?) {
        guard let location else { return }
        if let origin = sortOrigin {
            let movedKm = GeoUtils.haversineDistanceKm(lat1: origin.lat, lon1: origin.lon, lat2: location.lat, lon2: location.lon)
            if movedKm < 0.5 { return }
        }
        sortOrigin = location
    }

    private enum SortHint {
        case recentEmpty
        case locating
        case locationDenied
    }

    private func sortMenu(strings s: AppStrings) -> some View {
        let store = viewModel.resortSortStore
        return Menu {
            Picker(s.sortTitle, selection: Binding(
                get: { store.mode },
                set: { mode in
                    store.mode = mode
                    if mode == .nearest { viewModel.locationManager.requestLocationPermission() }
                }
            )) {
                ForEach(ResortSortMode.allCases) { mode in
                    Text(s.sortModeName(mode)).tag(mode)
                }
            }
            .pickerStyle(.inline)
        } label: {
            Image(systemName: "arrow.up.arrow.down")
                .font(.system(size: GS.Size.iconSm, weight: .semibold))
                .frame(minWidth: GS.Size.tapMin, minHeight: GS.Size.tapMin)
                .contentShape(Rectangle())
        }
        .accessibilityLabel(Text(s.sortTitle))
        .accessibilityValue(Text(s.sortModeName(store.mode)))
    }

    private func sortHint(sort: ResortSortContext) -> SortHint? {
        switch sort.mode {
        case .recent:
            return sort.recentIds.isEmpty && searchText.isEmpty ? .recentEmpty : nil
        case .nearest:
            guard sort.origin == nil else { return nil }
            return locationDenied ? .locationDenied : .locating
        default:
            return nil
        }
    }

    @ViewBuilder
    private func sortHintRow(_ hint: SortHint, strings s: AppStrings) -> some View {
        VStack(alignment: .leading, spacing: GS.Space.s8) {
            switch hint {
            case .recentEmpty:
                Text(s.sortRecentEmpty)
            case .locating:
                Text(s.sortLocating)
            case .locationDenied:
                Text(s.sortLocationNeeded)
                Button(s.sortOpenSettings) {
                    if let url = URL(string: UIApplication.openSettingsURLString) {
                        UIApplication.shared.open(url)
                    }
                }
                .buttonStyle(.borderless)
                .foregroundColor(GS.Color.accent)
                .frame(minHeight: GS.Size.tapMin)
            }
        }
        .font(GS.Font.subhead)
        .foregroundColor(GS.Color.text2)
        .listRowBackground(GS.Color.surface)
    }

    private func sectionTitle(_ kind: ResortListSection.Kind, strings s: AppStrings, lang: String) -> String {
        switch kind {
        case .region(let prefecture): return prefecture.localizedName(for: lang)
        case .recent: return s.sortSectionRecent
        case .others: return s.sortSectionOthers
        case .downloaded: return s.sortSectionDownloaded
        case .notDownloaded: return s.sortSectionNotDownloaded
        case .all: return s.sortModeName(viewModel.resortSortStore.mode)
        }
    }

    /// The value the list is sorted by, where the row doesn't show it already.
    private func sortValueText(_ resort: ResortItem, sort: ResortSortContext, strings s: AppStrings) -> String? {
        switch sort.mode {
        case .nearest:
            return sort.distanceKm(to: resort).map { formatDistance(km: $0) }
        case .verticalDrop:
            return String(
                format: s.sortVerticalDrop,
                UnitFormatter.formatElevation(resort.verticalDropM, units: viewModel.settingsStore.settings.unitSystem)
            )
        default:
            return nil
        }
    }

    // MARK: - Pieces

    private func sectionHeader(_ title: String, count: Int? = nil) -> some View {
        HStack(alignment: .firstTextBaseline) {
            Text(title)
            Spacer(minLength: GS.Space.s8)
            if let count {
                Text("\(count)")
                    .monospacedDigit()
            }
        }
        .font(GS.Font.subhead.weight(.semibold))
        .foregroundColor(GS.Color.text2)
        .textCase(nil)
        .accessibilityElement(children: .combine)
        .accessibilityAddTraits(.isHeader)
    }

    private func formatDistance(km: Double) -> String {
        ResortFormat.distance(km: km, units: viewModel.settingsStore.settings.unitSystem)
    }

    private func packState(for resortId: String, availability: ResortPackAvailability) -> ResortPackState {
        ResortPackState.resolve(
            status: viewModel.downloadStatuses[resortId] ?? .idle,
            isUpdatable: viewModel.updatablePackIds.contains(resortId),
            isOffline: availability.offline.contains(resortId)
        )
    }

    private func elevationText(_ resort: ResortItem) -> String {
        ResortFormat.elevationRange(
            bottom: resort.botEle,
            top: resort.topEle,
            units: viewModel.settingsStore.settings.unitSystem
        )
    }

    private func row(
        _ resort: ResortItem,
        availability: ResortPackAvailability,
        strings s: AppStrings,
        lang: String,
        from: String,
        distanceText: String?
    ) -> some View {
        let model = ResortRowModel(
            resort: resort,
            name: resort.localizedName(for: lang),
            elevationText: elevationText(resort),
            state: packState(for: resort.id, availability: availability),
            sizeText: viewModel.estimatedPackSizeText(resortId: resort.id),
            canDelete: availability.downloaded.contains(resort.id),
            distanceText: distanceText
        )
        let actions = ResortRowActions(
            open: { viewModel.openResort(id: resort.id, from: from) },
            download: { viewModel.startPackDownload(resort: resort, openAfter: false) },
            cancel: { viewModel.cancelPackDownload(resortId: resort.id) },
            retry: { viewModel.startPackDownload(resort: resort, openAfter: false) },
            update: { viewModel.pendingPackPrompt = resort },
            delete: { resortToDelete = resort }
        )
        return ResortRowView(model: model, strings: s, actions: actions)
            .equatable()
            .listRowBackground(GS.Color.surface)
    }

    private func tripCard(
        _ trip: ResortItem,
        layout: ResortListLayout,
        availability: ResortPackAvailability,
        strings s: AppStrings,
        lang: String
    ) -> some View {
        let region = viewModel.catalog.prefectures.first(where: { $0.regionName == trip.regionName })?
            .localizedName(for: lang) ?? trip.regionName
        return TripHeroCard(
            resort: trip,
            name: trip.localizedName(for: lang),
            regionName: region,
            elevationText: elevationText(trip),
            state: packState(for: trip.id, availability: availability),
            sizeText: viewModel.estimatedPackSizeText(resortId: trip.id),
            distanceText: layout.tripDistanceKm.map { String(format: s.listDistanceAway, formatDistance(km: $0)) },
            canDelete: availability.downloaded.contains(trip.id),
            isImageSuspended: viewModel.activeResortSession != nil,
            strings: s,
            actions: TripHeroActions(
                open: { viewModel.openResort(id: trip.id, from: "list") },
                openDownloadSheet: { viewModel.pendingPackPrompt = trip },
                cancel: { viewModel.cancelPackDownload(resortId: trip.id) },
                retry: { viewModel.startPackDownload(resort: trip, openAfter: true) },
                delete: { resortToDelete = trip }
            )
        )
    }

    private func emptyState(strings s: AppStrings) -> some View {
        VStack(spacing: GS.Space.s12) {
            Image(systemName: "magnifyingglass")
                .font(.system(size: 40))
                .foregroundColor(GS.Color.text3)
                .accessibilityHidden(true)
            Text(s.noResults)
                .font(GS.Font.headline)
                .foregroundColor(GS.Color.text)
            Text(s.listNoResultsHint)
                .font(GS.Font.subhead)
                .foregroundColor(GS.Color.text2)
            if !searchText.isEmpty {
                Button(s.listClearSearch) {
                    searchText = ""
                }
                .buttonStyle(GSSecondaryButtonStyle(fullWidth: false))
                .padding(.top, GS.Space.s4)
            }
        }
        .multilineTextAlignment(.center)
        .fixedSize(horizontal: false, vertical: true)
        .frame(maxWidth: .infinity)
        .padding(.horizontal, GS.Space.s16)
        .padding(.vertical, GS.Space.s40)
    }
}
