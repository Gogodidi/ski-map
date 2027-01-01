import { getActiveTimeZone } from '../core/timeZone.ts';
import resortLocationsRaw from '../data/resortLocations.json';
import {
  haversineDistanceM,
  processReliveTrack,
  type RawTrackPoint,
  type ReliveActivityMode,
  type RelivePoint,
} from './reliveTrackProcessor.ts';
import { listReliveProjects } from './reliveProjectStore.ts';

export type HeatmapColorMode = 'density' | 'speed' | 'day';

export interface SeasonActivityStats {
  totalDistanceM: number;
  totalDescentM: number;
  totalAscentM: number;
  maxSpeedKmh: number;
  maxEleM: number;
  minEleM: number;
  durationSec: number;
  runCount: number;
  bestRunDescentM: number;
}

export interface SeasonActivityRecord {
  id: string;
  title: string;
  /** YYYY-MM-DD in JST (UTC+9). */
  dateStr: string;
  /** Northern-hemisphere ski season label, e.g. "2026/27" (Oct–Sep). */
  seasonKey: string;
  activityMode: ReliveActivityMode;
  resortId: string | null;
  stats: SeasonActivityStats;
  points: RawTrackPoint[];
  createdAtMs: number;
  isDemo?: boolean;
}

export interface ResortPisteGeometry {
  id: string;
  name: string;
  /** 0=unknown, 1=beginner, 2=intermediate, 3=advanced */
  level: number;
  length: number;
  /** Local 3D world coordinates [x, z] in meters. */
  points: Array<[number, number]>;
}

export interface HeatmapPointSample {
  lat: number;
  lon: number;
  ele: number;
  speedKmh: number;
  segment: 'run' | 'lift' | 'stop' | 'move';
  heat: number; // normalized [0..1]
  passCount: number;
  /** True when lift segments or spatial jumps were omitted before this sample (do not connect to previous point). */
  breakBefore?: boolean;
}

export interface HeatmapTrackRenderData {
  id: string;
  dateStr: string;
  dayColor: string;
  points: HeatmapPointSample[];
}

export interface HeatmapGridResult {
  tracks: HeatmapTrackRenderData[];
  maxPasses: number;
  totalSamplePoints: number;
}

export interface RunBaggingItem {
  id: string;
  name: string;
  level: number;
  length: number;
  completed: boolean;
  coverageRatio: number;
  rideCount: number;
  maxSpeedKmh: number;
}

export interface RunBaggingSummary {
  totalRuns: number;
  completedRuns: number;
  completionPct: number;
  byLevel: Record<number, { total: number; completed: number }>;
  items: RunBaggingItem[];
}

export interface ResortVisitSummary {
  resortId: string;
  days: number;
  activities: number;
  descentM: number;
  distanceM: number;
  runs: number;
  maxSpeedKmh: number;
}

export interface SeasonRecapSummary {
  seasonKey: string; // 'all' or e.g. '2026/27'
  activeDays: number;
  activityCount: number;
  totalDescentM: number;
  totalAscentM: number;
  totalDistanceM: number;
  totalRuns: number;
  maxSpeedKmh: number;
  maxEleM: number;
  bestRunDescentM: number;
  totalDurationSec: number;
  resortsUnlocked: number;
  totalCatalogResorts: number;
  resortVisits: ResortVisitSummary[];
}

interface ResortLocationEntry {
  lat: number;
  lon: number;
  botEle: number;
  midEle: number;
  topEle: number;
}

const RESORT_LOCATIONS = resortLocationsRaw as Record<string, ResortLocationEntry>;

export const DAY_PALETTE = [
  '#0ea5e9',
  '#f97316',
  '#10b981',
  '#a855f7',
  '#ef4444',
  '#eab308',
  '#ec4899',
  '#14b8a6',
] as const;

export const DENSITY_LEGEND_BANDS = [
  { color: '#38bdf8', label: '1×' },
  { color: '#22c55e', label: '2×' },
  { color: '#facc15', label: '4×' },
  { color: '#f97316', label: '6×' },
  { color: '#ef4444', label: '10×+' },
] as const;

const DB_NAME = 'ski3d_season_activities_v1';
const DB_VERSION = 1;
const STORE_NAME = 'activities';
const MAX_STORED_POINTS = 2800;

const memoryStore = new Map<string, SeasonActivityRecord>();

export function createSeasonActivityId(prefix = 'act'): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

/**
 * Maps a YYYY-MM-DD date string to a Northern Hemisphere ski season key (Oct–Sep).
 * Example: 2026-12-21 -> "2026/27", 2027-02-15 -> "2026/27".
 */
export function getSeasonKeyFromDate(dateStr: string): string {
  const parts = dateStr.split('-').map(Number);
  const year = Number.isFinite(parts[0]) ? parts[0] : new Date().getFullYear();
  const month = Number.isFinite(parts[1]) ? parts[1] : 1;
  const startYear = month >= 10 ? year : year - 1;
  const endShort = String((startYear + 1) % 100).padStart(2, '0');
  return `${startYear}/${endShort}`;
}

export function formatJstDateFromMs(ms: number): string {
  const safeMs = Number.isFinite(ms) ? ms : Date.now();
  const parts = new Intl.DateTimeFormat('sv-SE', {
    timeZone: getActiveTimeZone(),
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date(safeMs));
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '01';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

/**
 * Matches track centroid against the 81 Japanese resorts catalog (within maxDistKm).
 */
export function detectResortIdFromPoints(
  points: ReadonlyArray<{ lat: number; lon: number }>,
  maxDistKm = 15,
): string | null {
  if (points.length === 0) return null;
  let sumLat = 0;
  let sumLon = 0;
  for (const p of points) {
    sumLat += p.lat;
    sumLon += p.lon;
  }
  const cLat = sumLat / points.length;
  const cLon = sumLon / points.length;

  let bestId: string | null = null;
  let bestDistM = maxDistKm * 1000;
  for (const [id, loc] of Object.entries(RESORT_LOCATIONS)) {
    const d = haversineDistanceM(cLat, cLon, loc.lat, loc.lon);
    if (d <= bestDistM) {
      bestDistM = d;
      bestId = id;
    }
  }
  return bestId;
}

function downsampleRawPoints(
  points: ReadonlyArray<RawTrackPoint>,
  maxPoints = MAX_STORED_POINTS,
): RawTrackPoint[] {
  if (points.length <= maxPoints) return points.slice();
  const out: RawTrackPoint[] = [];
  const step = (points.length - 1) / (maxPoints - 1);
  for (let i = 0; i < maxPoints; i++) {
    out.push(points[Math.round(i * step)]);
  }
  return out;
}

/**
 * Parses GPX 1.1 or Garmin TCX XML text into raw track points + inferred title.
 */
export function parseTrackXmlFile(
  xmlText: string,
  fallbackTitle = 'Activity',
): { title: string; points: RawTrackPoint[] } {
  const parser = new DOMParser();
  const doc = parser.parseFromString(xmlText, 'application/xml');
  if (doc.querySelector('parsererror')) {
    throw new Error('Invalid GPX / TCX XML file');
  }

  const getByLocalName = (parent: Document | Element, name: string): Element[] => {
    const byNs =
      typeof parent.getElementsByTagNameNS === 'function'
        ? Array.from(parent.getElementsByTagNameNS('*', name))
        : [];
    return byNs.length > 0 ? byNs : Array.from(parent.getElementsByTagName(name));
  };

  const rootName = doc.documentElement?.localName?.toLowerCase() ?? '';
  const points: RawTrackPoint[] = [];
  let title = fallbackTitle;

  const tcxTrackpoints = getByLocalName(doc, 'Trackpoint');
  if (rootName === 'trainingcenterdatabase' || tcxTrackpoints.length > 0) {
    // Garmin / Strava TCX format
    const notesEl = getByLocalName(doc, 'Notes')[0] ?? getByLocalName(doc, 'Id')[0];
    if (notesEl?.textContent?.trim()) title = notesEl.textContent.trim();
    const tps = tcxTrackpoints;
    let fallbackTime = Date.now() - tps.length * 2000;
    for (const tp of tps) {
      const latText = getByLocalName(tp, 'LatitudeDegrees')[0]?.textContent;
      const lonText = getByLocalName(tp, 'LongitudeDegrees')[0]?.textContent;
      if (!latText || !lonText) continue;
      const lat = Number(latText);
      const lon = Number(lonText);
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
      const eleRaw = Number(getByLocalName(tp, 'AltitudeMeters')[0]?.textContent ?? '0');
      const timeStr = getByLocalName(tp, 'Time')[0]?.textContent?.trim();
      const parsedTime = timeStr ? Date.parse(timeStr) : NaN;
      const timeMs = Number.isFinite(parsedTime) ? parsedTime : fallbackTime;
      fallbackTime = timeMs + 2000;
      points.push({
        lat,
        lon,
        ele: Number.isFinite(eleRaw) ? eleRaw : 0,
        timeMs,
      });
    }
  } else {
    // GPX 1.1 (<trkpt> or <rtept>, supporting prefixed/namespaced GPX XML)
    const trkEl = getByLocalName(doc, 'trk')[0];
    const metaEl = getByLocalName(doc, 'metadata')[0];
    const rteEl = getByLocalName(doc, 'rte')[0];
    const trkName =
      (trkEl ? getByLocalName(trkEl, 'name')[0]?.textContent?.trim() : '') ||
      (metaEl ? getByLocalName(metaEl, 'name')[0]?.textContent?.trim() : '') ||
      (rteEl ? getByLocalName(rteEl, 'name')[0]?.textContent?.trim() : '');
    if (trkName) title = trkName;

    let nodes = getByLocalName(doc, 'trkpt');
    if (nodes.length === 0) {
      nodes = getByLocalName(doc, 'rtept');
    }
    let fallbackTime = Date.now() - nodes.length * 2000;
    for (const pt of nodes) {
      const lat = Number(pt.getAttribute('lat'));
      const lon = Number(pt.getAttribute('lon'));
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
      const eleText = getByLocalName(pt, 'ele')[0]?.textContent;
      const ele = eleText ? Number(eleText) : 0;
      const timeStr = getByLocalName(pt, 'time')[0]?.textContent?.trim();
      const parsedTime = timeStr ? Date.parse(timeStr) : NaN;
      const timeMs = Number.isFinite(parsedTime) ? parsedTime : fallbackTime;
      fallbackTime = timeMs + 2000;
      points.push({
        lat,
        lon,
        ele: Number.isFinite(ele) ? ele : 0,
        timeMs,
      });
    }
  }

  if (points.length < 2) {
    throw new Error('Track file contains fewer than 2 valid GPS points');
  }

  // Ensure monotonic timestamps
  points.sort((a, b) => a.timeMs - b.timeMs);
  return { title, points };
}

/**
 * Computes activity stats (runs, vertical drop, max speed, best run) and builds a SeasonActivityRecord.
 */
export function buildSeasonActivityRecord(options: {
  id?: string;
  title: string;
  points: ReadonlyArray<RawTrackPoint>;
  activityMode?: ReliveActivityMode;
  resortId?: string | null;
  isDemo?: boolean;
}): SeasonActivityRecord {
  const mode = options.activityMode ?? 'ski';
  const storedPoints = downsampleRawPoints(options.points);
  const processed = processReliveTrack(storedPoints, {
    id: options.id ?? 'tmp',
    name: options.title,
    color: '#0ea5e9',
    activityMode: mode,
    privacyMaskMeters: 0,
    stepMeters: 12,
  });

  const bestRunHighlight = processed.highlights.find((h) => h.kind === 'best_run');
  const bestRunDescentM = bestRunHighlight
    ? Math.round(bestRunHighlight.value)
    : Math.round(processed.stats.totalDescentM);

  const firstTimeMs = storedPoints[0]?.timeMs ?? Date.now();
  const dateStr = formatJstDateFromMs(firstTimeMs);
  const seasonKey = getSeasonKeyFromDate(dateStr);
  const resortId =
    options.resortId !== undefined ? options.resortId : detectResortIdFromPoints(storedPoints);

  return {
    id: options.id ?? createSeasonActivityId(),
    title: options.title.trim() || `Ski ${dateStr}`,
    dateStr,
    seasonKey,
    activityMode: mode,
    resortId,
    stats: {
      totalDistanceM: Math.round(processed.stats.totalDistanceM),
      totalDescentM: Math.round(processed.stats.totalDescentM),
      totalAscentM: Math.round(processed.stats.totalAscentM),
      maxSpeedKmh: Math.round(processed.stats.maxSpeedKmh * 10) / 10,
      maxEleM: Math.round(processed.stats.maxEleM),
      minEleM: Math.round(processed.stats.minEleM),
      durationSec: Math.round(processed.stats.durationSec),
      runCount: processed.stats.runCount,
      bestRunDescentM,
    },
    points: storedPoints,
    createdAtMs: Date.now(),
    isDemo: options.isDemo,
  };
}

/**
 * Computes smoothed 2D spatial pass-density grid across multiple activities for 3D heatmap rendering.
 * By default filters to descent/moving segments unless includeLifts is true.
 */
export function computeHeatmapGrid(
  activities: ReadonlyArray<SeasonActivityRecord>,
  options?: {
    cellSizeM?: number;
    includeLifts?: boolean;
    originLat?: number;
    originLon?: number;
  },
): HeatmapGridResult {
  const cellSizeM = options?.cellSizeM ?? 20;
  const includeLifts = options?.includeLifts ?? false;

  if (activities.length === 0) {
    return { tracks: [], maxPasses: 0, totalSamplePoints: 0 };
  }

  // Pick a local tangent origin
  const firstPt = activities[0]?.points[0];
  const originLat = options?.originLat ?? firstPt?.lat ?? 36.7;
  const originLon = options?.originLon ?? firstPt?.lon ?? 138.0;
  const metersPerLon = 111320 * Math.cos((originLat * Math.PI) / 180);

  const toCell = (lat: number, lon: number): [number, number] => {
    const x = (lon - originLon) * metersPerLon;
    const z = (originLat - lat) * 110950;
    return [Math.floor(x / cellSizeM), Math.floor(z / cellSizeM)];
  };

  // Process each activity and accumulate distinct-pass counts per spatial cell
  const cellHits = new Map<string, number>();
  const processedList: Array<{
    act: SeasonActivityRecord;
    pts: Array<{ pt: RelivePoint; breakBefore: boolean }>;
  }> = [];

  // Assign stable color per unique date
  const sortedDates = Array.from(new Set(activities.map((a) => a.dateStr))).sort();
  const dateColorMap = new Map<string, string>();
  sortedDates.forEach((d, idx) => {
    dateColorMap.set(d, DAY_PALETTE[idx % DAY_PALETTE.length]);
  });

  for (const act of activities) {
    const proc = processReliveTrack(act.points, {
      id: act.id,
      name: act.title,
      color: dateColorMap.get(act.dateStr) ?? DAY_PALETTE[0],
      activityMode: act.activityMode,
      privacyMaskMeters: 0,
      stepMeters: 12,
    });
    const kept: Array<{ pt: RelivePoint; breakBefore: boolean }> = [];
    let skippedSinceLast = false;
    let prevKept: RelivePoint | null = null;
    for (const pt of proc.points) {
      if (!includeLifts && pt.segment === 'lift') {
        skippedSinceLast = true;
        continue;
      }
      const jumped =
        prevKept !== null &&
        haversineDistanceM(prevKept.lat, prevKept.lon, pt.lat, pt.lon) > 250;
      const breakBefore = prevKept !== null && (skippedSinceLast || jumped);
      kept.push({ pt, breakBefore });
      prevKept = pt;
      skippedSinceLast = false;
    }
    processedList.push({ act, pts: kept });

    // Count distinct passes (a track staying in the same cell for adjacent samples counts once per pass)
    let lastKey = '';
    for (const { pt, breakBefore } of kept) {
      if (breakBefore) lastKey = '';
      const [cx, cz] = toCell(pt.lat, pt.lon);
      const key = `${cx},${cz}`;
      if (key !== lastKey) {
        cellHits.set(key, (cellHits.get(key) ?? 0) + 1);
        lastKey = key;
      }
    }
  }

  // 3x3 Gaussian-weighted smoothing for continuous visual heat transitions
  const smoothed = new Map<string, number>();
  let maxSmooth = 1;
  let maxRawPasses = 1;

  for (const [key, rawCount] of cellHits.entries()) {
    if (rawCount > maxRawPasses) maxRawPasses = rawCount;
    const [cx, cz] = key.split(',').map(Number);
    let weighted = 0;
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const w = dx === 0 && dz === 0 ? 1.0 : dx === 0 || dz === 0 ? 0.45 : 0.2;
        weighted += (cellHits.get(`${cx + dx},${cz + dz}`) ?? 0) * w;
      }
    }
    const normWeighted = weighted / 3.6;
    smoothed.set(key, normWeighted);
    if (normWeighted > maxSmooth) maxSmooth = normWeighted;
  }

  const denom = Math.max(1, Math.log1p(Math.max(maxSmooth, 4)));
  let totalSamplePoints = 0;

  const tracks: HeatmapTrackRenderData[] = processedList.map(({ act, pts }) => {
    totalSamplePoints += pts.length;
    const samples: HeatmapPointSample[] = pts.map(({ pt, breakBefore }) => {
      const [cx, cz] = toCell(pt.lat, pt.lon);
      const key = `${cx},${cz}`;
      const sm = smoothed.get(key) ?? 1;
      const raw = cellHits.get(key) ?? 1;
      // Log scale keeps 1x tracks visible blue while 6x-10x+ tracks glow red-hot
      const heat = Math.max(0.08, Math.min(1, Math.log1p(sm) / denom));
      return {
        lat: pt.lat,
        lon: pt.lon,
        ele: pt.ele,
        speedKmh: pt.speedKmh,
        segment: pt.segment,
        heat,
        passCount: raw,
        ...(breakBefore ? { breakBefore: true } : {}),
      };
    });
    return {
      id: act.id,
      dateStr: act.dateStr,
      dayColor: dateColorMap.get(act.dateStr) ?? DAY_PALETTE[0],
      points: samples,
    };
  });

  return {
    tracks,
    maxPasses: maxRawPasses,
    totalSamplePoints,
  };
}

/**
 * Matches multi-day GPS tracks against official resort piste geometries to compute Run Bagging
 * (trail completion percentage, per-difficulty progress, ride counts, and top speed per run).
 */
export function computeRunBagging(
  pistes: ReadonlyArray<ResortPisteGeometry>,
  activities: ReadonlyArray<SeasonActivityRecord>,
  origin: { lat: number; lon: number },
  matchRadiusM = 48,
): RunBaggingSummary {
  const validPistes = pistes.filter((p) => p.name && p.name.trim().length > 0 && p.points.length >= 2);
  const byLevel: Record<number, { total: number; completed: number }> = {
    1: { total: 0, completed: 0 },
    2: { total: 0, completed: 0 },
    3: { total: 0, completed: 0 },
  };
  for (const p of validPistes) {
    const bucket = Math.floor(p.level); // European blue (1.5) counts as beginner
    if (byLevel[bucket]) byLevel[bucket].total += 1;
  }

  if (validPistes.length === 0 || activities.length === 0) {
    return {
      totalRuns: validPistes.length,
      completedRuns: 0,
      completionPct: 0,
      byLevel,
      items: validPistes.map((p) => ({
        id: p.id,
        name: p.name,
        level: p.level,
        length: p.length,
        completed: false,
        coverageRatio: 0,
        rideCount: 0,
        maxSpeedKmh: 0,
      })),
    };
  }

  const metersPerLon = 111320 * Math.cos((origin.lat * Math.PI) / 180);
  const cellM = matchRadiusM;
  const rSq = matchRadiusM * matchRadiusM;

  // Spatial hash of track points grouped by activity
  interface HashedTrackPt {
    x: number;
    z: number;
    speedKmh: number;
    actIdx: number;
    passToken: number;
  }
  const grid = new Map<string, HashedTrackPt[]>();

  activities.forEach((act, actIdx) => {
    const proc = processReliveTrack(act.points, {
      id: act.id,
      name: act.title,
      color: '#0ea5e9',
      activityMode: act.activityMode,
      privacyMaskMeters: 0,
      stepMeters: 15,
    });
    let passToken = 0;
    let inRun = false;
    for (const pt of proc.points) {
      if (pt.segment === 'lift') {
        if (inRun) {
          inRun = false;
          passToken += 1;
        }
        continue;
      }
      inRun = true;
      const x = (pt.lon - origin.lon) * metersPerLon;
      const z = (origin.lat - pt.lat) * 110950;
      const cx = Math.floor(x / cellM);
      const cz = Math.floor(z / cellM);
      const key = `${cx},${cz}`;
      let bucket = grid.get(key);
      if (!bucket) {
        bucket = [];
        grid.set(key, bucket);
      }
      bucket.push({ x, z, speedKmh: pt.speedKmh, actIdx, passToken });
    }
  });

  const items: RunBaggingItem[] = [];
  let completedRuns = 0;

  for (const piste of validPistes) {
    // Subsample piste vertices if very dense to keep matching O(N) fast
    const stride = Math.max(1, Math.floor(piste.points.length / 40));
    const sampled: Array<[number, number]> = [];
    for (let i = 0; i < piste.points.length; i += stride) {
      sampled.push(piste.points[i]);
    }
    const lastPt = piste.points[piste.points.length - 1];
    if (sampled[sampled.length - 1] !== lastPt) sampled.push(lastPt);

    let matchedVerts = 0;
    let maxSpeed = 0;
    const passHitCounts = new Map<string, number>();

    for (const [px, pz] of sampled) {
      const cx = Math.floor(px / cellM);
      const cz = Math.floor(pz / cellM);
      let vertHit = false;
      const seenPassesThisVert = new Set<string>();

      for (let dx = -1; dx <= 1; dx++) {
        for (let dz = -1; dz <= 1; dz++) {
          const bucket = grid.get(`${cx + dx},${cz + dz}`);
          if (!bucket) continue;
          for (const tp of bucket) {
            const distSq = (tp.x - px) * (tp.x - px) + (tp.z - pz) * (tp.z - pz);
            if (distSq <= rSq) {
              vertHit = true;
              if (tp.speedKmh > maxSpeed) maxSpeed = tp.speedKmh;
              const pKey = `${tp.actIdx}:${tp.passToken}`;
              if (!seenPassesThisVert.has(pKey)) {
                seenPassesThisVert.add(pKey);
                passHitCounts.set(pKey, (passHitCounts.get(pKey) ?? 0) + 1);
              }
            }
          }
        }
      }
      if (vertHit) matchedVerts += 1;
    }

    const coverageRatio = sampled.length > 0 ? matchedVerts / sampled.length : 0;
    const minVertsForPass = Math.max(2, Math.ceil(sampled.length * 0.25));
    let rideCount = 0;
    for (const hits of passHitCounts.values()) {
      if (hits >= minVertsForPass) rideCount += 1;
    }

    const completed = coverageRatio >= 0.35 || (matchedVerts >= 3 && coverageRatio >= 0.25);
    if (completed) {
      completedRuns += 1;
      const bucket = Math.floor(piste.level);
      if (byLevel[bucket]) byLevel[bucket].completed += 1;
      if (rideCount === 0) rideCount = 1;
    }

    items.push({
      id: piste.id,
      name: piste.name,
      level: piste.level,
      length: piste.length,
      completed,
      coverageRatio: Math.round(coverageRatio * 100) / 100,
      rideCount,
      maxSpeedKmh: Math.round(maxSpeed * 10) / 10,
    });
  }

  // Sort: completed first (by rideCount desc), then uncompleted by difficulty & length
  items.sort((a, b) => {
    if (a.completed !== b.completed) return a.completed ? -1 : 1;
    if (a.completed && b.rideCount !== a.rideCount) return b.rideCount - a.rideCount;
    return a.level - b.level || b.length - a.length;
  });

  const completionPct =
    validPistes.length > 0 ? Math.round((completedRuns / validPistes.length) * 100) : 0;

  return {
    totalRuns: validPistes.length,
    completedRuns,
    completionPct,
    byLevel,
    items,
  };
}

/**
 * Aggregates multi-day activities into Season Wrapped summary metrics & resort leaderboard.
 */
export function computeSeasonSummary(
  activities: ReadonlyArray<SeasonActivityRecord>,
  seasonFilter = 'all',
): SeasonRecapSummary {
  const filtered =
    seasonFilter === 'all'
      ? activities
      : activities.filter((a) => a.seasonKey === seasonFilter);

  const daySet = new Set<string>();
  const resortMap = new Map<
    string,
    {
      days: Set<string>;
      activities: number;
      descentM: number;
      distanceM: number;
      runs: number;
      maxSpeedKmh: number;
    }
  >();

  let totalDescentM = 0;
  let totalAscentM = 0;
  let totalDistanceM = 0;
  let totalRuns = 0;
  let maxSpeedKmh = 0;
  let maxEleM = 0;
  let bestRunDescentM = 0;
  let totalDurationSec = 0;

  for (const act of filtered) {
    daySet.add(act.dateStr);
    totalDescentM += act.stats.totalDescentM;
    totalAscentM += act.stats.totalAscentM;
    totalDistanceM += act.stats.totalDistanceM;
    totalRuns += act.stats.runCount;
    if (act.stats.maxSpeedKmh > maxSpeedKmh) maxSpeedKmh = act.stats.maxSpeedKmh;
    if (act.stats.maxEleM > maxEleM) maxEleM = act.stats.maxEleM;
    if (act.stats.bestRunDescentM > bestRunDescentM) bestRunDescentM = act.stats.bestRunDescentM;
    totalDurationSec += act.stats.durationSec;

    if (act.resortId) {
      let entry = resortMap.get(act.resortId);
      if (!entry) {
        entry = {
          days: new Set(),
          activities: 0,
          descentM: 0,
          distanceM: 0,
          runs: 0,
          maxSpeedKmh: 0,
        };
        resortMap.set(act.resortId, entry);
      }
      entry.days.add(act.dateStr);
      entry.activities += 1;
      entry.descentM += act.stats.totalDescentM;
      entry.distanceM += act.stats.totalDistanceM;
      entry.runs += act.stats.runCount;
      if (act.stats.maxSpeedKmh > entry.maxSpeedKmh) entry.maxSpeedKmh = act.stats.maxSpeedKmh;
    }
  }

  const resortVisits: ResortVisitSummary[] = Array.from(resortMap.entries())
    .map(([resortId, v]) => ({
      resortId,
      days: v.days.size,
      activities: v.activities,
      descentM: Math.round(v.descentM),
      distanceM: Math.round(v.distanceM),
      runs: v.runs,
      maxSpeedKmh: Math.round(v.maxSpeedKmh * 10) / 10,
    }))
    .sort((a, b) => b.days - a.days || b.descentM - a.descentM);

  return {
    seasonKey: seasonFilter,
    activeDays: daySet.size,
    activityCount: filtered.length,
    totalDescentM: Math.round(totalDescentM),
    totalAscentM: Math.round(totalAscentM),
    totalDistanceM: Math.round(totalDistanceM),
    totalRuns,
    maxSpeedKmh: Math.round(maxSpeedKmh * 10) / 10,
    maxEleM: Math.round(maxEleM),
    bestRunDescentM: Math.round(bestRunDescentM),
    totalDurationSec: Math.round(totalDurationSec),
    resortsUnlocked: resortVisits.length,
    totalCatalogResorts: Object.keys(RESORT_LOCATIONS).length,
    resortVisits,
  };
}

/**
 * Generates realistic multi-day demo activities along actual piste geometries of the current resort
 * so users can immediately preview 3D heatmaps, Run Bagging, and Season Wrapped.
 */
export function buildDemoSeasonActivitiesForResort(
  resortId: string,
  pistes: ReadonlyArray<ResortPisteGeometry>,
  origin: { lat: number; lon: number },
  surface: (x: number, z: number) => number,
): SeasonActivityRecord[] {
  const named = pistes
    .filter((p) => p.name && p.points.length >= 4 && p.length >= 250)
    .sort((a, b) => b.length - a.length);
  if (named.length === 0) return [];

  const metersPerLon = 111320 * Math.cos((origin.lat * Math.PI) / 180);
  const toGeo = (x: number, z: number) => ({
    lat: origin.lat - z / 110950,
    lon: origin.lon + x / metersPerLon,
  });

  const pickPistes = (indices: number[]) =>
    indices.map((idx) => named[idx % named.length]).filter(Boolean);

  const dayConfigs = [
    {
      offsetDays: -14,
      title: 'Day 1 · Powder Warmup',
      pisteList: pickPistes([0, 1, 0, 2, 1]),
      speedScale: 1.0,
    },
    {
      offsetDays: -13,
      title: 'Day 2 · Peak Exploration',
      pisteList: pickPistes([0, 2, 3, 4, 0, 1]),
      speedScale: 1.15,
    },
    {
      offsetDays: -6,
      title: 'Day 3 · Bluebird Cruising',
      pisteList: pickPistes([0, 1, 5, 2, 0]),
      speedScale: 1.25,
    },
  ];

  const baseDateMs = Date.UTC(2026, 11, 28, 0, 0, 0); // 2026-12-28 09:00 JST

  return dayConfigs.map((cfg, dayIdx) => {
    const rawPts: RawTrackPoint[] = [];
    let tMs = baseDateMs + cfg.offsetDays * 86_400_000;

    for (let rIdx = 0; rIdx < cfg.pisteList.length; rIdx++) {
      const piste = cfg.pisteList[rIdx];
      // Ensure downhill order (top elevation -> bottom elevation)
      const firstY = surface(piste.points[0][0], piste.points[0][1]);
      const lastY = surface(
        piste.points[piste.points.length - 1][0],
        piste.points[piste.points.length - 1][1],
      );
      const ordered = firstY >= lastY ? piste.points : [...piste.points].reverse();

      // Add a synthetic uphill lift connector from previous bottom to next top at realistic lift speed (~3.8 m/s)
      if (rawPts.length > 0) {
        const prev = rawPts[rawPts.length - 1];
        const nextTop = ordered[0];
        const nextGeo = toGeo(nextTop[0], nextTop[1]);
        const nextEle = surface(nextTop[0], nextTop[1]);
        const liftDistM = Math.max(
          80,
          haversineDistanceM(prev.lat, prev.lon, nextGeo.lat, nextGeo.lon),
        );
        const liftSteps = Math.max(8, Math.min(24, Math.ceil(liftDistM / 90)));
        const stepMs = Math.max(12_000, Math.round(((liftDistM / 3.8) * 1000) / liftSteps));
        for (let s = 1; s <= liftSteps; s++) {
          const frac = s / liftSteps;
          tMs += stepMs;
          rawPts.push({
            lat: prev.lat + (nextGeo.lat - prev.lat) * frac,
            lon: prev.lon + (nextGeo.lon - prev.lon) * frac,
            ele: prev.ele + (nextEle - prev.ele) * frac,
            timeMs: tMs,
          });
        }
      }

      // Slight lateral carving jitter per lap so overlapping passes look organic
      const lateralOffsetM = ((dayIdx * 3 + rIdx) % 5 - 2) * 3.0;
      const runSpeedMs = Math.min(15.5, (10.0 + (rIdx % 3) * 1.4) * cfg.speedScale); // ~36–56 km/h
      for (let i = 0; i < ordered.length; i++) {
        const [wx, wz] = ordered[i];
        const px = wx + lateralOffsetM * Math.cos(i * 0.4);
        const pz = wz + lateralOffsetM * Math.sin(i * 0.4);
        const geo = toGeo(px, pz);
        const ele = surface(px, pz);
        const prev = rawPts[rawPts.length - 1];
        if (prev) {
          const segDist = haversineDistanceM(prev.lat, prev.lon, geo.lat, geo.lon);
          const dtMs = Math.max(1200, Math.round((segDist / runSpeedMs) * 1000));
          tMs += dtMs;
        }
        rawPts.push({ lat: geo.lat, lon: geo.lon, ele, timeMs: tMs });
      }
    }

    return buildSeasonActivityRecord({
      id: `demo-v2-${resortId}-d${dayIdx + 1}`,
      title: cfg.title,
      points: rawPts,
      activityMode: 'ski',
      resortId,
      isDemo: true,
    });
  });
}

// ---------- IndexedDB persistence ----------

function hasIndexedDb(): boolean {
  return typeof indexedDB !== 'undefined' && indexedDB !== null;
}

function openSeasonDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Season DB open failed'));
  });
}

export async function saveSeasonActivities(
  records: ReadonlyArray<SeasonActivityRecord>,
): Promise<void> {
  if (records.length === 0) return;
  if (!hasIndexedDb()) {
    for (const r of records) memoryStore.set(r.id, r);
    return;
  }
  const db = await openSeasonDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      for (const r of records) store.put(r);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Season DB write failed'));
    });
  } finally {
    db.close();
  }
}

export async function listSeasonActivities(): Promise<SeasonActivityRecord[]> {
  if (!hasIndexedDb()) {
    return Array.from(memoryStore.values()).sort(
      (a, b) => b.dateStr.localeCompare(a.dateStr) || b.createdAtMs - a.createdAtMs,
    );
  }
  const db = await openSeasonDb();
  try {
    const items = await new Promise<SeasonActivityRecord[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => resolve((req.result as SeasonActivityRecord[]) ?? []);
      req.onerror = () => reject(req.error ?? new Error('Season DB read failed'));
    });
    return items.sort(
      (a, b) => b.dateStr.localeCompare(a.dateStr) || b.createdAtMs - a.createdAtMs,
    );
  } finally {
    db.close();
  }
}

export async function deleteSeasonActivity(id: string): Promise<void> {
  if (!hasIndexedDb()) {
    memoryStore.delete(id);
    return;
  }
  const db = await openSeasonDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Season DB delete failed'));
    });
  } finally {
    db.close();
  }
}

export async function clearSeasonActivities(): Promise<void> {
  if (!hasIndexedDb()) {
    memoryStore.clear();
    return;
  }
  const db = await openSeasonDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Season DB clear failed'));
    });
  } finally {
    db.close();
  }
}

/**
 * Imports saved Relive project tracks into the Season Activity store (deduplicated by ID).
 */
export async function importActivitiesFromReliveProjects(): Promise<SeasonActivityRecord[]> {
  const projects = await listReliveProjects();
  const imported: SeasonActivityRecord[] = [];
  for (const proj of projects) {
    const primary = proj.rawTracks.find((t) => t.isSelf) ?? proj.rawTracks[0];
    if (!primary || primary.points.length < 2) continue;
    imported.push(
      buildSeasonActivityRecord({
        id: `relive-${proj.id}`,
        title: proj.title || primary.name,
        points: primary.points,
        activityMode: primary.activityMode,
        resortId: proj.resortId ?? undefined,
      }),
    );
  }
  if (imported.length > 0) {
    await saveSeasonActivities(imported);
  }
  return imported;
}
