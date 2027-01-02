export interface RawTrackPoint {
  lat: number;
  lon: number;
  ele: number;
  timeMs: number;
}

/** Totals worked out by the app. The replay shows these instead of its own estimate. */
export interface ReliveTrackSummary {
  distanceM: number;
  dropM: number;
  maxSpeedKmh: number;
  runs: Array<{ startMs: number; endMs: number; dropM: number }>;
}

export type ReliveActivityMode = 'ski' | 'hike';
export type ReliveActivitySegmentKind = 'run' | 'lift' | 'stop' | 'move';
export type ReliveHighlightKind = 'peak' | 'top_speed' | 'best_run';
export type ReliveColorMode = 'speed' | 'slope';
export type ReliveFocusMode = 'self' | 'participant' | 'overview';
export type RelivePhase = 'intro' | 'follow' | 'highlight' | 'outro';

export interface ReliveCameraOffsets {
  zoomOffset: number; // -2..+2 (positive = closer)
  pitchOffsetDeg: number; // -20..+15 (negative = higher top-down, positive = lower chase)
  bearingOffsetDeg: number; // degrees orbit around rider
}

export const DEFAULT_CAMERA_OFFSETS: ReliveCameraOffsets = {
  zoomOffset: 0,
  pitchOffsetDeg: 0,
  bearingOffsetDeg: 0,
};

export interface RelivePoint {
  lat: number;
  lon: number;
  ele: number;
  timeMs: number;
  distM: number;
  speedKmh: number;
  slopeDeg: number;
  bearingDeg: number;
  segment: ReliveActivitySegmentKind;
  elevationGainM: number;
  elevationLossM: number;
}

export interface ReliveHighlight {
  kind: ReliveHighlightKind;
  pointIndex: number;
  trackTimeMs: number;
  lat: number;
  lon: number;
  ele: number;
  value: number;
  label: string;
}

export interface ReliveTrackStats {
  totalDistanceM: number;
  totalAscentM: number;
  totalDescentM: number;
  maxSpeedKmh: number;
  maxEleM: number;
  minEleM: number;
  durationSec: number;
  runCount: number;
}

export interface ReliveParticipantTrack {
  id: string;
  name: string;
  color: string;
  isSelf?: boolean;
  activityMode: ReliveActivityMode;
  points: RelivePoint[];
  highlights: ReliveHighlight[];
  stats: ReliveTrackStats;
  turnsEstimated?: boolean;
}

export interface ReliveResortRef {
  lat: number;
  lon: number;
  nearRadiusM?: number;
}

export interface ReliveEngineDecision {
  engine: 'three' | 'maplibre';
  resortId?: string;
  coverage: number;
}

export interface ReliveBounds {
  minLat: number;
  maxLat: number;
  minLon: number;
  maxLon: number;
  centerLat: number;
  centerLon: number;
}

export interface ReliveTimelineSegment {
  videoStartSec: number;
  videoEndSec: number;
  trackStartMs: number;
  trackEndMs: number;
  speedFactor: number;
  isLift: boolean;
  highlight?: ReliveHighlight;
}

export interface ReliveTimelineOptions {
  targetDurationSec?: number | null; // 30 | 60 | 90 | null (manual rate)
  playbackRate?: number; // 1 | 2 | 5 | 10
  skipLifts?: boolean;
  introSec?: number;
  outroSec?: number;
}

export interface ReliveTimeline {
  participants: ReliveParticipantTrack[];
  bounds: ReliveBounds;
  introSec: number;
  outroSec: number;
  followSec: number;
  totalVideoSec: number;
  trackStartMs: number;
  trackEndMs: number;
  segments: ReliveTimelineSegment[];
}

export interface ReliveParticipantSample {
  id: string;
  name: string;
  color: string;
  isSelf?: boolean;
  point: RelivePoint;
  pointIndex: number;
  visibleCount: number; // number of track points drawn so far (inclusive)
  progress: number; // 0..1 of this participant's track
}

export interface ReliveFrameSample {
  videoTimeSec: number;
  videoProgress: number;
  trackTimeMs: number;
  phase: RelivePhase;
  phaseProgress: number; // 0..1 within current phase
  activeHighlight: ReliveHighlight | null;
  participants: ReliveParticipantSample[];
  primary: ReliveParticipantSample;
}

const EARTH_RADIUS_M = 6371000;
const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;

export function haversineDistanceM(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const dLat = (lat2 - lat1) * DEG_TO_RAD;
  const dLon = (lon2 - lon1) * DEG_TO_RAD;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1 * DEG_TO_RAD) *
      Math.cos(lat2 * DEG_TO_RAD) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  return 2 * EARTH_RADIUS_M * Math.atan2(Math.sqrt(a), Math.sqrt(Math.max(0, 1 - a)));
}

export function computeBearingDeg(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const p1 = lat1 * DEG_TO_RAD;
  const p2 = lat2 * DEG_TO_RAD;
  const dL = (lon2 - lon1) * DEG_TO_RAD;
  const y = Math.sin(dL) * Math.cos(p2);
  const x =
    Math.cos(p1) * Math.sin(p2) -
    Math.sin(p1) * Math.cos(p2) * Math.cos(dL);
  const deg = Math.atan2(y, x) * RAD_TO_DEG;
  return (deg + 360) % 360;
}

export function normalizeAngleDeltaDeg(fromDeg: number, toDeg: number): number {
  let delta = ((toDeg - fromDeg) % 360 + 540) % 360 - 180;
  if (delta === -180) delta = 180;
  return delta;
}

export function speedToColor(speedKmh: number): string {
  const t = Math.max(0, Math.min(1, speedKmh / 65));
  if (t < 0.35) {
    return lerpHex('#22c55e', '#facc15', t / 0.35);
  }
  if (t < 0.7) {
    return lerpHex('#facc15', '#f97316', (t - 0.35) / 0.35);
  }
  return lerpHex('#f97316', '#ef4444', (t - 0.7) / 0.3);
}

export function slopeToColor(slopeDeg: number): string {
  const absSlope = Math.abs(slopeDeg);
  const t = Math.max(0, Math.min(1, absSlope / 32));
  if (t < 0.4) {
    return lerpHex('#38bdf8', '#22c55e', t / 0.4);
  }
  if (t < 0.75) {
    return lerpHex('#22c55e', '#f59e0b', (t - 0.4) / 0.35);
  }
  return lerpHex('#f59e0b', '#ef4444', (t - 0.75) / 0.25);
}

function lerpHex(hexA: string, hexB: string, t: number): string {
  const clamped = Math.max(0, Math.min(1, t));
  const a = parseInt(hexA.slice(1), 16);
  const b = parseInt(hexB.slice(1), 16);
  const r = Math.round(((a >> 16) & 0xff) * (1 - clamped) + ((b >> 16) & 0xff) * clamped);
  const g = Math.round(((a >> 8) & 0xff) * (1 - clamped) + ((b >> 8) & 0xff) * clamped);
  const bl = Math.round((a & 0xff) * (1 - clamped) + (b & 0xff) * clamped);
  return `#${((1 << 24) + (r << 16) + (g << 8) + bl).toString(16).slice(1)}`;
}

function getTagText(parent: Element, localName: string): string | null {
  const nodes = parent.getElementsByTagName(localName);
  if (nodes.length === 0) return null;
  const txt = nodes[0].textContent?.trim();
  return txt || null;
}

function getDirectChildText(parent: Element | null | undefined, localName: string): string | null {
  if (!parent) return null;
  for (let i = 0; i < parent.children.length; i++) {
    const ch = parent.children[i];
    if (ch.localName === localName || ch.tagName.toLowerCase() === localName) {
      const txt = ch.textContent?.trim();
      if (txt) return txt;
    }
  }
  return null;
}

export function parseGpxToRawTrack(xmlText: string): {
  title: string;
  points: RawTrackPoint[];
} {
  const parser = new DOMParser();
  const doc = parser.parseFromString(xmlText, 'application/xml');
  if (doc.querySelector('parsererror')) {
    throw new Error('Invalid GPX XML');
  }

  const root = doc.documentElement;
  const title =
    getDirectChildText(root.getElementsByTagName('metadata')[0], 'name') ||
    getDirectChildText(root.getElementsByTagName('trk')[0], 'name') ||
    getDirectChildText(root.getElementsByTagName('rte')[0], 'name') ||
    getDirectChildText(root, 'name') ||
    getTagText(root, 'name') ||
    'GPX Track';

  const trkpts = Array.from(doc.getElementsByTagName('trkpt'));
  const sourceNodes =
    trkpts.length > 0 ? trkpts : Array.from(doc.getElementsByTagName('rtept'));

  const points: RawTrackPoint[] = [];
  const baseMs = Date.UTC(2026, 0, 1, 0, 0, 0);

  sourceNodes.forEach((node, idx) => {
    const lat = Number.parseFloat(node.getAttribute('lat') ?? '');
    const lon = Number.parseFloat(node.getAttribute('lon') ?? '');
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return;
    const eleText = getTagText(node, 'ele');
    const ele = eleText ? Number.parseFloat(eleText) : 0;
    const timeText = getTagText(node, 'time');
    const parsedTime = timeText ? Date.parse(timeText) : NaN;
    const prevTime = points.length > 0 ? points[points.length - 1].timeMs : baseMs;
    const timeMs = Number.isFinite(parsedTime)
      ? Math.max(parsedTime, prevTime)
      : prevTime + (idx === 0 ? 0 : 1000);
    points.push({
      lat,
      lon,
      ele: Number.isFinite(ele) ? ele : 0,
      timeMs,
    });
  });

  return { title, points };
}

export function applyPrivacyMask(
  points: ReadonlyArray<RawTrackPoint>,
  maskMeters = 0,
): RawTrackPoint[] {
  if (maskMeters <= 0 || points.length < 4) {
    return [...points];
  }

  const cumDist: number[] = [0];
  for (let i = 1; i < points.length; i++) {
    cumDist.push(
      cumDist[i - 1] +
        haversineDistanceM(
          points[i - 1].lat,
          points[i - 1].lon,
          points[i].lat,
          points[i].lon,
        ),
    );
  }
  const totalDist = cumDist[cumDist.length - 1];
  if (totalDist <= maskMeters * 2.2) {
    return [...points];
  }

  const endCutoff = totalDist - maskMeters;
  let startIdx = 0;
  while (startIdx < points.length - 2 && cumDist[startIdx] < maskMeters) {
    startIdx++;
  }
  let endIdx = points.length - 1;
  while (endIdx > startIdx + 1 && cumDist[endIdx] > endCutoff) {
    endIdx--;
  }
  const sliced = points.slice(startIdx, endIdx + 1);
  return sliced.length >= 2 ? sliced : [...points];
}

const SPEED_WINDOW_MS = 4_000;
const JUMP_MIN_MS = 30_000;
const JUMP_MIN_M = 200;

/**
 * Indexes of the points where GPS came back far away after it was lost. Nobody knows what happened in
 * between, so it counts for nothing. Files with few points are not full of jumps: a jump is also much
 * longer than the usual step.
 */
export function findJumps(points: ReadonlyArray<RawTrackPoint>): Set<number> {
  const out = new Set<number>();
  if (points.length < 3) return out;
  const steps: number[] = [];
  for (let i = 1; i < points.length; i++) steps.push(points[i].timeMs - points[i - 1].timeMs);
  const usual = [...steps].sort((a, b) => a - b)[Math.floor(steps.length / 2)];
  const limit = Math.max(JUMP_MIN_MS, usual * 5);
  for (let i = 1; i < points.length; i++) {
    if (steps[i - 1] <= limit) continue;
    const a = points[i - 1];
    const b = points[i];
    if (haversineDistanceM(a.lat, a.lon, b.lat, b.lon) >= JUMP_MIN_M) out.add(i);
  }
  return out;
}

export function smoothTrackPoints(
  points: ReadonlyArray<RawTrackPoint>,
  windowRadius = 2,
): RawTrackPoint[] {
  const n = points.length;
  if (n <= 2 || windowRadius <= 0) {
    return [...points];
  }
  const out: RawTrackPoint[] = new Array(n);
  // Never mix in a point from the other side of a jump.
  const jumps = findJumps(points);
  const first: number[] = new Array(n);
  const last: number[] = new Array(n);
  for (let i = 0; i < n; i++) first[i] = i === 0 || jumps.has(i) ? i : first[i - 1];
  for (let i = n - 1; i >= 0; i--) last[i] = i === n - 1 || jumps.has(i + 1) ? i : last[i + 1];

  for (let i = 0; i < n; i++) {
    const r = Math.min(windowRadius, i - first[i], last[i] - i);
    let latSum = 0;
    let lonSum = 0;
    let eleSum = 0;
    for (let j = i - r; j <= i + r; j++) {
      latSum += points[j].lat;
      lonSum += points[j].lon;
      eleSum += points[j].ele;
    }
    const count = 2 * r + 1;
    out[i] = {
      lat: latSum / count,
      lon: lonSum / count,
      ele: eleSum / count,
      timeMs: points[i].timeMs,
    };
  }
  return out;
}

export function resampleTrackByArcLength(
  points: ReadonlyArray<RawTrackPoint>,
  stepMeters = 15,
  maxPoints = 2500,
): RawTrackPoint[] {
  if (points.length <= 2) {
    return [...points];
  }
  const cumDist: number[] = [0];
  for (let i = 1; i < points.length; i++) {
    cumDist.push(
      cumDist[i - 1] +
        haversineDistanceM(
          points[i - 1].lat,
          points[i - 1].lon,
          points[i].lat,
          points[i].lon,
        ),
    );
  }
  const totalDist = cumDist[cumDist.length - 1];
  if (totalDist <= 1) {
    return [points[0], points[points.length - 1]];
  }
  const effectiveStep = Math.max(stepMeters, totalDist / Math.max(2, maxPoints - 1));
  const out: RawTrackPoint[] = [{ ...points[0] }];
  let segIdx = 0;

  for (let d = effectiveStep; d < totalDist; d += effectiveStep) {
    while (segIdx < cumDist.length - 2 && cumDist[segIdx + 1] < d) {
      segIdx++;
    }
    const d0 = cumDist[segIdx];
    const d1 = cumDist[segIdx + 1];
    const span = Math.max(0.0001, d1 - d0);
    const t = Math.max(0, Math.min(1, (d - d0) / span));
    const a = points[segIdx];
    const b = points[segIdx + 1];
    out.push({
      lat: a.lat + (b.lat - a.lat) * t,
      lon: a.lon + (b.lon - a.lon) * t,
      ele: a.ele + (b.ele - a.ele) * t,
      timeMs: a.timeMs + (b.timeMs - a.timeMs) * t,
    });
  }
  out.push({ ...points[points.length - 1] });
  return out;
}

export function computeBounds(
  participants: ReadonlyArray<{ points: ReadonlyArray<{ lat: number; lon: number }> }>,
): ReliveBounds {
  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLon = Infinity;
  let maxLon = -Infinity;
  for (const p of participants) {
    for (const pt of p.points) {
      if (pt.lat < minLat) minLat = pt.lat;
      if (pt.lat > maxLat) maxLat = pt.lat;
      if (pt.lon < minLon) minLon = pt.lon;
      if (pt.lon > maxLon) maxLon = pt.lon;
    }
  }
  if (!Number.isFinite(minLat)) {
    return {
      minLat: 35,
      maxLat: 36,
      minLon: 138,
      maxLon: 139,
      centerLat: 35.5,
      centerLon: 138.5,
    };
  }
  return {
    minLat,
    maxLat,
    minLon,
    maxLon,
    centerLat: (minLat + maxLat) / 2,
    centerLon: (minLon + maxLon) / 2,
  };
}

export function detectReliveEngine(
  points: ReadonlyArray<{ lat: number; lon: number }>,
  resorts: Record<string, ReliveResortRef>,
  defaultNearRadiusM = 4096,
): ReliveEngineDecision {
  const n = points.length;
  if (n === 0) {
    return { engine: 'maplibre', coverage: 0 };
  }

  let trackMinLat = Infinity;
  let trackMaxLat = -Infinity;
  let trackMinLon = Infinity;
  let trackMaxLon = -Infinity;
  for (let i = 0; i < n; i++) {
    const pt = points[i];
    if (pt.lat < trackMinLat) trackMinLat = pt.lat;
    if (pt.lat > trackMaxLat) trackMaxLat = pt.lat;
    if (pt.lon < trackMinLon) trackMinLon = pt.lon;
    if (pt.lon > trackMaxLon) trackMaxLon = pt.lon;
  }

  let bestResortId: string | undefined;
  let bestCoverage = 0;

  for (const [resortId, ref] of Object.entries(resorts)) {
    if (!Number.isFinite(ref.lat) || !Number.isFinite(ref.lon)) continue;
    const radius = ref.nearRadiusM ?? defaultNearRadiusM;
    const latMargin = (radius / 110540) * 1.05;
    const maxAbsLat = Math.min(89.5, Math.abs(ref.lat) + latMargin);
    const lonMargin =
      (radius / Math.max(1e-3, 111320 * Math.cos(maxAbsLat * DEG_TO_RAD))) * 1.05;

    if (
      trackMaxLat < ref.lat - latMargin ||
      trackMinLat > ref.lat + latMargin ||
      trackMaxLon < ref.lon - lonMargin ||
      trackMinLon > ref.lon + lonMargin
    ) {
      continue;
    }

    let inside = 0;
    for (let i = 0; i < n; i++) {
      const pt = points[i];
      if (
        Math.abs(pt.lat - ref.lat) <= latMargin &&
        Math.abs(pt.lon - ref.lon) <= lonMargin &&
        haversineDistanceM(pt.lat, pt.lon, ref.lat, ref.lon) <= radius
      ) {
        inside++;
      }
    }
    const coverage = inside / n;
    if (coverage > bestCoverage) {
      bestCoverage = coverage;
      bestResortId = resortId;
    }
  }

  if (bestResortId && bestCoverage >= 0.8) {
    return {
      engine: 'three',
      resortId: bestResortId,
      coverage: bestCoverage,
    };
  }

  return {
    engine: 'maplibre',
    ...(bestResortId && bestCoverage > 0 ? { resortId: bestResortId } : {}),
    coverage: bestCoverage,
  };
}

export function processReliveTrack(
  rawPoints: ReadonlyArray<RawTrackPoint>,
  options: {
    id?: string;
    name?: string;
    color?: string;
    isSelf?: boolean;
    activityMode?: ReliveActivityMode;
    privacyMaskMeters?: number;
    stepMeters?: number;
    maxPoints?: number;
    smoothWindow?: number;
    summary?: ReliveTrackSummary;
    /** The points already hold every turn: keep them, and do not smooth them away. */
    turnsEstimated?: boolean;
  } = {},
): ReliveParticipantTrack {
  const activityMode = options.activityMode ?? 'ski';
  const privacyMaskMeters = options.privacyMaskMeters ?? 0;
  const masked = applyPrivacyMask(rawPoints, privacyMaskMeters);
  let effectiveSmoothWindow = options.turnsEstimated ? 0 : options.smoothWindow;
  if (effectiveSmoothWindow === undefined) {
    if (masked.length < 3) {
      effectiveSmoothWindow = 0;
    } else {
      let totalDist = 0;
      for (let i = 1; i < masked.length; i++) {
        totalDist += haversineDistanceM(
          masked[i - 1].lat,
          masked[i - 1].lon,
          masked[i].lat,
          masked[i].lon,
        );
      }
      const meanStepM = totalDist / (masked.length - 1);
      effectiveSmoothWindow = meanStepM > 35 ? 0 : 2;
    }
  }
  const smoothed = smoothTrackPoints(masked, effectiveSmoothWindow);
  const resampled = resampleTrackByArcLength(
    smoothed,
    options.stepMeters ?? (options.turnsEstimated ? 3 : 18),
    options.maxPoints ?? 2200,
  );

  const jumpSpans = [...findJumps(masked)].map((i) => [masked[i - 1].timeMs, masked[i].timeMs]);
  const acrossJump = (fromMs: number, toMs: number) =>
    jumpSpans.some(([a, b]) => Math.min(toMs, b) - Math.max(fromMs, a) > 0);
  const runs = options.summary?.runs ?? [];
  const runAt = (fromMs: number, toMs: number) => {
    const mid = (fromMs + toMs) / 2;
    return runs.findIndex((r) => mid >= r.startMs && mid <= r.endMs);
  };
  /** Only what happens in a run counts towards drop and top speed, once the app says where the runs are. */
  const counts = (fromMs: number, toMs: number) => runs.length === 0 || runAt(fromMs, toMs) >= 0;

  const points: RelivePoint[] = [];
  let distM = 0;
  let totalAscentM = 0;
  let totalDescentM = 0;
  let anchorEle = resampled[0]?.ele ?? 0;
  let maxSpeedKmh = 0;
  let topSpeedIdx = 0;
  const stepsM: number[] = new Array(resampled.length).fill(0);
  let speedStart = 0;
  let maxEleM = -Infinity;
  let minEleM = Infinity;
  let lastBearing = 0;
  const hysteresisM = 3.0;

  for (let i = 0; i < resampled.length; i++) {
    const cur = resampled[i];
    const prev = i > 0 ? resampled[i - 1] : null;
    const next = i < resampled.length - 1 ? resampled[i + 1] : null;

    let stepDistM = 0;
    let speedKmh = 0;
    let slopeDeg = 0;
    let bearingDeg = lastBearing;

    const jumped = prev !== null && acrossJump(prev.timeMs, cur.timeMs);
    const counted = prev === null || counts(prev.timeMs, cur.timeMs);

    if (jumped) speedStart = i;
    if (prev && !jumped) {
      stepDistM = haversineDistanceM(prev.lat, prev.lon, cur.lat, cur.lon);
      stepsM[i] = stepDistM;
      distM += stepDistM;
      // One second of GPS is mostly noise: take the speed over the last few.
      let back = i - 1;
      let spanM = stepDistM;
      while (back > speedStart && cur.timeMs - resampled[back].timeMs < SPEED_WINDOW_MS) {
        spanM += stepsM[back];
        back--;
      }
      const dtSec = Math.max(0.25, (cur.timeMs - resampled[back].timeMs) / 1000);
      const rawSpeed = (spanM / dtSec) * 3.6;
      speedKmh = Math.min(140, rawSpeed);
      if (stepDistM > 0.5) {
        slopeDeg = Math.atan2(cur.ele - prev.ele, stepDistM) * RAD_TO_DEG;
        bearingDeg = computeBearingDeg(prev.lat, prev.lon, cur.lat, cur.lon);
        lastBearing = bearingDeg;
      }
    } else if (!prev && next) {
      const d = haversineDistanceM(cur.lat, cur.lon, next.lat, next.lon);
      if (d > 0.5) {
        bearingDeg = computeBearingDeg(cur.lat, cur.lon, next.lat, next.lon);
        lastBearing = bearingDeg;
      }
    }

    // 3m hysteresis elevation gain/loss
    if (jumped || !counted) {
      if (!jumped && cur.ele > anchorEle) totalAscentM += cur.ele - anchorEle;
      anchorEle = cur.ele;
    } else if (cur.ele - anchorEle >= hysteresisM) {
      totalAscentM += cur.ele - anchorEle;
      anchorEle = cur.ele;
    } else if (anchorEle - cur.ele >= hysteresisM) {
      totalDescentM += anchorEle - cur.ele;
      anchorEle = cur.ele;
    }

    let segment: ReliveActivitySegmentKind = activityMode === 'ski' ? 'run' : 'move';
    if (speedKmh < 1.5 && i > 0) {
      segment = 'stop';
    } else if (activityMode === 'ski') {
      if (slopeDeg > 2.5 && speedKmh < 26) {
        segment = 'lift';
      } else if (slopeDeg <= -1.2) {
        segment = 'run';
      }
    }

    if (runs.length > 0 && segment !== 'stop') {
      if (counted) segment = 'run';
      else if (segment === 'run') segment = 'move';
    }
    if (counted && options.summary) speedKmh = Math.min(speedKmh, options.summary.maxSpeedKmh);

    if (counted && speedKmh > maxSpeedKmh) {
      maxSpeedKmh = speedKmh;
      topSpeedIdx = i;
    }
    if (cur.ele > maxEleM) maxEleM = cur.ele;
    if (cur.ele < minEleM) minEleM = cur.ele;

    points.push({
      lat: cur.lat,
      lon: cur.lon,
      ele: cur.ele,
      timeMs: cur.timeMs,
      distM,
      speedKmh,
      slopeDeg,
      bearingDeg,
      segment,
      elevationGainM: totalAscentM,
      elevationLossM: totalDescentM,
    });
  }

  // Smooth raw segment flickers & count ski runs
  if (activityMode === 'ski' && points.length > 6) {
    for (let i = 2; i < points.length - 2; i++) {
      const win = [
        points[i - 2].segment,
        points[i - 1].segment,
        points[i].segment,
        points[i + 1].segment,
        points[i + 2].segment,
      ];
      const lifts = win.filter((s) => s === 'lift').length;
      const runs = win.filter((s) => s === 'run').length;
      if (lifts >= 3) points[i].segment = 'lift';
      else if (runs >= 3) points[i].segment = 'run';
    }
  }

  let runCount = 0;
  let bestRunDrop = 0;
  let bestRunIdx = -1;
  let inRun = false;
  let runStartEle = 0;
  let runStartIdx = 0;
  let peakIdx = 0;

  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    if (p.ele >= points[peakIdx].ele) peakIdx = i;

    if (activityMode === 'ski') {
      if (p.segment === 'run' && !inRun) {
        inRun = true;
        runStartEle = p.ele;
        runStartIdx = i;
      } else if (p.segment !== 'run' && inRun) {
        const drop = runStartEle - points[i - 1].ele;
        if (drop >= 25) {
          runCount++;
          if (drop > bestRunDrop) {
            bestRunDrop = drop;
            bestRunIdx = Math.floor((runStartIdx + i - 1) / 2);
          }
        }
        inRun = false;
      }
    }
  }
  if (activityMode === 'ski' && inRun && points.length > 0) {
    const drop = runStartEle - points[points.length - 1].ele;
    if (drop >= 25) {
      runCount++;
      if (drop > bestRunDrop) {
        bestRunDrop = drop;
        bestRunIdx = Math.floor((runStartIdx + points.length - 1) / 2);
      }
    }
  }

  if (options.summary) {
    const s = options.summary;
    // The running totals on screen end on the same numbers.
    const distScale = distM > 0 ? s.distanceM / distM : 1;
    const dropScale = totalDescentM > 0 ? s.dropM / totalDescentM : 1;
    for (const p of points) {
      p.distM *= distScale;
      p.elevationLossM *= dropScale;
    }
    distM = s.distanceM;
    totalDescentM = s.dropM;
    maxSpeedKmh = s.maxSpeedKmh;
    runCount = runs.length;
    const best = runs.reduce<(typeof runs)[number] | null>((b, r) => (!b || r.dropM > b.dropM ? r : b), null);
    if (best) {
      const midMs = (best.startMs + best.endMs) / 2;
      bestRunDrop = best.dropM;
      bestRunIdx = points.findIndex((p) => p.timeMs >= midMs);
    }
  }

  const highlights: ReliveHighlight[] = [];
  if (points.length > 0) {
    highlights.push({
      kind: 'peak',
      pointIndex: peakIdx,
      trackTimeMs: points[peakIdx].timeMs,
      lat: points[peakIdx].lat,
      lon: points[peakIdx].lon,
      ele: points[peakIdx].ele,
      value: Math.round(points[peakIdx].ele),
      label: `Peak ${Math.round(points[peakIdx].ele)} m`,
    });
    if (maxSpeedKmh >= 8) {
      highlights.push({
        kind: 'top_speed',
        pointIndex: topSpeedIdx,
        trackTimeMs: points[topSpeedIdx].timeMs,
        lat: points[topSpeedIdx].lat,
        lon: points[topSpeedIdx].lon,
        ele: points[topSpeedIdx].ele,
        value: Math.round(maxSpeedKmh * 10) / 10,
        label: `Max ${maxSpeedKmh.toFixed(1)} km/h`,
      });
    }
    if (bestRunIdx >= 0 && bestRunDrop >= 50) {
      highlights.push({
        kind: 'best_run',
        pointIndex: bestRunIdx,
        trackTimeMs: points[bestRunIdx].timeMs,
        lat: points[bestRunIdx].lat,
        lon: points[bestRunIdx].lon,
        ele: points[bestRunIdx].ele,
        value: Math.round(bestRunDrop),
        label: `Best Run -${Math.round(bestRunDrop)} m`,
      });
    }
    highlights.sort((a, b) => a.trackTimeMs - b.trackTimeMs);
  }

  const durationSec =
    points.length >= 2
      ? Math.max(1, (points[points.length - 1].timeMs - points[0].timeMs) / 1000)
      : 0;

  return {
    id: options.id ?? 'self',
    name: options.name ?? 'Track',
    color: options.color ?? '#f97316',
    isSelf: options.isSelf ?? true,
    activityMode,
    points,
    highlights,
    turnsEstimated: options.turnsEstimated,
    stats: {
      totalDistanceM: distM,
      totalAscentM,
      totalDescentM,
      maxSpeedKmh,
      maxEleM: Number.isFinite(maxEleM) ? maxEleM : 0,
      minEleM: Number.isFinite(minEleM) ? minEleM : 0,
      durationSec,
      runCount,
    },
  };
}

export function buildReliveTimeline(
  participants: ReadonlyArray<ReliveParticipantTrack>,
  options: ReliveTimelineOptions = {},
): ReliveTimeline {
  const valid = participants.filter((p) => p.points.length >= 2);
  const introSec = options.introSec ?? 2.5;
  const outroSec = options.outroSec ?? 3.0;
  const skipLifts = options.skipLifts ?? false;
  const playbackRate = Math.max(0.5, options.playbackRate ?? 1);

  if (valid.length === 0) {
    return {
      participants: [],
      bounds: computeBounds([]),
      introSec,
      outroSec,
      followSec: 0,
      totalVideoSec: introSec + outroSec,
      trackStartMs: 0,
      trackEndMs: 0,
      segments: [],
    };
  }

  const primary = valid.find((p) => p.isSelf) ?? valid[0];
  let trackStartMs = Infinity;
  let trackEndMs = -Infinity;
  for (const p of valid) {
    trackStartMs = Math.min(trackStartMs, p.points[0].timeMs);
    trackEndMs = Math.max(trackEndMs, p.points[p.points.length - 1].timeMs);
  }
  const trackSpanMs = Math.max(1000, trackEndMs - trackStartMs);

  // Build weighted raw timeline chunks based on primary's segment types & highlights
  interface RawSeg {
    startMs: number;
    endMs: number;
    weight: number;
    isLift: boolean;
    highlight?: ReliveHighlight;
  }
  const rawSegs: RawSeg[] = [];
  const pts = primary.points;
  const hlWindowMs = Math.max(2500, trackSpanMs * 0.03);

  for (let i = 0; i < pts.length - 1; i++) {
    const startMs = pts[i].timeMs;
    const endMs = pts[i + 1].timeMs;
    const dtSec = Math.max(0.05, (endMs - startMs) / 1000);
    const isLift = pts[i].segment === 'lift';
    const midMs = (startMs + endMs) / 2;
    const hl = primary.highlights.find(
      (h) => Math.abs(h.trackTimeMs - midMs) <= hlWindowMs,
    );

    let speedFactor = 1.0;
    if (hl) {
      speedFactor = 0.35; // Highlight slow-mo
    } else if (skipLifts && isLift) {
      speedFactor = 6.0; // Fast-forward lifts
    }
    const weight = dtSec / speedFactor;
    const prev = rawSegs[rawSegs.length - 1];
    if (
      prev &&
      prev.isLift === isLift &&
      prev.highlight?.kind === hl?.kind &&
      prev.highlight?.pointIndex === hl?.pointIndex
    ) {
      prev.endMs = endMs;
      prev.weight += weight;
    } else {
      rawSegs.push({ startMs, endMs, weight, isLift, highlight: hl });
    }
  }

  const totalWeight = rawSegs.reduce((s, r) => s + r.weight, 0) || 1;
  const targetFollowSec =
    options.targetDurationSec && options.targetDurationSec > introSec + outroSec + 2
      ? options.targetDurationSec - introSec - outroSec
      : Math.max(8, Math.min(180, totalWeight / playbackRate));

  const segments: ReliveTimelineSegment[] = [];
  let cursorSec = introSec;
  for (const r of rawSegs) {
    const segDur = (r.weight / totalWeight) * targetFollowSec;
    segments.push({
      videoStartSec: cursorSec,
      videoEndSec: cursorSec + segDur,
      trackStartMs: r.startMs,
      trackEndMs: r.endMs,
      speedFactor: Math.max(0.01, (r.endMs - r.startMs) / 1000 / Math.max(0.001, segDur)),
      isLift: r.isLift,
      highlight: r.highlight,
    });
    cursorSec += segDur;
  }

  return {
    participants: [...valid],
    bounds: computeBounds(valid),
    introSec,
    outroSec,
    followSec: targetFollowSec,
    totalVideoSec: introSec + targetFollowSec + outroSec,
    trackStartMs,
    trackEndMs,
    segments,
  };
}

function interpolateParticipantAt(
  participant: ReliveParticipantTrack,
  trackTimeMs: number,
): ReliveParticipantSample {
  const pts = participant.points;
  const n = pts.length;
  if (n === 0) {
    throw new Error('Empty participant track');
  }
  if (trackTimeMs <= pts[0].timeMs || n === 1) {
    return {
      id: participant.id,
      name: participant.name,
      color: participant.color,
      isSelf: participant.isSelf,
      point: pts[0],
      pointIndex: 0,
      visibleCount: 1,
      progress: 0,
    };
  }
  if (trackTimeMs >= pts[n - 1].timeMs) {
    return {
      id: participant.id,
      name: participant.name,
      color: participant.color,
      isSelf: participant.isSelf,
      point: pts[n - 1],
      pointIndex: n - 1,
      visibleCount: n,
      progress: 1,
    };
  }

  let lo = 0;
  let hi = n - 2;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (pts[mid + 1].timeMs < trackTimeMs) lo = mid + 1;
    else if (pts[mid].timeMs > trackTimeMs) hi = mid - 1;
    else {
      lo = mid;
      break;
    }
  }
  const a = pts[lo];
  const b = pts[lo + 1];
  const span = Math.max(1, b.timeMs - a.timeMs);
  const t = Math.max(0, Math.min(1, (trackTimeMs - a.timeMs) / span));
  const bearingDelta = normalizeAngleDeltaDeg(a.bearingDeg, b.bearingDeg);

  return {
    id: participant.id,
    name: participant.name,
    color: participant.color,
    isSelf: participant.isSelf,
    point: {
      lat: a.lat + (b.lat - a.lat) * t,
      lon: a.lon + (b.lon - a.lon) * t,
      ele: a.ele + (b.ele - a.ele) * t,
      timeMs: trackTimeMs,
      distM: a.distM + (b.distM - a.distM) * t,
      speedKmh: a.speedKmh + (b.speedKmh - a.speedKmh) * t,
      slopeDeg: a.slopeDeg + (b.slopeDeg - a.slopeDeg) * t,
      bearingDeg: (a.bearingDeg + bearingDelta * t + 360) % 360,
      segment: a.segment,
      elevationGainM: a.elevationGainM + (b.elevationGainM - a.elevationGainM) * t,
      elevationLossM: a.elevationLossM + (b.elevationLossM - a.elevationLossM) * t,
    },
    pointIndex: lo,
    visibleCount: lo + 2,
    progress: (lo + t) / Math.max(1, n - 1),
  };
}

export function sampleReliveTimeline(
  timeline: ReliveTimeline,
  elapsedSec: number,
): ReliveFrameSample | null {
  if (timeline.participants.length === 0) return null;
  const clampedSec = Math.max(0, Math.min(timeline.totalVideoSec, elapsedSec));
  const followEnd = timeline.introSec + timeline.followSec;

  let phase: RelivePhase = 'follow';
  let phaseProgress = 0;
  let trackTimeMs = timeline.trackStartMs;
  let activeHighlight: ReliveHighlight | null = null;

  if (clampedSec < timeline.introSec && timeline.introSec > 0) {
    phase = 'intro';
    phaseProgress = clampedSec / timeline.introSec;
    trackTimeMs = timeline.trackStartMs;
  } else if (clampedSec >= followEnd) {
    phase = 'outro';
    phaseProgress =
      timeline.outroSec > 0
        ? Math.min(1, (clampedSec - followEnd) / timeline.outroSec)
        : 1;
    trackTimeMs = timeline.trackEndMs;
  } else {
    phaseProgress =
      timeline.followSec > 0
        ? (clampedSec - timeline.introSec) / timeline.followSec
        : 1;
    const segs = timeline.segments;
    let seg: ReliveTimelineSegment | undefined;
    if (segs.length > 0) {
      let lo = 0;
      let hi = segs.length - 1;
      while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        const candidate = segs[mid];
        if (clampedSec < candidate.videoStartSec) {
          hi = mid - 1;
        } else if (clampedSec > candidate.videoEndSec) {
          lo = mid + 1;
        } else {
          seg = candidate;
          break;
        }
      }
      if (!seg) seg = segs[Math.min(segs.length - 1, Math.max(0, lo))];
    }
    if (seg) {
      const segDur = Math.max(0.0001, seg.videoEndSec - seg.videoStartSec);
      const t = Math.max(0, Math.min(1, (clampedSec - seg.videoStartSec) / segDur));
      trackTimeMs = seg.trackStartMs + (seg.trackEndMs - seg.trackStartMs) * t;
      if (seg.highlight) {
        phase = 'highlight';
        activeHighlight = seg.highlight;
      }
    }
  }

  const participants = timeline.participants.map((p) =>
    interpolateParticipantAt(p, trackTimeMs),
  );
  const primary = participants.find((p) => p.isSelf) ?? participants[0];

  return {
    videoTimeSec: clampedSec,
    videoProgress:
      timeline.totalVideoSec > 0 ? clampedSec / timeline.totalVideoSec : 1,
    trackTimeMs,
    phase,
    phaseProgress,
    activeHighlight,
    participants,
    primary,
  };
}
