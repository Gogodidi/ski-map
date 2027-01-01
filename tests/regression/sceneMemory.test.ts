import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import type { Building } from '../../src/types/pack';
import {
  buildMergedBuildingsGeometry,
  FULL_DETAIL_BUILDING_BUDGET,
  pickFullDetailBuildings,
} from '../../src/scene/structuresAndForest';
import { buildGridAttributes } from '../../src/scene/terrain';

const load = (id: string) =>
  JSON.parse(readFileSync(`public/packs/${id}/buildings.json`, 'utf8')) as Building[];
// A slope, so every building gets its terrace
const sampler = { sampleHeight: (x: number, z: number) => 1500 + x * 0.2 + z * 0.1 };
const megabytes = (geo: THREE.BufferGeometry) =>
  Object.values(geo.attributes).reduce((sum, a) => sum + a.array.byteLength, 0) / 1048576;

describe('3D scene memory on phones', () => {
  it('keeps every building in full detail in an ordinary pack', () => {
    const buildings = load('niseko-united');
    expect(pickFullDetailBuildings(buildings, []).size).toBe(buildings.length);
  });

  it('limits full detail to the buildings closest to the lifts in a large pack', () => {
    const buildings = load('paradiski');
    expect(pickFullDetailBuildings(buildings, []).size).toBe(0);
    const [x, z] = buildings[500].rings[0][0];
    const picked = pickFullDetailBuildings(buildings, [{ x, z, radius: 10 }]);
    expect(picked.size).toBe(FULL_DETAIL_BUILDING_BUDGET);
    expect(picked.has(buildings[500])).toBe(true);
  });

  it('keeps the Paradiski buildings under 80 MB, with no broken vertices', () => {
    const buildings = load('paradiski');
    const zones = [{ x: 0, z: 0, radius: 10 }];
    const geo = buildMergedBuildingsGeometry(
      buildings,
      sampler,
      pickFullDetailBuildings(buildings, zones),
    );
    expect(megabytes(geo)).toBeLessThan(80);
    expect(geo.attributes.position.count % 3).toBe(0);
    expect((geo.attributes.position.array as Float32Array).every(Number.isFinite)).toBe(true);
    const meta = geo.attributes.aMeta.array as Uint16Array;
    for (let i = 1; i < meta.length; i += 2) {
      if (meta[i] < 4) throw new Error(`vertex ${i} has no floors`);
    }
  });

  it('lays out the terrain grid like a PlaneGeometry turned to face up', () => {
    const plane = new THREE.PlaneGeometry(80, 40, 4, 2);
    plane.rotateX(-Math.PI / 2);
    const grid = buildGridAttributes(80, 40, 5, 3);
    const close = (a: ArrayLike<number>, b: ArrayLike<number>) => {
      expect(a.length).toBe(b.length);
      Array.from(a).forEach((v, i) => expect(v).toBeCloseTo(b[i], 4));
    };
    close(grid.position.array, plane.attributes.position.array);
    close(grid.uv.array, plane.attributes.uv.array);
    expect(Array.from(grid.index.array)).toEqual(Array.from(plane.index!.array));
  });
});
