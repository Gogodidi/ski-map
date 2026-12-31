import type {
  PlannerWaypoint,
  RouteLeg,
  RoutePreference,
  RoutingMode,
  TrackPoint,
} from '../types/route.ts';
import {
  compute3dDistanceM,
  computeElevationStats,
  estimateOffTrailDurationSec,
  subdivideStraightSegment,
} from './routeMath.ts';
import { sampleTerrariumPath } from './terrariumDem.ts';

/**
 * Standard hiking factor applied on top of raw router base time (Spec §16).
 */
export const STANDARD_TRAIL_TIME_FACTOR = 1.3;

const BROUTER_ENDPOINT = 'https://brouter.de/brouter';
const ORS_ENDPOINT = 'https://api.openrouteservice.org/v2/directions/foot-hiking/geojson';

interface GeoJsonRouteResponse {
  features?: Array<{
    geometry?: {
      coordinates?: Array<number[]>;
    };
    properties?: {
      'total-time'?: string | number;
      summary?: {
        duration?: number;
      };
    };
  }>;
}

function makeLegId(fromId: string, toId: string): string {
  return `leg-${fromId}-${toId}`;
}

function interpolateMissingElevations(
  rawPoints: Array<{ lat: number; lon: number; ele: number | null }>,
  startEle: number,
  endEle: number,
): TrackPoint[] {
  const n = rawPoints.length;
  if (n === 0) return [];
  const filled = rawPoints.map((p) => p.ele);
  if (filled[0] === null) filled[0] = startEle;
  if (filled[n - 1] === null) filled[n - 1] = endEle;

  let lastValidIdx = 0;
  for (let i = 1; i < n; i++) {
    if (filled[i] !== null) {
      if (i - lastValidIdx > 1) {
        const v0 = filled[lastValidIdx] as number;
        const v1 = filled[i] as number;
        for (let k = lastValidIdx + 1; k < i; k++) {
          const t = (k - lastValidIdx) / (i - lastValidIdx);
          filled[k] = v0 + (v1 - v0) * t;
        }
      }
      lastValidIdx = i;
    }
  }

  return rawPoints.map((p, i) => ({
    lat: p.lat,
    lon: p.lon,
    ele: Math.round((filled[i] ?? startEle) * 10) / 10,
  }));
}

async function buildStraightLeg(
  from: PlannerWaypoint,
  to: PlannerWaypoint,
  fallbackFromTrail = false,
): Promise<RouteLeg> {
  const coords = subdivideStraightSegment(from, to);
  let elevations: Array<number | null>;
  try {
    elevations = await sampleTerrariumPath(coords);
  } catch {
    elevations = coords.map(() => null);
  }

  const rawPoints = coords.map((c, i) => ({
    lat: c.lat,
    lon: c.lon,
    ele: elevations[i],
  }));
  const points = interpolateMissingElevations(rawPoints, from.ele, to.ele);
  const distance3dM = compute3dDistanceM(points);
  const { ascentM, descentM } = computeElevationStats(points);
  const baseDurationSec = estimateOffTrailDurationSec(points);

  return {
    id: makeLegId(from.id, to.id),
    fromId: from.id,
    toId: to.id,
    mode: 'straight',
    points,
    distance3dM,
    ascentM,
    descentM,
    baseDurationSec,
    ...(fallbackFromTrail ? { fallbackFromTrail: true } : {}),
  };
}

async function fetchOrsTrail(
  from: PlannerWaypoint,
  to: PlannerWaypoint,
  orsApiKey: string,
  preference?: RoutePreference,
  signal?: AbortSignal,
): Promise<{ points: TrackPoint[]; rawDurationSec: number | null }> {
  const res = await fetch(ORS_ENDPOINT, {
    method: 'POST',
    headers: {
      Authorization: orsApiKey.trim(),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      coordinates: [
        [from.lon, from.lat],
        [to.lon, to.lat],
      ],
      elevation: true,
      preference: preference === 'mountain' ? 'shortest' : 'recommended',
    }),
    signal,
  });

  if (!res.ok) {
    throw new Error(`ORS HTTP ${res.status}`);
  }
  const data = (await res.json()) as GeoJsonRouteResponse;
  const feature = data.features?.[0];
  const coords = feature?.geometry?.coordinates;
  if (!coords || coords.length < 2) {
    throw new Error('ORS empty geometry');
  }

  const rawDuration = feature?.properties?.summary?.duration;
  const points = await normalizeRouterCoords(coords, from.ele, to.ele);
  return {
    points,
    rawDurationSec:
      typeof rawDuration === 'number' && Number.isFinite(rawDuration) && rawDuration > 0
        ? rawDuration
        : null,
  };
}

async function fetchBRouterTrail(
  from: PlannerWaypoint,
  to: PlannerWaypoint,
  profile: 'hiking-mountain' | 'trekking',
  signal?: AbortSignal,
): Promise<{ points: TrackPoint[]; rawDurationSec: number | null }> {
  const lonlats = `${from.lon.toFixed(6)},${from.lat.toFixed(6)}|${to.lon.toFixed(6)},${to.lat.toFixed(6)}`;
  const url = `${BROUTER_ENDPOINT}?lonlats=${encodeURIComponent(lonlats)}&profile=${profile}&alternativeidx=0&format=geojson`;
  const res = await fetch(url, { signal });
  if (!res.ok) {
    throw new Error(`BRouter (${profile}) HTTP ${res.status}`);
  }
  const data = (await res.json()) as GeoJsonRouteResponse;
  const feature = data.features?.[0];
  const coords = feature?.geometry?.coordinates;
  if (!coords || coords.length < 2) {
    throw new Error(`BRouter (${profile}) empty geometry`);
  }

  const rawTime = Number(feature?.properties?.['total-time']);
  const points = await normalizeRouterCoords(coords, from.ele, to.ele);
  return {
    points,
    rawDurationSec: Number.isFinite(rawTime) && rawTime > 0 ? rawTime : null,
  };
}

async function normalizeRouterCoords(
  coords: Array<number[]>,
  startEle: number,
  endEle: number,
): Promise<TrackPoint[]> {
  const rawPoints = coords.map((c) => ({
    lon: c[0],
    lat: c[1],
    ele: typeof c[2] === 'number' && Number.isFinite(c[2]) ? c[2] : null,
  }));

  const missingCount = rawPoints.filter((p) => p.ele === null).length;
  if (missingCount > 0) {
    try {
      const sampled = await sampleTerrariumPath(rawPoints);
      for (let i = 0; i < rawPoints.length; i++) {
        if (rawPoints[i].ele === null && sampled[i] !== null) {
          rawPoints[i].ele = sampled[i];
        }
      }
    } catch {
      // Fall through to linear interpolation
    }
  }

  return interpolateMissingElevations(rawPoints, startEle, endEle);
}

/**
 * Route between two waypoints using Snap-to-Trail (ORS optional, BRouter primary with
 * trekking fallback) or Off-Trail straight line with Terrarium DEM sampling.
 */
export async function routeBetweenWaypoints(
  from: PlannerWaypoint,
  to: PlannerWaypoint,
  mode: RoutingMode,
  options?: { orsApiKey?: string; preference?: RoutePreference; signal?: AbortSignal },
): Promise<RouteLeg> {
  if (mode === 'straight') {
    return buildStraightLeg(from, to, false);
  }

  const orsKey = options?.orsApiKey?.trim();
  const primaryProfile: 'hiking-mountain' | 'trekking' =
    options?.preference === 'gentle' ? 'trekking' : 'hiking-mountain';
  const fallbackProfile: 'hiking-mountain' | 'trekking' =
    primaryProfile === 'trekking' ? 'hiking-mountain' : 'trekking';
  let result: { points: TrackPoint[]; rawDurationSec: number | null } | null = null;

  if (orsKey) {
    try {
      result = await fetchOrsTrail(from, to, orsKey, options?.preference, options?.signal);
    } catch (err) {
      if (options?.signal?.aborted) throw err;
      result = null;
    }
  }

  if (!result) {
    try {
      result = await fetchBRouterTrail(from, to, primaryProfile, options?.signal);
    } catch (err) {
      if (options?.signal?.aborted) throw err;
      try {
        result = await fetchBRouterTrail(from, to, fallbackProfile, options?.signal);
      } catch (err2) {
        if (options?.signal?.aborted) throw err2;
        result = null;
      }
    }
  }

  if (!result) {
    // Graceful fallback to straight-line Terrarium DEM when remote routing fails
    return buildStraightLeg(from, to, true);
  }

  const distance3dM = compute3dDistanceM(result.points);
  const { ascentM, descentM } = computeElevationStats(result.points);
  const baseDurationSec =
    result.rawDurationSec !== null
      ? Math.max(60, Math.round(result.rawDurationSec * STANDARD_TRAIL_TIME_FACTOR))
      : estimateOffTrailDurationSec(result.points);

  return {
    id: makeLegId(from.id, to.id),
    fromId: from.id,
    toId: to.id,
    mode: 'trail',
    points: result.points,
    distance3dM,
    ascentM,
    descentM,
    baseDurationSec,
  };
}

/**
 * Reverse an existing leg's geometry instantly (for Out-and-Back) without calling the router API.
 */
export function reverseLegGeometry(
  leg: RouteLeg,
  newFromId: string,
  newToId: string,
): RouteLeg {
  const reversedPoints = [...leg.points].reverse();
  const distance3dM = compute3dDistanceM(reversedPoints);
  const { ascentM, descentM } = computeElevationStats(reversedPoints);

  const forwardEst = estimateOffTrailDurationSec(leg.points);
  const reverseEst = estimateOffTrailDurationSec(reversedPoints);
  const ratio = forwardEst > 0 ? reverseEst / forwardEst : 1;
  const baseDurationSec = Math.max(60, Math.round(leg.baseDurationSec * ratio));

  return {
    id: makeLegId(newFromId, newToId),
    fromId: newFromId,
    toId: newToId,
    mode: leg.mode,
    points: reversedPoints,
    distance3dM,
    ascentM,
    descentM,
    baseDurationSec,
    ...(leg.fallbackFromTrail ? { fallbackFromTrail: true } : {}),
  };
}
