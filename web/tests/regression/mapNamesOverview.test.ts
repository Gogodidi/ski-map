import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import catalog from '../../src/data/resortsCatalog.json';
import { TerrainHeightSampler, type HeightGrid } from '../../src/core/heightSampler.ts';
import { createLocalProjection } from '../../src/core/projection.ts';
import { buildMapNames, loadMapPlaces, type MapPlaceKind } from '../../src/data/mapPlaces.ts';
import { CleanMapCamera } from '../../src/scene/cleanMapCamera.ts';
import {
  estimateLabelWidth,
  fitName,
  isBehindTerrain,
  nameMaxDistance,
  namePriority,
  nameReach,
  overviewDistance,
  placeLabels,
} from '../../src/scene/mapNames.ts';
import type { Landmark, PackManifest } from '../../src/types/pack.ts';

const PUBLIC = path.resolve(__dirname, '../../public');

// A phone app and a small phone, with their top bar, drawer and buttons
const SCREENS = [
  { name: 'tall phone', w: 390, h: 844, safeTop: 47, drawer: 200 },
  { name: 'small phone', w: 360, h: 640, safeTop: 24, drawer: 200 },
];

function readGrid(file: string, size: number, minX: number, minZ: number, span: number): HeightGrid {
  const raw = fs.readFileSync(file);
  return {
    data: new Uint16Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength)),
    width: size,
    height: size,
    minX,
    maxX: minX + span,
    minZ,
    maxZ: minZ + span,
    scaleToMeters: 0.1,
  };
}

async function namesOnOpening(resort: (typeof catalog.resorts)[number], screen: (typeof SCREENS)[number]) {
  const pack = path.join(PUBLIC, resort.props.packUrl);
  const manifest = JSON.parse(fs.readFileSync(path.join(pack, 'manifest.json'), 'utf8')) as PackManifest & {
    home?: { x: number; y: number; z: number; a: number; t: number };
  };
  const { heightmap, backdrop } = manifest.terrain;
  const sampler = new TerrainHeightSampler(
    readGrid(path.join(pack, heightmap.url), heightmap.width, -heightmap.radius, -heightmap.radius, heightmap.radius * 2),
    readGrid(path.join(pack, backdrop.heightmapUrl), backdrop.width, -backdrop.radius, -backdrop.radius, backdrop.radius * 2),
  );
  const { w, h, safeTop, drawer } = screen;
  const canvas = document.createElement('canvas');
  Object.defineProperties(canvas, { clientWidth: { value: w }, clientHeight: { value: h } });
  const camera = new THREE.PerspectiveCamera(43, w / h, 3, 57000);
  const map = new CleanMapCamera(camera, canvas);
  map.setSampler(sampler);
  map.setPanBounds(backdrop.radius - 1000);
  map.setInsets({ left: 0, bottom: drawer, top: safeTop + 56, still: false });
  const overview = overviewDistance(w, h, 0);
  const home = manifest.home ?? { x: 0, y: sampler.sampleHeight(0, 0), z: 0, a: 0.52, t: 0.48 };
  map.setPose({ ...home, r: overview, fov: 43 }, true);
  camera.updateMatrixWorld(true);

  const view = { left: 0, top: 2, right: w, bottom: h - drawer };
  const covers = [
    { left: 0, top: 0, right: w, bottom: safeTop },
    { left: 8, top: safeTop + 4, right: 110, bottom: safeTop + 52 },
    { left: w - 68, top: safeTop + 4, right: w, bottom: h - drawer - 160 },
    { left: 12, top: h - drawer - 58, right: 200, bottom: h - drawer - 10 },
  ];
  const reach = nameReach(overview);
  const projection = createLocalProjection(manifest.origin);
  const regions = (resort.props.regions ?? []) as unknown as Array<{ name: string; label: [number, number] }>;
  const landmarks = JSON.parse(fs.readFileSync(path.join(pack, 'landmarks.json'), 'utf8')) as Landmark[];
  const all: Array<{ label: string; kind: MapPlaceKind; rank: number; maxDist: number; pos: THREE.Vector3 }> = [
    ...buildMapNames(await loadMapPlaces(resort.id), regions, 'zh-TW').map((n) => {
      const [x, z] = projection.latLonToWorld(n.lat, n.lon);
      const pos = new THREE.Vector3(x, sampler.sampleHeight(x, z) + 55, z);
      return { label: n.label, kind: n.kind, rank: n.rank, maxDist: nameMaxDistance(n.kind, n.rank), pos };
    }),
    ...landmarks.map((lm) => ({
      label: `${lm.zh ?? lm.ja} ${Math.round(lm.elevation)}m`,
      kind: 'peak' as const,
      rank: lm.tier === 1 ? 1 : 2,
      maxDist: lm.tier === 1 ? 52000 : 24000,
      pos: new THREE.Vector3(lm.x, Math.max(lm.elevation, sampler.sampleHeight(lm.x, lm.z)) + 52, lm.z),
    })),
  ];
  const labels = all.flatMap((n) => {
    if (camera.position.distanceTo(n.pos) > n.maxDist * reach) return [];
    const p = n.pos.clone().project(camera);
    if (p.z < -1 || p.z > 1) return [];
    const width = estimateLabelWidth(n.label, n.rank === 1 ? 13 : 11.5, n.kind === 'resort' ? 36 : 24);
    const at = fitName({ sx: (p.x + 1) * 0.5 * w, sy: (1 - p.y) * 0.5 * h }, width, n.kind === 'resort', view, covers);
    if (!at || isBehindTerrain(camera.position, n.pos, (x, z) => sampler.sampleHeight(x, z))) return [];
    return [{ ...at, width, height: 24, priority: namePriority(n.kind, n.rank), isName: true, label: n.label }];
  });
  return [...placeLabels(labels, 14)].map((l) => l.label);
}

describe('names when a resort map opens', () => {
  for (const screen of SCREENS) {
    it(`shows some on every resort on a ${screen.name}`, async () => {
      const counts: Record<string, string[]> = {};
      for (const resort of catalog.resorts) counts[resort.id] = await namesOnOpening(resort, screen);
      if (process.env.SHOW_NAMES) console.log(JSON.stringify(counts, null, 1));
      expect(Object.keys(counts).filter((id) => counts[id].length === 0)).toEqual([]);
    }, 60_000);
  }
});
