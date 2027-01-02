import * as THREE from 'three';
import type { TerrainHeightSampler } from '../core/heightSampler';
import type { Building, Landmark, Poi, VegetationMeta } from '../types/pack';
import { TOPO_FRAG_FUNCTIONS } from './cleanTerrainOverlay';

export interface ProjectedLabelItem {
  el: HTMLElement;
  worldPos: THREE.Vector3;
  kind: 'peak' | 'lodging' | 'parking';
  maxDist: number;
  priority: number;
}

export interface ClearZone {
  x: number;
  z: number;
  radius: number;
}

export interface StructuresAndForestRig {
  buildingsGroup: THREE.Group;
  treesGroup: THREE.Group;
  labels: ProjectedLabelItem[];
  landmarks: Landmark[];
  forestOverlayTexture: THREE.DataTexture;
  forestHalfSpan: number;
  setTreeDim?(dim: number): void;
  setClearZones?(zones: ReadonlyArray<ClearZone>): void;
  updateForest?(camera: THREE.PerspectiveCamera, target?: THREE.Vector3, dt?: number): void;
  updateLabels(
    camera: THREE.PerspectiveCamera,
    width: number,
    height: number,
    showPeaks: boolean,
    showPois: boolean,
  ): void;
  dispose(): void;
}

function deterministicRand(seed: number): number {
  const s = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return s - Math.floor(s);
}

function filterStationBuildings(
  buildings: Building[],
  zones: ReadonlyArray<ClearZone>,
): Building[] {
  if (zones.length === 0) return buildings;
  return buildings.filter((b) => {
    if (b.type === 'hotel') return true;
    const outer = b.rings[0];
    if (!outer || outer.length < 3) return true;
    let cx = 0;
    let cz = 0;
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    let area2 = 0;
    const n = outer.length;
    for (let i = 0; i < n; i++) {
      const [x, z] = outer[i];
      cx += x;
      cz += z;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (z < minZ) minZ = z;
      if (z > maxZ) maxZ = z;
      const [nx, nz] = outer[(i + 1) % n];
      area2 += x * nz - nx * z;
    }
    const area = Math.abs(area2) * 0.5;
    if (area > 3000) return true;
    cx /= n;
    cz /= n;
    for (const z of zones) {
      if (Math.hypot(cx - z.x, cz - z.z) <= z.radius + 6) return false;
      if (z.x >= minX - 2 && z.x <= maxX + 2 && z.z >= minZ - 2 && z.z <= maxZ + 2) {
        return false;
      }
    }
    return true;
  });
}

const BUILDING_WALL_PALETTES: ReadonlyArray<[number, number, number]> = [
  [0.88, 0.85, 0.79], // warm cream plaster
  [0.80, 0.81, 0.82], // light alpine stone
  [0.29, 0.32, 0.36], // dark charcoal timber
  [0.58, 0.42, 0.31], // warm cedar wood
  [0.50, 0.55, 0.61], // slate gray cladding
];

const BUILDING_TRIM_PALETTE: ReadonlyArray<[number, number, number]> = [
  [0.22, 0.27, 0.33], // dark slate fascia
  [0.26, 0.24, 0.22], // charcoal timber trim
  [0.29, 0.34, 0.40], // cool steel trim
];

const BUILDING_PLINTH_COL: [number, number, number] = [0.46, 0.49, 0.53];
const BUILDING_SNOW_COL: [number, number, number] = [0.95, 0.97, 0.99];
const BUILDING_CHIMNEY_COL: [number, number, number] = [0.42, 0.39, 0.37];

/** Metres per step of the packed wall coordinates (int16, so walls up to 655 m). */
const WALL_UNIT = 0.02;

/**
 * Writes building vertices straight into typed arrays, 32 bytes each. Large packs such as
 * Paradiski have about 18,000 buildings; collecting them in plain number[] arrays first took
 * over 2 GB, and iOS ends the web content process long before that.
 *
 * Run the emitter once with capacity 0 to count vertices, then again to fill the arrays.
 */
export class BuildingVertexWriter {
  count = 0;
  private readonly position: Float32Array;
  private readonly normal: Int8Array;
  private readonly tint: Uint8Array;
  private readonly wall: Int16Array;
  private readonly meta: Uint16Array;

  constructor(private readonly capacity: number) {
    this.position = new Float32Array(capacity * 3);
    this.normal = new Int8Array(capacity * 4);
    this.tint = new Uint8Array(capacity * 4);
    this.wall = new Int16Array(capacity * 4);
    this.meta = new Uint16Array(capacity * 2);
  }

  push(
    x: number, y: number, z: number,
    nx: number, ny: number, nz: number,
    cr: number, cg: number, cb: number,
    u: number, v: number, dw: number, dh: number,
    seed: number, floors: number, kind: number,
  ): void {
    const i = this.count++;
    if (i >= this.capacity) return;
    const i2 = i * 2;
    const i3 = i * 3;
    const i4 = i * 4;
    this.position[i3] = x;
    this.position[i3 + 1] = y;
    this.position[i3 + 2] = z;
    this.normal[i4] = Math.round(nx * 127);
    this.normal[i4 + 1] = Math.round(ny * 127);
    this.normal[i4 + 2] = Math.round(nz * 127);
    this.tint[i4] = Math.round(cr * 255);
    this.tint[i4 + 1] = Math.round(cg * 255);
    this.tint[i4 + 2] = Math.round(cb * 255);
    this.tint[i4 + 3] = 255;
    this.wall[i4] = packWall(u);
    this.wall[i4 + 1] = packWall(v);
    this.wall[i4 + 2] = packWall(dw);
    this.wall[i4 + 3] = packWall(dh);
    this.meta[i2] = Math.round(seed * 65535);
    this.meta[i2 + 1] = Math.min(16383, Math.max(0, Math.round(floors))) * 4 + kind;
  }

  toGeometry(): THREE.BufferGeometry {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.position, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(this.normal, 4, true));
    geo.setAttribute('aTint', new THREE.BufferAttribute(this.tint, 4, true));
    geo.setAttribute('aWall', new THREE.BufferAttribute(this.wall, 4));
    geo.setAttribute('aMeta', new THREE.BufferAttribute(this.meta, 2));
    geo.computeBoundingSphere();
    return geo;
  }
}

function packWall(metres: number): number {
  return Math.max(-32768, Math.min(32767, Math.round(metres / WALL_UNIT)));
}

/** Most buildings a scene shows with terraces, parapets, eaves and chimneys. */
export const FULL_DETAIL_BUILDING_BUDGET = 2400;

/**
 * Picks the buildings to draw in full detail: all of them in ordinary packs, and the ones
 * closest to lift stations when a pack has more than the budget. The rest keep their walls,
 * windows and snow roof. Before the lifts are known, a large pack starts with none.
 */
export function pickFullDetailBuildings(
  buildings: ReadonlyArray<Building>,
  zones: ReadonlyArray<ClearZone>,
  budget = FULL_DETAIL_BUILDING_BUDGET,
): Set<Building> {
  if (buildings.length <= budget) return new Set(buildings);
  if (zones.length === 0) return new Set();
  const ranked = buildings.map((b) => {
    const [x, z] = b.rings[0][0];
    let best = Infinity;
    for (const zone of zones) {
      const dx = x - zone.x;
      const dz = z - zone.z;
      const d = dx * dx + dz * dz;
      if (d < best) best = d;
    }
    return { b, best };
  });
  ranked.sort((a, b) => a.best - b.best);
  return new Set(ranked.slice(0, budget).map((r) => r.b));
}

function createBuildingMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    fog: true,
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog]),
    vertexShader: /* glsl */ `
      #include <fog_pars_vertex>
      // Packed by BuildingVertexWriter: aTint rgb; aWall = u, v, length, height in
      // WALL_UNIT metres; aMeta = seed * 65535, floors * 4 + kind.
      attribute vec4 aTint;
      attribute vec4 aWall;
      attribute vec2 aMeta;

      varying vec3 vColor;
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;
      varying vec2 vWallUV;
      varying vec2 vWallDim;
      varying vec3 vStyle;

      void main() {
        vColor = aTint.rgb;
        vWallUV = aWall.xy * ${WALL_UNIT};
        vWallDim = aWall.zw * ${WALL_UNIT};
        float floorCount = floor(aMeta.y * 0.25);
        vStyle = vec3(aMeta.x / 65535.0, floorCount, aMeta.y - floorCount * 4.0);

        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldPos = worldPos.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);

        vec4 mvPosition = viewMatrix * worldPos;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      #include <fog_pars_fragment>

      varying vec3 vColor;
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;
      varying vec2 vWallUV;
      varying vec2 vWallDim;
      varying vec3 vStyle;

      float bHash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }

      void main() {
        vec3 N = normalize(vWorldNormal);
        if (!gl_FrontFacing) N = -N;
        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 L = normalize(vec3(-0.55, 0.72, -0.42));

        float ndl = max(dot(N, L), 0.0);
        float hemi = 0.5 + 0.5 * N.y;
        vec3 skyAmb = mix(vec3(0.56, 0.65, 0.76), vec3(0.95, 0.98, 1.0), hemi);
        vec3 baseCol = vColor;
        float kind = vStyle.z;

        vec3 lit = baseCol * (skyAmb * 0.68 + vec3(1.0, 0.97, 0.92) * ndl * 0.60);

        if (kind > 0.5 && kind < 1.5) {
          // Windowed facade (real-world meter coordinates)
          float wallLen = vWallDim.x;
          float wallH = vWallDim.y;
          float bSeed = vStyle.x;
          float floors = max(1.0, vStyle.y);

          // Subtle vertical height AO (darker near base/plinth & under roof eave)
          float vNorm = clamp(vWallUV.y / max(wallH, 0.5), 0.0, 1.0);
          float wallAo = mix(0.84, 1.0, smoothstep(0.0, 0.22, vNorm)) * mix(1.0, 0.88, smoothstep(0.85, 1.0, vNorm));
          lit *= wallAo;

          // Subtle floor-slab horizontal shadow bands for multi-story buildings
          if (floors >= 2.0 && wallH >= 4.2) {
            float flH = wallH / floors;
            float flLocal = fract(vWallUV.y / flH);
            float slab = 1.0 - 0.14 * (1.0 - smoothstep(0.0, 0.07, flLocal));
            lit *= slab;
          }

          // Procedural window bays with corner/plinth/eave margins
          float camDist = length(vWorldPos - cameraPosition);
          float winFade = 1.0 - smoothstep(2600.0, 5200.0, camDist);
          float marginX = 0.55;
          float marginY = min(0.45, wallH * 0.14);

          if (winFade > 0.01 && wallLen > 2.2 && wallH > 1.8) {
            float usableW = max(0.0, wallLen - marginX * 2.0);
            float usableH = max(0.0, wallH - marginY * 2.0);
            float numCols = max(1.0, floor(usableW / 3.0));
            float numRows = max(1.0, min(floors, floor(usableH / 2.6 + 0.35)));
            float colW = usableW / numCols;
            float rowH = usableH / numRows;

            float wx = vWallUV.x - marginX;
            float wy = vWallUV.y - marginY;

            if (wx >= 0.0 && wx <= usableW && wy >= 0.0 && wy <= usableH) {
              float cIdx = floor(wx / colW);
              float rIdx = floor(wy / rowH);
              float lx = fract(wx / colW);
              float ly = fract(wy / rowH);

              // Crisp window sill & recessed frame proportions
              float winX = step(0.22, lx) * step(lx, 0.78);
              float winY = step(0.24, ly) * step(ly, 0.78);
              float inPane = winX * winY;

              float frameX = step(0.16, lx) * step(lx, 0.84);
              float frameY = step(0.18, ly) * step(ly, 0.83);
              float inFrame = frameX * frameY;

              float sill = step(0.14, lx) * step(lx, 0.86) * step(0.13, ly) * step(ly, 0.18);
              float rng = bHash(vec2(bSeed * 13.7 + cIdx * 3.1 + floor(vWorldPos.x * 0.05), rIdx * 7.3 + floor(vWorldPos.z * 0.05)));

              if (inPane > 0.5) {
                vec3 R = reflect(-V, N);
                float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.0);
                float skyGrad = smoothstep(-0.1, 0.55, R.y);
                vec3 envRefl = mix(vec3(0.10, 0.16, 0.25), vec3(0.68, 0.82, 0.96), skyGrad);
                float spec = pow(max(dot(R, L), 0.0), 42.0) * 0.55;

                vec3 glassCol;
                if (rng < 0.28) {
                  // Warm amber-lit alpine interior room
                  vec3 warm = mix(vec3(0.95, 0.72, 0.36), vec3(1.0, 0.86, 0.58), fract(rng * 11.3));
                  glassCol = mix(warm, envRefl, 0.22 + 0.25 * fresnel) + vec3(1.0, 0.96, 0.88) * spec * 0.4;
                } else {
                  glassCol = mix(vec3(0.10, 0.17, 0.26), envRefl, 0.36 + 0.52 * fresnel) + vec3(1.0, 0.98, 0.94) * spec;
                }
                // Subtle center mullion bar inside larger window
                if (colW > 2.2 && abs(lx - 0.5) < 0.025) {
                  glassCol = vec3(0.14, 0.17, 0.22);
                }
                lit = mix(lit, glassCol, winFade);
              } else if (inFrame > 0.5) {
                lit = mix(lit, vec3(0.13, 0.16, 0.20) * (skyAmb * 0.7 + ndl * 0.3), winFade * 0.9);
              } else if (sill > 0.5) {
                lit = mix(lit, vec3(0.28, 0.32, 0.37) * (skyAmb * 0.7 + ndl * 0.4), winFade * 0.85);
              }
            }
          }
        } else if (kind > 2.5) {
          // Architectural concrete retaining foundation podium with vertical joint/pilaster seams
          vec3 concBase = vec3(0.60, 0.64, 0.69);
          lit = concBase * (skyAmb * 0.68 + vec3(1.0, 0.97, 0.92) * ndl * 0.56);
          float seam = fract(vWallUV.x / 4.0);
          float jointLine = 1.0 - smoothstep(0.0, 0.04, min(seam, 1.0 - seam));
          float pilaster = smoothstep(0.04, 0.08, seam) * (1.0 - smoothstep(0.08, 0.12, seam));
          lit *= 1.0 - jointLine * 0.18 + pilaster * 0.06;
          // Subtle soft shadow cast by the overhanging terrace deck ledge
          float topDist = max(0.0, vWallDim.y - vWallUV.y);
          float deckShadow = mix(0.68, 1.0, smoothstep(0.0, 1.2, topDist));
          // Horizontal formwork band lines every 1.6m
          float hBand = fract(vWallUV.y / 1.6);
          float hLine = 1.0 - smoothstep(0.0, 0.05, hBand);
          lit *= deckShadow * (1.0 - hLine * 0.08);
        } else if (kind > 1.5) {
          // Brushed metal / dark slate fascia / roof trim / parapet cap
          vec3 R = reflect(-V, N);
          float spec = pow(max(dot(R, L), 0.0), 24.0) * 0.38;
          float skyRim = smoothstep(0.05, 0.75, R.y) * 0.08;
          lit += vec3(0.82, 0.89, 0.98) * (spec + skyRim);
        }

        gl_FragColor = vec4(lit, 1.0);
        #include <fog_fragment>
      }
    `,
  });
}

export function buildMergedBuildingsGeometry(
  buildings: Building[],
  sampler: Pick<TerrainHeightSampler, 'sampleHeight'>,
  fullDetail: ReadonlySet<Building>,
): THREE.BufferGeometry {
  const counter = new BuildingVertexWriter(0);
  emitBuildings(buildings, sampler, fullDetail, counter);
  const writer = new BuildingVertexWriter(counter.count);
  emitBuildings(buildings, sampler, fullDetail, writer);
  return writer.toGeometry();
}

function emitBuildings(
  buildings: Building[],
  sampler: Pick<TerrainHeightSampler, 'sampleHeight'>,
  fullDetail: ReadonlySet<Building>,
  out: BuildingVertexWriter,
): void {
  const skirt = 2.0;

  const pushVert = (
    x: number, y: number, z: number,
    nx: number, ny: number, nz: number,
    cr: number, cg: number, cb: number,
    u = 0, v = 0, dw = 1, dh = 1,
    seed = 0, floors = 1, kind = 0,
  ) => {
    out.push(x, y, z, nx, ny, nz, cr, cg, cb, u, v, dw, dh, seed, floors, kind);
  };

  const pushTri = (
    ax: number, ay: number, az: number,
    bx: number, by: number, bz: number,
    cx: number, cy: number, cz: number,
    col: readonly [number, number, number],
    seed: number,
    floors: number,
    kind: number,
    fixedN?: readonly [number, number, number],
  ) => {
    let nx: number;
    let ny: number;
    let nz: number;
    if (fixedN) {
      [nx, ny, nz] = fixedN;
      const ux = bx - ax, uy = by - ay, uz = bz - az;
      const vx = cx - ax, vy = cy - ay, vz = cz - az;
      const gx = uy * vz - uz * vy;
      const gy = uz * vx - ux * vz;
      const gz = ux * vy - uy * vx;
      if (gx * nx + gy * ny + gz * nz < 0) {
        pushVert(ax, ay, az, nx, ny, nz, col[0], col[1], col[2], 0, 0, 1, 1, seed, floors, kind);
        pushVert(cx, cy, cz, nx, ny, nz, col[0], col[1], col[2], 0, 0, 1, 1, seed, floors, kind);
        pushVert(bx, by, bz, nx, ny, nz, col[0], col[1], col[2], 0, 0, 1, 1, seed, floors, kind);
        return;
      }
    } else {
      const ux = bx - ax, uy = by - ay, uz = bz - az;
      const vx = cx - ax, vy = cy - ay, vz = cz - az;
      nx = uy * vz - uz * vy;
      ny = uz * vx - ux * vz;
      nz = ux * vy - uy * vx;
      const len = Math.hypot(nx, ny, nz) || 1;
      nx /= len; ny /= len; nz /= len;
    }
    pushVert(ax, ay, az, nx, ny, nz, col[0], col[1], col[2], 0, 0, 1, 1, seed, floors, kind);
    pushVert(bx, by, bz, nx, ny, nz, col[0], col[1], col[2], 0, 0, 1, 1, seed, floors, kind);
    pushVert(cx, cy, cz, nx, ny, nz, col[0], col[1], col[2], 0, 0, 1, 1, seed, floors, kind);
  };

  const pushQuad = (
    x0: number, y0: number, z0: number,
    x1: number, y1: number, z1: number,
    x2: number, y2: number, z2: number,
    x3: number, y3: number, z3: number,
    nx: number, ny: number, nz: number,
    col: readonly [number, number, number],
    seed: number,
    floors: number,
    kind: number,
    u0 = 0, v0 = 0, u1 = 0, v1 = 0,
    dw = 1, dh = 1,
  ) => {
    const ux = x1 - x0, uy = y1 - y0, uz = z1 - z0;
    const vx = x2 - x0, vy = y2 - y0, vz = z2 - z0;
    const gx = uy * vz - uz * vy;
    const gy = uz * vx - ux * vz;
    const gz = ux * vy - uy * vx;
    if (gx * nx + gy * ny + gz * nz < 0) {
      pushVert(x0, y0, z0, nx, ny, nz, col[0], col[1], col[2], u0, v0, dw, dh, seed, floors, kind);
      pushVert(x2, y2, z2, nx, ny, nz, col[0], col[1], col[2], u1, v1, dw, dh, seed, floors, kind);
      pushVert(x1, y1, z1, nx, ny, nz, col[0], col[1], col[2], u1, v0, dw, dh, seed, floors, kind);
      pushVert(x0, y0, z0, nx, ny, nz, col[0], col[1], col[2], u0, v0, dw, dh, seed, floors, kind);
      pushVert(x3, y3, z3, nx, ny, nz, col[0], col[1], col[2], u0, v1, dw, dh, seed, floors, kind);
      pushVert(x2, y2, z2, nx, ny, nz, col[0], col[1], col[2], u1, v1, dw, dh, seed, floors, kind);
    } else {
      pushVert(x0, y0, z0, nx, ny, nz, col[0], col[1], col[2], u0, v0, dw, dh, seed, floors, kind);
      pushVert(x1, y1, z1, nx, ny, nz, col[0], col[1], col[2], u1, v0, dw, dh, seed, floors, kind);
      pushVert(x2, y2, z2, nx, ny, nz, col[0], col[1], col[2], u1, v1, dw, dh, seed, floors, kind);
      pushVert(x0, y0, z0, nx, ny, nz, col[0], col[1], col[2], u0, v0, dw, dh, seed, floors, kind);
      pushVert(x2, y2, z2, nx, ny, nz, col[0], col[1], col[2], u1, v1, dw, dh, seed, floors, kind);
      pushVert(x3, y3, z3, nx, ny, nz, col[0], col[1], col[2], u0, v1, dw, dh, seed, floors, kind);
    }
  };

  const pushAxisBox = (
    cx: number, yBot: number, yTop: number, cz: number,
    hx: number, hz: number,
    dirX: number, dirZ: number,
    col: readonly [number, number, number],
    seed: number,
    floors: number,
    kind: number,
  ) => {
    const px = -dirZ;
    const pz = dirX;
    const c0: [number, number] = [cx - dirX * hx - px * hz, cz - dirZ * hx - pz * hz];
    const c1: [number, number] = [cx + dirX * hx - px * hz, cz + dirZ * hx - pz * hz];
    const c2: [number, number] = [cx + dirX * hx + px * hz, cz + dirZ * hx + pz * hz];
    const c3: [number, number] = [cx - dirX * hx + px * hz, cz - dirZ * hx + pz * hz];
    const corners = [c0, c1, c2, c3];
    for (let i = 0; i < 4; i++) {
      const a = corners[i];
      const b = corners[(i + 1) % 4];
      const ex = b[0] - a[0];
      const ez = b[1] - a[1];
      const elen = Math.hypot(ex, ez) || 1;
      pushQuad(
        a[0], yBot, a[1], b[0], yBot, b[1], b[0], yTop, b[1], a[0], yTop, a[1],
        ez / elen, 0, -ex / elen, col, seed, floors, kind,
      );
    }
    pushTri(c0[0], yTop, c0[1], c1[0], yTop, c1[1], c2[0], yTop, c2[1], BUILDING_SNOW_COL, seed, floors, 0, [0, 1, 0]);
    pushTri(c0[0], yTop, c0[1], c2[0], yTop, c2[1], c3[0], yTop, c3[1], BUILDING_SNOW_COL, seed, floors, 0, [0, 1, 0]);
  };

  for (const b of buildings) {
    const outer = b.rings[0];
    if (!outer || outer.length < 3) continue;

    const ring: Array<[number, number]> = [];
    for (let i = 0; i < outer.length; i++) {
      const [x, z] = outer[i];
      if (i === outer.length - 1 && Math.hypot(x - outer[0][0], z - outer[0][1]) < 0.05) {
        continue;
      }
      ring.push([x, z]);
    }
    if (ring.length < 3) continue;

    let minH = Infinity;
    let maxH = -Infinity;
    let cx = 0;
    let cz = 0;
    let area2 = 0;
    for (let i = 0; i < ring.length; i++) {
      const [x, z] = ring[i];
      const h = sampler.sampleHeight(x, z);
      if (h < minH) minH = h;
      if (h > maxH) maxH = h;
      cx += x;
      cz += z;
      const [nx, nz] = ring[(i + 1) % ring.length];
      area2 += x * nz - nx * z;
    }
    cx /= ring.length;
    cz /= ring.length;
    const area = Math.abs(area2) * 0.5;
    const windSign = area2 >= 0 ? 1 : -1;

    const baseY = minH - skirt;
    const deckY = maxH + 0.25;
    const roofY = deckY + Math.max(4.6, b.height);
    const floors =
      b.floors && b.floors > 0 ? b.floors : Math.max(1, Math.round((roofY - deckY) / 3.2));

    const seed = deterministicRand(cx * 0.17 + cz * 0.31 + ring.length * 7.13);
    const wallPaletteIdx =
      b.type === 'hotel'
        ? Math.floor(seed * 3) // cream, light stone, dark charcoal
        : Math.floor(seed * BUILDING_WALL_PALETTES.length);
    const wallCol = BUILDING_WALL_PALETTES[wallPaletteIdx];
    const trimCol = BUILDING_TRIM_PALETTE[Math.floor(deterministicRand(seed * 19.7) * BUILDING_TRIM_PALETTE.length)];

    // Pitched gable chalet roof for 4-corner low-rise buildings; parapet flat snow cap otherwise
    const canGable =
      ring.length === 4 &&
      b.rings.length === 1 &&
      floors <= 2 &&
      b.roof !== 'flat' &&
      b.type !== 'garage';

    // Build concrete retaining foundation podium (baseY..deckY) + level windowed walls (deckY..roofY)
    const foundH = Math.max(0.1, deckY - baseY);
    const wallH = Math.max(0.1, roofY - deckY);
    const detailed = fullDetail.has(b);
    for (let i = 0; i < ring.length; i++) {
      const [x0, z0] = ring[i];
      const [x1, z1] = ring[(i + 1) % ring.length];
      const dx = x1 - x0;
      const dz = z1 - z0;
      const len = Math.hypot(dx, dz);
      if (len < 0.05) continue;
      const nx = (windSign * dz) / len;
      const nz = (-windSign * dx) / len;

      if (!detailed) {
        // One wall quad from the ground up; windows still start at deckY (v = 0)
        pushQuad(
          x0, baseY, z0, x1, baseY, z1, x1, roofY, z1, x0, roofY, z0,
          nx, 0, nz, wallCol, seed, floors, 1,
          0, -foundH, len, wallH, len, wallH,
        );
        continue;
      }

      // Engineered concrete retaining foundation podium
      if (deckY > baseY + 0.05) {
        pushQuad(
          x0, baseY, z0, x1, baseY, z1, x1, deckY, z1, x0, deckY, z0,
          nx, 0, nz, BUILDING_PLINTH_COL, seed, floors, 3,
          0, 0, len, foundH, len, foundH,
        );
      }

      // Main architectural wall with real-world meter window UVs sitting cleanly on deckY
      pushQuad(
        x0, deckY, z0, x1, deckY, z1, x1, roofY, z1, x0, roofY, z0,
        nx, 0, nz, wallCol, seed, floors, 1,
        0, 0, len, wallH, len, wallH,
      );
    }

    // Projecting snow-topped terrace deck ledge for buildings on sloped ground
    if (detailed && maxH - minH >= 1.0) {
      const ledgeOut = 0.85;
      const ledgeBot = deckY - 0.38;
      const edgeNormals: Array<[number, number]> = [];
      for (let i = 0; i < ring.length; i++) {
        const [x0, z0] = ring[i];
        const [x1, z1] = ring[(i + 1) % ring.length];
        const dx = x1 - x0;
        const dz = z1 - z0;
        const len = Math.hypot(dx, dz) || 1;
        edgeNormals.push([(windSign * dz) / len, (-windSign * dx) / len]);
      }

      const outerDeck: Array<[number, number]> = [];
      for (let i = 0; i < ring.length; i++) {
        const nPrev = edgeNormals[(i + ring.length - 1) % ring.length];
        const nCurr = edgeNormals[i];
        let mx = nPrev[0] + nCurr[0];
        let mz = nPrev[1] + nCurr[1];
        const mLen = Math.hypot(mx, mz);
        if (mLen < 1e-3) {
          outerDeck.push([ring[i][0] + nCurr[0] * ledgeOut, ring[i][1] + nCurr[1] * ledgeOut]);
        } else {
          mx /= mLen;
          mz /= mLen;
          const dot = Math.max(0.45, mx * nCurr[0] + mz * nCurr[1]);
          const dist = Math.min(ledgeOut * 1.8, ledgeOut / dot);
          outerDeck.push([ring[i][0] + mx * dist, ring[i][1] + mz * dist]);
        }
      }

      for (let i = 0; i < ring.length; i++) {
        const j = (i + 1) % ring.length;
        const [ix0, iz0] = ring[i];
        const [ix1, iz1] = ring[j];
        const [ox0, oz0] = outerDeck[i];
        const [ox1, oz1] = outerDeck[j];
        const [enx, enz] = edgeNormals[i];
        // Outer fascia edge
        pushQuad(
          ox0, ledgeBot, oz0, ox1, ledgeBot, oz1, ox1, deckY, oz1, ox0, deckY, oz0,
          enx, 0, enz, trimCol, seed, floors, 2,
        );
        // Underside soffit
        pushQuad(
          ix0, ledgeBot, iz0, ix1, ledgeBot, iz1, ox1, ledgeBot, oz1, ox0, ledgeBot, oz0,
          0, -1, 0, trimCol, seed, floors, 2,
        );
        // Snow-white terrace deck top strip
        pushQuad(
          ix0, deckY, iz0, ix1, deckY, iz1, ox1, deckY, oz1, ox0, deckY, oz0,
          0, 1, 0, BUILDING_SNOW_COL, seed, floors, 0,
        );
      }
    }

    if (canGable) {
      const len01 = Math.hypot(ring[1][0] - ring[0][0], ring[1][1] - ring[0][1]);
      const len12 = Math.hypot(ring[2][0] - ring[1][0], ring[2][1] - ring[1][1]);
      const [p0, p1, p2, p3] =
        len01 < len12 ? [ring[0], ring[1], ring[2], ring[3]] : [ring[1], ring[2], ring[3], ring[0]];
      const shortSide = Math.min(len01, len12);
      const ridgeH = Math.min(3.8, Math.max(1.25, shortSide * 0.34));
      const m0x = (p0[0] + p1[0]) * 0.5;
      const m0z = (p0[1] + p1[1]) * 0.5;
      const m1x = (p2[0] + p3[0]) * 0.5;
      const m1z = (p2[1] + p3[1]) * 0.5;
      const ridgeY = roofY + ridgeH;

      // Local gable axes: L along ridge (m0->m1), W across eaves (p0->p1)
      const rDx = m1x - m0x;
      const rDz = m1z - m0z;
      const rLen = Math.hypot(rDx, rDz) || 1;
      const lx = rDx / rLen;
      const lz = rDz / rLen;
      const wDx = p1[0] - p0[0];
      const wDz = p1[1] - p0[1];
      const wLen = Math.hypot(wDx, wDz) || 1;
      const wx = wDx / wLen;
      const wz = wDz / wLen;

      const oh = 0.65; // overhanging eaves
      const dropY = ridgeH * (oh / Math.max(1.0, wLen * 0.5));
      const e0: [number, number] = [p0[0] - lx * oh - wx * oh, p0[1] - lz * oh - wz * oh];
      const e1: [number, number] = [p1[0] - lx * oh + wx * oh, p1[1] - lz * oh + wz * oh];
      const e2: [number, number] = [p2[0] + lx * oh + wx * oh, p2[1] + lz * oh + wz * oh];
      const e3: [number, number] = [p3[0] + lx * oh - wx * oh, p3[1] + lz * oh - wz * oh];
      const rm0: [number, number] = [m0x - lx * oh, m0z - lz * oh];
      const rm1: [number, number] = [m1x + lx * oh, m1z + lz * oh];
      const eaveY = roofY - dropY * 0.65;
      const fasciaH = 0.28;

      // Snow-capped overhanging gable roof planes
      pushTri(e0[0], eaveY, e0[1], e3[0], eaveY, e3[1], rm1[0], ridgeY, rm1[1], BUILDING_SNOW_COL, seed, floors, 0);
      pushTri(e0[0], eaveY, e0[1], rm1[0], ridgeY, rm1[1], rm0[0], ridgeY, rm0[1], BUILDING_SNOW_COL, seed, floors, 0);
      pushTri(e1[0], eaveY, e1[1], rm0[0], ridgeY, rm0[1], rm1[0], ridgeY, rm1[1], BUILDING_SNOW_COL, seed, floors, 0);
      pushTri(e1[0], eaveY, e1[1], rm1[0], ridgeY, rm1[1], e2[0], eaveY, e2[1], BUILDING_SNOW_COL, seed, floors, 0);

      // Gable end triangles in wall palette
      pushTri(p0[0], roofY, p0[1], m0x, ridgeY, m0z, p1[0], roofY, p1[1], wallCol, seed, floors, 0, [-lx, 0, -lz]);
      pushTri(p2[0], roofY, p2[1], m1x, ridgeY, m1z, p3[0], roofY, p3[1], wallCol, seed, floors, 0, [lx, 0, lz]);
      if (!detailed) continue;

      // Dark slate/timber eaves fascia trim along long edges
      pushQuad(e0[0], eaveY - fasciaH, e0[1], e3[0], eaveY - fasciaH, e3[1], e3[0], eaveY, e3[1], e0[0], eaveY, e0[1], -wx, 0, -wz, trimCol, seed, floors, 2);
      pushQuad(e1[0], eaveY - fasciaH, e1[1], e2[0], eaveY - fasciaH, e2[1], e2[0], eaveY, e2[1], e1[0], eaveY, e1[1], wx, 0, wz, trimCol, seed, floors, 2);

      // Dark metal ridge beam cap
      const ridgeCap = 0.22;
      pushAxisBox((rm0[0] + rm1[0]) * 0.5, ridgeY - 0.04, ridgeY + 0.16, (rm0[1] + rm1[1]) * 0.5, rLen * 0.5 + oh, ridgeCap, lx, lz, trimCol, seed, floors, 2);

      // Deterministic rooftop chimney on ~45% of chalets
      if (deterministicRand(seed * 31.7 + 3.1) < 0.45 && shortSide >= 4.5) {
        const chOffL = (deterministicRand(seed * 13.3) - 0.5) * rLen * 0.4;
        const chOffW = (deterministicRand(seed * 7.9) > 0.5 ? 1 : -1) * wLen * 0.2;
        const chX = cx + lx * chOffL + wx * chOffW;
        const chZ = cz + lz * chOffL + wz * chOffW;
        const chTop = ridgeY + 1.15;
        pushAxisBox(chX, roofY, chTop, chZ, 0.42, 0.42, lx, lz, BUILDING_CHIMNEY_COL, seed, floors, 0);
        pushAxisBox(chX, chTop, chTop + 0.16, chZ, 0.52, 0.52, lx, lz, trimCol, seed, floors, 2);
      }
    } else {
      // Flat snow-capped roof framed by dark slate perimeter parapet & cornice fascia
      try {
        const contour = ring.map(([x, z]) => new THREE.Vector2(x, z));
        const tris = THREE.ShapeUtils.triangulateShape(contour, []);
        for (const [i0, i1, i2] of tris) {
          const [x0, z0] = ring[i0];
          const [x1, z1] = ring[i1];
          const [x2, z2] = ring[i2];
          const crossY = (z1 - z0) * (x2 - x0) - (x1 - x0) * (z2 - z0);
          if (crossY >= 0) {
            pushTri(x0, roofY, z0, x1, roofY, z1, x2, roofY, z2, BUILDING_SNOW_COL, seed, floors, 0, [0, 1, 0]);
          } else {
            pushTri(x0, roofY, z0, x2, roofY, z2, x1, roofY, z1, BUILDING_SNOW_COL, seed, floors, 0, [0, 1, 0]);
          }
        }
      } catch {
        // Skip degenerate roof cap
      }
      if (!detailed) continue;

      const paraBot = roofY - 0.40;
      const paraTop = roofY + 0.45;
      const capW = 0.28;
      for (let i = 0; i < ring.length; i++) {
        const [x0, z0] = ring[i];
        const [x1, z1] = ring[(i + 1) % ring.length];
        const dx = x1 - x0;
        const dz = z1 - z0;
        const len = Math.hypot(dx, dz);
        if (len < 0.05) continue;
        const nx = (windSign * dz) / len;
        const nz = (-windSign * dx) / len;
        // Outer parapet fascia
        pushQuad(x0, paraBot, z0, x1, paraBot, z1, x1, paraTop, z1, x0, paraTop, z0, nx, 0, nz, trimCol, seed, floors, 2);
        // Inner parapet face
        pushQuad(x0 - nx * capW, roofY, z0 - nz * capW, x1 - nx * capW, roofY, z1 - nz * capW, x1 - nx * capW, paraTop, z1 - nz * capW, x0 - nx * capW, paraTop, z0 - nz * capW, -nx, 0, -nz, trimCol, seed, floors, 2);
        // Top coping cap
        pushQuad(x0, paraTop, z0, x1, paraTop, z1, x1 - nx * capW, paraTop, z1 - nz * capW, x0 - nx * capW, paraTop, z0 - nz * capW, 0, 1, 0, trimCol, seed, floors, 2);
      }

      // Mechanical penthouse / elevator bulkhead on larger or taller buildings
      if (area > 180 || floors >= 3) {
        const e0x = ring[1][0] - ring[0][0];
        const e0z = ring[1][1] - ring[0][1];
        const e0Len = Math.hypot(e0x, e0z) || 1;
        const dx = e0x / e0Len;
        const dz = e0z / e0Len;
        const phHalf = Math.min(3.4, Math.max(1.5, Math.sqrt(area) * 0.14));
        const phH = Math.min(3.0, Math.max(1.8, floors * 0.65));
        pushAxisBox(cx, roofY, roofY + phH, cz, phHalf, phHalf * 0.78, dx, dz, trimCol, seed, 1, 2);
        pushAxisBox(cx, roofY + phH, roofY + phH + 0.16, cz, phHalf + 0.18, phHalf * 0.78 + 0.18, dx, dz, BUILDING_SNOW_COL, seed, 1, 0);
      }
    }
  }
}

/**
 * Single vertical quad anchored at base y = 0..1, x ∈ [-0.5, 0.5], CCW facing +Z
 * for view-space camera-facing tree billboards (matching the legacy UI behavior).
 */
function buildBillboardQuadGeometry(): THREE.BufferGeometry {
  const positions = new Float32Array([
    -0.5, 0, 0,   0.5, 0, 0,   0.5, 1, 0,
    -0.5, 0, 0,   0.5, 1, 0,  -0.5, 1, 0,
  ]);
  const uvs = new Float32Array([
    0, 0,  1, 0,  1, 1,
    0, 0,  1, 1,  0, 1,
  ]);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.computeBoundingSphere();
  return geo;
}

// Custom 2048x2048 4x4 winter tree atlas (public/textures/trees_winter_atlas.webp)
// flipY=true -> glRow=3 top (image row 0), glRow=0 bottom (image row 3)
const CONIFER_CELLS: ReadonlyArray<readonly [number, number]> = [
  [0, 3], [1, 3], [2, 3], [3, 3],
];
const BIRCH_CELLS: ReadonlyArray<readonly [number, number]> = [
  [0, 2], [1, 2], [2, 2], [3, 2],
];
const BROADLEAF_A_CELLS: ReadonlyArray<readonly [number, number]> = [
  [0, 1], [1, 1], [2, 1], [3, 1],
];
const BROADLEAF_B_CELLS: ReadonlyArray<readonly [number, number]> = [
  [0, 0], [1, 0], [2, 0], [3, 0],
];

const OVERLAY_SIZE = 512;
/** Trees per side of a forest chunk; finer grids get more chunks, so detail still fades nearby. */
const CHUNK_CELLS = 64;
const DESKTOP_TREE_BUDGET = 260000;
const MOBILE_TREE_BUDGET = 95000;
const MOBILE_FAR_CUTOFF = 5500;
/**
 * Step and half width of the forest grid. Packs place the first and last cell on the terrain's
 * edges, but older ones store the step rounded to whole metres, which moved Paradiski's trees up
 * to 256 m towards the centre. So the terrain decides, unless the grid clearly covers another area.
 */
export function forestGridLayout(
  size: number,
  storedSpacing: number,
  terrainHalfSpan: number,
): { spacing: number; halfSpan: number } {
  const storedHalfSpan = size * storedSpacing * 0.5;
  if (Math.abs(storedHalfSpan - terrainHalfSpan) > terrainHalfSpan * 0.2) {
    return { spacing: storedSpacing, halfSpan: storedHalfSpan };
  }
  return { spacing: (2 * terrainHalfSpan) / (size - 1), halfSpan: terrainHalfSpan };
}

/** Half the distance over which the ground under a tree is measured, about half a crown. */
const TREE_GROUND_STEP = 6;

/** Upward unit normal of the ground at a tree, as signed bytes. */
export function packGroundNormal(
  sampler: Pick<TerrainHeightSampler, 'sampleDrawnHeight'>,
  x: number,
  z: number,
  out: Int8Array,
  offset: number,
): void {
  const d = TREE_GROUND_STEP;
  const nx = (sampler.sampleDrawnHeight(x - d, z) - sampler.sampleDrawnHeight(x + d, z)) / (2 * d);
  const nz = (sampler.sampleDrawnHeight(x, z - d) - sampler.sampleDrawnHeight(x, z + d)) / (2 * d);
  const scale = 127 / Math.hypot(nx, 1, nz);
  out[offset] = Math.round(nx * scale);
  out[offset + 1] = Math.round(scale);
  out[offset + 2] = Math.round(nz * scale);
  out[offset + 3] = 0;
}

const CONTACT_AO_MAX_DIST = 850;
const MAX_NEAR_SHADOWS = 40000;
const LOD_FADE_DURATION_SEC = 0.6;

function boxBlurChannel(
  src: Uint8Array,
  tmp: Uint8Array,
  size: number,
  stride: number,
  offset: number,
): void {
  for (let y = 0; y < size; y++) {
    const rowBase = y * size;
    for (let x = 0; x < size; x++) {
      const x0 = x > 0 ? x - 1 : 0;
      const x1 = x + 1 < size ? x + 1 : size - 1;
      const sum =
        src[(rowBase + x0) * stride + offset] +
        src[(rowBase + x) * stride + offset] +
        src[(rowBase + x1) * stride + offset];
      tmp[rowBase + x] = ((sum + 1) / 3) | 0;
    }
  }
  for (let y = 0; y < size; y++) {
    const y0 = y > 0 ? y - 1 : 0;
    const y1 = y + 1 < size ? y + 1 : size - 1;
    for (let x = 0; x < size; x++) {
      const sum = tmp[y0 * size + x] + tmp[y * size + x] + tmp[y1 * size + x];
      src[(y * size + x) * stride + offset] = ((sum + 1) / 3) | 0;
    }
  }
}

function buildForestOverlayBuffer(
  out: Uint8Array,
  blurTmp: Uint8Array,
  grove: Uint8Array,
  winterKind: Uint8Array,
  winterIntensity: Uint8Array,
  gridSize: number,
  patchSize: number,
  halfSpan: number,
  buildings: Building[],
): void {
  const scale = gridSize / OVERLAY_SIZE;
  const patchStep = gridSize / patchSize;
  const inv2HalfSpan = 1 / (2 * halfSpan);

  for (let oy = 0; oy < OVERLAY_SIZE; oy++) {
    const rStart = Math.floor(oy * scale);
    const rEnd = Math.min(gridSize, Math.floor((oy + 1) * scale));
    for (let ox = 0; ox < OVERLAY_SIZE; ox++) {
      const cStart = Math.floor(ox * scale);
      const cEnd = Math.min(gridSize, Math.floor((ox + 1) * scale));

      let cellCount = 0;
      let forestWeightSum = 0;
      let treeCount = 0;
      let coniferCount = 0;
      let winterSum = 0;
      let winterCount = 0;

      for (let r = rStart; r < rEnd; r++) {
        const rowOff = r * gridSize;
        for (let c = cStart; c < cEnd; c++) {
          cellCount++;
          const idx = rowOff + c;
          const val = grove[idx];
          if (val !== 0) {
            const h = val & 0x3f;
            if (h >= 2) {
              treeCount++;
              forestWeightSum += Math.min(1, h / 16);
              const species = (val >> 6) & 0x03;
              if (species === 3) coniferCount++;
            }
          }
          const patch = Math.floor(r / patchStep) * patchSize + Math.floor(c / patchStep);
          const wk = winterKind[patch];
          if (wk >= 1 && wk <= 4) {
            winterSum += winterIntensity[patch];
            winterCount++;
          }
        }
      }

      const density = cellCount > 0 ? Math.min(1, forestWeightSum / cellCount) : 0;
      const coniferRatio = treeCount > 0 ? coniferCount / treeCount : 0;
      const winterCover = winterCount > 0 ? winterSum / (winterCount * 255) : 0;
      const standShade = Math.min(1, density * 0.55);

      const p = (oy * OVERLAY_SIZE + ox) * 4;
      out[p] = Math.round(density * 255);
      out[p + 1] = Math.round(coniferRatio * 255);
      out[p + 2] = Math.round(winterCover * 255);
      out[p + 3] = Math.round(standShade * 255);
    }
  }

  const halo = 5.0;
  for (const b of buildings) {
    const outer = b.rings[0];
    if (!outer || outer.length < 3) continue;
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (const [x, z] of outer) {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (z < minZ) minZ = z;
      if (z > maxZ) maxZ = z;
    }
    const px0 = Math.max(0, Math.floor((minX - halo + halfSpan) * inv2HalfSpan * OVERLAY_SIZE));
    const px1 = Math.min(
      OVERLAY_SIZE - 1,
      Math.ceil((maxX + halo + halfSpan) * inv2HalfSpan * OVERLAY_SIZE),
    );
    const py0 = Math.max(0, Math.floor((minZ - halo + halfSpan) * inv2HalfSpan * OVERLAY_SIZE));
    const py1 = Math.min(
      OVERLAY_SIZE - 1,
      Math.ceil((maxZ + halo + halfSpan) * inv2HalfSpan * OVERLAY_SIZE),
    );
    if (px1 < px0 || py1 < py0) continue;

    for (let py = py0; py <= py1; py++) {
      for (let px = px0; px <= px1; px++) {
        const idxA = (py * OVERLAY_SIZE + px) * 4 + 3;
        if (out[idxA] < 200) out[idxA] = 200;
      }
    }
  }

  boxBlurChannel(out, blurTmp, OVERLAY_SIZE, 4, 0);
  boxBlurChannel(out, blurTmp, OVERLAY_SIZE, 4, 3);
}

interface TreeStyle {
  cellCol: number;
  cellRow: number;
  tintR: number;
  tintG: number;
  tintB: number;
  w: number;
  h: number;
  rot: number;
}

function evalTreeStyle(
  r: number,
  c: number,
  val: number,
  wk: number,
  wi: number,
  wMultBase: number,
): TreeStyle {
  const heightM = val & 0x3f;
  const species = (val >> 6) & 0x03;
  const seed = r * 4099 + c * 131 + val;

  let pool: ReadonlyArray<readonly [number, number]>;
  let widthRatio = 0.82;
  const baseTint = 0.94 + deterministicRand(seed + 83) * 0.14;
  let tintR = baseTint;
  let tintG = baseTint;
  let tintB = baseTint;
  let hScale = 1.0 + deterministicRand(seed + 41) * 0.28;
  let wMult = wMultBase;

  if (species === 3) {
    pool = CONIFER_CELLS;
    widthRatio = 0.78;
    tintR *= 0.95;
    tintG *= 0.99;
    tintB *= 1.04;
  } else if (species === 2) {
    pool = BIRCH_CELLS;
    widthRatio = 0.80;
    tintR *= 0.96;
    tintG *= 1.0;
    tintB *= 1.04;
  } else if (species === 1) {
    pool = BROADLEAF_B_CELLS;
    widthRatio = 0.78;
    tintR *= 0.96;
    tintG *= 0.99;
    tintB *= 1.05;
  } else {
    pool = BROADLEAF_A_CELLS;
    widthRatio = 0.86;
    tintR *= 0.96;
    tintG *= 0.99;
    tintB *= 1.04;
  }

  if (wk >= 1 && wk <= 4) {
    const frost = 1.0 + 0.14 * wi;
    tintR *= frost;
    tintG *= frost;
    tintB *= frost;
    if ((species === 0 || species === 1) && deterministicRand(seed + 101) < 0.35 * wi) {
      pool = species === 1
        ? BROADLEAF_B_CELLS
        : deterministicRand(seed + 103) < 0.5
          ? BIRCH_CELLS
          : BROADLEAF_B_CELLS;
    }
  } else if (wk >= 5 && wk <= 6) {
    hScale *= 1.0 - 0.18 * wi;
    wMult *= 1.08;
    if (species !== 3) {
      pool = deterministicRand(seed + 107) < 0.5 ? BIRCH_CELLS : BROADLEAF_B_CELLS;
    }
    tintR *= 1.06 + 0.10 * wi;
    tintG *= 1.09 + 0.10 * wi;
    tintB *= 1.14 + 0.10 * wi;
  }

  const pick = Math.floor(deterministicRand(seed + 29) * pool.length);
  const [cellCol, cellRow] = pool[pick];
  const h = Math.max(5.5, heightM * hScale);
  const w = h * widthRatio * (0.9 + deterministicRand(seed + 53) * 0.22) * wMult;
  const rot = deterministicRand(seed + 67) * Math.PI * 2;
  return { cellCol, cellRow, tintR, tintG, tintB, w, h, rot };
}

interface ForestChunk {
  id: number;
  r0: number;
  r1: number;
  c0: number;
  c1: number;
  box: THREE.Box3;
  built: boolean;
  empty: boolean;
  n25: number;
  n50: number;
  n100: number;
  geo: THREE.InstancedBufferGeometry | null;
  mesh: THREE.Mesh | null;
  posH: Float32Array | null;
  widths: Float32Array | null;
  normals: Int8Array | null;
  currentLod: number;
}

function createTreeShaderMaterial(
  atlasTex: THREE.Texture,
  uTreeDim: { value: number },
  uHalfSpan: { value: number },
  topoUniforms?: Record<string, THREE.IUniform>,
): THREE.ShaderMaterial {
  const hasTopo = Boolean(topoUniforms);
  const uniforms: Record<string, THREE.IUniform> = THREE.UniformsUtils.merge([
    THREE.UniformsLib.fog,
  ]);
  // Assign live shared uniform references after merge so updates propagate without cloning
  Object.assign(
    uniforms,
    {
      uMap: { value: atlasTex },
      uTreeDim,
      uHalfSpan,
      uChunkLod: { value: 2.0 },
    },
    topoUniforms ?? {},
  );
  return new THREE.ShaderMaterial({
    side: THREE.FrontSide,
    fog: true,
    transparent: false,
    uniforms,
    vertexShader: /* glsl */ `
      #include <fog_pars_vertex>
      uniform float uChunkLod;
      attribute vec4 aTreePosH;
      attribute vec4 aTreeMeta;
      attribute vec3 aTreeTint;
      attribute vec4 aTreeNormal;

      varying vec2 vUv;
      varying vec2 vAtlasCell;
      varying vec3 vTint;
      varying float vLocalY;
      varying vec2 vTreeXZ;
      varying vec3 vTreeWorldPos;
      varying float vTreeRelY;
      varying float vLodFade;

      void main() {
        float w = aTreeMeta.x;
        float h = aTreePosH.w;
        float tier = aTreeMeta.w;
        float rawFade = tier < 0.5 ? 1.0 : clamp(uChunkLod - (tier - 1.0), 0.0, 1.0);
        float stagger = fract(aTreeMeta.y * 7.31) * 0.55;
        float lodFade = tier < 0.5 ? 1.0 : smoothstep(stagger, stagger + 0.45, rawFade);
        float lodScale = mix(0.15, 1.0, lodFade);
        float flipX = step(3.14159265, aTreeMeta.y);
        float relY = (position.y - 0.03) * h * lodScale;
        vec4 worldRoot = modelMatrix * vec4(aTreePosH.xyz, 1.0);
        vec4 mvPosition = viewMatrix * worldRoot;
        vec3 offset = vec3(position.x * w * lodScale, relY, 0.0);
        mvPosition.xyz += offset;
        gl_Position = projectionMatrix * mvPosition;

        // The picture faces the camera, so on a slope part of it lies under the snow and would be
        // cut off. Keep it where it is on screen, but give each corner the depth of the point on
        // its line of sight that is clear of the slope. Slopes that face away stay hidden.
        float eyeDist = length(mvPosition.xyz);
        vec3 groundNormal = normalize(mat3(viewMatrix) * aTreeNormal.xyz);
        float facing = -dot(groundNormal, mvPosition.xyz) / eyeDist;
        float buried = 1.0 + 0.1 * h - dot(groundNormal, offset);
        float pull = clamp(buried / max(facing, 0.1), 0.0, min(1.5 * max(w, h), 0.5 * eyeDist));
        pull *= smoothstep(0.0, 0.1, facing);
        vec4 clearPos = projectionMatrix * vec4(mvPosition.xyz * (1.0 - pull / eyeDist), 1.0);
        gl_Position.z = clearPos.z / clearPos.w * gl_Position.w;

        float cellIdx = floor(aTreeMeta.z + 0.5);
        vUv = vec2(mix(uv.x, 1.0 - uv.x, flipX), uv.y);
        vAtlasCell = vec2(mod(cellIdx, 4.0), floor(cellIdx * 0.25));
        vTint = aTreeTint * (255.0 / 128.0);
        vLocalY = position.y;
        vTreeXZ = worldRoot.xz;
        vTreeWorldPos = worldRoot.xyz;
        vTreeRelY = relY;
        vLodFade = lodFade;
        #include <fog_vertex>
      }
    `,
    fragmentShader:
      (hasTopo ? TOPO_FRAG_FUNCTIONS : '') +
      /* glsl */ `
      #include <fog_pars_fragment>
      uniform sampler2D uMap;
      uniform float uTreeDim;
      uniform float uHalfSpan;

      varying vec2 vUv;
      varying vec2 vAtlasCell;
      varying vec3 vTint;
      varying float vLocalY;
      varying vec2 vTreeXZ;
      varying vec3 vTreeWorldPos;
      varying float vTreeRelY;
      varying float vLodFade;

      float bayer2(vec2 a) {
        return fract(dot(a, vec2(0.5, a.y * 0.75)));
      }
      float bayer4(vec2 p) {
        vec2 p4 = mod(floor(p), 4.0);
        return bayer2(floor(p4 * 0.5)) * 0.25 + bayer2(mod(p4, 2.0)) + 0.03125;
      }

      void main() {
        if (vLodFade <= 0.001) discard;
        if (vLodFade < 0.999 && vLodFade < bayer4(gl_FragCoord.xy)) discard;
        vec2 atlasUv = (vAtlasCell + vUv * 0.98 + 0.01) * 0.25;
        vec4 tex = texture2D(uMap, atlasUv);
        float edgeDist = uHalfSpan - max(abs(vTreeXZ.x), abs(vTreeXZ.y));
        float fwEdge = clamp(uHalfSpan * 0.18, 320.0, 900.0);
        float eNoise = (sin(vTreeXZ.x * 0.0043 + vTreeXZ.y * 0.0031) + cos(vTreeXZ.x * 0.0027 - vTreeXZ.y * 0.0051)) * 0.5;
        float edgeFade = smoothstep(0.0, fwEdge * 0.55, edgeDist + eNoise * fwEdge * 0.22);
        float alphaMask = tex.a * mix(0.45, 1.0, edgeFade);
        if (alphaMask < 0.28) discard;
        vec3 col = tex.rgb * vTint * mix(0.92, 1.10, vLocalY);
        ${hasTopo ? 'col = applyTreeTopoOverlay(col, vTreeWorldPos, vTreeRelY);' : ''}
        float outAlpha = uTreeDim < 0.99 ? alphaMask * uTreeDim : 1.0;
        gl_FragColor = vec4(col, outAlpha);
        #include <fog_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

export async function createStructuresAndForestRig(
  packBaseUrl: string,
  sampler: TerrainHeightSampler,
  labelLayer: HTMLElement,
  topoUniforms?: Record<string, THREE.IUniform>,
): Promise<StructuresAndForestRig> {
  const texLoader = new THREE.TextureLoader();
  const fetchJson = async <T>(url: string): Promise<T> => {
    const r = await fetch(url);
    if (!r.ok) throw new Error(`Failed to fetch ${url}: HTTP ${r.status}`);
    return r.json() as Promise<T>;
  };
  const fetchArrayBuffer = async (url: string): Promise<ArrayBuffer> => {
    const r = await fetch(url);
    if (!r.ok) throw new Error(`Failed to fetch ${url}: HTTP ${r.status}`);
    return r.arrayBuffer();
  };

  const [buildings, vegMeta, groveBuf, atlasTex, landmarks, pois] = await Promise.all([
    fetchJson<Building[]>(`${packBaseUrl}/buildings.json`),
    fetchJson<VegetationMeta>(`${packBaseUrl}/vegetation.json`),
    fetchArrayBuffer(`${packBaseUrl}/grove.bin`),
    texLoader
      .loadAsync(`${import.meta.env.BASE_URL}textures/trees_winter_atlas.webp`)
      .catch(() => texLoader.loadAsync(`${packBaseUrl}/birch.webp`)),
    fetchJson<Landmark[]>(`${packBaseUrl}/landmarks.json`),
    fetchJson<Poi[]>(`${packBaseUrl}/pois.json`),
  ]);

  const winterBuf = vegMeta.patches
    ? await fetchArrayBuffer(`${packBaseUrl}/${vegMeta.patches}`).catch(() => new ArrayBuffer(0))
    : new ArrayBuffer(0);

  const disposables: Array<{ dispose(): void }> = [];

  const gridSize = vegMeta.size;
  const { spacing, halfSpan: forestHalfSpan } = forestGridLayout(
    gridSize,
    vegMeta.spacing,
    sampler.near.maxX,
  );
  const treeline = vegMeta.treelineMetres;
  const patchSize = vegMeta.patchSize ?? gridSize;
  const patchStep = gridSize / patchSize;
  const patchCount = patchSize * patchSize;

  const bldFwEdge = Math.min(900, Math.max(320, forestHalfSpan * 0.18));
  const bldEdgeCutoff = Math.min(136, forestHalfSpan * 0.04) + bldFwEdge * 0.12;
  const activeBuildings = buildings.filter((b) => {
    const ring = b.rings?.[0];
    if (!ring || ring.length < 3) return false;
    let sx = 0;
    let sz = 0;
    for (const [bx, bz] of ring) {
      sx += bx;
      sz += bz;
    }
    const cx = sx / ring.length;
    const cz = sz / ring.length;
    const edgeDist = forestHalfSpan - Math.max(Math.abs(cx), Math.abs(cz));
    const eNoise = (Math.sin(cx * 0.0043 + cz * 0.0031) + Math.cos(cx * 0.0027 - cz * 0.0051)) * 0.5;
    return edgeDist + eNoise * bldFwEdge * 0.16 > bldEdgeCutoff;
  });

  // 1. Buildings (high-detail alpine architecture with procedural windows & fog)
  const buildingsGroup = new THREE.Group();
  buildingsGroup.name = 'buildings';
  let bldGeo = buildMergedBuildingsGeometry(
    activeBuildings,
    sampler,
    pickFullDetailBuildings(activeBuildings, []),
  );
  const bldMat = createBuildingMaterial();
  const bldMesh = new THREE.Mesh(bldGeo, bldMat);
  bldMesh.name = 'buildings_merged';
  buildingsGroup.add(bldMesh);
  disposables.push(bldMat);

  // 2. Forest data decoding (exact bitmask: species = val >> 6, heightM = val & 0x3f)
  atlasTex.colorSpace = THREE.SRGBColorSpace;
  atlasTex.anisotropy = 4;
  atlasTex.wrapS = THREE.ClampToEdgeWrapping;
  atlasTex.wrapT = THREE.ClampToEdgeWrapping;
  disposables.push(atlasTex);

  const treesGroup = new THREE.Group();
  treesGroup.name = 'trees';

  const groveOriginal = new Uint8Array(groveBuf);
  const groveWorking = new Uint8Array(groveOriginal);

  const winterKind = new Uint8Array(patchCount);
  const winterIntensity = new Uint8Array(patchCount);
  if (winterBuf.byteLength >= 4) {
    const wpU32 = new Uint32Array(winterBuf, 0, Math.floor(winterBuf.byteLength / 4));
    for (let i = 0; i < wpU32.length; i++) {
      const entry = wpU32[i];
      const cellIdx = entry & 0xfffff;
      if (cellIdx < patchCount) {
        winterKind[cellIdx] = ((entry >>> 20) & 0x0f) + 1;
        winterIntensity[cellIdx] = (entry >>> 24) & 0xff;
      }
    }
  }

  // StandShade + building blockShade texture (512x512 RGBA, flipY=false)
  const overlayData = new Uint8Array(OVERLAY_SIZE * OVERLAY_SIZE * 4);
  const blurTmp = new Uint8Array(OVERLAY_SIZE * OVERLAY_SIZE);
  buildForestOverlayBuffer(
    overlayData,
    blurTmp,
    groveWorking,
    winterKind,
    winterIntensity,
    gridSize,
    patchSize,
    forestHalfSpan,
    activeBuildings,
  );
  const forestOverlayTexture = new THREE.DataTexture(
    overlayData,
    OVERLAY_SIZE,
    OVERLAY_SIZE,
    THREE.RGBAFormat,
  );
  forestOverlayTexture.flipY = false;
  forestOverlayTexture.magFilter = THREE.LinearFilter;
  forestOverlayTexture.minFilter = THREE.LinearMipmapLinearFilter;
  forestOverlayTexture.generateMipmaps = true;
  forestOverlayTexture.wrapS = THREE.ClampToEdgeWrapping;
  forestOverlayTexture.wrapT = THREE.ClampToEdgeWrapping;
  forestOverlayTexture.needsUpdate = true;
  disposables.push(forestOverlayTexture);

  const uTreeDim = { value: 1.0 };
  const uHalfSpan = { value: forestHalfSpan };

  const isMobileDevice =
    typeof navigator !== 'undefined' &&
    /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
  const treeBudget = isMobileDevice ? MOBILE_TREE_BUDGET : DESKTOP_TREE_BUDGET;

  // 2A. Spatial Chunked Forest with 3D Camera Frustum Culling & Zero-Copy Prefix LOD
  const baseQuadGeo = buildBillboardQuadGeometry();
  const baseQuadPos = baseQuadGeo.attributes.position;
  const baseQuadUv = baseQuadGeo.attributes.uv;
  const treeMat = createTreeShaderMaterial(atlasTex, uTreeDim, uHalfSpan, topoUniforms);

  const chunks: ForestChunk[] = [];
  const chunksPerAxis = Math.ceil(gridSize / CHUNK_CELLS);
  const chunkRows = CHUNK_CELLS;
  const chunkCols = CHUNK_CELLS;
  let nextChunkId = 0;
  for (let cr = 0; cr < chunksPerAxis; cr++) {
    const r0 = cr * chunkRows;
    const r1 = Math.min(gridSize, r0 + chunkRows);
    if (r0 >= r1) continue;
    for (let cc = 0; cc < chunksPerAxis; cc++) {
      const c0 = cc * chunkCols;
      const c1 = Math.min(gridSize, c0 + chunkCols);
      if (c0 >= c1) continue;

      const minX = c0 * spacing - forestHalfSpan - spacing;
      const maxX = (c1 - 1) * spacing - forestHalfSpan + spacing;
      const minZ = r0 * spacing - forestHalfSpan - spacing;
      const maxZ = (r1 - 1) * spacing - forestHalfSpan + spacing;
      let minY = Infinity;
      let maxY = -Infinity;
      for (let sr = 0; sr <= 4; sr++) {
        const sz = minZ + ((maxZ - minZ) * sr) / 4;
        for (let sc = 0; sc <= 4; sc++) {
          const sx = minX + ((maxX - minX) * sc) / 4;
          const h = sampler.sampleHeight(sx, sz);
          if (h < minY) minY = h;
          if (h > maxY) maxY = h;
        }
      }
      chunks.push({
        id: nextChunkId++,
        r0,
        r1,
        c0,
        c1,
        box: new THREE.Box3(
          new THREE.Vector3(minX, minY - 4, minZ),
          new THREE.Vector3(maxX, maxY + 32, maxZ),
        ),
        built: false,
        empty: false,
        n25: 0,
        n50: 0,
        n100: 0,
        geo: null,
        mesh: null,
        posH: null,
        widths: null,
        normals: null,
        currentLod: -1,
      });
    }
  }

  function buildChunk(chunk: ForestChunk): void {
    chunk.built = true;
    const maxCells = (chunk.r1 - chunk.r0) * (chunk.c1 - chunk.c0);
    if (maxCells <= 0) {
      chunk.empty = true;
      return;
    }

    const posHTmp = new Float32Array(maxCells * 4);
    const metaTmp = new Float32Array(maxCells * 4);
    const tintTmp = new Uint8Array(maxCells * 3);
    const widthsTmp = new Float32Array(maxCells);
    const normalsTmp = new Int8Array(maxCells * 4);

    const jitterSpan = spacing * 0.78;
    const fwEdge = Math.min(900, Math.max(320, forestHalfSpan * 0.18));
    const edgeMargin = Math.min(136, forestHalfSpan * 0.04);
    const featherSpan = Math.max(1, fwEdge - edgeMargin);
    let count = 0;
    let minTreeY = Infinity;
    let maxTreeTopY = -Infinity;

    for (let pass = 0; pass < 3; pass++) {
      const wMult = pass === 0 ? 1.1 : pass === 1 ? 1.04 : 1.0;
      for (let r = chunk.r0; r < chunk.r1; r++) {
        const rEven = (r & 1) === 0;
        const baseZ = r * spacing - forestHalfSpan;
        const rowOff = r * gridSize;
        for (let c = chunk.c0; c < chunk.c1; c++) {
          const cEven = (c & 1) === 0;
          if (pass === 0) {
            if (!(rEven && cEven)) continue;
          } else if (pass === 1) {
            if (!(!rEven && !cEven)) continue;
          } else {
            if (rEven === cEven) continue;
          }

          const idx = rowOff + c;
          const val = groveWorking[idx];
          if (val === 0) continue;
          if ((val & 0x3f) < 2) continue;

          const seed = r * 4099 + c * 131 + val;
          const x = c * spacing - forestHalfSpan + (deterministicRand(seed) - 0.5) * jitterSpan;
          const z = baseZ + (deterministicRand(seed + 17) - 0.5) * jitterSpan;
          const edgeDist = forestHalfSpan - Math.max(Math.abs(x), Math.abs(z));
          let edgeScale = 1;
          if (edgeDist < fwEdge) {
            const eNoise = (Math.sin(x * 0.0043 + z * 0.0031) + Math.cos(x * 0.0027 - z * 0.0051)) * 0.5;
            const rawT = (edgeDist - edgeMargin + eNoise * fwEdge * 0.22) / featherSpan;
            if (rawT <= 0) continue;
            if (rawT < 1) {
              const keepProb = rawT * rawT * (3 - 2 * rawT);
              if (deterministicRand(seed + 73) > keepProb) continue;
              edgeScale = 0.52 + 0.48 * keepProb;
            }
          }
          const y = sampler.sampleDrawnHeight(x, z);
          if (y > treeline) continue;

          const patch = Math.floor(r / patchStep) * patchSize + Math.floor(c / patchStep);
          const st = evalTreeStyle(r, c, val, winterKind[patch], winterIntensity[patch] / 255, wMult);
          const treeH = st.h * edgeScale;
          const treeW = st.w * edgeScale;
          const p4 = count * 4;
          posHTmp[p4] = x;
          posHTmp[p4 + 1] = y;
          posHTmp[p4 + 2] = z;
          posHTmp[p4 + 3] = treeH;

          metaTmp[p4] = treeW;
          metaTmp[p4 + 1] = st.rot;
          metaTmp[p4 + 2] = st.cellRow * 4 + st.cellCol;
          metaTmp[p4 + 3] = pass;

          const t3 = count * 3;
          tintTmp[t3] = Math.min(255, Math.round(st.tintR * 128));
          tintTmp[t3 + 1] = Math.min(255, Math.round(st.tintG * 128));
          tintTmp[t3 + 2] = Math.min(255, Math.round(st.tintB * 128));

          widthsTmp[count] = treeW;
          packGroundNormal(sampler, x, z, normalsTmp, p4);

          if (y < minTreeY) minTreeY = y;
          const topY = y + st.h;
          if (topY > maxTreeTopY) maxTreeTopY = topY;
          count++;
        }
      }
      if (pass === 0) chunk.n25 = count;
      else if (pass === 1) chunk.n50 = count;
      else chunk.n100 = count;
    }

    if (count === 0) {
      chunk.empty = true;
      return;
    }

    chunk.box.min.y = minTreeY - 2;
    chunk.box.max.y = maxTreeTopY + 2;

    const posH = posHTmp.slice(0, count * 4);
    const meta = metaTmp.slice(0, count * 4);
    const tint = tintTmp.slice(0, count * 3);
    const widths = widthsTmp.slice(0, count);
    const normals = normalsTmp.slice(0, count * 4);

    const geo = new THREE.InstancedBufferGeometry();
    geo.setAttribute('position', baseQuadPos.clone());
    geo.setAttribute('uv', baseQuadUv.clone());
    geo.setAttribute('aTreePosH', new THREE.InstancedBufferAttribute(posH, 4));
    geo.setAttribute('aTreeMeta', new THREE.InstancedBufferAttribute(meta, 4));
    geo.setAttribute('aTreeTint', new THREE.InstancedBufferAttribute(tint, 3, true));
    geo.setAttribute('aTreeNormal', new THREE.InstancedBufferAttribute(normals, 4, true));
    geo.instanceCount = 0;

    const mesh = new THREE.Mesh(geo, treeMat);
    mesh.name = `trees_chunk_${chunk.id}`;
    mesh.frustumCulled = false;
    mesh.renderOrder = 2;
    mesh.visible = false;
    mesh.onBeforeRender = () => {
      treeMat.uniforms.uChunkLod.value = chunk.currentLod;
      treeMat.uniformsNeedUpdate = true;
    };
    treesGroup.add(mesh);

    chunk.empty = false;
    chunk.geo = geo;
    chunk.mesh = mesh;
    chunk.posH = posH;
    chunk.widths = widths;
    chunk.normals = normals;
    chunk.currentLod = -1;
  }

  // 2B. Frustum-only ground contact AO discs for near visible chunks
  const shadowGeo = new THREE.PlaneGeometry(1, 1);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -2,
    uniforms: {
      uTreeDim,
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying float vCamDist;
      void main() {
        vUv = uv;
        vec4 worldPos = modelMatrix * instanceMatrix * vec4(position, 1.0);
        vCamDist = distance(cameraPosition.xz, worldPos.xz);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTreeDim;
      varying vec2 vUv;
      varying float vCamDist;
      void main() {
        float fade = 1.0 - smoothstep(620.0, 850.0, vCamDist);
        float ao = smoothstep(0.5, 0.06, length(vUv - 0.5)) * 0.30 * fade * uTreeDim;
        if (ao < 0.004) discard;
        gl_FragColor = vec4(0.18, 0.26, 0.36, ao);
      }
    `,
  });

  const shadowInst = new THREE.InstancedMesh(shadowGeo, shadowMat, MAX_NEAR_SHADOWS);
  shadowInst.name = 'trees_contact_ao';
  shadowInst.count = 0;
  shadowInst.visible = false;
  shadowInst.frustumCulled = false;
  shadowInst.renderOrder = 1;
  shadowInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

  treesGroup.add(shadowInst);
  disposables.push(baseQuadGeo, treeMat, shadowGeo, shadowMat, shadowInst);

  const tmpFrustum = new THREE.Frustum();
  const tmpProjScreen = new THREE.Matrix4();
  let lastNearShadowKey = '';

  function rebuildNearShadows(nearChunks: ForestChunk[]): void {
    const shadowMatArr = shadowInst.instanceMatrix.array as Float32Array;
    let shadowCount = 0;

    for (let i = 0; i < nearChunks.length && shadowCount < MAX_NEAR_SHADOWS; i++) {
      const ch = nearChunks[i];
      const posH = ch.posH;
      const widths = ch.widths;
      const normals = ch.normals;
      if (!posH || !widths || !normals) continue;
      const treeLimit = ch.geo ? ch.geo.instanceCount : ch.n100;
      for (let t = 0; t < treeLimit && shadowCount < MAX_NEAR_SHADOWS; t++) {
        const p4 = t * 4;
        const contactRadius = widths[t] * 1.15;
        const sOff = shadowCount * 16;
        shadowMatArr[sOff] = contactRadius;
        // Lay the disc on the slope; a level one would stick out of it on the downhill side.
        shadowMatArr[sOff + 1] = (-normals[p4] / normals[p4 + 1]) * contactRadius;
        shadowMatArr[sOff + 2] = 0;
        shadowMatArr[sOff + 3] = 0;
        shadowMatArr[sOff + 4] = 0;
        shadowMatArr[sOff + 5] = 1;
        shadowMatArr[sOff + 6] = 0;
        shadowMatArr[sOff + 7] = 0;
        shadowMatArr[sOff + 8] = 0;
        shadowMatArr[sOff + 9] = (-normals[p4 + 2] / normals[p4 + 1]) * contactRadius;
        shadowMatArr[sOff + 10] = contactRadius;
        shadowMatArr[sOff + 11] = 0;
        shadowMatArr[sOff + 12] = posH[p4];
        shadowMatArr[sOff + 13] = posH[p4 + 1] + 0.35;
        shadowMatArr[sOff + 14] = posH[p4 + 2];
        shadowMatArr[sOff + 15] = 1;
        shadowCount++;
      }
    }

    shadowInst.count = shadowCount;
    shadowInst.visible = shadowCount > 0;
    if (shadowCount > 0) {
      shadowInst.instanceMatrix.needsUpdate = true;
    }
  }

  function updateForest(camera: THREE.PerspectiveCamera, _target?: THREE.Vector3, dt = 0.016): void {
    camera.updateMatrixWorld();
    tmpProjScreen.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    tmpFrustum.setFromProjectionMatrix(tmpProjScreen);

    const visibleList: Array<{ chunk: ForestChunk; dist: number; targetLod: number }> = [];
    for (let i = 0; i < chunks.length; i++) {
      const chunk = chunks[i];
      if (!tmpFrustum.intersectsBox(chunk.box)) {
        if (chunk.mesh) chunk.mesh.visible = false;
        chunk.currentLod = -1;
        continue;
      }
      if (!chunk.built) {
        buildChunk(chunk);
      }
      if (chunk.empty || !chunk.mesh || !chunk.geo) continue;

      const dist = chunk.box.distanceToPoint(camera.position);
      if (isMobileDevice && dist > MOBILE_FAR_CUTOFF) {
        chunk.mesh.visible = false;
        chunk.currentLod = -1;
        continue;
      }
      visibleList.push({ chunk, dist, targetLod: 0 });
    }

    visibleList.sort((a, b) => a.dist - b.dist);

    let used = 0;
    // Pass 1: baseline 25% coverage across visible frustum (tier 0)
    for (let i = 0; i < visibleList.length; i++) {
      const item = visibleList[i];
      item.targetLod = 0;
      used += item.chunk.n25;
    }
    // Pass 2: upgrade to 50% nearest-first (tier 1)
    for (let i = 0; i < visibleList.length; i++) {
      const item = visibleList[i];
      const add = item.chunk.n50 - item.chunk.n25;
      if (add > 0 && used + add <= treeBudget) {
        item.targetLod = 1;
        used += add;
      }
    }
    // Pass 3: upgrade to 100% full 8m native density nearest-first (tier 2)
    for (let i = 0; i < visibleList.length; i++) {
      const item = visibleList[i];
      if (item.targetLod !== 1) continue;
      const add = item.chunk.n100 - item.chunk.n50;
      if (add > 0 && used + add <= treeBudget) {
        item.targetLod = 2;
        used += add;
      }
    }

    const maxStep = Math.max(0.001, Math.min(dt, 0.1) / LOD_FADE_DURATION_SEC);
    const nearChunks: ForestChunk[] = [];
    const nearKeyParts: string[] = [];
    for (let i = 0; i < visibleList.length; i++) {
      const item = visibleList[i];
      const chunk = item.chunk;
      if (chunk.currentLod < 0) {
        chunk.currentLod = item.targetLod;
      } else {
        const diff = item.targetLod - chunk.currentLod;
        if (Math.abs(diff) <= maxStep) {
          chunk.currentLod = item.targetLod;
        } else {
          chunk.currentLod += Math.sign(diff) * maxStep;
        }
      }
      const drawCount =
        chunk.currentLod > 1.001
          ? chunk.n100
          : chunk.currentLod > 0.001
            ? chunk.n50
            : chunk.n25;
      chunk.geo!.instanceCount = drawCount;
      chunk.mesh!.visible = drawCount > 0;
      if (drawCount > 0 && item.dist < CONTACT_AO_MAX_DIST) {
        nearChunks.push(chunk);
        nearKeyParts.push(`${chunk.id}:${drawCount}`);
      }
    }

    const nearKey = nearKeyParts.join(',');
    if (nearKey !== lastNearShadowKey) {
      lastNearShadowKey = nearKey;
      rebuildNearShadows(nearChunks);
    }
  }

  function resetChunks(): void {
    for (let i = 0; i < chunks.length; i++) {
      const ch = chunks[i];
      if (ch.mesh) {
        treesGroup.remove(ch.mesh);
        ch.mesh = null;
      }
      if (ch.geo) {
        ch.geo.dispose();
        ch.geo = null;
      }
      ch.built = false;
      ch.empty = false;
      ch.n25 = 0;
      ch.n50 = 0;
      ch.n100 = 0;
      ch.posH = null;
      ch.widths = null;
      ch.normals = null;
      ch.currentLod = -1;
    }
    lastNearShadowKey = '';
  }

  function setClearZones(zones: ReadonlyArray<ClearZone>): void {
    groveWorking.set(groveOriginal);
    for (const z of zones) {
      const rSq = z.radius * z.radius;
      const cMin = Math.max(0, Math.floor((z.x - z.radius + forestHalfSpan) / spacing));
      const cMax = Math.min(gridSize - 1, Math.ceil((z.x + z.radius + forestHalfSpan) / spacing));
      const rMin = Math.max(0, Math.floor((z.z - z.radius + forestHalfSpan) / spacing));
      const rMax = Math.min(gridSize - 1, Math.ceil((z.z + z.radius + forestHalfSpan) / spacing));
      for (let r = rMin; r <= rMax; r++) {
        const cz = r * spacing - forestHalfSpan;
        const dz = cz - z.z;
        const dzSq = dz * dz;
        const rowOff = r * gridSize;
        for (let c = cMin; c <= cMax; c++) {
          const cx = c * spacing - forestHalfSpan;
          const dx = cx - z.x;
          if (dx * dx + dzSq <= rSq) {
            groveWorking[rowOff + c] = 0;
          }
        }
      }
    }

    const filteredBuildings = filterStationBuildings(activeBuildings, zones);
    bldGeo.dispose();
    bldGeo = buildMergedBuildingsGeometry(
      filteredBuildings,
      sampler,
      pickFullDetailBuildings(filteredBuildings, zones),
    );
    bldMesh.geometry = bldGeo;

    buildForestOverlayBuffer(
      overlayData,
      blurTmp,
      groveWorking,
      winterKind,
      winterIntensity,
      gridSize,
      patchSize,
      forestHalfSpan,
      filteredBuildings,
    );
    forestOverlayTexture.needsUpdate = true;
    resetChunks();
  }

  // 3. Projected HTML markers (kept for legacy viewer.ts compatibility)
  labelLayer.innerHTML = '';
  const labels: ProjectedLabelItem[] = [];

  for (const lm of landmarks) {
    const name = lm.zh || lm.ja || lm.en;
    if (!name) continue;
    const el = document.createElement('div');
    el.className = lm.tier === 1 ? 'map-label map-label-peak major' : 'map-label map-label-peak';
    el.textContent = lm.elevation ? `${name} ${Math.round(lm.elevation)}m` : name;
    labelLayer.appendChild(el);
    labels.push({
      el,
      worldPos: new THREE.Vector3(lm.x, Math.max(lm.elevation, sampler.sampleHeight(lm.x, lm.z)) + 52, lm.z),
      kind: 'peak',
      maxDist: lm.tier === 1 ? 45000 : 22000,
      priority: lm.tier === 1 ? 100 : 60,
    });
  }

  const parkingPois = pois.filter((p) => p.kind === 'parking').slice(0, 30);
  const lodgingPois = pois
    .filter((p) => p.kind === 'lodging' && p.name && (p.name.zh || p.name.ja || p.name.en) && p.type === 'hotel')
    .slice(0, 28);

  for (const p of [...parkingPois, ...lodgingPois]) {
    const name = p.name?.zh || p.name?.ja || p.name?.en || (p.kind === 'parking' ? '停車場' : '住宿');
    const el = document.createElement('div');
    el.className = p.kind === 'parking' ? 'map-label map-label-parking' : 'map-label map-label-lodging';
    el.textContent = p.kind === 'parking' ? `P ${name}` : name;
    labelLayer.appendChild(el);
    labels.push({
      el,
      worldPos: new THREE.Vector3(p.x, sampler.sampleHeight(p.x, p.z) + 28, p.z),
      kind: p.kind === 'parking' ? 'parking' : 'lodging',
      maxDist: p.kind === 'parking' ? 6000 : 4800,
      priority: p.kind === 'parking' ? 20 : 10,
    });
  }

  labels.sort((a, b) => b.priority - a.priority);
  const projVec = new THREE.Vector3();

  function updateLabels(
    camera: THREE.PerspectiveCamera,
    width: number,
    height: number,
    showPeaks: boolean,
    showPois: boolean,
  ): void {
    const placed: Array<{ x: number; y: number; padX: number; padY: number }> = [];
    for (const item of labels) {
      const visibleKind = item.kind === 'peak' ? showPeaks : showPois;
      if (!visibleKind) {
        item.el.style.display = 'none';
        continue;
      }
      const dist = camera.position.distanceTo(item.worldPos);
      if (dist > item.maxDist) {
        item.el.style.display = 'none';
        continue;
      }
      projVec.copy(item.worldPos).project(camera);
      if (projVec.z < -1 || projVec.z > 1 || Math.abs(projVec.x) > 1.05 || Math.abs(projVec.y) > 1.05) {
        item.el.style.display = 'none';
        continue;
      }
      const sx = (projVec.x * 0.5 + 0.5) * width;
      const sy = (-projVec.y * 0.5 + 0.5) * height;
      const padX = item.kind === 'peak' ? 96 : 92;
      const padY = item.kind === 'peak' ? 24 : 22;
      const collides = placed.some(
        (pt) => Math.abs(pt.x - sx) < Math.max(padX, pt.padX) && Math.abs(pt.y - sy) < Math.max(padY, pt.padY),
      );
      if (collides) {
        item.el.style.display = 'none';
        continue;
      }
      placed.push({ x: sx, y: sy, padX, padY });
      item.el.style.display = 'block';
      item.el.style.transform = `translate(-50%, -50%) translate(${sx.toFixed(1)}px, ${sy.toFixed(1)}px)`;
    }
  }

  function dispose(): void {
    bldGeo.dispose();
    resetChunks();
    for (const d of disposables) d.dispose();
    labelLayer.innerHTML = '';
  }

  function setTreeDim(dim: number): void {
    const clamped = Math.max(0.15, Math.min(1, dim));
    uTreeDim.value = clamped;
    const isDimmed = clamped < 0.99;
    treeMat.transparent = isDimmed;
    treeMat.depthWrite = !isDimmed;
  }

  return {
    buildingsGroup,
    treesGroup,
    labels,
    landmarks,
    forestOverlayTexture,
    forestHalfSpan,
    setTreeDim,
    setClearZones,
    updateForest,
    updateLabels,
    dispose,
  };
}
