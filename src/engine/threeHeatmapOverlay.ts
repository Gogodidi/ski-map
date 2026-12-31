import * as THREE from 'three';
import { speedToColor } from '../planner/reliveTrackProcessor.ts';
import type {
  HeatmapColorMode,
  HeatmapTrackRenderData,
} from '../planner/seasonRecap.ts';

export interface ThreeHeatmapOverlayContext {
  scene: THREE.Scene;
  cam: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
  surface: (x: number, z: number) => number;
  toWorld: (lat: number, lon: number) => [number, number];
  nearRadius: number;
  refresh: () => void;
}

export interface ThreeHeatmapRenderPayload {
  enabled: boolean;
  colorMode: HeatmapColorMode;
  tracks: ReadonlyArray<HeatmapTrackRenderData>;
}

export interface ThreeHeatmapOverlayController {
  setHeatmap: (payload: ThreeHeatmapRenderPayload | null) => void;
  destroy: () => void;
}

const HEATMAP_VERT = /* glsl */ `
attribute vec3 aStart;
attribute vec3 aEnd;
attribute vec2 aCorner;
attribute vec3 aColor0;
attribute vec3 aColor1;
attribute vec2 aWidth;

uniform vec2 uViewport;
uniform float uPixelRatio;
uniform float uWidthScale;

varying vec2 vP0;
varying vec2 vP1;
varying vec3 vColor0;
varying vec3 vColor1;
varying float vHalfWidthPx;

void main() {
  mat4 mvp = projectionMatrix * modelViewMatrix;
  vec4 a = mvp * vec4(aStart, 1.0);
  vec4 b = mvp * vec4(aEnd, 1.0);

  if (a.w < 1.0 && b.w < 1.0) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    vP0 = vec2(-10000.0);
    vP1 = vec2(-10000.0);
    vColor0 = aColor0;
    vColor1 = aColor1;
    vHalfWidthPx = 1.0;
    return;
  }

  vec3 c0 = aColor0;
  vec3 c1 = aColor1;
  float hw = mix(aWidth.x, aWidth.y, aCorner.x > 0.0 ? 1.0 : 0.0) * uWidthScale;

  if (a.w < 1.0) {
    float t = clamp((1.0 - a.w) / max(0.0001, b.w - a.w), 0.0, 1.0);
    a = mix(a, b, t);
    c0 = mix(c0, c1, t);
  } else if (b.w < 1.0) {
    float t = clamp((1.0 - b.w) / max(0.0001, a.w - b.w), 0.0, 1.0);
    b = mix(b, a, t);
    c1 = mix(c1, c0, t);
  }

  vec2 p0 = (a.xy / a.w * 0.5 + 0.5) * uViewport;
  vec2 p1 = (b.xy / b.w * 0.5 + 0.5) * uViewport;
  vec2 delta = p1 - p0;
  float len = length(delta);
  vec2 along = len > 0.001 ? delta / len : vec2(1.0, 0.0);
  vec2 side = vec2(-along.y, along.x);

  float padPx = (hw + 2.0) * uPixelRatio;
  vec4 q = aCorner.x < 0.0 ? a : b;
  q.xy += (along * aCorner.x + side * aCorner.y) * padPx * 2.0 * q.w / uViewport;

  vP0 = p0;
  vP1 = p1;
  vColor0 = c0;
  vColor1 = c1;
  vHalfWidthPx = hw;
  gl_Position = q;
}
`;

const HEATMAP_FRAG = /* glsl */ `
uniform float uPixelRatio;
uniform float uOpacity;
uniform float uSoftness;

varying vec2 vP0;
varying vec2 vP1;
varying vec3 vColor0;
varying vec3 vColor1;
varying float vHalfWidthPx;

void main() {
  vec2 ab = vP1 - vP0;
  float lenSq = dot(ab, ab);
  float t = lenSq > 0.0001 ? clamp(dot(gl_FragCoord.xy - vP0, ab) / lenSq, 0.0, 1.0) : 0.0;
  vec2 closest = vP0 + ab * t;
  float distPx = length(gl_FragCoord.xy - closest) / max(uPixelRatio, 0.5);

  float edgeInner = max(0.0, vHalfWidthPx * (1.0 - uSoftness));
  float alpha = 1.0 - smoothstep(edgeInner, vHalfWidthPx + 1.15, distPx);
  if (alpha < 0.01) discard;

  vec3 col = mix(vColor0, vColor1, t);
  gl_FragColor = vec4(col, alpha * uOpacity);
}
`;

/**
 * Maps normalized pass density [0..1] to an incandescent thermal ski-heatmap ramp:
 * icy cyan -> emerald -> golden yellow -> hot orange -> crimson/white-hot.
 */
export function densityHeatToHex(heat: number): string {
  const h = Math.max(0, Math.min(1, heat));
  const stops: Array<[number, [number, number, number]]> = [
    [0.0, [56, 189, 248]],  // #38bdf8 sky cyan
    [0.28, [34, 197, 94]],  // #22c55e emerald
    [0.55, [250, 204, 21]], // #facc15 amber yellow
    [0.78, [249, 115, 22]], // #f97316 hot orange
    [0.95, [239, 68, 68]],  // #ef4444 crimson
    [1.0, [255, 232, 214]], // white-hot highlight
  ];
  for (let i = 0; i < stops.length - 1; i++) {
    const [t0, c0] = stops[i];
    const [t1, c1] = stops[i + 1];
    if (h <= t1) {
      const f = Math.max(0, Math.min(1, (h - t0) / Math.max(1e-5, t1 - t0)));
      const r = Math.round(c0[0] + (c1[0] - c0[0]) * f);
      const g = Math.round(c0[1] + (c1[1] - c0[1]) * f);
      const b = Math.round(c0[2] + (c1[2] - c0[2]) * f);
      return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
    }
  }
  return '#ef4444';
}

interface SegRecord {
  s: [number, number, number];
  e: [number, number, number];
  c0: THREE.Color;
  c1: THREE.Color;
  w0: number;
  w1: number;
}

function buildHeatmapRibbonGeometry(segments: ReadonlyArray<SegRecord>): THREE.BufferGeometry {
  const n = segments.length;
  const starts = new Float32Array(n * 4 * 3);
  const ends = new Float32Array(n * 4 * 3);
  const corners = new Float32Array(n * 4 * 2);
  const colors0 = new Float32Array(n * 4 * 3);
  const colors1 = new Float32Array(n * 4 * 3);
  const widths = new Float32Array(n * 4 * 2);
  const positions = new Float32Array(n * 4 * 3);
  const indices = new Uint32Array(n * 6);

  const cornerList: ReadonlyArray<[number, number]> = [
    [-1, -1],
    [-1, 1],
    [1, -1],
    [1, 1],
  ];

  for (let i = 0; i < n; i++) {
    const seg = segments[i];
    const vBase = i * 4;
    for (let k = 0; k < 4; k++) {
      const vi = vBase + k;
      const p3 = vi * 3;
      const p2 = vi * 2;
      starts[p3] = seg.s[0];
      starts[p3 + 1] = seg.s[1];
      starts[p3 + 2] = seg.s[2];
      ends[p3] = seg.e[0];
      ends[p3 + 1] = seg.e[1];
      ends[p3 + 2] = seg.e[2];
      positions[p3] = k < 2 ? seg.s[0] : seg.e[0];
      positions[p3 + 1] = k < 2 ? seg.s[1] : seg.e[1];
      positions[p3 + 2] = k < 2 ? seg.s[2] : seg.e[2];
      corners[p2] = cornerList[k][0];
      corners[p2 + 1] = cornerList[k][1];
      colors0[p3] = seg.c0.r;
      colors0[p3 + 1] = seg.c0.g;
      colors0[p3 + 2] = seg.c0.b;
      colors1[p3] = seg.c1.r;
      colors1[p3 + 1] = seg.c1.g;
      colors1[p3 + 2] = seg.c1.b;
      widths[p2] = seg.w0;
      widths[p2 + 1] = seg.w1;
    }
    const iBase = i * 6;
    indices[iBase] = vBase;
    indices[iBase + 1] = vBase + 1;
    indices[iBase + 2] = vBase + 2;
    indices[iBase + 3] = vBase + 2;
    indices[iBase + 4] = vBase + 1;
    indices[iBase + 5] = vBase + 3;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('aStart', new THREE.BufferAttribute(starts, 3));
  geo.setAttribute('aEnd', new THREE.BufferAttribute(ends, 3));
  geo.setAttribute('aCorner', new THREE.BufferAttribute(corners, 2));
  geo.setAttribute('aColor0', new THREE.BufferAttribute(colors0, 3));
  geo.setAttribute('aColor1', new THREE.BufferAttribute(colors1, 3));
  geo.setAttribute('aWidth', new THREE.BufferAttribute(widths, 2));
  geo.setIndex(new THREE.BufferAttribute(indices, 1));
  geo.computeBoundingSphere();
  return geo;
}

export function createThreeHeatmapOverlay(
  ctx: ThreeHeatmapOverlayContext,
): ThreeHeatmapOverlayController {
  const group = new THREE.Group();
  group.name = 'season-heatmap-overlay';
  ctx.scene.add(group);

  let meshes: THREE.Mesh[] = [];
  let materials: THREE.ShaderMaterial[] = [];

  const syncViewport = () => {
    const w = ctx.renderer.domElement.width || window.innerWidth;
    const h = ctx.renderer.domElement.height || window.innerHeight;
    const pr = ctx.renderer.getPixelRatio();
    for (const mat of materials) {
      mat.uniforms.uViewport.value.set(w, h);
      mat.uniforms.uPixelRatio.value = pr;
    }
  };

  const clearMeshes = () => {
    const disposedGeos = new Set<THREE.BufferGeometry>();
    for (const m of meshes) {
      group.remove(m);
      if (!disposedGeos.has(m.geometry)) {
        disposedGeos.add(m.geometry);
        m.geometry.dispose();
      }
      const mat = m.material as THREE.Material;
      mat.dispose();
    }
    meshes = [];
    materials = [];
  };

  const onResize = () => {
    syncViewport();
    ctx.refresh();
  };
  if (typeof window !== 'undefined') {
    window.addEventListener('resize', onResize);
  }

  const setHeatmap = (payload: ThreeHeatmapRenderPayload | null) => {
    clearMeshes();
    if (!payload || !payload.enabled || payload.tracks.length === 0) {
      ctx.refresh();
      return;
    }

    const boundLimit = Math.max(ctx.nearRadius * 1.45, 5500);
    const segments: SegRecord[] = [];
    const maxSegs = 24000;

    for (const trk of payload.tracks) {
      if (trk.points.length < 2) continue;
      const dayCol = new THREE.Color(trk.dayColor);
      const pts = trk.points;

      for (let i = 0; i < pts.length - 1; i++) {
        if (segments.length >= maxSegs) break;
        const p0 = pts[i];
        const p1 = pts[i + 1];
        if (p1.breakBefore) continue;
        const [x0, z0] = ctx.toWorld(p0.lat, p0.lon);
        const [x1, z1] = ctx.toWorld(p1.lat, p1.lon);

        // Skip far-away points belonging to other resorts or teleport jumps
        if (
          Math.abs(x0) > boundLimit ||
          Math.abs(z0) > boundLimit ||
          Math.abs(x1) > boundLimit ||
          Math.abs(z1) > boundLimit
        ) {
          continue;
        }
        const segLen = Math.hypot(x1 - x0, z1 - z0);
        if (segLen < 0.8 || segLen > 450) continue;

        const y0 = ctx.surface(x0, z0) + 3.6;
        const y1 = ctx.surface(x1, z1) + 3.6;

        let c0: THREE.Color;
        let c1: THREE.Color;
        if (payload.colorMode === 'speed') {
          c0 = new THREE.Color(speedToColor(p0.speedKmh));
          c1 = new THREE.Color(speedToColor(p1.speedKmh));
        } else if (payload.colorMode === 'day') {
          c0 = dayCol;
          c1 = dayCol;
        } else {
          c0 = new THREE.Color(densityHeatToHex(p0.heat));
          c1 = new THREE.Color(densityHeatToHex(p1.heat));
        }

        const isLift = p0.segment === 'lift' || p1.segment === 'lift';
        const w0 = isLift ? 1.3 : 1.7 + p0.heat * 2.1;
        const w1 = isLift ? 1.3 : 1.7 + p1.heat * 2.1;

        segments.push({
          s: [x0, y0, z0],
          e: [x1, y1, z1],
          c0,
          c1,
          w0,
          w1,
        });
      }
    }

    if (segments.length === 0) {
      ctx.refresh();
      return;
    }

    const w = ctx.renderer.domElement.width || window.innerWidth;
    const h = ctx.renderer.domElement.height || window.innerHeight;
    const pr = ctx.renderer.getPixelRatio();

    // Share one BufferGeometry between outer glow halo and crisp core trail
    const ribbonGeo = buildHeatmapRibbonGeometry(segments);

    // Pass 1: Soft outer luminous glow halo
    const glowMat = new THREE.ShaderMaterial({
      vertexShader: HEATMAP_VERT,
      fragmentShader: HEATMAP_FRAG,
      transparent: true,
      depthTest: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -4,
      side: THREE.DoubleSide,
      uniforms: {
        uViewport: { value: new THREE.Vector2(w, h) },
        uPixelRatio: { value: pr },
        uWidthScale: { value: 2.2 },
        uOpacity: { value: 0.34 },
        uSoftness: { value: 0.85 },
      },
    });
    const glowMesh = new THREE.Mesh(ribbonGeo, glowMat);
    glowMesh.frustumCulled = false;
    glowMesh.renderOrder = 22;
    glowMesh.onBeforeRender = (rend) => {
      glowMat.uniforms.uViewport.value.set(
        rend.domElement.width || window.innerWidth,
        rend.domElement.height || window.innerHeight,
      );
      glowMat.uniforms.uPixelRatio.value = rend.getPixelRatio();
    };
    group.add(glowMesh);

    // Pass 2: Crisp core thermal trail
    const coreMat = new THREE.ShaderMaterial({
      vertexShader: HEATMAP_VERT,
      fragmentShader: HEATMAP_FRAG,
      transparent: true,
      depthTest: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -6,
      side: THREE.DoubleSide,
      uniforms: {
        uViewport: { value: new THREE.Vector2(w, h) },
        uPixelRatio: { value: pr },
        uWidthScale: { value: 1.0 },
        uOpacity: { value: 0.92 },
        uSoftness: { value: 0.25 },
      },
    });
    const coreMesh = new THREE.Mesh(ribbonGeo, coreMat);
    coreMesh.frustumCulled = false;
    coreMesh.renderOrder = 23;
    coreMesh.onBeforeRender = (rend) => {
      coreMat.uniforms.uViewport.value.set(
        rend.domElement.width || window.innerWidth,
        rend.domElement.height || window.innerHeight,
      );
      coreMat.uniforms.uPixelRatio.value = rend.getPixelRatio();
    };
    group.add(coreMesh);

    meshes = [glowMesh, coreMesh];
    materials = [glowMat, coreMat];
    syncViewport();
    ctx.refresh();
  };

  const destroy = () => {
    if (typeof window !== 'undefined') {
      window.removeEventListener('resize', onResize);
    }
    clearMeshes();
    ctx.scene.remove(group);
  };

  return { setHeatmap, destroy };
}
