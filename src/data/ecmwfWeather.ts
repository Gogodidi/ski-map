import { getActiveTimeZone } from '../core/timeZone.ts';
import type { ForecastElevation } from './resortMetadata.ts';
import { estimateFreezingLevelM } from '../engine/terrainAnalysis.ts';

export const ECMWF_UPDATED_EVENT = 'ski3d:ecmwf-updated';

export interface EcmwfUpdatedDetail {
  resortId: string;
  elevationKey: ForecastElevation;
  geo: ResortGeoElevations;
  forecast: EcmwfForecast;
  selectedDate?: string | null;
}

export interface ResortGeoElevations {
  lat: number;
  lon: number;
  elevations: Record<ForecastElevation, number>;
}

export interface EcmwfSlot {
  time: string;
  hourLabel: string;
  tempC: number | null;
  windMs: number | null;
  gustMs: number | null;
  windDirDeg: number | null;
  snowfallCm: number;
  freezingLevelM?: number | null;
}

export interface EcmwfDayForecast {
  date: string; // YYYY-MM-DD
  tempMinC: number | null;
  tempMaxC: number | null;
  windMaxMs: number | null;
  gustMaxMs: number | null;
  snowfallSumCm: number;
  slots: EcmwfSlot[]; // 3-hour aggregated blocks (8 per day)
}

export interface EcmwfForecast {
  resortId: string;
  elevationKey: ForecastElevation;
  elevationM: number;
  fetchedAt: number;
  fromCache: boolean;
  totalSnow14dCm: number;
  next24hSnowCm: number;
  current: EcmwfSlot | null;
  days: EcmwfDayForecast[];
}

interface ManifestGeoSubset {
  /** Set when the map box reaches far below or above the lifts. */
  skiElevations?: { top: number; mid: number; bot: number };
  origin?: { lat?: number; lon?: number };
  home?: { y?: number };
  terrain?: {
    heightmap?: { min?: number; max?: number };
  };
}

interface OpenMeteoResponse {
  elevation?: number;
  hourly?: {
    time?: string[];
    temperature_2m?: Array<number | null>;
    wind_speed_10m?: Array<number | null>;
    wind_gusts_10m?: Array<number | null>;
    wind_direction_10m?: Array<number | null>;
    snowfall?: Array<number | null>;
  };
}

const CACHE_PREFIX = 'ski3d.ecmwf.v1.';
const CACHE_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours

const geoCache = new Map<string, ResortGeoElevations>();
const forecastMemCache = new Map<string, EcmwfForecast>();

function normalizeManifestUrl(packUrl: string): string {
  const trimmed = packUrl.endsWith('/') ? packUrl : `${packUrl}/`;
  return `${trimmed}manifest.json`;
}

export async function loadResortGeoElevations(
  resortId: string,
  packUrl: string,
  signal?: AbortSignal,
): Promise<ResortGeoElevations | null> {
  const cached = geoCache.get(resortId);
  if (cached) return cached;

  const res = await fetch(normalizeManifestUrl(packUrl), { signal });
  if (!res.ok) return null;

  const manifest = (await res.json()) as ManifestGeoSubset;
  const lat = manifest.origin?.lat;
  const lon = manifest.origin?.lon;
  if (typeof lat !== 'number' || typeof lon !== 'number') return null;

  const rawMin = manifest.terrain?.heightmap?.min;
  const rawMax = manifest.terrain?.heightmap?.max;
  const homeY = manifest.home?.y;

  const bot = typeof rawMin === 'number' ? Math.round(rawMin) : 600;
  const top = typeof rawMax === 'number' ? Math.round(rawMax) : Math.max(bot + 400, 1200);
  const mid =
    typeof homeY === 'number' && homeY >= bot && homeY <= top
      ? Math.round(homeY)
      : Math.round((bot + top) / 2);

  const result: ResortGeoElevations = {
    lat,
    lon,
    elevations: manifest.skiElevations ?? { top, mid, bot },
  };
  geoCache.set(resortId, result);
  return result;
}

function getJstNowIsoPrefix(): string {
  // Format current time at the resort as "YYYY-MM-DDTHH:00"
  const parts = new Intl.DateTimeFormat('sv-SE', {
    timeZone: getActiveTimeZone(),
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    hour12: false,
  }).formatToParts(new Date());
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '00';
  const hour = get('hour') === '24' ? '00' : get('hour');
  return `${get('year')}-${get('month')}-${get('day')}T${hour}:00`;
}

function parseOpenMeteoToForecast(
  resortId: string,
  elevationKey: ForecastElevation,
  requestedElevationM: number,
  data: OpenMeteoResponse,
): EcmwfForecast {
  const h = data.hourly;
  const times = h?.time ?? [];
  const temps = h?.temperature_2m ?? [];
  const winds = h?.wind_speed_10m ?? [];
  const gusts = h?.wind_gusts_10m ?? [];
  const dirs = h?.wind_direction_10m ?? [];
  const snows = h?.snowfall ?? [];

  const nowIso = getJstNowIsoPrefix();
  let nowIdx = times.findIndex((t) => t >= nowIso);
  if (nowIdx < 0) nowIdx = 0;

  let next24hSnowCm = 0;
  for (let i = nowIdx; i < Math.min(nowIdx + 24, times.length); i++) {
    const s = snows[i];
    if (typeof s === 'number' && Number.isFinite(s)) {
      next24hSnowCm += s;
    }
  }

  const resolvedElevationM =
    typeof data.elevation === 'number' && Number.isFinite(data.elevation)
      ? Math.round(data.elevation)
      : requestedElevationM;

  const current: EcmwfSlot | null =
    times.length > 0
      ? {
          time: times[nowIdx],
          hourLabel: times[nowIdx].slice(11, 16),
          tempC: temps[nowIdx] ?? null,
          windMs: winds[nowIdx] ?? null,
          gustMs: gusts[nowIdx] ?? null,
          windDirDeg: dirs[nowIdx] ?? null,
          snowfallCm: snows[nowIdx] ?? 0,
          freezingLevelM: estimateFreezingLevelM(temps[nowIdx] ?? null, resolvedElevationM),
        }
      : null;

  // Group hourly indices by date
  const dayBuckets = new Map<string, number[]>();
  for (let i = 0; i < times.length; i++) {
    const date = times[i].slice(0, 10);
    const list = dayBuckets.get(date) ?? [];
    list.push(i);
    dayBuckets.set(date, list);
  }

  const days: EcmwfDayForecast[] = [];
  let totalSnow14dCm = 0;

  for (const [date, indices] of dayBuckets.entries()) {
    let tempMin: number | null = null;
    let tempMax: number | null = null;
    let windMax: number | null = null;
    let gustMax: number | null = null;
    let snowSum = 0;
    let hasAnyValue = false;

    for (const idx of indices) {
      const t = temps[idx];
      const w = winds[idx];
      const g = gusts[idx];
      const s = snows[idx];

      if (typeof t === 'number' && Number.isFinite(t)) {
        hasAnyValue = true;
        tempMin = tempMin === null ? t : Math.min(tempMin, t);
        tempMax = tempMax === null ? t : Math.max(tempMax, t);
      }
      if (typeof w === 'number' && Number.isFinite(w)) {
        windMax = windMax === null ? w : Math.max(windMax, w);
      }
      if (typeof g === 'number' && Number.isFinite(g)) {
        gustMax = gustMax === null ? g : Math.max(gustMax, g);
      }
      if (typeof s === 'number' && Number.isFinite(s)) {
        snowSum += s;
      }
    }

    if (!hasAnyValue) continue;

    // Aggregate into 3-hour slots (00, 03, 06, 09, 12, 15, 18, 21)
    const slots: EcmwfSlot[] = [];
    for (let pos = 0; pos < indices.length; pos += 3) {
      const group = indices.slice(pos, pos + 3);
      const repIdx = group[0];
      let slotSnow = 0;
      let slotMaxWind: number | null = null;
      let slotMaxGust: number | null = null;

      for (const idx of group) {
        const s = snows[idx];
        if (typeof s === 'number' && Number.isFinite(s)) slotSnow += s;
        const w = winds[idx];
        if (typeof w === 'number' && Number.isFinite(w)) {
          slotMaxWind = slotMaxWind === null ? w : Math.max(slotMaxWind, w);
        }
        const g = gusts[idx];
        if (typeof g === 'number' && Number.isFinite(g)) {
          slotMaxGust = slotMaxGust === null ? g : Math.max(slotMaxGust, g);
        }
      }

      slots.push({
        time: times[repIdx],
        hourLabel: times[repIdx].slice(11, 16),
        tempC: temps[repIdx] ?? null,
        windMs: slotMaxWind,
        gustMs: slotMaxGust,
        windDirDeg: dirs[repIdx] ?? null,
        snowfallCm: Math.round(slotSnow * 10) / 10,
        freezingLevelM: estimateFreezingLevelM(temps[repIdx] ?? null, resolvedElevationM),
      });
    }

    const roundedSnow = Math.round(snowSum * 10) / 10;
    totalSnow14dCm += roundedSnow;

    days.push({
      date,
      tempMinC: tempMin !== null ? Math.round(tempMin * 10) / 10 : null,
      tempMaxC: tempMax !== null ? Math.round(tempMax * 10) / 10 : null,
      windMaxMs: windMax !== null ? Math.round(windMax * 10) / 10 : null,
      gustMaxMs: gustMax !== null ? Math.round(gustMax * 10) / 10 : null,
      snowfallSumCm: roundedSnow,
      slots,
    });
  }

  return {
    resortId,
    elevationKey,
    elevationM: resolvedElevationM,
    fetchedAt: Date.now(),
    fromCache: false,
    totalSnow14dCm: Math.round(totalSnow14dCm * 10) / 10,
    next24hSnowCm: Math.round(next24hSnowCm * 10) / 10,
    current,
    days,
  };
}

export function getCachedEcmwfForecast(
  resortId: string,
  elevationKey: ForecastElevation = 'mid',
): EcmwfForecast | null {
  return readCachedForecast(`${resortId}.${elevationKey}`);
}

export function getForecastFreezingLevelM(
  forecast: EcmwfForecast | null,
  selectedDate?: string | null,
): number | null {
  if (!forecast) return null;
  if (selectedDate) {
    const day = forecast.days.find((d) => d.date === selectedDate);
    if (day && day.slots.length > 0) {
      // Prefer midday (12:00) slot for representative daytime skiing freezing level
      const noon = day.slots.find((s) => s.hourLabel === '12:00') ?? day.slots[Math.floor(day.slots.length / 2)];
      if (noon) {
        if (typeof noon.freezingLevelM === 'number') return noon.freezingLevelM;
        const est = estimateFreezingLevelM(noon.tempC, forecast.elevationM);
        if (est !== null) return est;
      }
    }
  }
  if (forecast.current) {
    if (typeof forecast.current.freezingLevelM === 'number') {
      return forecast.current.freezingLevelM;
    }
    return estimateFreezingLevelM(forecast.current.tempC, forecast.elevationM);
  }
  return null;
}

function readCachedForecast(cacheKey: string): EcmwfForecast | null {
  const mem = forecastMemCache.get(cacheKey);
  if (mem) return mem;
  try {
    const raw = window.localStorage.getItem(CACHE_PREFIX + cacheKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as EcmwfForecast;
    if (parsed && Array.isArray(parsed.days)) {
      forecastMemCache.set(cacheKey, parsed);
      return parsed;
    }
  } catch {
    // Ignore storage errors
  }
  return null;
}

function writeCachedForecast(cacheKey: string, forecast: EcmwfForecast): void {
  forecastMemCache.set(cacheKey, forecast);
  try {
    window.localStorage.setItem(CACHE_PREFIX + cacheKey, JSON.stringify(forecast));
  } catch {
    // Ignore quota errors
  }
}

export async function fetchEcmwfForecast(
  resortId: string,
  elevationKey: ForecastElevation,
  geo: ResortGeoElevations,
  options?: { forceRefresh?: boolean; signal?: AbortSignal },
): Promise<EcmwfForecast> {
  const elevationM = geo.elevations[elevationKey];
  const cacheKey = `${resortId}.${elevationKey}`;
  const cached = readCachedForecast(cacheKey);

  if (
    !options?.forceRefresh &&
    cached &&
    Date.now() - cached.fetchedAt < CACHE_TTL_MS
  ) {
    return { ...cached, fromCache: true };
  }

  const params = new URLSearchParams({
    latitude: geo.lat.toFixed(4),
    longitude: geo.lon.toFixed(4),
    elevation: String(elevationM),
    models: 'ecmwf_ifs025',
    hourly: 'temperature_2m,wind_speed_10m,wind_gusts_10m,wind_direction_10m,snowfall',
    wind_speed_unit: 'ms',
    timezone: getActiveTimeZone(),
    forecast_days: '14',
  });

  const url = `https://api.open-meteo.com/v1/forecast?${params.toString()}`;

  try {
    const res = await fetch(url, { signal: options?.signal });
    if (!res.ok) {
      throw new Error(`Open-Meteo HTTP ${res.status}`);
    }
    const json = (await res.json()) as OpenMeteoResponse;
    const forecast = parseOpenMeteoToForecast(resortId, elevationKey, elevationM, json);
    writeCachedForecast(cacheKey, forecast);
    return forecast;
  } catch (err) {
    if (options?.signal?.aborted) {
      throw err;
    }
    // Graceful offline fallback to stale cache if available
    if (cached) {
      return { ...cached, fromCache: true };
    }
    throw err;
  }
}
