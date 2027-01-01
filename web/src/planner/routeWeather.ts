import type { DaySchedule, RouteWeatherSample } from '../types/route.ts';
import { getActiveTimeZone } from '../core/timeZone.ts';
import { formatMsToJstIsoHour } from './routeMath.ts';

const OPEN_METEO_ENDPOINT = 'https://api.open-meteo.com/v1/forecast';
const MAX_SAMPLES = 40;
const CHUNK_SIZE = 20;

interface OpenMeteoBatchItem {
  elevation?: number;
  hourly?: {
    time?: string[];
    temperature_2m?: Array<number | null>;
    precipitation?: Array<number | null>;
    snowfall?: Array<number | null>;
    snow_depth?: Array<number | null>;
    wind_speed_10m?: Array<number | null>;
    wind_gusts_10m?: Array<number | null>;
    wind_direction_10m?: Array<number | null>;
  };
}

interface RawWeatherAnchor {
  dayIndex: number;
  timeIso: string;
  hourLabel: string;
  lat: number;
  lon: number;
  elevationM: number;
  cumDistKm: number;
  isOvernight?: boolean;
}

export interface RouteWeatherResult {
  samples: RouteWeatherSample[];
  outOfRangeDays: number[];
  fetchedAt: number;
}

function buildAnchorsForDays(days: ReadonlyArray<DaySchedule>): RawWeatherAnchor[] {
  const buildWithStep = (stepMs: number): RawWeatherAnchor[] => {
    const out: RawWeatherAnchor[] = [];
    for (let dIdx = 0; dIdx < days.length; dIdx++) {
      const day = days[dIdx];
      if (day.points.length === 0) continue;

      const first = day.points[0];
      out.push({
        dayIndex: dIdx,
        timeIso: formatMsToJstIsoHour(first.etaMs),
        hourLabel: formatMsToJstIsoHour(first.etaMs).slice(11, 16),
        lat: first.lat,
        lon: first.lon,
        elevationM: Math.round(first.ele),
        cumDistKm: Math.round((first.cumDistM / 1000) * 10) / 10,
      });

      let nextTargetMs = first.etaMs + stepMs;
      for (let i = 1; i < day.points.length; i++) {
        const pt = day.points[i];
        if (pt.etaMs >= nextTargetMs) {
          out.push({
            dayIndex: dIdx,
            timeIso: formatMsToJstIsoHour(pt.etaMs),
            hourLabel: formatMsToJstIsoHour(pt.etaMs).slice(11, 16),
            lat: pt.lat,
            lon: pt.lon,
            elevationM: Math.round(pt.ele),
            cumDistKm: Math.round((pt.cumDistM / 1000) * 10) / 10,
          });
          while (nextTargetMs <= pt.etaMs) nextTargetMs += stepMs;
        }
      }

      const last = day.points[day.points.length - 1];
      const lastIso = formatMsToJstIsoHour(last.etaMs);
      const prev = out[out.length - 1];
      if (
        !prev ||
        prev.dayIndex !== dIdx ||
        prev.timeIso !== lastIso ||
        Math.abs(prev.cumDistKm - last.cumDistM / 1000) > 0.2
      ) {
        out.push({
          dayIndex: dIdx,
          timeIso: lastIso,
          hourLabel: lastIso.slice(11, 16),
          lat: last.lat,
          lon: last.lon,
          elevationM: Math.round(last.ele),
          cumDistKm: Math.round((last.cumDistM / 1000) * 10) / 10,
          isOvernight: dIdx < days.length - 1,
        });
      } else if (dIdx < days.length - 1) {
        prev.isOvernight = true;
      }
    }
    return out;
  };

  let anchors = buildWithStep(3_600_000); // 1h
  if (anchors.length > MAX_SAMPLES) {
    anchors = buildWithStep(2 * 3_600_000); // 2h
  }
  if (anchors.length > MAX_SAMPLES) {
    const stride = Math.ceil(anchors.length / MAX_SAMPLES);
    anchors = anchors.filter((_, i) => i === 0 || i === anchors.length - 1 || i % stride === 0);
  }
  return anchors.slice(0, MAX_SAMPLES);
}

/**
 * Fetch elevation-adjusted ECMWF IFS weather along every scheduled hour of a route.
 * Batches Open-Meteo requests in chunks of 20 locations and normalizes single vs array JSON.
 */
export async function fetchRouteWeatherForecast(
  days: ReadonlyArray<DaySchedule>,
  signal?: AbortSignal,
): Promise<RouteWeatherResult> {
  const anchors = buildAnchorsForDays(days);
  if (anchors.length === 0) {
    return { samples: [], outOfRangeDays: [], fetchedAt: Date.now() };
  }

  const samples: RouteWeatherSample[] = [];
  const outOfRangeSet = new Set<number>();

  for (let start = 0; start < anchors.length; start += CHUNK_SIZE) {
    const chunk = anchors.slice(start, start + CHUNK_SIZE);
    const params = new URLSearchParams({
      latitude: chunk.map((a) => a.lat.toFixed(4)).join(','),
      longitude: chunk.map((a) => a.lon.toFixed(4)).join(','),
      elevation: chunk.map((a) => String(a.elevationM)).join(','),
      models: 'ecmwf_ifs025',
      hourly:
        'temperature_2m,precipitation,snowfall,snow_depth,wind_speed_10m,wind_gusts_10m,wind_direction_10m',
      wind_speed_unit: 'ms',
      timezone: getActiveTimeZone(),
      forecast_days: '14',
    });

    const res = await fetch(`${OPEN_METEO_ENDPOINT}?${params.toString()}`, { signal });
    if (!res.ok) {
      throw new Error(`Open-Meteo HTTP ${res.status}`);
    }
    const raw = (await res.json()) as OpenMeteoBatchItem | OpenMeteoBatchItem[];
    const items = Array.isArray(raw) ? raw : [raw];

    for (let i = 0; i < chunk.length; i++) {
      const anchor = chunk[i];
      const item = items[i];
      const hourly = item?.hourly;
      const times = hourly?.time ?? [];
      const idx = times.indexOf(anchor.timeIso);

      if (idx < 0) {
        outOfRangeSet.add(anchor.dayIndex);
        samples.push({
          ...anchor,
          tempC: null,
          precipMm: null,
          snowfallCm: null,
          snowDepthCm: null,
          windMs: null,
          gustMs: null,
          windDirDeg: null,
        });
        continue;
      }

      const rawDepthM = hourly?.snow_depth?.[idx];
      samples.push({
        ...anchor,
        tempC: hourly?.temperature_2m?.[idx] ?? null,
        precipMm: hourly?.precipitation?.[idx] ?? null,
        snowfallCm: hourly?.snowfall?.[idx] ?? null,
        // Convert snow_depth from meters to centimeters
        snowDepthCm:
          typeof rawDepthM === 'number' && Number.isFinite(rawDepthM)
            ? Math.round(rawDepthM * 1000) / 10
            : null,
        windMs: hourly?.wind_speed_10m?.[idx] ?? null,
        gustMs: hourly?.wind_gusts_10m?.[idx] ?? null,
        windDirDeg: hourly?.wind_direction_10m?.[idx] ?? null,
      });
    }
  }

  return {
    samples,
    outOfRangeDays: Array.from(outOfRangeSet).sort((a, b) => a - b),
    fetchedAt: Date.now(),
  };
}
