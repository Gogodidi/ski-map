import { describe, expect, it, vi } from 'vitest';
import {
  createLocalProjection,
  polylineLength2D,
  resamplePolylineXZ,
  smoothPolylineXZ,
} from '../../src/core/projection.ts';
import {
  loadUint16HeightGrid,
  TerrainHeightSampler,
  type HeightGrid,
} from '../../src/core/heightSampler.ts';
import {
  sampleTerrariumElevation,
  sampleTerrariumPath,
} from '../../src/planner/terrariumDem.ts';
import { simplifyPolyline3D } from '../../src/engine/skiPlanOverlay.ts';
import { isAreaOnlyPisteFeature } from '../../src/scene/cleanPisteGraph.ts';
import type { GeoFeature, PisteProperties } from '../../src/types/pack.ts';

function makeTerrariumRgba(r: number, g: number, b: number): Uint8ClampedArray {
  const data = new Uint8ClampedArray(256 * 256 * 4);
  for (let i = 0; i < 256 * 256; i++) {
    const o = i * 4;
    data[o] = r;
    data[o + 1] = g;
    data[o + 2] = b;
    data[o + 3] = 255;
  }
  return data;
}

function mockTerrariumDecoder(rgbaByUrl: (url: string) => Uint8ClampedArray | null) {
  let currentData = new Uint8ClampedArray(256 * 256 * 4);

  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    const rgba = rgbaByUrl(url);
    if (!rgba) {
      return new Response('Not Found', { status: 404 });
    }
    currentData = rgba;
    return new Response(new Uint8Array([0]), { status: 200 });
  });
  vi.stubGlobal('fetch', fetchMock);

  vi.stubGlobal(
    'createImageBitmap',
    vi.fn(async () => ({
      rgba: currentData,
      close: vi.fn(),
    })),
  );

  vi.stubGlobal(
    'OffscreenCanvas',
    class {
      width: number;
      height: number;
      private drawn: Uint8ClampedArray = currentData;
      constructor(w: number, h: number) {
        this.width = w;
        this.height = h;
      }
      getContext() {
        return {
          drawImage: (bmp: { rgba: Uint8ClampedArray }) => {
            this.drawn = bmp.rgba;
          },
          getImageData: () => ({ data: this.drawn }),
        };
      }
    },
  );

  return fetchMock;
}

describe('projection', () => {
  it('maps origin to [0,0], uses north=-Z/east=+X, round-trips accurately, and scales lon by cos(lat)', () => {
    const projNiseko = createLocalProjection({ lat: 42.867, lon: 140.67 });
    expect(projNiseko.latLonToWorld(42.867, 140.67)).toEqual([0, 0]);

    const [xN, zN] = projNiseko.latLonToWorld(42.877, 140.67);
    expect(xN).toBeCloseTo(0, 5);
    expect(zN).toBeLessThan(0);

    const [xE, zE] = projNiseko.latLonToWorld(42.867, 140.68);
    expect(xE).toBeGreaterThan(0);
    expect(zE).toBeCloseTo(0, 5);

    const roundTrip = projNiseko.worldToLatLon(xE + 312, zN - 145);
    const [rx, rz] = projNiseko.latLonToWorld(roundTrip.lat, roundTrip.lon);
    expect(rx).toBeCloseTo(xE + 312, 4);
    expect(rz).toBeCloseTo(zN - 145, 4);
    expect(Math.abs(projNiseko.worldToLatLon(0, 0).lat - 42.867)).toBeLessThan(1e-6);

    const projTokyo = createLocalProjection({ lat: 35.68, lon: 139.77 });
    expect(projNiseko.metersPerDegLon).toBeLessThan(projTokyo.metersPerDegLon);
  });

  it('resamples polylines, skips zero-length duplicates, and computes 2D length', () => {
    expect(resamplePolylineXZ([], 10)).toEqual([]);
    expect(resamplePolylineXZ([[1, 2]], 10)).toEqual([[1, 2]]);

    const pts: Array<[number, number]> = [
      [0, 0],
      [0, 0],
      [100, 0],
    ];
    const resampled = resamplePolylineXZ(pts, 25);
    expect(resampled).toHaveLength(5);
    expect(resampled[0]).toEqual([0, 0]);
    expect(resampled[4]).toEqual([100, 0]);
    expect(polylineLength2D(resampled)).toBeCloseTo(100, 5);
  });

  it('smoothPolylineXZ handles edge cases, preserves waypoints, and curves 90-degree bends', () => {
    expect(smoothPolylineXZ([], 10)).toEqual([]);
    expect(smoothPolylineXZ([[1, 2]], 10)).toEqual([[1, 2]]);

    const twoPts: Array<[number, number]> = [
      [0, 0],
      [0, 0],
      [50, 0],
    ];
    const twoOut = smoothPolylineXZ(twoPts, 25);
    expect(twoOut).toEqual([
      [0, 0],
      [25, 0],
      [50, 0],
    ]);

    const bend: Array<[number, number]> = [
      [0, 0],
      [40, 0],
      [40, 40],
      [40, 40],
    ];
    const maxSegLen = 10;
    const smoothed = smoothPolylineXZ(bend, maxSegLen);

    expect(smoothed[0]).toEqual([0, 0]);
    expect(smoothed[smoothed.length - 1]).toEqual([40, 40]);
    // Must pass exactly through the intermediate corner waypoint [40, 0]
    expect(smoothed.some(([x, z]) => x === 40 && z === 0)).toBe(true);
    // Must curve off the straight segment z=0 on the first span
    expect(smoothed.some(([x, z]) => x > 0 && x < 40 && Math.abs(z) > 0.5)).toBe(true);

    // Every emitted segment should stay close to maxSegLen (small curvature tolerance)
    for (let i = 1; i < smoothed.length; i++) {
      const segLen = Math.hypot(
        smoothed[i][0] - smoothed[i - 1][0],
        smoothed[i][1] - smoothed[i - 1][1],
      );
      expect(segLen).toBeLessThanOrEqual(maxSegLen * 1.25);
    }

    // Curvature-adaptive subdivision emits more points on a curved span than an equal-length straight span
    const straight: Array<[number, number]> = [
      [0, 0],
      [40, 0],
      [80, 0],
    ];
    const curvedSmoothed = smoothPolylineXZ(
      [
        [0, 0],
        [40, 0],
        [40, 40],
      ],
      10,
    );
    const straightSmoothed = smoothPolylineXZ(straight, 10);
    expect(curvedSmoothed.length).toBeGreaterThan(straightSmoothed.length);
  });

  it('isAreaOnlyPisteFeature filters Polygon and closed downhill LineString loops only', () => {
    const closedLoop: Array<[number, number]> = [
      [140.67, 42.86],
      [140.671, 42.86],
      [140.671, 42.861],
      [140.67, 42.86],
    ];
    const openLine: Array<[number, number]> = [
      [140.67, 42.86],
      [140.671, 42.86],
      [140.671, 42.861],
      [140.672, 42.862],
    ];
    const makeFeature = (
      type: 'Polygon' | 'LineString',
      coords: unknown,
    ): GeoFeature<PisteProperties> => ({
      type: 'Feature',
      id: 'way/1',
      geometry: { type, coordinates: coords } as GeoFeature<PisteProperties>['geometry'],
      properties: {
        name: 'Test',
        names: {},
        difficulty: 'intermediate',
        pisteType: 'downhill',
      },
    });

    expect(isAreaOnlyPisteFeature(makeFeature('Polygon', [closedLoop]), closedLoop, 2)).toBe(true);
    expect(isAreaOnlyPisteFeature(makeFeature('LineString', closedLoop), closedLoop, 2)).toBe(true);
    expect(isAreaOnlyPisteFeature(makeFeature('LineString', closedLoop), closedLoop, 0)).toBe(true);
    expect(isAreaOnlyPisteFeature(makeFeature('LineString', openLine), openLine, 2)).toBe(false);
    expect(isAreaOnlyPisteFeature(makeFeature('LineString', closedLoop), closedLoop, 4)).toBe(false);
    expect(isAreaOnlyPisteFeature(makeFeature('LineString', closedLoop), closedLoop, 5)).toBe(false);
  });
});

describe('TerrainHeightSampler and loadUint16HeightGrid', () => {
  it('interpolates bilinearly, cascades near->peak->far->0, computes slope, and guards NaN', () => {
    const ramp: HeightGrid = {
      // height(x, z) = x (scale 1.0 -> 45 deg slope along X)
      data: new Uint16Array([0, 100, 0, 100]),
      width: 2,
      height: 2,
      minX: 0,
      maxX: 100,
      minZ: 0,
      maxZ: 100,
      scaleToMeters: 1.0,
    };
    const peak: HeightGrid = {
      data: new Uint16Array([2000, 2000, 2000, 2000]),
      width: 2,
      height: 2,
      minX: -200,
      maxX: 200,
      minZ: -200,
      maxZ: 200,
      scaleToMeters: 0.1,
    };
    const far: HeightGrid = {
      data: new Uint16Array([500, 500, 500, 500]),
      width: 2,
      height: 2,
      minX: -1000,
      maxX: 1000,
      minZ: -1000,
      maxZ: 1000,
      scaleToMeters: 0.1,
    };
    const sampler = new TerrainHeightSampler(ramp, far, peak);
    expect(sampler.isInsideNear(50, 50)).toBe(true);
    expect(sampler.isInsideNear(150, 50)).toBe(false);
    expect(sampler.sampleHeight(25, 75)).toBeCloseTo(25, 5);
    expect(sampler.sampleHeight(150, 50)).toBeCloseTo(200, 5);
    expect(sampler.sampleHeight(500, 0)).toBeCloseTo(50, 5);
    expect(sampler.sampleHeight(5000, 0)).toBe(0);
    expect(sampler.sampleHeight(Number.NaN, 0)).toBe(0);

    // 45° slope inside ramp
    expect(sampler.sampleSlopeDeg(50, 50, 10)).toBeCloseTo(45, 1);
    // 0° slope on flat peak grid
    expect(sampler.sampleSlopeDeg(150, 50, 10)).toBeCloseTo(0, 3);
  });

  it('loads valid Uint16 heightmaps and rejects HTTP error or byte-length mismatch', async () => {
    const valid = new Uint16Array([100, 200, 300, 400]);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(valid.buffer.slice(0), { status: 200 })),
    );
    const grid = await loadUint16HeightGrid('/near.bin', 2, 2, -10, 10, -10, 10);
    expect(Array.from(grid.data)).toEqual([100, 200, 300, 400]);

    vi.stubGlobal('fetch', vi.fn(async () => new Response('err', { status: 500 })));
    await expect(loadUint16HeightGrid('/bad.bin', 2, 2, -10, 10, -10, 10)).rejects.toThrow(/HTTP 500/);

    vi.stubGlobal('fetch', vi.fn(async () => new Response(new Uint8Array(4), { status: 200 })));
    await expect(loadUint16HeightGrid('/short.bin', 2, 2, -10, 10, -10, 10)).rejects.toThrow(
      /Unexpected heightmap size/,
    );
  });
});

describe('terrariumDem', () => {
  it('decodes Terrarium RGBA elevation accurately and deduplicates tile fetches in batch', async () => {
    // (132 * 256 + 200 + 128 / 256) - 32768 = 1224.5 m
    const rgba = makeTerrariumRgba(132, 200, 128);
    const fetchMock = mockTerrariumDecoder(() => rgba);

    const single = await sampleTerrariumElevation(43.1, 141.1);
    expect(single).toBeCloseTo(1224.5, 1);

    // Distinct coordinates in a nearby tile, all within the same z13 tile
    fetchMock.mockClear();
    const batch = await sampleTerrariumPath([
      { lat: 43.2001, lon: 141.2001 },
      { lat: 43.2002, lon: 141.2002 },
      { lat: 43.2003, lon: 141.2003 },
    ]);
    expect(batch).toEqual([1224.5, 1224.5, 1224.5]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('falls back from z13 404 to z12 tile', async () => {
    // (130 * 256 + 0 + 0) - 32768 = 512 m
    const rgba = makeTerrariumRgba(130, 0, 0);
    const fetchMock = mockTerrariumDecoder((url) => (url.includes('/13/') ? null : rgba));

    const ele = await sampleTerrariumElevation(38.5, 139.5);
    expect(ele).toBeCloseTo(512, 1);
    expect(fetchMock.mock.calls.some((c) => String(c[0]).includes('/13/'))).toBe(true);
    expect(fetchMock.mock.calls.some((c) => String(c[0]).includes('/12/'))).toBe(true);
  });
});

describe('simplifyPolyline3D', () => {
  it('keeps endpoints for <=2 points, removes collinear noise, and preserves sharp corners', () => {
    const pair = [
      { x: 0, y: 0, z: 0 },
      { x: 100, y: 0, z: 0 },
    ];
    expect(simplifyPolyline3D(pair, 20)).toEqual(pair);

    const almostStraight = [
      { x: 0, y: 0, z: 0 },
      { x: 50, y: 3, z: 2 },
      { x: 100, y: 0, z: 0 },
    ];
    expect(simplifyPolyline3D(almostStraight, 20)).toHaveLength(2);

    const sharpCorner = [
      { x: 0, y: 0, z: 0 },
      { x: 50, y: 80, z: 0 },
      { x: 100, y: 0, z: 0 },
    ];
    expect(simplifyPolyline3D(sharpCorner, 20)).toEqual(sharpCorner);
  });
});
