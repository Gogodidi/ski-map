import { getTimeZoneOffsetHours } from '../core/timeZone.ts';
export interface SolarTimes {
  sunrise: string | null;
  sunset: string | null;
  sunriseMinutes: number | null;
  sunsetMinutes: number | null;
}

const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;
// Official zenith for sunrise/sunset (includes refraction + solar disc radius)
const SUNRISE_ZENITH_DEG = 90.833;

function normalizeDeg(deg: number): number {
  let d = deg % 360;
  if (d < 0) d += 360;
  return d;
}

function dayOfYear(year: number, month: number, day: number): number {
  const start = Date.UTC(year, 0, 0);
  const current = Date.UTC(year, month - 1, day);
  return Math.floor((current - start) / 86_400_000);
}

function formatMinutesHHmm(totalMinutes: number): string {
  let m = Math.round(totalMinutes);
  m = ((m % 1440) + 1440) % 1440;
  const hh = Math.floor(m / 60);
  const mm = m % 60;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

/**
 * Pure NOAA astronomical sunrise / sunset calculation for (lat, lon, dateStr).
 * Defaults to the offset of the active resort time zone on that date.
 */
export function calculateSunriseSunset(
  lat: number,
  lon: number,
  dateStr: string,
  tzOffsetHours = getTimeZoneOffsetHours(dateStr),
): SolarTimes {
  const parts = dateStr.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) {
    return { sunrise: null, sunset: null, sunriseMinutes: null, sunsetMinutes: null };
  }
  const [year, month, day] = parts;
  const n = dayOfYear(year, month, day);
  const lngHour = lon / 15;

  const computeEvent = (isSunrise: boolean): number | null => {
    const t = n + ((isSunrise ? 6 : 18) - lngHour) / 24;

    // Sun's mean anomaly
    const M = 0.9856 * t - 3.289;
    // Sun's true longitude
    const L = normalizeDeg(
      M + 1.916 * Math.sin(M * DEG_TO_RAD) + 0.02 * Math.sin(2 * M * DEG_TO_RAD) + 282.634,
    );

    // Sun's right ascension (in hours)
    let RA = normalizeDeg(Math.atan(0.91764 * Math.tan(L * DEG_TO_RAD)) * RAD_TO_DEG);
    const Lquadrant = Math.floor(L / 90) * 90;
    const RAquadrant = Math.floor(RA / 90) * 90;
    RA = (RA + (Lquadrant - RAquadrant)) / 15;

    // Sun's declination
    const sinDec = 0.39782 * Math.sin(L * DEG_TO_RAD);
    const cosDec = Math.cos(Math.asin(sinDec));

    // Sun's local hour angle
    const cosH =
      (Math.cos(SUNRISE_ZENITH_DEG * DEG_TO_RAD) - sinDec * Math.sin(lat * DEG_TO_RAD)) /
      (cosDec * Math.cos(lat * DEG_TO_RAD));

    if (cosH > 1 || cosH < -1) {
      return null;
    }

    const H = isSunrise
      ? (360 - Math.acos(cosH) * RAD_TO_DEG) / 15
      : (Math.acos(cosH) * RAD_TO_DEG) / 15;

    const T = H + RA - 0.06571 * t - 6.622;
    let UT = (T - lngHour) % 24;
    if (UT < 0) UT += 24;

    let localHours = (UT + tzOffsetHours) % 24;
    if (localHours < 0) localHours += 24;
    return localHours * 60;
  };

  const srMin = computeEvent(true);
  const ssMin = computeEvent(false);

  return {
    sunrise: srMin !== null ? formatMinutesHHmm(srMin) : null,
    sunset: ssMin !== null ? formatMinutesHHmm(ssMin) : null,
    sunriseMinutes: srMin !== null ? Math.round(srMin) : null,
    sunsetMinutes: ssMin !== null ? Math.round(ssMin) : null,
  };
}
