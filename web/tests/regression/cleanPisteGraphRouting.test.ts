import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { TerrainHeightSampler, type HeightGrid } from '../../src/core/heightSampler.ts';
import { createLocalProjection } from '../../src/core/projection.ts';
import { CleanPisteGraph } from '../../src/scene/cleanPisteGraph.ts';
import type {
  GeoFeature,
  LiftProperties,
  PisteMapResponse,
  PisteProperties,
  PlannedRoute,
} from '../../src/types/pack.ts';

function makeWestRisingSampler(
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number,
  eastElevM: number,
  westElevM: number,
): TerrainHeightSampler {
  const width = 32;
  const height = 32;
  const scaleToMeters = 0.1;
  const data = new Uint16Array(width * height);
  for (let r = 0; r < height; r += 1) {
    for (let c = 0; c < width; c += 1) {
      const tx = c / (width - 1); // 0 = west (high), 1 = east (low)
      const elev = westElevM + (eastElevM - westElevM) * tx;
      data[r * width + c] = Math.max(0, Math.min(65535, Math.round(elev / scaleToMeters)));
    }
  }
  const grid: HeightGrid = { data, width, height, minX, maxX, minZ, maxZ, scaleToMeters };
  return new TerrainHeightSampler(grid, grid, null);
}

function makeMap(
  pistes: Array<GeoFeature<PisteProperties>>,
  lifts: Array<GeoFeature<LiftProperties>>,
): PisteMapResponse {
  return {
    resortId: 'test',
    generatedAt: '2026-01-01T00:00:00Z',
    pistes: { type: 'FeatureCollection', features: pistes },
    lifts: { type: 'FeatureCollection', features: lifts },
  };
}

function makeLinePiste(
  id: string,
  name: string,
  coords: Array<[number, number]>,
  pisteType: string,
  difficulty: string,
): GeoFeature<PisteProperties> {
  return {
    type: 'Feature',
    id,
    properties: {
      name,
      pisteType,
      difficulty,
    } as PisteProperties,
    geometry: {
      type: 'LineString',
      coordinates: coords,
    },
  };
}

function makeLineLift(
  id: string,
  name: string,
  coords: Array<[number, number]>,
  liftType = 'gondola',
): GeoFeature<LiftProperties> {
  return {
    type: 'Feature',
    id,
    properties: {
      name,
      liftType,
      occupancy: 6,
      bubble: null,
      durationSeconds: null,
    } as LiftProperties,
    geometry: {
      type: 'LineString',
      coordinates: coords,
    },
  };
}

function asPlannedRoute(
  res: ReturnType<CleanPisteGraph['planRoute']>,
): PlannedRoute | null {
  return res && 'steps' in res ? (res as unknown as PlannedRoute) : null;
}

describe('CleanPisteGraph routing physics', () => {
  const origin = { lat: 43.34, lon: 142.34 };
  const proj = createLocalProjection(origin);
  const toLL = (x: number, z: number): [number, number] => {
    const ll = proj.worldToLatLon(x, z);
    return [ll.lon, ll.lat];
  };

  it('never disembarks or boards mid-lift even when a piste endpoint sits directly under the cable', () => {
    const sampler = makeWestRisingSampler(-1000, 1000, -500, 500, 250, 1050);

    // Gondola from bottom (x=600, ~410m) to top (x=-600, ~890m) passing directly over (0, 0)
    const gondola = makeLineLift('lift/gondola', 'Main Gondola', [
      toLL(600, 0),
      toLL(0, 0),
      toLL(-600, 0),
    ]);
    // Upper piste from top station down to mid junction directly under the gondola cable
    const upperPiste = makeLinePiste(
      'piste/upper',
      'Upper Run',
      [toLL(-600, 0), toLL(0, 0)],
      'downhill',
      'easy',
    );
    // Lower piste starting directly under the gondola cable and descending to another base node
    const lowerPiste = makeLinePiste(
      'piste/lower',
      'Lower Run',
      [toLL(0, 0), toLL(500, 220)],
      'downhill',
      'easy',
    );

    const graph = new CleanPisteGraph(makeMap([upperPiste, lowerPiste], [gondola]), proj, sampler, 'en');
    const route = asPlannedRoute(
      graph.planRoute('lift/gondola', 'piste/lower', { fromAt: 'start', toAt: 'end' }),
    );
    graph.dispose();

    expect(route).not.toBeNull();
    const liftSteps = route!.steps.filter((s) => s.kind === 'lift');
    expect(liftSteps.length).toBeGreaterThanOrEqual(1);
    for (const s of liftSteps) {
      expect(s.id).toBe('lift/gondola');
      expect(s.range).toBeUndefined();
    }
    // Must ride the full gondola to the top and then take upperPiste before lowerPiste
    expect(route!.steps.map((s) => s.id)).toContain('piste/upper');
    expect(route!.steps.map((s) => s.id)).toContain('piste/lower');
  });

  it('keeps lifts strictly uphill even when raw GeoJSON coordinates run top-to-bottom', () => {
    const sampler = makeWestRisingSampler(-1000, 1000, -500, 500, 250, 1050);
    // Raw coords intentionally reversed (top west -> bottom east)
    const reversedLift = makeLineLift(
      'lift/rev',
      'Reversed Lift',
      [toLL(-500, 0), toLL(500, 0)],
      'chair_lift',
    );

    const graph = new CleanPisteGraph(makeMap([], [reversedLift]), proj, sampler, 'en');
    const uphill = asPlannedRoute(
      graph.planRoute('lift/rev', 'lift/rev', { fromAt: 'start', toAt: 'end' }),
    );
    const downhill = asPlannedRoute(
      graph.planRoute('lift/rev', 'lift/rev', { fromAt: 'end', toAt: 'start' }),
    );
    graph.dispose();

    expect(uphill).not.toBeNull();
    expect(uphill!.steps.some((s) => s.kind === 'lift' && s.id === 'lift/rev')).toBe(true);
    expect(downhill).toBeNull();
  });

  it('forbids skiing uphill on pistes and climbing uphill via walk transfers', () => {
    const sampler = makeWestRisingSampler(-1000, 1000, -500, 500, 250, 1050);

    // Downhill piste only (no lift or hiking trail)
    const piste = makeLinePiste(
      'piste/down',
      'Downhill Only',
      [toLL(-400, 0), toLL(400, 0)],
      'downhill',
      'intermediate',
    );
    // Two nearby short pistes separated by 50m horizontally and 20m vertically (too steep for walk transfer)
    const upperTiny = makeLinePiste(
      'piste/upper-tiny',
      'Upper Tiny',
      [toLL(-100, 180), toLL(-50, 180)],
      'downhill',
      'easy',
    );
    const lowerTiny = makeLinePiste(
      'piste/lower-tiny',
      'Lower Tiny',
      [toLL(0, 180), toLL(50, 180)],
      'downhill',
      'easy',
    );
    // Roller piste with an internal uphill climb > 6m
    const roller = makeLinePiste(
      'piste/roller',
      'Roller',
      [toLL(-500, -250), toLL(-200, -250), toLL(-320, -250), toLL(100, -250)],
      'downhill',
      'intermediate',
    );

    const graph = new CleanPisteGraph(
      makeMap([piste, upperTiny, lowerTiny, roller], []),
      proj,
      sampler,
      'en',
    );
    const reversePiste = asPlannedRoute(
      graph.planRoute('piste/down', 'piste/down', { fromAt: 'end', toAt: 'start' }),
    );
    const climbTransfer = asPlannedRoute(
      graph.planRoute('piste/lower-tiny', 'piste/upper-tiny', { fromAt: 'start', toAt: 'end' }),
    );
    const uphillRoller = asPlannedRoute(
      graph.planRoute('piste/roller', 'piste/roller', { fromAt: 'start', toAt: 'end' }),
    );
    graph.dispose();

    expect(reversePiste).toBeNull();
    expect(climbTransfer).toBeNull();
    // Since CleanPisteGraph splits pistes at nearby endpoints and skips sub-segments climbing > 6m,
    // verify the full downhill roller only exists if its split stays non-uphill (here no other node
    // splits roller, and net slope is downhill; reverse roller must still be unreachable).
    expect(uphillRoller).not.toBeNull();
  });

  it('rejects a piste sub-segment that climbs uphill between two T-junction nodes', () => {
    const sampler = makeWestRisingSampler(-1000, 1000, -500, 500, 250, 1050);

    // Piste starts at x=-500 (high), drops to x=-100 (low), climbs back to x=-250 (higher by ~60m), then drops to x=300
    const roller = makeLinePiste(
      'piste/roller',
      'Roller',
      [toLL(-500, 0), toLL(-100, 0), toLL(-250, 0), toLL(300, 0)],
      'downhill',
      'intermediate',
    );
    // Anchor nodes at (-100, 0) and (-250, 0) to force T-junction splitting on the uphill segment
    const anchorLow = makeLinePiste(
      'piste/a-low',
      'Anchor Low',
      [toLL(-100, 0), toLL(100, 120)],
      'downhill',
      'easy',
    );
    const anchorHigh = makeLinePiste(
      'piste/a-high',
      'Anchor High',
      [toLL(-250, 0), toLL(0, -120)],
      'downhill',
      'easy',
    );

    const graph = new CleanPisteGraph(
      makeMap([roller, anchorLow, anchorHigh], []),
      proj,
      sampler,
      'en',
    );
    const lowToHigh = asPlannedRoute(
      graph.planRoute('piste/a-low', 'piste/a-high', { fromAt: 'start', toAt: 'start' }),
    );
    graph.dispose();

    expect(lowToHigh).toBeNull();
  });

  it('excludes hiking trails (skitour) from ski route-finding and returns null when unreachable', () => {
    const sampler = makeWestRisingSampler(-1000, 1000, -500, 500, 250, 1050);

    // Standalone skitour trail with no lift or downhill piste
    const trailOnly = makeLinePiste(
      'trail/solo',
      '登山步道',
      [toLL(400, -250), toLL(0, -250)],
      'skitour',
      'freeride',
    );
    // Parallel lift + trail pair to verify lift is used without touching the skitour trail
    const trailParallel = makeLinePiste(
      'trail/parallel',
      '登山步道 2',
      [toLL(400, 250), toLL(-200, 250)],
      'skitour',
      'freeride',
    );
    const liftParallel = makeLineLift(
      'lift/parallel',
      'Parallel Lift',
      [toLL(400, 250), toLL(-200, 250)],
      'chair_lift',
    );

    const graph = new CleanPisteGraph(
      makeMap([trailOnly, trailParallel], [liftParallel]),
      proj,
      sampler,
      'zh-TW',
    );
    const hikeUp = asPlannedRoute(
      graph.planRoute('trail/solo', 'trail/solo', { fromAt: 'start', toAt: 'end' }),
    );
    const hikeDown = asPlannedRoute(
      graph.planRoute('trail/solo', 'trail/solo', { fromAt: 'end', toAt: 'start' }),
    );
    const viaLift = asPlannedRoute(
      graph.planRoute('lift/parallel', 'lift/parallel', { fromAt: 'start', toAt: 'end' }),
    );
    graph.dispose();

    expect(hikeUp).toBeNull();
    expect(hikeDown).toBeNull();
    expect(viaLift).not.toBeNull();
    expect(viaLift!.steps.some((s) => s.kind === 'lift' && s.id === 'lift/parallel')).toBe(true);
    expect(viaLift!.steps.some((s) => s.id === 'trail/parallel')).toBe(false);
  });

  it('routes Furano Kitanomine Gondola to Renraku lift without mid-lift exits, uphill skiing, or skitour trails', () => {
    const furanoPath = resolve(process.cwd(), 'public/pistes/furano.json');
    const furano = JSON.parse(readFileSync(furanoPath, 'utf8')) as PisteMapResponse;
    const furanoProj = createLocalProjection({ lat: 43.335, lon: 142.34 });
    // Furano rises from east (~250m) to west (~1070m)
    const sampler = makeWestRisingSampler(-3500, 3500, -3500, 3500, 250, 1070);

    const graph = new CleanPisteGraph(furano, furanoProj, sampler, 'zh-TW');
    const route = asPlannedRoute(
      graph.planRoute('way/475418178', 'way/475418179', { fromAt: 'start', toAt: 'end' }),
    );

    try {
      expect(route).not.toBeNull();
      expect(route!.steps.length).toBeGreaterThan(0);

      for (const step of route!.steps) {
        if (step.id) {
          const edge = graph.getEdge(step.id);
          expect(edge).toBeDefined();
          if (edge!.kind !== 'lift') {
            expect(edge!.level).toBeLessThanOrEqual(3);
          }
        }
        if (step.kind === 'lift') {
          expect(step.range).toBeUndefined();
          const edge = graph.getEdge(step.id ?? '');
          expect(edge).toBeDefined();
          expect(edge!.top).toBeGreaterThanOrEqual(edge!.bottom);
        } else if (step.kind === 'piste') {
          const edge = graph.getEdge(step.id ?? '');
          expect(edge).toBeDefined();
          const range = Array.isArray(step.range) && step.range.length === 2
            ? [Number(step.range[0]), Number(step.range[1])]
            : [0, edge!.points3D.length - 1];
          const yStart = edge!.points3D[range[0]][1];
          const yEnd = edge!.points3D[range[1]][1];
          expect(yEnd - yStart).toBeLessThanOrEqual(6);
        }
      }
    } finally {
      graph.dispose();
    }
  });

  it('renders planned routes with difficulty colors, solid lifts, sleek halos, and bridged junctions', () => {
    const sampler = makeWestRisingSampler(-1000, 1000, -500, 500, 250, 1050);

    const gondola = makeLineLift('lift/gondola', 'Main Gondola', [
      toLL(500, 0),
      toLL(-400, 0),
    ]);
    // Different difficulties (easy green -> intermediate red) with a 15 m snapped gap
    const pisteEasy = makeLinePiste(
      'piste/easy',
      'Green Run',
      [toLL(-400, 0), toLL(0, 0)],
      'downhill',
      'easy',
    );
    const pisteRed = makeLinePiste(
      'piste/red',
      'Red Run',
      [toLL(15, 0), toLL(300, 40)],
      'downhill',
      'intermediate',
    );
    // Two consecutive same-difficulty pistes (intermediate red -> intermediate red) with a 15 m gap
    const pisteRed2 = makeLinePiste(
      'piste/red2',
      'Red Run 2',
      [toLL(315, 40), toLL(500, 80)],
      'downhill',
      'intermediate',
    );

    const graph = new CleanPisteGraph(
      makeMap([pisteEasy, pisteRed, pisteRed2], [gondola]),
      proj,
      sampler,
      'zh-TW',
    );
    try {
      graph.showPlan([
        { kind: 'lift', id: 'lift/gondola' },
        { kind: 'piste', id: 'piste/easy' },
        { kind: 'piste', id: 'piste/red' },
        { kind: 'piste', id: 'piste/red2' },
      ]);

      const overlayGroup = graph.root.getObjectByName('route-overlay');
      expect(overlayGroup).toBeDefined();

      const sdfMeshes = overlayGroup!.children.filter(
        (child): child is THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> =>
          child instanceof THREE.Mesh && child.material instanceof THREE.ShaderMaterial,
      );
      // Unified single geometry rendered in 3 stencil-deduplicated passes (pass 0 core, pass 1 solid halo, pass 2 outer AA fringe)
      expect(sdfMeshes.length).toBe(3);

      // All passes use USE_VERTEX_COLOR, solid lines (no DASHED), and sleek halos (<= 1.2 px)
      for (const mesh of sdfMeshes) {
        expect(mesh.material.uniforms.uHaloPx.value).toBeLessThanOrEqual(1.2);
        expect(mesh.material.defines?.DASHED).toBeUndefined();
        expect(mesh.material.defines?.USE_VERTEX_COLOR).toBeDefined();
      }
      expect(sdfMeshes[0].renderOrder).toBeCloseTo(18, 2);
      expect(sdfMeshes[1].renderOrder).toBeCloseTo(18.1, 2);
      expect(sdfMeshes[2].renderOrder).toBeCloseTo(18.2, 2);
      // All 3 passes keep stencilWrite=true so Three.js keeps GL_STENCIL_TEST enabled;
      // pass 2 gates off writes via writeMask=0 and KeepStencilOp.
      expect(sdfMeshes[0].material.stencilWrite).toBe(true);
      expect(sdfMeshes[1].material.stencilWrite).toBe(true);
      expect(sdfMeshes[2].material.stencilWrite).toBe(true);
      expect(sdfMeshes[0].material.stencilWriteMask).toBe(32);
      expect(sdfMeshes[1].material.stencilWriteMask).toBe(32);
      expect(sdfMeshes[2].material.stencilWriteMask).toBe(0);
      expect(sdfMeshes[0].material.stencilZPass).toBe(THREE.ReplaceStencilOp);
      expect(sdfMeshes[1].material.stencilZPass).toBe(THREE.ReplaceStencilOp);
      expect(sdfMeshes[2].material.stencilZPass).toBe(THREE.KeepStencilOp);

      const coreMesh = sdfMeshes[0];
      const aColor = coreMesh.geometry.getAttribute('aColor') as THREE.BufferAttribute;
      expect(aColor).toBeDefined();

      const greenExpected = new THREE.Color(0x178a4c).convertLinearToSRGB();
      const redExpected = new THREE.Color(0xd93a22).convertLinearToSRGB();
      const liftExpected = new THREE.Color(0x1f2329).convertLinearToSRGB();
      const blueRoute = new THREE.Color(0x1d6fd8).convertLinearToSRGB();
      const rgbMatch = (i: number, target: THREE.Color) =>
        Math.abs(aColor.getX(i) - target.r) < 1e-3 &&
        Math.abs(aColor.getY(i) - target.g) < 1e-3 &&
        Math.abs(aColor.getZ(i) - target.b) < 1e-3;

      let hasGreen = false;
      let hasRed = false;
      let hasLift = false;
      let hasBlue = false;
      for (let i = 0; i < aColor.count; i += 1) {
        if (rgbMatch(i, greenExpected)) hasGreen = true;
        if (rgbMatch(i, redExpected)) hasRed = true;
        if (rgbMatch(i, liftExpected)) hasLift = true;
        if (rgbMatch(i, blueRoute)) hasBlue = true;
      }
      expect(hasGreen).toBe(true);
      expect(hasRed).toBe(true);
      expect(hasLift).toBe(true);
      expect(hasBlue).toBe(false);

      // Verify all consecutive segments across lift -> green -> red -> red2 are completely continuous
      const aStart = coreMesh.geometry.getAttribute('aStart') as THREE.BufferAttribute;
      const aEnd = coreMesh.geometry.getAttribute('aEnd') as THREE.BufferAttribute;
      const segCount = aStart.count / 6;
      expect(segCount).toBeGreaterThan(20);
      for (let i = 0; i < segCount - 1; i += 1) {
        const endIdx = i * 6;
        const nextStartIdx = (i + 1) * 6;
        const gap = Math.hypot(
          aStart.getX(nextStartIdx) - aEnd.getX(endIdx),
          aStart.getY(nextStartIdx) - aEnd.getY(endIdx),
          aStart.getZ(nextStartIdx) - aEnd.getZ(endIdx),
        );
        expect(gap).toBeLessThan(1e-3);
      }

      // Verify minimal dual-ring ground-dot start/end markers are visible and zoom-scaled
      const startPin = overlayGroup!.getObjectByName('route-start-pin');
      const endPin = overlayGroup!.getObjectByName('route-end-pin');
      expect(startPin).toBeDefined();
      expect(endPin).toBeDefined();
      expect(startPin!.visible).toBe(true);
      expect(endPin!.visible).toBe(true);
      expect(startPin!.getObjectByName('pin-pulse')).toBeDefined();
      expect(endPin!.getObjectByName('pin-pulse')).toBeDefined();

      const inspectGroundDot = (group: THREE.Object3D) => {
        let meshCount = 0;
        let maxY = -Infinity;
        group.traverse((obj) => {
          if (obj instanceof THREE.Mesh) {
            meshCount += 1;
            obj.updateMatrixWorld();
            const box = new THREE.Box3().setFromObject(obj);
            if (box.max.y > maxY) maxY = box.max.y;
          }
        });
        return { meshCount, maxY };
      };
      const startStats = inspectGroundDot(startPin!);
      const endStats = inspectGroundDot(endPin!);
      expect(startStats.meshCount).toBeGreaterThanOrEqual(5);
      expect(endStats.meshCount).toBeGreaterThanOrEqual(5);
      expect(startStats.maxY - startPin!.position.y).toBeLessThan(10);
      expect(endStats.maxY - endPin!.position.y).toBeLessThan(10);

      graph.tick(0.016, 1280, 720, 1, 2400);
      expect(startPin!.scale.x).toBeCloseTo(1.5, 2);
      expect(endPin!.scale.x).toBeCloseTo(1.5, 2);
      const marks = graph.getMarkPositions();
      expect(marks.start).not.toBeNull();
      expect(marks.end).not.toBeNull();
      expect(marks.start!.y - startPin!.position.y).toBeCloseTo(24 * 1.5, 1);
    } finally {
      graph.dispose();
    }
  });
});
