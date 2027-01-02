import type { DiningExtra, DiningInfo, MealType } from '../data/dining.ts';

export type SupportedLocale = 'zh-TW' | 'ja' | 'en';

export interface LocaleOption {
  code: SupportedLocale;
  shortLabel: string;
  label: string;
  htmlLang: string;
}

export const LOCALE_OPTIONS: readonly LocaleOption[] = [
  { code: 'zh-TW', shortLabel: '繁中', label: '繁體中文', htmlLang: 'zh-Hant' },
  { code: 'ja', shortLabel: '日本語', label: '日本語', htmlLang: 'ja' },
  { code: 'en', shortLabel: 'EN', label: 'English', htmlLang: 'en' },
];

export const LOCALE_STORAGE_KEY = 'ski3d.locale';

export function isSupportedLocale(value: string | null | undefined): value is SupportedLocale {
  return value === 'zh-TW' || value === 'ja' || value === 'en';
}

export function detectInitialLocale(): SupportedLocale {
  try {
    const params = new URLSearchParams(window.location.search);
    const fromQuery = params.get('lang');
    if (isSupportedLocale(fromQuery)) return fromQuery;

    const stored = window.localStorage.getItem(LOCALE_STORAGE_KEY);
    if (isSupportedLocale(stored)) return stored;

    const navLang = (navigator.language || '').toLowerCase();
    if (navLang.startsWith('ja')) return 'ja';
    if (navLang.startsWith('en')) return 'en';
  } catch {
    // Ignore storage/navigator access errors
  }
  return 'zh-TW';
}

export interface AppMessages {
  brandAriaLabel: string;
  navResorts: string;
  navExplore: string;
  navFeatures: string;
  backToList: string;
  backToExplore: string;
  resortSwitcherAria: string;
  resortSwitcherPlaceholder: string;
  languageSwitcherAria: string;
}

export interface PlannerMessages {
  loadingMap: string;
  onlineCapsule: string;
  sidebarShow: string;
  sidebarHide: string;
  untitledRoute: string;
  routeTitleAria: string;
  save: string;
  savedToast: string;
  savedRoutes: string;
  importGpx: string;
  exportGpx: string;
  googleMapsStart: string;
  addOnClick: string;
  addOnClickHint: string;
  modeTrail: string;
  modeStraight: string;
  snapToTrail: string;
  routePrefLabel: string;
  routePrefDefault: string;
  routePrefMountain: string;
  routePrefGentle: string;
  overviewTitle: string;
  elevationTitle: string;
  notesTitle: string;
  notesPlaceholder: string;
  tapMapToAdd: string;
  tapMapActive: string;
  gpxFileTitle: string;
  startPointTitle: string;
  navigateBtn: string;
  exportBtn: string;
  importBtn: string;
  highestPoint: string;
  lowestPoint: string;
  terrainDist: string;
  useMyLocation: string;
  undo: string;
  outAndBack: string;
  loop: string;
  clear: string;
  routingInProgress: string;
  routingFallbackNotice: string;
  summary: {
    distance: string;
    ascent: string;
    descent: string;
    eleRange: string;
    movingTime: string;
    totalTime: string;
    pace: string;
    paceOption: string;
    paceSlow: string;
    paceStandard: string;
    paceFast: string;
  };
  day: {
    title: string;
    date: string;
    startTime: string;
    sunrise: string;
    sunset: string;
    afterSunset: string;
    stats: string;
  };
  waypoint: {
    emptyTitle: string;
    emptyHint: string;
    defaultName: string;
    startName: string;
    returnSuffix: string;
    arrival: string;
    rest: string;
    restNone: string;
    restChip: string;
    overnight: string;
    overnightActive: string;
    delete: string;
    legTrail: string;
    legStraight: string;
    legFallback: string;
    toggleLegMode: string;
    dragHint: string;
  };
  search: {
    placeholder: string;
    ariaLabel: string;
    noResults: string;
    addPoint: string;
    openResort: string;
    sourceResort: string;
    sourcePeak: string;
    sourceOsm: string;
  };
  controls: {
    compass: string;
    toggle2d: string;
    toggle3d: string;
    contours: string;
    locate: string;
    layers: string;
    baseMap: string;
    overlays: string;
    showContours: string;
    showSkiPistes: string;
    showResorts: string;
    showPeaks: string;
    showSeasonHeatmap: string;
    loadAreaPois: string;
    loadingAreaPois: string;
    zoomInToLoadPois: string;
    baseSatellite: string;
    baseWinter: string;
    baseGsiStd: string;
    baseGsiPale: string;
    baseGsiPhoto: string;
    baseOsm: string;
    maptilerKeyLabel: string;
    maptilerKeyPlaceholder: string;
    maptilerKeySave: string;
    maptilerKeyClear: string;
    maptilerFallbackToast: string;
    maptilerUsingEsriHint: string;
    maptilerActiveHint: string;
    watch: string;
    watchActive: string;
    sos: string;
  };
  relive: {
    openBtn: string;
    title: string;
    close: string;
    engineThree: string;
    engineMapLibre: string;
    elevation: string;
    speed: string;
    distance: string;
    drop: string;
    maxSpeed: string;
    maxEle: string;
    runs: string;
    skipLifts: string;
    colorSpeed: string;
    colorSlope: string;
    privacyMask: string;
    focusSelf: string;
    focusOverview: string;
    importGpx: string;
    introBadge: string;
    outroBadge: string;
    turnsEstimated: string;
    highlightBadge: string;
    summaryTitle: string;
    mediaBtn: string;
    addMedia: string;
    addBgm: string;
    clearBgm: string;
    bgmVolume: string;
    saveProject: string;
    savedProjects: string;
    noSavedProjects: string;
    projectSavedToast: string;
    anchorPos: string;
    trimStart: string;
    trimDur: string;
    cutawayBadge: string;
    photoBadge: string;
    deleteItem: string;
    loadProject: string;
    exportMp4: string;
    exporting: string;
    cancelExport: string;
    includeGpx: string;
    exportDoneToast: string;
    exportDowngradedToast: string;
    exportErrorToast: string;
    shareLink: string;
    shareCopiedToast: string;
    zoomIn: string;
    zoomOut: string;
    resetView: string;
    dragHint: string;
    cinematicOn: string;
    cinematicOff: string;
    mediaModeLabel: string;
    mediaModeClassic: string;
    mediaModeSpatial: string;
    mediaModePip: string;
    mediaModeCinematic: string;
    outOfBoundsError: string;
  };
  resortPopup: {
    elevation: string;
    loadingWeather: string;
    noWeather: string;
    snow24h: string;
    snow14d: string;
    temp: string;
    enter3d: string;
    addToRoute: string;
  };
  poiPopup: {
    peak: string;
    hut: string;
    trailhead: string;
    pass: string;
    addToRoute: string;
  };
  dock: {
    elevationTab: string;
    weatherTab: string;
    collapse: string;
    expand: string;
  };
  elevation: {
    empty: string;
    distLabel: string;
    eleLabel: string;
    gradeLabel: string;
    dayLabel: string;
  };
  weather: {
    title: string;
    subtitle: string;
    empty: string;
    fetchBtn: string;
    refreshBtn: string;
    loading: string;
    error: string;
    retry: string;
    outOfRange: string;
    sourceNote: string;
    colTime: string;
    colDist: string;
    colEle: string;
    colTemp: string;
    colPrecip: string;
    colSnow: string;
    colDepth: string;
    colWind: string;
    colGust: string;
    colDir: string;
    campBadge: string;
  };
  modal: {
    close: string;
    savedTitle: string;
    noSavedRoutes: string;
    load: string;
    delete: string;
    waypointsCount: string;
    settingsTitle: string;
    orsKeyLabel: string;
    orsKeyHint: string;
    saveKey: string;
    gpxImportError: string;
    gpxImportedToast: string;
    geoError: string;
    geoHttpsRequired: string;
    geoPermissionDenied: string;
    geoLocating: string;
    geoTrackingStop: string;
  };
}

export interface PortalMessages {
  eyebrow: string;
  title: string;
  lead: string;
  summaryAll: string;
  summarySearching: string;
  expandAll: string;
  collapseAll: string;
  searchPlaceholder: string;
  searchAriaLabel: string;
  prefectureCount: string;
  cardMeta: string;
  emptyResult: string;
  footerArchive: string;
  footerSources: string;
  locateNearest: string;
  locatingNearest: string;
  locateHttpsRequired: string;
  locateUnsupported: string;
  locatePermissionDenied: string;
  locateUnavailable: string;
  locateTooFar: string;
}

export interface TerrainAnalysisMessages {
  panelTitle: string;
  reset: string;
  close: string;
  overlayTitle: string;
  modeOff: string;
  modeSlope: string;
  modeAvalanche: string;
  modeAspect: string;
  modeFlat: string;
  hintSlope: string;
  hintAvalanche: string;
  hintAspect: string;
  hintFlat: string;
  sunTitle: string;
  sunNight: string;
  sunPlay: string;
  sunPause: string;
  sunTimeAria: string;
  sunDateAria: string;
  sunrise: string;
  sunset: string;
  presetSolstice: string;
  presetMidwinter: string;
  presetSpring: string;
  freezeTitle: string;
  freezeSliderAria: string;
  freezeAllFrozen: string;
  freezeMidMountain: string;
  freezeAllWarm: string;
  botLabel: string;
  topLabel: string;
  ecmwfSynced: string;
  applyEcmwf: string;
  legendAvalanche: string;
  legendAspect: string;
  legendFlat: string;
  legendFreeze: string;
}

export interface SeasonHeatmapMessages {
  panelTitle: string;
  close: string;
  tabHeatmap: string;
  tabBagging: string;
  tabWrapped: string;
  showHeatmap: string;
  includeLifts: string;
  colorModeLabel: string;
  modeDensity: string;
  modeSpeed: string;
  modeDay: string;
  importGpx: string;
  importRelive: string;
  clearAll: string;
  emptyHint: string;
  loadDemo: string;
  reliveEmptyHint: string;
  importedPrefix: string;
  deleteActivity: string;
  unitRuns: string;
  unitPistes: string;
  baggingTitle: string;
  lvlBeginner: string;
  lvlIntermediate: string;
  lvlAdvanced: string;
  filterAll: string;
  filterDone: string;
  filterTodo: string;
  noPistesHint: string;
  seasonLabel: string;
  allSeasons: string;
  statDays: string;
  statVertical: string;
  statDistance: string;
  statRuns: string;
  statTopSpeed: string;
  statResorts: string;
  posterEyebrow: string;
  posterRatio: string;
  exportPoster: string;
  posterDone: string;
  legendTitle: string;
  legendSpeed: string;
  legendDays: string;
}

export interface LastLiftMessages {
  panelTitle: string;
  close: string;
  noLiftsHint: string;
  statusSafe: string;
  statusCaution: string;
  statusUrgent: string;
  statusMissed: string;
  closingAt: string;
  statusSafeEstimate: string;
  statusTooLate: string;
  statusMissedEstimate: string;
  notRunning: string;
  closedMaybe: string;
  closingAbout: string;
  closingAuto: string;
  closingOfficial: string;
  closingEstimate: string;
  closingChosen: string;
  closingEarlier: string;
  liftStopped: string;
  closedNow: string;
  estReturn: string;
  buffer: string;
  pinCountdown: string;
  closingTimeAria: string;
  baseLabel: string;
  fromLabel: string;
  fromAuto: string;
  filterLabel: string;
  filterAny: string;
  filterNoAdv: string;
  filterBeginner: string;
  unitLifts: string;
  unitPistes: string;
  noRouteHint: string;
  showRouteBtn: string;
  startNavBtn: string;
}

export interface WeatherMessages {
  ariaLabel: string;
  title: string;
  sub: string;
  elevationAriaLabel: string;
  elevations: {
    top: string;
    mid: string;
    bot: string;
  };
  linkDefault: string;
  linkWithLabel: string;
  windyLink: string;
  ecmwf: {
    sourceNote: string;
    cachedTag: string;
    loading: string;
    error: string;
    retry: string;
    refresh: string;
    expand: string;
    collapse: string;
    barExpand: string;
    barCollapse: string;
    nowTemp: string;
    wind: string;
    gust: string;
    snow24h: string;
    snow14d: string;
    timeCol: string;
    tempCol: string;
    snowCol: string;
    windCol: string;
    gustCol: string;
    dirCol: string;
    dailyTitle: string;
    hourlyTitle: string;
  };
}

export interface Resort3dMessages {
  join: string;
  metaTitle: string;
  metaDescription: string;
  title: string;
  about: {
    resorts: string;
    covers: string;
    controls: string;
    touch: string;
    mouse: string;
    sources: string;
    /** Goes before links to the resorts' websites. */
    status: string;
  };
  loading: string;
  loadingProgress: string;
  failed: string;
  retry: string;
  views: string;
  overview: string;
  close: string;
  piste: string;
  lift: string;
  unnamedPiste: string;
  connection: string;
  unnamedLift: string;
  unknownLevel: string;
  level: {
    beginner: string;
    blue: string;
    intermediate: string;
    advanced: string;
    freeride: string;
    trail: string;
    road: string;
  };
  liftType: {
    cable_car: string;
    gondola: string;
    mixed_lift: string;
    chair_lift: string;
    drag_lift: string;
    t_bar: string;
    j_bar: string;
    platter: string;
    rope_tow: string;
    magic_carpet: string;
  };
  credits: {
    gsi: string;
    ign: string;
    moe: string;
    wikidata: string;
    osm: string;
    overture: string;
    canopy: string;
    sentinel: string;
  };
  dataNote: string;
  entryTitle: string;
  entryBody: string;
  entryAction: string;
  entryA11y: string;
  homeAction: string;
  homeMore: string;
  mark: {
    start: string;
    end: string;
  };
  tabs: {
    route: string;
    pistes: string;
    lifts: string;
    plan: string;
  };
  tabsA11y: string;
  tools: {
    overview: string;
    views: string;
    layers: string;
    contours: string;
    slope: string;
    slopeLegend: string;
    analysis: string;
    heatmap: string;
    lastLift: string;
    north: string;
    locate: string;
    zoomIn: string;
    zoomOut: string;
    legend: string;
    fullScreen: string;
    exitFullScreen: string;
  };
  gps: {
    locate: string;
    recenter: string;
    stop: string;
    locating: string;
    activeLabel: string;
    locatedToast: string;
    outOfBounds: string;
    httpsRequired: string;
    permissionDenied: string;
    unavailable: string;
    unsupported: string;
  };
  /** Whether runs and lifts are open, as the resorts' websites say. */
  conditions: {
    open: string;
    part: string;
    soon: string;
    closed: string;
    unknown: string;
    /** {{open}} of {{all}} are open. */
    count: string;
    /** {{time}} at the resort. */
    readAt: string;
    /** Published hours {{from}} to {{to}}. */
    hours: string;
    source: string;
  };
  layers: {
    contours: string;
    slope: string;
    pistes: string;
    trails: string;
    roads: string;
    lifts: string;
    runNames: string;
    labels: string;
    spots: string;
    parking: string;
    lodging: string;
    dining: string;
  };
  dock: {
    back: string;
    sos: string;
    open: string;
    collapse: string;
    tools: string;
    sections: string;
    forecast: string;
    lastLift: string;
    route: string;
    skiPlan: string;
    analysis: string;
    ar: string;
    more: string;
    /** Groups of the page behind "More". */
    prepareGroup: string;
    otherGroup: string;
    about: string;
    done: string;
    reset: string;
    temperature: string;
    newSnow: string;
    left: string;
    leftAbout: string;
    offlineReady: string;
    forecastCached: string;
    terrainGroup: string;
    contentGroup: string;
    analysisGroup: string;
    viewsGroup: string;
    legendOpen: string;
    legendClose: string;
    grade: { green: string; blue: string; red: string; black: string };
    credit: string;
    sourceCode: string;
  };
  terrainLegend: {
    slopeTitle: string;
    contourLabel: string;
  };
  terrainAnalysis: TerrainAnalysisMessages;
  seasonHeatmap: SeasonHeatmapMessages;
  lastLift: LastLiftMessages;
  poi: {
    parking: string;
    lodging: string;
    type: {
      hotel: string;
      guest_house: string;
      hostel: string;
      apartment: string;
      chalet: string;
      motel: string;
      alpine_hut: string;
    };
    nearLift: string;
    free: string;
    paid: string;
    spaces: string;
    stars: string;
    rooms: string;
    drive: string;
    website: string;
    googleMaps: string;
    parkingNote: string;
    lodgingNote: string;
    lodgingNoteOverture: string;
  };
  team: {
    title: string;
    sharing: string;
    notSharing: string;
    metres: string;
    km: string;
    note: string;
    meet: string;
    none: string;
    join: string;
    alone: string;
    invite: string;
    offMap: string;
  };
  meet: {
    tool: string;
    title: string;
    intro: string;
    pickOnMap: string;
    search: string;
    count: string;
    countMore: string;
    none: string;
    tapHint: string;
    moveHint: string;
    namePlaceholder: string;
    unnamed: string;
    save: string;
    chooseHere: string;
    bottom: string;
    top: string;
  };
  dining: {
    title: string;
    /** Short enough for one of five buttons side by side. */
    tool: string;
    all: string;
    scope: string;
    scopes: { ski: string; all: string };
    skiHint: string;
    toPiste: string;
    noon: string;
    filter: string;
    search: string;
    count: string;
    countMore: string;
    none: string;
    mealJoin: string;
    elevation: string;
    call: string;
    callNumber: string;
    googleMaps: string;
    note: string;
    noteHours: string;
    source: Record<DiningInfo['source'], string>;
    extra: Record<DiningExtra, string>;
    hoursWords: { closed: string; holidays: string; always: string; daily: string };
    meal: Record<MealType, string>;
  };
  stay: {
    title: string;
    tool: string;
    intro: string;
    fromTrip: string;
    toLift: string;
    show: string;
    remove: string;
    removed: string;
    pickOnMap: string;
    search: string;
    count: string;
    countMore: string;
    none: string;
    tapHint: string;
    moveHint: string;
    offMap: string;
    namePlaceholder: string;
    save: string;
    cancel: string;
    choose: string;
    chooseForTrip: string;
    chosen: string;
    saved: string;
    notKept: string;
    baseNear: string;
  };
  spot: {
    title: string;
    more: string;
    moreA11y: string;
    closeA11y: string;
  };
  panel: {
    fold: string;
    unfold: string;
    lock: string;
    unlock: string;
    locked: string;
    unlocked: string;
    about: string;
    aboutClose: string;
  };
  tapHint: string;
  route: {
    title: string;
    hint: string;
    from: string;
    to: string;
    swap: string;
    clear: string;
    filter: string;
    any: string;
    avoidAdvanced: string;
    beginner: string;
    avoidAdvancedEurope: string;
    beginnerEurope: string;
    recommended: string;
    back: string;
    card: string;
    cardNone: string;
    distance: string;
    drop: string;
    lifts: string;
    liftsUnit: string;
    time: string;
    minutesUnit: string;
    timeNote: string;
    planned: string;
    steps: string;
    fit: string;
    fly: string;
    same: string;
    sameBody: string;
    blocked: string;
    blockedBody: string;
    useFilter: string;
    none: string;
    noneBody: string;
    reverse: string;
    changeTo: string;
    walk: string;
    walkNote: string;
  };
  pick: {
    from: string;
    to: string;
    cancel: string;
    nextTo: string;
    other: string;
    onMap: string;
    onMapHint: string;
    search: string;
    pisteStart: string;
    pisteEnd: string;
    liftBottom: string;
    liftTop: string;
    samePlace: string;
  };
  list: {
    searchPistes: string;
    searchLifts: string;
    allRegions: string;
    allLevels: string;
    allTypes: string;
    empty: string;
    drop: string;
    climb: string;
    seats: string;
    rideTime: string;
    liftGroup: {
      chair: string;
      gondola: string;
      surface: string;
      carpet: string;
    };
  };
  detail: {
    clear: string;
    flyPiste: string;
    flyLift: string;
    setFrom: string;
    setTo: string;
    liftFrom: string;
    liftTo: string;
    whole: string;
    bottom: string;
    top: string;
    chair: string;
    cabin: string;
    cameras: string;
  };
  flight: {
    stop: string;
    pause: string;
    play: string;
    progress: string;
  };
  skiPlanner: {
    openBtn: string;
    convertFromRoute: string;
    convertEmpty: string;
    planningLabel: string;
    pointsUnit: string;
    titlePlaceholder: string;
    collapse: string;
    expand: string;
    close: string;
    modeBrowse: string;
    modeTap: string;
    modeDraw: string;
    modeHintTap: string;
    modeHintDraw: string;
    undo: string;
    reverse: string;
    clear: string;
    save: string;
    savedRoutes: string;
    noSavedRoutes: string;
    loadRoute: string;
    deleteRoute: string;
    importGpx: string;
    exportGpx: string;
    startNav: string;
    stopNav: string;
    skipWp: string;
    elevationTitle: string;
    waypointNamePlaceholder: string;
    waypointNotePlaceholder: string;
    emptyWaypoints: string;
    savedToast: string;
    loadedToast: string;
    importedToast: string;
    importErrorToast: string;
    convertedToast: string;
    gpsUnavailable: string;
    offRoute: string;
    arrived: string;
    ascent: string;
    descent: string;
    eta: string;
    remaining: string;
  };
}

export interface LocaleMessages extends Record<string, unknown> {
  app: AppMessages;
  portal: PortalMessages;
  weather: WeatherMessages;
  resort3d: Resort3dMessages;
  planner: PlannerMessages;
}

export const MESSAGES: Record<SupportedLocale, LocaleMessages> = {
  'zh-TW': {
    offline: {
      missing: '下載離線地圖',
      outdated: '更新離線地圖',
      ready: '已可離線使用',
      downloading: '下載中',
      failed: '下載失敗，再試一次',
    },
    app: {
      brandAriaLabel: '3D Ski Resort Map Viewer 首頁',
      navResorts: '3D 雪場',
      navExplore: '探索・登山規劃',
      navFeatures: '功能介紹',
      backToList: '← 返回雪場列表',
      backToExplore: '← 返回全日本地圖',
      resortSwitcherAria: '快速切換滑雪場',
      resortSwitcherPlaceholder: '選擇滑雪場…',
      languageSwitcherAria: '切換顯示語言',
    },
    portal: {
      eyebrow: '3D 地形與路線探索',
      title: '3D Ski Resort',
      lead: '收錄 {{count}} 座日本主要滑雪場的高解析 3D 地形、雪道、纜車、3D 建築與森林圖資，依日本都道府縣由北到南分類。',
      summaryAll: '共 {{prefectures}} 個都道府縣 · {{resorts}} 座雪場',
      summarySearching: '符合條件：{{resorts}} 座雪場（{{prefectures}} 個縣市）',
      expandAll: '全部展開',
      collapseAll: '全部收合',
      searchPlaceholder: '跨縣市搜尋雪場名稱、縣市或英文…',
      searchAriaLabel: '搜尋雪場',
      prefectureCount: '{{count}} 座雪場',
      cardMeta: '進入 3D 地圖 →',
      emptyResult: '找不到符合「{{query}}」的滑雪場',
      footerArchive: '3D Ski Resort · 本地離線圖資庫（共 {{count}} 座雪場）',
      footerSources: '底層圖資來源：日本國土地理院 (GSI) · OpenStreetMap (ODbL-1.0) · 環境省 · Wikidata',
      locateNearest: '定位並前往最近的 3D 雪場',
      locatingNearest: '正在取得目前位置…',
      locateHttpsRequired: '定位功能需要 HTTPS 安全連線',
      locateUnsupported: '此瀏覽器不支援定位功能',
      locatePermissionDenied: '定位權限已被拒絕，請在瀏覽器設定中允許定位',
      locateUnavailable: '目前無法取得您的位置，請稍後再試',
      locateTooFar: '周圍沒雪場 (超過10 km)',
    },
    weather: {
      ariaLabel: '{{name}} 天氣預報',
      title: '{{name}} 6 日天氣與降雪預報',
      sub: '資料來源：snow-forecast.com（開啟外部網頁）',
      elevationAriaLabel: '預報海拔高度',
      elevations: {
        top: '山頂',
        mid: '中段',
        bot: '山麓',
      },
      linkDefault: 'snow-forecast.com',
      linkWithLabel: '{{label}} 天氣預報',
      windyLink: 'Windy 氣象圖',
      ecmwf: {
        sourceNote: 'ECMWF IFS（Open-Meteo）· 海拔 {{ele}} m · 更新 {{time}}',
        cachedTag: '快取',
        loading: '載入 ECMWF 預報…',
        error: '目前無法取得 ECMWF 預報（離線或連線逾時）',
        retry: '重試',
        refresh: '重新整理',
        expand: '14 天詳情',
        collapse: '收合詳情',
        barExpand: '展開預報',
        barCollapse: '收起',
        nowTemp: '氣溫',
        wind: '風速',
        gust: '陣風',
        snow24h: '24h 降雪',
        snow14d: '14日總雪量',
        timeCol: '當地時間',
        tempCol: '氣溫',
        snowCol: '降雪',
        windCol: '風速',
        gustCol: '陣風',
        dirCol: '風向',
        dailyTitle: '未來 14 天每日預報（點擊查看逐 3 小時明細）',
        hourlyTitle: '{{date}} 逐 3 小時預報',
      },
    },
    resort3d: {
      join: '・',
      metaTitle: '{{name}} 3D 雪場',
      metaDescription: '在真實地形上看{{name}}的雪道與纜車：轉動視角、點雪道看等級，從山上眺望遠方的山。',
      title: '{{name}}',
      about: {
        resorts: '雪場資訊',
        covers: '這座 3D 雪場包含',
        controls: '操作方式',
        touch: '單指拖曳移動，雙指縮放、旋轉或上下拖曳調整俯仰角。點一條雪道或纜車看名稱與等級。',
        mouse: '拖曳移動，右鍵拖曳旋轉，滾輪縮放。點一條雪道或纜車看名稱與等級。',
        sources: '資料來源與授權',
        status: '今日開放狀態來自雪場官網：',
      },
      loading: '載入 3D 地形',
      loadingProgress: '已載入 {{loaded}}／{{total}} MB',
      failed: '這台裝置沒辦法顯示 3D 雪場，可以先看雪場資訊與雪道圖。',
      retry: '重試',
      views: '視角',
      overview: '全景',
      close: '關閉',
      piste: '雪道',
      lift: '纜車',
      unnamedPiste: '未命名雪道',
      connection: '連絡道',
      unnamedLift: '未命名纜車',
      unknownLevel: '未標示等級',
      level: {
        beginner: '初級',
        blue: '初中級（藍線）',
        intermediate: '中級',
        advanced: '高級',
        freeride: '非壓雪區',
        trail: '登山步道',
        road: '道路',
      },
      liftType: {
        cable_car: '纜車',
        gondola: '纜車',
        mixed_lift: '纜車',
        chair_lift: '吊椅',
        drag_lift: '拖牽',
        t_bar: '拖牽',
        j_bar: '拖牽',
        platter: '拖牽',
        rope_tow: '拖牽',
        magic_carpet: '魔毯',
      },
      credits: {
        gsi: '地形 國土地理院',
        ign: '地形・空照 IGN（法國國家地理院）',
        moe: '植生 環境省',
        wikidata: 'Wikidata',
        osm: '© OpenStreetMap 貢獻者',
        overture: '住宿 Overture Maps Foundation、Foursquare',
        canopy: '樹高 Meta、World Resources Institute，影像 Maxar',
        sentinel: 'Contains modified Copernicus Sentinel data 2023–2025',
      },
      dataNote: '地形、植生與地名來自公開資料，雪道與纜車來自 OpenStreetMap；畫面是依資料重建的示意，實際開放狀況以雪場公告為準。',
      entryTitle: '3D 雪場',
      entryBody: '在真實地形上看雪道與纜車，轉到想看的角度。',
      entryAction: '打開 3D 雪場',
      entryA11y: '打開{{name}} 3D 雪場',
      homeAction: '看 {{name}} 3D',
      homeMore: '其他 3D 雪場',
      mark: {
        start: '起點',
        end: '終點',
      },
      tabs: {
        route: '路線',
        pistes: '雪道',
        lifts: '纜車',
        plan: '規劃路徑',
      },
      tabsA11y: '路線、雪道與纜車',
      tools: {
        overview: '回到全景',
        views: '視角',
        layers: '圖層',
        contours: '等高線',
        slope: '斜度著色',
        slopeLegend: '斜度圖例',
        analysis: '地形分析',
        heatmap: '熱力圖',
        lastLift: '末班纜車',
        north: '正北朝上',
        locate: '我的位置',
        zoomIn: '放大',
        zoomOut: '縮小',
        legend: '圖例',
        fullScreen: '全螢幕',
        exitFullScreen: '結束全螢幕',
      },
      gps: {
        locate: '定位我的位置',
        recenter: '重新置中至我的位置',
        stop: '停止 GPS',
        locating: '正在接收 GPS 訊號…',
        activeLabel: 'GPS 定位中',
        locatedToast: '已定位 · 海拔 {{ele}} m（±{{acc}} m）',
        outOfBounds: '目前位置不在此雪場範圍內（距離約 {{km}} km）',
        httpsRequired: '手機 GPS 定位需使用 HTTPS 安全連線',
        permissionDenied: '未授予位置權限，請於瀏覽器設定允許定位',
        unavailable: '無法取得 GPS 訊號，請確認已開啟定位服務',
        unsupported: '此瀏覽器不支援 GPS 定位',
      },
      conditions: {
        open: '開放中',
        part: '部分開放',
        soon: '稍後開放',
        closed: '未開放',
        unknown: '狀態未知',
        count: '{{open}}/{{all}} 開放',
        readAt: '{{time}} 更新',
        hours: '{{from}}–{{to}}',
        source: '{{resort}} 官網',
      },
      layers: {
        contours: '等高線',
        slope: '斜度著色',
        pistes: '雪道',
        trails: '登山步道',
        roads: '道路',
        lifts: '纜車',
        runNames: '雪道與纜車名稱',
        labels: '地名與山峰',
        spots: '附近特色',
        parking: '停車場',
        lodging: '住宿',
        dining: '餐廳',
      },
      dock: {
        back: '返回',
        sos: 'SOS 求救',
        open: '展開面板',
        collapse: '收合面板',
        tools: '工具',
        sections: '雪場資訊',
        forecast: '預報',
        lastLift: '末班纜車',
        route: '路線規劃',
        skiPlan: '滑雪計畫',
        analysis: '地形分析',
        ar: 'AR 找山',
        more: '更多',
        prepareGroup: '行前準備',
        otherGroup: '其他工具',
        about: '關於',
        done: '完成',
        reset: '重設',
        temperature: '氣溫',
        newSnow: '24h 預報新雪',
        left: '剩 {{time}}',
        leftAbout: '約剩 {{time}}',
        offlineReady: '離線可用',
        forecastCached: '預報快取 {{time}}',
        terrainGroup: '地形顯示',
        contentGroup: '地圖內容',
        analysisGroup: '分析',
        viewsGroup: '視角',
        legendOpen: '展開圖例',
        legendClose: '收合圖例',
        grade: { green: '綠線', blue: '藍線', red: '紅線', black: '黑線' },
        credit: '以 Che-An Lee 的 3D Ski Resort Map（GPL-3.0）為基礎修改。',
        sourceCode: '原始專案',
      },
      terrainLegend: {
        slopeTitle: '斜度',
        contourLabel: '等高線 20m / 100m',
      },
      terrainAnalysis: {
        panelTitle: '3D 地形分析',
        reset: '重設',
        close: '關閉',
        overlayTitle: '地形著色圖層',
        modeOff: '關閉',
        modeSlope: '坡度',
        modeAvalanche: '雪崩 30°+',
        modeAspect: '坡面朝向',
        modeFlat: '平路警示',
        hintSlope: '全山坡度分級著色，樹林自動淡化便於檢視林間陡度。',
        hintAvalanche: '僅標示 ≥27° 雪崩好發坡度帶（30–45° 為核心板塊雪崩區），維持低坡雪景清晰。',
        hintAspect: '依羅盤 8 方位著色（藍＝北向陰坡乾粉，黃紅＝南／西向強曬易融凍）。',
        hintFlat: '單板專用：標示 <4° 極平易卡板區（青）與 4–8° 緩坡 Cat Track（橘黃）。',
        sunTitle: '即時日照與山體陰影',
        sunNight: '日落後',
        sunPlay: '播放日照動畫',
        sunPause: '暫停日照動畫',
        sunTimeAria: '日照模擬時間',
        sunDateAria: '日照模擬日期',
        sunrise: '日出',
        sunset: '日落',
        presetSolstice: '冬至',
        presetMidwinter: '隆冬',
        presetSpring: '春雪',
        freezeTitle: '0°C 凍結高度線（雪線）',
        freezeSliderAria: '凍結高度公尺數',
        freezeAllFrozen: '全山 0°C 以下（乾粉條件）',
        freezeMidMountain: '山腰雪線（下方濕雪風險）',
        freezeAllWarm: '全山 0°C 以上（融雪／降雨）',
        botLabel: '山麓',
        topLabel: '山頂',
        ecmwfSynced: '已同步預報',
        applyEcmwf: '套用 ECMWF',
        legendAvalanche: '雪崩坡度',
        legendAspect: '坡面朝向',
        legendFlat: '平路警示',
        legendFreeze: '0°C 凍結線',
      },
      seasonHeatmap: {
        panelTitle: '3D 累積熱力圖與雪季回顧',
        close: '關閉',
        tabHeatmap: '3D 熱力圖',
        tabBagging: '滑過的雪道',
        tabWrapped: '雪季回顧',
        showHeatmap: '顯示 3D 熱力圖',
        includeLifts: '含纜車段',
        colorModeLabel: '熱力圖著色模式',
        modeDensity: '熱度密度',
        modeSpeed: '滑行速度',
        modeDay: '依日期',
        importGpx: '匯入 GPX / TCX',
        importRelive: '載入 3D Replay 專案',
        clearAll: '清空',
        emptyHint: '匯入多天滑雪 GPX / TCX 軌跡檔，即可疊加 3D 發光熱力圖、計算雪道完成度與整季戰績。',
        loadDemo: '載入 3 日範例行程預覽',
        reliveEmptyHint: '本機尚無已保存的 3D Replay 專案軌跡。',
        importedPrefix: '已匯入活動',
        deleteActivity: '刪除此活動',
        unitRuns: '趟',
        unitPistes: '條雪道',
        baggingTitle: '這個雪場滑過的雪道',
        lvlBeginner: '初級',
        lvlIntermediate: '中級',
        lvlAdvanced: '高級',
        filterAll: '全部',
        filterDone: '已解鎖',
        filterTodo: '未解鎖',
        noPistesHint: '此野雪區無官方雪道清單。',
        seasonLabel: '篩選雪季',
        allSeasons: '全部雪季',
        statDays: '活躍天數',
        statVertical: '累計落差',
        statDistance: '總距離',
        statRuns: '滑降趟數',
        statTopSpeed: '最高速度',
        statResorts: '解鎖雪場',
        posterEyebrow: 'SEASON WRAPPED',
        posterRatio: '海報比例',
        exportPoster: '匯出雪季回顧海報 PNG',
        posterDone: '已下載雪季回顧海報 PNG',
        legendTitle: '熱度',
        legendSpeed: '速度 (綠→紅)',
        legendDays: '日軌跡',
      },
      lastLift: {
        panelTitle: '末班纜車回程倒數',
        close: '關閉',
        noLiftsHint: '此野雪區無纜車設施，請以登山路線規劃計算下山時間。',
        statusSafe: '時間充裕・安心滑行',
        statusCaution: '注意時間・準備往回滑',
        statusUrgent: '緊迫警示・請立即回程！',
        statusMissed: '已超過關門時間',
        closingAt: '關門',
        closedNow: '已關門',
        statusSafeEstimate: '估計還有時間',
        statusTooLate: '時間可能不夠',
        statusMissedEstimate: '可能已過關門時間',
        notRunning: '現在沒開',
        closedMaybe: '可能已關門',
        closingAbout: '約 {{time}} 關門',
        closingAuto: '自動',
        closingOfficial: '官網公布：{{lift}} 今天 {{time}} 關。',
        closingEstimate: '沒有讀到官網的關閉時間，{{time}} 是估計的。有些纜車更早關，請看現場告示。',
        closingChosen: '這是你自己設定的時間。',
        closingEarlier: '官網公布 {{lift}} 今天 {{time}} 就關，比你設定的早。',
        liftStopped: '官網顯示 {{lift}} 現在沒開，請改走別條路回去。',
        estReturn: '預估回程',
        buffer: '還剩多少時間',
        pinCountdown: '於工具列顯示倒數',
        closingTimeAria: '末班纜車關門時間',
        baseLabel: '返程基地（停車場／飯店／纜車站）',
        fromLabel: '目前出發位置',
        fromAuto: '自動（GPS 最近／山頂）',
        filterLabel: '回程難度限制',
        filterAny: '不限難度',
        filterNoAdv: '避開高級',
        filterBeginner: '僅初級',
        unitLifts: '纜車',
        unitPistes: '雪道',
        noRouteHint: '目前條件無可達回程路線，請放寬難度或更換出發位置。',
        showRouteBtn: '顯示 3D 回程',
        startNavBtn: '轉為導航路線',
      },
      poi: {
        parking: '停車場',
        lodging: '住宿',
        type: {
          hotel: '飯店',
          guest_house: '民宿',
          hostel: '青年旅館',
          apartment: '公寓式住宿',
          chalet: '獨棟小屋',
          motel: '汽車旅館',
          alpine_hut: '山屋',
        },
        nearLift: '離{{lift}}乘車處約 {{metres}} 公尺（直線）',
        free: '免費',
        paid: '收費',
        spaces: '約 {{count}} 個車位',
        stars: '{{count}} 星級',
        rooms: '{{count}} 間客房',
        drive: '用 Google 地圖導航',
        website: '官方網站',
        googleMaps: '在 Google 地圖查看',
        parkingNote: '位置與資料來自 OpenStreetMap，收費與開放時間以現場為準。',
        lodgingNote: '位置與資料來自 OpenStreetMap。',
        lodgingNoteOverture: '位置與資料來自 Overture Maps，可能有誤差。',
      },
      team: {
        title: '團隊',
        sharing: '{{count}} 人正在分享位置',
        notSharing: '沒有分享位置',
        metres: '直線 {{value}} 公尺',
        km: '直線 {{value}} 公里',
        note: '隊友開始紀錄後才看得到位置，暫停或結束就看不到。',
        meet: '約隊友集合',
        none: '還沒有加入隊伍。加入後，這裡會列出隊友和他們的位置。',
        join: '建立或加入隊伍',
        alone: '隊伍裡目前只有你。',
        invite: '邀請朋友',
        offMap: '{{name}}不在這張地圖的範圍內',
      },
      meet: {
        tool: '集合',
        title: '選集合地點',
        intro: '選好地點後，再決定時間和要約的隊友。',
        pickOnMap: '在地圖上點位置',
        search: '搜尋纜車、住宿或餐廳',
        count: '{{count}} 個地點',
        countMore: '{{count}} 個地點，先列出 {{shown}} 個，可以用搜尋縮小範圍',
        none: '找不到這個名稱，可以改在地圖上點位置',
        tapHint: '放大地圖，點一下要集合的位置',
        moveHint: '再點一次可以改位置',
        namePlaceholder: '地點名稱（可不填）',
        unnamed: '地圖上標的位置',
        save: '用這個地點',
        chooseHere: '在這裡集合',
        bottom: '{{lift}}下站',
        top: '{{lift}}上站',
      },
      dining: {
        title: '餐廳',
        tool: '餐廳',
        scope: '顯示範圍',
        scopes: { ski: '滑雪可到的午餐', all: '所有餐廳' },
        skiHint: '在雪道或纜車旁，滑雪就能到。沒列營業時間的，中午有沒有開請先確認。',
        toPiste: '離雪道約 {{metres}} 公尺',
        noon: '中午有開',
        all: '全部',
        filter: '餐點類型',
        search: '搜尋餐廳名稱',
        count: '{{count}} 間，離纜車近的在前',
        countMore: '{{count}} 間，先列出離纜車最近的 {{shown}} 間',
        none: '沒有符合的餐廳',
        mealJoin: '、',
        elevation: '海拔 {{metres}} 公尺',
        call: '打電話',
        callNumber: '撥打 {{tel}}',
        googleMaps: 'Google 地圖',
        note: '資料來自{{source}}，可能有變動。',
        noteHours: '資料來自{{source}}，營業時間可能隨雪季變動，出發前請先確認。',
        source: {
          osm: ' OpenStreetMap',
          overture: ' Overture Maps',
          both: ' OpenStreetMap 和 Overture Maps',
        },
        extra: {
          vegetarian: '有素食選項',
          terrace: '有戶外座位',
          reserve: '建議先訂位',
          takeaway: '可外帶',
        },
        hoursWords: {
          closed: '休息',
          holidays: '假日',
          always: '24 小時營業',
          daily: '每天',
        },
        meal: {
          local: '在地料理',
          french: '法式',
          pizza: '披薩',
          italian: '義式',
          burger: '漢堡',
          crepe: '可麗餅',
          grill: '排餐燒烤',
          seafood: '海鮮',
          japanese: '日式',
          ramen: '拉麵',
          soba: '蕎麥麵',
          sushi: '壽司',
          yakiniku: '日式燒肉',
          izakaya: '居酒屋',
          curry: '咖哩',
          chinese: '中式',
          korean: '韓式',
          asian: '亞洲料理',
          western: '西式',
          mexican: '墨西哥',
          spanish: '西班牙',
          vegetarian: '素食',
          fast_food: '輕食速食',
          food_court: '自助餐',
          bakery: '麵包',
          dessert: '甜點',
          cafe: '咖啡',
          bar: '酒吧',
        },
      },
      stay: {
        title: '我的住宿',
        tool: '住宿',
        intro: '選好住宿點，地圖會一直標出來，返程和每天的路線也會用到它。',
        fromTrip: '由滑雪假期設定',
        toLift: '離{{lift}}約 {{metres}} 公尺',
        show: '看位置',
        remove: '移除',
        removed: '已移除住宿點',
        pickOnMap: '在地圖上點位置',
        search: '搜尋住宿名稱',
        count: '{{count}} 間住宿，離纜車近的在前',
        countMore: '{{count}} 間住宿，先列出離纜車最近的 {{shown}} 間',
        none: '找不到這個名稱，可以改在地圖上點位置',
        tapHint: '放大地圖，點一下住宿的位置',
        moveHint: '再點一次可以改位置',
        offMap: '這裡超出詳細地圖的範圍',
        namePlaceholder: '住宿名稱（可不填）',
        save: '儲存',
        cancel: '取消',
        choose: '設為我的住宿',
        chooseForTrip: '選這裡',
        chosen: '這是我的住宿',
        saved: '已設為我的住宿',
        notKept: '手機無法儲存，關掉地圖後會消失',
        baseNear: '{{stay}}（搭{{lift}}）',
      },
      spot: {
        title: '附近特色',
        more: '在雪場頁看完整介紹',
        moreA11y: '在新分頁開啟{{name}}雪場頁，看{{title}}的完整介紹',
        closeA11y: '關閉{{title}}',
      },
      panel: {
        fold: '收合面板',
        unfold: '展開面板',
        lock: '鎖定面板內容',
        unlock: '解除鎖定',
        locked: '面板已鎖定，點地圖只會移過去，不換內容',
        unlocked: '面板已解除鎖定',
        about: '關於這座 3D 雪場',
        aboutClose: '關閉說明',
      },
      tapHint: '請點選雪道或纜車',
      route: {
        title: '規劃路線',
        hint: '可搜尋或從地圖選取',
        from: '選擇起點',
        to: '選擇終點',
        swap: '交換起點和終點',
        clear: '清除路線',
        filter: '雪道難度',
        any: '不限',
        avoidAdvanced: '綠線+紅線',
        beginner: '只走初級',
        avoidAdvancedEurope: '不走黑線',
        beginnerEurope: '只走綠線+藍線',
        recommended: '路線範例',
        back: '返回路線',
        card: '約 {{minutes}} 分鐘・{{distance}}',
        cardNone: '目前難度沒有可走的路線',
        distance: '滑行距離',
        drop: '落差',
        lifts: '搭纜車',
        liftsUnit: '次',
        time: '預估',
        minutesUnit: '分',
        timeNote: '預估時間不含排隊與休息',
        planned: '已幫你規劃好路線',
        steps: '路線明細',
        fit: '查看整條路線',
        fly: '空中預覽這條路線',
        same: '起點和終點在同一個地方',
        sameBody: '換一個終點，或從另一條雪道出發。',
        blocked: '「{{filter}}」走不到',
        blockedBody: '改成「{{other}}」就有路線。',
        useFilter: '改成{{filter}}',
        none: '找不到能滑過去的路線',
        noneBody: '雪道只能往下滑，上山要搭纜車。',
        reverse: '改走反向',
        changeTo: '改選終點',
        walk: '步行轉接',
        walkNote: '橙色為推估的步行轉接，請以現場標示為準',
      },
      pick: {
        from: '選擇起點',
        to: '選擇終點',
        cancel: '取消',
        nextTo: '選好後會接著選終點',
        other: '{{end}}：{{name}}',
        onMap: '地圖選取',
        onMapHint: '點選地圖上的{{end}}',
        search: '搜尋纜車站或雪道名稱',
        pisteStart: '{{name}} 起點',
        pisteEnd: '{{name}} 終點',
        liftBottom: '{{name}} 下站',
        liftTop: '{{name}} 上站',
        samePlace: '與{{end}}同位置',
      },
      list: {
        searchPistes: '搜尋雪道名稱',
        searchLifts: '搜尋纜車名稱',
        allRegions: '全部區域',
        allLevels: '全部難度',
        allTypes: '全部類型',
        empty: '沒有符合條件的項目',
        drop: '落差 {{m}} m',
        climb: '爬升 {{m}} m',
        seats: '{{n}} 人座',
        rideTime: '約 {{n}} 分',
        liftGroup: {
          chair: '吊椅',
          gondola: '纜車',
          surface: '拖牽',
          carpet: '魔毯',
        },
      },
      detail: {
        clear: '清除選擇',
        flyPiste: '空中預覽',
        flyLift: '空中預覽',
        setFrom: '設為起點',
        setTo: '設為終點',
        liftFrom: '下站設為起點',
        liftTo: '上站設為終點',
        whole: '整條纜車',
        bottom: '近看下站',
        top: '近看上站',
        chair: '近看吊椅',
        cabin: '近看車廂',
        cameras: '鏡頭',
      },
      flight: {
        stop: '結束預覽',
        pause: '暫停',
        play: '繼續播放',
        progress: '預覽進度',
      },
      skiPlanner: {
        openBtn: '規劃路徑',
        convertFromRoute: '轉為導航路線',
        convertEmpty: '目前無可轉換的路線',
        planningLabel: '規劃中',
        pointsUnit: '點',
        titlePlaceholder: '路線名稱',
        collapse: '收合',
        expand: '展開',
        close: '關閉',
        modeBrowse: '瀏覽',
        modeTap: '點選加點',
        modeDraw: '手繪軌跡',
        modeHintTap: '點擊 3D 地形新增航點（可自由旋轉視角）',
        modeHintDraw: '在地形上滑動手繪路徑，或拖曳航點調整',
        undo: '復原',
        reverse: '反轉',
        clear: '清空',
        save: '儲存',
        savedRoutes: '路線庫',
        noSavedRoutes: '尚無已儲存的路線',
        loadRoute: '載入',
        deleteRoute: '刪除',
        importGpx: '匯入 GPX',
        exportGpx: '匯出 GPX',
        startNav: '開始導航',
        stopNav: '停止導航',
        skipWp: '跳過航點',
        elevationTitle: '高度剖面圖',
        waypointNamePlaceholder: '航點名稱',
        waypointNotePlaceholder: '備註（選填）',
        emptyWaypoints: '切換至「點選加點」或「手繪軌跡」，或由自動規劃轉入路線',
        savedToast: '已儲存路線',
        loadedToast: '已載入路線',
        importedToast: '已匯入 GPX',
        importErrorToast: 'GPX 解析失敗',
        convertedToast: '已將自動規劃轉為可導航路線',
        gpsUnavailable: '無法取得 GPS 定位權限或訊號',
        offRoute: '偏離路線 {{m}}',
        arrived: '已抵達終點',
        ascent: '爬升',
        descent: '下降',
        eta: '預估',
        remaining: '剩餘',
      },
    },
    planner: {
      loadingMap: '載入全日本 3D 地圖…',
      onlineCapsule: '線上圖資',
      sidebarShow: '顯示規劃欄',
      sidebarHide: '收合規劃欄',
      untitledRoute: '未命名登山路線',
      routeTitleAria: '路線標題',
      save: '儲存',
      savedToast: '已儲存路線',
      savedRoutes: '已儲存',
      importGpx: '匯入 GPX',
      exportGpx: '匯出 GPX',
      googleMapsStart: '導航至起點',
      addOnClick: '點擊加點',
      addOnClickHint: '點擊地圖任意位置加入途經點；拖曳編號標記可微調路線',
      modeTrail: '沿步道',
      modeStraight: '直線',
      snapToTrail: '沿步道',
      routePrefLabel: '路線偏好',
      routePrefDefault: '預設',
      routePrefMountain: '登山優先',
      routePrefGentle: '平緩步道',
      overviewTitle: '總覽',
      elevationTitle: '海拔圖',
      notesTitle: '備註',
      notesPlaceholder: '為這次健行新增備註…',
      tapMapToAdd: '點按地圖新增途經點',
      tapMapActive: '點擊加點模式已開啟',
      gpxFileTitle: 'GPX 檔案',
      startPointTitle: '起點',
      navigateBtn: '導航',
      exportBtn: '匯出',
      importBtn: '匯入',
      highestPoint: '最高點',
      lowestPoint: '最低點',
      terrainDist: '地形實際距離',
      useMyLocation: '我的位置',
      undo: '撤銷',
      outAndBack: '原路返回',
      loop: '連回起點',
      clear: '全部清除',
      routingInProgress: '規劃步道路線中…',
      routingFallbackNotice: '部分路段無法取得步道路由，已自動改以直線與 DEM 高程估算',
      summary: {
        distance: '總距離 (3D)',
        ascent: '累計爬升',
        descent: '累計下降',
        eleRange: '海拔範圍',
        movingTime: '步行時間',
        totalTime: '含休息總計',
        pace: '配速',
        paceOption: '{{pct}}%{{note}}',
        paceSlow: '・慢速',
        paceStandard: '・標準',
        paceFast: '・快速',
      },
      day: {
        title: '第 {{day}} 天',
        date: '出發日期',
        startTime: '出發時間',
        sunrise: '日出',
        sunset: '日落',
        afterSunset: '⚠ 預估晚於日落抵達',
        stats: '{{dist}} km · +{{asc}}m / -{{desc}}m · {{time}}',
      },
      waypoint: {
        emptyTitle: '尚未加入途經點',
        emptyHint: '點擊地圖、搜尋山名／登山口，或點擊地圖上的山頂或山屋，選「+ 加入路線」開始規劃。',
        defaultName: '途經點 {{n}}',
        startName: '起點',
        returnSuffix: '（返程）',
        arrival: '抵達',
        rest: '休息',
        restNone: '不停',
        restChip: '休息 +{{m}}分鐘',
        overnight: '過夜',
        overnightActive: '過夜營地',
        delete: '刪除此點',
        legTrail: '步道',
        legStraight: '直線',
        legFallback: '直線 (後備)',
        toggleLegMode: '點擊切換此路段為沿步道／直線',
        dragHint: '可拖曳標記',
      },
      search: {
        placeholder: '搜尋山頂、雪場或地名',
        ariaLabel: '搜尋地點',
        noResults: '找不到符合「{{query}}」的地點',
        addPoint: '加入',
        openResort: '3D',
        sourceResort: '雪場',
        sourcePeak: '山岳索引',
        sourceOsm: 'OSM',
      },
      controls: {
        compass: '重設正北',
        toggle2d: '2D',
        toggle3d: '3D',
        contours: '顯示等高線',
        locate: '定位目前位置',
        layers: '圖層',
        baseMap: '底圖樣式',
        overlays: '疊加圖層',
        showContours: '等高線',
        showSkiPistes: '雪場路線',
        showResorts: '81 座雪場／BC',
        showPeaks: '主要百岳與登山口',
        showSeasonHeatmap: '這一季滑過的地方',
        loadAreaPois: '顯示這一帶的山頂和山屋',
        loadingAreaPois: '正在找山頂和山屋…',
        zoomInToLoadPois: '請先把地圖放大一點',
        baseSatellite: '全球衛星',
        baseWinter: 'MapTiler冬季',
        baseGsiStd: '國土地理院 標準',
        baseGsiPale: '國土地理院 淡色',
        baseGsiPhoto: '國土地理院 航照',
        baseOsm: 'OpenStreetMap',
        maptilerKeyLabel: 'MapTiler 金鑰（選填）',
        maptilerKeyPlaceholder: '貼上個人 API Key…',
        maptilerKeySave: '套用',
        maptilerKeyClear: '清除',
        maptilerFallbackToast: 'MapTiler 暫時無法使用或未設定金鑰，已自動切換為 Esri 全球衛星圖資',
        maptilerUsingEsriHint: '目前使用 Esri 備援衛星',
        maptilerActiveHint: '已啟用 MapTiler 全球衛星',
        watch: '平安回報',
        watchActive: '平安回報進行中',
        sos: 'SOS',
      },
      relive: {
        openBtn: '3D 飛行回顧',
        title: '3D 飛行回顧',
        close: '結束回放',
        engineThree: 'Three.js 雪場 3D',
        engineMapLibre: 'MapLibre 衛星 3D',
        elevation: '海拔',
        speed: '速度',
        distance: '距離',
        drop: '落差',
        maxSpeed: '最高速度',
        maxEle: '最高海拔',
        runs: '滑降趟數',
        skipLifts: '快轉纜車',
        colorSpeed: '速度色',
        colorSlope: '坡度色',
        privacyMask: '隱私遮罩',
        focusSelf: '跟拍自己',
        focusOverview: '多人全景',
        importGpx: '匯入 GPX',
        introBadge: '開場俯衝',
        outroBadge: '行程總結',
        turnsEstimated: '彎道是由手機動作推算的',
        highlightBadge: '亮點',
        summaryTitle: '行程總結',
        mediaBtn: '照片／影片／音樂',
        addMedia: '+ 新增照片或短片',
        addBgm: '+ 自選背景音樂 (MP3/M4A)',
        clearBgm: '移除音樂',
        bgmVolume: '音量',
        saveProject: '儲存專案',
        savedProjects: '已存專案',
        noSavedProjects: '尚無已儲存的回顧專案',
        projectSavedToast: '已儲存回顧專案',
        anchorPos: '位置',
        trimStart: '起點',
        trimDur: '長度',
        cutawayBadge: '實拍短片',
        photoBadge: '照片',
        deleteItem: '刪除',
        loadProject: '載入',
        exportMp4: '匯出 MP4',
        exporting: '匯出中',
        cancelExport: '取消',
        includeGpx: '附帶 GPX',
        exportDoneToast: '影片匯出完成',
        exportDowngradedToast: '裝置不支援 1080p 硬體編碼，已自動改以 720p 匯出',
        exportErrorToast: '影片匯出失敗',
        shareLink: '分享連結',
        shareCopiedToast: '已建立並複製互動回顧連結',
        zoomIn: '拉近',
        zoomOut: '拉遠',
        resetView: '重置視角',
        dragHint: '拖曳旋轉角度 · 滾輪／雙指縮放',
        cinematicOn: '電影運鏡',
        cinematicOff: '固定視角',
        mediaModeLabel: '媒體展示',
        mediaModeClassic: '拍立得+全螢幕',
        mediaModeSpatial: '3D空間釘點',
        mediaModePip: '子母畫面',
        mediaModeCinematic: '電影感運鏡',
        outOfBoundsError: 'GPX 軌跡超出此 3D 雪場範圍，無法在此雪場播放或導航，請改用「登山探索」模式。',
      },
      resortPopup: {
        elevation: '海拔 {{bot}}–{{top}} m',
        loadingWeather: '載入 ECMWF 降雪預報…',
        noWeather: '目前無即時天氣資料',
        snow24h: '24h 降雪',
        snow14d: '14日總雪',
        temp: '氣溫',
        enter3d: '進入 3D 離線雪場 ▸',
        addToRoute: '+ 加入路線',
      },
      poiPopup: {
        peak: '山頂',
        hut: '山屋',
        trailhead: '登山口／路標',
        pass: '鞍部',
        addToRoute: '+ 加入路線',
      },
      dock: {
        elevationTab: '海拔剖面圖',
        weatherTab: '沿途天氣 (ECMWF)',
        collapse: '收合',
        expand: '展開',
      },
      elevation: {
        empty: '加入至少 2 個途經點後顯示互動式海拔剖面圖',
        distLabel: '{{d}} km',
        eleLabel: '{{e}} m',
        gradeLabel: '坡度 {{g}}%',
        dayLabel: 'D{{d}}',
      },
      weather: {
        title: '沿途天氣',
        subtitle: '依照路線計畫，顯示每小時預計所在位置的天氣預測。',
        empty: '請先規劃至少 2 個途經點以查詢沿途逐時天氣',
        fetchBtn: '查詢沿途 ECMWF 天氣',
        refreshBtn: '重新整理',
        loading: '向 Open-Meteo ECMWF 查詢沿途逐時天氣中…',
        error: '無法取得沿途天氣預報（離線或逾時）',
        retry: '重試',
        outOfRange: '提醒：第 {{days}} 天超出 ECMWF 14 天預報範圍，無法顯示氣象數值。',
        sourceNote: 'ECMWF IFS (Open-Meteo) · 依排程時間與海拔校正 · 更新 {{time}}',
        colTime: '當地時間',
        colDist: '距離',
        colEle: '海拔',
        colTemp: '氣溫',
        colPrecip: '降水',
        colSnow: '降雪',
        colDepth: '積雪',
        colWind: '風速',
        colGust: '陣風',
        colDir: '風向',
        campBadge: '過夜',
      },
      modal: {
        close: '關閉',
        savedTitle: '已儲存路線與設定',
        noSavedRoutes: '尚無已儲存的路線。',
        load: '載入',
        delete: '刪除',
        waypointsCount: '{{n}} 個途經點',
        settingsTitle: '進階路由設定（選填）',
        orsKeyLabel: 'OpenRouteService API Key',
        orsKeyHint: '未填寫時預設使用免金鑰的 BRouter hiking-mountain 公開步道路由 API；填寫後將優先使用 ORS foot-hiking。',
        saveKey: '儲存金鑰',
        gpxImportError: 'GPX 解析失敗：{{msg}}',
        gpxImportedToast: '已匯入 GPX 路線',
        geoError: '無法取得定位權限或位置資訊',
        geoHttpsRequired: '手機 GPS 定位需使用 HTTPS 安全連線',
        geoPermissionDenied: '未授予位置權限，請於瀏覽器設定允許定位',
        geoLocating: '正在接收 GPS 訊號…',
        geoTrackingStop: '已停止 GPS 追蹤',
      },
    },
  },

  ja: {
    offline: {
      missing: 'オフライン保存',
      outdated: 'オフライン地図を更新',
      ready: 'オフライン利用可',
      downloading: 'ダウンロード中',
      failed: '失敗しました。再試行',
    },
    app: {
      brandAriaLabel: '3D Ski Resort Map Viewer ホーム',
      navResorts: 'スキー場 3D',
      navExplore: '全国マップ・登山計画',
      navFeatures: '機能紹介',
      backToList: '← スキー場一覧へ戻る',
      backToExplore: '← 全国マップへ戻る',
      resortSwitcherAria: 'スキー場を切り替え',
      resortSwitcherPlaceholder: 'スキー場を選択…',
      languageSwitcherAria: '表示言語を切り替え',
    },
    portal: {
      eyebrow: '3D 地形・ルートエクスプローラー',
      title: '3D Ski Resort',
      lead: '日本全国の主要スキー場 {{count}} か所の高精細 3D 地形・コース・リフト・3D 建物・森林データを収録。北から南の都道府県別に分類しています。',
      summaryAll: '全 {{prefectures}} 都道府県 · {{resorts}} スキー場',
      summarySearching: '該当：{{resorts}} スキー場（{{prefectures}} 都道府県）',
      expandAll: 'すべて展開',
      collapseAll: 'すべて折りたたむ',
      searchPlaceholder: 'スキー場名・都道府県・英語名で検索…',
      searchAriaLabel: 'スキー場を検索',
      prefectureCount: '{{count}} か所',
      cardMeta: '3D マップを見る →',
      emptyResult: '「{{query}}」に一致するスキー場が見つかりません',
      footerArchive: '3D Ski Resort · ローカルオフラインアーカイブ（{{count}} スキー場）',
      footerSources: '地図データ出典：国土地理院 (GSI) · OpenStreetMap (ODbL-1.0) · 環境省 · Wikidata',
      locateNearest: '現在地から最寄りの 3D スキー場へ移動',
      locatingNearest: '現在地を取得しています…',
      locateHttpsRequired: '位置情報の取得には HTTPS 接続が必要です',
      locateUnsupported: 'このブラウザは位置情報に対応していません',
      locatePermissionDenied: '位置情報の利用が拒否されました。ブラウザの設定を確認してください',
      locateUnavailable: '現在地を取得できませんでした。しばらくしてからもう一度お試しください',
      locateTooFar: '周辺にスキー場がありません (10 km 以上)',
    },
    weather: {
      ariaLabel: '{{name}} 天気予報',
      title: '{{name}} 6日間 天気・降雪予報',
      sub: 'データ提供：snow-forecast.com（外部サイトを開きます）',
      elevationAriaLabel: '予報の標高',
      elevations: {
        top: '山頂',
        mid: '中腹',
        bot: '山麓',
      },
      linkDefault: 'snow-forecast.com',
      linkWithLabel: '{{label}} の天気予報',
      windyLink: 'Windy 気象マップ',
      ecmwf: {
        sourceNote: 'ECMWF IFS（Open-Meteo）・標高 {{ele}} m・更新 {{time}}',
        cachedTag: 'キャッシュ',
        loading: 'ECMWF 予報を読み込み中…',
        error: 'ECMWF 予報を取得できません（オフラインまたはタイムアウト）',
        retry: '再試行',
        refresh: '更新',
        expand: '14日間詳細',
        collapse: '閉じる',
        barExpand: '予報を開く',
        barCollapse: '閉じる',
        nowTemp: '気温',
        wind: '風速',
        gust: '突風',
        snow24h: '24h 降雪',
        snow14d: '14日合計',
        timeCol: '現地時刻',
        tempCol: '気温',
        snowCol: '降雪',
        windCol: '風速',
        gustCol: '突風',
        dirCol: '風向',
        dailyTitle: '14日間予報（日付をクリックして3時間ごとの詳細を表示）',
        hourlyTitle: '{{date}} 3時間ごとの予報',
      },
    },
    resort3d: {
      join: '・',
      metaTitle: '{{name}} 3D マップ',
      metaDescription: '実際の地形で{{name}}のコースとリフトを確認：視点を回転し、コースをタップして難易度を確認できます。',
      title: '{{name}}',
      about: {
        resorts: 'スキー場情報',
        covers: 'この 3D マップに含まれるエリア',
        controls: '操作方法',
        touch: '1本指ドラッグで移動、2本指で拡大縮小・回転・上下ドラッグで角度調整。コースやリフトをタップすると名前と難易度を表示します。',
        mouse: 'ドラッグで移動、右ドラッグで回転、ホイールで拡大縮小。コースやリフトをクリックすると詳細を表示します。',
        sources: 'データ出典とライセンス',
        status: '本日の営業状況（スキー場公式サイト）：',
      },
      loading: '3D 地形を読み込み中',
      loadingProgress: '{{loaded}}／{{total}} MB 読み込み済み',
      failed: 'この端末では 3D マップを表示できません。スキー場情報やコースマップをご確認ください。',
      retry: '再試行',
      views: '視点',
      overview: '全景',
      close: '閉じる',
      piste: 'コース',
      lift: 'リフト',
      unnamedPiste: '名称未設定のコース',
      connection: '連絡コース',
      unnamedLift: '名称未設定のリフト',
      unknownLevel: '難易度未設定',
      level: {
        beginner: '初級',
        blue: '初中級（青）',
        intermediate: '中級',
        advanced: '上級',
        freeride: '非圧雪',
        trail: '登山道',
        road: '道路',
      },
      liftType: {
        cable_car: 'ロープウェイ',
        gondola: 'ゴンドラ',
        mixed_lift: 'コンビリフト',
        chair_lift: 'リフト',
        drag_lift: 'Tバー / ロープリフト',
        t_bar: 'Tバー',
        j_bar: 'Jバー',
        platter: 'ロープリフト',
        rope_tow: 'ロープトゥ',
        magic_carpet: 'ムービングベルト',
      },
      credits: {
        gsi: '地形 国土地理院',
        ign: '地形・空中写真 IGN（フランス）',
        moe: '植生 環境省',
        wikidata: 'Wikidata',
        osm: '© OpenStreetMap 貢献者',
        overture: '宿泊施設 Overture Maps Foundation・Foursquare',
        canopy: '樹高 Meta・World Resources Institute、画像 Maxar',
        sentinel: 'Contains modified Copernicus Sentinel data 2023–2025',
      },
      dataNote: '地形・植生・地名は公開データ、コースとリフトは OpenStreetMap に基づいています。実際の営業・滑走可否はスキー場公式情報をご確認ください。',
      entryTitle: '3D マップ',
      entryBody: '実際の地形上でコースとリフトを自由な角度から確認できます。',
      entryAction: '3D マップを開く',
      entryA11y: '{{name}}の 3D マップを開く',
      homeAction: '{{name}} 3D を見る',
      homeMore: '他の 3D スキー場',
      mark: {
        start: '出発',
        end: '到着',
      },
      tabs: {
        route: 'ルート',
        pistes: 'コース',
        lifts: 'リフト',
        plan: 'ルート計画',
      },
      tabsA11y: 'ルート・コース・リフト',
      tools: {
        overview: '全景へ戻す',
        views: '視点',
        layers: 'レイヤー',
        contours: '等高線',
        slope: '斜度表示',
        slopeLegend: '斜度凡例',
        analysis: '地形解析',
        heatmap: 'ヒートマップ',
        lastLift: '最終リフト',
        north: '北を上にする',
        locate: '現在地へ移動',
        zoomIn: '拡大',
        zoomOut: '縮小',
        legend: '凡例',
        fullScreen: '全画面表示',
        exitFullScreen: '全画面を終了',
      },
      gps: {
        locate: '現在地を取得',
        recenter: '現在地を中心に戻す',
        stop: 'GPS 停止',
        locating: 'GPS 信号を取得中…',
        activeLabel: 'GPS 測位中',
        locatedToast: '現在地 · 標高 {{ele}} m（±{{acc}} m）',
        outOfBounds: '現在地はこのスキー場の範囲外です（約 {{km}} km）',
        httpsRequired: 'スマホの GPS 測位には HTTPS 接続が必要です',
        permissionDenied: '位置情報の権限がありません。ブラウザ設定で許可してください',
        unavailable: 'GPS 信号を取得できません。位置情報サービスを確認してください',
        unsupported: 'このブラウザは GPS 測位に対応していません',
      },
      conditions: {
        open: '営業中',
        part: '一部営業',
        soon: 'このあと営業',
        closed: 'クローズ',
        unknown: '状況不明',
        count: '{{open}}/{{all}} 営業中',
        readAt: '{{time}} 更新',
        hours: '{{from}}–{{to}}',
        source: '{{resort}} 公式サイト',
      },
      layers: {
        contours: '等高線',
        slope: '斜度表示',
        pistes: 'コース',
        trails: '登山道',
        roads: '道路',
        lifts: 'リフト',
        runNames: 'コース・リフト名',
        labels: '地名・山名',
        spots: '周辺スポット',
        parking: '駐車場',
        lodging: '宿泊施設',
        dining: 'レストラン',
      },
      dock: {
        back: '戻る',
        sos: 'SOS 救助要請',
        open: 'パネルを開く',
        collapse: 'パネルを閉じる',
        tools: 'ツール',
        sections: 'ゲレンデ情報',
        forecast: '予報',
        lastLift: '最終リフト',
        route: 'ルート',
        skiPlan: '滑走プラン',
        analysis: '地形分析',
        ar: 'AR 山名',
        more: 'その他',
        prepareGroup: '出発前の準備',
        otherGroup: 'その他のツール',
        about: '概要',
        done: '完了',
        reset: 'リセット',
        temperature: '気温',
        newSnow: '24h予報降雪',
        left: '残り {{time}}',
        leftAbout: '残り約 {{time}}',
        offlineReady: 'オフライン可',
        forecastCached: '予報 {{time}} 保存分',
        terrainGroup: '地形の表示',
        contentGroup: '地図の内容',
        analysisGroup: '分析',
        viewsGroup: '視点',
        legendOpen: '凡例を開く',
        legendClose: '凡例を閉じる',
        grade: { green: '緑', blue: '青', red: '赤', black: '黒' },
        credit: 'Che-An Lee 氏の 3D Ski Resort Map（GPL-3.0）をもとに改変しています。',
        sourceCode: '元のプロジェクト',
      },
      terrainLegend: {
        slopeTitle: '斜度',
        contourLabel: '等高線 20m / 100m',
      },
      terrainAnalysis: {
        panelTitle: '3D 地形解析',
        reset: 'リセット',
        close: '閉じる',
        overlayTitle: '地形カラーレイヤー',
        modeOff: 'OFF',
        modeSlope: '斜度',
        modeAvalanche: '雪崩 30°+',
        modeAspect: '斜面の向き',
        modeFlat: '平坦警告',
        hintSlope: '全体の斜度を段階表示し、樹林を薄くしてツリーランの傾斜を見やすくします。',
        hintAvalanche: '27°以上の雪崩発生帯のみ着色（30–45°が主な表層雪崩警戒帯）。緩斜面は元の雪面を維持します。',
        hintAspect: '8方位の斜面向きを表示（青＝北面ドライパウダー、黄赤＝南・西面の日射強い斜面）。',
        hintFlat: 'スノーボード向け：4°未満の極平坦エリア（シアン）と4–8°の緩斜面（黄）を強調します。',
        sunTitle: 'リアルタイム日照・山影',
        sunNight: '日没後',
        sunPlay: '日照アニメ再生',
        sunPause: '一時停止',
        sunTimeAria: '日照シミュレーション時刻',
        sunDateAria: '日照シミュレーション日付',
        sunrise: '日の出',
        sunset: '日の入',
        presetSolstice: '冬至',
        presetMidwinter: '厳冬期',
        presetSpring: '春雪',
        freezeTitle: '0°C 凍結高度（雪線）',
        freezeSliderAria: '凍結高度（m）',
        freezeAllFrozen: '全山 0°C 以下（ドライ条件）',
        freezeMidMountain: '中腹に雪線（下部は湿雪注意）',
        freezeAllWarm: '全山 0°C 以上（融雪・雨注意）',
        botLabel: '山麓',
        topLabel: '山頂',
        ecmwfSynced: '予報と同期中',
        applyEcmwf: 'ECMWF を適用',
        legendAvalanche: '雪崩斜度',
        legendAspect: '斜面の向き',
        legendFlat: '平坦警告',
        legendFreeze: '0°C 雪線',
      },
      seasonHeatmap: {
        panelTitle: '3D ヒートマップ＆シーズン振り返り',
        close: '閉じる',
        tabHeatmap: 'ヒートマップ',
        tabBagging: '滑ったコース',
        tabWrapped: 'シーズン集計',
        showHeatmap: '3D ヒートマップ表示',
        includeLifts: 'リフト含む',
        colorModeLabel: 'カラーモード',
        modeDensity: '滑走密度',
        modeSpeed: '速度',
        modeDay: '日付別',
        importGpx: 'GPX / TCX 追加',
        importRelive: '3D Replay から読込',
        clearAll: '全消去',
        emptyHint: '複数日の GPX / TCX ログを取り込むと、3D ヒートマップ・コース制覇率・シーズン集計を表示できます。',
        loadDemo: '3日間デモログでプレビュー',
        reliveEmptyHint: '保存済みの 3D Replay プロジェクトがありません。',
        importedPrefix: '読込完了',
        deleteActivity: '削除',
        unitRuns: '本',
        unitPistes: 'コース',
        baggingTitle: 'このスキー場で滑ったコース',
        lvlBeginner: '初級',
        lvlIntermediate: '中級',
        lvlAdvanced: '上級',
        filterAll: 'すべて',
        filterDone: '滑走済',
        filterTodo: '未滑走',
        noPistesHint: 'このBCエリアには公式コース一覧がありません。',
        seasonLabel: 'シーズン',
        allSeasons: '全シーズン',
        statDays: '滑走日数',
        statVertical: '累計標高差',
        statDistance: '総距離',
        statRuns: '滑走本数',
        statTopSpeed: '最高速度',
        statResorts: '訪問スキー場',
        posterEyebrow: 'SEASON WRAPPED',
        posterRatio: 'ポスター比率',
        exportPoster: '振り返りポスター PNG 保存',
        posterDone: 'ポスター PNG を保存しました',
        legendTitle: '滑走密度',
        legendSpeed: '速度 (緑→赤)',
        legendDays: '日分ログ',
      },
      lastLift: {
        panelTitle: '最終リフト帰還カウントダウン',
        close: '閉じる',
        noLiftsHint: 'このBCエリアにはリフト設備がありません。',
        statusSafe: '余裕あり・滑走OK',
        statusCaution: 'そろそろ帰還準備',
        statusUrgent: '時間切迫・今すぐ帰還！',
        statusMissed: '営業終了時刻を過ぎました',
        closingAt: '終了',
        closedNow: '終了済',
        statusSafeEstimate: 'まだ間に合いそうです',
        statusTooLate: '間に合わない可能性あり',
        statusMissedEstimate: '終了時刻を過ぎた可能性あり',
        notRunning: '運休中',
        closedMaybe: '終了かも',
        closingAbout: '{{time}} 頃終了',
        closingAuto: '自動',
        closingOfficial: '公式サイト：{{lift}}は本日 {{time}} 終了。',
        closingEstimate: '公式の終了時刻を取得できず、{{time}} は目安です。もっと早く終わるリフトもあります。現地の掲示を確認してください。',
        closingChosen: '自分で設定した時刻です。',
        closingEarlier: '公式サイトでは{{lift}}は本日 {{time}} 終了で、設定より早いです。',
        liftStopped: '公式サイトによると{{lift}}は現在動いていません。別のルートで戻ってください。',
        estReturn: '帰還所要',
        buffer: '残り時間',
        pinCountdown: 'ツールバーに残り表示',
        closingTimeAria: '最終リフト時刻',
        baseLabel: '帰還ベース（駐車場・ゴンドラ山麓）',
        fromLabel: '現在地・出発ポイント',
        fromAuto: '自動（GPS最寄り／山頂）',
        filterLabel: 'コース難易度',
        filterAny: 'すべて',
        filterNoAdv: '上級回避',
        filterBeginner: '初級のみ',
        unitLifts: 'リフト',
        unitPistes: 'コース',
        noRouteHint: '条件に合う帰還ルートが見つかりません。難易度や出発点を変更してください。',
        showRouteBtn: '3D ルート表示',
        startNavBtn: 'ナビ開始',
      },
      poi: {
        parking: '駐車場',
        lodging: '宿泊施設',
        type: {
          hotel: 'ホテル',
          guest_house: '民宿・ペンション',
          hostel: 'ホステル',
          apartment: 'アパートメント',
          chalet: 'シャレー・コテージ',
          motel: 'モーテル',
          alpine_hut: '山小屋',
        },
        nearLift: '{{lift}}乗り場から直線約 {{metres}} m',
        free: '無料',
        paid: '有料',
        spaces: '約 {{count}} 台',
        stars: '{{count}} つ星',
        rooms: '{{count}} 室',
        drive: 'Google マップでナビ',
        website: '公式サイト',
        googleMaps: 'Google マップで見る',
        parkingNote: '位置と情報は OpenStreetMap より。料金・営業時間は現地でご確認ください。',
        lodgingNote: '位置と情報は OpenStreetMap より。',
        lodgingNoteOverture: '位置と情報は Overture Maps より。ずれている場合があります。',
      },
      team: {
        title: 'チーム',
        sharing: '{{count}}人が位置を共有中',
        notSharing: '位置を共有していません',
        metres: '直線 {{value}} m',
        km: '直線 {{value}} km',
        note: '仲間の位置は記録中だけ表示されます。一時停止や終了で見えなくなります。',
        meet: '集合を決める',
        none: 'まだチームに入っていません。入ると、仲間とその位置がここに並びます。',
        join: 'チームを作る・入る',
        alone: 'チームにいるのはあなただけです。',
        invite: '友だちを招待',
        offMap: '{{name}}さんはこの地図の範囲外です',
      },
      meet: {
        tool: '集合',
        title: '集合場所を選ぶ',
        intro: '場所を選んだあと、時間と誘う仲間を決めます。',
        pickOnMap: '地図で場所を選ぶ',
        search: 'リフト・宿・レストランを検索',
        count: '{{count}} か所',
        countMore: '{{count}} か所のうち {{shown}} か所を表示。検索で絞り込めます',
        none: '見つかりません。地図で場所を選べます',
        tapHint: '地図を拡大して集合する場所をタップ',
        moveHint: 'もう一度タップすると場所を変えられます',
        namePlaceholder: '場所の名前（省略可）',
        unnamed: '地図の目印の場所',
        save: 'この場所にする',
        chooseHere: 'ここに集合',
        bottom: '{{lift}}乗り場',
        top: '{{lift}}降り場',
      },
      dining: {
        title: 'レストラン',
        tool: '食事',
        scope: '表示範囲',
        scopes: { ski: '滑って行けるランチ', all: 'すべての店' },
        skiHint: 'コースやリフトのそばで、滑って行ける店です。営業時間がない店は、昼の営業を事前にご確認ください。',
        toPiste: 'コースから約 {{metres}} m',
        noon: '昼も営業',
        all: 'すべて',
        filter: '料理の種類',
        search: '店名で検索',
        count: '{{count}} 件（リフトに近い順）',
        countMore: '{{count}} 件のうち、リフトに近い {{shown}} 件',
        none: '該当する店がありません',
        mealJoin: '・',
        elevation: '標高 {{metres}} m',
        call: '電話',
        callNumber: '{{tel}} に電話',
        googleMaps: 'Google マップ',
        note: '情報は {{source}} より。変わっている場合があります。',
        noteHours: '情報は {{source}} より。営業時間は季節で変わるため、事前にご確認ください。',
        source: {
          osm: 'OpenStreetMap',
          overture: 'Overture Maps',
          both: 'OpenStreetMap と Overture Maps',
        },
        extra: {
          vegetarian: 'ベジタリアン対応',
          terrace: 'テラス席あり',
          reserve: '予約がおすすめ',
          takeaway: '持ち帰り可',
        },
        hoursWords: {
          closed: '休み',
          holidays: '祝日',
          always: '24時間営業',
          daily: '毎日',
        },
        meal: {
          local: '郷土料理',
          french: 'フレンチ',
          pizza: 'ピザ',
          italian: 'イタリアン',
          burger: 'ハンバーガー',
          crepe: 'クレープ',
          grill: 'グリル・ステーキ',
          seafood: 'シーフード',
          japanese: '和食',
          ramen: 'ラーメン',
          soba: 'そば',
          sushi: '寿司',
          yakiniku: '焼肉',
          izakaya: '居酒屋',
          curry: 'カレー',
          chinese: '中華',
          korean: '韓国料理',
          asian: 'アジア料理',
          western: '洋食',
          mexican: 'メキシコ料理',
          spanish: 'スペイン料理',
          vegetarian: 'ベジタリアン',
          fast_food: '軽食',
          food_court: 'ビュッフェ・フードコート',
          bakery: 'パン',
          dessert: 'スイーツ',
          cafe: 'カフェ',
          bar: 'バー',
        },
      },
      stay: {
        title: '自分の宿',
        tool: '宿',
        intro: '宿を選ぶと地図に常に表示され、帰りのルートや毎日のルートにも使われます。',
        fromTrip: 'スキー旅行で設定',
        toLift: '{{lift}}まで {{metres}} m',
        show: '地図で見る',
        remove: '削除',
        removed: '宿を削除しました',
        pickOnMap: '地図で場所を選ぶ',
        search: '宿の名前で検索',
        count: '{{count}} 件（リフトに近い順）',
        countMore: '{{count}} 件のうちリフトに近い {{shown}} 件',
        none: '見つかりません。地図で場所を選べます',
        tapHint: '地図を拡大して宿の場所をタップ',
        moveHint: 'もう一度タップすると場所を変えられます',
        offMap: '詳細地図の範囲外です',
        namePlaceholder: '宿の名前（省略可）',
        save: '保存',
        cancel: 'キャンセル',
        choose: '自分の宿にする',
        chooseForTrip: 'ここを選ぶ',
        chosen: '自分の宿です',
        saved: '自分の宿に設定しました',
        notKept: '保存できないため、地図を閉じると消えます',
        baseNear: '{{stay}}（{{lift}}）',
      },
      spot: {
        title: '周辺スポット',
        more: 'スキー場ページで詳細を見る',
        moreA11y: '新しいタブで{{name}}ページを開き、{{title}}の詳細を見る',
        closeA11y: '{{title}}を閉じる',
      },
      panel: {
        fold: 'パネルを折りたたむ',
        unfold: 'パネルを展開',
        lock: 'パネル内容を固定',
        unlock: '固定を解除',
        locked: 'パネルを固定しました。地図をタップしても表示は切り替わりません',
        unlocked: 'パネルの固定を解除しました',
        about: 'この 3D マップについて',
        aboutClose: '説明を閉じる',
      },
      tapHint: 'コースまたはリフトを選択してください',
      route: {
        title: 'ルート検索',
        hint: '検索または地図から選択できます',
        from: '出発地を選択',
        to: '目的地を選択',
        swap: '出発地と目的地を入れ替え',
        clear: 'ルートをクリア',
        filter: 'コース難易度',
        any: '指定なし',
        avoidAdvanced: '上級を避ける',
        beginner: '初級のみ',
        avoidAdvancedEurope: '黒コースを避ける',
        beginnerEurope: '緑と青のみ',
        recommended: 'おすすめルート例',
        back: 'ルートに戻る',
        card: '約 {{minutes}} 分・{{distance}}',
        cardNone: '現在の難易度条件ではルートが見つかりません',
        distance: '滑走距離',
        drop: '標高差',
        lifts: 'リフト乗車',
        liftsUnit: '回',
        time: '目安時間',
        minutesUnit: '分',
        timeNote: '待ち時間・休憩は含まれません',
        planned: 'ルートを作成しました',
        steps: 'ルート詳細',
        fit: 'ルート全体を表示',
        fly: 'このルートを空中プレビュー',
        same: '出発地と目的地が同じ場所です',
        sameBody: '別の目的地を選ぶか、別のコースから出発してください。',
        blocked: '「{{filter}}」では到達できません',
        blockedBody: '「{{other}}」に変更するとルートがあります。',
        useFilter: '{{filter}}に変更',
        none: '滑走できるルートが見つかりません',
        noneBody: 'コースは下りのみ滑走可能です。上りはリフトをご利用ください。',
        reverse: '逆ルートにする',
        changeTo: '目的地を変更',
        walk: '徒歩移動',
        walkNote: 'オレンジ色は推定の徒歩接続区間です。現地の案内に従ってください',
      },
      pick: {
        from: '出発地を選択',
        to: '目的地を選択',
        cancel: 'キャンセル',
        nextTo: '選択後、続けて目的地を選びます',
        other: '{{end}}：{{name}}',
        onMap: '地図から選択',
        onMapHint: '地図上の{{end}}をタップしてください',
        search: 'リフト乗り場やコース名で検索',
        pisteStart: '{{name}} スタート',
        pisteEnd: '{{name}} ゴール',
        liftBottom: '{{name}} 山麓駅',
        liftTop: '{{name}} 山頂駅',
        samePlace: '{{end}}と同じ場所',
      },
      list: {
        searchPistes: 'コース名で検索',
        searchLifts: 'リフト名で検索',
        allRegions: 'すべてのエリア',
        allLevels: 'すべての難易度',
        allTypes: 'すべてのタイプ',
        empty: '条件に一致する項目がありません',
        drop: '標高差 {{m}} m',
        climb: '上昇 {{m}} m',
        seats: '{{n}} 人乗り',
        rideTime: '約 {{n}} 分',
        liftGroup: {
          chair: 'リフト',
          gondola: 'ゴンドラ・ロープウェイ',
          surface: 'ロープリフト',
          carpet: 'ベルト',
        },
      },
      detail: {
        clear: '選択を解除',
        flyPiste: '空中プレビュー',
        flyLift: '空中プレビュー',
        setFrom: '出発地に設定',
        setTo: '目的地に設定',
        liftFrom: '山麓駅を出発地に設定',
        liftTo: '山頂駅を目的地に設定',
        whole: '全体',
        bottom: '山麓駅',
        top: '山頂駅',
        chair: '搬器',
        cabin: 'ゴンドラ',
        cameras: 'カメラ',
      },
      flight: {
        stop: 'プレビュー終了',
        pause: '一時停止',
        play: '再生',
        progress: 'プレビュー進行状況',
      },
      skiPlanner: {
        openBtn: 'ルート計画',
        convertFromRoute: 'ナビ用に変換',
        convertEmpty: '変換できるルートがありません',
        planningLabel: '計画中',
        pointsUnit: '点',
        titlePlaceholder: 'ルート名',
        collapse: '折りたたむ',
        expand: '展開',
        close: '閉じる',
        modeBrowse: '閲覧',
        modeTap: 'タップ追加',
        modeDraw: '手書き描画',
        modeHintTap: '3D 地形をタップして地点追加（視点操作可）',
        modeHintDraw: '地形をなぞって描画、またはピンをドラッグして調整',
        undo: '元に戻す',
        reverse: '反転',
        clear: 'クリア',
        save: '保存',
        savedRoutes: '保存済み',
        noSavedRoutes: '保存されたルートはありません',
        loadRoute: '読込',
        deleteRoute: '削除',
        importGpx: 'GPX 読込',
        exportGpx: 'GPX 出力',
        startNav: 'ナビ開始',
        stopNav: 'ナビ終了',
        skipWp: 'スキップ',
        elevationTitle: '標高グラフ',
        waypointNamePlaceholder: '地点名',
        waypointNotePlaceholder: 'メモ（任意）',
        emptyWaypoints: '「タップ追加」や「手書き描画」で地点を追加するか、自動ルートから変換してください',
        savedToast: 'ルートを保存しました',
        loadedToast: 'ルートを読み込みました',
        importedToast: 'GPX を読み込みました',
        importErrorToast: 'GPX の解析に失敗しました',
        convertedToast: '自動ルートをナビ用に変換しました',
        gpsUnavailable: 'GPS 位置情報を取得できません',
        offRoute: 'ルートから {{m}} 逸脱',
        arrived: '目的地に到着しました',
        ascent: '上昇',
        descent: '下降',
        eta: '予想',
        remaining: '残り',
      },
    },
    planner: {
      loadingMap: '全国 3D 地形マップを読み込み中…',
      onlineCapsule: 'オンライン地図',
      sidebarShow: '計画パネルを表示',
      sidebarHide: '計画パネルを閉じる',
      untitledRoute: '無題の登山ルート',
      routeTitleAria: 'ルート名',
      save: '保存',
      savedToast: 'ルートを保存しました',
      savedRoutes: '保存済み',
      importGpx: 'GPX 読込',
      exportGpx: 'GPX 出力',
      googleMapsStart: '登山口へナビ',
      addOnClick: 'クリックで追加',
      addOnClickHint: '地図をクリックして経由地を追加。番号ピンはドラッグで移動できます',
      modeTrail: '登山道沿い',
      modeStraight: '直線',
      snapToTrail: '登山道に沿う',
      routePrefLabel: 'ルート優先',
      routePrefDefault: '標準',
      routePrefMountain: '登山道優先',
      routePrefGentle: '緩やか優先',
      overviewTitle: 'サマリー',
      elevationTitle: '標高グラフ',
      notesTitle: 'メモ',
      notesPlaceholder: 'この山行のメモを入力…',
      tapMapToAdd: '地図をタップして経由地を追加',
      tapMapActive: 'タップ追加モード ON',
      gpxFileTitle: 'GPX ファイル',
      startPointTitle: '出発地点',
      navigateBtn: 'ナビ',
      exportBtn: '書き出し',
      importBtn: '読み込み',
      highestPoint: '最高点',
      lowestPoint: '最低点',
      terrainDist: '実距離 (3D)',
      useMyLocation: '現在地',
      undo: '戻す',
      outAndBack: 'ピストン往復',
      loop: '周回に戻す',
      clear: '全消去',
      routingInProgress: '登山道ルートを検索中…',
      routingFallbackNotice: '一部区間で登山道検索に失敗したため、直線＋DEM標高で補完しました',
      summary: {
        distance: '総距離 (3D)',
        ascent: '累積標高差 (+)',
        descent: '累積標高差 (-)',
        eleRange: '標高範囲',
        movingTime: '行動時間',
        totalTime: '休憩込み',
        pace: 'ペース',
        paceOption: '{{pct}}%{{note}}',
        paceSlow: '・ゆっくり',
        paceStandard: '・標準',
        paceFast: '・速い',
      },
      day: {
        title: '{{day}} 日目',
        date: '出発日',
        startTime: '出発時刻',
        sunrise: '日の出',
        sunset: '日の入',
        afterSunset: '⚠ 日の入後の到着予定',
        stats: '{{dist}} km · +{{asc}}m / -{{desc}}m · {{time}}',
      },
      waypoint: {
        emptyTitle: '経由地がまだありません',
        emptyHint: '地図クリック、山名検索、または地図の山頂や山小屋の「+ ルートに追加」で計画を始められます。',
        defaultName: '経由地 {{n}}',
        startName: '出発地',
        returnSuffix: '（復路）',
        arrival: '到着',
        rest: '休憩',
        restNone: 'なし',
        restChip: '休憩 +{{m}}分',
        overnight: '宿泊',
        overnightActive: '宿泊地',
        delete: 'この地点を削除',
        legTrail: '登山道',
        legStraight: '直線',
        legFallback: '直線 (補完)',
        toggleLegMode: 'クリックでこの区間を登山道沿い／直線に切替',
        dragHint: 'ドラッグ移動可',
      },
      search: {
        placeholder: '山頂・スキー場・地名',
        ariaLabel: '地点を検索',
        noResults: '「{{query}}」に一致する地点がありません',
        addPoint: '追加',
        openResort: '3D',
        sourceResort: 'スキー場',
        sourcePeak: '山岳',
        sourceOsm: 'OSM',
      },
      controls: {
        compass: '北を上にする',
        toggle2d: '2D',
        toggle3d: '3D',
        contours: '等高線を表示',
        locate: '現在地へ移動',
        layers: 'レイヤー',
        baseMap: '背景地図',
        overlays: 'オーバーレイ',
        showContours: '等高線',
        showSkiPistes: 'スキーコース',
        showResorts: '81 スキー場・BC',
        showPeaks: '主要名山・登山口',
        showSeasonHeatmap: '今シーズン滑った場所',
        loadAreaPois: 'この辺りの山頂と山小屋を表示',
        loadingAreaPois: '山頂と山小屋を検索中…',
        zoomInToLoadPois: '先に地図を拡大してください',
        baseSatellite: '衛星写真',
        baseWinter: 'MapTiler ウィンター',
        baseGsiStd: '国土地理院 標準',
        baseGsiPale: '国土地理院 淡色',
        baseGsiPhoto: '国土地理院 航空写真',
        baseOsm: 'OpenStreetMap',
        maptilerKeyLabel: 'MapTiler キー（任意）',
        maptilerKeyPlaceholder: 'API キーを入力…',
        maptilerKeySave: '適用',
        maptilerKeyClear: 'クリア',
        maptilerFallbackToast: 'MapTiler が利用できないため、Esri 衛星写真に自動切替しました',
        maptilerUsingEsriHint: '現在 Esri 衛星写真を使用中',
        maptilerActiveHint: 'MapTiler 衛星写真を使用中',
        watch: '下山報告',
        watchActive: '下山報告待ち',
        sos: 'SOS',
      },
      relive: {
        openBtn: '3D フライ動画',
        title: '3D フライリプレイ',
        close: '閉じる',
        engineThree: 'Three.js スキー場 3D',
        engineMapLibre: 'MapLibre 衛星 3D',
        elevation: '標高',
        speed: '速度',
        distance: '距離',
        drop: '標高差',
        maxSpeed: '最高速度',
        maxEle: '最高標高',
        runs: '滑走本数',
        skipLifts: 'リフト早送り',
        colorSpeed: '速度色',
        colorSlope: '斜度色',
        privacyMask: 'プライバシー',
        focusSelf: '自分を追尾',
        focusOverview: '全員表示',
        importGpx: 'GPX 読込',
        introBadge: 'イントロ',
        outroBadge: 'サマリー',
        turnsEstimated: 'ターンはスマホの動きから推定',
        highlightBadge: 'ハイライト',
        summaryTitle: 'ライドまとめ',
        mediaBtn: '写真・動画・BGM',
        addMedia: '+ 写真／動画を追加',
        addBgm: '+ BGM を選択 (MP3/M4A)',
        clearBgm: 'BGM 削除',
        bgmVolume: '音量',
        saveProject: '保存',
        savedProjects: '保存済み',
        noSavedProjects: '保存済みのリプレイはありません',
        projectSavedToast: 'プロジェクトを保存しました',
        anchorPos: '位置',
        trimStart: '開始',
        trimDur: '長さ',
        cutawayBadge: '実写動画',
        photoBadge: '写真',
        deleteItem: '削除',
        loadProject: '開く',
        exportMp4: 'MP4 出力',
        exporting: '出力中',
        cancelExport: '中止',
        includeGpx: 'GPX 同梱',
        exportDoneToast: '動画を書き出しました',
        exportDowngradedToast: '1080p 非対応のため 720p で書き出しました',
        exportErrorToast: '書き出しに失敗しました',
        shareLink: '共有リンク',
        shareCopiedToast: '共有リンクをコピーしました',
        zoomIn: '拡大',
        zoomOut: '縮小',
        resetView: '視点リセット',
        dragHint: 'ドラッグで角度変更・ホイール/ピンチでズーム',
        cinematicOn: 'シネマティック',
        cinematicOff: '固定アングル',
        mediaModeLabel: 'メディア表示',
        mediaModeClassic: 'ポラロイド+全画面',
        mediaModeSpatial: '3D空間ピン',
        mediaModePip: 'ピクチャインピクチャ',
        mediaModeCinematic: 'シネマティック',
        outOfBoundsError: 'GPX 軌跡がこの 3D スキー場の範囲を超えているため再生・ナビできません。「探索」モードをご利用ください。',
      },
      resortPopup: {
        elevation: '標高 {{bot}}–{{top}} m',
        loadingWeather: 'ECMWF 降雪予報を読込中…',
        noWeather: '天気データなし',
        snow24h: '24h 降雪',
        snow14d: '14日合計',
        temp: '気温',
        enter3d: '3D オフラインスキー場へ ▸',
        addToRoute: '+ ルートに追加',
      },
      poiPopup: {
        peak: '山頂',
        hut: '山小屋',
        trailhead: '登山口・道標',
        pass: '峠・鞍部',
        addToRoute: '+ ルートに追加',
      },
      dock: {
        elevationTab: '標高プロフィール',
        weatherTab: 'ルート天気 (ECMWF)',
        collapse: '閉じる',
        expand: '開く',
      },
      elevation: {
        empty: '2 地点以上を追加すると標高プロフィールを表示します',
        distLabel: '{{d}} km',
        eleLabel: '{{e}} m',
        gradeLabel: '勾配 {{g}}%',
        dayLabel: 'D{{d}}',
      },
      weather: {
        title: 'ルート沿いの天気',
        subtitle: '計画時刻ごとの予想地点の天気予報を表示します。',
        empty: '2 地点以上のルートで時間ごとの天気を確認できます',
        fetchBtn: 'ルート沿いの ECMWF 天気を取得',
        refreshBtn: '更新',
        loading: 'Open-Meteo ECMWF から天気を取得中…',
        error: '天気予報を取得できません（オフラインまたはタイムアウト）',
        retry: '再試行',
        outOfRange: '注意：{{days}} 日目は ECMWF 14 日予報の範囲外です。',
        sourceNote: 'ECMWF IFS (Open-Meteo)・時刻と標高で補正・更新 {{time}}',
        colTime: '現地時刻',
        colDist: '距離',
        colEle: '標高',
        colTemp: '気温',
        colPrecip: '降水',
        colSnow: '降雪',
        colDepth: '積雪',
        colWind: '風速',
        colGust: '突風',
        colDir: '風向',
        campBadge: '宿泊',
      },
      modal: {
        close: '閉じる',
        savedTitle: '保存済みルートと設定',
        noSavedRoutes: '保存済みルートはありません。',
        load: '読込',
        delete: '削除',
        waypointsCount: '{{n}} 地点',
        settingsTitle: 'ルーティング詳細設定（任意）',
        orsKeyLabel: 'OpenRouteService API キー',
        orsKeyHint: '未入力の場合はキー不要の BRouter hiking-mountain を使用します。入力すると ORS foot-hiking を優先します。',
        saveKey: 'キーを保存',
        gpxImportError: 'GPX 解析エラー：{{msg}}',
        gpxImportedToast: 'GPX ルートを読み込みました',
        geoError: '現在地を取得できませんでした',
        geoHttpsRequired: 'スマホの GPS 測位には HTTPS 接続が必要です',
        geoPermissionDenied: '位置情報の権限がありません。ブラウザ設定で許可してください',
        geoLocating: 'GPS 信号を取得中…',
        geoTrackingStop: 'GPS 追従を停止しました',
      },
    },
  },

  en: {
    offline: {
      missing: 'Save for offline',
      outdated: 'Update offline map',
      ready: 'Ready offline',
      downloading: 'Downloading',
      failed: 'Failed, try again',
    },
    app: {
      brandAriaLabel: '3D Ski Resort Map Viewer Home',
      navResorts: 'Ski 3D',
      navExplore: 'Explore & Hike Plan',
      navFeatures: 'Features',
      backToList: '← All Resorts',
      backToExplore: '← Back to Japan Map',
      resortSwitcherAria: 'Switch ski resort',
      resortSwitcherPlaceholder: 'Select a resort…',
      languageSwitcherAria: 'Switch language',
    },
    portal: {
      eyebrow: '3D Terrain & Route Explorer',
      title: '3D Ski Resort',
      lead: 'Explore {{count}} major Japanese ski resorts with high-resolution 3D terrain, pistes, lifts, 3D buildings, and forests, organized by prefecture from north to south.',
      summaryAll: '{{prefectures}} Prefectures · {{resorts}} Resorts',
      summarySearching: 'Matching: {{resorts}} Resorts ({{prefectures}} Prefectures)',
      expandAll: 'Expand All',
      collapseAll: 'Collapse All',
      searchPlaceholder: 'Search resort, prefecture, or Japanese name…',
      searchAriaLabel: 'Search ski resorts',
      prefectureCount: '{{count}} resorts',
      cardMeta: 'Open 3D Map →',
      emptyResult: 'No resorts found matching "{{query}}"',
      footerArchive: '3D Ski Resort · Local Offline Archive ({{count}} Resorts)',
      footerSources: 'Data Sources: Geospatial Information Authority of Japan (GSI) · OpenStreetMap (ODbL-1.0) · Ministry of the Environment · Wikidata',
      locateNearest: 'Jump to nearest 3D ski resort',
      locatingNearest: 'Getting your location…',
      locateHttpsRequired: 'Geolocation requires an HTTPS connection',
      locateUnsupported: 'Geolocation is not supported by this browser',
      locatePermissionDenied: 'Location permission denied. Please allow access in browser settings.',
      locateUnavailable: 'Unable to determine your location. Please try again.',
      locateTooFar: 'No ski resorts nearby (over 10 km)',
    },
    weather: {
      ariaLabel: '{{name}} Weather Forecast',
      title: '{{name}} 6-Day Weather & Snow Forecast',
      sub: 'Source: snow-forecast.com (opens external page)',
      elevationAriaLabel: 'Forecast elevation',
      elevations: {
        top: 'Top',
        mid: 'Mid',
        bot: 'Base',
      },
      linkDefault: 'snow-forecast.com',
      linkWithLabel: '{{label}} Forecast',
      windyLink: 'Windy Map',
      ecmwf: {
        sourceNote: 'ECMWF IFS (Open-Meteo) · {{ele}} m · Updated {{time}}',
        cachedTag: 'Cached',
        loading: 'Loading ECMWF forecast…',
        error: 'Unable to load ECMWF forecast (offline or timeout)',
        retry: 'Retry',
        refresh: 'Refresh',
        expand: '14-Day Details',
        collapse: 'Hide Details',
        barExpand: 'Forecast',
        barCollapse: 'Collapse',
        nowTemp: 'Temp',
        wind: 'Wind',
        gust: 'Gust',
        snow24h: '24h Snow',
        snow14d: '14d Snow',
        timeCol: 'Local time',
        tempCol: 'Temp',
        snowCol: 'Snow',
        windCol: 'Wind',
        gustCol: 'Gust',
        dirCol: 'Dir',
        dailyTitle: '14-Day Daily Forecast (select a day for 3-hour breakdown)',
        hourlyTitle: '{{date}} · 3-Hour Breakdown',
      },
    },
    resort3d: {
      join: ' · ',
      metaTitle: '{{name}} 3D Ski Map',
      metaDescription: 'Explore pistes and lifts of {{name}} on real 3D terrain: orbit the mountain, tap runs to check difficulty, and preview routes.',
      title: '{{name}}',
      about: {
        resorts: 'Resort Info',
        covers: 'This 3D map covers',
        controls: 'Controls',
        touch: 'One-finger drag to pan, two fingers to zoom, rotate, or drag up/down to tilt. Tap any piste or lift to inspect its name and difficulty.',
        mouse: 'Drag to pan, right-drag to rotate, scroll to zoom. Click any piste or lift to inspect its name and difficulty.',
        sources: 'Data Sources and Licenses',
        status: 'What is open today comes from the resort websites: ',
      },
      loading: 'Loading 3D Terrain',
      loadingProgress: 'Loaded {{loaded}} / {{total}} MB',
      failed: 'This device cannot render the 3D resort view. Please check the resort info and trail map instead.',
      retry: 'Retry',
      views: 'Views',
      overview: 'Overview',
      close: 'Close',
      piste: 'Piste',
      lift: 'Lift',
      unnamedPiste: 'Unnamed Piste',
      connection: 'Connecting Trail',
      unnamedLift: 'Unnamed Lift',
      unknownLevel: 'Unrated',
      level: {
        beginner: 'Beginner',
        blue: 'Easy (blue)',
        intermediate: 'Intermediate',
        advanced: 'Advanced',
        freeride: 'Off-Piste',
        trail: 'Trail',
        road: 'Road',
      },
      liftType: {
        cable_car: 'Cable Car',
        gondola: 'Gondola',
        mixed_lift: 'Combi Lift',
        chair_lift: 'Chairlift',
        drag_lift: 'Surface Lift',
        t_bar: 'T-Bar',
        j_bar: 'J-Bar',
        platter: 'Platter Lift',
        rope_tow: 'Rope Tow',
        magic_carpet: 'Magic Carpet',
      },
      credits: {
        gsi: 'Terrain: GSI Japan',
        ign: 'Terrain & photos: IGN France',
        moe: 'Vegetation: MOE Japan',
        wikidata: 'Wikidata',
        osm: '© OpenStreetMap contributors',
        overture: 'Places to stay: Overture Maps Foundation and Foursquare',
        canopy: 'Tree heights: Meta and World Resources Institute, imagery by Maxar',
        sentinel: 'Contains modified Copernicus Sentinel data 2023–2025',
      },
      dataNote: 'Terrain, vegetation, and place names come from public datasets; pistes and lifts come from OpenStreetMap. Visuals are reconstructed from data; always follow official resort status.',
      entryTitle: '3D Ski Map',
      entryBody: 'Explore pistes and lifts on real terrain from any angle.',
      entryAction: 'Open 3D Map',
      entryA11y: 'Open {{name}} 3D Ski Map',
      homeAction: 'View {{name}} 3D',
      homeMore: 'More 3D Resorts',
      mark: {
        start: 'Start',
        end: 'End',
      },
      tabs: {
        route: 'Route',
        pistes: 'Pistes',
        lifts: 'Lifts',
        plan: 'Plan',
      },
      tabsA11y: 'Route, Pistes, and Lifts',
      tools: {
        overview: 'Overview',
        views: 'Views',
        layers: 'Layers',
        contours: 'Contours',
        slope: 'Slope Shading',
        slopeLegend: 'Slope Legend',
        analysis: 'Analysis',
        heatmap: 'Heatmap',
        lastLift: 'Last Lift',
        north: 'Face North',
        locate: 'My Location',
        zoomIn: 'Zoom In',
        zoomOut: 'Zoom Out',
        legend: 'Legend',
        fullScreen: 'Full Screen',
        exitFullScreen: 'Exit Full Screen',
      },
      gps: {
        locate: 'Locate my position',
        recenter: 'Re-center on my location',
        stop: 'Stop GPS',
        locating: 'Acquiring GPS signal…',
        activeLabel: 'GPS Active',
        locatedToast: 'Located · Ele {{ele}} m (±{{acc}} m)',
        outOfBounds: 'You are outside this resort map (~{{km}} km away)',
        httpsRequired: 'Mobile GPS requires a secure HTTPS connection',
        permissionDenied: 'Location permission denied. Please allow access in browser settings',
        unavailable: 'Unable to get GPS signal. Check that location services are enabled',
        unsupported: 'GPS geolocation is not supported in this browser',
      },
      conditions: {
        open: 'Open',
        part: 'Partly open',
        soon: 'Opens later',
        closed: 'Closed',
        unknown: 'Status unknown',
        count: '{{open}} of {{all}} open',
        readAt: 'updated {{time}}',
        hours: '{{from}}–{{to}}',
        source: '{{resort}} website',
      },
      layers: {
        contours: 'Contours',
        slope: 'Slope Shading',
        pistes: 'Pistes',
        trails: 'Hiking Trails',
        roads: 'Roads',
        lifts: 'Lifts',
        runNames: 'Run and lift names',
        labels: 'Place names',
        spots: 'Nearby Spots',
        parking: 'Parking',
        lodging: 'Lodging',
        dining: 'Restaurants',
      },
      dock: {
        back: 'Back',
        sos: 'SOS emergency',
        open: 'Open panel',
        collapse: 'Collapse panel',
        tools: 'Tools',
        sections: 'Resort information',
        forecast: 'Forecast',
        lastLift: 'Last lift',
        route: 'Route',
        skiPlan: 'Ski plan',
        analysis: 'Terrain',
        ar: 'AR peaks',
        more: 'More',
        prepareGroup: 'Before you go',
        otherGroup: 'Other tools',
        about: 'About',
        done: 'Done',
        reset: 'Reset',
        temperature: 'Temperature',
        newSnow: '24 h snow',
        left: '{{time}} left',
        leftAbout: '~{{time}} left',
        offlineReady: 'Offline ready',
        forecastCached: 'Forecast from {{time}}',
        terrainGroup: 'Terrain',
        contentGroup: 'On the map',
        analysisGroup: 'Analysis',
        viewsGroup: 'Viewpoints',
        legendOpen: 'Open legend',
        legendClose: 'Close legend',
        grade: { green: 'Green', blue: 'Blue', red: 'Red', black: 'Black' },
        credit: 'Based on 3D Ski Resort Map by Che-An Lee (GPL-3.0).',
        sourceCode: 'Original project',
      },
      terrainLegend: {
        slopeTitle: 'Slope',
        contourLabel: 'Contours 20m / 100m',
      },
      terrainAnalysis: {
        panelTitle: '3D Terrain Analysis',
        reset: 'Reset',
        close: 'Close',
        overlayTitle: 'Terrain Shading',
        modeOff: 'Off',
        modeSlope: 'Slope',
        modeAvalanche: 'Avy 30°+',
        modeAspect: 'Direction',
        modeFlat: 'Flat Spots',
        hintSlope: 'Full-mountain slope angle shading with dimmed trees for clear terrain reading.',
        hintAvalanche: 'Highlights ≥27° avalanche terrain (30–45° prime slab zone) while keeping low-angle snow clear.',
        hintAspect: '8-direction compass aspect (Blue = cold N powder, Yellow/Red = sun-exposed S/W slopes).',
        hintFlat: 'Snowboarder mode: highlights <4° dead-flat zones (cyan) and 4–8° gentle cat tracks (amber).',
        sunTitle: 'Live Sun & Terrain Shadows',
        sunNight: 'After sunset',
        sunPlay: 'Animate sun path',
        sunPause: 'Pause animation',
        sunTimeAria: 'Sun simulation time',
        sunDateAria: 'Sun simulation date',
        sunrise: 'Sunrise',
        sunset: 'Sunset',
        presetSolstice: 'Solstice',
        presetMidwinter: 'Midwinter',
        presetSpring: 'Spring',
        freezeTitle: '0°C Freezing Level (Snowline)',
        freezeSliderAria: 'Freezing level elevation in meters',
        freezeAllFrozen: 'All Frozen (< 0°C Powder)',
        freezeMidMountain: 'Mid-Mountain Snowline',
        freezeAllWarm: 'Above 0°C (Melt / Rain Risk)',
        botLabel: 'Base',
        topLabel: 'Summit',
        ecmwfSynced: 'ECMWF synced',
        applyEcmwf: 'Use ECMWF',
        legendAvalanche: 'Avalanche',
        legendAspect: 'Direction the slope faces',
        legendFlat: 'Flat Spots',
        legendFreeze: '0°C Line',
      },
      seasonHeatmap: {
        panelTitle: '3D Season Heatmap & Wrapped',
        close: 'Close',
        tabHeatmap: 'Heatmap',
        tabBagging: 'Runs skied',
        tabWrapped: 'Wrapped',
        showHeatmap: 'Show 3D Heatmap',
        includeLifts: 'Include Lifts',
        colorModeLabel: 'Color Mode',
        modeDensity: 'Density',
        modeSpeed: 'Speed',
        modeDay: 'By Day',
        importGpx: 'Import GPX / TCX',
        importRelive: 'Import 3D Replay',
        clearAll: 'Clear',
        emptyHint: 'Import multi-day GPX / TCX tracks to build a glowing 3D heatmap, track run completion, and export Season Wrapped.',
        loadDemo: 'Preview 3-Day Demo Trip',
        reliveEmptyHint: 'No saved 3D Replay projects found on this device.',
        importedPrefix: 'Imported',
        deleteActivity: 'Delete activity',
        unitRuns: 'runs',
        unitPistes: 'runs',
        baggingTitle: 'Runs skied at this resort',
        lvlBeginner: 'Green',
        lvlIntermediate: 'Red',
        lvlAdvanced: 'Black',
        filterAll: 'All',
        filterDone: 'Bagged',
        filterTodo: 'Unridden',
        noPistesHint: 'No marked resort pistes in this backcountry zone.',
        seasonLabel: 'Season',
        allSeasons: 'All Seasons',
        statDays: 'Days',
        statVertical: 'Vertical Drop',
        statDistance: 'Distance',
        statRuns: 'Total Runs',
        statTopSpeed: 'Top Speed',
        statResorts: 'Resorts',
        posterEyebrow: 'SEASON WRAPPED',
        posterRatio: 'Poster Ratio',
        exportPoster: 'Export Recap Poster PNG',
        posterDone: 'Recap poster PNG downloaded',
        legendTitle: 'Heat',
        legendSpeed: 'Speed (Green→Red)',
        legendDays: 'activities',
      },
      lastLift: {
        panelTitle: 'Last Lift Return-to-Base',
        close: 'Close',
        noLiftsHint: 'No lifts in this backcountry zone. Use route planner to estimate descent time.',
        statusSafe: 'Plenty of time',
        statusCaution: 'Head back soon',
        statusUrgent: 'Leave now for base!',
        statusMissed: 'Past closing time',
        closingAt: 'Closes',
        closedNow: 'Closed',
        statusSafeEstimate: 'Probably enough time',
        statusTooLate: 'May be too late',
        statusMissedEstimate: 'Probably past closing',
        notRunning: 'Stopped',
        closedMaybe: 'Closed?',
        closingAbout: 'Closes about {{time}}',
        closingAuto: 'Auto',
        closingOfficial: 'Resort website: {{lift}} closes at {{time}} today.',
        closingEstimate: 'No published closing time, so {{time}} is an estimate. Some lifts close earlier: check the signs at the lift.',
        closingChosen: 'This is the time you set.',
        closingEarlier: 'The resort website says {{lift}} closes at {{time}} today, before the time you set.',
        liftStopped: 'The resort website says {{lift}} is not running now. Take another way back.',
        estReturn: 'Est. return',
        buffer: 'Time left',
        pinCountdown: 'Pin countdown on toolbar',
        closingTimeAria: 'Last lift closing time',
        baseLabel: 'Return Base (Parking / Hotel / Gondola)',
        fromLabel: 'Starting Point',
        fromAuto: 'Auto (Nearest GPS / Summit)',
        filterLabel: 'Difficulty Filter',
        filterAny: 'Any',
        filterNoAdv: 'Avoid Black',
        filterBeginner: 'Green Only',
        unitLifts: 'lifts',
        unitPistes: 'runs',
        noRouteHint: 'No return route matches current filter. Try relaxing difficulty or changing start.',
        showRouteBtn: 'Preview 3D Route',
        startNavBtn: 'Start Navigation',
      },
      poi: {
        parking: 'Parking',
        lodging: 'Lodging',
        type: {
          hotel: 'Hotel',
          guest_house: 'Guesthouse',
          hostel: 'Hostel',
          apartment: 'Apartment',
          chalet: 'Chalet',
          motel: 'Motel',
          alpine_hut: 'Mountain Hut',
        },
        nearLift: '~{{metres}} m (straight line) to {{lift}} base',
        free: 'Free',
        paid: 'Paid',
        spaces: '~{{count}} spaces',
        stars: '{{count}}-star',
        rooms: '{{count}} rooms',
        drive: 'Navigate with Google Maps',
        website: 'Official Website',
        googleMaps: 'View on Google Maps',
        parkingNote: 'Location and info from OpenStreetMap. Check on-site for fees and hours.',
        lodgingNote: 'Location and info from OpenStreetMap.',
        lodgingNoteOverture: 'Location and info from Overture Maps. It can be slightly off.',
      },
      team: {
        title: 'Team',
        sharing: '{{count}} sharing location',
        notSharing: 'Not sharing location',
        metres: '{{value}} m away',
        km: '{{value}} km away',
        note: 'You see teammates only while they record. Pausing or stopping hides them.',
        meet: 'Plan a meeting point',
        none: 'You are not in a team yet. Once you are, your teammates and where they are show here.',
        join: 'Create or join a team',
        alone: 'You are the only one in the team.',
        invite: 'Invite friends',
        offMap: '{{name}} is outside this map',
      },
      meet: {
        tool: 'Meet up',
        title: 'Where to meet',
        intro: 'After the place, you choose the time and which teammates to ask.',
        pickOnMap: 'Pick a spot on the map',
        search: 'Search lifts, lodging or restaurants',
        count: '{{count}} places',
        countMore: '{{count}} places, showing {{shown}}. Search to narrow it down',
        none: 'Nothing with that name. You can pick a spot on the map instead',
        tapHint: 'Zoom in and tap where to meet',
        moveHint: 'Tap again to move it',
        namePlaceholder: 'Name of the place (optional)',
        unnamed: 'Spot marked on the map',
        save: 'Use this place',
        chooseHere: 'Meet here',
        bottom: '{{lift}}, bottom station',
        top: '{{lift}}, top station',
      },
      dining: {
        title: 'Restaurants',
        tool: 'Food',
        scope: 'Which places',
        scopes: { ski: 'Lunch on skis', all: 'All places' },
        skiHint: 'Beside a piste or a lift, so you can ski there. Where no hours are listed, check that it opens for lunch.',
        toPiste: 'About {{metres}} m from a piste',
        noon: 'Open at noon',
        all: 'All',
        filter: 'Type of food',
        search: 'Search by name',
        count: '{{count}} places, nearest to a lift first',
        countMore: '{{count}} places, showing the {{shown}} nearest to a lift',
        none: 'No restaurant matches',
        mealJoin: ', ',
        elevation: '{{metres}} m altitude',
        call: 'Call',
        callNumber: 'Call {{tel}}',
        googleMaps: 'Google Maps',
        note: 'Info from {{source}}. It may have changed.',
        noteHours: 'Info from {{source}}. Hours can change with the season, so check before you go.',
        source: {
          osm: 'OpenStreetMap',
          overture: 'Overture Maps',
          both: 'OpenStreetMap and Overture Maps',
        },
        extra: {
          vegetarian: 'Vegetarian options',
          terrace: 'Outdoor seating',
          reserve: 'Booking advised',
          takeaway: 'Takeaway',
        },
        hoursWords: {
          closed: 'closed',
          holidays: 'holidays',
          always: 'Open 24 hours',
          daily: 'Daily',
        },
        meal: {
          local: 'Local',
          french: 'French',
          pizza: 'Pizza',
          italian: 'Italian',
          burger: 'Burgers',
          crepe: 'Crêpes',
          grill: 'Grill & steak',
          seafood: 'Seafood',
          japanese: 'Japanese',
          ramen: 'Ramen',
          soba: 'Soba',
          sushi: 'Sushi',
          yakiniku: 'Yakiniku',
          izakaya: 'Izakaya',
          curry: 'Curry',
          chinese: 'Chinese',
          korean: 'Korean',
          asian: 'Asian',
          western: 'Western',
          mexican: 'Mexican',
          spanish: 'Spanish',
          vegetarian: 'Vegetarian',
          fast_food: 'Fast food & snacks',
          food_court: 'Buffet & food court',
          bakery: 'Bakery',
          dessert: 'Desserts',
          cafe: 'Café',
          bar: 'Bar',
        },
      },
      stay: {
        title: 'My stay',
        tool: 'Stay',
        intro: 'Pick where you stay. The map always marks it, and your way back and daily routes use it.',
        fromTrip: 'Set by your ski trip',
        toLift: '{{metres}} m to {{lift}}',
        show: 'Show',
        remove: 'Remove',
        removed: 'Stay removed',
        pickOnMap: 'Pick a spot on the map',
        search: 'Search by name',
        count: '{{count}} places, nearest to a lift first',
        countMore: '{{count}} places, showing the {{shown}} nearest to a lift',
        none: 'No place with this name. You can pick a spot on the map',
        tapHint: 'Zoom in and tap where you stay',
        moveHint: 'Tap again to move it',
        offMap: 'This is outside the detailed map',
        namePlaceholder: 'Name (optional)',
        save: 'Save',
        cancel: 'Cancel',
        choose: 'Set as my stay',
        chooseForTrip: 'Choose this',
        chosen: 'This is my stay',
        saved: 'Saved as my stay',
        notKept: 'The phone cannot keep it. It goes away when the map closes',
        baseNear: '{{stay}} ({{lift}})',
      },
      spot: {
        title: 'Nearby Spots',
        more: 'Read more on resort page',
        moreA11y: 'Open {{name}} page in a new tab to read about {{title}}',
        closeA11y: 'Close {{title}}',
      },
      panel: {
        fold: 'Collapse panel',
        unfold: 'Expand panel',
        lock: 'Lock panel content',
        unlock: 'Unlock panel',
        locked: 'Panel locked: tapping the map moves the camera without changing content',
        unlocked: 'Panel unlocked',
        about: 'About this 3D Map',
        aboutClose: 'Close info',
      },
      tapHint: 'Select a piste or lift on the map',
      route: {
        title: 'Plan a Route',
        hint: 'Search or pick points on the map',
        from: 'Select start',
        to: 'Select destination',
        swap: 'Swap start and destination',
        clear: 'Clear route',
        filter: 'Difficulty',
        any: 'Any',
        avoidAdvanced: 'Avoid Advanced',
        beginner: 'Beginner Only',
        avoidAdvancedEurope: 'No black runs',
        beginnerEurope: 'Green and blue only',
        recommended: 'Sample Routes',
        back: 'Back to Route',
        card: '~{{minutes}} min · {{distance}}',
        cardNone: 'No route available for this difficulty',
        distance: 'Ski Distance',
        drop: 'Vertical Drop',
        lifts: 'Lifts',
        liftsUnit: '',
        time: 'Est. Time',
        minutesUnit: 'min',
        timeNote: 'Estimated time excludes lift queues and breaks',
        planned: 'Route planned',
        steps: 'Route Steps',
        fit: 'Fit entire route',
        fly: 'Fly-through preview',
        same: 'Start and destination are the same',
        sameBody: 'Choose a different destination or start from another run.',
        blocked: 'Unreachable with "{{filter}}"',
        blockedBody: 'Switch to "{{other}}" to find a route.',
        useFilter: 'Use {{filter}}',
        none: 'No skiable route found',
        noneBody: 'Pistes only go downhill; use lifts to go uphill.',
        reverse: 'Reverse direction',
        changeTo: 'Change destination',
        walk: 'Walk transfer',
        walkNote: 'Orange segments indicate estimated walking transfers; follow on-site signs',
      },
      pick: {
        from: 'Select Start',
        to: 'Select Destination',
        cancel: 'Cancel',
        nextTo: 'You will pick the destination next',
        other: '{{end}}: {{name}}',
        onMap: 'Pick on map',
        onMapHint: 'Tap {{end}} on the map',
        search: 'Search lift stations or pistes',
        pisteStart: '{{name}} Top',
        pisteEnd: '{{name}} Bottom',
        liftBottom: '{{name}} Base Station',
        liftTop: '{{name}} Top Station',
        samePlace: 'Same as {{end}}',
      },
      list: {
        searchPistes: 'Search pistes',
        searchLifts: 'Search lifts',
        allRegions: 'All areas',
        allLevels: 'All levels',
        allTypes: 'All types',
        empty: 'No matching items',
        drop: 'Drop {{m}} m',
        climb: 'Climb {{m}} m',
        seats: '{{n}}-seater',
        rideTime: '~{{n}} min',
        liftGroup: {
          chair: 'Chairlifts',
          gondola: 'Gondolas & Cable Cars',
          surface: 'Surface Lifts',
          carpet: 'Magic Carpets',
        },
      },
      detail: {
        clear: 'Clear selection',
        flyPiste: 'Fly-through',
        flyLift: 'Fly-through',
        setFrom: 'Set as Start',
        setTo: 'Set as Destination',
        liftFrom: 'Set base as Start',
        liftTo: 'Set top as Destination',
        whole: 'Entire lift',
        bottom: 'Base station',
        top: 'Top station',
        chair: 'Chair view',
        cabin: 'Cabin view',
        cameras: 'Cameras',
      },
      flight: {
        stop: 'Stop Preview',
        pause: 'Pause',
        play: 'Resume',
        progress: 'Preview Progress',
      },
      skiPlanner: {
        openBtn: 'Plan Route',
        convertFromRoute: 'Navigate Route',
        convertEmpty: 'No route to convert',
        planningLabel: 'Planning',
        pointsUnit: 'pts',
        titlePlaceholder: 'Route title',
        collapse: 'Collapse',
        expand: 'Expand',
        close: 'Close',
        modeBrowse: 'Browse',
        modeTap: 'Tap Add',
        modeDraw: 'Draw',
        modeHintTap: 'Tap 3D terrain to add waypoints (orbit still enabled)',
        modeHintDraw: 'Stroke across terrain to draw, or drag pins to adjust',
        undo: 'Undo',
        reverse: 'Reverse',
        clear: 'Clear',
        save: 'Save',
        savedRoutes: 'Saved',
        noSavedRoutes: 'No saved routes yet',
        loadRoute: 'Load',
        deleteRoute: 'Delete',
        importGpx: 'Import GPX',
        exportGpx: 'Export GPX',
        startNav: 'Start Nav',
        stopNav: 'Stop Nav',
        skipWp: 'Skip',
        elevationTitle: 'Elevation Profile',
        waypointNamePlaceholder: 'Waypoint name',
        waypointNotePlaceholder: 'Note (optional)',
        emptyWaypoints: 'Switch to Tap Add / Draw, or convert an auto-route to start planning',
        savedToast: 'Route saved',
        loadedToast: 'Route loaded',
        importedToast: 'GPX imported',
        importErrorToast: 'Failed to parse GPX',
        convertedToast: 'Converted auto-route to navigable plan',
        gpsUnavailable: 'GPS location unavailable or permission denied',
        offRoute: 'Off route by {{m}}',
        arrived: 'Arrived at destination',
        ascent: 'Ascent',
        descent: 'Descent',
        eta: 'ETA',
        remaining: 'Left',
      },
    },
    planner: {
      loadingMap: 'Loading Japan 3D Terrain Map…',
      onlineCapsule: 'Online Tiles',
      sidebarShow: 'Show Planner',
      sidebarHide: 'Hide Planner',
      untitledRoute: 'Untitled Hiking Route',
      routeTitleAria: 'Route title',
      save: 'Save',
      savedToast: 'Route saved',
      savedRoutes: 'Saved',
      importGpx: 'Import GPX',
      exportGpx: 'Export GPX',
      googleMapsStart: 'Navigate to Start',
      addOnClick: 'Click to Add',
      addOnClickHint: 'Click anywhere on the map to add waypoints; drag numbered pins to adjust',
      modeTrail: 'Snap to Trail',
      modeStraight: 'Straight',
      snapToTrail: 'Follow trails',
      routePrefLabel: 'Route preference',
      routePrefDefault: 'Default',
      routePrefMountain: 'Mountain trails',
      routePrefGentle: 'Gentler trails',
      overviewTitle: 'Overview',
      elevationTitle: 'Elevation profile',
      notesTitle: 'Notes',
      notesPlaceholder: 'Add notes for this hike…',
      tapMapToAdd: 'Tap the map to add waypoints',
      tapMapActive: 'Tap-to-add mode active',
      gpxFileTitle: 'GPX file',
      startPointTitle: 'Start point',
      navigateBtn: 'Navigate',
      exportBtn: 'Export',
      importBtn: 'Import',
      highestPoint: 'Highest',
      lowestPoint: 'Lowest',
      terrainDist: '3D Distance',
      useMyLocation: 'My Location',
      undo: 'Undo',
      outAndBack: 'Out & Back',
      loop: 'Loop',
      clear: 'Clear All',
      routingInProgress: 'Routing along trails…',
      routingFallbackNotice: 'Trail routing unavailable for some segments; fell back to straight line + DEM elevation',
      summary: {
        distance: '3D Distance',
        ascent: 'Ascent',
        descent: 'Descent',
        eleRange: 'Elevation',
        movingTime: 'Moving',
        totalTime: 'With Rest',
        pace: 'Pace',
        paceOption: '{{pct}}%{{note}}',
        paceSlow: ' · Slow',
        paceStandard: ' · Standard',
        paceFast: ' · Fast',
      },
      day: {
        title: 'Day {{day}}',
        date: 'Date',
        startTime: 'Start',
        sunrise: 'Sunrise',
        sunset: 'Sunset',
        afterSunset: '⚠ ETA after sunset',
        stats: '{{dist}} km · +{{asc}}m / -{{desc}}m · {{time}}',
      },
      waypoint: {
        emptyTitle: 'No waypoints yet',
        emptyHint: 'Click the map, search peaks/trailheads, or tap a peak or hut and "+ Add to Route" to start planning.',
        defaultName: 'Waypoint {{n}}',
        startName: 'Start',
        returnSuffix: ' (Return)',
        arrival: 'ETA',
        rest: 'Rest',
        restNone: 'None',
        restChip: 'Rest +{{m}}m',
        overnight: 'Overnight',
        overnightActive: 'Camp',
        delete: 'Remove waypoint',
        legTrail: 'Trail',
        legStraight: 'Straight',
        legFallback: 'Straight (FB)',
        toggleLegMode: 'Click to toggle trail snap / straight line',
        dragHint: 'Draggable pin',
      },
      search: {
        placeholder: 'Peaks, resorts, places',
        ariaLabel: 'Search places',
        noResults: 'No places found for "{{query}}"',
        addPoint: 'Add',
        openResort: '3D',
        sourceResort: 'Resort',
        sourcePeak: 'Peak',
        sourceOsm: 'OSM',
      },
      controls: {
        compass: 'Reset North',
        toggle2d: '2D',
        toggle3d: '3D',
        contours: 'Show contours',
        locate: 'Locate me',
        layers: 'Layers',
        baseMap: 'Base Map',
        overlays: 'Overlays',
        showContours: 'Contour lines',
        showSkiPistes: 'Ski Pistes',
        showResorts: '81 Ski Resorts & BC',
        showPeaks: 'Major Peaks & Trailheads',
        showSeasonHeatmap: 'Where you skied this season',
        loadAreaPois: 'Show peaks and huts around here',
        loadingAreaPois: 'Looking for peaks and huts…',
        zoomInToLoadPois: 'Zoom in a little first',
        baseSatellite: 'Satellite',
        baseWinter: 'MapTiler Winter',
        baseGsiStd: 'GSI Standard',
        baseGsiPale: 'GSI Pale',
        baseGsiPhoto: 'GSI Aerial Photo',
        baseOsm: 'OpenStreetMap',
        maptilerKeyLabel: 'MapTiler Key (optional)',
        maptilerKeyPlaceholder: 'Paste API key…',
        maptilerKeySave: 'Apply',
        maptilerKeyClear: 'Clear',
        maptilerFallbackToast: 'MapTiler unavailable or no key set; switched to Esri World Imagery',
        maptilerUsingEsriHint: 'Using Esri fallback imagery',
        maptilerActiveHint: 'MapTiler Satellite active',
        watch: 'Safe return',
        watchActive: 'Safe return is on',
        sos: 'SOS',
      },
      relive: {
        openBtn: '3D Replay',
        title: '3D Flythrough Replay',
        close: 'Exit',
        engineThree: 'Three.js Resort 3D',
        engineMapLibre: 'MapLibre Satellite 3D',
        elevation: 'Elevation',
        speed: 'Speed',
        distance: 'Distance',
        drop: 'Vertical',
        maxSpeed: 'Max Speed',
        maxEle: 'Max Ele',
        runs: 'Runs',
        skipLifts: 'Fast-fwd lifts',
        colorSpeed: 'Speed',
        colorSlope: 'Slope',
        privacyMask: 'Privacy',
        focusSelf: 'Follow Me',
        focusOverview: 'Group View',
        importGpx: 'Import GPX',
        introBadge: 'Intro',
        outroBadge: 'Summary',
        turnsEstimated: 'Turns estimated from phone movement',
        highlightBadge: 'Highlight',
        summaryTitle: 'Activity Summary',
        mediaBtn: 'Media & BGM',
        addMedia: '+ Add Photo / Clip',
        addBgm: '+ Pick BGM (MP3/M4A)',
        clearBgm: 'Clear BGM',
        bgmVolume: 'Vol',
        saveProject: 'Save Project',
        savedProjects: 'Saved',
        noSavedProjects: 'No saved replay projects yet',
        projectSavedToast: 'Replay project saved',
        anchorPos: 'Pos',
        trimStart: 'Start',
        trimDur: 'Dur',
        cutawayBadge: 'Cutaway Clip',
        photoBadge: 'Photo',
        deleteItem: 'Del',
        loadProject: 'Load',
        exportMp4: 'Export MP4',
        exporting: 'Exporting',
        cancelExport: 'Cancel',
        includeGpx: 'Include GPX',
        exportDoneToast: 'Video exported successfully',
        exportDowngradedToast: '1080p HW encoder unavailable; exported at 720p',
        exportErrorToast: 'Video export failed',
        shareLink: 'Share Link',
        shareCopiedToast: 'Interactive replay link copied',
        zoomIn: 'Zoom In',
        zoomOut: 'Zoom Out',
        resetView: 'Reset View',
        dragHint: 'Drag to orbit · Scroll/pinch to zoom',
        cinematicOn: 'Cinematic',
        cinematicOff: 'Fixed View',
        mediaModeLabel: 'Media Style',
        mediaModeClassic: 'Polaroid + Full',
        mediaModeSpatial: '3D Spatial Pins',
        mediaModePip: 'PiP Sync',
        mediaModeCinematic: 'Cinematic Focus',
        outOfBoundsError: 'GPX track exceeds this 3D ski resort boundary and cannot be played or navigated here. Use Explore mode instead.',
      },
      resortPopup: {
        elevation: 'Ele {{bot}}–{{top}} m',
        loadingWeather: 'Loading ECMWF snow forecast…',
        noWeather: 'No forecast available',
        snow24h: '24h Snow',
        snow14d: '14d Snow',
        temp: 'Temp',
        enter3d: 'Enter Offline 3D Resort ▸',
        addToRoute: '+ Add to Route',
      },
      poiPopup: {
        peak: 'Peak',
        hut: 'Mountain Hut',
        trailhead: 'Trailhead / Guidepost',
        pass: 'Mountain Pass',
        addToRoute: '+ Add to Route',
      },
      dock: {
        elevationTab: 'Elevation Profile',
        weatherTab: 'Route Weather (ECMWF)',
        collapse: 'Collapse',
        expand: 'Expand',
      },
      elevation: {
        empty: 'Add at least 2 waypoints to view the interactive elevation profile',
        distLabel: '{{d}} km',
        eleLabel: '{{e}} m',
        gradeLabel: 'Grade {{g}}%',
        dayLabel: 'D{{d}}',
      },
      weather: {
        title: 'Weather along route',
        subtitle: 'Hourly forecast at your scheduled position along the route.',
        empty: 'Plan at least 2 waypoints to query hourly route weather',
        fetchBtn: 'Fetch Route ECMWF Weather',
        refreshBtn: 'Refresh',
        loading: 'Fetching hourly forecast from Open-Meteo ECMWF…',
        error: 'Unable to fetch route weather (offline or timeout)',
        retry: 'Retry',
        outOfRange: 'Note: Day {{days}} is beyond the 14-day ECMWF forecast window.',
        sourceNote: 'ECMWF IFS (Open-Meteo) · Time & elevation adjusted · Updated {{time}}',
        colTime: 'Local time',
        colDist: 'Dist',
        colEle: 'Ele',
        colTemp: 'Temp',
        colPrecip: 'Precip',
        colSnow: 'Snow',
        colDepth: 'Depth',
        colWind: 'Wind',
        colGust: 'Gust',
        colDir: 'Dir',
        campBadge: 'Camp',
      },
      modal: {
        close: 'Close',
        savedTitle: 'Saved Routes & Settings',
        noSavedRoutes: 'No saved routes yet.',
        load: 'Load',
        delete: 'Delete',
        waypointsCount: '{{n}} pts',
        settingsTitle: 'Routing Settings (Optional)',
        orsKeyLabel: 'OpenRouteService API Key',
        orsKeyHint: 'When blank, the planner uses keyless BRouter hiking-mountain routing. Enter a key to prefer ORS foot-hiking.',
        saveKey: 'Save Key',
        gpxImportError: 'Failed to parse GPX: {{msg}}',
        gpxImportedToast: 'GPX route imported',
        geoError: 'Unable to retrieve your current location',
        geoHttpsRequired: 'Mobile GPS requires a secure HTTPS connection',
        geoPermissionDenied: 'Location permission denied. Please allow access in browser settings',
        geoLocating: 'Acquiring GPS signal…',
        geoTrackingStop: 'GPS tracking stopped',
      },
    },
  },
};
