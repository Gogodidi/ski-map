import { describe, expect, it } from 'vitest';
import { TerrainHeightSampler, type HeightGrid } from '../../src/core/heightSampler';
import { packGroundNormal } from '../../src/scene/structuresAndForest';
import { buildGridAttributes } from '../../src/scene/terrain';

const grid = (data: number[], size: number, half: number): HeightGrid => ({
  data: Uint16Array.from(data), width: size, height: size,
  minX: -half, maxX: half, minZ: -half, maxZ: half, scaleToMeters: 0.1,
});

describe('trees on the ground', () => {
  it('stand on the triangles that are drawn, not on a smoothed surface', () => {
    const near = grid([1000, 1300, 1100, 1200, 1900, 1000, 1500, 1050, 1700], 3, 20);
    const sampler = new TerrainHeightSampler(near, near);
    const { position, index } = buildGridAttributes(40, 40, 3, 3);
    for (let t = 0; t < index.count; t += 3) {
      const corners = [0, 1, 2].map((k) => index.getX(t + k));
      const middle = (read: (i: number) => number) => corners.reduce((sum, i) => sum + read(i), 0) / 3;
      const x = middle((i) => position.getX(i));
      const z = middle((i) => position.getZ(i));
      expect(sampler.sampleDrawnHeight(x, z)).toBeCloseTo(middle((i) => near.data[i] / 10), 3);
    }
    expect(sampler.sampleDrawnHeight(20, 20)).toBeCloseTo(170);
    expect(Math.abs(sampler.sampleDrawnHeight(-10, -10) - sampler.sampleHeight(-10, -10))).toBeGreaterThan(5);
  });

  it('know which way the slope under them faces', () => {
    const out = new Int8Array(8);
    packGroundNormal({ sampleDrawnHeight: () => 1800 }, 0, 0, out, 0);
    packGroundNormal({ sampleDrawnHeight: (x) => 1800 + x }, 0, 0, out, 4);
    expect([...out]).toEqual([0, 127, 0, 0, -90, 90, 0, 0]);
  });
});
