import type {
  DayConfig,
  DaySchedule,
  PlannerWaypoint,
  RouteLeg,
  RouteSummaryStats,
  ScheduledTrackPoint,
  TrackPoint,
  WaypointSchedule,
} from '../types/route.ts';
import { getActiveTimeZone, getTimeZoneOffsetMs, zonedWallTimeToMs } from '../core/timeZone.ts';
import { calculateSunriseSunset } from './solarCalc.ts';

const EARTH_RADIUS_M = 6_371_000;
const DEG_TO_RAD = Math.PI / 180;

export const DEFAULT_HYSTERESIS_M = 3.0;
export const OFF_TRAIL_BASE_SPEED_MS = 4000 / 3600; // 4 km/h standard horizontal hiking speed
export const PACE_OPTIONS = [
  50, 60, 70, 80, 90, 100, 110, 120, 130, 140, 150, 160, 170, 180, 190, 200,
] as const;

export function haversineMeters(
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
  const c = 2 * Math.atan2(Math.sqrt(Math.max(0, Math.min(1, a))), Math.sqrt(Math.max(0, 1 - a)));
  return EARTH_RADIUS_M * c;
}

/**
 * Spec §16: subdivide straight off-trail segments at max(50 m, totalDist / 2000).
 */
export function subdivideStraightSegment(
  p1: { lat: number; lon: number },
  p2: { lat: number; lon: number },
): Array<{ lat: number; lon: number }> {
  const totalDistM = haversineMeters(p1.lat, p1.lon, p2.lat, p2.lon);
  if (totalDistM < 1) {
    return [
      { lat: p1.lat, lon: p1.lon },
      { lat: p2.lat, lon: p2.lon },
    ];
  }
  const stepM = Math.max(50, totalDistM / 2000);
  const segments = Math.max(1, Math.ceil(totalDistM / stepM));
  const out: Array<{ lat: number; lon: number }> = [];
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    out.push({
      lat: p1.lat + (p2.lat - p1.lat) * t,
      lon: p1.lon + (p2.lon - p1.lon) * t,
    });
  }
  return out;
}

/**
 * Spec §16: 3D terrain distance = sum sqrt(horiz^2 + deltaEle^2).
 */
export function compute3dDistanceM(points: ReadonlyArray<TrackPoint>): number {
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    const horiz = haversineMeters(a.lat, a.lon, b.lat, b.lon);
    const dEle = b.ele - a.ele;
    total += Math.hypot(horiz, dEle);
  }
  return Math.round(total * 10) / 10;
}

export interface ElevationStats {
  ascentM: number;
  descentM: number;
  minEleM: number;
  maxEleM: number;
}

/**
 * Spec §16: Cumulative ascent / descent with 3 m hysteresis filter to suppress DEM noise.
 */
export function computeElevationStats(
  points: ReadonlyArray<TrackPoint>,
  hysteresisM = DEFAULT_HYSTERESIS_M,
): ElevationStats {
  if (points.length === 0) {
    return { ascentM: 0, descentM: 0, minEleM: 0, maxEleM: 0 };
  }

  let anchor = points[0].ele;
  let ascent = 0;
  let descent = 0;
  let minEle = points[0].ele;
  let maxEle = points[0].ele;

  for (let i = 1; i < points.length; i++) {
    const ele = points[i].ele;
    if (ele < minEle) minEle = ele;
    if (ele > maxEle) maxEle = ele;

    const delta = ele - anchor;
    if (delta >= hysteresisM) {
      ascent += delta;
      anchor = ele;
    } else if (delta <= -hysteresisM) {
      descent += -delta;
      anchor = ele;
    }
  }

  return {
    ascentM: Math.round(ascent * 10) / 10,
    descentM: Math.round(descent * 10) / 10,
    minEleM: Math.round(minEle * 10) / 10,
    maxEleM: Math.round(maxEle * 10) / 10,
  };
}

/**
 * Slope-corrected hiking duration estimate for off-trail (or fallback) legs at 100% standard pace.
 * Base horizontal speed: 4.0 km/h; uphill penalty: +6 s/m (600 m/h Naismith); steep downhill (< -15%): +3 s/m.
 */
export function estimateOffTrailDurationSec(points: ReadonlyArray<TrackPoint>): number {
  let totalSec = 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    const horiz = haversineMeters(a.lat, a.lon, b.lat, b.lon);
    const dEle = b.ele - a.ele;
    totalSec += horiz / OFF_TRAIL_BASE_SPEED_MS;
    if (dEle > 0) {
      totalSec += dEle * 6.0;
    } else if (horiz > 0 && dEle / horiz < -0.15) {
      totalSec += Math.abs(dEle) * 3.0;
    }
  }
  return Math.max(60, Math.round(totalSec));
}

/**
 * Scale standard duration (100% pace) by user-selected pace percentage (50..200%).
 * 70% = slower (longer duration), 100% = standard, 130% = faster (shorter duration).
 */
export function scaleDurationByPace(standardSec: number, pacePct: number): number {
  const clamped = Math.max(50, Math.min(200, pacePct));
  return Math.max(1, Math.round(standardSec / (clamped / 100)));
}

export function getDefaultJstDateString(offsetDays = 1): string {
  const d = new Date(Date.now() + offsetDays * 86_400_000);
  const parts = new Intl.DateTimeFormat('sv-SE', {
    timeZone: getActiveTimeZone(),
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '01';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

export function addDaysToDateString(dateStr: string, deltaDays: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const utc = Date.UTC(y || 2026, (m || 1) - 1, (d || 1) + deltaDays, 12, 0, 0);
  const dt = new Date(utc);
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

export function parseJstDateTimeToMs(dateStr: string, timeHHmm: string): number {
  const [y, m, d] = dateStr.split('-').map(Number);
  const [hh, mm] = timeHHmm.split(':').map(Number);
  const safeH = Number.isFinite(hh) ? hh : 6;
  const safeM = Number.isFinite(mm) ? mm : 0;
  return zonedWallTimeToMs(Date.UTC(y || 2026, (m || 1) - 1, d || 1, safeH, safeM, 0));
}

export function formatMsToJstHHmm(ms: number): string {
  const d = new Date(ms + getTimeZoneOffsetMs(ms));
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const mm = String(d.getUTCMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function formatMsToJstIsoHour(ms: number): string {
  const d = new Date(ms + getTimeZoneOffsetMs(ms));
  const yy = d.getUTCFullYear();
  const mo = String(d.getUTCMonth() + 1).padStart(2, '0');
  const da = String(d.getUTCDate()).padStart(2, '0');
  const hh = String(d.getUTCHours()).padStart(2, '0');
  return `${yy}-${mo}-${da}T${hh}:00`;
}

export function getJstMinutesOfDay(ms: number): number {
  const d = new Date(ms + getTimeZoneOffsetMs(ms));
  return d.getUTCHours() * 60 + d.getUTCMinutes();
}

export function isSameJstDate(ms: number, dateStr: string): boolean {
  const d = new Date(ms + getTimeZoneOffsetMs(ms));
  const yy = d.getUTCFullYear();
  const mo = String(d.getUTCMonth() + 1).padStart(2, '0');
  const da = String(d.getUTCDate()).padStart(2, '0');
  return `${yy}-${mo}-${da}` === dateStr;
}

export function ensureDayConfigs(count: number, existing: ReadonlyArray<DayConfig>): DayConfig[] {
  const needed = Math.max(1, count);
  const result: DayConfig[] = [];
  for (let i = 0; i < needed; i++) {
    if (existing[i] && existing[i].date && existing[i].startTime) {
      result.push({ date: existing[i].date, startTime: existing[i].startTime });
    } else if (i === 0) {
      result.push({ date: getDefaultJstDateString(1), startTime: '06:00' });
    } else {
      result.push({
        date: addDaysToDateString(result[i - 1].date, 1),
        startTime: '06:00',
      });
    }
  }
  return result;
}

/**
 * Split waypoints/legs into multi-day itinerary schedules based on overnight markers,
 * propagate pace-scaled moving durations + rest times, and attach sunrise/sunset times.
 */
export function computeMultiDaySchedule(
  waypoints: ReadonlyArray<PlannerWaypoint>,
  legs: ReadonlyArray<RouteLeg>,
  pacePct: number,
  dayConfigs: ReadonlyArray<DayConfig>,
): DaySchedule[] {
  if (waypoints.length === 0) return [];

  // Partition waypoint indices into days; an intermediate waypoint with isOvernight=true
  // ends day K and is repeated as the starting waypoint of day K+1.
  const dayRanges: Array<{ startWp: number; endWp: number }> = [];
  let startWp = 0;
  for (let i = 1; i < waypoints.length - 1; i++) {
    if (waypoints[i].isOvernight) {
      dayRanges.push({ startWp, endWp: i });
      startWp = i;
    }
  }
  dayRanges.push({ startWp, endWp: waypoints.length - 1 });

  const normalizedConfigs = ensureDayConfigs(dayRanges.length, dayConfigs);
  const days: DaySchedule[] = [];
  let globalCumDistM = 0;

  for (let dayIdx = 0; dayIdx < dayRanges.length; dayIdx++) {
    const { startWp: sWp, endWp: eWp } = dayRanges[dayIdx];
    const cfg = normalizedConfigs[dayIdx];
    const originWp = waypoints[sWp];
    const solar = calculateSunriseSunset(originWp.lat, originWp.lon, cfg.date);

    const startMs = parseJstDateTimeToMs(cfg.date, cfg.startTime);
    let cursorMs = startMs;
    let dayDistM = 0;
    let dayAscentM = 0;
    let dayDescentM = 0;
    let dayMovingSec = 0;
    let dayRestSec = 0;

    const waypointSchedules: WaypointSchedule[] = [];
    const points: ScheduledTrackPoint[] = [];

    // Starting waypoint of this day
    const startRestSec = dayIdx === 0 ? 0 : 0; // overnight wake-up starts at startTime
    waypointSchedules.push({
      waypointId: originWp.id,
      waypointIndex: sWp,
      dayIndex: dayIdx,
      arrivalMs: cursorMs,
      departureMs: cursorMs + startRestSec * 1000,
      cumDistM: Math.round(globalCumDistM * 10) / 10,
      legDistM: 0,
      legAscentM: 0,
      legDescentM: 0,
      legDurationSec: 0,
      legMode: null,
    });

    if (sWp === eWp) {
      points.push({
        lat: originWp.lat,
        lon: originWp.lon,
        ele: originWp.ele,
        cumDistM: globalCumDistM,
        dayDistM: 0,
        etaMs: cursorMs,
        dayIndex: dayIdx,
        legIndex: -1,
      });
    }

    for (let wpIdx = sWp + 1; wpIdx <= eWp; wpIdx++) {
      const legIndex = wpIdx - 1;
      const wp = waypoints[wpIdx];
      const leg = legs[legIndex];

      if (leg && leg.points.length >= 2) {
        const scaledLegSec = scaleDurationByPace(leg.baseDurationSec, pacePct);
        const legStartMs = cursorMs;
        const legDistTotal = Math.max(0.001, leg.distance3dM);
        let accLegDist = 0;

        for (let pi = 0; pi < leg.points.length; pi++) {
          const pt = leg.points[pi];
          if (pi > 0) {
            const prev = leg.points[pi - 1];
            accLegDist += Math.hypot(
              haversineMeters(prev.lat, prev.lon, pt.lat, pt.lon),
              pt.ele - prev.ele,
            );
          }
          // Avoid duplicating the shared junction point between consecutive legs
          if (pi === 0 && points.length > 0) continue;

          const frac = Math.min(1, accLegDist / legDistTotal);
          const etaMs = legStartMs + Math.round(frac * scaledLegSec * 1000);
          points.push({
            lat: pt.lat,
            lon: pt.lon,
            ele: pt.ele,
            cumDistM: Math.round((globalCumDistM + accLegDist) * 10) / 10,
            dayDistM: Math.round((dayDistM + accLegDist) * 10) / 10,
            etaMs,
            dayIndex: dayIdx,
            legIndex,
          });
        }

        cursorMs += scaledLegSec * 1000;
        globalCumDistM += leg.distance3dM;
        dayDistM += leg.distance3dM;
        dayAscentM += leg.ascentM;
        dayDescentM += leg.descentM;
        dayMovingSec += scaledLegSec;

        const isLastOfDay = wpIdx === eWp;
        const restMin = isLastOfDay ? 0 : Math.max(0, wp.restMinutes || 0);
        const restSec = restMin * 60;
        const departureMs = cursorMs + restSec * 1000;
        if (restSec > 0) {
          dayRestSec += restSec;
          cursorMs = departureMs;
        }

        waypointSchedules.push({
          waypointId: wp.id,
          waypointIndex: wpIdx,
          dayIndex: dayIdx,
          arrivalMs: departureMs - restSec * 1000,
          departureMs,
          cumDistM: Math.round(globalCumDistM * 10) / 10,
          legDistM: leg.distance3dM,
          legAscentM: leg.ascentM,
          legDescentM: leg.descentM,
          legDurationSec: scaledLegSec,
          legMode: leg.mode,
          fallbackFromTrail: leg.fallbackFromTrail,
        });
      } else {
        // Leg not yet resolved — record placeholder entry
        waypointSchedules.push({
          waypointId: wp.id,
          waypointIndex: wpIdx,
          dayIndex: dayIdx,
          arrivalMs: cursorMs,
          departureMs: cursorMs,
          cumDistM: Math.round(globalCumDistM * 10) / 10,
          legDistM: 0,
          legAscentM: 0,
          legDescentM: 0,
          legDurationSec: 0,
          legMode: wp.routingModeToHere,
        });
      }
    }

    const endMs = cursorMs;
    const sameDay = isSameJstDate(endMs, cfg.date);
    const afterSunset =
      solar.sunsetMinutes !== null &&
      (!sameDay || getJstMinutesOfDay(endMs) > solar.sunsetMinutes);

    days.push({
      dayIndex: dayIdx,
      date: cfg.date,
      startTime: cfg.startTime,
      sunrise: solar.sunrise,
      sunset: solar.sunset,
      startMs,
      endMs,
      afterSunset,
      distance3dM: Math.round(dayDistM * 10) / 10,
      ascentM: Math.round(dayAscentM * 10) / 10,
      descentM: Math.round(dayDescentM * 10) / 10,
      movingSec: dayMovingSec,
      restSec: dayRestSec,
      waypointSchedules,
      points,
    });
  }

  return days;
}

export function buildSummaryStats(days: ReadonlyArray<DaySchedule>): RouteSummaryStats {
  let totalDistance3dM = 0;
  let totalAscentM = 0;
  let totalDescentM = 0;
  let totalMovingSec = 0;
  let totalRestSec = 0;
  let minEleM = Infinity;
  let maxEleM = -Infinity;

  for (const day of days) {
    totalDistance3dM += day.distance3dM;
    totalAscentM += day.ascentM;
    totalDescentM += day.descentM;
    totalMovingSec += day.movingSec;
    totalRestSec += day.restSec;
    for (const p of day.points) {
      if (p.ele < minEleM) minEleM = p.ele;
      if (p.ele > maxEleM) maxEleM = p.ele;
    }
  }

  if (!Number.isFinite(minEleM)) {
    minEleM = 0;
    maxEleM = 0;
  }

  return {
    totalDistance3dM: Math.round(totalDistance3dM * 10) / 10,
    totalAscentM: Math.round(totalAscentM * 10) / 10,
    totalDescentM: Math.round(totalDescentM * 10) / 10,
    minEleM: Math.round(minEleM * 10) / 10,
    maxEleM: Math.round(maxEleM * 10) / 10,
    totalMovingSec,
    totalRestSec,
  };
}

export function formatDurationCompact(totalSec: number): string {
  const sec = Number.isFinite(totalSec) ? Math.max(0, Math.round(totalSec)) : 0;
  const totalMin = Math.round(sec / 60);
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  if (h <= 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}
