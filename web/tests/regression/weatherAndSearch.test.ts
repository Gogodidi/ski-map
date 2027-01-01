import { describe, expect, it, vi } from 'vitest';
import {
  fetchEcmwfForecast,
  loadResortGeoElevations,
  type ResortGeoElevations,
} from '../../src/data/ecmwfWeather.ts';
import { fetchRouteWeatherForecast } from '../../src/planner/routeWeather.ts';
import {
  fetchOverpassMountainPois,
  searchLocalPlaces,
  searchPlacesWithNominatim,
} from '../../src/planner/placeSearch.ts';
import { fetchSkiOverlayGeoJson } from '../../src/planner/skiOverlayFeatures.ts';
import type { DaySchedule } from '../../src/types/route.ts';

function buildHourlyOpenMeteo(startDate: string, hours = 48) {
  const times: string[] = [];
  const temps: number[] = [];
  const winds: number[] = [];
  const gusts: number[] = [];
  const dirs: number[] = [];
  const snows: number[] = [];
  const precips: number[] = [];
  const snowDepths: number[] = [];

  const base = new Date(`${startDate}T00:00:00Z`).getTime();
  for (let i = 0; i < hours; i++) {
    const dt = new Date(base + i * 3600_000);
    const iso = dt.toISOString().slice(0, 16);
    times.push(iso);
    temps.push(-5 + (i % 6));
    winds.push(4 + (i % 3));
    gusts.push(9 + (i % 4));
    dirs.push(270);
    snows.push(i < 24 ? 1.0 : 0.5);
    precips.push(0.5);
    snowDepths.push(1.25); // 125 cm
  }

  return {
    elevation: 850,
    hourly: {
      time: times,
      temperature_2m: temps,
      wind_speed_10m: winds,
      wind_gusts_10m: gusts,
      wind_direction_10m: dirs,
      snowfall: snows,
      precipitation: precips,
      snow_depth: snowDepths,
    },
  };
}

describe('ecmwfWeather', () => {
  it('loads manifest geo elevations and falls back to midpoint when home.y is out of range', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            origin: { lat: 42.867, lon: 140.67 },
            home: { y: 9999 }, // outside [300, 1300]
            terrain: { heightmap: { min: 300, max: 1300 } },
          }),
          { status: 200 },
        ),
      ),
    );
    const geo = await loadResortGeoElevations('test-geo-midpoint', '/packs/test/');
    expect(geo).toEqual({
      lat: 42.867,
      lon: 140.67,
      elevations: { bot: 300, mid: 800, top: 1300 },
    });
  });

  it('aggregates hourly forecast into days/3h slots, caches results, supports forceRefresh, and falls back to stale cache', async () => {
    const geo: ResortGeoElevations = {
      lat: 42.867,
      lon: 140.67,
      elevations: { top: 1200, mid: 850, bot: 400 },
    };
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify(buildHourlyOpenMeteo('2026-12-27', 48)), { status: 200 }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const first = await fetchEcmwfForecast('test-weather-cache-1', 'mid', geo);
    expect(first.fromCache).toBe(false);
    expect(first.days).toHaveLength(2);
    expect(first.days[0].slots).toHaveLength(8);
    expect(first.totalSnow14dCm).toBe(36);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const second = await fetchEcmwfForecast('test-weather-cache-1', 'mid', geo);
    expect(second.fromCache).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const refreshed = await fetchEcmwfForecast('test-weather-cache-1', 'mid', geo, {
      forceRefresh: true,
    });
    expect(refreshed.fromCache).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(2);

    fetchMock.mockRejectedValueOnce(new Error('offline'));
    const fallback = await fetchEcmwfForecast('test-weather-cache-1', 'mid', geo, {
      forceRefresh: true,
    });
    expect(fallback.fromCache).toBe(true);
    expect(fallback.days).toHaveLength(2);
  });
});

describe('routeWeather', () => {
  it('handles single-object and array JSON, converts snow_depth m->cm, flags outOfRangeDays, and chunks >20 anchors', async () => {
    const singleDay: DaySchedule = {
      dayIndex: 0,
      date: '2026-12-27',
      startTime: '06:00',
      sunrise: '07:00',
      sunset: '16:05',
      startMs: Date.UTC(2026, 11, 26, 21, 0),
      endMs: Date.UTC(2026, 11, 26, 21, 0),
      afterSunset: false,
      distance3dM: 0,
      ascentM: 0,
      descentM: 0,
      movingSec: 0,
      restSec: 0,
      waypointSchedules: [],
      points: [
        { lat: 42.86, lon: 140.67, ele: 900, cumDistM: 0, dayDistM: 0, etaMs: Date.UTC(2026, 11, 26, 21, 0), dayIndex: 0, legIndex: 0 },
      ],
    };

    // Single-object response
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify(buildHourlyOpenMeteo('2026-12-27', 24)), { status: 200 })),
    );
    const singleRes = await fetchRouteWeatherForecast([singleDay]);
    expect(singleRes.samples).toHaveLength(1);
    expect(singleRes.samples[0].snowDepthCm).toBe(125);
    expect(singleRes.outOfRangeDays).toEqual([]);

    // 25 hourly anchors -> should chunk into 2 Open-Meteo requests (20 + 5)
    const startMs = Date.UTC(2026, 11, 26, 21, 0); // 2026-12-27T06:00 JST
    const longDay: DaySchedule = {
      ...singleDay,
      points: Array.from({ length: 25 }, (_, i) => ({
        lat: 42.86 + i * 0.001,
        lon: 140.67,
        ele: 900 + i * 10,
        cumDistM: i * 1000,
        dayDistM: i * 1000,
        etaMs: startMs + i * 3600_000,
        dayIndex: 0,
        legIndex: 0,
      })),
    };
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(String(input));
      const count = url.searchParams.get('latitude')!.split(',').length;
      return new Response(
        JSON.stringify(Array.from({ length: count }, () => buildHourlyOpenMeteo('2026-12-27', 24))),
        { status: 200 },
      );
    });
    vi.stubGlobal('fetch', fetchMock);

    const chunkedRes = await fetchRouteWeatherForecast([longDay]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(chunkedRes.samples).toHaveLength(25);
    // Hours past 2026-12-27T23:00 are outside the 24h mock -> outOfRangeDays includes 0
    expect(chunkedRes.outOfRangeDays).toEqual([0]);
  });
});

describe('placeSearch and Overpass POIs', () => {
  const sampleResorts = [
    { id: 'niseko-united', name: '二世谷聯合雪場', regionName: '北海道' },
    { id: 'hakuba-happo-one', name: '白馬八方尾根', regionName: '長野縣' },
  ];

  it('searches local resorts and Japan peaks by zh-TW, ja, and en', () => {
    expect(searchLocalPlaces('ニセコ', 'ja', sampleResorts).some((r) => r.resortId === 'niseko-united')).toBe(true);
    expect(searchLocalPlaces('Hakuba', 'en', sampleResorts).some((r) => r.resortId === 'hakuba-happo-one')).toBe(true);
    expect(searchLocalPlaces('羊蹄山', 'zh-TW', sampleResorts).some((r) => r.source === 'peak')).toBe(true);
  });

  it('merges Nominatim results with deduplication and falls back to local on HTTP failure', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(
          JSON.stringify([
            // Duplicate very close to Niseko
            { place_id: 1, lat: '42.867', lon: '140.670', display_name: 'Niseko Dup, Hokkaido', name: 'Niseko Dup' },
            // Distinct remote result
            { place_id: 2, lat: '42.900', lon: '140.750', display_name: 'Kutchan Station, Hokkaido', name: 'Kutchan Station', type: 'station' },
          ]),
          { status: 200 },
        ),
      ),
    );
    const merged = await searchPlacesWithNominatim('Niseko', 'en', sampleResorts);
    expect(merged.some((r) => r.id === 'nom-1')).toBe(false);
    expect(merged.some((r) => r.id === 'nom-2')).toBe(true);

    vi.stubGlobal('fetch', vi.fn(async () => new Response('err', { status: 500 })));
    const fallback = await searchPlacesWithNominatim('Niseko', 'en', sampleResorts);
    expect(fallback.some((r) => r.resortId === 'niseko-united')).toBe(true);
  });

  it('classifies Overpass mountain POIs and caches repeated bbox queries', async () => {
    const fetchMock = vi.fn(async () =>
      new Response(
        JSON.stringify({
          elements: [
            { type: 'node', id: 1, lat: 42.8, lon: 140.8, tags: { natural: 'peak', name: 'Mt. Test', ele: '1898' } },
            { type: 'node', id: 2, lat: 42.81, lon: 140.81, tags: { tourism: 'alpine_hut', name: 'Test Hut' } },
            { type: 'node', id: 3, lat: 42.82, lon: 140.82, tags: { highway: 'trailhead', name: 'Test Gate' } },
            { type: 'node', id: 4, lat: 42.83, lon: 140.83, tags: { mountain_pass: 'yes', name: 'Test Pass' } },
          ],
        }),
        { status: 200 },
      ),
    );
    vi.stubGlobal('fetch', fetchMock);
    const bounds = { south: 42.75, west: 140.75, north: 42.85, east: 140.85 };
    const pois1 = await fetchOverpassMountainPois(bounds);
    expect(pois1.map((p) => p.kind)).toEqual(['peak', 'hut', 'trailhead', 'pass']);
    expect(pois1[0].elevation).toBe(1898);

    const pois2 = await fetchOverpassMountainPois(bounds);
    expect(pois2).toHaveLength(4);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe('skiOverlayFeatures', () => {
  it('parses boundaries, stations (deduped), lit pistes, snow parks, and backcountry zones with caching', async () => {
    const fetchMock = vi.fn(async () =>
      new Response(
        JSON.stringify({
          elements: [
            {
              type: 'way',
              id: 10,
              tags: { landuse: 'winter_sports', name: 'Boundary' },
              geometry: [
                { lat: 36.0, lon: 138.0 },
                { lat: 36.01, lon: 138.0 },
                { lat: 36.01, lon: 138.01 },
                { lat: 36.0, lon: 138.0 },
              ],
            },
            {
              type: 'relation',
              id: 11,
              tags: { landuse: 'winter_sports', name: 'Rel' },
              members: [
                { type: 'way', ref: 1, role: 'outer', geometry: [{ lat: 36.0, lon: 138.0 }, { lat: 36.02, lon: 138.02 }] },
                { type: 'way', ref: 2, role: 'inner', geometry: [{ lat: 36.005, lon: 138.005 }, { lat: 36.006, lon: 138.006 }] },
              ],
            },
            { type: 'node', id: 20, lat: 36.01, lon: 138.01, tags: { aerialway: 'station', name: 'Gondola Top' } },
            // Duplicate station node within STATION_DEDUPE_DEG
            { type: 'node', id: 21, lat: 36.01001, lon: 138.01001, tags: { aerialway: 'station', name: 'Dup' } },
            {
              type: 'way',
              id: 22,
              tags: { aerialway: 'station', name: 'Station Building' },
              geometry: [
                { lat: 36.02, lon: 138.02 },
                { lat: 36.021, lon: 138.02 },
                { lat: 36.021, lon: 138.021 },
                { lat: 36.02, lon: 138.02 },
              ],
            },
            {
              type: 'way',
              id: 30,
              tags: { 'piste:type': 'downhill', lit: 'yes' },
              geometry: [{ lat: 36.0, lon: 138.0 }, { lat: 36.01, lon: 138.01 }],
            },
            {
              type: 'way',
              id: 31,
              tags: { 'piste:type': 'snow_park', name: 'Park' },
              geometry: [{ lat: 36.0, lon: 138.0 }, { lat: 36.005, lon: 138.005 }],
            },
            {
              type: 'way',
              id: 32,
              tags: { 'piste:type': 'downhill', 'piste:grooming': 'backcountry', name: 'Bowl' },
              geometry: [{ lat: 36.0, lon: 138.0 }, { lat: 36.01, lon: 138.02 }],
            },
          ],
        }),
        { status: 200 },
      ),
    );
    vi.stubGlobal('fetch', fetchMock);

    const bounds = { south: 36.0, west: 138.0, north: 36.03, east: 138.03 };
    const fc1 = await fetchSkiOverlayGeoJson(bounds);
    const kinds = fc1.features.map((f) => f.properties?.kind);
    expect(kinds).toContain('boundary');
    expect(kinds).toContain('station');
    expect(kinds).toContain('station-building');
    expect(kinds).toContain('lit-piste');
    expect(kinds).toContain('snow-park');
    expect(kinds).toContain('backcountry-line');
    // Station dedupe keeps Gondola Top + Station Building centroid = 2 stations
    expect(kinds.filter((k) => k === 'station')).toHaveLength(2);
    // Relation skips inner ring -> only 2 boundary features (way 10 + rel 11 outer)
    expect(kinds.filter((k) => k === 'boundary')).toHaveLength(2);

    const fc2 = await fetchSkiOverlayGeoJson(bounds);
    expect(fc2.features.length).toBe(fc1.features.length);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
