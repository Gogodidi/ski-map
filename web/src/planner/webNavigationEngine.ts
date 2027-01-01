import type { BridgeLocation, BridgePlanWaypoint } from '../core/androidBridge.ts';
import type {
  DaySchedule,
  PlannerWaypoint,
  RouteLeg,
  SavedRoute,
  ScheduledTrackPoint,
  WaypointSchedule,
} from '../types/route.ts';
import { getDefaultJstDateString } from './routeMath.ts';

export const ARRIVAL_RADIUS_M = 20;
export const DEFAULT_OFF_ROUTE_M = 50;
export const DEFAULT_SKI_SPEED_KMH = 20;

export interface SkiRouteMetrics {
  totalDistance3dM: number;
  verticalAscentM: number;
  verticalDropM: number;
  estimatedDurationSec: number;
}

export interface WebNavigationState {
  isActive: boolean;
  routeId: string;
  title: string;
  waypoints: BridgePlanWaypoint[];
  targetIndex: number;
  distanceToNextM: number;
  bearingToNextDeg: number;
  relativeArrowDeg: number;
  remainingDistanceM: number;
  remainingEtaSec: number;
  offRouteDistanceM: number;
  isOffRoute: boolean;
  isArrived: boolean;
}

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function haversineDistanceM(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const R = 6_371_000;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(Math.max(0, 1 - a)));
}

export function initialBearingDeg(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const phi1 = toRad(lat1);
  const phi2 = toRad(lat2);
  const dLambda = toRad(lon2 - lon1);
  const y = Math.sin(dLambda) * Math.cos(phi2);
  const x = Math.cos(phi1) * Math.sin(phi2) - Math.sin(phi1) * Math.cos(phi2) * Math.cos(dLambda);
  const deg = (Math.atan2(y, x) * 180) / Math.PI;
  return (deg + 360) % 360;
}

export function relativeTurnAngleDeg(
  bearingToTargetDeg: number,
  userHeadingDeg: number | null | undefined,
): number {
  if (userHeadingDeg === null || userHeadingDeg === undefined || !Number.isFinite(userHeadingDeg)) {
    return bearingToTargetDeg;
  }
  let diff = bearingToTargetDeg - userHeadingDeg;
  while (diff > 180) diff -= 360;
  while (diff < -180) diff += 360;
  return diff;
}

export function distanceToPolylineMeters(
  lat: number,
  lon: number,
  waypoints: BridgePlanWaypoint[],
): number {
  if (waypoints.length === 0) return 0;
  if (waypoints.length === 1) {
    return haversineDistanceM(lat, lon, waypoints[0].lat, waypoints[0].lon);
  }
  const mPerDegLat = 110_950;
  const mPerDegLon = 111_320 * Math.cos(toRad(lat));
  let minDist = Infinity;
  for (let i = 1; i < waypoints.length; i++) {
    const a = waypoints[i - 1];
    const b = waypoints[i];
    const ax = (a.lon - lon) * mPerDegLon;
    const ay = (a.lat - lat) * mPerDegLat;
    const bx = (b.lon - lon) * mPerDegLon;
    const by = (b.lat - lat) * mPerDegLat;
    const vx = bx - ax;
    const vy = by - ay;
    const lenSq = vx * vx + vy * vy;
    const d =
      lenSq < 1e-6
        ? Math.hypot(ax, ay)
        : (() => {
            const t = Math.max(0, Math.min(1, -(ax * vx + ay * vy) / lenSq));
            return Math.hypot(ax + vx * t, ay + vy * t);
          })();
    if (d < minDist) minDist = d;
  }
  return minDist;
}

export function computeSkiRouteMetrics(waypoints: BridgePlanWaypoint[]): SkiRouteMetrics {
  if (waypoints.length < 2) {
    return {
      totalDistance3dM: 0,
      verticalAscentM: 0,
      verticalDropM: 0,
      estimatedDurationSec: 0,
    };
  }
  let totalDist3d = 0;
  let ascent = 0;
  let descent = 0;
  for (let i = 1; i < waypoints.length; i++) {
    const a = waypoints[i - 1];
    const b = waypoints[i];
    const horiz = haversineDistanceM(a.lat, a.lon, b.lat, b.lon);
    const dEle = (b.ele || 0) - (a.ele || 0);
    totalDist3d += Math.hypot(horiz, dEle);
    if (dEle > 0) ascent += dEle;
    else descent += Math.abs(dEle);
  }
  const speedMs = (DEFAULT_SKI_SPEED_KMH * 1000) / 3600;
  const durationSec = Math.max(0, Math.round(totalDist3d / speedMs));
  return {
    totalDistance3dM: totalDist3d,
    verticalAscentM: ascent,
    verticalDropM: descent,
    estimatedDurationSec: durationSec,
  };
}

export function createInitialNavigationState(
  routeId: string,
  title: string,
  waypoints: BridgePlanWaypoint[],
): WebNavigationState {
  const metrics = computeSkiRouteMetrics(waypoints);
  return {
    isActive: true,
    routeId,
    title,
    waypoints: waypoints.map((w) => ({ ...w })),
    targetIndex: 0,
    distanceToNextM: 0,
    bearingToNextDeg: 0,
    relativeArrowDeg: 0,
    remainingDistanceM: metrics.totalDistance3dM,
    remainingEtaSec: metrics.estimatedDurationSec,
    offRouteDistanceM: 0,
    isOffRoute: false,
    isArrived: false,
  };
}

export function computeNavigationTick(
  state: WebNavigationState,
  userLoc: BridgeLocation,
  headingDeg: number | null | undefined,
  offRouteThresholdM = DEFAULT_OFF_ROUTE_M,
): WebNavigationState {
  if (!state.isActive || state.waypoints.length === 0) return state;

  let targetIdx = Math.max(0, Math.min(state.waypoints.length - 1, state.targetIndex));
  let isArrived = state.isArrived;
  let distToNext = haversineDistanceM(
    userLoc.lat,
    userLoc.lon,
    state.waypoints[targetIdx].lat,
    state.waypoints[targetIdx].lon,
  );

  // Auto-advance when entering arrival radius of target waypoint
  while (distToNext <= ARRIVAL_RADIUS_M && !isArrived) {
    if (targetIdx < state.waypoints.length - 1) {
      targetIdx += 1;
      distToNext = haversineDistanceM(
        userLoc.lat,
        userLoc.lon,
        state.waypoints[targetIdx].lat,
        state.waypoints[targetIdx].lon,
      );
    } else {
      isArrived = true;
      break;
    }
  }

  const target = state.waypoints[targetIdx];
  const bearing = initialBearingDeg(userLoc.lat, userLoc.lon, target.lat, target.lon);
  const arrow = relativeTurnAngleDeg(bearing, headingDeg ?? userLoc.heading ?? null);

  let remainingDist = distToNext;
  for (let i = targetIdx; i < state.waypoints.length - 1; i++) {
    const a = state.waypoints[i];
    const b = state.waypoints[i + 1];
    const horiz = haversineDistanceM(a.lat, a.lon, b.lat, b.lon);
    const dEle = (b.ele || 0) - (a.ele || 0);
    remainingDist += Math.hypot(horiz, dEle);
  }
  const speedMs = (DEFAULT_SKI_SPEED_KMH * 1000) / 3600;
  const remainingEtaSec = isArrived ? 0 : Math.max(0, Math.round(remainingDist / speedMs));

  const offRouteDist = distanceToPolylineMeters(userLoc.lat, userLoc.lon, state.waypoints);
  const isOffRoute = !isArrived && offRouteDist > offRouteThresholdM;

  return {
    ...state,
    targetIndex: targetIdx,
    distanceToNextM: distToNext,
    bearingToNextDeg: bearing,
    relativeArrowDeg: arrow,
    remainingDistanceM: isArrived ? 0 : remainingDist,
    remainingEtaSec,
    offRouteDistanceM: offRouteDist,
    isOffRoute,
    isArrived,
  };
}

export function buildSkiDaySchedule(waypoints: BridgePlanWaypoint[]): DaySchedule[] {
  if (waypoints.length < 2) return [];
  const dateStr = getDefaultJstDateString(0);
  const startMs = Date.now();
  const speedMs = (DEFAULT_SKI_SPEED_KMH * 1000) / 3600;

  const points: ScheduledTrackPoint[] = [];
  const wpSchedules: WaypointSchedule[] = [];
  let cumDist = 0;
  let totalAscent = 0;
  let totalDescent = 0;
  let curMs = startMs;

  for (let i = 0; i < waypoints.length; i++) {
    const wp = waypoints[i];
    let legDist = 0;
    let legAscent = 0;
    let legDescent = 0;
    let legSec = 0;

    if (i > 0) {
      const prev = waypoints[i - 1];
      const horiz = haversineDistanceM(prev.lat, prev.lon, wp.lat, wp.lon);
      const dEle = (wp.ele || 0) - (prev.ele || 0);
      legDist = Math.hypot(horiz, dEle);
      if (dEle > 0) legAscent = dEle;
      else legDescent = Math.abs(dEle);
      legSec = legDist / speedMs;

      // Sub-sample intermediate points so ElevationProfile hover is smooth along long legs
      const steps = Math.max(1, Math.min(20, Math.ceil(horiz / 80)));
      for (let s = 1; s < steps; s++) {
        const t = s / steps;
        const distAt = cumDist + legDist * t;
        points.push({
          lat: prev.lat + (wp.lat - prev.lat) * t,
          lon: prev.lon + (wp.lon - prev.lon) * t,
          ele: (prev.ele || 0) + dEle * t,
          cumDistM: distAt,
          dayDistM: distAt,
          etaMs: curMs + legSec * t * 1000,
          dayIndex: 0,
          legIndex: i - 1,
        });
      }

      cumDist += legDist;
      totalAscent += legAscent;
      totalDescent += legDescent;
      curMs += legSec * 1000;
    }

    points.push({
      lat: wp.lat,
      lon: wp.lon,
      ele: wp.ele || 0,
      cumDistM: cumDist,
      dayDistM: cumDist,
      etaMs: curMs,
      dayIndex: 0,
      legIndex: Math.max(0, i - 1),
    });

    wpSchedules.push({
      waypointId: wp.id,
      waypointIndex: i,
      dayIndex: 0,
      arrivalMs: curMs,
      departureMs: curMs,
      cumDistM: cumDist,
      legDistM: legDist,
      legAscentM: legAscent,
      legDescentM: legDescent,
      legDurationSec: legSec,
      legMode: i === 0 ? null : 'straight',
    });
  }

  return [
    {
      dayIndex: 0,
      date: dateStr,
      startTime: '09:00',
      sunrise: null,
      sunset: null,
      startMs,
      endMs: curMs,
      afterSunset: false,
      distance3dM: cumDist,
      ascentM: totalAscent,
      descentM: totalDescent,
      movingSec: (curMs - startMs) / 1000,
      restSec: 0,
      waypointSchedules: wpSchedules,
      points,
    },
  ];
}

export function skiWaypointsToSavedRoute(
  id: string,
  title: string,
  waypoints: BridgePlanWaypoint[],
  createdAt = Date.now(),
): SavedRoute {
  const plannerWps: PlannerWaypoint[] = waypoints.map((wp, idx) => ({
    id: wp.id,
    lat: wp.lat,
    lon: wp.lon,
    ele: wp.ele || 0,
    name: wp.name || `P${idx + 1}`,
    note: wp.note,
    isOvernight: false,
    restMinutes: 0,
    routingModeToHere: 'straight',
  }));
  const legs: RouteLeg[] = [];
  const speedMs = (DEFAULT_SKI_SPEED_KMH * 1000) / 3600;
  for (let i = 1; i < plannerWps.length; i++) {
    const a = plannerWps[i - 1];
    const b = plannerWps[i];
    const horiz = haversineDistanceM(a.lat, a.lon, b.lat, b.lon);
    const dEle = b.ele - a.ele;
    const dist3d = Math.hypot(horiz, dEle);
    legs.push({
      id: `leg-${a.id}-${b.id}`,
      fromId: a.id,
      toId: b.id,
      mode: 'straight',
      points: [
        { lat: a.lat, lon: a.lon, ele: a.ele },
        { lat: b.lat, lon: b.lon, ele: b.ele },
      ],
      distance3dM: dist3d,
      ascentM: dEle > 0 ? dEle : 0,
      descentM: dEle < 0 ? Math.abs(dEle) : 0,
      baseDurationSec: dist3d / speedMs,
    });
  }
  return {
    version: 1,
    id,
    title: title || 'Ski Route',
    activityType: 'ski',
    pacePct: 100,
    dayConfigs: [{ date: getDefaultJstDateString(), startTime: '09:00' }],
    waypoints: plannerWps,
    legs,
    createdAt,
    updatedAt: Date.now(),
  };
}
