import { describe, expect, it } from 'vitest';
import {
  applyPrivacyMask,
  buildReliveTimeline,
  detectReliveEngine,
  haversineDistanceM,
  processReliveTrack,
  sampleReliveTimeline,
  smoothTrackPoints,
  type RawTrackPoint,
} from '../../src/planner/reliveTrackProcessor.ts';
import { computeMapLibreCameraState } from '../../src/planner/reliveCamera.ts';
import { computeThreeCameraState } from '../../src/engine/threeReliveCamera.ts';

function makeSkiRunPoints(): RawTrackPoint[] {
  const pts: RawTrackPoint[] = [];
  const startLat = 42.86;
  const startLon = 140.665;
  const t0 = Date.UTC(2026, 1, 10, 9, 0, 0);

  // Lift up (slow climb ~400m horizontal, +150m ele over 180s)
  for (let i = 0; i <= 30; i++) {
    const f = i / 30;
    pts.push({
      lat: startLat + f * 0.008,
      lon: startLon,
      ele: 400 + f * 220,
      timeMs: t0 + i * 6000,
    });
  }
  // Fast ski run down (~900m horizontal, -220m ele over 60s)
  const liftEnd = pts[pts.length - 1];
  for (let i = 1; i <= 30; i++) {
    const f = i / 30;
    pts.push({
      lat: liftEnd.lat - f * 0.008,
      lon: liftEnd.lon + f * 0.004,
      ele: liftEnd.ele - f * 220,
      timeMs: liftEnd.timeMs + i * 2000,
    });
  }
  return pts;
}

describe('reliveEngine', () => {
  it('applyPrivacyMask trims ~200m from start and end and guards short tracks', () => {
    const pts: RawTrackPoint[] = [];
    for (let i = 0; i <= 100; i++) {
      // ~10m step per point along latitude (~1000m total)
      pts.push({
        lat: 42.86 + (i * 10) / 110950,
        lon: 140.67,
        ele: 500,
        timeMs: i * 1000,
      });
    }
    const masked = applyPrivacyMask(pts, 200);
    expect(masked.length).toBeLessThan(pts.length);
    expect(masked[0].lat).toBeGreaterThan(pts[0].lat);
    expect(masked[masked.length - 1].lat).toBeLessThan(pts[pts.length - 1].lat);

    // Default maskMeters should be 0 (no trimming)
    expect(applyPrivacyMask(pts)).toHaveLength(pts.length);

    // Very short track should remain untouched
    const shortPts = pts.slice(0, 10); // ~90m
    expect(applyPrivacyMask(shortPts, 200)).toHaveLength(shortPts.length);
  });

  it('shows the totals of the record page, and counts only the runs', () => {
    const raw = makeSkiRunPoints();
    const start = raw[30].timeMs;
    const end = raw[raw.length - 1].timeMs;
    const summary = {
      distanceM: 2000,
      dropM: 211,
      maxSpeedKmh: 48.5,
      runs: [{ startMs: start, endMs: end, dropM: 211 }],
    };
    const track = processReliveTrack(raw, { activityMode: 'ski', summary });
    expect(track.stats).toMatchObject({ totalDistanceM: 2000, totalDescentM: 211, maxSpeedKmh: 48.5, runCount: 1 });
    const last = track.points[track.points.length - 1];
    expect(last.elevationLossM).toBeCloseTo(211, 0);
    expect(last.distM).toBeCloseTo(2000, 0);
    const inRun = track.points.filter((p) => p.timeMs > start);
    expect(Math.max(...inRun.map((p) => p.speedKmh))).toBeLessThanOrEqual(48.5);
    expect(track.points.filter((p) => p.timeMs < start - 20_000).every((p) => p.elevationLossM === 0)).toBe(true);
    expect(track.highlights.find((h) => h.kind === 'top_speed')).toMatchObject({ value: 48.5 });
    expect(track.highlights.find((h) => h.kind === 'top_speed')!.trackTimeMs).toBeGreaterThan(start);
    expect(track.highlights.find((h) => h.kind === 'best_run')).toMatchObject({ value: 211 });
  });

  it('keeps the turns of a run that was drawn with them', () => {
    const t0 = Date.UTC(2026, 1, 10, 9, 0, 0);
    // 10 m to each side, one turn every 2 seconds at about 40 km/h, 5 points a second.
    const raw = Array.from({ length: 200 }, (_, i) => ({
      lat: 45.6 - (i * 2) / 111195,
      lon: 6.8 + (5 * Math.sin((i * Math.PI) / 10)) / 77800,
      ele: 2000 - i * 0.5,
      timeMs: t0 + i * 200,
    }));
    const swing = (turnsEstimated: boolean) => {
      const lons = processReliveTrack(raw, { activityMode: 'ski', turnsEstimated }).points.map((p) => p.lon);
      return (Math.max(...lons) - Math.min(...lons)) * 77800;
    };
    expect(swing(true)).toBeGreaterThan(9.5);
    expect(processReliveTrack(raw, { turnsEstimated: true }).points.length).toBeGreaterThan(100);
    expect(processReliveTrack(raw).points.length).toBeLessThan(50);
  });

  it('does not ski across a place where GPS was lost', () => {
    const t0 = Date.UTC(2026, 1, 10, 9, 0, 0);
    const row = (lat: number, ele: number, fromMs: number) =>
      Array.from({ length: 60 }, (_, i) => ({ lat: lat - i * 0.0001, lon: 6.8, ele: ele - i * 2, timeMs: fromMs + i * 1000 }));
    // 60 s at 40 km/h, 93 s without GPS, and back 2.5 km away and 300 m lower.
    const raw = [...row(45.6, 2500, t0), ...row(45.57, 2080, t0 + 59_000 + 93_000)];
    const { stats, points } = processReliveTrack(raw, { activityMode: 'ski' });
    expect(stats.maxSpeedKmh).toBeLessThan(50);
    expect(stats.totalDescentM).toBeLessThan(250);
    expect(stats.totalDistanceM).toBeLessThan(1400);
    expect(points.every((p) => p.speedKmh < 50)).toBe(true);
  });

  it('processReliveTrack detects lift/run segments, ascent/descent, and highlights', () => {
    const raw = makeSkiRunPoints();
    const track = processReliveTrack(raw, {
      id: 'u1',
      name: 'Rider',
      activityMode: 'ski',
      privacyMaskMeters: 0,
      stepMeters: 20,
    });
    expect(track.points.length).toBeGreaterThan(10);
    expect(track.stats.totalAscentM).toBeGreaterThan(150);
    expect(track.stats.totalDescentM).toBeGreaterThan(150);
    expect(track.stats.maxSpeedKmh).toBeGreaterThan(30);
    expect(track.points.some((p) => p.segment === 'lift')).toBe(true);
    expect(track.points.some((p) => p.segment === 'run')).toBe(true);
    expect(track.highlights.some((h) => h.kind === 'peak')).toBe(true);
    expect(track.highlights.some((h) => h.kind === 'top_speed')).toBe(true);
  });

  it('detectReliveEngine selects three when >= 80% inside resort pack, else maplibre', () => {
    const resorts = {
      furano: { lat: 43.333, lon: 142.338, nearRadiusM: 4096 },
    };
    const insidePts = Array.from({ length: 10 }, (_, i) => ({
      lat: 43.333 + (i < 8 ? 0.005 : 0.08),
      lon: 142.338,
    }));
    const d1 = detectReliveEngine(insidePts, resorts);
    expect(d1.engine).toBe('three');
    expect(d1.resortId).toBe('furano');
    expect(d1.coverage).toBeCloseTo(0.8, 2);

    const outsidePts = Array.from({ length: 10 }, (_, i) => ({
      lat: 43.333 + (i < 7 ? 0.005 : 0.08),
      lon: 142.338,
    }));
    const d2 = detectReliveEngine(outsidePts, resorts);
    expect(d2.engine).toBe('maplibre');
    expect(d2.coverage).toBeCloseTo(0.7, 2);
  });

  it('buildReliveTimeline & sampleReliveTimeline traverse intro, follow, highlight, and outro', () => {
    const track = processReliveTrack(makeSkiRunPoints(), {
      activityMode: 'ski',
      privacyMaskMeters: 0,
    });
    const timeline = buildReliveTimeline([track], {
      targetDurationSec: 30,
      skipLifts: true,
    });
    expect(timeline.totalVideoSec).toBeCloseTo(30, 1);

    const intro = sampleReliveTimeline(timeline, 0.5);
    expect(intro?.phase).toBe('intro');

    const outro = sampleReliveTimeline(timeline, 29.5);
    expect(outro?.phase).toBe('outro');

    const hasHl = timeline.segments.some((s) => Boolean(s.highlight));
    expect(hasHl).toBe(true);
  });

  it('computeMapLibreCameraState wraps EMA bearing across 350 -> 10 via shortest arc', () => {
    const track = processReliveTrack(makeSkiRunPoints(), { privacyMaskMeters: 0 });
    const timeline = buildReliveTimeline([track], { targetDurationSec: 30 });
    const mid = sampleReliveTimeline(timeline, 15)!;
    mid.phase = 'follow';
    mid.primary.point.bearingDeg = 10;

    const prev = {
      center: [140.665, 42.86] as [number, number],
      zoom: 15,
      pitch: 60,
      bearing: 350,
    };
    const next = computeMapLibreCameraState(mid, timeline.bounds, prev, 0.1, {
      bearingTauSec: 0.85,
    });
    // Shortest arc from 350 -> 10 goes clockwise past 360 to [350..360) or [0..10]
    const movedClockwise = next.bearing > 350 || next.bearing <= 10;
    expect(movedClockwise).toBe(true);
  });

  it('computeMapLibreCameraState frames all participants in overview mode', () => {
    const t1 = processReliveTrack(makeSkiRunPoints(), { id: 'a', name: 'A', isSelf: true, privacyMaskMeters: 0 });
    const t2 = processReliveTrack(
      makeSkiRunPoints().map((p) => ({ ...p, lon: p.lon + 0.02 })),
      { id: 'b', name: 'B', isSelf: false, privacyMaskMeters: 0 },
    );
    const timeline = buildReliveTimeline([t1, t2], { targetDurationSec: 30 });
    const sample = sampleReliveTimeline(timeline, 12)!;
    const cam = computeMapLibreCameraState(sample, timeline.bounds, null, 0.016, {
      focusMode: 'overview',
    });
    expect(cam.center[0]).toBeGreaterThan(140.67);
    expect(cam.center[0]).toBeLessThan(140.69);
  });

  it('computeThreeCameraState enforces terrain collision clearance', () => {
    const track = processReliveTrack(makeSkiRunPoints(), { privacyMaskMeters: 0 });
    const timeline = buildReliveTimeline([track], { targetDurationSec: 30 });
    const sample = sampleReliveTimeline(timeline, 12)!;
    const worldCtx = {
      toWorld: (lat: number, lon: number): [number, number] => [
        (lon - 140.67) * 80000,
        (42.86 - lat) * 110000,
      ],
      // Deliberately huge spike cliff right behind the skier
      surface: () => 1200,
    };
    const cam = computeThreeCameraState(sample, timeline.bounds, worldCtx, null, 0.016, {
      minClearanceM: 45,
    });
    expect(cam.position[1]).toBeGreaterThanOrEqual(1245);
  });

  it('computeThreeCameraState lifts camera to clear intervening ridge along line of sight', () => {
    const track = processReliveTrack(makeSkiRunPoints(), { privacyMaskMeters: 0 });
    const timeline = buildReliveTimeline([track], { targetDurationSec: 30 });
    const sample = sampleReliveTimeline(timeline, 15)!;
    sample.phase = 'follow';
    sample.primary.point.slopeDeg = -10;
    const worldCtx = {
      toWorld: (lat: number, lon: number): [number, number] => [
        (lon - 140.67) * 80000,
        (42.86 - lat) * 110000,
      ],
      // Low at rider and camera, tall ridge blocking mid-sightline
      surface: (x: number, z: number) => {
        const [tx, tz] = worldCtx.toWorld(sample.primary.point.lat, sample.primary.point.lon);
        const d = Math.hypot(x - tx, z - tz);
        return d > 40 && d < 220 ? 600 : 100;
      },
    };
    const cam = computeThreeCameraState(sample, timeline.bounds, worldCtx, null, 0.016, {
      minClearanceM: 35,
    });
    // Midpoint sightline height should clear the 600m ridge
    const midY = (cam.target[1] + cam.position[1]) / 2;
    expect(midY).toBeGreaterThan(600);
  });

  it('computeMapLibreCameraState uses higher look-down pitch on steep descents', () => {
    const track = processReliveTrack(makeSkiRunPoints(), { privacyMaskMeters: 0 });
    const timeline = buildReliveTimeline([track], { targetDurationSec: 30 });
    const sample = sampleReliveTimeline(timeline, 18)!;
    sample.phase = 'follow';
    sample.primary.point.slopeDeg = -16;
    const cam = computeMapLibreCameraState(sample, timeline.bounds, null, 0.016);
    expect(cam.pitch).toBeLessThanOrEqual(48);
  });

  it('applies user camera offsets (zoom, pitch, bearing) on both engines', () => {
    const track = processReliveTrack(makeSkiRunPoints(), { privacyMaskMeters: 0 });
    const timeline = buildReliveTimeline([track], { targetDurationSec: 30 });
    const sample = sampleReliveTimeline(timeline, 14)!;
    sample.phase = 'follow';

    const mlBase = computeMapLibreCameraState(sample, timeline.bounds, null, 0.016);
    const mlCustom = computeMapLibreCameraState(sample, timeline.bounds, null, 0.016, {
      offsets: { zoomOffset: 1.0, pitchOffsetDeg: -10, bearingOffsetDeg: 90 },
    });
    expect(mlCustom.zoom).toBeCloseTo(mlBase.zoom + 1.0, 2);
    expect(mlCustom.pitch).toBeCloseTo(mlBase.pitch - 10, 2);
    expect(((mlCustom.bearing - mlBase.bearing) + 360) % 360).toBeCloseTo(90, 1);

    const worldCtx = {
      toWorld: (lat: number, lon: number): [number, number] => [
        (lon - 140.67) * 80000,
        (42.86 - lat) * 110000,
      ],
      surface: () => 500,
    };
    const thBase = computeThreeCameraState(sample, timeline.bounds, worldCtx, null, 0.016);
    const thNear = computeThreeCameraState(sample, timeline.bounds, worldCtx, null, 0.016, {
      offsets: { zoomOffset: 1.5, pitchOffsetDeg: -12, bearingOffsetDeg: 60 },
    });
    const dBase = Math.hypot(
      thBase.position[0] - thBase.target[0],
      thBase.position[1] - thBase.target[1],
      thBase.position[2] - thBase.target[2],
    );
    const dNear = Math.hypot(
      thNear.position[0] - thNear.target[0],
      thNear.position[1] - thNear.target[1],
      thNear.position[2] - thNear.target[2],
    );
    expect(dNear).toBeLessThan(dBase);
    expect(((thNear.bearingDeg - thBase.bearingDeg) + 360) % 360).toBeCloseTo(60, 1);
  });

  it('applies mediaFocusWeight pull-in smoothly on both MapLibre and Three.js cameras', () => {
    const track = processReliveTrack(makeSkiRunPoints(), { privacyMaskMeters: 0 });
    const timeline = buildReliveTimeline([track], { targetDurationSec: 30 });
    const sample = sampleReliveTimeline(timeline, 14)!;
    sample.phase = 'follow';

    const mlBase = computeMapLibreCameraState(sample, timeline.bounds, null, 0.016, {
      mediaFocusWeight: 0,
    });
    const mlFocus = computeMapLibreCameraState(sample, timeline.bounds, null, 0.016, {
      mediaFocusWeight: 1,
    });
    expect(mlFocus.zoom).toBeCloseTo(mlBase.zoom + 0.7, 2);
    expect(mlFocus.pitch).toBeCloseTo(mlBase.pitch - 6, 2);

    const worldCtx = {
      toWorld: (lat: number, lon: number): [number, number] => [
        (lon - 140.67) * 80000,
        (42.86 - lat) * 110000,
      ],
      surface: () => 500,
    };
    const thBase = computeThreeCameraState(sample, timeline.bounds, worldCtx, null, 0.016, {
      mediaFocusWeight: 0,
    });
    const thFocus = computeThreeCameraState(sample, timeline.bounds, worldCtx, null, 0.016, {
      mediaFocusWeight: 1,
    });
    const dBase = Math.hypot(
      thBase.position[0] - thBase.target[0],
      thBase.position[1] - thBase.target[1],
      thBase.position[2] - thBase.target[2],
    );
    const dFocus = Math.hypot(
      thFocus.position[0] - thFocus.target[0],
      thFocus.position[1] - thFocus.target[1],
      thFocus.position[2] - thFocus.target[2],
    );
    expect(dFocus).toBeLessThan(dBase);
  });

  it('snapPosition immediately applies zoom and pitch offsets with small dtSec', () => {
    const track = processReliveTrack(makeSkiRunPoints(), { privacyMaskMeters: 0 });
    const timeline = buildReliveTimeline([track], { targetDurationSec: 30 });
    const sample = sampleReliveTimeline(timeline, 14)!;
    sample.phase = 'follow';

    const mlPrev = computeMapLibreCameraState(sample, timeline.bounds, null, 0.016);
    const mlSnapped = computeMapLibreCameraState(sample, timeline.bounds, mlPrev, 0.016, {
      offsets: { zoomOffset: 1.5, pitchOffsetDeg: -12, bearingOffsetDeg: 0 },
      snapPosition: true,
    });
    expect(mlSnapped.zoom).toBeCloseTo(mlPrev.zoom + 1.5, 2);
    expect(mlSnapped.pitch).toBeCloseTo(mlPrev.pitch - 12, 2);

    const worldCtx = {
      toWorld: (lat: number, lon: number): [number, number] => [
        (lon - 140.67) * 80000,
        (42.86 - lat) * 110000,
      ],
      surface: () => 500,
    };
    const thPrev = computeThreeCameraState(sample, timeline.bounds, worldCtx, null, 0.016);
    const thSnapped = computeThreeCameraState(sample, timeline.bounds, worldCtx, thPrev, 0.016, {
      offsets: { zoomOffset: 2.0, pitchOffsetDeg: 0, bearingOffsetDeg: 0 },
      snapPosition: true,
    });
    const dPrev = Math.hypot(
      thPrev.position[0] - thPrev.target[0],
      thPrev.position[1] - thPrev.target[1],
      thPrev.position[2] - thPrev.target[2],
    );
    const dSnapped = Math.hypot(
      thSnapped.position[0] - thSnapped.target[0],
      thSnapped.position[1] - thSnapped.target[1],
      thSnapped.position[2] - thSnapped.target[2],
    );
    expect(dSnapped).toBeLessThan(dPrev * 0.65);
  });

  it('smoothTrackPoints preserves exact start and end coordinates', () => {
    const raw: RawTrackPoint[] = [];
    for (let i = 0; i < 10; i++) {
      raw.push({
        lat: 43.33 + i * 0.001,
        lon: 142.34 + (i % 2 === 0 ? 0 : 0.0008),
        ele: 900 - i * 40,
        timeMs: i * 10000,
      });
    }
    const smoothed = smoothTrackPoints(raw, 2);
    expect(smoothed).toHaveLength(raw.length);
    expect(smoothed[0].lat).toBe(raw[0].lat);
    expect(smoothed[0].lon).toBe(raw[0].lon);
    expect(smoothed[0].ele).toBe(raw[0].ele);
    expect(smoothed[raw.length - 1].lat).toBe(raw[raw.length - 1].lat);
    expect(smoothed[raw.length - 1].lon).toBe(raw[raw.length - 1].lon);
    expect(smoothed[raw.length - 1].ele).toBe(raw[raw.length - 1].ele);
  });

  it('processReliveTrack preserves sparse planned-waypoint endpoints and sharp corners', () => {
    // ~120m spacing with a sharp 90° corner at vertex index 3
    const startLat = 43.33;
    const startLon = 142.34;
    const dLat120 = 120 / 110950;
    const dLon120 = 120 / (111320 * Math.cos((startLat * Math.PI) / 180));
    const corner = { lat: startLat + 3 * dLat120, lon: startLon };
    const sparse: RawTrackPoint[] = [
      { lat: startLat, lon: startLon, ele: 938, timeMs: 0 },
      { lat: startLat + 1 * dLat120, lon: startLon, ele: 850, timeMs: 12000 },
      { lat: startLat + 2 * dLat120, lon: startLon, ele: 760, timeMs: 24000 },
      { lat: corner.lat, lon: corner.lon, ele: 650, timeMs: 36000 },
      { lat: corner.lat, lon: corner.lon + 1 * dLon120, ele: 520, timeMs: 48000 },
      { lat: corner.lat, lon: corner.lon + 2 * dLon120, ele: 380, timeMs: 60000 },
      { lat: corner.lat, lon: corner.lon + 3 * dLon120, ele: 249, timeMs: 72000 },
    ];

    for (const opts of [{ smoothWindow: 0 }, {}]) {
      const track = processReliveTrack(sparse, {
        activityMode: 'ski',
        privacyMaskMeters: 0,
        ...opts,
      });
      const first = track.points[0];
      const last = track.points[track.points.length - 1];
      expect(first.lat).toBeCloseTo(sparse[0].lat, 7);
      expect(first.lon).toBeCloseTo(sparse[0].lon, 7);
      expect(last.lat).toBeCloseTo(sparse[sparse.length - 1].lat, 7);
      expect(last.lon).toBeCloseTo(sparse[sparse.length - 1].lon, 7);

      const minCornerDistM = Math.min(
        ...track.points.map((p) => haversineDistanceM(p.lat, p.lon, corner.lat, corner.lon)),
      );
      expect(minCornerDistM).toBeLessThan(20);
    }
  });

  it('processReliveTrack still smooths interior jitter on dense GPS tracks while pinning endpoints', () => {
    const startLat = 43.33;
    const startLon = 142.34;
    const dLat15 = 15 / 110950;
    const dLonJitter = 12 / (111320 * Math.cos((startLat * Math.PI) / 180));
    const dense: RawTrackPoint[] = Array.from({ length: 20 }, (_, i) => ({
      lat: startLat + i * dLat15,
      lon: startLon + (i === 0 || i === 19 ? 0 : i % 2 === 0 ? dLonJitter : -dLonJitter),
      ele: 800 - i * 5,
      timeMs: i * 1000,
    }));

    const track = processReliveTrack(dense, {
      activityMode: 'ski',
      privacyMaskMeters: 0,
      stepMeters: 15,
    });
    expect(track.points[0].lat).toBeCloseTo(dense[0].lat, 7);
    expect(track.points[0].lon).toBeCloseTo(dense[0].lon, 7);
    expect(track.points[track.points.length - 1].lat).toBeCloseTo(dense[19].lat, 7);
    expect(track.points[track.points.length - 1].lon).toBeCloseTo(dense[19].lon, 7);

    // Interior jitter around the centerline should be damped significantly below raw ±12m
    const interior = track.points.slice(3, track.points.length - 3);
    const maxOffsetM = Math.max(
      ...interior.map((p) => haversineDistanceM(p.lat, p.lon, p.lat, startLon)),
    );
    expect(maxOffsetM).toBeLessThan(6);
  });
});
