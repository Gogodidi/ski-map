import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { forestGridLayout } from '../../src/scene/structuresAndForest';
import type { PackManifest, VegetationMeta } from '../../src/types/pack';

const json = <T,>(path: string) => JSON.parse(readFileSync(path, 'utf8')) as T;

describe('forest grid', () => {
  it('puts the first and last tree cell on the terrain edges, whatever step the pack stores', () => {
    for (const [size, stored, radius] of [
      [1024, 18, 9472],
      [1024, 4, 1792],
      [1024, 8, 4096],
    ]) {
      const { spacing, halfSpan } = forestGridLayout(size, stored, radius);
      expect(halfSpan).toBe(radius);
      expect((size - 1) * spacing - halfSpan).toBeCloseTo(radius, 6);
    }
  });

  it('keeps the stored step when the grid covers another area than the terrain', () => {
    expect(forestGridLayout(1024, 8, 9472)).toEqual({ spacing: 8, halfSpan: 4096 });
  });

  it('draws the Paradiski forests about as finely as the Japanese packs', () => {
    const dir = 'public/packs/paradiski';
    const veg = json<VegetationMeta>(`${dir}/vegetation.json`);
    const manifest = json<PackManifest>(`${dir}/manifest.json`);
    const grove = readFileSync(`${dir}/${veg.grid}`);
    expect(grove.length).toBe(veg.size * veg.size);
    const { spacing } = forestGridLayout(veg.size, veg.spacing, manifest.terrain.heightmap.radius);
    expect(spacing).toBeLessThan(10);

    const patches = readFileSync(`${dir}/${veg.patches}`);
    const side = veg.patchSize ?? veg.size;
    expect(side * side).toBeLessThanOrEqual(1 << 20);
    for (let i = 0; i < patches.length; i += 4) {
      if ((patches.readUInt32LE(i) & 0xfffff) >= side * side) throw new Error(`patch ${i / 4} is off the grid`);
    }
  });
});
