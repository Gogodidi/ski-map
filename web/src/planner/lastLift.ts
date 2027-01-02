import { getActiveTimeZone } from '../core/timeZone.ts';
import { haversineDistanceM } from './reliveTrackProcessor.ts';

export type LastLiftUrgency = 'safe' | 'caution' | 'urgent' | 'missed';
export type LastLiftDifficultyFilter = 'any' | 'no-advanced' | 'beginner';

export interface ResortRunLike {
  id: string;
  kind: 'piste' | 'lift' | string;
  name?: string | null;
  level?: number;
  length?: number;
  top?: number;
  bottom?: number;
  seconds?: number | null;
  start: { lat: number; lon: number };
  end: { lat: number; lon: number };
}

export interface ReturnBaseCandidate {
  id: string;
  kind: 'lift' | 'piste';
  at: 'start' | 'end';
  name: string;
  elevationM: number;
  lat: number;
  lon: number;
}

export interface LastLiftConfig {
  enabled: boolean;
  baseId: string | null;
  /** The stay at the time `baseId` was chosen: a new stay brings its own lift. */
  baseForStay?: string | null;
  closingMinutes: number; // JST minutes since midnight, e.g. 960 = 16:00
  filter: LastLiftDifficultyFilter;
  fromId: string | null; // optional manual override; null = auto GPS or summit
  simulatedNowMinutes: number | null; // null = real JST clock
}

export interface LastLiftStatus {
  nowMinutes: number;
  closingMinutes: number;
  remainingMinutes: number;
  estimatedRouteMinutes: number | null;
  bufferMinutes: number | null;
  urgency: LastLiftUrgency;
  liftCount: number;
  pisteCount: number;
}

const STORAGE_PREFIX = 'ski3d.lastLift.v1.';

export const CLOSING_PRESETS: ReadonlyArray<{ label: string; minutes: number }> = [
  { label: '15:30', minutes: 15 * 60 + 30 },
  { label: '16:00', minutes: 16 * 60 },
  { label: '16:30', minutes: 16 * 60 + 30 },
  { label: '17:00', minutes: 17 * 60 },
  { label: '20:30', minutes: 20 * 60 + 30 },
];

export function formatMinutesHHmm(totalMinutes: number): string {
  const norm = ((Math.round(totalMinutes) % 1440) + 1440) % 1440;
  const hh = Math.floor(norm / 60);
  const mm = norm % 60;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

export function parseHHmmToMinutes(value: string): number | null {
  const m = value.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  const hh = Number(m[1]);
  const mm = Number(m[2]);
  if (hh < 0 || hh > 23 || mm < 0 || mm > 59) return null;
  return hh * 60 + mm;
}

export function getJstCurrentMinutes(now: Date = new Date()): number {
  const parts = new Intl.DateTimeFormat('sv-SE', {
    timeZone: getActiveTimeZone(),
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(now);
  const hhRaw = Number(parts.find((p) => p.type === 'hour')?.value ?? '12');
  const hh = hhRaw === 24 ? 0 : hhRaw;
  const mm = Number(parts.find((p) => p.type === 'minute')?.value ?? '0');
  return hh * 60 + mm;
}

/**
 * Extracts return-to-base candidates (primarily lower lift base stations, sorted lowest elevation first).
 */
export function extractReturnBaseCandidates(
  runs: ReadonlyArray<ResortRunLike>,
): ReturnBaseCandidate[] {
  const lifts = runs.filter(
    (r) => r.kind === 'lift' && r.name && r.name.trim().length > 0 && r.start,
  );
  const seenNames = new Set<string>();
  const candidates: ReturnBaseCandidate[] = [];

  for (const lift of lifts) {
    const cleanName = lift.name!.trim();
    const dedupeKey = cleanName.toLowerCase();
    if (seenNames.has(dedupeKey)) continue;
    seenNames.add(dedupeKey);
    const baseEle = Math.round(
      typeof lift.bottom === 'number' && Number.isFinite(lift.bottom) ? lift.bottom : 0,
    );
    candidates.push({
      id: lift.id,
      kind: 'lift',
      at: 'start',
      name: cleanName,
      elevationM: baseEle,
      lat: lift.start.lat,
      lon: lift.start.lon,
    });
  }

  // Sort lowest base elevation first (most likely parking / village gondola bases)
  candidates.sort((a, b) => a.elevationM - b.elevationM || a.name.localeCompare(b.name));
  return candidates;
}

/**
 * Extracts selectable starting points (summit / upper lift terminals & pistes) sorted highest first.
 */
export function extractStartPointCandidates(
  runs: ReadonlyArray<ResortRunLike>,
): ReturnBaseCandidate[] {
  const seen = new Set<string>();
  const list: ReturnBaseCandidate[] = [];

  for (const r of runs) {
    if (!r.name || !r.name.trim()) continue;
    if (r.kind !== 'lift' && !(r.kind === 'piste' && (r.level ?? 0) <= 3)) continue;
    const cleanName = r.name.trim();
    const key = `${r.kind}:${cleanName.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);

    const isLift = r.kind === 'lift';
    const topEle = Math.round(
      typeof r.top === 'number' && Number.isFinite(r.top) ? r.top : 0,
    );
    const anchor = isLift ? r.end : r.start;
    list.push({
      id: r.id,
      kind: isLift ? 'lift' : 'piste',
      at: isLift ? 'end' : 'start',
      name: cleanName,
      elevationM: topEle,
      lat: anchor.lat,
      lon: anchor.lon,
    });
  }

  // Highest summits first
  list.sort((a, b) => b.elevationM - a.elevationM || a.name.localeCompare(b.name));
  return list;
}

/**
 * Finds the nearest run/lift node to the user's current GPS position.
 */
export function findNearestStartCandidate(
  candidates: ReadonlyArray<ReturnBaseCandidate>,
  lat: number,
  lon: number,
  maxDistanceM = 4000,
): ReturnBaseCandidate | null {
  let best: ReturnBaseCandidate | null = null;
  let bestDist = maxDistanceM;
  for (const c of candidates) {
    const d = haversineDistanceM(lat, lon, c.lat, c.lon);
    if (d <= bestDist) {
      bestDist = d;
      best = c;
    }
  }
  return best;
}

/** The chosen base counts until the stay changes. */
export function chosenBaseId(cfg: LastLiftConfig, stayId: string | null): string | null {
  return (cfg.baseForStay ?? null) === stayId ? cfg.baseId : null;
}

/**
 * Computes Last Lift countdown status, buffer minutes, and urgency tier.
 */
export function computeLastLiftStatus(options: {
  nowMinutes: number;
  closingMinutes: number;
  routeSeconds: number | null;
  steps?: ReadonlyArray<{ kind: string }>;
}): LastLiftStatus {
  const remainingMinutes = Math.round(options.closingMinutes - options.nowMinutes);
  const estimatedRouteMinutes =
    typeof options.routeSeconds === 'number' && Number.isFinite(options.routeSeconds)
      ? Math.max(1, Math.ceil(options.routeSeconds / 60))
      : null;

  const bufferMinutes =
    estimatedRouteMinutes !== null ? remainingMinutes - estimatedRouteMinutes : remainingMinutes;

  let urgency: LastLiftUrgency;
  if (remainingMinutes <= 0 || (bufferMinutes !== null && bufferMinutes < 0)) {
    urgency = 'missed';
  } else if (bufferMinutes < 10) {
    urgency = 'urgent';
  } else if (bufferMinutes < 25) {
    urgency = 'caution';
  } else {
    urgency = 'safe';
  }

  let liftCount = 0;
  let pisteCount = 0;
  for (const st of options.steps ?? []) {
    if (st.kind === 'lift') liftCount += 1;
    else if (st.kind === 'piste') pisteCount += 1;
  }

  return {
    nowMinutes: options.nowMinutes,
    closingMinutes: options.closingMinutes,
    remainingMinutes,
    estimatedRouteMinutes,
    bufferMinutes,
    urgency,
    liftCount,
    pisteCount,
  };
}

export function loadLastLiftConfig(resortId: string): Partial<LastLiftConfig> | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_PREFIX + resortId);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LastLiftConfig>;
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

export function saveLastLiftConfig(resortId: string, cfg: LastLiftConfig): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      STORAGE_PREFIX + resortId,
      JSON.stringify({
        enabled: cfg.enabled,
        baseId: cfg.baseId,
        baseForStay: cfg.baseForStay ?? null,
        closingMinutes: cfg.closingMinutes,
        filter: cfg.filter,
        fromId: cfg.fromId,
      }),
    );
  } catch {
    // Ignore storage quota errors
  }
}
