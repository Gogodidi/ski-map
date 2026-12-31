import { describe, expect, it, vi } from 'vitest';
import {
  buildSummaryStats,
  compute3dDistanceM,
  computeElevationStats,
  computeMultiDaySchedule,
  estimateOffTrailDurationSec,
  formatDurationCompact,
  haversineMeters,
  scaleDurationByPace,
  subdivideStraightSegment,
} from '../../src/planner/routeMath.ts';
import { calculateSunriseSunset } from '../../src/planner/solarCalc.ts';
import {
  reverseLegGeometry,
  routeBetweenWaypoints,
  STANDARD_TRAIL_TIME_FACTOR,
} from '../../src/planner/trailRouter.ts';
import { SkiRoutePlanner } from '../../src/scene/routePlanner.ts';
import type { PlannerWaypoint, RouteLeg } from '../../src/types/route.ts';
import type { ParsedLift, ParsedPiste } from '../../src/scene/pistesAndLifts.ts';

function makeWp(id: string, lat: number, lon: number, ele: number, overrides: Partial<PlannerWaypoint> = {}): PlannerWaypoint {
  return {
    id,
    lat,
    lon,
    ele,
    name: id,
    isOvernight: false,
    restMinutes: 0,
    routingModeToHere: 'trail',
    ...overrides,
  };
}

describe('routeMath', () => {
  it('computes accurate haversine distance and straight subdivision', () => {
    expect(haversineMeters(42.867, 140.67, 42.867, 140.67)).toBe(0);
    const nisekoTokyo = haversineMeters(42.867, 140.67, 35.6812, 139.7671);
    expect(nisekoTokyo).toBeGreaterThan(795_000);
    expect(nisekoTokyo).toBeLessThan(810_000);

    expect(subdivideStraightSegment({ lat: 42.867, lon: 140.67 }, { lat: 42.867, lon: 140.67 })).toHaveLength(2);
    const sub = subdivideStraightSegment({ lat: 42.86, lon: 140.67 }, { lat: 42.862, lon: 140.67 });
    // ~222m at 50m step -> 5 segments = 6 points
    expect(sub.length).toBeGreaterThanOrEqual(5);
    expect(sub[0]).toEqual({ lat: 42.86, lon: 140.67 });
    expect(sub[sub.length - 1]).toEqual({ lat: 42.862, lon: 140.67 });
  });

  it('computes 3D distance, hysteresis-filtered elevation stats, duration, and pace scaling', () => {
    expect(computeElevationStats([])).toEqual({ ascentM: 0, descentM: 0, minEleM: 0, maxEleM: 0 });

    const d3 = compute3dDistanceM([
      { lat: 42.0, lon: 140.0, ele: 1000 },
      { lat: 42.0, lon: 140.0, ele: 1300 },
    ]);
    expect(d3).toBeCloseTo(300, 1);

    // ±1.5m jitter should be completely filtered by 3m hysteresis
    const noisyFlat = Array.from({ length: 20 }, (_, i) => ({
      lat: 42.0 + i * 0.0001,
      lon: 140.0,
      ele: 1000 + (i % 2 === 0 ? 1.4 : -1.4),
    }));
    const flatStats = computeElevationStats(noisyFlat);
    expect(flatStats.ascentM).toBe(0);
    expect(flatStats.descentM).toBe(0);

    const climbDesc = computeElevationStats([
      { lat: 42.0, lon: 140.0, ele: 1000 },
      { lat: 42.001, lon: 140.0, ele: 1100 },
      { lat: 42.002, lon: 140.0, ele: 1040 },
    ]);
    expect(climbDesc.ascentM).toBe(100);
    expect(climbDesc.descentM).toBe(60);

    // Off-trail duration: flat min 60s, uphill adds +6 s/m, steep downhill adds +3 s/m
    expect(estimateOffTrailDurationSec([{ lat: 42, lon: 140, ele: 1000 }])).toBe(60);
    const flatDur = estimateOffTrailDurationSec([
      { lat: 42.0, lon: 140.0, ele: 1000 },
      { lat: 42.009, lon: 140.0, ele: 1000 }, // ~1000m @ 4km/h = 900s
    ]);
    const uphillDur = estimateOffTrailDurationSec([
      { lat: 42.0, lon: 140.0, ele: 1000 },
      { lat: 42.009, lon: 140.0, ele: 1200 }, // +200m * 6s = +1200s
    ]);
    const steepDownDur = estimateOffTrailDurationSec([
      { lat: 42.0, lon: 140.0, ele: 1200 },
      { lat: 42.009, lon: 140.0, ele: 1000 }, // slope ~ -20% < -15% -> +200m * 3s = +600s
    ]);
    expect(uphillDur).toBeGreaterThan(flatDur + 1100);
    expect(steepDownDur).toBeGreaterThan(flatDur + 550);

    // Pace scaling clamped 50..200%
    expect(scaleDurationByPace(1000, 50)).toBe(2000);
    expect(scaleDurationByPace(1000, 200)).toBe(500);
    expect(scaleDurationByPace(1000, 10)).toBe(2000);
    expect(scaleDurationByPace(1000, 400)).toBe(500);

    expect(formatDurationCompact(0)).toBe('0m');
    expect(formatDurationCompact(Number.NaN)).toBe('0m');
    expect(formatDurationCompact(7200)).toBe('2h');
    expect(formatDurationCompact(5400)).toBe('1h 30m');
  });

  it('splits multi-day schedules on overnight markers, propagates rest, deduplicates joints, and flags afterSunset', () => {
    const wps = [
      makeWp('start', 42.86, 140.67, 500),
      makeWp('hut', 42.87, 140.68, 1200, { isOvernight: true, restMinutes: 45 }),
      makeWp('mid', 42.875, 140.685, 1400, { restMinutes: 30 }),
      makeWp('end', 42.88, 140.69, 900, { restMinutes: 60 }), // ignored at end of day
    ];
    const legs: RouteLeg[] = [
      {
        id: 'leg-1',
        fromId: 'start',
        toId: 'hut',
        mode: 'trail',
        points: [
          { lat: 42.86, lon: 140.67, ele: 500 },
          { lat: 42.87, lon: 140.68, ele: 1200 },
        ],
        distance3dM: 1500,
        ascentM: 700,
        descentM: 0,
        baseDurationSec: 3600,
      },
      {
        id: 'leg-2',
        fromId: 'hut',
        toId: 'mid',
        mode: 'trail',
        points: [
          { lat: 42.87, lon: 140.68, ele: 1200 },
          { lat: 42.875, lon: 140.685, ele: 1400 },
        ],
        distance3dM: 800,
        ascentM: 200,
        descentM: 0,
        baseDurationSec: 7200,
      },
      {
        id: 'leg-3',
        fromId: 'mid',
        toId: 'end',
        mode: 'trail',
        points: [
          { lat: 42.875, lon: 140.685, ele: 1400 },
          { lat: 42.88, lon: 140.69, ele: 900 },
        ],
        distance3dM: 1200,
        ascentM: 0,
        descentM: 500,
        baseDurationSec: 7200,
      },
    ];

    const days = computeMultiDaySchedule(wps, legs, 100, [
      { date: '2026-12-21', startTime: '08:00' },
      { date: '2026-12-21', startTime: '13:00' },
    ]);
    expect(days).toHaveLength(2);
    expect(days[0].waypointSchedules.map((w) => w.waypointId)).toEqual(['start', 'hut']);
    expect(days[1].waypointSchedules.map((w) => w.waypointId)).toEqual(['hut', 'mid', 'end']);
    // Junction point deduplicated: 2 + 2 - 1 = 3 points on day 2
    expect(days[1].points).toHaveLength(3);
    // Intermediate restMinutes applied on day 2 (30m); last waypoint rest (60m) ignored
    expect(days[1].restSec).toBe(30 * 60);
    // Day 2 starts 13:00 + 2h + 30m + 2h = 17:30 > winter sunset (~16:05 JST)
    expect(days[0].afterSunset).toBe(false);
    expect(days[1].afterSunset).toBe(true);

    const summary = buildSummaryStats(days);
    expect(summary.totalDistance3dM).toBe(3500);
    expect(summary.totalAscentM).toBe(900);
    expect(summary.totalDescentM).toBe(500);
    expect(summary.minEleM).toBe(500);
    expect(summary.maxEleM).toBe(1400);
  });
});

describe('solarCalc', () => {
  it('computes seasonal sunrise/sunset for Niseko and handles invalid/polar dates', () => {
    const summer = calculateSunriseSunset(42.867, 140.67, '2026-06-21', 9);
    const winter = calculateSunriseSunset(42.867, 140.67, '2026-12-21', 9);
    expect(summer.sunriseMinutes).toBeGreaterThan(220);
    expect(summer.sunriseMinutes).toBeLessThan(260);
    expect(summer.sunsetMinutes).toBeGreaterThan(1140);
    expect(summer.sunsetMinutes).toBeLessThan(1180);

    expect(winter.sunriseMinutes).toBeGreaterThan(400);
    expect(winter.sunriseMinutes).toBeLessThan(450);
    expect(winter.sunsetMinutes).toBeGreaterThan(940);
    expect(winter.sunsetMinutes).toBeLessThan(990);

    expect(calculateSunriseSunset(42.867, 140.67, 'bad-date')).toEqual({
      sunrise: null,
      sunset: null,
      sunriseMinutes: null,
      sunsetMinutes: null,
    });
    expect(calculateSunriseSunset(80, 0, '2026-06-21', 0)).toEqual({
      sunrise: null,
      sunset: null,
      sunriseMinutes: null,
      sunsetMinutes: null,
    });
  });
});

describe('trailRouter', () => {
  const from = makeWp('a', 42.86, 140.67, 500);
  const to = makeWp('b', 42.87, 140.68, 900);

  it('routes straight mode without calling ORS or BRouter', async () => {
    const fetchMock = vi.fn(async () => new Response('miss', { status: 404 }));
    vi.stubGlobal('fetch', fetchMock);

    const leg = await routeBetweenWaypoints(from, to, 'straight');
    expect(leg.mode).toBe('straight');
    expect(leg.fallbackFromTrail).toBeUndefined();
    expect(leg.points.length).toBeGreaterThanOrEqual(2);
    expect(fetchMock.mock.calls.every(([u]) => !String(u).includes('brouter') && !String(u).includes('openrouteservice'))).toBe(true);
  });

  it('uses ORS when key provided and multiplies duration by STANDARD_TRAIL_TIME_FACTOR', async () => {
    const fetchMock = vi.fn(async () =>
      new Response(
        JSON.stringify({
          features: [
            {
              geometry: {
                coordinates: [
                  [140.67, 42.86, 500],
                  [140.675, 42.865, 700],
                  [140.68, 42.87, 900],
                ],
              },
              properties: { summary: { duration: 1000 } },
            },
          ],
        }),
        { status: 200 },
      ),
    );
    vi.stubGlobal('fetch', fetchMock);

    const leg = await routeBetweenWaypoints(from, to, 'trail', { orsApiKey: 'test-key' });
    expect(leg.mode).toBe('trail');
    expect(leg.baseDurationSec).toBe(Math.round(1000 * STANDARD_TRAIL_TIME_FACTOR));
    expect(String(fetchMock.mock.calls[0][0])).toContain('openrouteservice.org');
  });

  it('falls back ORS -> BRouter hiking-mountain -> trekking -> straight with fallbackFromTrail flag', async () => {
    const calls: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        calls.push(url);
        return new Response('down', { status: 503 });
      }),
    );

    const leg = await routeBetweenWaypoints(from, to, 'trail', { orsApiKey: 'k' });
    expect(calls.some((u) => u.includes('openrouteservice.org'))).toBe(true);
    expect(calls.some((u) => u.includes('profile=hiking-mountain'))).toBe(true);
    expect(calls.some((u) => u.includes('profile=trekking'))).toBe(true);
    expect(leg.mode).toBe('straight');
    expect(leg.fallbackFromTrail).toBe(true);
  });

  it('propagates abort errors cleanly', async () => {
    const ctrl = new AbortController();
    ctrl.abort();
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        const err = new DOMException('Aborted', 'AbortError');
        throw err;
      }),
    );
    await expect(
      routeBetweenWaypoints(from, to, 'trail', { orsApiKey: 'k', signal: ctrl.signal }),
    ).rejects.toThrow(/Aborted/);
  });

  it('reverses leg geometry, swaps ascent/descent, and preserves fallbackFromTrail without fetching', () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const orig: RouteLeg = {
      id: 'leg-a-b',
      fromId: 'a',
      toId: 'b',
      mode: 'straight',
      fallbackFromTrail: true,
      points: [
        { lat: 42.86, lon: 140.67, ele: 500 },
        { lat: 42.865, lon: 140.675, ele: 900 },
      ],
      distance3dM: 900,
      ascentM: 400,
      descentM: 0,
      baseDurationSec: 3000,
    };
    const rev = reverseLegGeometry(orig, 'b', 'a');
    expect(rev.fromId).toBe('b');
    expect(rev.toId).toBe('a');
    expect(rev.fallbackFromTrail).toBe(true);
    expect(rev.points[0].ele).toBe(900);
    expect(rev.points[1].ele).toBe(500);
    expect(rev.ascentM).toBe(0);
    expect(rev.descentM).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('SkiRoutePlanner (in-resort Dijkstra)', () => {
  const lifts: ParsedLift[] = [
    {
      id: 'lift-1',
      name: 'Main Quad',
      liftType: 'chair_lift',
      durationSeconds: 300,
      lengthM: 1000,
      points3D: [
        [0, 500, 0],
        [0, 900, -1000],
      ],
    } as ParsedLift,
  ];
  const easyPiste: ParsedPiste = {
    id: 'piste-easy',
    name: 'Green Cruise',
    difficulty: 'easy',
    isPolygon: false,
    lengthM: 1200,
    points3D: [
      [0, 900, -1000],
      [200, 700, -500],
      [0, 500, 0],
    ],
  } as ParsedPiste;
  const advPiste: ParsedPiste = {
    id: 'piste-adv',
    name: 'Black Wall',
    difficulty: 'advanced',
    isPolygon: false,
    lengthM: 950,
    points3D: [
      [0, 900, -1000],
      [0, 500, 0],
    ],
  } as ParsedPiste;

  it('plans lift + easy descent under easy filter and blocks advanced-only route until all filter', () => {
    const plannerMixed = new SkiRoutePlanner([easyPiste], lifts);
    const bot = plannerMixed.stops.find((s) => s.kind === 'lift_bottom')!;
    const top = plannerMixed.stops.find((s) => s.kind === 'lift_top')!;

    const up = plannerMixed.plan(bot.id, top.id, 'easy');
    expect(up).not.toBeNull();
    expect(up!.segments[0].kind).toBe('lift');

    const down = plannerMixed.plan(top.id, bot.id, 'easy');
    expect(down).not.toBeNull();
    expect(down!.segments[0].name).toBe('Green Cruise');

    expect(plannerMixed.plan(bot.id, bot.id, 'all')).toBeNull();
    expect(plannerMixed.plan('unknown', bot.id, 'all')).toBeNull();

    const plannerAdvOnly = new SkiRoutePlanner([advPiste], lifts);
    const aBot = plannerAdvOnly.stops.find((s) => s.kind === 'lift_bottom')!;
    const aTop = plannerAdvOnly.stops.find((s) => s.kind === 'lift_top')!;
    expect(plannerAdvOnly.plan(aTop.id, aBot.id, 'easy')).toBeNull();
    expect(plannerAdvOnly.plan(aTop.id, aBot.id, 'all')).not.toBeNull();
  });
});
