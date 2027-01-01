import * as THREE from 'three';
import type { TerrainHeightSampler } from '../core/heightSampler';
import { polylineLength2D, resamplePolylineXZ, type LocalProjection } from '../core/projection';
import type {
  FeatureInspection,
  GeoFeature,
  LiftProperties,
  PisteDifficulty,
  PisteMapResponse,
  PisteProperties,
} from '../types/pack';

// Crisp Japanese ski resort map palette
export const DIFFICULTY_COLORS: Record<string, string> = {
  easy: '#16a34a',
  intermediate: '#dc2626',
  advanced: '#1e293b',
  expert: '#7c3aed',
  freeride: '#d97706',
};

export const DIFFICULTY_LABELS: Record<string, string> = {
  easy: '綠線 (初級)',
  intermediate: '紅線 (中級)',
  advanced: '黑線 (進階)',
  expert: '雙黑/專家',
  freeride: '野雪/非壓雪',
};

export const LIFT_LABELS: Record<string, string> = {
  gondola: '箱型纜車 (Gondola)',
  chair_lift: '吊椅 (Chair Lift)',
  mixed_lift: '混合纜車',
  magic_carpet: '魔毯',
  drag_lift: '拖牽',
};

export interface ParsedPiste {
  id: string;
  name: string;
  difficulty: PisteDifficulty | string;
  pisteType: string;
  lengthM: number;
  verticalDropM: number;
  avgSlopeDeg: number;
  maxSlopeDeg: number;
  points3D: Array<[number, number, number]>;
  isPolygon: boolean;
}

export interface ParsedLift {
  id: string;
  name: string;
  liftType: string;
  occupancy: number | null;
  durationSeconds: number | null;
  bubble: boolean | null;
  lengthM: number;
  verticalRiseM: number;
  bottomXZ: [number, number];
  topXZ: [number, number];
  bottomElev: number;
  topElev: number;
  points3D: Array<[number, number, number]>;
}

export interface PistesAndLiftsRig {
  pistesGroup: THREE.Group;
  liftsGroup: THREE.Group;
  pistes: ParsedPiste[];
  lifts: ParsedLift[];
  pickTargets: THREE.Object3D[];
  getInspection(obj: THREE.Object3D): FeatureInspection | null;
  dispose(): void;
}

function resolveName(primary: string | null, names: Record<string, string> | undefined, fallback: string): string {
  if (names) {
    return names['zh-TW'] || names['zh'] || primary || names['ja'] || names['en'] || fallback;
  }
  return primary || fallback;
}

function computeLineStats(
  ptsXZ: ReadonlyArray<readonly [number, number]>,
  sampler: TerrainHeightSampler,
): { lengthM: number; dropM: number; avgSlopeDeg: number; maxSlopeDeg: number; pts3D: Array<[number, number, number]> } {
  const resampled = resamplePolylineXZ(ptsXZ, 16);
  const pts3D: Array<[number, number, number]> = [];
  let length3D = 0;
  let maxSlopeDeg = 0;
  let minH = Infinity;
  let maxH = -Infinity;

  for (let i = 0; i < resampled.length; i++) {
    const [x, z] = resampled[i];
    const h = sampler.sampleHeight(x, z);
    pts3D.push([x, h, z]);
    if (h < minH) minH = h;
    if (h > maxH) maxH = h;
    if (i > 0) {
      const [px, ph, pz] = pts3D[i - 1];
      const horiz = Math.hypot(x - px, z - pz);
      const dh = Math.abs(h - ph);
      length3D += Math.hypot(horiz, dh);
      if (horiz > 2) {
        const segSlope = (Math.atan(dh / horiz) * 180) / Math.PI;
        if (segSlope > maxSlopeDeg && segSlope < 68) maxSlopeDeg = segSlope;
      }
    }
  }

  const dropM = maxH > minH ? maxH - minH : 0;
  const avgHoriz = Math.max(1, polylineLength2D(resampled));
  const avgSlopeDeg = (Math.atan(dropM / avgHoriz) * 180) / Math.PI;
  return { lengthM: length3D, dropM, avgSlopeDeg, maxSlopeDeg, pts3D };
}

function createRibbonMesh(
  pts3D: ReadonlyArray<readonly [number, number, number]>,
  halfWidth: number,
  yOffset: number,
  material: THREE.Material,
): THREE.Mesh | null {
  if (pts3D.length < 2) return null;
  const n = pts3D.length;
  const positions = new Float32Array(n * 2 * 3);
  const indices: number[] = [];

  for (let i = 0; i < n; i++) {
    const prev = pts3D[Math.max(0, i - 1)];
    const next = pts3D[Math.min(n - 1, i + 1)];
    let tx = next[0] - prev[0];
    let tz = next[2] - prev[2];
    const tlen = Math.hypot(tx, tz) || 1;
    tx /= tlen;
    tz /= tlen;
    const rx = -tz;
    const rz = tx;

    const [x, y, z] = pts3D[i];
    const oy = y + yOffset;
    positions[i * 6] = x + rx * halfWidth;
    positions[i * 6 + 1] = oy;
    positions[i * 6 + 2] = z + rz * halfWidth;

    positions[i * 6 + 3] = x - rx * halfWidth;
    positions[i * 6 + 4] = oy;
    positions[i * 6 + 5] = z - rz * halfWidth;

    if (i < n - 1) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return new THREE.Mesh(geo, material);
}

export async function createPistesAndLiftsRig(
  packBaseUrl: string,
  resortSlugs: string[],
  projection: LocalProjection,
  sampler: TerrainHeightSampler,
): Promise<PistesAndLiftsRig> {
  const responses = await Promise.all(
    resortSlugs.map(async (slug): Promise<PisteMapResponse> => {
      const r = await fetch(`${packBaseUrl}/pistes/${slug}.json`);
      if (!r.ok) throw new Error(`Failed to fetch pistes for ${slug}: HTTP ${r.status}`);
      return r.json() as Promise<PisteMapResponse>;
    }),
  );

  const pisteMap = new Map<string, GeoFeature<PisteProperties>>();
  const liftMap = new Map<string, GeoFeature<LiftProperties>>();
  for (const res of responses) {
    for (const f of res.pistes.features) {
      if (!pisteMap.has(f.id)) pisteMap.set(f.id, f);
    }
    for (const f of res.lifts.features) {
      if (!liftMap.has(f.id)) liftMap.set(f.id, f);
    }
  }

  const pistesGroup = new THREE.Group();
  pistesGroup.name = 'pistes';
  const liftsGroup = new THREE.Group();
  liftsGroup.name = 'lifts';

  const pickTargets: THREE.Object3D[] = [];
  const inspections = new WeakMap<THREE.Object3D, FeatureInspection>();
  const disposables: Array<{ dispose(): void }> = [];

  const pisteMats = new Map<string, THREE.MeshBasicMaterial>();
  for (const [diff, hex] of Object.entries(DIFFICULTY_COLORS)) {
    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(hex),
      transparent: true,
      opacity: diff === 'advanced' ? 0.92 : 0.88,
      side: THREE.DoubleSide,
      fog: true,
    });
    pisteMats.set(diff, mat);
    disposables.push(mat);
  }
  const fallbackPisteMat = new THREE.MeshBasicMaterial({
    color: 0xdc2626,
    transparent: true,
    opacity: 0.82,
    side: THREE.DoubleSide,
    fog: true,
  });
  disposables.push(fallbackPisteMat);

  const pistes: ParsedPiste[] = [];
  for (const feat of pisteMap.values()) {
    const diff = feat.properties.difficulty || 'intermediate';
    const mat = pisteMats.get(diff) ?? fallbackPisteMat;
    const name = resolveName(feat.properties.name, feat.properties.names, '未命名雪道');
    const rings: Array<Array<[number, number]>> = [];
    let isPolygon = false;

    if (feat.geometry.type === 'LineString') {
      rings.push(feat.geometry.coordinates.map(([lon, lat]) => projection.latLonToWorld(lat, lon)));
    } else if (feat.geometry.type === 'MultiLineString') {
      for (const line of feat.geometry.coordinates) {
        rings.push(line.map(([lon, lat]) => projection.latLonToWorld(lat, lon)));
      }
    } else if (feat.geometry.type === 'Polygon') {
      isPolygon = true;
      if (feat.geometry.coordinates[0]) {
        rings.push(feat.geometry.coordinates[0].map(([lon, lat]) => projection.latLonToWorld(lat, lon)));
      }
    }

    for (const ptsXZ of rings) {
      if (ptsXZ.length < 2) continue;
      if (!ptsXZ.some(([x, z]) => sampler.isInsideNear(x, z))) continue;

      const stats = computeLineStats(ptsXZ, sampler);
      const parsed: ParsedPiste = {
        id: feat.id,
        name,
        difficulty: diff,
        pisteType: feat.properties.pisteType || 'downhill',
        lengthM: stats.lengthM,
        verticalDropM: stats.dropM,
        avgSlopeDeg: stats.avgSlopeDeg,
        maxSlopeDeg: stats.maxSlopeDeg,
        points3D: stats.pts3D,
        isPolygon,
      };
      pistes.push(parsed);

      const halfWidth = isPolygon ? 1.8 : 2.8;
      const yOffset = isPolygon ? 1.4 : 1.6;
      const mesh = createRibbonMesh(stats.pts3D, halfWidth, yOffset, mat);
      if (mesh) {
        mesh.name = `piste_${feat.id}`;
        pistesGroup.add(mesh);
        disposables.push(mesh.geometry);
        pickTargets.push(mesh);
        inspections.set(mesh, {
          kind: 'piste',
          name,
          subtitle: `${DIFFICULTY_LABELS[diff] ?? diff}${isPolygon ? ' · 區域' : ''}`,
          color: DIFFICULTY_COLORS[diff] ?? '#dc2626',
          stats: [
            { label: '長度', value: `${Math.round(stats.lengthM)} m` },
            { label: '落差', value: `${Math.round(stats.dropM)} m` },
            { label: '平均坡度', value: `${stats.avgSlopeDeg.toFixed(1)}°` },
            { label: '最大坡度', value: `${stats.maxSlopeDeg.toFixed(1)}°` },
          ],
        });
      }
    }
  }

  // Slim purple lift cables & subtle alpine pylons/stations
  const gondolaMat = new THREE.MeshBasicMaterial({ color: 0x7c3aed, fog: true });
  const chairMat = new THREE.MeshBasicMaterial({ color: 0x9333ea, fog: true });
  const otherLiftMat = new THREE.MeshBasicMaterial({ color: 0x64748b, fog: true });
  const pylonMat = new THREE.MeshBasicMaterial({ color: 0x475569, fog: true });
  const stationMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc, fog: true });
  disposables.push(gondolaMat, chairMat, otherLiftMat, pylonMat, stationMat);

  const pylonMatrices: THREE.Matrix4[] = [];
  const stationMatrices: THREE.Matrix4[] = [];
  const dummy = new THREE.Object3D();

  const lifts: ParsedLift[] = [];
  for (const feat of liftMap.values()) {
    if (feat.geometry.type !== 'LineString') continue;
    const rawXZ = feat.geometry.coordinates.map(([lon, lat]) => projection.latLonToWorld(lat, lon));
    if (rawXZ.length < 2) continue;
    if (!rawXZ.some(([x, z]) => sampler.isInsideNear(x, z))) continue;

    const liftType = feat.properties.liftType || 'chair_lift';
    const cableOffset = liftType === 'magic_carpet' ? 2.4 : liftType === 'gondola' ? 14 : 10;
    const radius = liftType === 'gondola' || liftType === 'mixed_lift' ? 1.8 : 1.1;
    const stats = computeLineStats(rawXZ, sampler);
    const pts3D = stats.pts3D;
    if (pts3D.length < 2) continue;

    const first = pts3D[0];
    const last = pts3D[pts3D.length - 1];
    const oriented = first[1] <= last[1] ? pts3D : [...pts3D].reverse();

    const name = resolveName(feat.properties.name, feat.properties.names, '未命名纜車');
    const parsed: ParsedLift = {
      id: feat.id,
      name,
      liftType,
      occupancy: feat.properties.occupancy,
      durationSeconds: feat.properties.durationSeconds,
      bubble: feat.properties.bubble,
      lengthM: stats.lengthM,
      verticalRiseM: Math.abs(oriented[oriented.length - 1][1] - oriented[0][1]),
      bottomXZ: [oriented[0][0], oriented[0][2]],
      topXZ: [oriented[oriented.length - 1][0], oriented[oriented.length - 1][2]],
      bottomElev: oriented[0][1],
      topElev: oriented[oriented.length - 1][1],
      points3D: oriented,
    };
    lifts.push(parsed);

    const curvePts = oriented.map(([x, y, z]) => new THREE.Vector3(x, y + cableOffset, z));
    const curve = new THREE.CatmullRomCurve3(curvePts);
    const segs = Math.max(8, Math.min(80, Math.ceil(stats.lengthM / 25)));
    const tubeGeo = new THREE.TubeGeometry(curve, segs, radius, 6, false);
    const mat =
      liftType === 'gondola' || liftType === 'mixed_lift'
        ? gondolaMat
        : liftType === 'chair_lift'
          ? chairMat
          : otherLiftMat;
    const mesh = new THREE.Mesh(tubeGeo, mat);
    mesh.name = `lift_${feat.id}`;
    liftsGroup.add(mesh);
    disposables.push(tubeGeo);
    pickTargets.push(mesh);

    const liftStats: Array<{ label: string; value: string }> = [
      { label: '長度', value: `${Math.round(parsed.lengthM)} m` },
      { label: '爬升', value: `${Math.round(parsed.verticalRiseM)} m` },
      { label: '海拔', value: `${Math.round(parsed.bottomElev)} → ${Math.round(parsed.topElev)} m` },
    ];
    if (parsed.occupancy) {
      liftStats.push({ label: '載客', value: `${parsed.occupancy} 人` });
    }
    if (parsed.durationSeconds) {
      const m = Math.round(parsed.durationSeconds / 60);
      liftStats.push({ label: '搭乘時間', value: `約 ${m} 分` });
    }

    inspections.set(mesh, {
      kind: 'lift',
      name,
      subtitle: `${LIFT_LABELS[liftType] ?? liftType}${parsed.bubble ? ' · 有罩' : ''}`,
      color: liftType === 'gondola' || liftType === 'mixed_lift' ? '#7c3aed' : '#9333ea',
      stats: liftStats,
    });

    if (liftType !== 'magic_carpet') {
      const pylonCount = Math.max(2, Math.floor(stats.lengthM / 95));
      for (let i = 1; i < pylonCount; i++) {
        const pt = curve.getPoint(i / pylonCount);
        const ground = sampler.sampleHeight(pt.x, pt.z);
        const h = Math.max(5, pt.y - ground);
        dummy.position.set(pt.x, ground + h * 0.5, pt.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, h, 1);
        dummy.updateMatrix();
        pylonMatrices.push(dummy.matrix.clone());
      }

      for (const end of [oriented[0], oriented[oriented.length - 1]]) {
        dummy.position.set(end[0], end[1] + 3, end[2]);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        stationMatrices.push(dummy.matrix.clone());
      }
    }
  }

  if (pylonMatrices.length > 0) {
    const pylonGeo = new THREE.CylinderGeometry(0.6, 1.0, 1, 5);
    const pylonInst = new THREE.InstancedMesh(pylonGeo, pylonMat, pylonMatrices.length);
    pylonInst.name = 'lift_pylons';
    pylonMatrices.forEach((m, i) => pylonInst.setMatrixAt(i, m));
    pylonInst.instanceMatrix.needsUpdate = true;
    liftsGroup.add(pylonInst);
    disposables.push(pylonGeo, pylonInst);
  }

  if (stationMatrices.length > 0) {
    const stGeo = new THREE.BoxGeometry(8, 6, 8);
    const stInst = new THREE.InstancedMesh(stGeo, stationMat, stationMatrices.length);
    stInst.name = 'lift_stations';
    stationMatrices.forEach((m, i) => stInst.setMatrixAt(i, m));
    stInst.instanceMatrix.needsUpdate = true;
    liftsGroup.add(stInst);
    disposables.push(stGeo, stInst);
  }

  return {
    pistesGroup,
    liftsGroup,
    pistes,
    lifts,
    pickTargets,
    getInspection(obj: THREE.Object3D): FeatureInspection | null {
      return inspections.get(obj) ?? null;
    },
    dispose(): void {
      for (const d of disposables) d.dispose();
    },
  };
}
