import type { LatLon } from '../types/pack';

const METERS_PER_DEG_LAT = 110_950;
const METERS_PER_DEG_LON_EQ = 111_320;

export interface LocalProjection {
  origin: LatLon;
  metersPerDegLon: number;
  metersPerDegLat: number;
  latLonToWorld(lat: number, lon: number): [number, number];
  worldToLatLon(x: number, z: number): LatLon;
}

export function createLocalProjection(origin: LatLon): LocalProjection {
  const metersPerDegLon = METERS_PER_DEG_LON_EQ * Math.cos((origin.lat * Math.PI) / 180);
  const metersPerDegLat = METERS_PER_DEG_LAT;

  return {
    origin,
    metersPerDegLon,
    metersPerDegLat,
    latLonToWorld(lat: number, lon: number): [number, number] {
      const x = (lon - origin.lon) * metersPerDegLon;
      const z = (origin.lat - lat) * metersPerDegLat;
      return [x, z];
    },
    worldToLatLon(x: number, z: number): LatLon {
      return {
        lat: origin.lat - z / metersPerDegLat,
        lon: origin.lon + x / metersPerDegLon,
      };
    },
  };
}

/**
 * Subdivides a 2D XZ polyline so no segment exceeds `maxSegLen` meters,
 * ensuring trails and lift cables conform smoothly to underlying DEM heights.
 */
export function resamplePolylineXZ(
  points: ReadonlyArray<readonly [number, number]>,
  maxSegLen: number,
): Array<[number, number]> {
  if (points.length <= 1) {
    return points.map(([x, z]) => [x, z]);
  }
  const out: Array<[number, number]> = [[points[0][0], points[0][1]]];
  for (let i = 1; i < points.length; i++) {
    const [x0, z0] = points[i - 1];
    const [x1, z1] = points[i];
    const dx = x1 - x0;
    const dz = z1 - z0;
    const len = Math.hypot(dx, dz);
    if (len < 1e-4) continue;
    const steps = Math.max(1, Math.ceil(len / maxSegLen));
    for (let s = 1; s <= steps; s++) {
      const t = s / steps;
      out.push([x0 + dx * t, z0 + dz * t]);
    }
  }
  return out;
}

/**
 * Smooths a 2D XZ polyline with a centripetal Catmull-Rom spline (alpha = 0.5,
 * Barry-Goldman formulation), preserving exact start, end, and original waypoints
 * while subdividing each span to at most `maxSegLen` meters (chord length).
 */
export function smoothPolylineXZ(
  points: ReadonlyArray<readonly [number, number]>,
  maxSegLen: number,
): Array<[number, number]> {
  const clean: Array<[number, number]> = [];
  for (const [x, z] of points) {
    const prev = clean[clean.length - 1];
    if (!prev || Math.hypot(x - prev[0], z - prev[1]) >= 1e-4) {
      clean.push([x, z]);
    }
  }
  const n = clean.length;
  if (n <= 2) {
    return resamplePolylineXZ(clean, maxSegLen);
  }

  const out: Array<[number, number]> = [[clean[0][0], clean[0][1]]];
  const knotStep = (a: readonly [number, number], b: readonly [number, number]): number => {
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return Math.max(1e-4, Math.sqrt(d));
  };

  for (let i = 0; i < n - 1; i++) {
    const p1 = clean[i];
    const p2 = clean[i + 1];
    const p0: readonly [number, number] =
      i === 0 ? [2 * p1[0] - p2[0], 2 * p1[1] - p2[1]] : clean[i - 1];
    const p3: readonly [number, number] =
      i + 2 >= n ? [2 * p2[0] - p1[0], 2 * p2[1] - p1[1]] : clean[i + 2];

    const chordLen = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);

    const t0 = 0;
    const t1 = t0 + knotStep(p0, p1);
    const t2 = t1 + knotStep(p1, p2);
    const t3 = t2 + knotStep(p2, p3);

    const evalSpan = (t: number): [number, number] => {
      const w01a = (t1 - t) / (t1 - t0);
      const w01b = (t - t0) / (t1 - t0);
      const a1x = w01a * p0[0] + w01b * p1[0];
      const a1z = w01a * p0[1] + w01b * p1[1];

      const w12a = (t2 - t) / (t2 - t1);
      const w12b = (t - t1) / (t2 - t1);
      const a2x = w12a * p1[0] + w12b * p2[0];
      const a2z = w12a * p1[1] + w12b * p2[1];

      const w23a = (t3 - t) / (t3 - t2);
      const w23b = (t - t2) / (t3 - t2);
      const a3x = w23a * p2[0] + w23b * p3[0];
      const a3z = w23a * p2[1] + w23b * p3[1];

      const u02a = (t2 - t) / (t2 - t0);
      const u02b = (t - t0) / (t2 - t0);
      const b1x = u02a * a1x + u02b * a2x;
      const b1z = u02a * a1z + u02b * a2z;

      const u13a = (t3 - t) / (t3 - t1);
      const u13b = (t - t1) / (t3 - t1);
      const b2x = u13a * a2x + u13b * a3x;
      const b2z = u13a * a2z + u13b * a3z;

      return [w12a * b1x + w12b * b2x, w12a * b1z + w12b * b2z];
    };

    const [midX, midZ] = evalSpan(0.5 * (t1 + t2));
    const sagitta = Math.hypot(midX - (p1[0] + p2[0]) * 0.5, midZ - (p1[1] + p2[1]) * 0.5);
    const curveSteps = sagitta > 1e-4 ? Math.ceil(Math.sqrt(sagitta / 0.04)) : 0;
    const steps = Math.min(24, Math.max(2, Math.ceil(chordLen / maxSegLen), curveSteps));

    for (let s = 1; s <= steps; s++) {
      if (s === steps) {
        out.push([p2[0], p2[1]]);
        continue;
      }
      const t = t1 + ((t2 - t1) * s) / steps;
      out.push(evalSpan(t));
    }
  }

  return out;
}

export function polylineLength2D(points: ReadonlyArray<readonly [number, number]>): number {
  let sum = 0;
  for (let i = 1; i < points.length; i++) {
    sum += Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]);
  }
  return sum;
}
