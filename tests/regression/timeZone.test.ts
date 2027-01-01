import { afterEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_TIME_ZONE,
  getTimeZoneOffsetHours,
  setActiveTimeZone,
  timeZoneForCountry,
  zonedWallTimeToMs,
} from '../../src/core/timeZone.ts';
import { getJstCurrentMinutes } from '../../src/planner/lastLift.ts';
import { formatMsToJstHHmm, parseJstDateTimeToMs } from '../../src/planner/routeMath.ts';
import { calculateSunriseSunset } from '../../src/planner/solarCalc.ts';

const PARIS = 'Europe/Paris';

describe('resort time zone', () => {
  afterEach(() => setActiveTimeZone(DEFAULT_TIME_ZONE));

  it('maps countries to zones and falls back to Japan', () => {
    expect(timeZoneForCountry('FR')).toBe(PARIS);
    expect(timeZoneForCountry('JP')).toBe('Asia/Tokyo');
    expect(timeZoneForCountry(undefined)).toBe('Asia/Tokyo');
  });

  it('follows the French daylight saving change on 28 March 2027', () => {
    expect(getTimeZoneOffsetHours('2027-02-15', PARIS)).toBe(1);
    expect(getTimeZoneOffsetHours('2027-03-27', PARIS)).toBe(1);
    expect(getTimeZoneOffsetHours('2027-03-29', PARIS)).toBe(2);
    expect(zonedWallTimeToMs(Date.UTC(2027, 2, 28, 1, 30), PARIS)).toBe(Date.UTC(2027, 2, 28, 0, 30));
    expect(zonedWallTimeToMs(Date.UTC(2027, 2, 28, 9, 0), PARIS)).toBe(Date.UTC(2027, 2, 28, 7, 0));
  });

  it('uses the active zone for last lift, itinerary and sunlight', () => {
    setActiveTimeZone(PARIS);
    const instant = Date.UTC(2027, 1, 15, 15, 30);
    expect(getJstCurrentMinutes(new Date(instant))).toBe(16 * 60 + 30);
    expect(formatMsToJstHHmm(instant)).toBe('16:30');
    expect(parseJstDateTimeToMs('2027-02-15', '16:30')).toBe(instant);
    // Les Arcs, mid-February: the sun rises around 07:35 and sets around 18:00 local time
    const sun = calculateSunriseSunset(45.57, 6.81, '2027-02-15');
    expect(sun.sunriseMinutes).toBeGreaterThan(7 * 60 + 20);
    expect(sun.sunriseMinutes).toBeLessThan(7 * 60 + 50);
    expect(sun.sunsetMinutes).toBeGreaterThan(17 * 60 + 45);
    expect(sun.sunsetMinutes).toBeLessThan(18 * 60 + 15);
  });
});
