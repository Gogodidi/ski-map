import * as THREE from 'three';
import type { HeightGrid } from '../core/heightSampler';
import type { TerrainMode } from '../types/pack';
import {
  createTerrainTopoRig,
  TOPO_FRAG_FUNCTIONS,
  type CleanTerrainOverlayState,
} from './cleanTerrainOverlay';

export interface TerrainRig {
  group: THREE.Group;
  nearMesh: THREE.Mesh;
  farMesh: THREE.Mesh;
  peakMesh: THREE.Mesh | null;
  pickTargets: THREE.Object3D[];
  setMode(mode: TerrainMode): void;
  setForestOverlay?(tex: THREE.Texture | null, halfSpan?: number): void;
  setTreeDim?(dim: number): void;
  setTopoAnalysis?(partial: Partial<CleanTerrainOverlayState>): void;
  getTopoUniforms?(): Record<string, THREE.IUniform>;
  update(camera: THREE.PerspectiveCamera, dt: number, topoZoom?: number): void;
  dispose(): void;
}

interface TileCell {
  e: number;
  t: number;
  key: string;
  inner: boolean;
  mesh: THREE.Mesh;
  box: THREE.Box3;
  center: THREE.Vector3;
  textures: [
    { value: THREE.Texture | null },
    { value: THREE.Texture | null },
    { value: THREE.Texture | null },
  ];
  blend: THREE.Vector3;
  loaded: [boolean, boolean, boolean];
  loading: [boolean, boolean, boolean];
  failed: [boolean, boolean, boolean];
}

const LAYER_PREFIXES = ['mid', 'hd', 'trace'] as const;
const LAYER_MAX_DIST = [9500, 4600, 1750] as const;
const MAX_CONCURRENT_LOADS = 6;
// A 1032 px tile takes about 5.7 MB of graphics memory with its mipmaps.
const MAX_TILE_CACHE_MB = 540;
const MAX_TILE_CACHE_MB_MOBILE = 140;

function slopeAngleToColor(deg: number, out: THREE.Color): void {
  if (deg < 15) {
    const t = Math.max(0, deg / 15);
    out.setRGB(0.28 - 0.14 * t, 0.72 + 0.08 * t, 0.42 - 0.04 * t);
  } else if (deg < 25) {
    const t = (deg - 15) / 10;
    out.setRGB(0.14 + 0.1 * t, 0.78 - 0.25 * t, 0.5 + 0.42 * t);
  } else if (deg < 35) {
    const t = (deg - 25) / 10;
    out.setRGB(0.95, 0.76 - 0.22 * t, 0.18 - 0.08 * t);
  } else {
    const t = Math.min(1, (deg - 35) / 15);
    out.setRGB(0.93 + 0.02 * t, 0.34 - 0.22 * t, 0.22 - 0.1 * t);
  }
}

/**
 * Flat grid in the XZ plane, laid out like a PlaneGeometry rotated to face up (row 0 at -Z).
 * PlaneGeometry collects every value in plain number[] arrays, which takes hundreds of
 * megabytes for a 1025 x 1025 grid. There are no normals: terrain materials are unlit.
 */
export function buildGridAttributes(
  sizeX: number,
  sizeZ: number,
  cols: number,
  rows: number,
): { position: THREE.BufferAttribute; uv: THREE.BufferAttribute; index: THREE.BufferAttribute } {
  const count = cols * rows;
  const position = new Float32Array(count * 3);
  const uv = new Float32Array(count * 2);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const i = r * cols + c;
      position[i * 3] = (c / (cols - 1) - 0.5) * sizeX;
      position[i * 3 + 2] = (r / (rows - 1) - 0.5) * sizeZ;
      uv[i * 2] = c / (cols - 1);
      uv[i * 2 + 1] = 1 - r / (rows - 1);
    }
  }
  const indexCount = (cols - 1) * (rows - 1) * 6;
  const index = count > 65535 ? new Uint32Array(indexCount) : new Uint16Array(indexCount);
  let k = 0;
  for (let r = 0; r < rows - 1; r++) {
    for (let c = 0; c < cols - 1; c++) {
      const a = r * cols + c;
      const b = a + cols;
      index[k++] = a;
      index[k++] = b;
      index[k++] = a + 1;
      index[k++] = b;
      index[k++] = b + 1;
      index[k++] = a + 1;
    }
  }
  return {
    position: new THREE.BufferAttribute(position, 3),
    uv: new THREE.BufferAttribute(uv, 2),
    index: new THREE.BufferAttribute(index, 1),
  };
}

function buildNearGeometry(grid: HeightGrid): THREE.BufferGeometry {
  const sizeX = grid.maxX - grid.minX;
  const sizeZ = grid.maxZ - grid.minZ;
  const { position: pos, uv, index } = buildGridAttributes(sizeX, sizeZ, grid.width, grid.height);
  const geo = new THREE.BufferGeometry();
  geo.setIndex(index);
  geo.setAttribute('position', pos);
  geo.setAttribute('uv', uv);
  const colors = new Uint8Array(pos.count * 3);
  const color = new THREE.Color();
  const dx = sizeX / (grid.width - 1);
  const dz = sizeZ / (grid.height - 1);

  for (let r = 0; r < grid.height; r++) {
    for (let c = 0; c < grid.width; c++) {
      const i = r * grid.width + c;
      const h = grid.data[i] * grid.scaleToMeters;
      pos.setY(i, h);

      const cL = Math.max(0, c - 1);
      const cR = Math.min(grid.width - 1, c + 1);
      const rU = Math.max(0, r - 1);
      const rD = Math.min(grid.height - 1, r + 1);
      const dhdx =
        ((grid.data[r * grid.width + cR] - grid.data[r * grid.width + cL]) * grid.scaleToMeters) /
        ((cR - cL) * dx);
      const dhdz =
        ((grid.data[rD * grid.width + c] - grid.data[rU * grid.width + c]) * grid.scaleToMeters) /
        ((rD - rU) * dz);
      const slopeDeg = (Math.atan(Math.hypot(dhdx, dhdz)) * 180) / Math.PI;
      slopeAngleToColor(slopeDeg, color);

      // Modulate slope heatmap with subtle NW sun hillshade so ridges pop in unlit mode
      const nx = -dhdx;
      const ny = 1;
      const nz = -dhdz;
      const nLen = Math.hypot(nx, ny, nz);
      const hill = Math.max(0.55, Math.min(1.12, 0.58 + 0.52 * ((nx * -0.55 + ny * 0.72 + nz * 0.42) / nLen)));
      colors[i * 3] = Math.round(Math.min(1, color.r * hill) * 255);
      colors[i * 3 + 1] = Math.round(Math.min(1, color.g * hill) * 255);
      colors[i * 3 + 2] = Math.round(Math.min(1, color.b * hill) * 255);
    }
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3, true));
  return geo;
}

function sampleGridMin(
  grid: HeightGrid,
  worldX: number,
  worldZ: number,
  radiusX: number,
  radiusZ: number,
): number {
  const fxMin = ((worldX - radiusX - grid.minX) / (grid.maxX - grid.minX)) * (grid.width - 1);
  const fxMax = ((worldX + radiusX - grid.minX) / (grid.maxX - grid.minX)) * (grid.width - 1);
  const fzMin = ((worldZ - radiusZ - grid.minZ) / (grid.maxZ - grid.minZ)) * (grid.height - 1);
  const fzMax = ((worldZ + radiusZ - grid.minZ) / (grid.maxZ - grid.minZ)) * (grid.height - 1);

  const c0 = Math.max(0, Math.min(grid.width - 1, Math.floor(fxMin)));
  const c1 = Math.max(0, Math.min(grid.width - 1, Math.ceil(fxMax)));
  const r0 = Math.max(0, Math.min(grid.height - 1, Math.floor(fzMin)));
  const r1 = Math.max(0, Math.min(grid.height - 1, Math.ceil(fzMax)));

  let minRaw = Infinity;
  for (let r = r0; r <= r1; r++) {
    const rowOff = r * grid.width;
    for (let c = c0; c <= c1; c++) {
      const v = grid.data[rowOff + c];
      if (v < minRaw) minRaw = v;
    }
  }
  return Number.isFinite(minRaw) ? minRaw * grid.scaleToMeters : 0;
}

function sampleGridBilinear(grid: HeightGrid, worldX: number, worldZ: number): number {
  const fx = Math.max(
    0,
    Math.min(grid.width - 1.0001, ((worldX - grid.minX) / (grid.maxX - grid.minX)) * (grid.width - 1)),
  );
  const fz = Math.max(
    0,
    Math.min(grid.height - 1.0001, ((worldZ - grid.minZ) / (grid.maxZ - grid.minZ)) * (grid.height - 1)),
  );
  const c0 = Math.floor(fx);
  const r0 = Math.floor(fz);
  const tx = fx - c0;
  const tz = fz - r0;
  const i00 = r0 * grid.width + c0;
  const h00 = grid.data[i00];
  const h10 = grid.data[i00 + 1];
  const h01 = grid.data[i00 + grid.width];
  const h11 = grid.data[i00 + grid.width + 1];
  const h = (h00 * (1 - tx) + h10 * tx) * (1 - tz) + (h01 * (1 - tx) + h11 * tx) * tz;
  return h * grid.scaleToMeters;
}

function buildFarGeometry(
  grid: HeightGrid,
  near: HeightGrid,
  peak: HeightGrid | null,
): THREE.BufferGeometry {
  const sizeX = grid.maxX - grid.minX;
  const sizeZ = grid.maxZ - grid.minZ;
  const centerX = (grid.minX + grid.maxX) * 0.5;
  const centerZ = (grid.minZ + grid.maxZ) * 0.5;
  const cellX = sizeX / Math.max(1, grid.width - 1);
  const cellZ = sizeZ / Math.max(1, grid.height - 1);

  const geo = new THREE.PlaneGeometry(sizeX, sizeZ, grid.width - 1, grid.height - 1);
  geo.rotateX(-Math.PI / 2);

  const pos = geo.attributes.position as THREE.BufferAttribute;
  const nearInset = 146;

  for (let i = 0; i < pos.count; i++) {
    const worldX = pos.getX(i) + centerX;
    const worldZ = pos.getZ(i) + centerZ;
    let h = grid.data[i] * grid.scaleToMeters;

    const insideNear =
      worldX > near.minX + nearInset &&
      worldX < near.maxX - nearInset &&
      worldZ > near.minZ + nearInset &&
      worldZ < near.maxZ - nearInset;

    if (insideNear) {
      h = Math.min(h - 60, sampleGridMin(near, worldX, worldZ, cellX, cellZ) - 50);
    }
    pos.setY(i, h);
  }

  if (peak !== null && geo.index) {
    const idxArr = geo.index.array;
    const kept: number[] = [];
    for (let k = 0; k < idxArr.length; k += 3) {
      const a = idxArr[k];
      const b = idxArr[k + 1];
      const c = idxArr[k + 2];
      const cx = (pos.getX(a) + pos.getX(b) + pos.getX(c)) / 3 + centerX;
      const cz = (pos.getZ(a) + pos.getZ(b) + pos.getZ(c)) / 3 + centerZ;
      if (cx < peak.minX || cx > peak.maxX || cz < peak.minZ || cz > peak.maxZ) {
        kept.push(a, b, c);
      }
    }
    geo.setIndex(kept);
  }

  geo.computeVertexNormals();
  return geo;
}

function buildPeakGeometry(
  peak: HeightGrid,
  far: HeightGrid,
  near: HeightGrid,
): THREE.BufferGeometry {
  const sizeX = peak.maxX - peak.minX;
  const sizeZ = peak.maxZ - peak.minZ;
  const centerX = (peak.minX + peak.maxX) * 0.5;
  const centerZ = (peak.minZ + peak.maxZ) * 0.5;

  const geo = new THREE.PlaneGeometry(sizeX, sizeZ, peak.width - 1, peak.height - 1);
  geo.rotateX(-Math.PI / 2);

  const pos = geo.attributes.position as THREE.BufferAttribute;
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  const farSizeX = far.maxX - far.minX;
  const farSizeZ = far.maxZ - far.minZ;

  for (let r = 0; r < peak.height; r++) {
    for (let c = 0; c < peak.width; c++) {
      const i = r * peak.width + c;
      const worldX = pos.getX(i) + centerX;
      const worldZ = pos.getZ(i) + centerZ;
      const isBorder = r === 0 || c === 0 || r === peak.height - 1 || c === peak.width - 1;
      let h = isBorder ? sampleGridBilinear(far, worldX, worldZ) : peak.data[i] * peak.scaleToMeters;

      const insideNear =
        worldX > near.minX && worldX < near.maxX && worldZ > near.minZ && worldZ < near.maxZ;
      if (insideNear) {
        h = Math.min(h, sampleGridBilinear(near, worldX, worldZ) - 2);
      }
      pos.setXYZ(i, worldX, h, worldZ);

      const u = (worldX - far.minX) / farSizeX;
      const v = 1 - (worldZ - far.minZ) / farSizeZ;
      uv.setXY(i, u, v);
    }
  }

  if (geo.index) {
    const idxArr = geo.index.array;
    const kept: number[] = [];
    const inNear = (v: number) => {
      const x = pos.getX(v);
      const z = pos.getZ(v);
      return x > near.minX && x < near.maxX && z > near.minZ && z < near.maxZ;
    };
    for (let k = 0; k < idxArr.length; k += 3) {
      const a = idxArr[k];
      const b = idxArr[k + 1];
      const c = idxArr[k + 2];
      if (!(inNear(a) && inNear(b) && inNear(c))) {
        kept.push(a, b, c);
      }
    }
    geo.setIndex(kept);
  }

  geo.computeVertexNormals();
  return geo;
}

function buildTileCellGeometry(
  near: HeightGrid,
  e: number,
  t: number,
  shared: { uv: THREE.BufferAttribute; index: THREE.BufferAttribute; position: THREE.BufferAttribute },
): { geo: THREE.BufferGeometry; box: THREE.Box3; center: THREE.Vector3 } {
  const cellSizeX = (near.maxX - near.minX) / 8;
  const cellSizeZ = (near.maxZ - near.minZ) / 8;
  const segsX = Math.max(1, Math.round((near.width - 1) / 8));
  const segsZ = Math.max(1, Math.round((near.height - 1) / 8));
  const centerX = near.minX + (e + 0.5) * cellSizeX;
  const centerZ = near.minZ + (t + 0.5) * cellSizeZ;

  // All 64 cells have the same outline, so only the heights need their own buffer.
  const pos = shared.position.clone();
  const geo = new THREE.BufferGeometry();
  geo.setIndex(shared.index);
  geo.setAttribute('position', pos);
  geo.setAttribute('uv', shared.uv);
  let minY = Infinity;
  let maxY = -Infinity;

  const maxRow = near.height - 1;
  const maxCol = near.width - 1;
  for (let r = 0; r <= segsZ; r++) {
    const nearRow = Math.min(maxRow, t * segsZ + r);
    for (let c = 0; c <= segsX; c++) {
      const nearCol = Math.min(maxCol, e * segsX + c);
      const idx = r * (segsX + 1) + c;
      const h = near.data[nearRow * near.width + nearCol] * near.scaleToMeters;
      pos.setY(idx, h);
      if (h < minY) minY = h;
      if (h > maxY) maxY = h;
    }
  }

  const box = new THREE.Box3(
    new THREE.Vector3(centerX - cellSizeX * 0.5, minY, centerZ - cellSizeZ * 0.5),
    new THREE.Vector3(centerX + cellSizeX * 0.5, maxY, centerZ + cellSizeZ * 0.5),
  );
  const center = new THREE.Vector3(centerX, (minY + maxY) * 0.5, centerZ);
  return { geo, box, center };
}

async function loadTexture(
  url: string,
  maxAnisotropy: number,
  repeat = false,
): Promise<THREE.Texture> {
  const loader = new THREE.TextureLoader();
  const tex = await loader.loadAsync(url);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.anisotropy = Math.min(8, maxAnisotropy);
  return tex;
}

export async function createTerrainRig(
  near: HeightGrid,
  far: HeightGrid,
  peak: HeightGrid | null,
  nearTexUrl: string,
  farTexUrl: string,
  snowGrainUrl: string,
  tilesBaseUrl: string,
  maxAnisotropy: number,
): Promise<TerrainRig> {
  const [nearTex, farTex, grainTex] = await Promise.all([
    loadTexture(nearTexUrl, maxAnisotropy),
    loadTexture(farTexUrl, maxAnisotropy),
    loadTexture(snowGrainUrl, Math.min(4, maxAnisotropy), true),
  ]);

  const group = new THREE.Group();
  group.name = 'terrain';

  const nearGeo = buildNearGeometry(near);
  const farGeo = buildFarGeometry(far, near, peak);
  const peakGeo = peak ? buildPeakGeometry(peak, far, near) : null;

  const nearR = (near.maxX - near.minX) * 0.5;
  const uFarMap = { value: farTex };
  const uNearR = { value: nearR };
  const uFarBounds = {
    value: new THREE.Vector4(
      far.minX,
      far.minZ,
      1 / Math.max(1e-5, far.maxX - far.minX),
      1 / Math.max(1e-5, far.maxZ - far.minZ),
    ),
  };

  // Shared uniforms for forest overview tint + standShade/blockShade ground contact AO
  const uForestTex: { value: THREE.Texture | null } = { value: null };
  const uHasForestTex = { value: 0.0 };
  const uForestHalfSpan = { value: nearR };
  const uTreeDim = { value: 1.0 };

  const topo = createTerrainTopoRig(near);

  // Unlit MeshBasicMaterial preserves pre-baked crisp winter hillshade & AO,
  // with seamless edge feathering into the far backdrop map.
  const nearTexturedMat = new THREE.MeshBasicMaterial({
    map: nearTex,
    fog: true,
  });
  nearTexturedMat.onBeforeCompile = (shader) => {
    shader.uniforms.uFarMap = uFarMap;
    shader.uniforms.uNearR = uNearR;
    shader.uniforms.uFarBounds = uFarBounds;
    shader.uniforms.uForestTex = uForestTex;
    shader.uniforms.uHasForestTex = uHasForestTex;
    shader.uniforms.uForestHalfSpan = uForestHalfSpan;
    shader.uniforms.uTreeDim = uTreeDim;
    Object.assign(shader.uniforms, topo.uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vNearWorldPos;')
      .replace(
        '#include <worldpos_vertex>',
        '#include <worldpos_vertex>\nvNearWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;',
      );
    shader.fragmentShader =
      `
      varying vec3 vNearWorldPos;
      uniform sampler2D uFarMap;
      uniform float uNearR;
      uniform vec4 uFarBounds;
      uniform sampler2D uForestTex;
      uniform float uHasForestTex;
      uniform float uForestHalfSpan;
      uniform float uTreeDim;
      ` +
      TOPO_FRAG_FUNCTIONS +
      shader.fragmentShader.replace(
        '#include <map_fragment>',
        `
        #include <map_fragment>
        if (uHasForestTex > 0.5) {
          vec2 fUv = (vNearWorldPos.xz + uForestHalfSpan) / (2.0 * uForestHalfSpan);
          if (fUv.x >= 0.0 && fUv.x <= 1.0 && fUv.y >= 0.0 && fUv.y <= 1.0) {
            vec4 fData = texture2D(uForestTex, fUv);
            float fCamDist = length(vNearWorldPos - cameraPosition);
            float overviewWeight = smoothstep(7500.0, 12000.0, fCamDist) * fData.r * uTreeDim;
            vec3 coniferTint = vec3(0.26, 0.34, 0.37);
            vec3 birchTint = mix(vec3(0.56, 0.63, 0.70), vec3(0.76, 0.81, 0.87), fData.b);
            vec3 canopyTint = mix(birchTint, coniferTint, fData.g);
            diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * (0.65 + 0.55 * canopyTint), overviewWeight * 0.42);
            diffuseColor.rgb *= 1.0 - fData.a * (0.14 + 0.14 * (1.0 - smoothstep(400.0, 1400.0, fCamDist))) * mix(0.35, 1.0, uTreeDim);
          }
        }
        float edgeDist = uNearR - max(abs(vNearWorldPos.x), abs(vNearWorldPos.z));
        float fwEdge = clamp(uNearR * 0.18, 320.0, 900.0);
        float eNoise = (sin(vNearWorldPos.x * 0.0043 + vNearWorldPos.z * 0.0031) + cos(vNearWorldPos.x * 0.0027 - vNearWorldPos.z * 0.0051)) * 0.5;
        float ef = 1.0 - smoothstep(0.0, fwEdge, edgeDist + eNoise * fwEdge * 0.16 * smoothstep(0.0, fwEdge * 0.35, edgeDist));
        if (ef > 0.001) {
          vec2 fUv = vec2((vNearWorldPos.x - uFarBounds.x) * uFarBounds.z, 1.0 - (vNearWorldPos.z - uFarBounds.y) * uFarBounds.w);
          diffuseColor.rgb = mix(diffuseColor.rgb, texture2D(uFarMap, clamp(fUv, 0.0, 1.0)).rgb, ef);
        }
        diffuseColor.rgb = applyNearTopo(diffuseColor.rgb, vNearWorldPos);
        `,
      );
  };

  const nearSlopeMat = new THREE.MeshBasicMaterial({
    vertexColors: true,
    fog: true,
  });

  // Sin-free 3-octave rotated C2 quintic fBm micro-detail on the far backdrop
  // with fwidth bandpass attenuation to prevent waffle/grid moire.
  const farMat = new THREE.MeshBasicMaterial({
    map: farTex,
    fog: true,
  });
  farMat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, topo.uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vFarWorldPos;')
      .replace(
        '#include <worldpos_vertex>',
        '#include <worldpos_vertex>\nvFarWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;',
      );
    shader.fragmentShader =
      `
      varying vec3 vFarWorldPos;
      float farHash(vec2 p) {
        vec3 p3 = fract(vec3(p.xyx) * 0.1031);
        p3 += dot(p3, p3.yzx + 33.33);
        return fract((p3.x + p3.y) * p3.z);
      }
      float farNoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
        return mix(
          mix(farHash(i), farHash(i + vec2(1.0, 0.0)), f.x),
          mix(farHash(i + vec2(0.0, 1.0)), farHash(i + vec2(1.0, 1.0)), f.x),
          f.y
        );
      }
      ` +
      TOPO_FRAG_FUNCTIONS +
      shader.fragmentShader.replace(
        '#include <map_fragment>',
        `
        #include <map_fragment>
        vec2 p1 = vFarWorldPos.xz * 0.0048;
        mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
        vec2 p2 = rot * p1 * 2.03 + vec2(11.3, 4.7);
        vec2 p3 = rot * p2 * 2.07 + vec2(5.7, 23.4);
        float fw = max(length(fwidth(p1)), 0.0001);
        float band = smoothstep(0.08, 0.6, 1.0 / fw) * (1.0 - smoothstep(10.0, 37.0, fw));
        float rough = 0.55 * farNoise(p1) + 0.30 * farNoise(p2) + 0.15 * farNoise(p3) - 0.5;
        diffuseColor.rgb *= 1.0 + rough * 0.085 * band;
        diffuseColor.rgb = applySunFar(diffuseColor.rgb, vFarWorldPos);
        diffuseColor.rgb = applyFreezeLine(diffuseColor.rgb, vFarWorldPos.y, length(vFarWorldPos - cameraPosition), 16000.0, 30000.0);
        diffuseColor.rgb = applyContours(diffuseColor.rgb, vFarWorldPos.y, length(vFarWorldPos - cameraPosition), 13000.0, 26000.0);
        `,
      );
  };

  const nearMesh = new THREE.Mesh(nearGeo, nearTexturedMat);
  nearMesh.name = 'terrain_near';
  nearMesh.position.set((near.minX + near.maxX) * 0.5, 0, (near.minZ + near.maxZ) * 0.5);
  group.add(nearMesh);

  const farMesh = new THREE.Mesh(farGeo, farMat);
  farMesh.name = 'terrain_far';
  farMesh.position.set((far.minX + far.maxX) * 0.5, 0, (far.minZ + far.maxZ) * 0.5);
  group.add(farMesh);

  let peakMesh: THREE.Mesh | null = null;
  if (peak && peakGeo) {
    peakMesh = new THREE.Mesh(peakGeo, farMat);
    peakMesh.name = 'terrain_peak';
    group.add(peakMesh);
  }

  // Wireframe overlay for mesh inspection
  const wireMat = new THREE.MeshBasicMaterial({
    color: 0x0f172a,
    wireframe: true,
    transparent: true,
    opacity: 0.25,
    depthWrite: false,
  });
  const nearWire = new THREE.Mesh(nearGeo, wireMat);
  nearWire.name = 'terrain_near_wireframe';
  nearWire.position.copy(nearMesh.position);
  nearWire.position.y = 0.6;
  nearWire.visible = false;
  group.add(nearWire);

  // 8x8 high-res tile streaming overlay (mid / hd / trace + snow.webp grain)
  const tilesGroup = new THREE.Group();
  tilesGroup.name = 'terrain_tiles';
  group.add(tilesGroup);

  const tileDisposables: Array<{ dispose(): void }> = [];
  const cells: TileCell[] = [];
  const texLoader = new THREE.TextureLoader();
  const lruCache = new Map<string, { tex: THREE.Texture; cell: TileCell; layer: number; mb: number }>();
  let cachedMb = 0;
  const maxCachedMb = /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent)
    ? MAX_TILE_CACHE_MB_MOBILE
    : MAX_TILE_CACHE_MB;
  let activeLoads = 0;
  let currentMode: TerrainMode = 'textured';

  const tileGrid = buildGridAttributes(
    (near.maxX - near.minX) / 8,
    (near.maxZ - near.minZ) / 8,
    Math.max(1, Math.round((near.width - 1) / 8)) + 1,
    Math.max(1, Math.round((near.height - 1) / 8)) + 1,
  );

  for (let e = 0; e < 8; e++) {
    for (let t = 0; t < 8; t++) {
      const key = `${e}${t}`;
      const inner = e >= 1 && e <= 6 && t >= 1 && t <= 6;
      const { geo, box, center } = buildTileCellGeometry(near, e, t, tileGrid);
      const textures: TileCell['textures'] = [{ value: null }, { value: null }, { value: null }];
      const blend = new THREE.Vector3(0, 0, 0);

      const mat = new THREE.MeshBasicMaterial({
        map: nearTex,
        fog: true,
        polygonOffset: true,
        polygonOffsetFactor: -0.5,
        polygonOffsetUnits: -2,
      });

      const regionUV = new THREE.Vector2(e, 7 - t);
      mat.onBeforeCompile = (shader) => {
        Object.assign(shader.uniforms, {
          regionUV: { value: regionUV },
          midMap: textures[0],
          hdMap: textures[1],
          traceMap: textures[2],
          blend: { value: blend },
          grain: { value: grainTex },
          uFarMap,
          uNearR,
          uFarBounds,
          uForestTex,
          uHasForestTex,
          uForestHalfSpan,
          uTreeDim,
        });
        Object.assign(shader.uniforms, topo.uniforms);
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', '#include <common>\nvarying float vTileCamDist;\nvarying vec3 vTileWorldPos;')
          .replace(
            '#include <project_vertex>',
            '#include <project_vertex>\nvTileCamDist = -mvPosition.z;\nvTileWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;',
          );
        shader.fragmentShader =
          `
          varying float vTileCamDist;
          varying vec3 vTileWorldPos;
          uniform vec2 regionUV;
          uniform sampler2D midMap, hdMap, traceMap, grain;
          uniform vec3 blend;
          uniform sampler2D uFarMap;
          uniform float uNearR;
          uniform vec4 uFarBounds;
          uniform sampler2D uForestTex;
          uniform float uHasForestTex;
          uniform float uForestHalfSpan;
          uniform float uTreeDim;
          ` +
          TOPO_FRAG_FUNCTIONS +
          shader.fragmentShader.replace(
            '#include <map_fragment>',
            `
            vec2 tileUv = (vMapUv * 1024.0 + 4.0) / 1032.0;
            vec3 ground = texture2D(map, (regionUV + vMapUv) / 8.0).rgb;
            if (blend.x > 0.0) {
              ground = mix(ground, texture2D(midMap, tileUv).rgb, blend.x);
            }
            float closeWeight = 1.0 - smoothstep(450.0, 1250.0, vTileCamDist);
            if (blend.y > 0.0) {
              vec4 hd = texture2D(hdMap, tileUv);
              ground = mix(ground, hd.rgb, blend.y);
              float wet = clamp((0.55 - hd.a) * 10.0, 0.0, 1.0) * blend.y;
              float fine = texture2D(grain, vMapUv * 8.0).r - 0.5;
              float drift = texture2D(grain, mat2(2.0, -3.0, 3.0, 2.0) * vMapUv).r - 0.5;
              float crust = texture2D(grain, vMapUv * 24.0).r - 0.5;
              float grainMod = 1.0 + blend.y * (1.0 - wet) * (fine * 0.28 + drift * 0.16 + closeWeight * crust * 0.20);
              ground *= grainMod;
            }
            if (blend.z > 0.0) {
              float trace = texture2D(traceMap, tileUv).r;
              ground *= 1.0 + closeWeight * blend.z * (trace - 0.502) * 0.95;
            }
            if (uHasForestTex > 0.5) {
              vec2 fUv = (vTileWorldPos.xz + uForestHalfSpan) / (2.0 * uForestHalfSpan);
              if (fUv.x >= 0.0 && fUv.x <= 1.0 && fUv.y >= 0.0 && fUv.y <= 1.0) {
                vec4 fData = texture2D(uForestTex, fUv);
                float fCamDist = length(vTileWorldPos - cameraPosition);
                float overviewWeight = smoothstep(7500.0, 12000.0, fCamDist) * fData.r * uTreeDim;
                vec3 coniferTint = vec3(0.26, 0.34, 0.37);
                vec3 birchTint = mix(vec3(0.56, 0.63, 0.70), vec3(0.76, 0.81, 0.87), fData.b);
                vec3 canopyTint = mix(birchTint, coniferTint, fData.g);
                ground = mix(ground, ground * (0.65 + 0.55 * canopyTint), overviewWeight * 0.42);
                ground *= 1.0 - fData.a * (0.14 + 0.14 * (1.0 - smoothstep(400.0, 1400.0, fCamDist))) * mix(0.35, 1.0, uTreeDim);
              }
            }
            float edgeDist = uNearR - max(abs(vTileWorldPos.x), abs(vTileWorldPos.z));
            float fwEdge = clamp(uNearR * 0.18, 320.0, 900.0);
            float eNoise = (sin(vTileWorldPos.x * 0.0043 + vTileWorldPos.z * 0.0031) + cos(vTileWorldPos.x * 0.0027 - vTileWorldPos.z * 0.0051)) * 0.5;
            float ef = 1.0 - smoothstep(0.0, fwEdge, edgeDist + eNoise * fwEdge * 0.16 * smoothstep(0.0, fwEdge * 0.35, edgeDist));
            if (ef > 0.001) {
              vec2 fUv = vec2((vTileWorldPos.x - uFarBounds.x) * uFarBounds.z, 1.0 - (vTileWorldPos.z - uFarBounds.y) * uFarBounds.w);
              ground = mix(ground, texture2D(uFarMap, clamp(fUv, 0.0, 1.0)).rgb, ef);
            }
            diffuseColor.rgb = applyNearTopo(ground, vTileWorldPos);
            `,
          );
      };

      const mesh = new THREE.Mesh(geo, mat);
      mesh.name = `tile_${key}`;
      mesh.position.set(center.x, 0, center.z);
      mesh.visible = false;
      tilesGroup.add(mesh);

      tileDisposables.push(geo, mat);
      cells.push({
        e,
        t,
        key,
        inner,
        mesh,
        box,
        center,
        textures,
        blend,
        loaded: [false, false, false],
        loading: [false, false, false],
        failed: [false, false, false],
      });
    }
  }

  const frustum = new THREE.Frustum();
  const projScreen = new THREE.Matrix4();

  function evictIfNeeded(): void {
    if (cachedMb <= maxCachedMb) return;
    // Oldest first. Tiles that are still showing stay, or they would reload in a loop.
    for (const [cacheKey, entry] of lruCache) {
      if (cachedMb <= maxCachedMb) break;
      if (entry.cell.blend.getComponent(entry.layer) > 0) continue;
      lruCache.delete(cacheKey);
      cachedMb -= entry.mb;
      entry.cell.textures[entry.layer].value = null;
      entry.cell.loaded[entry.layer] = false;
      entry.tex.dispose();
    }
  }

  let disposed = false;

  function startLoad(cell: TileCell, layer: number): void {
    if (disposed) return;
    const cacheKey = `${LAYER_PREFIXES[layer]}${cell.key}`;
    cell.loading[layer] = true;
    activeLoads++;

    const url = `${tilesBaseUrl}/${cacheKey}.webp`;
    texLoader.load(
      url,
      (tex) => {
        activeLoads--;
        cell.loading[layer] = false;
        if (disposed) {
          tex.dispose();
          return;
        }
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.wrapS = THREE.ClampToEdgeWrapping;
        tex.wrapT = THREE.ClampToEdgeWrapping;
        tex.anisotropy = Math.min(4, maxAnisotropy);
        cell.textures[layer].value = tex;
        cell.loaded[layer] = true;
        const mb = (tex.image.width * tex.image.height * 4 * 1.334) / 1048576;
        cachedMb += mb;
        evictIfNeeded();
        lruCache.set(cacheKey, { tex, cell, layer, mb });
      },
      undefined,
      () => {
        activeLoads--;
        cell.loading[layer] = false;
        cell.failed[layer] = true;
      },
    );
  }

  function update(camera: THREE.PerspectiveCamera, dt: number, topoZoom?: number): void {
    if (typeof topoZoom === 'number' && Number.isFinite(topoZoom)) {
      topo.setTopoZoom(topoZoom);
    }
    if (currentMode !== 'textured') {
      tilesGroup.visible = false;
      return;
    }
    tilesGroup.visible = true;

    projScreen.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    frustum.setFromProjectionMatrix(projScreen);

    const fadeStep = Math.min(1, dt / 0.28);
    const candidates: Array<{ cell: TileCell; layer: number; dist: number }> = [];

    for (const cell of cells) {
      const inView = frustum.intersectsBox(cell.box);
      const dist = cell.box.distanceToPoint(camera.position);

      let anyActive = false;
      const layerCount = cell.inner ? 3 : 1;
      for (let layer = 0; layer < layerCount; layer++) {
        const want = inView && dist < LAYER_MAX_DIST[layer];
        const cacheKey = `${LAYER_PREFIXES[layer]}${cell.key}`;

        if (cell.loaded[layer]) {
          if (want) {
            // Refresh LRU order
            const existing = lruCache.get(cacheKey);
            if (existing) {
              lruCache.delete(cacheKey);
              lruCache.set(cacheKey, existing);
            }
          }
          const cur = cell.blend.getComponent(layer);
          const next = want ? Math.min(1, cur + fadeStep) : Math.max(0, cur - fadeStep * 0.5);
          cell.blend.setComponent(layer, next);
          if (next > 0.005) anyActive = true;
        } else if (want && !cell.loading[layer] && !cell.failed[layer]) {
          candidates.push({ cell, layer, dist: dist + layer * 450 });
        }
      }

      cell.mesh.visible = inView && anyActive;
    }

    if (candidates.length > 0 && activeLoads < MAX_CONCURRENT_LOADS) {
      candidates.sort((a, b) => a.dist - b.dist);
      for (const c of candidates) {
        if (activeLoads >= MAX_CONCURRENT_LOADS) break;
        startLoad(c.cell, c.layer);
      }
    }
  }

  const pickTargets: THREE.Object3D[] = peakMesh ? [nearMesh, peakMesh, farMesh] : [nearMesh, farMesh];

  function setMode(mode: TerrainMode): void {
    currentMode = mode;
    if (mode === 'textured') {
      nearMesh.material = nearTexturedMat;
      nearWire.visible = false;
      farMat.wireframe = false;
      tilesGroup.visible = true;
    } else if (mode === 'slope') {
      nearMesh.material = nearSlopeMat;
      nearWire.visible = false;
      farMat.wireframe = false;
      tilesGroup.visible = false;
    } else {
      nearMesh.material = nearTexturedMat;
      nearWire.visible = true;
      farMat.wireframe = true;
      tilesGroup.visible = false;
    }
  }

  function setForestOverlay(tex: THREE.Texture | null, halfSpan?: number): void {
    uForestTex.value = tex;
    uHasForestTex.value = tex ? 1.0 : 0.0;
    uForestHalfSpan.value = halfSpan ?? nearR;
  }

  function setTreeDim(dim: number): void {
    uTreeDim.value = Math.max(0.15, Math.min(1.0, dim));
  }

  function setTopoAnalysis(partial: Partial<CleanTerrainOverlayState>): void {
    topo.update(partial);
  }

  function dispose(): void {
    disposed = true;
    for (const entry of lruCache.values()) entry.tex.dispose();
    lruCache.clear();
    for (const d of tileDisposables) d.dispose();
    topo.dispose();
    nearGeo.dispose();
    farGeo.dispose();
    peakGeo?.dispose();
    nearTexturedMat.dispose();
    nearSlopeMat.dispose();
    farMat.dispose();
    wireMat.dispose();
    nearTex.dispose();
    farTex.dispose();
    grainTex.dispose();
  }

  return { group, nearMesh, farMesh, peakMesh, pickTargets, setMode, setForestOverlay, setTreeDim, setTopoAnalysis, getTopoUniforms: () => topo.uniforms, update, dispose };
}
