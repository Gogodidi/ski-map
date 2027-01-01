import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { Icon } from '../../icons.tsx';
import { cx } from '../../cx.ts';
import { useFormat, useLocale, useMessages } from '../../i18n.tsx';
import {
  isValidOsmElementId,
  mergePisteMaps,
  pickLocalizedPisteName,
  pisteMapSchema,
} from '../../pisteHelpers.ts';
import { ensureSkiResortBridge, registerBridgeHandlers } from '../../../core/androidBridge.ts';
import { isBackcountryResort } from '../../../data/resortMetadata.ts';
import type { Resort3dMessages, SupportedLocale } from '../../locales.ts';
import {
  SkiResortPlannerMapOverlays,
  SkiResortPlannerTabContent,
  useSkiResortPlanner,
  type ExternalSkiPlanImport,
} from '../SkiResortPlannerOverlay.tsx';
import { useTerrainAnalysis } from '../TerrainAnalysisPanel.tsx';
import { useSeasonHeatmap } from '../SeasonHeatmapPanel.tsx';
import { useLastLift } from '../LastLiftPanel.tsx';
import '../resort3dView.css';
import {
  CompassZoomControls,
  FlightHud,
  ResortLegendBar,
  ResortToolbar,
} from './ResortToolbar.tsx';
import {
  EndpointPicker,
  EntryDetailPanel,
  PisteLiftListTab,
  PoiCard,
  ResortPanelShell,
  RouteTab,
  routeFilterLabel,
  SpotCard,
} from './ResortPanels.tsx';
import {
  ROUTE_FILTER_PARAM_MAP,
  SKI3D_LOCALE_MAP,
  entrySelectRef,
  useEntryFormatter,
  type CameraTargetMode,
  type CatalogEntry,
  type EmbeddedChromeInsets,
  type EndpointAt,
  type EndpointSide,
  type LayerState,
  BLUE_LEVEL,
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

const MOBILE_MEDIA_QUERY = '(max-width: 760px)';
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

function readEmbeddedChromeInsets(): EmbeddedChromeInsets | null {
  if (typeof window === 'undefined') return null;
  const raw = (window as unknown as { skiResortApp?: Record<string, unknown> }).skiResortApp;
  if (!raw || typeof raw !== 'object') return null;
  const isValidCoord = (value: unknown): value is number =>
    typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 300;
  if (
    isValidCoord(raw.top) &&
    isValidCoord(raw.row) &&
    isValidCoord(raw.side) &&
    isValidCoord(raw.content)
  ) {
    return {
      top: raw.top,
      row: raw.row,
      side: raw.side,
      content: raw.content,
      inline: raw.inline === true,
    };
  }
  return null;
}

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

function getAndroidHost(): {
  onOpenSkiPlan?: () => void;
  onSkiPlanImported?: (title: string, json: string) => void;
  onSkiPlanWaypointsChanged?: (json: string) => void;
  onSkiPlanChanged?: (json: string) => void;
} | null {
  if (typeof window === 'undefined') return null;
  return (window as unknown as { AndroidHost?: Record<string, unknown> }).AndroidHost as ReturnType<
    typeof getAndroidHost
  >;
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
  subtitle,
  about,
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
  const m = useMessages('resort3d') as Resort3dMessages;
  const format = useFormat();
  const locale = useLocale();
  const mobile = useSyncExternalStore(
    subscribeMobileQuery,
    () => window.matchMedia(MOBILE_MEDIA_QUERY).matches,
    () => false,
  );

  const [chromeInsets, setChromeInsets] = useState<EmbeddedChromeInsets | null>(null);
  useEffect(() => {
    const read = () => {
      const next = readEmbeddedChromeInsets();
      setChromeInsets(next);
      document.documentElement.style.setProperty(
        '--r3d-chrome-top',
        `${next && !next.inline ? next.content : 0}px`,
      );
    };
    read();
    window.addEventListener(APP_CHROME_EVENT, read);
    return () => window.removeEventListener(APP_CHROME_EVENT, read);
  }, []);

  const topChromeOffset = chromeInsets
    ? chromeInsets.inline
      ? chromeInsets.content - 10
      : chromeInsets.content + 32
    : 0;

  const regionNames = useMemo(() => regions.map((r) => r.name), [regions]);
  const { name: formatEntryName } = useEntryFormatter(m, regionNames);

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
  const [fullscreen, setFullscreen] = useState(false);

  const [tab, setTab] = useState<PanelTab>('route');
  const [sheet, setSheet] = useState<SheetSnap>(() =>
    typeof window !== 'undefined' &&
    (window.innerWidth <= 760 || document.documentElement.dataset.embed === 'android')
      ? 'fold'
      : 'summary',
  );
  const [sheetHeight, setSheetHeight] = useState(0);
  const sheetAutoFoldedRef = useRef(false);
  useEffect(() => {
    if (sheet !== 'fold') sheetAutoFoldedRef.current = false;
  }, [sheet]);

  const [panelOpen, setPanelOpen] = useState(!thumbCapture);
  const [layers, setLayers] = useState<LayerState>({
    pistes: true,
    lifts: true,
    trails: isBc,
    roads: isBc,
    labels: false,
    parking: false,
    lodging: false,
    spots: false,
    contours: false,
    slope: false,
  });

  const [selectedSpot, setSelectedSpot] = useState<ResortSpot | null>(null);
  const [selectedPoi, setSelectedPoi] = useState<ResortPoi | null>(null);
  const [poiCounts, setPoiCounts] = useState({ parking: 0, lodging: 0 });
  const [selectedEntry, setSelectedEntry] = useState<CatalogEntry | null>(null);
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
    const observer = new ResizeObserver(() => setViewportHeight(el.clientHeight));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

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
        setPoiCounts(info.pois ?? { parking: 0, lodging: 0 });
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
          'credit.gsi': m.credits.gsi,
          'credit.ign': m.credits.ign,
          'credit.moe': m.credits.moe,
          'credit.wikidata': m.credits.wikidata,
          'credit.osm':
            m.credits.osm || (pisteMap?.attribution?.label ?? '© OpenStreetMap contributors'),
          'mark.start': m.mark.start,
          'mark.end': m.mark.end,
          ...Object.fromEntries(views.map((view) => [`view.${view.id}`, view.label])),
        },
      });

      if (cancelled || !isReady) return;
      if (pisteMap) {
        await instance.setPisteMap(pisteMap);
        if (cancelled) return;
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

      instance.setPlaces({
        places: [
          ...(regions.length > 1 ? regions : []).map((region) => ({
            label: region.name,
            lat: region.label[0],
            lon: region.label[1],
          })),
          ...exits.flatMap((exit) => {
            const lift = catalogEntries.find((entry) => entry.id === exit.lift);
            if (!lift) return [];
            const farEnd =
              distFromCenter(lift.end) > distFromCenter(lift.start) ? lift.end : lift.start;
            return [{ label: exit.to, lat: farEnd.lat, lon: farEnd.lon, exit: true }];
          }),
        ],
      });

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
      instance?.setActive(document.visibilityState === 'visible');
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

  // Camera insets synced to panel / bottom sheet / replay bar
  useEffect(() => {
    if (!viewer) return;
    const panelEl = panelRef.current;
    const apply = () => {
      const insets = isReplayMode
        ? { left: 0, bottom: replayBarHeight }
        : flightState
          ? { left: 0, bottom: 0 }
          : mobile
            ? { left: 0, bottom: sheetHeight }
            : { left: panelOpen && panelEl ? panelEl.offsetWidth + 14 : 0, bottom: 0 };

      viewer.setInsets({
        ...insets,
        top: chromeInsets ? chromeInsets.content + (chromeInsets.inline ? 0 : 32) : 0,
        still: mobile && !flightState && sheetAutoFoldedRef.current,
      });
    };
    apply();
    if (!panelEl || mobile) return;
    const observer = new ResizeObserver(apply);
    observer.observe(panelEl);
    return () => observer.disconnect();
  }, [viewer, mobile, panelOpen, flightState, sheetHeight, isReplayMode, replayBarHeight, chromeInsets]);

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
    [viewer],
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
    if (tab === 'route' && !pickingEnd && activeRoute) {
      const stepGroup = activeStepIndex !== null ? mergedSteps[activeStepIndex] : null;
      viewer.setPlan({ steps: stepGroup ? stepGroup.steps : activeRoute.steps });
      return;
    }
    if (tab === 'route' && (fromPoint || toPoint)) {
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
      if (mobile) setSheet('summary');
    } else {
      const remaining: EndpointSide = nextFrom ? 'to' : 'from';
      setPickingEnd(remaining);
      setPickerAutoFocus(!mobile);
      if (mobile && sheet === 'fold') {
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
      setTab(entry.kind === 'piste' ? 'pistes' : 'lifts');
      if (mobile) setSheet('summary');
      else setPanelOpen(true);
    }
  };

  const onMapMovedRef = useRef(() => {});
  onMapMovedRef.current = () => {
    if (!mobile || flightState || isReplayMode || sheet === 'fold') return;
    sheetAutoFoldedRef.current = true;
    setSheet('fold');
  };

  const onSpotSelectedRef = useRef<(id: string) => void>(() => {});
  onSpotSelectedRef.current = (id) => {
    if (flightState) return;
    setSelectedPoi(null);
    setSelectedSpot(spots.find((s) => s.id === id) ?? null);
    if (mobile) setSheet('fold');
  };

  const onPoiSelectedRef = useRef<(poi: ResortPoi) => void>(() => {});
  onPoiSelectedRef.current = (poi) => {
    if (flightState) return;
    setSelectedSpot(null);
    setSelectedPoi(poi);
    if (mobile) setSheet('fold');
  };

  useEffect(() => {
    viewer?.setPoi({ id: selectedPoi?.id ?? null });
  }, [viewer, selectedPoi]);

  useEffect(() => {
    viewer?.setLayers(layers);
  }, [viewer, layers]);

  const nearestLiftToPoi = useMemo(() => {
    if (!selectedPoi) return null;
    let best: { name: string; metres: number } | null = null;
    const cosLat = Math.cos((selectedPoi.lat * Math.PI) / 180);
    for (const entry of entries) {
      if (entry.kind !== 'lift' || !entry.name) continue;
      const metres = Math.hypot(
        (selectedPoi.lat - entry.start.lat) * 110950,
        (selectedPoi.lon - entry.start.lon) * 111320 * cosLat,
      );
      if (!best || metres < best.metres) {
        best = { name: entry.name, metres };
      }
    }
    return best && best.metres <= 3000 ? best : null;
  }, [selectedPoi, entries]);

  const startFlight = (steps: unknown[], names: string[], after: () => void) => {
    if (!viewer || steps.length === 0) return;
    setFlightState({ names, after });
    viewer.setPlan({ steps });
    viewer.flyPlan({ speed: 1 });
  };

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
      if (mobile) setSheet('fold');
      else setPanelOpen(false);
    },
  });

  const terrainAnalysis = useTerrainAnalysis({
    resortId: effectiveResortId,
    packUrl,
    viewer: viewer as never,
    slopeLayerOn: layers.slope,
    onSyncSlopeLayer: (on) =>
      setLayers((prev) => (prev.slope === on ? prev : { ...prev, slope: on })),
  });

  const seasonHeatmap = useSeasonHeatmap({
    resortId: effectiveResortId,
    resortName: title,
    viewer: viewer as never,
    ready: status === 'ready' && Boolean(viewer),
  });

  const lastLift = useLastLift({
    resortId: effectiveResortId,
    resortName: title,
    viewer: viewer as never,
    ready: status === 'ready' && Boolean(viewer),
    onConvertToNavigation: (planTitle, steps) => {
      const waypoints = viewer?.exportPlanWaypoints?.(steps);
      if (!waypoints || waypoints.length < 2) return;
      if (embedded) {
        const host = getAndroidHost();
        try {
          if (host?.onSkiPlanImported) {
            host.onSkiPlanImported(planTitle, JSON.stringify(waypoints));
          } else if (host?.onSkiPlanWaypointsChanged) {
            host.onSkiPlanWaypointsChanged(JSON.stringify(waypoints));
          }
        } catch {
          // Ignore bridge error
        }
      } else {
        extPlanSeqRef.current += 1;
        setExtPlan({ seq: extPlanSeqRef.current, title: planTitle, waypoints: waypoints as never });
        setTab('plan');
        if (mobile) setSheet('expand');
        else setPanelOpen(true);
      }
    },
  });

  const ready = status === 'ready' && Boolean(viewer);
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

  const panelContent =
    status === 'failed' ? (
      <div role="alert" className="r3d-failed-box">
        <span>{m.failed}</span>
        <button
          type="button"
          onClick={() => setRetryCount((n) => n + 1)}
          className="r3d-retry-btn"
        >
          {m.retry}
        </button>
      </div>
    ) : ready ? (
      pickingEnd ? (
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
            if (mobile) setSheet('fold');
            showToast(format(m.pick.onMapHint, { end: endpointLabel(pickingEnd) }));
          }}
        />
      ) : tab === 'plan' && !embedded ? (
        <SkiResortPlannerTabContent
          planner={skiPlanner}
          heatmap={seasonHeatmap}
          heatmapMessages={m.seasonHeatmap}
          heatmapLabel={m.tools.heatmap || '熱力圖'}
          locale={locale}
        />
      ) : tab === 'route' ? (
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
          onPick={(side) => {
            setSelectedEntry(null);
            setTab('route');
            setPickingEnd(side);
            setPickerAutoFocus(!mobile);
            if (mobile) setSheet('expand');
          }}
          onSwap={() => {
            setFromPoint(toPoint);
            setToPoint(fromPoint);
            setActiveStepIndex(null);
          }}
          onClear={() => {
            setFromPoint(null);
            setToPoint(null);
            setPickingEnd(null);
            setBrowseSuggestions(false);
            setActiveStepIndex(null);
          }}
          hasBlueRuns={hasBlueRuns}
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
            if (mobile) setSheet('summary');
          }}
          onBrowse={setBrowseSuggestions}
          onStep={(idx) => {
            setActiveStepIndex(idx);
            setCameraRefreshSeq((n) => n + 1);
          }}
          onFit={() => {
            setActiveStepIndex(null);
            setCameraRefreshSeq((n) => n + 1);
          }}
          onFly={() => {
            if (!activeRoute) return;
            setActiveStepIndex(null);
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
            const routeTitle =
              fromPoint && toPoint
                ? `${formatEntryName(fromPoint.entry)} → ${formatEntryName(toPoint.entry)}`
                : title;
            if (embedded) {
              const host = getAndroidHost();
              try {
                if (host?.onSkiPlanImported) {
                  host.onSkiPlanImported(routeTitle, JSON.stringify(waypoints));
                } else if (host?.onSkiPlanChanged) {
                  host.onSkiPlanChanged(JSON.stringify(waypoints));
                }
              } catch {
                // Ignore bridge error
              }
              if (mobile) setSheet('fold');
              showToast(m.skiPlanner?.convertedToast || '已轉為可導航路線');
            } else {
              extPlanSeqRef.current += 1;
              setExtPlan({
                seq: extPlanSeqRef.current,
                title: routeTitle,
                waypoints: waypoints as never,
              });
              setTab('plan');
              if (mobile) setSheet('expand');
              else setPanelOpen(true);
            }
          }}
          compact={mobile && sheet !== 'expand'}
          onReverse={() => {
            setFromPoint(toPoint);
            setToPoint(fromPoint);
          }}
        />
      ) : (
        <>
          {selectedEntry && (
            <EntryDetailPanel
              key={selectedEntry.id}
              m={m}
              entry={selectedEntry}
              regions={regionNames}
              camera={cameraMode}
              onCamera={(mode) => {
                setCameraMode(mode);
                setCameraRefreshSeq((n) => n + 1);
              }}
              onFly={() => {
                startFlight(
                  selectedEntry.ids.map((id) => ({
                    kind: selectedEntry.kind,
                    id,
                    metres: 0,
                  })),
                  selectedEntry.ids.map(() => formatEntryName(selectedEntry)),
                  () => setCameraMode('whole'),
                );
              }}
              onUse={(side) =>
                assignEndpoint(
                  { entry: selectedEntry, at: side === 'from' ? 'start' : 'end' },
                  side,
                )
              }
              onClose={() => setSelectedEntry(null)}
            />
          )}
          <PisteLiftListTab
            key={tab}
            m={m}
            kind={tab === 'pistes' ? 'piste' : 'lift'}
            entries={entries}
            regions={regionNames}
            selected={selectedEntry}
            onSelect={(entry) => {
              setSelectedEntry(entry);
              setCameraMode('whole');
              if (mobile) setSheet('summary');
            }}
          />
        </>
      )
    ) : (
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

  const leftOverlayInset = mobile || !panelOpen || isReplayMode ? 14 : 382;
  // A phone in landscape has a notch or Dynamic Island at the side; this is 0px everywhere else
  const leftOverlayEdge = `calc(${leftOverlayInset}px + env(safe-area-inset-left, 0px))`;
  const bottomOverlayOffset = isReplayMode ? replayBarHeight : mobile ? sheetHeight : null;

  const navLayoutMode: 'column' | 'row' | 'hidden' =
    mobile && bottomOverlayOffset !== null && viewportHeight !== null
      ? (() => {
          const available =
            viewportHeight - bottomOverlayOffset - 34 - (chromeInsets ? topChromeOffset : 44) - 8;
          return available >= 126 ? 'column' : available >= 77 ? 'row' : 'hidden';
        })()
      : // Phone in landscape: the column would run up into the toolbar
        !mobile && viewportHeight !== null && viewportHeight < 430
        ? viewportHeight - 82 - 89 >= (chromeInsets ? topChromeOffset - 32 : 14) + 79
          ? 'row'
          : 'hidden'
        : 'column';

  const floatingCardStyle = mobile
    ? { top: chromeInsets ? topChromeOffset + 10 : 54, left: 10, right: 10 }
    : { top: chromeInsets ? topChromeOffset + 26 : 70, left: leftOverlayEdge };

  return (
    <div
      ref={rootRef}
      style={{
        height: embedded || thumbCapture ? '100dvh' : (desktopHeight ?? 'calc(100dvh - 65px)'),
      }}
      className="r3d-root"
    >
      <img
        src={poster}
        alt={posterAlt}
        className={cx('r3d-poster', ready && 'is-hidden')}
      />
      <div
        ref={canvasHostRef}
        className={cx('r3d-canvas-host', !ready && 'is-hidden')}
      />

      {status === 'loading' && (
        <div
          aria-hidden="true"
          data-testid="resort-3d-loading"
          style={{ bottom: bottomOverlayOffset ?? 0 }}
          className="r3d-loading-backdrop"
        >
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

      {ready && !flightState && !thumbCapture && viewer && (
        <>
          <div
            className={cx('r3d-toolbar-anchor', Boolean(chromeInsets?.inline) && 'is-inline')}
            style={
              chromeInsets?.inline
                ? {
                    left: Math.max(leftOverlayInset, chromeInsets.side + 10),
                    top: chromeInsets.top,
                    height: chromeInsets.row,
                  }
                : chromeInsets
                  ? { left: leftOverlayEdge, top: chromeInsets.content }
                  : { left: leftOverlayEdge }
            }
          >
            <ResortToolbar
              m={m}
              views={views}
              layers={layers}
              analysis={terrainAnalysis}
              heatmap={embedded ? seasonHeatmap : undefined}
              lastLift={lastLift}
              locale={locale}
              maxMenuHeight={
                viewportHeight !== null
                  ? viewportHeight -
                    (chromeInsets ? topChromeOffset : mobile ? 12 : 14) -
                    10 -
                    (mobile ? (bottomOverlayOffset ?? 36) + 12 : 24)
                  : undefined
              }
              onOverview={() => {
                setSelectedEntry(null);
                setActiveStepIndex(null);
                viewer.setCamera({ mode: 'overview' });
              }}
              onView={(presetId) => {
                if (mobile) setSheet('fold');
                viewer.setCamera({ mode: 'preset', presetId });
              }}
              hasSpots={spots.length > 0}
              hasParking={poiCounts.parking > 0}
              hasLodging={poiCounts.lodging > 0}
              onLayers={(next) => {
                setLayers(next);
                if (!next.spots) setSelectedSpot(null);
                if (selectedPoi && !next[selectedPoi.kind]) setSelectedPoi(null);
                viewer.setLayers(next);
              }}
            />
            {!embedded && (
              <button
                type="button"
                aria-label={fullscreen ? m.tools.exitFullScreen : m.tools.fullScreen}
                title={fullscreen ? m.tools.exitFullScreen : m.tools.fullScreen}
                aria-pressed={fullscreen}
                onClick={() => setFullscreen(!fullscreen)}
                className="r3d-fullscreen-btn"
              >
                <Icon name={fullscreen ? 'shrink' : 'expand'} width={18} height={18} />
              </button>
            )}
          </div>

          <div
            className="r3d-nav-controls-anchor"
            style={
              bottomOverlayOffset !== null
                ? { bottom: bottomOverlayOffset + 34, top: 'auto' }
                : { bottom: 'calc(62px + env(safe-area-inset-bottom, 0px))' }
            }
            hidden={(mobile && !isReplayMode && sheet === 'expand') || navLayoutMode === 'hidden'}
          >
            <CompassZoomControls m={m} viewer={viewer} row={navLayoutMode === 'row'} />
          </div>

          {!(mobile && !isReplayMode && sheet === 'expand') &&
            (isReplayMode ||
              bottomOverlayOffset === null ||
              viewportHeight === null ||
              viewportHeight - bottomOverlayOffset >= 260) && (
              <div
                className="r3d-legend-anchor"
                style={{
                  bottom:
                    bottomOverlayOffset !== null
                      ? bottomOverlayOffset + 28
                      : 'calc(22px + env(safe-area-inset-bottom, 0px))',
                  left: mobile ? 10 : leftOverlayEdge,
                  right: mobile ? 56 : undefined,
                }}
              >
                <ResortLegendBar
                  m={m}
                  layers={layers}
                  analysis={terrainAnalysis}
                  heatmap={seasonHeatmap}
                  hasBlueRuns={hasBlueRuns}
                />
              </div>
            )}
        </>
      )}

      {ready && !flightState && !thumbCapture && !selectedSpot && selectedPoi && (
        <div className="r3d-floating-card-anchor" style={floatingCardStyle}>
          <PoiCard
            key={selectedPoi.id}
            m={m}
            locale={locale}
            poi={selectedPoi}
            nearestLift={nearestLiftToPoi}
            onClose={() => setSelectedPoi(null)}
          />
        </div>
      )}

      {ready && !flightState && !thumbCapture && selectedSpot && (
        <div className="r3d-floating-card-anchor" style={floatingCardStyle}>
          <SpotCard
            key={selectedSpot.id}
            m={m}
            spot={selectedSpot}
            multiResort={new Set(spots.map((s) => s.resortName)).size > 1}
            onClose={() => setSelectedSpot(null)}
          />
        </div>
      )}

      {ready && flightState && viewer && (
        <div
          className="r3d-flight-anchor"
          style={{ marginBottom: 'env(safe-area-inset-bottom, 0px)' }}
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
          panelCollapsed={mobile ? sheet === 'fold' : !panelOpen}
          onExpandPanel={() => {
            setTab('plan');
            if (mobile) setSheet('expand');
            else setPanelOpen(true);
          }}
        />
      )}

      {toastMessage && (
        <div className="r3d-toast-anchor">
          <p role="status" className="r3d-toast-pill">
            {toastMessage}
          </p>
        </div>
      )}

      {thumbCapture ? null : isReplayMode ? (
        <div ref={replayBarRef} className="r3d-replay-bar" hidden={!replay?.bar}>
          {replay?.bar}
        </div>
      ) : (
        <ResortPanelShell
          m={m}
          mobile={mobile}
          sheet={sheet}
          onSheet={setSheet}
          open={panelOpen}
          onOpen={setPanelOpen}
          title={title}
          subtitle={subtitle}
          about={about}
          tab={tab}
          onTab={(nextTab) => {
            if (nextTab === 'plan' && embedded) {
              setSelectedEntry(null);
              setPickingEnd(null);
              setBrowseSuggestions(false);
              if (mobile) setSheet('fold');
              try {
                getAndroidHost()?.onOpenSkiPlan?.();
              } catch {
                // Ignore bridge error
              }
              return;
            }
            setTab(nextTab);
            setSelectedEntry(null);
            setPickingEnd(null);
            setBrowseSuggestions(false);
            if (mobile) setSheet('expand');
          }}
          tabsDisabled={!ready}
          hidden={Boolean(flightState)}
          panelRef={panelRef}
          onShown={setSheetHeight}
        >
          {panelContent}
        </ResortPanelShell>
      )}
    </div>
  );
}
