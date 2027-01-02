import {
  Fragment,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { BedDouble, Binoculars, CalendarDays, Flame, Mountain, Users } from 'lucide-react';
import { cx } from '../../cx.ts';
import { useFormat, useLocale, useMessages } from '../../i18n.tsx';
import {
  isValidOsmElementId,
  mergePisteMaps,
  pickLocalizedPisteName,
  pisteMapSchema,
} from '../../pisteHelpers.ts';
import { ensureSkiResortBridge, registerBridgeHandlers } from '../../../core/androidBridge.ts';
import { isSkiLunch, loadDining, type DiningScope, type MealType } from '../../../data/dining.ts';
import { loadExtraLodging } from '../../../data/lodging.ts';
import { buildMapNames, loadMapPlaces } from '../../../data/mapPlaces.ts';
import {
  meetPlaces,
  nearestMeetPlace,
  readMeetupFlags,
  subscribeMeetupFlags,
} from '../../../planner/meetups.ts';
import { newCustomStayId, saveMyStay, STAY_NAME_MAX, type Stay } from '../../../planner/myStay.ts';
import { isBackcountryResort } from '../../../data/resortMetadata.ts';
import { getResortShortName } from '../../../data/resortMetadata.ts';
import type { Resort3dMessages, SupportedLocale } from '../../locales.ts';
import {
  SkiResortPlannerMapOverlays,
  SkiResortPlannerTabContent,
  useSkiResortPlanner,
  type ExternalSkiPlanImport,
} from '../SkiResortPlannerOverlay.tsx';
import { TerrainAnalysisPanel, useTerrainAnalysis } from '../TerrainAnalysisPanel.tsx';
import { SeasonHeatmapPanel, useSeasonHeatmap } from '../SeasonHeatmapPanel.tsx';
import { LastLiftPanel, useLastLift } from '../LastLiftPanel.tsx';
import { ResortForecastPanel, useResortForecast } from '../../ResortForecast.tsx';
import '../resort3dView.css';
import '../mapDock.css';
import '../../glass.css';
import { readLayerChoices, rememberLayerChoice } from './layerPrefs.ts';
import { officialStatusPages } from '../../../data/officialStatus.ts';
import { SnowPanel, SnowRow } from './SnowPanel.tsx';
import { SNOW_MESSAGES } from './snowMessages.ts';
import { useResortConditions } from './useResortConditions.ts';
import { DayRouteTab, dayRoutePeek } from './DayRoutePanel.tsx';
import { dayRouteMessages } from './dayRouteMessages.ts';
import { readLegendOff, rememberLegendOff } from './legendPrefs.ts';
import { useDayRoute } from './useDayRoute.ts';
import { SkiedPeek } from './SkiedPeek.tsx';
import { skiedMessages } from './skiedMessages.ts';
import { useSkied } from './useSkied.ts';
import { FlightHud } from './FlightHud.tsx';
import {
  MapBackButton,
  MapButtons,
  MapLegend,
  MapSosButton,
  type PisteShape,
} from './MapControls.tsx';
import {
  DRAWER_HEAD_PX,
  DrawerHome,
  LayersPage,
  MapDrawer,
  forecastCacheLabel,
} from './MapDrawer.tsx';
import {
  EndpointPicker,
  EntryDetailPanel,
  PisteLiftListTab,
  FooterPortalContext,
  PoiCard,
  poiTitle,
  spacedLiftName,
  RouteTab,
  routeFilterLabel,
  SpotCard,
} from './ResortPanels.tsx';
import { MeetPlacePage, meetPlaceName } from './MeetPlacePage.tsx';
import { DiningCard, DiningPage } from './DiningPanel.tsx';
import { MapTeamButton, TeamPage, useTeamSummary } from './TeamPanel.tsx';
import { GroundPickCard, nearestLiftTo, StayPage, useMyStay } from './StayPanel.tsx';
import {
  ROUTE_FILTER_PARAM_MAP,
  SKI3D_LOCALE_MAP,
  entrySelectRef,
  useEntryFormatter,
  type CameraTargetMode,
  type CatalogEntry,
  type EndpointAt,
  type EndpointSide,
  type LayerState,
  BLUE_LEVEL,
  LAYER_ORDER,
  type DrawerPage,
  type MergedRouteStep,
  type PanelTab,
  type PlannedRoute,
  type Resort3dViewProps,
  type ResortPoi,
  type ResortRegion,
  type ResortSpot,
  type RouteFilter,
  type RouteMissingReason,
  type RouteStep,
  type RouteSuggestion,
  type Ski3dViewerHandle,
  type SelectedEndpoint,
  type SheetSnap,
} from './resortViewTypes.ts';

/** Upright phones get the bottom drawer. A phone on its side is narrow too, but far too short for one. */
const MOBILE_MEDIA_QUERY = '(max-width: 560px), (max-width: 760px) and (min-height: 500px)';
/** Below this the drawer starts folded, so the map keeps most of the screen. */
const SHORT_PORTRAIT_PX = 740;
const KANA_PATTERN = /[\u3040-\u30ff]/;

interface RawPisteFeature {
  id: string;
  properties: {
    name: string | null;
    names: Record<string, string>;
    [key: string]: unknown;
  };
  [key: string]: unknown;
}

interface RawPisteMap {
  attribution?: { label?: string };
  fetchedAt: string | null;
  areas: { type: 'FeatureCollection'; features: RawPisteFeature[] };
  pistes: { type: 'FeatureCollection'; features: RawPisteFeature[] };
  lifts: { type: 'FeatureCollection'; features: RawPisteFeature[] };
}

function subscribeMobileQuery(cb: () => void) {
  const mql = window.matchMedia(MOBILE_MEDIA_QUERY);
  mql.addEventListener('change', cb);
  return () => mql.removeEventListener('change', cb);
}

/** Fired by the native app when its top bar moves, e.g. on rotation or when navigation starts. */
const APP_CHROME_EVENT = 'skiresort:chrome';

interface HostChrome {
  /** Lower edge of the app's navigation prompt, 0 without one. */
  top: number;
  /** Height of the app's own bottom panel, safe area included. */
  bottom: number;
  sheetHidden: boolean;
  /** System bars as [top, right, bottom, left], for web views that don't report env(safe-area-inset-*). */
  safe: [number, number, number, number];
}

const NO_HOST_CHROME: HostChrome = { top: 0, bottom: 0, sheetHidden: false, safe: [0, 0, 0, 0] };
const SAFE_SIDES = ['top', 'right', 'bottom', 'left'] as const;

function readHostChrome(): HostChrome {
  if (typeof window === 'undefined') return NO_HOST_CHROME;
  const raw = (window as unknown as { skiResortApp?: Record<string, unknown> }).skiResortApp;
  if (!raw || typeof raw !== 'object' || raw.v !== 2) return NO_HOST_CHROME;
  const px = (value: unknown) =>
    typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 2000 ? value : 0;
  const safe = Array.isArray(raw.safe) ? raw.safe : [];
  return {
    top: px(raw.top),
    bottom: px(raw.bottom),
    sheetHidden: raw.sheet === 'hidden',
    safe: [px(safe[0]), px(safe[1]), px(safe[2]), px(safe[3])],
  };
}

function readSafeArea(probe: HTMLElement | null) {
  if (!probe) return { top: 0, bottom: 0 };
  const style = getComputedStyle(probe);
  return { top: parseFloat(style.paddingTop) || 0, bottom: parseFloat(style.paddingBottom) || 0 };
}

/** Everyone whose data is in a map, for the About tab. */
const MAP_SOURCES: Array<{ id: keyof Resort3dMessages['credits']; url?: string; license?: string }> = [
  { id: 'osm', url: 'https://www.openstreetmap.org/copyright', license: 'ODbL-1.0' },
  { id: 'overture', url: 'https://docs.overturemaps.org/attribution/', license: 'CDLA-Permissive-2.0, Apache-2.0' },
  { id: 'ign', url: 'https://geoservices.ign.fr/', license: 'Etalab-2.0' },
  { id: 'gsi', url: 'https://maps.gsi.go.jp/development/ichiran.html' },
  {
    id: 'canopy',
    url: 'https://registry.opendata.aws/dataforgood-fb-forests/',
    license: 'CC BY 4.0',
  },
  { id: 'sentinel', url: 'https://registry.opendata.aws/sentinel-2-l2a-cogs/' },
  { id: 'moe' },
  { id: 'wikidata', url: 'https://www.wikidata.org/', license: 'CC0' },
];

/** Buttons that float over the map. */
const MAP_BUTTONS = '.mc-back, .mc-sos, .mc-btn, .mc-zoom, .mc-legend-pill, .mc-legend-card';


/** Names show unless this person turned them off in the layers page. */
function supportsWebGL2(): boolean {
  try {
    return Boolean(document.createElement('canvas').getContext('webgl2'));
  } catch {
    return false;
  }
}

async function fetchPisteJson(slug: string): Promise<RawPisteMap | null> {
  const res = await fetch(`/pistes/${encodeURIComponent(slug)}.json`);
  if (!res.ok) return null;
  const parsed = pisteMapSchema.safeParse(await res.json());
  return parsed.success ? (parsed.data as RawPisteMap) : null;
}

function localizePisteMap(
  map: RawPisteMap,
  locale: SupportedLocale,
  engineLocale: string,
): { map: RawPisteMap; aliases: Map<string, string> } {
  const aliases = new Map<string, string>();
  const localizeFeature = (feature: RawPisteFeature): RawPisteFeature => {
    aliases.set(
      feature.id,
      [feature.properties.name ?? '', ...Object.values(feature.properties.names)]
        .join(' ')
        .normalize('NFKC')
        .toLowerCase(),
    );
    const candidate = pickLocalizedPisteName(feature.properties, locale);
    const english = feature.properties.names.en;
    const chosen =
      locale !== 'ja' &&
      candidate === feature.properties.name &&
      candidate &&
      KANA_PATTERN.test(candidate) &&
      english
        ? english
        : candidate;

    return chosen
      ? {
          ...feature,
          properties: {
            ...feature.properties,
            names: { ...feature.properties.names, [engineLocale]: chosen },
          },
        }
      : feature;
  };

  return {
    map: {
      ...map,
      pistes: { ...map.pistes, features: map.pistes.features.map(localizeFeature) },
      lifts: { ...map.lifts, features: map.lifts.features.map(localizeFeature) },
    },
    aliases,
  };
}

function assignRegionsAndAliases(
  entries: CatalogEntry[],
  regions: ResortRegion[],
  aliasMap: Map<string, string>,
): CatalogEntry[] {
  return entries.map((entry) => {
    const aliases = entry.ids.map((id) => aliasMap.get(id) ?? '').join(' ');
    if (regions.length < 2) {
      return { ...entry, region: null, aliases };
    }
    const midLat = (entry.start.lat + entry.end.lat) / 2;
    const midLon = (entry.start.lon + entry.end.lon) / 2;
    let closestRegion = 0;
    let minDistSq = Infinity;

    for (const [idx, region] of regions.entries()) {
      for (const [anchorLat, anchorLon] of region.anchors) {
        const dx = (midLon - anchorLon) * Math.cos((anchorLat * Math.PI) / 180);
        const dy = midLat - anchorLat;
        const distSq = dx * dx + dy * dy;
        if (distSq < minDistSq) {
          minDistSq = distSq;
          closestRegion = idx;
        }
      }
    }
    return { ...entry, region: closestRegion, aliases };
  });
}

function parseRouteQuery(search: URLSearchParams): {
  from: string;
  fromAt: EndpointAt;
  to: string | null;
  toAt: EndpointAt;
  filter: RouteFilter;
} | null {
  const from = search.get('from');
  if (!from || !isValidOsmElementId(from)) return null;

  const fromAt: EndpointAt = search.get('fromEnd') === '1' ? 'end' : 'start';
  const toAt: EndpointAt = search.get('toStart') === '1' ? 'start' : 'end';
  const rawTo = search.get('to');
  const rawLevel = search.get('level');
  const matchedFilter = Object.entries(ROUTE_FILTER_PARAM_MAP).find(
    ([, value]) => value === rawLevel,
  )?.[0] as RouteFilter | undefined;

  const to =
    rawTo && isValidOsmElementId(rawTo) && (rawTo !== from || fromAt !== toAt) ? rawTo : null;

  return {
    from,
    fromAt,
    to,
    toAt,
    filter: matchedFilter ?? 'any',
  };
}

function useToast(): [string | null, (text: string) => void] {
  const [message, setMessage] = useState<string | null>(null);
  const timerRef = useRef<number | undefined>(undefined);

  const show = useCallback((text: string) => {
    window.clearTimeout(timerRef.current);
    setMessage(text);
    timerRef.current = window.setTimeout(() => setMessage(null), 2600);
  }, []);

  useEffect(() => () => window.clearTimeout(timerRef.current), []);
  return [message, show];
}

function getAppHost(): Window['AndroidHost'] | null {
  return typeof window === 'undefined' ? null : (window.AndroidHost ?? null);
}

function callHost(action: (host: NonNullable<Window['AndroidHost']>) => void): void {
  const host = getAppHost();
  if (!host) return;
  try {
    action(host);
  } catch {
    // The app side of the bridge can be gone while the page is closing
  }
}

declare global {
  interface Window {
    __THUMB_READY?: boolean;
    __THUMB_ERROR?: boolean;
  }
}

export function Resort3dViewClean({
  resortId,
  packUrl,
  slugs,
  views,
  poster,
  posterAlt,
  title,
  regions,
  routes,
  exits,
  spots,
  embedded = false,
  replay,
}: Resort3dViewProps) {
  const thumbCapture =
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('thumbCapture') === '1';
  const isBc = isBackcountryResort(resortId ?? '');
  const baseMessages = useMessages('resort3d') as Resort3dMessages;
  const format = useFormat();
  const locale = useLocale();
  const mobile = useSyncExternalStore(
    subscribeMobileQuery,
    () => window.matchMedia(MOBILE_MEDIA_QUERY).matches,
    () => false,
  );

  const [hostChrome, setHostChrome] = useState<HostChrome>(readHostChrome);
  useEffect(() => {
    const read = () => setHostChrome(readHostChrome());
    read();
    window.addEventListener(APP_CHROME_EVENT, read);
    return () => window.removeEventListener(APP_CHROME_EVENT, read);
  }, []);

  const regionNames = useMemo(() => regions.map((r) => r.name), [regions]);
  const rootRef = useRef<HTMLDivElement>(null);
  const canvasHostRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLElement | null>(null);
  const replayBarRef = useRef<HTMLDivElement>(null);

  const [viewer, setViewer] = useState<Ski3dViewerHandle | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [progress, setProgress] = useState<[number, number] | null>(null);
  const [retryCount, setRetryCount] = useState(0);
  const [entries, setEntries] = useState<CatalogEntry[]>([]);
  const hasBlueRuns = useMemo(
    () => entries.some((entry) => entry.kind === 'piste' && entry.level === BLUE_LEVEL),
    [entries],
  );
  // French resorts name runs by colour, so every list and label says green, blue, red, black
  const m = useMemo<Resort3dMessages>(() => {
    if (!hasBlueRuns) return baseMessages;
    const { green, blue, red, black } = baseMessages.dock.grade;
    return {
      ...baseMessages,
      level: {
        ...baseMessages.level,
        beginner: green,
        blue,
        intermediate: red,
        advanced: black,
      },
    };
  }, [baseMessages, hasBlueRuns]);
  const { name: formatEntryName } = useEntryFormatter(m, regionNames);
  const [fullscreen, setFullscreen] = useState(false);

  const [tab, setTab] = useState<PanelTab>('route');
  const [sheet, setSheet] = useState<SheetSnap>(() =>
    typeof window !== 'undefined' &&
    window.matchMedia(MOBILE_MEDIA_QUERY).matches &&
    window.innerHeight < SHORT_PORTRAIT_PX
      ? 'fold'
      : 'summary',
  );
  const [page, setPage] = useState<DrawerPage | null>(null);
  const [drawerHeight, setDrawerHeight] = useState(DRAWER_HEAD_PX);
  const [footerEl, setFooterEl] = useState<HTMLDivElement | null>(null);
  const safeProbeRef = useRef<HTMLDivElement>(null);
  const [safeArea, setSafeArea] = useState({ top: 0, bottom: 0 });

  const defaultLayers = useMemo<LayerState>(
    () => ({
      pistes: true,
      lifts: true,
      trails: isBc,
      roads: isBc,
      labels: !thumbCapture,
      runNames: !thumbCapture,
      parking: false,
      lodging: false,
      dining: !thumbCapture,
      spots: false,
      contours: false,
      slope: false,
    }),
    [isBc, thumbCapture],
  );
  const [layers, setLayers] = useState<LayerState>(() => ({
    ...defaultLayers,
    ...(thumbCapture ? {} : readLayerChoices()),
  }));

  const [legendOff, setLegendOff] = useState<string[]>(() =>
    replay || thumbCapture ? [] : readLegendOff(),
  );
  const toggleLegend = (key: string) => {
    const next = legendOff.includes(key) ? legendOff.filter((k) => k !== key) : [...legendOff, key];
    // First the map: routes are worked out again while this renders
    viewer?.setLegendOff?.(next);
    rememberLegendOff(next);
    setLegendOff(next);
  };

  const [selectedSpot, setSelectedSpot] = useState<ResortSpot | null>(null);
  const [selectedPoi, setSelectedPoi] = useState<ResortPoi | null>(null);
  const [poiCounts, setPoiCounts] = useState({ parking: 0, lodging: 0, dining: 0 });
  const [selectedEntry, setSelectedEntry] = useState<CatalogEntry | null>(null);
  /** Choosing a place: where to stay for this phone, because the app asked for one, or both; or where to meet. */
  const [stayFlow, setStayFlow] = useState<'own' | 'app' | 'appAndOwn' | 'meet' | null>(null);
  /** Looking for a place to eat: a closed card leads back to the list. */
  const [diningFlow, setDiningFlow] = useState(false);
  const [mealFilter, setMealFilter] = useState<MealType | null>(null);
  const [diningScope, setDiningScope] = useState<DiningScope>('ski');
  // Whether this resort has anywhere to have lunch on skis; some have only the town below
  const [skiLunch, setSkiLunch] = useState(false);
  const [skiPlaces, setSkiPlaces] = useState<ResortPoi[]>([]);
  const [groundPick, setGroundPick] = useState<{ place: { lat: number; lon: number } | null; name: string } | null>(null);
  const [cameraMode, setCameraMode] = useState<CameraTargetMode>('whole');

  const [fromPoint, setFromPoint] = useState<SelectedEndpoint | null>(null);
  const [toPoint, setToPoint] = useState<SelectedEndpoint | null>(null);
  const [routeFilter, setRouteFilter] = useState<RouteFilter>('any');
  const [selectedSuggestionId, setSelectedSuggestionId] = useState<string | null>(null);
  const [pickingEnd, setPickingEnd] = useState<EndpointSide | null>(null);
  const [pickerAutoFocus, setPickerAutoFocus] = useState(false);
  const [browseSuggestions, setBrowseSuggestions] = useState(false);
  const [activeStepIndex, setActiveStepIndex] = useState<number | null>(null);
  const [flightState, setFlightState] = useState<{ names: string[]; after: () => void } | null>(
    null,
  );
  const [cameraRefreshSeq, setCameraRefreshSeq] = useState(0);
  const [extPlan, setExtPlan] = useState<ExternalSkiPlanImport | null>(null);
  const extPlanSeqRef = useRef(0);

  const [toastMessage, showToast] = useToast();
  const isReplayMode = Boolean(replay);
  const replayRef = useRef(replay);
  replayRef.current = replay;
  const flightRef = useRef(flightState);
  flightRef.current = flightState;

  const [replayBarHeight, setReplayBarHeight] = useState(0);
  useEffect(() => {
    const el = replayBarRef.current;
    if (!el) return;
    const measure = () => setReplayBarHeight(el.offsetHeight);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [isReplayMode]);

  const entryById = useMemo(() => {
    const map = new Map<string, CatalogEntry>();
    for (const entry of entries) {
      map.set(entry.id, entry);
      for (const id of entry.ids) {
        map.set(id, entry);
      }
    }
    return map;
  }, [entries]);

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.mapPage = fullscreen ? 'bare' : 'on';
    return () => {
      delete root.dataset.mapPage;
    };
  }, [fullscreen]);

  const [desktopHeight, setDesktopHeight] = useState<number | null>(null);
  useEffect(() => {
    const el = rootRef.current;
    if (!el || embedded) return;
    const measure = () => {
      setDesktopHeight(
        Math.max(420, Math.round(window.innerHeight - (el.getBoundingClientRect().top + window.scrollY))),
      );
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(document.body);
    window.addEventListener('resize', measure);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [fullscreen, embedded]);

  const [viewportHeight, setViewportHeight] = useState<number | null>(null);
  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const measure = () => {
      setViewportHeight(el.clientHeight);
      setSafeArea((prev) => {
        const next = readSafeArea(safeProbeRef.current);
        return prev.top === next.top && prev.bottom === next.bottom ? prev : next;
      });
    };
    const observer = new ResizeObserver(measure);
    measure();
    observer.observe(el);
    return () => observer.disconnect();
  }, [hostChrome]);

  // Behind the fully open drawer only a strip of map shows, so stop drawing it and save battery
  const mapCovered = mobile && sheet === 'expand' && !page && !flightState;
  const mapCoveredRef = useRef(mapCovered);
  useEffect(() => {
    mapCoveredRef.current = mapCovered;
    viewer?.setActive(document.visibilityState === 'visible' && !mapCovered);
  }, [viewer, mapCovered]);

  // Load Clean 3D engine and piste GeoJSONs
  useEffect(() => {
    const host = canvasHostRef.current;
    if (!host) return;
    if (!supportsWebGL2()) {
      setStatus('failed');
      replayRef.current?.onFailed();
      return;
    }

    let cancelled = false;
    let instance: Ski3dViewerHandle | null = null;
    setStatus('loading');
    setProgress(null);

    (async () => {
      const result = await Promise.all([
        Promise.all(slugs.map((slug) => fetchPisteJson(slug))),
        import('../../../scene/cleanEngine.ts'),
      ]).catch(() => null);

      if (cancelled) return;
      if (!result) {
        setStatus('failed');
        replayRef.current?.onFailed();
        return;
      }

      const [rawMaps, engineMod] = result;
      const merged = mergePisteMaps(rawMaps.filter((item): item is RawPisteMap => item !== null) as never) as RawPisteMap | null;
      const engineLocale = SKI3D_LOCALE_MAP[locale];
      const localized = merged ? localizePisteMap(merged, locale, engineLocale) : null;
      const pisteMap = localized?.map ?? null;

      instance = (engineMod as { createCleanViewer: (el: HTMLElement) => Ski3dViewerHandle }).createCleanViewer(host);
      let isReady = false;
      let readyInfo: { packVersion?: string; tier?: string } | null = null;

      instance.on('progress', (payload) => {
        const p = payload as { loadedBytes: number; totalBytes: number };
        setProgress([p.loadedBytes, p.totalBytes]);
      });

      instance.on('ready', (payload) => {
        const info = payload as {
          packVersion?: string;
          tier?: string;
          pois?: { parking: number; lodging: number };
        };
        isReady = true;
        readyInfo = { packVersion: info.packVersion, tier: info.tier };
        setPoiCounts({ parking: 0, lodging: 0, dining: 0, ...info.pois });
      });

      instance.on('error', () => {
        if (!isReady) {
          setStatus('failed');
          replayRef.current?.onFailed();
        }
      });

      await instance.load({
        packUrl,
        locale: engineLocale,
        tier: 'auto',
        strings: {
          'credit.gsi': baseMessages.credits.gsi,
          'credit.ign': baseMessages.credits.ign,
          'credit.moe': baseMessages.credits.moe,
          'credit.wikidata': baseMessages.credits.wikidata,
          'credit.osm':
            baseMessages.credits.osm || (pisteMap?.attribution?.label ?? '© OpenStreetMap contributors'),
          'mark.start': baseMessages.mark.start,
          'mark.end': baseMessages.mark.end,
          ...Object.fromEntries(views.map((view) => [`view.${view.id}`, view.label])),
        },
      });

      if (cancelled || !isReady) return;
      if (pisteMap) {
        await instance.setPisteMap(pisteMap);
        if (cancelled) return;
        instance.setLegendOff?.(replayRef.current || thumbCapture ? [] : readLegendOff());
      }

      const catalogEntries = assignRegionsAndAliases(
        instance.runs(),
        regions,
        localized?.aliases ?? new Map(),
      );

      const avgLat =
        catalogEntries.length > 0
          ? catalogEntries.reduce((sum, e) => sum + e.start.lat, 0) / catalogEntries.length
          : 0;
      const avgLon =
        catalogEntries.length > 0
          ? catalogEntries.reduce((sum, e) => sum + e.start.lon, 0) / catalogEntries.length
          : 0;
      const distFromCenter = (pt: { lat: number; lon: number }) =>
        Math.hypot(pt.lat - avgLat, (pt.lon - avgLon) * Math.cos((avgLat * Math.PI) / 180));

      const mapPlaces = await loadMapPlaces(resortId ?? '');
      if (cancelled) return;
      instance.setPlaces({
        places: [
          ...buildMapNames(mapPlaces, regions, locale).map((name) => ({ ...name })),
          ...exits.flatMap((exit) => {
            const lift = catalogEntries.find((entry) => entry.id === exit.lift);
            if (!lift) return [];
            const farEnd =
              distFromCenter(lift.end) > distFromCenter(lift.start) ? lift.end : lift.start;
            return [{ label: exit.to, lat: farEnd.lat, lon: farEnd.lon, exit: true }];
          }),
        ],
      });

      const extraLodging = instance.addLodging?.(await loadExtraLodging(resortId ?? '')) ?? 0;
      if (cancelled) return;
      const dining = instance.addLodging?.(await loadDining(resortId ?? '')) ?? 0;
      if (cancelled) return;
      const eating = (instance.dining?.() ?? []).filter((poi) => poi.dining?.ski !== undefined);
      setSkiPlaces(eating);
      setSkiLunch(eating.some((poi) => isSkiLunch(poi.dining)));
      setPoiCounts((prev) => ({ ...prev, lodging: prev.lodging + extraLodging, dining }));

      setEntries(catalogEntries);

      const initialQuery = replayRef.current
        ? null
        : parseRouteQuery(new URLSearchParams(window.location.search));
      if (initialQuery) {
        const findPoint = (id: string | null, at: EndpointAt): SelectedEndpoint | null => {
          if (!id) return null;
          const entry = catalogEntries.find((e) => e.id === id || e.ids.includes(id));
          return entry ? { entry, at } : null;
        };
        setFromPoint(findPoint(initialQuery.from, initialQuery.fromAt));
        setToPoint(findPoint(initialQuery.to, initialQuery.toAt));
        setRouteFilter(initialQuery.filter);
      }

      setViewer(instance);
      setStatus('ready');
      if (readyInfo) {
        replayRef.current?.onReady(instance, readyInfo);
      }
    })();

    const onVisibilityChange = () => {
      instance?.setActive(document.visibilityState === 'visible' && !mapCoveredRef.current);
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisibilityChange);
      instance?.destroy();
      setViewer(null);
      setFlightState(null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [packUrl, slugs, locale, retryCount]);

  // Android WebView bridge synchronization
  useEffect(() => {
    if (!viewer) return;
    let lastTrack: unknown = undefined;
    let lastNav = '';
    let lastPlanJson = '';
    let lastTeammatesJson = '';
    let lastMultiReplayJson = '';
    let lastInteractionMode = '';
    let isMultiReplayActive = false;

    const unregister = registerBridgeHandlers({
      onReplayCommand(cmd) {
        if (!cmd) return;
        if (isMultiReplayActive) {
          viewer.controlMultiReplay?.(cmd);
          return;
        }
        if (cmd.action === 'play') viewer.play?.();
        else if (cmd.action === 'pause') viewer.pause?.();
        else if (cmd.action === 'seek' && typeof cmd.value === 'number') {
          viewer.seek?.({ t: cmd.value });
        } else if (cmd.action === 'rate' && typeof cmd.value === 'number') {
          viewer.setRate?.({ rate: cmd.value });
        }
      },
      onSkiPlanAction(action) {
        if (action === 'undo') viewer.undoSkiPlan?.();
        else if (action === 'clear') viewer.clearSkiPlan?.();
        else if (action === 'reverse') viewer.reverseSkiPlan?.();
      },
      onPlanInteractionMode(mode) {
        lastInteractionMode = mode;
        viewer.setPlanInteractionMode?.(mode);
      },
    });

    const unsubscribe = ensureSkiResortBridge().subscribe((state) => {
      viewer.setUserLocation?.(state.userLocation);

      const teammatesJson = JSON.stringify(state.teammates ?? []);
      if (teammatesJson !== lastTeammatesJson) {
        lastTeammatesJson = teammatesJson;
        viewer.setTeammates?.(state.teammates ?? []);
      }

      const multiReplayJson = state.multiReplay ? JSON.stringify(state.multiReplay) : '';
      if (multiReplayJson !== lastMultiReplayJson) {
        lastMultiReplayJson = multiReplayJson;
        isMultiReplayActive = Boolean(state.multiReplay);
        if (!embedded) {
          viewer.setMultiReplay?.(state.multiReplay ?? null);
        }
      }

      const interactionMode = state.planInteractionMode ?? (state.drawMode ? 'draw' : 'browse');
      if (interactionMode !== lastInteractionMode) {
        lastInteractionMode = interactionMode;
        if (viewer.setPlanInteractionMode) {
          viewer.setPlanInteractionMode(interactionMode);
        } else {
          viewer.setDrawMode?.(interactionMode === 'draw');
        }
      }

      const planJson = JSON.stringify(state.skiPlanWaypoints ?? []);
      if (planJson !== lastPlanJson) {
        lastPlanJson = planJson;
        viewer.setSkiPlanWaypoints?.(state.skiPlanWaypoints ?? []);
      }

      const navJson = state.navigationRoute ? JSON.stringify(state.navigationRoute) : '';
      if (navJson !== lastNav) {
        lastNav = navJson;
        viewer.setNavigationRoute?.(state.navigationRoute ?? null);
      }

      if (state.replayTrack !== lastTrack) {
        lastTrack = state.replayTrack;
        if (!embedded && viewer.setTrack) {
          try {
            viewer.setTrack(state.replayTrack ?? null);
            if (state.replayTrack?.points?.[0]) {
              viewer.seek?.({ t: state.replayTrack.points[0][0] });
            }
          } catch (err) {
            console.warn('setTrack failed', err);
          }
        }
      }
    });

    return () => {
      unsubscribe();
      unregister();
    };
  }, [viewer, embedded]);

  // Listen for external focus-location events (e.g. WatchOverlayBanner)
  useEffect(() => {
    if (!viewer) return;
    const onFocus = (event: Event) => {
      const detail = (event as CustomEvent<{ lat?: number; lon?: number }>).detail;
      if (detail && typeof detail.lat === 'number' && typeof detail.lon === 'number') {
        try {
          viewer.focusUserLocation?.({ lat: detail.lat, lon: detail.lon });
        } catch {
          // Ignore focus error
        }
      }
    };
    window.addEventListener('ski3d:focus-location', onFocus);
    return () => window.removeEventListener('ski3d:focus-location', onFocus);
  }, [viewer]);

  const drawerVisible = !isReplayMode && !flightState && !groundPick && !thumbCapture && !hostChrome.sheetHidden;
  const sideOffset = mobile || !drawerVisible ? 0 : 1;

  // Keep the focused part of the map clear of the drawer, the side card and the replay bar
  useEffect(() => {
    if (!viewer) return;
    const panelEl = panelRef.current;
    const apply = () => {
      const bottom = isReplayMode
        ? replayBarHeight
        : Math.max(hostChrome.bottom, mobile && drawerVisible ? drawerHeight : 0);
      const left = sideOffset && panelEl ? panelEl.offsetLeft + panelEl.offsetWidth : 0;
      viewer.setInsets({
        left: flightState ? 0 : left,
        bottom: flightState ? 0 : bottom,
        top: Math.max(hostChrome.top, embedded ? safeArea.top + 56 : 0),
        still: false,
      });
    };
    apply();
    if (!panelEl || mobile) return;
    const observer = new ResizeObserver(apply);
    observer.observe(panelEl);
    return () => observer.disconnect();
  }, [
    viewer,
    mobile,
    drawerVisible,
    sideOffset,
    flightState,
    drawerHeight,
    isReplayMode,
    replayBarHeight,
    hostChrome,
    embedded,
    safeArea.top,
  ]);

  const statusBarBottom = Math.max(hostChrome.top, safeArea.top);
  useEffect(() => {
    viewer?.setNameCovers?.(() => {
      const root = rootRef.current;
      const map = root?.querySelector('.ski3d-labels')?.getBoundingClientRect();
      if (!root || !map) return [];
      const covers = [...root.querySelectorAll(MAP_BUTTONS)]
        .map((el) => el.getBoundingClientRect())
        .filter((box) => box.width > 0 && box.height > 0)
        .map((box) => ({
          left: box.left - map.left - 4,
          top: box.top - map.top,
          right: box.right - map.left + 4,
          bottom: box.bottom - map.top,
        }));
      if (statusBarBottom > 0) {
        covers.push({ left: 0, top: 0, right: map.width, bottom: statusBarBottom });
      }
      return covers;
    });
  }, [viewer, statusBarBottom]);

  const computeRoute = useCallback(
    (
      from: SelectedEndpoint,
      to: SelectedEndpoint,
      filter: RouteFilter,
      viaOpts?: { via?: string[] },
    ): PlannedRoute | null => {
      const res = viewer?.planRoute(from.entry.id, to.entry.id, {
        filter,
        fromAt: from.at,
        toAt: to.at,
        ride: Boolean(viaOpts),
        via: viaOpts?.via,
      });
      return res && 'steps' in res && Array.isArray(res.steps) ? res : null;
    },
    // The legend changes what the viewer plans with
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [viewer, legendOff],
  );

  const isSameEndpoint = (a: SelectedEndpoint | null, b: SelectedEndpoint | null) =>
    Boolean(a && b && a.entry.id === b.entry.id && a.at === b.at);

  const suggestions = useMemo<RouteSuggestion[]>(
    () =>
      routes.flatMap((def) => {
        const fromEntry = entryById.get(def.from);
        const toEntry = entryById.get(def.to);
        if (!fromEntry || !toEntry) return [];
        const from: SelectedEndpoint = { entry: fromEntry, at: 'start' };
        const to: SelectedEndpoint = { entry: toEntry, at: 'end' };
        return [
          {
            id: def.id,
            name: def.name,
            from,
            to,
            route: computeRoute(from, to, 'any', { via: def.via }),
            image: def.image,
          },
        ];
      }),
    [routes, entryById, computeRoute],
  );

  const activeSuggestion =
    suggestions.find(
      (s) =>
        s.id === selectedSuggestionId &&
        routeFilter === 'any' &&
        isSameEndpoint(s.from, fromPoint) &&
        isSameEndpoint(s.to, toPoint),
    ) ?? null;

  const activeRoute = useMemo<PlannedRoute | null>(() => {
    if (activeSuggestion?.route) return activeSuggestion.route;
    if (fromPoint && toPoint && !isSameEndpoint(fromPoint, toPoint)) {
      return computeRoute(fromPoint, toPoint, routeFilter);
    }
    return null;
  }, [activeSuggestion, computeRoute, fromPoint, toPoint, routeFilter]);

  const missingReason = useMemo<RouteMissingReason | null>(() => {
    if (!fromPoint || !toPoint || activeRoute) return null;
    if (isSameEndpoint(fromPoint, toPoint)) return { kind: 'same' };
    const probe = viewer?.planRoute(fromPoint.entry.id, toPoint.entry.id, {
      fromAt: fromPoint.at,
      toAt: toPoint.at,
    });
    if (probe && 'error' in probe && probe.error === 'SAME_PLACE') {
      return { kind: 'same' };
    }
    const fallbacks: RouteFilter[] =
      routeFilter === 'beginner'
        ? ['avoidAdvanced', 'any']
        : routeFilter === 'avoidAdvanced'
          ? ['any']
          : [];
    const relaxed = fallbacks.find((f) => computeRoute(fromPoint, toPoint, f));
    return relaxed
      ? { kind: 'blocked', other: relaxed }
      : { kind: 'none', reverse: Boolean(computeRoute(toPoint, fromPoint, routeFilter)) };
  }, [computeRoute, viewer, fromPoint, toPoint, routeFilter, activeRoute]);

  const mergedSteps = useMemo<MergedRouteStep[]>(() => {
    if (!activeRoute) return [];
    const groups: MergedRouteStep[] = [];
    let pendingWalk: RouteStep[] = [];
    let pendingMetres = 0;

    for (const step of activeRoute.steps) {
      const entry = step.kind === 'walk' ? null : (entryById.get(step.id ?? '') ?? null);
      const prev = groups.at(-1);
      const isMinorConnector =
        (step.kind === 'walk' && Boolean(step.ski)) ||
        (entry?.kind === 'piste' && !entry.name && !entry.link && step.metres < 400);
      const isWalkAfterLift = step.kind === 'walk' && prev?.entry?.kind === 'lift';

      if (isMinorConnector && prev?.entry && !isWalkAfterLift) {
        prev.metres += step.metres;
        prev.steps.push(step);
        continue;
      }
      if (isMinorConnector) {
        pendingWalk.push(step);
        pendingMetres += step.metres;
        continue;
      }
      if (!entry && prev && pendingWalk.length > 0) {
        prev.metres += pendingMetres;
        prev.steps.push(...pendingWalk);
        pendingWalk = [];
        pendingMetres = 0;
      }
      const sameRunAsPrev =
        entry &&
        prev?.entry &&
        (prev.entry.id === entry.id ||
          (entry.name &&
            prev.entry.kind === entry.kind &&
            prev.entry.name === entry.name &&
            prev.entry.level === entry.level));
      if (sameRunAsPrev && prev) {
        prev.metres += step.metres;
        prev.steps.push(step);
      } else {
        groups.push({ entry, metres: step.metres + pendingMetres, steps: [...pendingWalk, step] });
      }
      pendingWalk = [];
      pendingMetres = 0;
    }

    const last = groups.at(-1);
    if (last && pendingWalk.length > 0) {
      last.metres += pendingMetres;
      last.steps.push(...pendingWalk);
    }
    return groups;
  }, [activeRoute, entryById]);

  const startFlight = (steps: unknown[], names: string[], after: () => void) => {
    if (!viewer || steps.length === 0) return;
    setFlightState({ names, after });
    viewer.setPlan({ steps });
    viewer.flyPlan({ speed: 1 });
  };

  const conditions = useResortConditions(resortId, viewer, entries, !thumbCapture && !isReplayMode);
  const dayMessages = dayRouteMessages(locale);
  const skiedText = skiedMessages(locale);
  const skied = useSkied({
    viewer,
    entries,
    entryById,
    m: skiedText,
    entryName: formatEntryName,
    onToast: showToast,
    onChanged: (added) => callHost((host) => host.onSkiedChanged?.(JSON.stringify(added))),
    onClosed: () => callHost((host) => host.onSkiedClosed?.()),
  });
  const openSkied = (json: string) => {
    if (!skied.open(json)) return;
    setPage(null);
    setSelectedEntry(null);
    setSelectedPoi(null);
    setSelectedSpot(null);
    setPickingEnd(null);
    setSheet('summary');
  };
  const openSkiedRef = useRef(openSkied);
  openSkiedRef.current = openSkied;
  const mapFree = !selectedEntry && !pickingEnd && !flightState && !skied.shown;
  const showDay = () => {
    skied.dismiss();
    setPage(null);
    setTab('day');
    setSelectedEntry(null);
    setPickingEnd(null);
    setSheet('summary');
  };
  const runName = (id: string) => entryById.get(id)?.name ?? '';
  const day = useDayRoute({
    viewer,
    resortId: resortId || slugs[0] || 'resort',
    entries,
    entryById,
    enabled: !isReplayMode && !thumbCapture,
    front: mapFree && tab === 'day',
    quiet: mapFree && !fromPoint && !toPoint && tab !== 'plan',
    legendOff,
    conditions: conditions.byId,
    m: dayMessages,
    entryName: formatEntryName,
    onToast: showToast,
    onFly: (steps, names) => {
      setSheet('summary');
      startFlight(steps, names, () => {});
    },
    onShow: showDay,
  });
  const dayRef = useRef(day);
  dayRef.current = day;
  useEffect(() => {
    if (!viewer) return;
    return registerBridgeHandlers({
      openDayRoute: () => dayRef.current.openLive(),
      openDayPlanner: () => dayRef.current.actions.newRoute(),
      showDayRoute: (json) => dayRef.current.showGuest(json),
      showSkied: (json) => openSkiedRef.current(json),
    });
  }, [viewer]);
  const dayFitRef = useRef('');
  const dayPlan = day.mapPlan;

  // Sync camera/selection/route overlay to viewer
  useEffect(() => {
    if (!viewer || flightState || isReplayMode) return;
    if (selectedEntry) {
      if (cameraMode === 'whole') {
        viewer.select(entrySelectRef(selectedEntry));
      } else {
        viewer.look({ step: entrySelectRef(selectedEntry), at: cameraMode });
      }
      return;
    }
    if (dayPlan) {
      // Only on opening it: the map must not move under a finger that is choosing runs
      const picking = dayPlan.fitKey.startsWith('edit');
      const still = picking || dayFitRef.current === dayPlan.fitKey;
      if (!picking) dayFitRef.current = dayPlan.fitKey;
      viewer.setPlan(dayPlan.steps.length > 0 ? { steps: dayPlan.steps } : null, {
        still,
        whole: true,
        picking,
      });
      return;
    }
    if (tab !== 'plan' && !pickingEnd && activeRoute) {
      const stepGroup = activeStepIndex !== null ? mergedSteps[activeStepIndex] : null;
      viewer.setPlan({ steps: stepGroup ? stepGroup.steps : activeRoute.steps });
      return;
    }
    if (tab !== 'plan' && (fromPoint || toPoint)) {
      const toRef = (pt: SelectedEndpoint | null) =>
        pt ? { step: entrySelectRef(pt.entry), at: pt.at } : null;
      viewer.points({ from: toRef(fromPoint), to: toRef(toPoint) }, true);
      return;
    }
    viewer.setPlan(null);
  }, [
    viewer,
    selectedEntry,
    cameraMode,
    tab,
    pickingEnd,
    fromPoint,
    toPoint,
    activeRoute,
    activeStepIndex,
    mergedSteps,
    flightState,
    isReplayMode,
    cameraRefreshSeq,
    dayPlan,
  ]);

  // Sync route params to URL
  useEffect(() => {
    if (status !== 'ready' || isReplayMode) return;
    const url = new URL(window.location.href);
    for (const key of ['from', 'fromEnd', 'to', 'toStart', 'level']) {
      url.searchParams.delete(key);
    }
    if (fromPoint) {
      url.searchParams.set('from', fromPoint.entry.id);
      if (fromPoint.at === 'end') url.searchParams.set('fromEnd', '1');
      if (toPoint) {
        url.searchParams.set('to', toPoint.entry.id);
        if (toPoint.at === 'start') url.searchParams.set('toStart', '1');
      }
      const filterParam = ROUTE_FILTER_PARAM_MAP[routeFilter];
      if (filterParam) url.searchParams.set('level', filterParam);
    }
    window.history.replaceState(window.history.state, '', url);
  }, [status, fromPoint, toPoint, routeFilter, isReplayMode]);

  const announceRouteRef = useRef(false);
  useEffect(() => {
    if (!announceRouteRef.current || !fromPoint || !toPoint) return;
    announceRouteRef.current = false;
    if (activeRoute) showToast(m.route.planned);
    else if (missingReason?.kind === 'same') showToast(m.route.same);
    else if (missingReason?.kind === 'blocked') {
      showToast(format(m.route.blocked, { filter: routeFilterLabel(m, routeFilter, hasBlueRuns) }));
    } else showToast(m.route.none);
  }, [fromPoint, toPoint, activeRoute, missingReason, routeFilter, hasBlueRuns, m, format, showToast]);

  const endpointLabel = (side: EndpointSide) => m.mark[side === 'from' ? 'start' : 'end'];

  const assignEndpoint = (point: SelectedEndpoint, side: EndpointSide) => {
    const nextFrom = side === 'from' ? point : fromPoint;
    const nextTo = side === 'to' ? point : toPoint;
    setSelectedEntry(null);
    setTab('route');
    setFromPoint(nextFrom);
    setToPoint(nextTo);
    setActiveStepIndex(null);
    setBrowseSuggestions(false);
    if (nextFrom && nextTo) {
      announceRouteRef.current = true;
      setPickingEnd(null);
      setSheet('summary');
    } else {
      const remaining: EndpointSide = nextFrom ? 'to' : 'from';
      setPickingEnd(remaining);
      setPickerAutoFocus(!mobile);
      if (sheet !== 'expand') {
        showToast(format(m.pick.onMapHint, { end: endpointLabel(remaining) }));
      }
    }
  };

  // Viewer event handlers using latest refs
  const onRunSelectedRef = useRef<(id: string | null) => void>(() => {});
  onRunSelectedRef.current = (id) => {
    if (flightState) return;
    setSelectedSpot(null);
    setSelectedPoi(null);
    if (skied.editable) {
      if (id) skied.tap(id);
      else showToast(skiedText.hint);
      return;
    }
    if (day.view === 'edit' && day.onMap) {
      if (id) day.actions.addId(id);
      else showToast(dayMessages.pickHint);
      return;
    }
    const entry = id ? (entryById.get(id) ?? null) : null;
    if (!entry) {
      if (pickingEnd) {
        showToast(format(m.pick.onMapHint, { end: endpointLabel(pickingEnd) }));
      } else {
        showToast(m.tapHint);
        setSelectedEntry(null);
      }
      return;
    }
    if (pickingEnd) {
      assignEndpoint({ entry, at: pickingEnd === 'from' ? 'start' : 'end' }, pickingEnd);
    } else {
      setPickingEnd(null);
      setSelectedEntry(entry);
      setCameraMode('whole');
      setPage(null);
      setTab(entry.kind === 'piste' ? 'pistes' : 'lifts');
      setSheet('summary');
    }
  };

  const onMapMovedRef = useRef(() => {});
  onMapMovedRef.current = () => {
    if (mobile && sheet === 'expand' && !page && !flightState) setSheet('summary');
  };

  const onSpotSelectedRef = useRef<(id: string) => void>(() => {});
  onSpotSelectedRef.current = (id) => {
    if (flightState) return;
    setSelectedPoi(null);
    setSelectedSpot(spots.find((s) => s.id === id) ?? null);
    setPage(null);
  };

  const onPoiSelectedRef = useRef<(poi: ResortPoi) => void>(() => {});
  onPoiSelectedRef.current = (poi) => {
    if (flightState) return;
    setSelectedSpot(null);
    setSelectedPoi(poi);
    setPage(null);
  };

  useEffect(() => {
    viewer?.setPoi({ id: selectedPoi?.id ?? null });
  }, [viewer, selectedPoi]);

  useEffect(() => {
    // Places to stay show while someone picks one, without changing the layer they chose
    viewer?.setLayers({
      ...layers,
      lodging: layers.lodging || stayFlow !== null,
      dining: (layers.dining && stayFlow === null) || diningFlow,
    });
  }, [viewer, layers, stayFlow, diningFlow]);

  useEffect(() => {
    viewer?.setMealFilter?.(diningFlow ? mealFilter : null, diningFlow ? diningScope : 'ski');
  }, [viewer, diningFlow, mealFilter, diningScope]);

  const nearestLiftToPoi = useMemo(
    () => (selectedPoi ? nearestLiftTo(selectedPoi, entries, selectedPoi.kind === 'dining') : null),
    [selectedPoi, entries],
  );

  useEffect(() => {
    viewer?.setSpots({
      spots: spots.map((s) => ({
        id: s.id,
        label: s.title,
        kind: s.kind,
        lat: s.lat,
        lon: s.lon,
      })),
      selected: selectedSpot?.id ?? null,
    });
  }, [viewer, spots, selectedSpot]);

  useEffect(() => {
    if (!viewer) return;
    const unsubs = [
      viewer.on('pisteSelected', (e) =>
        onRunSelectedRef.current((e as { id?: string } | null)?.id ?? null),
      ),
      viewer.on('liftSelected', (e) =>
        onRunSelectedRef.current((e as { id?: string } | null)?.id ?? null),
      ),
      viewer.on('moved', () => onMapMovedRef.current()),
      viewer.on('spotSelected', (e) => {
        const id = (e as { id?: string } | null)?.id;
        if (id) onSpotSelectedRef.current(id);
      }),
      viewer.on('poiSelected', (e) => {
        if (e) onPoiSelectedRef.current(e as ResortPoi);
      }),
      viewer.on('groundPicked', (e) => {
        const place = e as { lat: number; lon: number } | null;
        if (place) setGroundPick((prev) => prev && { ...prev, place });
        else showToast(m.stay.offMap);
      }),
      viewer.on('meetupSelected', (e) => {
        const id = (e as { id?: string } | null)?.id;
        if (id) callHost((host) => host.onMeetupTapped?.(id));
      }),
      viewer.on('ended', () => {
        const currentFlight = flightRef.current;
        setFlightState(null);
        currentFlight?.after();
        setCameraRefreshSeq((n) => n + 1);
      }),
    ];
    return () => {
      for (const unsub of unsubs) unsub();
    };
  }, [viewer]);

  const effectiveResortId = resortId || slugs[0] || 'resort';
  const forecast = useResortForecast(effectiveResortId, packUrl);
  const myStay = useMyStay(effectiveResortId);
  const team = useTeamSummary();

  const openTab = (next: PanelTab) => {
    setPage(null);
    setTab(next);
    setSelectedEntry(null);
    setPickingEnd(null);
    setBrowseSuggestions(false);
    setSheet('expand');
  };

  const skiPlanner = useSkiResortPlanner({
    enabled: !embedded && !isReplayMode,
    resortId: effectiveResortId,
    resortName: title,
    viewer: viewer as never,
    m: m.skiPlanner,
    externalImport: extPlan,
    onClearExternalImport: () => setExtPlan(null),
    onToast: showToast,
    onNavStarted: () => {
      setSheet('fold');
    },
  });

  const terrainAnalysis = useTerrainAnalysis({
    resortId: effectiveResortId,
    packUrl,
    viewer: viewer as never,
    slopeLayerOn: layers.slope,
    onSyncSlopeLayer: (on) => {
      if (layers.slope !== on) rememberLayerChoice('slope', on);
      setLayers((prev) => (prev.slope === on ? prev : { ...prev, slope: on }));
    },
  });

  const seasonHeatmap = useSeasonHeatmap({
    resortId: effectiveResortId,
    resortName: title,
    viewer: viewer as never,
    ready: status === 'ready' && Boolean(viewer),
  });

  const convertToPlan = (planTitle: string, waypoints: unknown[]) => {
    if (embedded) {
      const json = JSON.stringify(waypoints);
      callHost((host) => {
        if (host.onSkiPlanImported) host.onSkiPlanImported(planTitle, json);
        else host.onSkiPlanChanged?.(json);
      });
      setSheet('fold');
      return;
    }
    extPlanSeqRef.current += 1;
    setExtPlan({ seq: extPlanSeqRef.current, title: planTitle, waypoints: waypoints as never });
    openTab('plan');
  };

  const lastLift = useLastLift({
    resortId: effectiveResortId,
    resortName: title,
    viewer: viewer as never,
    ready: status === 'ready' && Boolean(viewer),
    stay: myStay.stay,
    hours: conditions.byId,
    onConvertToNavigation: (planTitle, steps) => {
      const waypoints = viewer?.exportPlanWaypoints?.(steps);
      if (!waypoints || waypoints.length < 2) return;
      convertToPlan(planTitle, waypoints);
    },
  });

  const ready = status === 'ready' && Boolean(viewer);

  const places = useMemo(
    () =>
      stayFlow === 'meet'
        ? meetPlaces(entries, [...(viewer?.lodging?.() ?? []), ...(viewer?.dining?.() ?? [])], (poi) => poiTitle(poi, locale))
        : [],
    [stayFlow, entries, viewer, locale],
  );
  const meetName = (spot: { lat: number; lon: number }) => {
    const near = nearestMeetPlace(spot, places);
    return near && meetPlaceName(near, m, locale, format);
  };

  const flowPage = stayFlow === 'meet' ? 'meet' : 'stay';
  // What gets picked from a list shows as a card on the map, which a fully open drawer would cover
  const uncoverMap = () => {
    if (mobile && sheet === 'expand') setSheet('summary');
  };
  const openStay = (flow: 'own' | 'app' | 'appAndOwn' | 'meet') => {
    uncoverMap();
    if (day.view === 'edit') day.actions.cancelEdit();
    setSelectedEntry(null);
    setSelectedSpot(null);
    setSelectedPoi(null);
    setPickingEnd(null);
    setGroundPick(null);
    setStayFlow(flow);
    setPage(flow === 'meet' ? 'meet' : 'stay');
  };
  const stayForApp = stayFlow === 'app' || stayFlow === 'appAndOwn';
  const endStay = (picked: Stay | null) => {
    if (stayForApp) callHost((host) => host.onStayPicked?.(picked ? JSON.stringify(picked) : ''));
    if (stayFlow === 'meet') {
      const place = picked && { name: picked.name, lat: picked.lat, lon: picked.lon };
      callHost((host) => host.onMeetupPicked?.(place ? JSON.stringify(place) : ''));
    }
    setStayFlow(null);
    setGroundPick(null);
    setSelectedPoi(null);
    setPage(null);
  };
  const chooseStay = (stay: Stay) => {
    if (stayFlow === 'meet') {
      endStay({ ...stay, name: stay.name.trim().slice(0, STAY_NAME_MAX) || meetName(stay) || m.meet.unnamed });
      return;
    }
    const picked = { ...stay, name: stay.name.trim().slice(0, STAY_NAME_MAX) || m.stay.title };
    if (stayFlow !== 'app') showToast(saveMyStay(effectiveResortId, picked) ? m.stay.saved : m.stay.notKept);
    endStay(picked);
  };
  // Opening something else on the map ends the choice; the app must hear about that
  const stayAbandoned = stayFlow !== null && page !== flowPage && !selectedPoi && !groundPick;
  useEffect(() => {
    if (stayAbandoned) endStay(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stayAbandoned]);

  const openDining = () => {
    uncoverMap();
    setSelectedEntry(null);
    setSelectedSpot(null);
    setSelectedPoi(null);
    setPickingEnd(null);
    setMealFilter(null);
    setDiningScope(skiLunch ? 'ski' : 'all');
    setDiningFlow(true);
    setPage('dining');
  };
  // Closing the list, or opening something else on the map, goes back to the places for lunch on skis
  const diningDone = diningFlow && page !== 'dining' && selectedPoi?.kind !== 'dining';
  useEffect(() => {
    if (diningDone) setDiningFlow(false);
  }, [diningDone]);

  const openStayRef = useRef(openStay);
  openStayRef.current = openStay;
  useEffect(() => {
    if (!ready) return;
    return registerBridgeHandlers({
      pickStay: (save) => openStayRef.current(save ? 'appAndOwn' : 'app'),
      pickMeetup: () => openStayRef.current('meet'),
      showPlace: (place) => {
        setSheet('fold');
        viewer?.focusPlace?.(place);
      },
    });
  }, [ready, viewer]);

  // Tells the app where this person stays, now and after every change
  const ownStayJson = JSON.stringify(myStay.own);
  useEffect(() => {
    if (ready) callHost((host) => host.onStayChanged?.(effectiveResortId, ownStayJson === 'null' ? '' : ownStayJson));
  }, [ready, effectiveResortId, ownStayJson]);

  useEffect(() => {
    viewer?.setGroundPick?.(Boolean(groundPick));
  }, [viewer, groundPick]);

  const flags = useSyncExternalStore(subscribeMeetupFlags, readMeetupFlags, readMeetupFlags);
  const meetDraft = stayFlow === 'meet' ? groundPick?.place : null;
  const meetDraftName = groundPick?.name.trim() || (meetDraft && meetName(meetDraft)) || m.meet.unnamed;
  useEffect(() => {
    if (!ready) return;
    viewer?.setMeetups?.(meetDraft ? [...flags, { id: 'draft', ...meetDraft, label: meetDraftName }] : flags);
  }, [viewer, ready, flags, meetDraft, meetDraftName]);

  useEffect(() => {
    const { stay, friends } = myStay;
    const draft = stayFlow === 'meet' ? null : groundPick?.place;
    viewer?.setStays?.([
      ...friends.map((s) => ({ ...s, label: s.who ?? s.name })),
      ...(draft
        ? [{ id: 'draft', ...draft, label: groundPick!.name.trim() || m.stay.title, mine: true }]
        : stay
          ? [{ ...stay, label: stay.name, mine: true }]
          : []),
    ]);
  }, [viewer, myStay, stayFlow, groundPick, m]);
  const formatMb = (bytes: number) => (bytes / 1e6).toFixed(1);

  useEffect(() => {
    if (!thumbCapture) return;
    window.__THUMB_READY = false;
    window.__THUMB_ERROR = false;
    if (status === 'failed') {
      window.__THUMB_ERROR = true;
      return;
    }
    if (!ready) return;
    let cancelled = false;
    let timeoutId = 0;
    let raf2 = 0;
    const raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => {
        timeoutId = window.setTimeout(() => {
          if (!cancelled) window.__THUMB_READY = true;
        }, 900);
      });
    });
    return () => {
      cancelled = true;
      cancelAnimationFrame(raf1);
      cancelAnimationFrame(raf2);
      clearTimeout(timeoutId);
    };
  }, [thumbCapture, ready, status]);

  const routeTab = (compact: boolean) => (
    <RouteTab
      m={m}
      mobile={mobile}
      regions={regionNames}
      from={fromPoint}
      to={toPoint}
      filter={routeFilter}
      route={activeRoute}
      missing={missingReason}
      steps={mergedSteps}
      activeStep={activeStepIndex}
      suggestions={suggestions}
      browse={browseSuggestions}
      compact={compact}
      hasBlueRuns={hasBlueRuns}
      onPick={(side) => {
        openTab('route');
        setPickingEnd(side);
        setPickerAutoFocus(!mobile);
      }}
      onSwap={() => {
        setFromPoint(toPoint);
        setToPoint(fromPoint);
        setActiveStepIndex(null);
      }}
      onReverse={() => {
        setFromPoint(toPoint);
        setToPoint(fromPoint);
      }}
      onClear={() => {
        setFromPoint(null);
        setToPoint(null);
        setPickingEnd(null);
        setBrowseSuggestions(false);
        setActiveStepIndex(null);
      }}
      onFilter={(next) => {
        setRouteFilter(next);
        setActiveStepIndex(null);
      }}
      onSuggestion={(suggestion) => {
        setSelectedSuggestionId(suggestion.id);
        setFromPoint(suggestion.from);
        setToPoint(suggestion.to);
        setRouteFilter('any');
        setBrowseSuggestions(false);
        setActiveStepIndex(null);
        setPickingEnd(null);
        setSheet('summary');
      }}
      onBrowse={(next) => {
        setBrowseSuggestions(next);
        if (next) setSheet('expand');
      }}
      onStep={(idx) => {
        setActiveStepIndex(idx);
        setCameraRefreshSeq((n) => n + 1);
        if (mobile) setSheet('summary');
      }}
      onFit={() => {
        setActiveStepIndex(null);
        setCameraRefreshSeq((n) => n + 1);
        if (mobile) setSheet('summary');
      }}
      onFly={() => {
        if (!activeRoute) return;
        setActiveStepIndex(null);
        setSheet('summary');
        startFlight(
          activeRoute.steps,
          activeRoute.steps.map((step) => {
            if (step.kind === 'walk') return m.route.walk;
            const entry = entryById.get(step.id ?? '');
            return entry ? formatEntryName(entry) : '';
          }),
          () => {},
        );
      }}
      onConvertToPlan={() => {
        if (!activeRoute || !viewer?.exportPlanWaypoints) return;
        const waypoints = viewer.exportPlanWaypoints(activeRoute.steps);
        if (!waypoints || waypoints.length < 2) {
          showToast(m.skiPlanner?.convertEmpty || '無可轉換路線');
          return;
        }
        convertToPlan(
          fromPoint && toPoint
            ? `${formatEntryName(fromPoint.entry)} → ${formatEntryName(toPoint.entry)}`
            : title,
          waypoints,
        );
        if (embedded) showToast(m.skiPlanner?.convertedToast || '已轉為可導航路線');
      }}
    />
  );


  const entryDetail = selectedEntry && (
    <EntryDetailPanel
      key={selectedEntry.id}
      m={m}
      entry={selectedEntry}
      conditions={conditions}
      statusPages={officialStatusPages(resortId, selectedEntry.start)}
      regions={regionNames}
      camera={cameraMode}
      onCamera={(mode) => {
        setCameraMode(mode);
        setCameraRefreshSeq((n) => n + 1);
      }}
      onFly={() => {
        setSheet('summary');
        startFlight(
          selectedEntry.ids.map((id) => ({ kind: selectedEntry.kind, id, metres: 0 })),
          selectedEntry.ids.map(() => formatEntryName(selectedEntry)),
          () => setCameraMode('whole'),
        );
      }}
      onUse={(side) =>
        assignEndpoint({ entry: selectedEntry, at: side === 'from' ? 'start' : 'end' }, side)
      }
      onClose={() => setSelectedEntry(null)}
    />
  );

  const loadingText = (
    <p role="status" className="r3d-hint-text" style={{ margin: 0, fontSize: 14 }}>
      {m.loading}
      {progress && progress[1] > 0
        ? `${m.join}${format(m.loadingProgress, {
            loaded: formatMb(Math.min(progress[0], progress[1])),
            total: formatMb(progress[1]),
          })}`
        : '…'}
    </p>
  );

  const failedBox = (
    <div role="alert" className="r3d-failed-box">
      <span>{m.failed}</span>
      <button type="button" onClick={() => setRetryCount((n) => n + 1)} className="r3d-retry-btn">
        {m.retry}
      </button>
    </div>
  );

  const tabContent = () => {
    if (tab === 'forecast') {
      return (
        <ResortForecastPanel controller={forecast} resortId={effectiveResortId} resortName={title} />
      );
    }
    if (tab === 'snow') return <SnowPanel sources={conditions.sources ?? null} />;
    if (tab === 'about') {
      const statusPages = officialStatusPages(resortId);
      return (
        <div className="md-about">
          <h3>{m.about.sources}</h3>
          <ul>
            {MAP_SOURCES.map(({ id, url, license }) => (
              <li key={id}>
                {url ? (
                  <a href={url} target="_blank" rel="noopener noreferrer">
                    {m.credits[id]}
                  </a>
                ) : (
                  m.credits[id]
                )}
                {license && ` (${license})`}
              </li>
            ))}
          </ul>
          {statusPages.length > 0 && (
            <p>
              {m.about.status}
              {statusPages.map((page, i) => (
                <Fragment key={page.id}>
                  {i > 0 && ' · '}
                  <a href={page.url} target="_blank" rel="noopener noreferrer">
                    {page.name}
                  </a>
                </Fragment>
              ))}
            </p>
          )}
          <p>{m.dataNote}</p>
          <h3>{m.about.controls}</h3>
          <p>{m.about.touch}</p>
          <p>
            {m.dock.credit}{' '}
            <a
              href="https://github.com/cheanlee0321/3d_ski_resort_map_web"
              target="_blank"
              rel="noopener noreferrer"
            >
              {m.dock.sourceCode}
            </a>
          </p>
        </div>
      );
    }
    if (status === 'failed') return failedBox;
    if (!ready) return loadingText;
    if (tab === 'lastLift') {
      return (
        <LastLiftPanel
          m={m.lastLift}
          stayLabel={
            lastLift.stay && lastLift.stayBase
              ? format(m.stay.baseNear, { stay: lastLift.stay.name, lift: spacedLiftName(lastLift.stayBase.name, locale).trimEnd() })
              : undefined
          }
          controller={{
            ...lastLift,
            open: true,
            previewRouteOnMap: () => {
              lastLift.previewRouteOnMap();
              setSheet('summary');
            },
            startReturnNavigation: () => {
              setSheet('summary');
              lastLift.startReturnNavigation();
            },
          }}
        />
      );
    }
    if (pickingEnd) {
      return (
        <EndpointPicker
          key={pickingEnd}
          m={m}
          end={pickingEnd}
          entries={entries}
          regions={regionNames}
          other={pickingEnd === 'from' ? toPoint : fromPoint}
          autoFocus={pickerAutoFocus}
          onPick={(pt) => assignEndpoint(pt, pickingEnd)}
          onCancel={() => setPickingEnd(null)}
          onMap={() => {
            setSheet('fold');
            showToast(format(m.pick.onMapHint, { end: endpointLabel(pickingEnd) }));
          }}
        />
      );
    }
    if (tab === 'day') {
      return (
        <DayRouteTab
          m={m}
          d={dayMessages}
          day={day}
          nameOf={runName}
          stay={myStay.stay}
          entries={entries}
          places={skiPlaces}
          locale={locale}
          regions={regionNames}
          legendOff={legendOff}
        />
      );
    }
    if (tab === 'plan') {
      return (
        <SkiResortPlannerTabContent
          planner={skiPlanner}
          heatmap={seasonHeatmap}
          heatmapMessages={m.seasonHeatmap}
          heatmapLabel={m.tools.heatmap || '熱力圖'}
          locale={locale}
        />
      );
    }
    if (tab === 'route') return routeTab(false);
    return (
      <>
        {entryDetail}
        <PisteLiftListTab
          key={tab}
          m={m}
          kind={tab === 'pistes' ? 'piste' : 'lift'}
          entries={entries}
          regions={regionNames}
          selected={selectedEntry}
          conditions={conditions}
          statusPages={officialStatusPages(resortId)}
          onSelect={(entry) => {
            setSelectedEntry(entry);
            setCameraMode('whole');
            setSheet('summary');
          }}
        />
      </>
    );
  };

  const appHost = embedded ? getAppHost() : null;
  const openSkiPlan = embedded
    ? appHost?.onOpenSkiPlan && (() => callHost((host) => host.onOpenSkiPlan?.()))
    : () => openTab('plan');

  const planMeetup = appHost?.onMeetupNew ? () => callHost((host) => host.onMeetupNew?.()) : undefined;
  const openTeam = appHost?.onOpenTeam ? () => callHost((host) => host.onOpenTeam?.()) : undefined;

  const peek =
    status === 'failed' ? (
      <div className="md-peek-pad">{failedBox}</div>
    ) : ready && selectedEntry ? (
      // No footer to send the buttons to here: they belong right under the name
      <FooterPortalContext.Provider value={null}>
        <div className="md-peek-pad">{entryDetail}</div>
      </FooterPortalContext.Provider>
    ) : ready && skied.shown ? (
      <SkiedPeek m={skiedText} skied={skied} />
    ) : ready && day.onMap && day.view !== 'list' ? (
      dayRoutePeek({ d: dayMessages, day, nameOf: runName })
    ) : ready && (fromPoint || toPoint) && tab !== 'plan' ? (
      <div className="md-peek-pad is-route">{routeTab(true)}</div>
    ) : (
      <DrawerHome
        m={m}
        ready={ready}
        forecast={forecast}
        lastLift={lastLift}
        moreActive={terrainAnalysis.activeCount > 0}
        snow={conditions.available ? <SnowRow sources={conditions.sources ?? null} onOpen={() => openTab('snow')} /> : null}
        onForecast={() => openTab('forecast')}
        onLastLift={() => openTab('lastLift')}
        onRoute={() => openTab('route')}
        ownRoutes={{
          label: dayMessages.tool,
          onClick: () => {
            openTab('day');
            if (day.routes.length === 0 && !day.live && !day.draft) day.actions.newRoute();
          },
        }}
        onMeet={planMeetup}
        onDining={poiCounts.dining > 0 ? openDining : undefined}
        onMore={() => setPage('more')}
      />
    );

  const applyLayers = (next: LayerState) => {
    for (const key of LAYER_ORDER) {
      if (next[key] !== layers[key]) rememberLayerChoice(key, next[key]);
    }
    setLayers(next);
    if (!next.spots) setSelectedSpot(null);
    if (selectedPoi && !next[selectedPoi.kind]) setSelectedPoi(null);
  };

  const layerAvailable = (key: keyof LayerState) =>
    key === 'spots'
      ? spots.length > 0
      : key === 'dining'
        ? skiLunch
        : key === 'parking' || key === 'lodging'
          ? poiCounts[key] > 0
          : true;
  const layerRow = (key: keyof LayerState) => ({
    kind: 'switch' as const,
    id: key,
    label: m.layers[key],
    on: Boolean(layers[key]),
    onChange: (on: boolean) => applyLayers({ ...layers, [key]: on }),
  });
  const terrainLayers: Array<keyof LayerState> = ['contours', 'slope'];

  const lodging = useMemo(
    () => (page === 'stay' ? (viewer?.lodging?.() ?? []) : []),
    [viewer, page],
  );

  const diningPlaces = useMemo(
    () => (page === 'dining' ? (viewer?.dining?.() ?? []) : []),
    [viewer, page],
  );

  const drawerPage =
    page === 'layers'
      ? {
          id: page,
          title: m.tools.layers,
          content: (
            <LayersPage
              m={m}
              groups={[
                { title: m.dock.terrainGroup, rows: terrainLayers.map(layerRow) },
                {
                  title: m.dock.contentGroup,
                  rows: LAYER_ORDER.filter(
                    (key) => !terrainLayers.includes(key) && layerAvailable(key),
                  ).map(layerRow),
                },
                {
                  title: m.dock.analysisGroup,
                  rows: embedded
                    ? [
                        {
                          kind: 'link' as const,
                          id: 'heatmap',
                          label: m.tools.heatmap,
                          detail:
                            seasonHeatmap.resortActivities.length > 0
                              ? String(seasonHeatmap.resortActivities.length)
                              : undefined,
                          icon: <Flame size={20} aria-hidden />,
                          onClick: () => setPage('heatmap'),
                        },
                      ]
                    : [],
                },
                {
                  title: m.dock.viewsGroup,
                  rows: views.map((view) => ({
                    kind: 'link' as const,
                    id: view.id,
                    label: view.label,
                    onClick: () => viewer?.setCamera({ mode: 'preset', presetId: view.id }),
                  })),
                },
              ]}
            />
          ),
        }
      : page === 'more'
        ? {
            id: page,
            title: m.dock.more,
            content: (
              <LayersPage
                m={m}
                groups={[
                  {
                    title: m.dock.prepareGroup,
                    rows: [
                      ...(openSkiPlan
                        ? [
                            {
                              kind: 'link' as const,
                              id: 'plan',
                              label: m.dock.skiPlan,
                              icon: <CalendarDays size={20} aria-hidden />,
                              onClick: () => {
                                setPage(null);
                                openSkiPlan();
                              },
                            },
                          ]
                        : []),
                      ...(ready
                        ? [
                            {
                              kind: 'link' as const,
                              id: 'stay',
                              label: m.stay.title,
                              icon: <BedDouble size={20} aria-hidden />,
                              detail: myStay.stay?.name,
                              onClick: () => openStay('own'),
                            },
                          ]
                        : []),
                    ],
                  },
                  {
                    title: m.dock.otherGroup,
                    rows: [
                      ...(openTeam && !team.inTeam
                        ? [
                            {
                              kind: 'link' as const,
                              id: 'team',
                              label: m.team.title,
                              icon: <Users size={20} aria-hidden />,
                              onClick: () => setPage('team'),
                            },
                          ]
                        : []),
                      ...(ready
                        ? [
                            {
                              kind: 'link' as const,
                              id: 'analysis',
                              label: m.dock.analysis,
                              icon: <Mountain size={20} aria-hidden />,
                              detail: terrainAnalysis.activeCount > 0 ? String(terrainAnalysis.activeCount) : undefined,
                              onClick: () => setPage('analysis'),
                            },
                          ]
                        : []),
                      ...(appHost?.onOpenAr
                        ? [
                            {
                              kind: 'link' as const,
                              id: 'ar',
                              label: m.dock.ar,
                              icon: <Binoculars size={20} aria-hidden />,
                              onClick: () => callHost((host) => host.onOpenAr?.()),
                            },
                          ]
                        : []),
                    ],
                  },
                ]}
              />
            ),
          }
      : page === 'team'
        ? {
            id: page,
            title: m.team.title,
            content: (
              <TeamPage
                m={m}
                onShow={(mate) => {
                  if (viewer?.isOnMap && !viewer.isOnMap(mate)) {
                    showToast(format(m.team.offMap, { name: mate.name }));
                    return;
                  }
                  setPage(null);
                  setSheet('fold');
                  viewer?.focusPlace?.({ lat: mate.lat, lon: mate.lon });
                }}
                onMeet={planMeetup}
                onOpenTeam={openTeam}
              />
            ),
          }
      : page === 'analysis'
        ? {
            id: page,
            title: m.dock.analysis,
            onReset: terrainAnalysis.activeCount > 0 ? terrainAnalysis.resetAll : undefined,
            content: (
              <TerrainAnalysisPanel
                controller={{ ...terrainAnalysis, open: true }}
                m={m.terrainAnalysis}
              />
            ),
          }
        : page === 'heatmap'
          ? {
              id: page,
              title: m.tools.heatmap,
              content: (
                <SeasonHeatmapPanel
                  controller={{ ...seasonHeatmap, open: true }}
                  m={m.seasonHeatmap}
                  locale={locale}
                />
              ),
            }
          : page === 'stay'
            ? {
                id: page,
                title: m.stay.title,
                content: (
                  <StayPage
                    m={m}
                    locale={locale}
                    state={myStay}
                    picking={stayForApp}
                    lodging={lodging}
                    entries={entries}
                    onShow={(stay) => {
                      endStay(null);
                      viewer?.focusPlace?.(stay);
                    }}
                    onPick={(poi) => {
                      setPage(null);
                      setSelectedPoi(poi);
                      viewer?.focusPlace?.(poi);
                    }}
                    onPickOnMap={() => {
                      setPage(null);
                      setGroundPick({ place: null, name: '' });
                    }}
                    onRemove={() => {
                      saveMyStay(effectiveResortId, null);
                      showToast(m.stay.removed);
                    }}
                  />
                ),
              }
            : page === 'meet'
              ? {
                  id: page,
                  title: m.meet.title,
                  content: (
                    <MeetPlacePage
                      m={m}
                      locale={locale}
                      places={places}
                      onPick={(place, name) => endStay({ id: place.id, name, lat: place.lat, lon: place.lon })}
                      onPickOnMap={() => {
                        setPage(null);
                        setGroundPick({ place: null, name: '' });
                      }}
                    />
                  ),
                }
            : page === 'dining'
              ? {
                  id: page,
                  title: m.dining.title,
                  content: (
                    <DiningPage
                      m={m}
                      locale={locale}
                      places={diningPlaces}
                      entries={entries}
                      filter={mealFilter}
                      onFilter={setMealFilter}
                      scope={diningScope}
                      onScope={
                        skiLunch
                          ? (scope) => {
                              setDiningScope(scope);
                              setMealFilter(null);
                            }
                          : undefined
                      }
                      onPick={(poi) => {
                        setPage(null);
                        setSelectedPoi(poi);
                        viewer?.focusPlace?.(poi);
                      }}
                    />
                  ),
                }
              : null;


  const closePage = () => {
    if (page === 'stay' || page === 'meet') endStay(null);
    else setPage(page === 'heatmap' ? 'layers' : null);
  };
  const closePoi = () => {
    setSelectedPoi(null);
    if (stayFlow) setPage(flowPage);
    else if (diningFlow) setPage('dining');
  };
  const meetHere = (poi: ResortPoi) => ({
    label: m.meet.chooseHere,
    onChoose: () => chooseStay({ ...poi, name: poiTitle(poi, locale) ?? '' }),
  });
  const cancelGroundPick = () => {
    setGroundPick(null);
    setPage(flowPage);
  };

  // The phone's own Back key closes one panel at a time before it leaves the map
  const handleBackRef = useRef<() => boolean>(() => false);
  handleBackRef.current = () => {
    if (flightState) void viewer?.controlFlight({ action: 'stop' });
    else if (page) closePage();
    else if (groundPick) cancelGroundPick();
    else if (pickingEnd) setPickingEnd(null);
    else if (selectedSpot || selectedPoi) {
      setSelectedSpot(null);
      closePoi();
    } else if (sheet === 'expand') setSheet('summary');
    else if (selectedEntry) setSelectedEntry(null);
    else if (skied.shown) skied.close();
    else if (day.onMap && day.back()) return true;
    else return false;
    return true;
  };
  useEffect(() => registerBridgeHandlers({ handleBack: () => handleBackRef.current() }), []);

  const showBack = Boolean(appHost?.onBack) && !thumbCapture;
  const showSos = Boolean(appHost?.onOpenSos) && !thumbCapture;
  useEffect(() => {
    if (!showBack && !showSos) return;
    callHost((host) => host.onChromeReady?.(true));
    return () => callHost((host) => host.onChromeReady?.(false));
  }, [showBack, showSos]);

  // Short name so the title never shrinks; the app's own lists keep the full one
  const shortTitle = getResortShortName(effectiveResortId, locale) ?? title;

  const height = viewportHeight ?? 0;
  const short = !mobile && height > 0 && height < 500;
  const cachedForecast = forecastCacheLabel(m, format, forecast);
  const sideTop = short || showBack ? (short ? 12 : safeArea.top + 4) + 56 : safeArea.top + 14;

  const bottomEdge = isReplayMode
    ? replayBarHeight
    : Math.max(hostChrome.bottom, mobile && drawerVisible ? drawerHeight : Math.max(12, safeArea.bottom) - 10);

  // Too little room between the top and the drawer: the zoom keys go first, then the legend row
  const columnTop = Math.max(safeArea.top + (showSos ? 82 : 16), hostChrome.top + 8);
  const columnSpace = height - bottomEdge - 10 - 48 - 8 - columnTop;
  const teamKey = team.inTeam && !isReplayMode;
  const teamPx = teamKey ? 56 : 0;
  // On its side the phone has the zoom keys below the column, in the corner
  const showZoom = height === 0 || (short ? height >= 360 + teamPx : columnSpace >= (embedded ? 336 : 392) + teamPx);
  const showLegendRow = short || height === 0 || columnSpace >= 224 + teamPx;
  const showMapTools = ready && !flightState && !groundPick && !thumbCapture && Boolean(viewer);
  const cardOpen = Boolean(selectedSpot || selectedPoi);

  const usedLevels = useMemo(() => {
    const used = new Set(
      entries.filter((entry) => entry.kind === 'piste').map((entry) => entry.level),
    );
    const shapes: Array<[number, PisteShape, string]> = [
      [1, 'circle', m.level.beginner],
      [BLUE_LEVEL, 'square', m.level.blue],
      [2, 'triangle', m.level.intermediate],
      [3, 'diamond', m.level.advanced],
    ];
    return shapes
      .filter(([level]) => used.has(level))
      .map(([level, shape, label]) => ({ key: String(level), shape, label }));
  }, [entries, m]);

  const layersBadge = LAYER_ORDER.filter(
    (key) => layerAvailable(key) && layers[key] && !defaultLayers[key],
  ).length;

  const drawerTabs: Array<{ id: PanelTab; label: string }> = [
    ...(conditions.available ? [{ id: 'snow' as const, label: SNOW_MESSAGES[locale].tab }] : []),
    { id: 'forecast', label: m.dock.forecast },
    { id: 'lastLift', label: m.dock.lastLift },
    { id: 'route', label: m.dock.route },
    { id: 'day', label: dayMessages.title },
    { id: 'pistes', label: m.tabs.pistes },
    { id: 'lifts', label: m.tabs.lifts },
    ...(embedded ? [] : [{ id: 'plan' as const, label: m.tabs.plan }]),
    { id: 'about', label: m.dock.about },
  ];

  return (
    <div
      ref={rootRef}
      style={{
        height: embedded || thumbCapture ? '100dvh' : (desktopHeight ?? 'calc(100dvh - 65px)'),
        ['--map-bottom' as string]: `${Math.round(bottomEdge)}px`,
        ['--map-column-top' as string]: `${Math.round(columnTop)}px`,
        ...Object.fromEntries(
          SAFE_SIDES.flatMap((side, i) =>
            hostChrome.safe[i] > 0
              ? [[`--gs-safe-${side}`, `max(env(safe-area-inset-${side}, 0px), ${hostChrome.safe[i]}px)`]]
              : [],
          ),
        ),
      }}
      className={cx(
        'r3d-root',
        mobile ? 'is-portrait' : 'is-wide',
        short && 'is-short',
        (showBack || showSos) && 'has-app-keys',
        height > 0 && height < 390 && 'is-tiny',
        drawerVisible && !mobile && 'has-side-card',
        (!showLegendRow || cardOpen || !showMapTools) && 'hides-info',
      )}
    >
      <div ref={safeProbeRef} aria-hidden="true" className="md-safe-probe" />
      <img src={poster} alt={posterAlt} className={cx('r3d-poster', ready && 'is-hidden')} />
      <div ref={canvasHostRef} className={cx('r3d-canvas-host', !ready && 'is-hidden')} />
      <div aria-hidden="true" className="mc-status-fade" />

      {status === 'loading' && (
        <div aria-hidden="true" data-testid="resort-3d-loading" className="r3d-loading-backdrop">
          <div className="r3d-loading-card">
            <span
              className="loading-spinner"
              style={{
                width: 26,
                height: 26,
                flexBasis: 26,
                borderWidth: 3,
                color: 'var(--r3d-link)',
              }}
            />
            <span className="r3d-loading-title">{m.loading}</span>
            {progress && progress[1] > 0 && (
              <>
                <span className="r3d-loading-track">
                  <span
                    className="r3d-loading-fill"
                    style={{ width: `${Math.min(100, (progress[0] / progress[1]) * 100)}%` }}
                  />
                </span>
                <span className="r3d-loading-meta">
                  {format(m.loadingProgress, {
                    loaded: formatMb(Math.min(progress[0], progress[1])),
                    total: formatMb(progress[1]),
                  })}
                </span>
              </>
            )}
          </div>
        </div>
      )}

      {ready && groundPick && (
        <div className="st-pick-anchor">
          <GroundPickCard
            m={m}
            place={groundPick.place}
            name={groundPick.name}
            text={stayFlow === 'meet' ? { ...m.meet, namePlaceholder: (meetDraft && meetName(meetDraft)) || m.meet.namePlaceholder } : m.stay}
            onName={(name) => setGroundPick((prev) => prev && { ...prev, name })}
            onSave={() => {
              if (groundPick.place) {
                chooseStay({ id: newCustomStayId(), name: groundPick.name, ...groundPick.place });
              }
            }}
            onCancel={cancelGroundPick}
          />
        </div>
      )}

      {showMapTools && viewer && (
        <>
          <MapButtons
            m={m}
            viewer={viewer}
            layersOpen={page === 'layers'}
            layersBadge={layersBadge}
            zoom={showZoom}
            onLayers={() => setPage(page === 'layers' ? null : 'layers')}
            team={
              teamKey && (
                <MapTeamButton
                  m={m}
                  summary={team}
                  open={page === 'team'}
                  onClick={() => setPage(page === 'team' ? null : 'team')}
                />
              )
            }
            onOverview={() => {
              setSelectedEntry(null);
              setActiveStepIndex(null);
              viewer.setCamera({ mode: 'overview' });
            }}
            fullscreen={
              embedded || mobile
                ? undefined
                : { on: fullscreen, toggle: () => setFullscreen(!fullscreen) }
            }
          />
          {showLegendRow && !cardOpen && (
            <MapLegend
              m={m}
              levels={usedLevels}
              layers={layers}
              analysis={terrainAnalysis}
              heatmap={seasonHeatmap}
              off={legendOff}
              onToggle={toggleLegend}
              offNote={dayMessages.legendNote}
            />
          )}
        </>
      )}

      {showMapTools && cardOpen && (
        <div className="r3d-floating-card-anchor">
          {selectedSpot ? (
            <SpotCard
              key={selectedSpot.id}
              m={m}
              spot={selectedSpot}
              multiResort={new Set(spots.map((s) => s.resortName)).size > 1}
              onClose={() => setSelectedSpot(null)}
            />
          ) : (
            selectedPoi &&
            (selectedPoi.dining ? (
              <DiningCard
                key={selectedPoi.id}
                m={m}
                locale={locale}
                poi={{ ...selectedPoi, dining: selectedPoi.dining }}
                nearestLift={nearestLiftToPoi}
                addToRoute={
                  selectedPoi.dining.ski === undefined || isReplayMode || stayFlow === 'meet'
                    ? undefined
                    : {
                        label: day.live && day.view !== 'edit' ? dayMessages.addToToday : dayMessages.addToRoute,
                        onClick: () => {
                          const { id, lat, lon } = selectedPoi;
                          setSelectedPoi(null);
                          setFromPoint(null);
                          setToPoint(null);
                          day.actions.addPlace({ id, lat, lon, name: poiTitle(selectedPoi, locale) ?? m.dining.title });
                        },
                      }
                }
                choose={stayFlow === 'meet' ? meetHere(selectedPoi) : undefined}
                onClose={closePoi}
              />
            ) : (
              <PoiCard
                key={selectedPoi.id}
                m={m}
                locale={locale}
                poi={selectedPoi}
                nearestLift={nearestLiftToPoi}
                stay={
                  stayFlow === 'meet'
                    ? meetHere(selectedPoi)
                    : selectedPoi.kind !== 'lodging'
                    ? null
                    : !stayForApp && myStay.stay?.id === selectedPoi.id
                      ? { label: m.stay.chosen }
                      : !stayForApp && myStay.fromApp
                        ? null
                        : {
                            label: stayForApp ? m.stay.chooseForTrip : m.stay.choose,
                            onChoose: () =>
                              chooseStay({
                                id: selectedPoi.id,
                                name: poiTitle(selectedPoi, locale) ?? '',
                                lat: selectedPoi.lat,
                                lon: selectedPoi.lon,
                              }),
                          }
                }
                onClose={closePoi}
              />
            ))
          )}
        </div>
      )}

      {ready && flightState && viewer && (
        <div
          className="r3d-flight-anchor"
          style={{ marginBottom: 'var(--gs-safe-bottom)' }}
        >
          <FlightHud
            m={m}
            viewer={viewer}
            names={flightState.names}
            onStop={() => void viewer.controlFlight({ action: 'stop' })}
          />
        </div>
      )}

      {ready && (!embedded || skiPlanner.reliveOpen) && !isReplayMode && !flightState && (
        <SkiResortPlannerMapOverlays
          planner={skiPlanner}
          mobile={mobile}
          panelCollapsed={sheet === 'fold'}
          onExpandPanel={() => openTab('plan')}
        />
      )}

      {toastMessage && (
        <div className="r3d-toast-anchor">
          <p role="status" className="r3d-toast-pill">
            {toastMessage}
          </p>
        </div>
      )}

      {isReplayMode && !thumbCapture ? (
        <div ref={replayBarRef} className="r3d-replay-bar" hidden={!replay?.bar}>
          {replay?.bar}
        </div>
      ) : (
        !thumbCapture && (
          <FooterPortalContext.Provider value={footerEl}>
            <MapDrawer
              m={m}
              layout={mobile ? 'bottom' : 'side'}
              sheet={sheet}
              onSheet={setSheet}
              hidden={!drawerVisible}
              title={shortTitle}
              status={cachedForecast ?? (embedded ? m.dock.offlineReady : null)}
              statusOptional={!cachedForecast}
              tabs={drawerTabs}
              tab={tab}
              onTab={openTab}
              page={drawerPage}
              onPageDone={closePage}
              peek={peek}
              footerRef={setFooterEl}
              panelRef={panelRef}
              containerHeight={height}
              safeTop={safeArea.top}
              safeBottom={safeArea.bottom}
              sideTop={sideTop}
              onRest={setDrawerHeight}
            >
              {tabContent()}
            </MapDrawer>
          </FooterPortalContext.Provider>
        )
      )}

      {showBack && (
        <MapBackButton m={m} onBack={() => callHost((host) => host.onBack?.())} />
      )}
      {showSos && <MapSosButton m={m} onSos={() => callHost((host) => host.onOpenSos?.())} />}
    </div>
  );
}
