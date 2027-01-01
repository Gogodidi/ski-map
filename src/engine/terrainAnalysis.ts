import { getActiveTimeZone, getTimeZoneOffsetHours } from '../core/timeZone.ts';
import { calculateSunriseSunset, type SolarTimes } from '../planner/solarCalc.ts';

export type TerrainOverlayMode = 'none' | 'slope' | 'avalanche' | 'aspect' | 'flat';

export interface TerrainAnalysisState {
  overlayMode: TerrainOverlayMode;
  sunEnabled: boolean;
  /** YYYY-MM-DD in resort local timezone. */
  sunDate: string;
  /** Local minutes since midnight [0..1440]. */
  sunMinutes: number;
  freezeEnabled: boolean;
  /** Freezing level (0°C) elevation in meters. */
  freezeElevationM: number;
  /** Whether freezeElevationM is synced to ECMWF forecast vs manually overridden. */
  freezeSource: 'ecmwf' | 'manual';
}

export interface SolarPosition {
  altitudeDeg: number;
  azimuthDeg: number;
  /** Unit vector pointing toward the sun in 3D world space (+X=East, +Y=Up, +Z=South). */
  dirWorld: [number, number, number];
  isDaylight: boolean;
  compassLabel: string;
  solarTimes: SolarTimes;
}

export interface TerrainAnalysisShaderPayload {
  /** 0=none, 1=slope, 2=avalanche, 3=aspect, 4=flat */
  overlayModeCode: number;
  sunEnabled: boolean;
  sunDir: [number, number, number];
  sunAltDeg: number;
  freezeEnabled: boolean;
  freezeElevationM: number;
}

const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;

/** Standard atmospheric environmental lapse rate (°C per meter). */
export const STANDARD_LAPSE_RATE_C_PER_M = 0.0065;

export const OVERLAY_MODE_CODE: Record<TerrainOverlayMode, number> = {
  none: 0,
  slope: 1,
  avalanche: 2,
  aspect: 3,
  flat: 4,
};

export interface LegendBand {
  color: string;
  label: string;
}

export const SLOPE_LEGEND_BANDS: readonly LegendBand[] = [
  { color: '#22b573', label: '<15°' },
  { color: '#2589bd', label: '15–25°' },
  { color: '#f59e0b', label: '25–35°' },
  { color: '#ef4444', label: '35–45°' },
  { color: '#8b5cf6', label: '45°+' },
];

export const AVALANCHE_LEGEND_BANDS: readonly LegendBand[] = [
  { color: '#facc15', label: '27–30°' },
  { color: '#f97316', label: '30–35°' },
  { color: '#ef4444', label: '35–45°' },
  { color: '#c026d3', label: '45–50°' },
  { color: '#6d28d9', label: '50°+' },
];

export const ASPECT_LEGEND_BANDS: readonly LegendBand[] = [
  { color: '#1d4ed8', label: 'N' },
  { color: '#0284c7', label: 'NE' },
  { color: '#0d9488', label: 'E' },
  { color: '#65a30d', label: 'SE' },
  { color: '#eab308', label: 'S' },
  { color: '#ea580c', label: 'SW' },
  { color: '#dc2626', label: 'W' },
  { color: '#6366f1', label: 'NW' },
];

export const FLAT_LEGEND_BANDS: readonly LegendBand[] = [
  { color: '#06b6d4', label: '<4°' },
  { color: '#f59e0b', label: '4–8°' },
];

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function dayOfYear(year: number, month: number, day: number): number {
  const start = Date.UTC(year, 0, 0);
  const current = Date.UTC(year, month - 1, day);
  return Math.floor((current - start) / 86_400_000);
}

export function compass8FromAzimuth(azimuthDeg: number): string {
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  const norm = ((azimuthDeg % 360) + 360) % 360;
  return dirs[Math.round(norm / 45) % 8];
}

export function formatMinutesAsHHmm(minutes: number): string {
  const clamped = ((Math.round(minutes) % 1440) + 1440) % 1440;
  const hh = Math.floor(clamped / 60);
  const mm = clamped % 60;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

export function getJstTodayDateStr(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('sv-SE', {
    timeZone: getActiveTimeZone(),
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '01';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

export function getJstNowMinutes(now: Date = new Date()): number {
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
 * Computes solar altitude, compass azimuth (0°=N, 90°=E, 180°=S, 270°=W),
 * and unit light direction vector in 3D world coordinates (+X=East, +Y=Up, +Z=South).
 * Uses the NOAA Solar Calculation equations (accurate to ~0.01° for declination & EoT).
 */
export function calculateSolarPosition(
  lat: number,
  lon: number,
  dateStr: string,
  minutesLocal: number,
  tzOffsetHours = getTimeZoneOffsetHours(dateStr),
): SolarPosition {
  const solarTimes = calculateSunriseSunset(lat, lon, dateStr, tzOffsetHours);
  const parts = dateStr.split('-').map(Number);
  const year = Number.isFinite(parts[0]) ? parts[0] : 2026;
  const month = Number.isFinite(parts[1]) ? parts[1] : 1;
  const day = Number.isFinite(parts[2]) ? parts[2] : 20;

  const doy = dayOfYear(year, month, day);
  const clampedMin = clamp(minutesLocal, 0, 1440);
  const hourLocal = clampedMin / 60;

  // Fractional year in radians (NOAA formula)
  const gamma = ((2 * Math.PI) / 365) * (doy - 1 + (hourLocal - 12) / 24);

  // Equation of time (minutes)
  const eqTime =
    229.18 *
    (0.000075 +
      0.001868 * Math.cos(gamma) -
      0.032077 * Math.sin(gamma) -
      0.014615 * Math.cos(2 * gamma) -
      0.040849 * Math.sin(2 * gamma));

  // Solar declination angle (radians)
  const decl =
    0.006918 -
    0.399912 * Math.cos(gamma) +
    0.070257 * Math.sin(gamma) -
    0.006758 * Math.cos(2 * gamma) +
    0.000907 * Math.sin(2 * gamma) -
    0.002697 * Math.cos(3 * gamma) +
    0.00148 * Math.sin(3 * gamma);

  // True solar time (minutes)
  const timeOffset = eqTime + 4 * lon - 60 * tzOffsetHours;
  const trueSolarTime = ((clampedMin + timeOffset) % 1440 + 1440) % 1440;

  // Hour angle (degrees; negative in morning, positive in afternoon)
  const haDeg = trueSolarTime / 4 - 180;
  const haRad = haDeg * DEG_TO_RAD;
  const latRad = lat * DEG_TO_RAD;

  // Solar zenith angle
  const cosZenith = clamp(
    Math.sin(latRad) * Math.sin(decl) + Math.cos(latRad) * Math.cos(decl) * Math.cos(haRad),
    -1,
    1,
  );
  const zenithRad = Math.acos(cosZenith);
  const altitudeDeg = 90 - zenithRad * RAD_TO_DEG;

  // Solar azimuth angle (clockwise from North: 0°=N, 90°=E, 180°=S, 270°=W)
  const sinZenith = Math.sin(zenithRad);
  let azimuthDeg = 180;
  if (sinZenith > 1e-6 && Math.abs(Math.cos(latRad)) > 1e-6) {
    const cosAz = clamp(
      (Math.sin(decl) - Math.sin(latRad) * cosZenith) / (Math.cos(latRad) * sinZenith),
      -1,
      1,
    );
    const azBase = Math.acos(cosAz) * RAD_TO_DEG;
    azimuthDeg = haDeg > 0 ? (360 - azBase) % 360 : azBase;
  }

  const altRad = altitudeDeg * DEG_TO_RAD;
  const azRad = azimuthDeg * DEG_TO_RAD;
  const cosAlt = Math.cos(altRad);

  // World space: +X = East, +Y = Up, +Z = South (-Z = North)
  const dx = cosAlt * Math.sin(azRad);
  const dy = Math.sin(altRad);
  const dz = -cosAlt * Math.cos(azRad);
  const len = Math.hypot(dx, dy, dz) || 1;

  return {
    altitudeDeg: Math.round(altitudeDeg * 10) / 10,
    azimuthDeg: Math.round(azimuthDeg * 10) / 10,
    dirWorld: [dx / len, dy / len, dz / len],
    isDaylight: altitudeDeg > 0,
    compassLabel: compass8FromAzimuth(azimuthDeg),
    solarTimes,
  };
}

/**
 * Estimates the 0°C freezing level altitude (meters ASL) from temperature at a known elevation,
 * using the standard environmental lapse rate (6.5°C / 1000 m), clamped to [0, 5000].
 * Returns null if temperature is missing.
 */
export function estimateFreezingLevelM(
  tempC: number | null | undefined,
  referenceElevationM: number,
  lapseRateCPerM = STANDARD_LAPSE_RATE_C_PER_M,
): number | null {
  if (typeof tempC !== 'number' || !Number.isFinite(tempC)) return null;
  if (!Number.isFinite(referenceElevationM)) return null;
  const raw = referenceElevationM + tempC / lapseRateCPerM;
  return Math.round(clamp(raw, 0, 5000) / 10) * 10;
}

/**
 * Converts a terrain gradient (dh/dx toward +East, dh/dz toward +South) into:
 * - slopeDeg: [0..90]
 * - aspectDeg: compass azimuth of the downhill-facing normal (0°=N, 90°=E, 180°=S, 270°=W)
 * Matches the GLSL calculation used in the Clean 3D terrain analysis shader.
 */
export function gradientToSlopeAndAspect(
  dhdx: number,
  dhdz: number,
): { slopeDeg: number; aspectDeg: number } {
  const gradMag = Math.hypot(dhdx, dhdz);
  const slopeDeg = Math.atan(gradMag) * RAD_TO_DEG;
  if (gradMag < 1e-9) {
    return { slopeDeg: 0, aspectDeg: 0 };
  }
  // Downhill normal horizontal projection: (-dhdx toward East, -dhdz toward South = +dhdz toward North)
  const rad = Math.atan2(-dhdx, dhdz);
  const aspectDeg = ((rad * RAD_TO_DEG) % 360 + 360) % 360;
  return { slopeDeg, aspectDeg };
}

/**
 * Builds the GPU shader payload from high-level UI state and resort coordinates.
 */
export function buildTerrainAnalysisShaderPayload(
  state: TerrainAnalysisState,
  lat: number,
  lon: number,
): TerrainAnalysisShaderPayload {
  const solar = calculateSolarPosition(lat, lon, state.sunDate, state.sunMinutes);
  return {
    overlayModeCode: OVERLAY_MODE_CODE[state.overlayMode] ?? 0,
    sunEnabled: state.sunEnabled,
    sunDir: solar.dirWorld,
    sunAltDeg: solar.altitudeDeg,
    freezeEnabled: state.freezeEnabled,
    freezeElevationM: clamp(state.freezeElevationM, 0, 5000),
  };
}

/**
 * Classifies where the 0°C freezing line sits relative to resort [bot, top] elevations.
 */
export type FreezeZoneStatus = 'all-frozen' | 'mid-mountain' | 'all-above-zero';

export function classifyFreezeZone(
  freezeElevationM: number,
  botM: number,
  topM: number,
): FreezeZoneStatus {
  if (freezeElevationM <= botM) return 'all-frozen';
  if (freezeElevationM >= topM) return 'all-above-zero';
  return 'mid-mountain';
}
