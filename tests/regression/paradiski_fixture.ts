import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { TerrainHeightSampler, type HeightGrid } from '../../src/core/heightSampler.ts';
import { createLocalProjection } from '../../src/core/projection.ts';
import { CleanPisteGraph } from '../../src/scene/cleanPisteGraph.ts';
import type { PackManifest, PisteMapResponse } from '../../src/types/pack.ts';

const pack = resolve(__dirname, '../../public/packs/paradiski');
const manifest = JSON.parse(readFileSync(resolve(pack, 'manifest.json'), 'utf8')) as PackManifest;
export const map = JSON.parse(
  readFileSync(resolve(__dirname, '../../public/pistes/paradiski.json'), 'utf8'),
) as PisteMapResponse;

const { width, height, radius } = manifest.terrain.heightmap;
const raw = readFileSync(resolve(pack, 'near.bin'));
const grid: HeightGrid = {
  data: new Uint16Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength)),
  width,
  height,
  minX: -radius,
  maxX: radius,
  minZ: -radius,
  maxZ: radius,
  scaleToMeters: 0.1,
};
export const graph = new CleanPisteGraph(
  map,
  createLocalProjection(manifest.origin),
  new TerrainHeightSampler(grid, grid, null),
  'zh-TW',
);

