import type { ReactNode } from 'react';
import { useFormat } from '../../i18n.tsx';
import type { RunLabel } from '../../../scene/runLabels.ts';
import type { DiningInfo, DiningScope, MealType } from '../../../data/dining.ts';
import type { RunStatus } from '../../../data/resortConditions.ts';
import type { Resort3dMessages } from '../../locales.ts';
import type { MeetupFlag } from '../../../planner/meetups.ts';
import type { ChainStop, RouteChain } from '../../../scene/routeChain.ts';

export type PanelTab = 'snow' | 'forecast' | 'lastLift' | 'route' | 'pistes' | 'lifts' | 'plan' | 'day' | 'about';
/** A panel that takes over the drawer until the person taps Done. */
export type DrawerPage = 'layers' | 'analysis' | 'heatmap' | 'stay' | 'meet' | 'dining' | 'team' | 'more';
export type SheetSnap = 'fold' | 'summary' | 'expand';
export type RouteFilter = 'any' | 'avoidAdvanced' | 'beginner';
export type EndpointSide = 'from' | 'to';
export type EndpointAt = 'start' | 'end';
export type CameraTargetMode = 'whole' | 'start' | 'end' | 'vehicle';
export type LiftGroup = 'chair' | 'gondola' | 'surface' | 'carpet';

/** What can be switched off in the legend: a piste level as text, or all lifts. */
export type LegendKey = '1' | '1.5' | '2' | '3' | 'lift';

export function legendKeyOf(entry: { kind: 'piste' | 'lift'; level: number }): string {
  return entry.kind === 'lift' ? 'lift' : String(entry.level);
}

/** A numbered stop of the route on the map. */
export interface RouteMark {
  lat: number;
  lon: number;
  label: string;
  state: 'ahead' | 'now' | 'done';
}

export interface LatLon {
  lat: number;
  lon: number;
}

export interface CatalogEntry {
  id: string;
  ids: string[];
  kind: 'piste' | 'lift';
  name: string;
  link?: boolean;
  level: number;
  liftType: string;
  seats?: number | null;
  length: number;
  top: number;
  bottom: number;
  seconds: number | null;
  start: LatLon;
  end: LatLon;
  region: number | null;
  aliases: string;
}

export interface SelectedEndpoint {
  entry: CatalogEntry;
  at: EndpointAt;
}

export interface RouteStep {
  kind: 'piste' | 'lift' | 'walk';
  id?: string;
  metres: number;
  ski?: boolean;
  [key: string]: unknown;
}

export interface PlannedRoute {
  steps: RouteStep[];
  distanceM: number;
  dropM: number;
  liftCount: number;
  durationS: number;
}

export interface MergedRouteStep {
  entry: CatalogEntry | null;
  metres: number;
  steps: RouteStep[];
}

export interface RouteSuggestion {
  id: string;
  name: string;
  from: SelectedEndpoint;
  to: SelectedEndpoint;
  route: PlannedRoute | null;
  image?: string;
}

export type RouteMissingReason =
  | { kind: 'same' }
  | { kind: 'blocked'; other: RouteFilter }
  | { kind: 'none'; reverse: boolean };

export interface ResortViewPreset {
  id: string;
  label: string;
}

export interface ResortRegion {
  name: string;
  label: [number, number];
  anchors: Array<[number, number]>;
}

export interface ResortRouteDef {
  id: string;
  name: string;
  from: string;
  to: string;
  via?: string[];
  image?: string;
}

export interface ResortExitDef {
  lift: string;
  to: string;
}

export interface ResortSpot {
  id: string;
  title: string;
  body: string;
  resortName: string;
  kind?: string;
  lat: number;
  lon: number;
  lang?: string;
  href?: string;
  photo?: { url: string; alt: string };
}

export interface ResortPoi {
  id: string;
  kind: 'parking' | 'lodging' | 'dining';
  type: string;
  lat: number;
  lon: number;
  name?: { ja?: string; en?: string; zh?: string; ko?: string };
  fee?: string;
  capacity?: number;
  stars?: string | number;
  rooms?: string | number;
  website?: string;
  /** Metres above the sea, once the place is on the map. */
  ele?: number;
  /** What a restaurant serves, and when. */
  dining?: DiningInfo;
}

export interface LayerState {
  contours: boolean;
  slope: boolean;
  pistes: boolean;
  lifts: boolean;
  trails: boolean;
  roads: boolean;
  labels: boolean;
  /** Names of runs and lifts, and whether they are open today. */
  runNames: boolean;
  parking: boolean;
  lodging: boolean;
  dining: boolean;
  spots: boolean;
}

export interface EmbeddedChromeInsets {
  top: number;
  row: number;
  side: number;
  content: number;
  inline: boolean;
}

export interface ReplayHookConfig {
  bar?: ReactNode;
  onReady: (viewer: Ski3dViewerHandle, info: { packVersion?: string; tier?: string }) => void;
  onFailed: () => void;
}

export interface Resort3dViewProps {
  resortId?: string;
  packUrl: string;
  slugs: string[];
  views: ResortViewPreset[];
  poster: string;
  posterAlt: string;
  title: string;
  subtitle?: string;
  about?: ReactNode;
  regions: ResortRegion[];
  routes: ResortRouteDef[];
  exits: ResortExitDef[];
  spots: ResortSpot[];
  embedded?: boolean;
  replay?: ReplayHookConfig;
}

export interface Ski3dViewerHandle {
  load: (opts: {
    packUrl: string;
    locale: string;
    tier: string;
    strings: Record<string, string>;
  }) => Promise<void>;
  setPisteMap: (map: unknown) => Promise<void>;
  setPlaces: (opts: { places: Array<Record<string, unknown>> }) => void;
  /** Status by run or lift id. Null where nothing is published for the resort. */
  /** Named runs and lifts as the map labels them. */
  runLabels?: () => RunLabel[];
  setRunStatus?: (statuses: Readonly<Record<string, RunStatus>> | null) => void;
  /** Reads what lies over the map, in map pixels, so that names keep clear of it. */
  setNameCovers?: (
    read: () => Array<{ left: number; top: number; right: number; bottom: number }>,
  ) => void;
  setSpots: (opts: { spots: Array<Record<string, unknown>>; selected: string | null }) => void;
  setPoi: (opts: { id: string | null }) => void;
  /** Adds places to stay or eat that the resort pack does not have. Returns how many lie on the map. */
  addLodging?: (list: ResortPoi[]) => number;
  /** Every place to stay on the map, from the pack and added. */
  lodging?: () => ResortPoi[];
  /** Every place to eat or drink on the map. */
  dining?: () => ResortPoi[];
  /** Shows only places that serve this, or all with null. */
  setMealFilter?: (type: MealType | null, scope: DiningScope) => void;
  /** Pins that always show: where this person and their friends stay. */
  setStays?: (stays: Array<{ id: string; lat: number; lon: number; label: string; mine: boolean }>) => void;
  /** Flags of meeting points. A tap on one is sent as 'meetupSelected'. */
  setMeetups?: (flags: MeetupFlag[]) => void;
  /** While on, a tap on the ground gives its place as 'groundPicked' and selects nothing else. */
  setGroundPick?: (on: boolean) => void;
  /** Moves the camera close to a place, without touching the dot of the phone's own position. */
  focusPlace?: (place: { lat: number; lon: number }) => void;
  setLayers: (layers: LayerState) => void;
  setInsets: (insets: { left: number; bottom: number; top: number; still: boolean }) => void;
  setCamera: (opts: { mode: string; presetId?: string }) => void;
  setActive: (active: boolean) => void;
  /** `still` leaves the camera where it is; `whole` brings all of it into view; `picking` keeps the other runs clear enough to tap. */
  setPlan: (plan: { steps: unknown[] } | null, opts?: { still?: boolean; picking?: boolean; whole?: boolean }) => void;
  setRouteMarks?: (marks: RouteMark[]) => void;
  setLegendOff?: (keys: string[]) => void;
  runGroups?: () => string[][];
  planChain?: (
    stops: readonly ChainStop[],
    opts?: { from?: LatLon | null; onFoot?: boolean; to?: LatLon | null; closed?: ReadonlySet<string> },
  ) => RouteChain;
  /** Where someone skied, drawn on the ground until an empty list takes it away. */
  setSkied?: (lines: SkiedLine[], opts?: { frame?: boolean }) => void;
  stepPaths?: (steps: RouteStep[]) => Array<Array<[number, number]>>;
  flyPlan: (opts: { speed: number }) => void;
  controlFlight: (opts: { action: 'toggle' | 'stop' }) => void;
  seekFlight: (opts: { t: number }) => void;
  zoom: (opts: { factor: number }) => void;
  heading: () => number;
  select: (sel: { kind: string; id: string }) => void;
  look: (opts: { step: { kind: string; id: string }; at: string }) => void;
  points: (
    pts: {
      from: { step: { kind: string; id: string }; at: EndpointAt } | null;
      to: { step: { kind: string; id: string }; at: EndpointAt } | null;
    },
    fit?: boolean,
  ) => void;
  runs: () => CatalogEntry[];
  planRoute: (
    fromId: string,
    toId: string,
    opts?: {
      filter?: string;
      fromAt?: EndpointAt;
      toAt?: EndpointAt;
      ride?: boolean;
      via?: string[];
    },
  ) => PlannedRoute | { error: string } | null;
  exportPlanWaypoints?: (
    steps: unknown[],
  ) => Array<{ id: string; lat: number; lon: number; ele?: number; name?: string }>;
  on: (event: string, cb: (payload: unknown) => void) => () => void;
  destroy: () => void;
  // Bridge / overlay optional methods
  setUserLocation?: (loc: unknown) => void;
  focusUserLocation?: (loc?: { lat: number; lon: number }) => unknown;
  setTeammates?: (list: unknown[]) => void;
  /** Whether teammates at this place are drawn: someone at another resort is not. */
  isOnMap?: (place: { lat: number; lon: number }) => boolean;
  setMultiReplay?: (data: unknown) => void;
  controlMultiReplay?: (cmd: unknown) => void;
  setPlanInteractionMode?: (mode: 'browse' | 'tap' | 'draw') => void;
  setDrawMode?: (on: boolean) => void;
  setSkiPlanWaypoints?: (waypoints: unknown[]) => void;
  undoSkiPlan?: () => void;
  clearSkiPlan?: () => void;
  reverseSkiPlan?: () => void;
  setNavigationRoute?: (nav: unknown) => void;
  setPlanHoverPoint?: (pt: { lat: number; lon: number; ele?: number } | null) => void;
  setTrack?: (track: { points: Array<[number, ...unknown[]]> } | null) => void;
  play?: () => void;
  pause?: () => void;
  seek?: (opts: { t: number }) => void;
  setRate?: (opts: { rate: number }) => void;
  setTerrainAnalysis?: (cfg: unknown) => void;
  setSeasonHeatmap?: (payload: unknown) => void;
  pisteGeometries?: () => {
    origin: { lat: number; lon: number } | null;
    pistes: Array<{
      id: string;
      name: string;
      level: number;
      length: number;
      points: Array<[number, number]>;
    }>;
    surface: (x: number, z: number) => number;
  };
  captureCanvasDataUrl?: () => string | null;
}

/** Mirrors BLUE_LEVEL in cleanPisteGraph.ts, which is lazy-loaded with three.js. */
export const BLUE_LEVEL = 1.5;

export const LEVEL_KEYS = [
  'unknown',
  'beginner',
  'intermediate',
  'advanced',
  'trail',
  'road',
] as const;

export const LEVEL_COLORS: Record<string, string> = {
  unknown: '#526b80',
  beginner: '#178a4c',
  blue: '#1a66d9',
  intermediate: '#d93a22',
  advanced: '#0f1720',
  trail: '#e07b00',
  road: '#8a7a68',
};


export const LIFT_GROUPS: LiftGroup[] = ['chair', 'gondola', 'surface', 'carpet'];

export const LAYER_ORDER: Array<keyof LayerState> = [
  'contours',
  'slope',
  'pistes',
  'lifts',
  'trails',
  'roads',
  'runNames',
  'labels',
  'parking',
  'lodging',
  'dining',
  'spots',
];

export const ROUTE_FILTER_PARAM_MAP: Partial<Record<RouteFilter, string>> = {
  beginner: 'beginner',
  avoidAdvanced: 'no-advanced',
};

export const SKI3D_LOCALE_MAP: Record<string, string> = {
  'zh-TW': 'zh-Hant',
  'zh-CN': 'zh-Hans',
  en: 'en',
  ja: 'ja',
  ko: 'ko',
};

export function getLevelKey(level: number): string {
  if (level === BLUE_LEVEL) return 'blue';
  return LEVEL_KEYS[level] ?? 'unknown';
}

export interface SkiedLine {
  path: Array<[number, number]>;
  /** Added by hand, not recorded by the phone. */
  filled: boolean;
}

export function formatLength(metres: number): string {
  return metres >= 1000 ? `${(metres / 1000).toFixed(2)} km` : `${Math.round(metres)} m`;
}

export function classifyLiftGroup(liftType: string): LiftGroup {
  if (liftType === 'chair_lift') return 'chair';
  if (liftType === 'gondola' || liftType === 'cable_car' || liftType === 'mixed_lift') {
    return 'gondola';
  }
  if (liftType === 'magic_carpet') return 'carpet';
  return 'surface';
}

export function filterCatalogEntries(
  entries: CatalogEntry[],
  kind: 'piste' | 'lift' | 'both',
  criteria: {
    query: string;
    region: number | null;
    level: number | null;
    lift: LiftGroup | null;
  },
): CatalogEntry[] {
  const normalizedQuery = criteria.query.normalize('NFKC').toLowerCase().trim();
  return entries
    .filter((entry) => {
      if (kind !== 'both' && entry.kind !== kind) return false;
      if (entry.kind === 'piste' && entry.level > 3) return false;
      if (criteria.region !== null && entry.region !== criteria.region) return false;
      if (entry.kind !== 'lift' && criteria.level !== null && entry.level !== criteria.level) {
        return false;
      }
      if (
        entry.kind !== 'piste' &&
        criteria.lift !== null &&
        classifyLiftGroup(entry.liftType) !== criteria.lift
      ) {
        return false;
      }
      if (normalizedQuery) {
        const hayName = entry.name.normalize('NFKC').toLowerCase();
        if (!hayName.includes(normalizedQuery) && !entry.aliases.includes(normalizedQuery)) {
          return false;
        }
      }
      return true;
    })
    .sort((a, b) => b.length - a.length || a.name.localeCompare(b.name));
}

export function useEntryFormatter(m: Resort3dMessages, regions: string[]) {
  const format = useFormat();

  const name = (entry: CatalogEntry): string =>
    entry.name || (entry.kind === 'lift' ? m.unnamedLift : entry.link ? m.connection : m.unnamedPiste);

  const kindText = (entry: CatalogEntry): string => {
    if (entry.kind === 'piste') {
      const key = getLevelKey(entry.level);
      if (key === 'unknown') return m.unknownLevel;
      const levelMap = m.level as Record<string, string>;
      return levelMap[key] ?? m.unknownLevel;
    }
    const normalizedType = entry.liftType.replaceAll('-', '_');
    const liftMap = m.liftType as Record<string, string>;
    const base = liftMap[normalizedType] ?? m.lift;
    return entry.seats ? `${base}${m.join}${format(m.list.seats, { n: entry.seats })}` : base;
  };

  const describe = (entry: CatalogEntry, includeRegion = false): string => {
    const elevDelta = Math.max(0, Math.round(entry.top - entry.bottom));
    const parts = [
      includeRegion && entry.region !== null ? regions[entry.region] : null,
      kindText(entry),
      formatLength(entry.length),
      format(entry.kind === 'piste' ? m.list.drop : m.list.climb, { m: elevDelta }),
      entry.seconds !== null
        ? format(m.list.rideTime, { n: Math.max(1, Math.round(entry.seconds / 60)) })
        : null,
    ];
    return parts.filter(Boolean).join(m.join);
  };

  const pointName = (point: SelectedEndpoint): string => {
    const key =
      point.entry.kind === 'piste'
        ? point.at === 'start'
          ? m.pick.pisteStart
          : m.pick.pisteEnd
        : point.at === 'start'
          ? m.pick.liftBottom
          : m.pick.liftTop;
    return format(key, { name: name(point.entry) });
  };

  const pointPlace = (point: SelectedEndpoint): string => {
    const isTop = (point.at === 'start') === (point.entry.kind === 'piste');
    const elev = Math.round(isTop ? point.entry.top : point.entry.bottom);
    return [
      point.entry.region !== null ? regions[point.entry.region] : null,
      `${elev.toLocaleString()} m`,
    ]
      .filter(Boolean)
      .join(m.join);
  };

  return { format, name, kindText, describe, pointName, pointPlace };
}

export function entrySelectRef(entry: CatalogEntry): { kind: 'piste' | 'lift'; id: string } {
  return { kind: entry.kind, id: entry.id };
}
