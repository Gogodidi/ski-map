import * as THREE from 'three';
import type { TerrainHeightSampler } from '../core/heightSampler.ts';
import {
  polylineLength2D,
  resamplePolylineXZ,
  smoothPolylineXZ,
  type LocalProjection,
} from '../core/projection.ts';
import type {
  GeoFeature,
  LiftProperties,
  PisteMapResponse,
  PisteProperties,
} from '../types/pack.ts';
import type {
  CatalogEntry,
  EndpointAt,
  PlannedRoute,
  RouteStep,
} from '../ui/resort/view/resortViewTypes.ts';
import {
  buildCarrierGeometry,
  buildStationGeometry,
  buildTowerHeadGeometry,
  buildTowerMastGeometry,
  createLiftSurfaceMaterial,
  inferLiftHood,
  inferLiftSeats,
  type CarrierArchetype,
} from './liftGeometry.ts';
import { chainStops, type ChainStop, type RouteChain } from './routeChain.ts';

import { buildRunLabels, type RunLabel } from './runLabels.ts';

interface InternalEdge {
  id: string;
  kind: 'piste' | 'lift';
  name: string;
  level: number;
  liftType: string;
  occupancy: number | null;
  bubble: boolean | null;
  length: number;
  top: number;
  bottom: number;
  seconds: number | null;
  points3D: Array<[number, number, number]>;
  groundYOffset: number;
  twoWay?: boolean;
  startLatLon: { lat: number; lon: number };
  endLatLon: { lat: number; lon: number };
  startXZ: [number, number];
  endXZ: [number, number];
  pickMesh: THREE.Mesh;
}

interface LiftSpan {
  a: THREE.Vector3;
  b: THREE.Vector3;
  length: number;
  angle: number;
}

interface AnimatedCarrier {
  edge: InternalEdge;
  archetypeKey: string;
  isCabin: boolean;
  progress: number;
  dir: 1 | -1;
  speedMps: number;
  spans: LiftSpan[];
  totalSpanLen: number;
  sideOffset: number;
  stationMargin: number;
  pos: THREE.Vector3;
  yaw: number;
}

export interface LiftCableInfo {
  edge: InternalEdge;
  spans: LiftSpan[];
  totalSpanLen: number;
  gauge: number;
  archetypeKey: string;
  archetype: CarrierArchetype;
  isCabin: boolean;
}

export interface FlightSample {
  pos: THREE.Vector3;
  length: number;
  stepIndex: number;
}

export interface FlightLiftSegment {
  edgeId: string;
  info: LiftCableInfo;
  stepIndex: number;
  fromDist: number;
  toDist: number;
  sign: 1 | -1;
  gap: number;
  nearDist: number;
  l0: number;
  l1: number;
}

export interface FlightPathResult {
  samples: FlightSample[];
  totalWeightedLength: number;
  durationSec: number;
  liftSegments: FlightLiftSegment[];
  routeBox: THREE.Box3;
  stepLengthSpans: Map<number, [number, number]>;
}

export function sampleFlightPath(
  path: FlightPathResult,
  dist: number,
): { pos: THREE.Vector3; stepIndex: number } {
  const samples = path.samples;
  if (samples.length === 0) {
    return { pos: new THREE.Vector3(), stepIndex: 0 };
  }
  if (dist <= samples[0].length) {
    return { pos: samples[0].pos.clone(), stepIndex: samples[0].stepIndex };
  }
  const last = samples[samples.length - 1];
  if (dist >= last.length) {
    return { pos: last.pos.clone(), stepIndex: last.stepIndex };
  }
  let lo = 0;
  let hi = samples.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (samples[mid].length < dist) lo = mid;
    else hi = mid;
  }
  const s0 = samples[lo];
  const s1 = samples[hi];
  const frac = (dist - s0.length) / Math.max(1e-6, s1.length - s0.length);
  return {
    pos: new THREE.Vector3().lerpVectors(s0.pos, s1.pos, frac),
    stepIndex: s1.stepIndex,
  };
}

interface ResolvedPlanStep {
  kind: 'piste' | 'lift' | 'walk';
  stepIndex: number;
  edge?: InternalEdge;
  range?: [number, number];
  ski?: boolean;
  pts: Array<[number, number, number]>;
}

/** European blue run: between green (1) and red (2), so `<= 2` style filters keep working. */
export const BLUE_LEVEL = 1.5;

const LEVEL_HEX: Record<number, number> = {
  0: 0x526b80,
  1: 0x178a4c,
  [BLUE_LEVEL]: 0x1a66d9,
  2: 0xd93a22,
  3: 0x0f1720,
  4: 0xe07b00,
  5: 0x8a7a68, // not blue: blue is a run grade in Europe
};

const RIDE_DOWN_PENALTY_S = 900;
const LIFT_HEX = 0x1f2329;
const ROUTE_HEX = 0x1d6fd8;
/** Where someone skied: a pink no run colour uses. */
const SKIED_HEX = 0xd61f8f;
const FLOWN_HEX = 0xa9d1fb;
const WALK_HEX = 0xf19a24;

const LIFT_DETAIL_DIST = 1350;
const LIFT_DETAIL_FADE_DURATION_SEC = 0.6;
const LIFT_CABLE_BASE_OPACITY = 0.72;
const LIFT_CARRIER_MAX_DIST = 720;
const LIFT_CARRIER_BOUND_RADIUS = 5;

function mapDifficultyToLevel(props: PisteProperties): number {
  const pt = (props.pisteType ?? '').toLowerCase();
  if (pt === 'road') return 5;
  if (pt === 'skitour' || pt === 'hike' || pt === 'nordic') return 4;
  const diff = (props.difficulty ?? '').toLowerCase();
  if (diff === 'easy' || diff === 'novice') return 1;
  if (diff === 'blue') return BLUE_LEVEL;
  if (diff === 'intermediate') return 2;
  if (diff === 'advanced' || diff === 'expert' || diff === 'freeride' || diff === 'extreme') {
    return 3;
  }
  return 0;
}

function liftCableHeight(liftType: string): number {
  if (liftType === 'magic_carpet') return 2.2;
  if (liftType === 'cable_car') return 30;
  if (liftType === 'gondola' || liftType === 'mixed_lift') return 18;
  return 12.5;
}

function liftHalfGauge(liftType: string): number {
  if (liftType === 'cable_car') return 5.5;
  if (liftType === 'gondola' || liftType === 'mixed_lift') return 3.2;
  return 2.4;
}

function pickLocalizedName(
  primary: string | null,
  names: Record<string, string> | undefined,
  locale: string,
): string {
  if (names) {
    if (names[locale]) return names[locale];
    if (locale.startsWith('zh') && (names['zh-Hant'] || names['zh-TW'] || names.zh)) {
      return names['zh-Hant'] || names['zh-TW'] || names.zh;
    }
    if (locale === 'ja' && names.ja) return names.ja;
    if (locale === 'en' && names.en) return names.en;
  }
  return primary ?? '';
}

export function isAreaOnlyPisteFeature(
  feature: GeoFeature<PisteProperties>,
  line: ReadonlyArray<readonly [number, number]>,
  level: number,
): boolean {
  if (feature.geometry.type === 'Polygon') return true;
  if (level > 3 || line.length < 4) return false;
  const first = line[0];
  const last = line[line.length - 1];
  return Math.abs(first[0] - last[0]) < 1e-5 && Math.abs(first[1] - last[1]) < 1e-5;
}

function extractLines(feature: GeoFeature<unknown>): Array<Array<[number, number]>> {
  const geom = feature.geometry;
  if (geom.type === 'LineString') {
    return geom.coordinates.length >= 2 ? [geom.coordinates] : [];
  }
  if (geom.type === 'MultiLineString') {
    return geom.coordinates.filter((line) => line.length >= 2);
  }
  if (geom.type === 'Polygon') {
    const outer = geom.coordinates[0];
    return outer && outer.length >= 3 ? [outer] : [];
  }
  return [];
}

function sliceEdgePoints(
  edge: InternalEdge,
  range?: [number, number],
): Array<[number, number, number]> {
  if (!range) return edge.points3D;
  const maxIdx = edge.points3D.length - 1;
  const r0 = Math.max(0, Math.min(maxIdx, range[0]));
  const r1 = Math.max(0, Math.min(maxIdx, range[1]));
  if (r0 <= r1) {
    return edge.points3D.slice(r0, r1 + 1);
  }
  return edge.points3D.slice(r1, r0 + 1).reverse();
}

/* -------------------------------------------------------------------------- */
/*  SDF polyline shaders (with SPLIT flight progress coloring)                */
/* -------------------------------------------------------------------------- */

function buildSdfSegmentGeometry(
  polylines: ReadonlyArray<{
    pts: ReadonlyArray<[number, number, number]>;
    yOffset: number;
    progressSpan?: [number, number];
    color?: number;
    colors?: ReadonlyArray<number>;
  }>,
  dashed = false,
  useVertexColor = false,
): THREE.BufferGeometry {
  let segCount = 0;
  for (const pl of polylines) {
    if (pl.pts.length >= 2) segCount += pl.pts.length - 1;
  }

  const pos = new Float32Array(segCount * 6 * 3);
  const aStart = new Float32Array(segCount * 6 * 3);
  const aEnd = new Float32Array(segCount * 6 * 3);
  const aCorner = new Float32Array(segCount * 6 * 2);
  const aProgress = new Float32Array(segCount * 6);
  const aSpan = dashed ? new Float32Array(segCount * 6 * 2) : null;
  const aColor = useVertexColor ? new Float32Array(segCount * 6 * 3) : null;
  const srgbCache = useVertexColor ? new Map<number, THREE.Color>() : null;
  const getSrgb = (hex: number): THREE.Color => {
    let cached = srgbCache!.get(hex);
    if (!cached) {
      cached = new THREE.Color(hex).convertLinearToSRGB();
      srgbCache!.set(hex, cached);
    }
    return cached;
  };

  const corners: ReadonlyArray<[number, number]> = [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [-1, 1],
    [1, -1],
    [1, 1],
  ];

  let vIdx = 0;
  for (const pl of polylines) {
    const { pts, yOffset, progressSpan, color, colors } = pl;
    if (pts.length < 2) continue;

    let totalLen = 0;
    const segLens: number[] = [];
    for (let i = 0; i < pts.length - 1; i += 1) {
      const [x0, y0, z0] = pts[i];
      const [x1, y1, z1] = pts[i + 1];
      const segLen = Math.hypot(x1 - x0, y1 - y0, z1 - z0);
      segLens.push(segLen);
      totalLen += segLen;
    }
    const safeTotal = Math.max(1e-4, totalLen);
    const pStart = progressSpan ? progressSpan[0] : 0;
    const pEnd = progressSpan ? progressSpan[1] : 1;

    let cum = 0;
    for (let i = 0; i < pts.length - 1; i += 1) {
      const [x0, y0, z0] = pts[i];
      const [x1, y1, z1] = pts[i + 1];
      const segLen = segLens[i];
      const s0 = cum;
      const s1 = cum + segLen;
      cum = s1;

      const prog0 = pStart + (pEnd - pStart) * (s0 / safeTotal);
      const prog1 = pStart + (pEnd - pStart) * (s1 / safeTotal);
      const col0 = aColor ? getSrgb(colors?.[i] ?? color ?? 0xffffff) : null;
      const col1 = aColor ? getSrgb(colors?.[i + 1] ?? color ?? 0xffffff) : null;

      for (const [cx, cy] of corners) {
        const p3 = vIdx * 3;
        const p2 = vIdx * 2;
        pos[p3] = x0;
        pos[p3 + 1] = y0 + yOffset;
        pos[p3 + 2] = z0;

        aStart[p3] = x0;
        aStart[p3 + 1] = y0 + yOffset;
        aStart[p3 + 2] = z0;

        aEnd[p3] = x1;
        aEnd[p3 + 1] = y1 + yOffset;
        aEnd[p3 + 2] = z1;

        aCorner[p2] = cx;
        aCorner[p2 + 1] = cy;
        aProgress[vIdx] = cx > 0 ? prog1 : prog0;

        if (aSpan) {
          aSpan[p2] = s0;
          aSpan[p2 + 1] = s1;
        }
        if (aColor && col0 && col1) {
          const c = cx > 0 ? col1 : col0;
          aColor[p3] = c.r;
          aColor[p3 + 1] = c.g;
          aColor[p3 + 2] = c.b;
        }
        vIdx += 1;
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aStart', new THREE.BufferAttribute(aStart, 3));
  geo.setAttribute('aEnd', new THREE.BufferAttribute(aEnd, 3));
  geo.setAttribute('aCorner', new THREE.BufferAttribute(aCorner, 2));
  geo.setAttribute('aProgress', new THREE.BufferAttribute(aProgress, 1));
  if (aSpan) {
    geo.setAttribute('aSpan', new THREE.BufferAttribute(aSpan, 2));
  }
  if (aColor) {
    geo.setAttribute('aColor', new THREE.BufferAttribute(aColor, 3));
  }
  geo.computeBoundingSphere();
  return geo;
}

const SDF_VERT = /* glsl */ `
attribute vec3 aStart;
attribute vec3 aEnd;
attribute vec2 aCorner;
attribute float aProgress;
#ifdef USE_VERTEX_COLOR
attribute vec3 aColor;
varying vec3 vColor;
#endif
#ifdef DASHED
attribute vec2 aSpan;
varying vec2 vSpan;
#endif

uniform vec2 uViewport;
uniform float uPixelRatio;
uniform float uZoomRadius;
uniform float uWidthMode;
uniform float uWidthScale;
uniform float uHaloPx;

varying vec2 vP0;
varying vec2 vP1;
varying float vHalfW;
varying float vProgress;

void main() {
  #ifdef USE_VERTEX_COLOR
  vColor = aColor;
  #endif
  #ifdef DASHED
  vSpan = aSpan;
  #endif
  vProgress = aProgress;
  mat4 mvp = projectionMatrix * modelViewMatrix;
  vec4 ca = mvp * vec4(aStart, 1.0);
  vec4 cb = mvp * vec4(aEnd, 1.0);

  if (ca.w < 1.0 && cb.w < 1.0) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    vP0 = vec2(-9999.0);
    vP1 = vec2(-9999.0);
    vHalfW = 1.0;
    return;
  }

  if (ca.w < 1.0) {
    float t = (1.0 - ca.w) / (cb.w - ca.w);
    ca = mix(ca, cb, t);
  } else if (cb.w < 1.0) {
    float t = (1.0 - cb.w) / (ca.w - cb.w);
    cb = mix(cb, ca, t);
  }

  float z = clamp(1350.0 / max(uZoomRadius, 1.0), 0.0, 1.0);
  float halfW = uWidthMode > 1.5
    ? mix(1.65, 2.75, z) * uWidthScale
    : mix(1.05, 3.5, z) * uWidthScale;

  vec2 s0 = (ca.xy / ca.w * 0.5 + 0.5) * uViewport;
  vec2 s1 = (cb.xy / cb.w * 0.5 + 0.5) * uViewport;
  vec2 dir = s1 - s0;
  float len = length(dir);
  dir = len > 0.001 ? dir / len : vec2(1.0, 0.0);
  vec2 perp = vec2(-dir.y, dir.x);

  float pad = halfW + uHaloPx + 1.8;
  float along = aCorner.x > 0.0 ? len + pad : -pad;
  vec2 ptPx = s0 + dir * along + perp * (aCorner.y * pad);
  vec2 ndc = (ptPx / uViewport) * 2.0 - 1.0;

  float tEnd = clamp(aCorner.x * 0.5 + 0.5, 0.0, 1.0);
  float cw = mix(ca.w, cb.w, tEnd);
  float cz = mix(ca.z, cb.z, tEnd);
  gl_Position = vec4(ndc * cw, cz, cw);
  vP0 = s0 * uPixelRatio;
  vP1 = s1 * uPixelRatio;
  vHalfW = halfW * uPixelRatio;
}
`;

const SDF_FRAG = /* glsl */ `
uniform vec3 uColor;
uniform vec3 uFlownColor;
uniform vec3 uHaloColor;
uniform float uPixelRatio;
uniform float uOpacity;
uniform float uMuted;
uniform float uHaloPx;
uniform float uEdgePass;
uniform float uFlightProgress;
#ifdef DASHED
uniform float uZoomRadius;
#endif

varying vec2 vP0;
varying vec2 vP1;
varying float vHalfW;
varying float vProgress;
#ifdef USE_VERTEX_COLOR
varying vec3 vColor;
#endif
#ifdef DASHED
varying vec2 vSpan;
#endif

void main() {
  vec2 px = gl_FragCoord.xy;
  vec2 ab = vP1 - vP0;
  float lenSq = max(dot(ab, ab), 0.0001);
  float t = clamp(dot(px - vP0, ab) / lenSq, 0.0, 1.0);
  vec2 closest = vP0 + ab * t;
  float d = length(px - closest);

  #ifdef DASHED
  float distAlong = mix(vSpan.x, vSpan.y, t);
  float dashLen = max(14.0, uZoomRadius * 0.011);
  bool inGap = mod(distAlong, dashLen * 1.6667) > dashLen;
  #endif

  #ifdef USE_VERTEX_COLOR
  vec3 baseColor = vColor;
  #else
  vec3 baseColor = uColor;
  #endif
  #ifdef DASHED
  // Railway style: white sleepers inside a dark edge, so a lift reads on snow and on forest
  if (inGap) baseColor = mix(uHaloColor, uColor, smoothstep(vHalfW * 0.55, vHalfW * 0.8, d));
  #endif
  vec3 activeColor = baseColor;
  if (uFlightProgress >= 0.0) {
    float flownMask = 1.0 - smoothstep(uFlightProgress - 0.004, uFlightProgress + 0.004, vProgress);
    activeColor = mix(baseColor, uFlownColor, flownMask);
  }

  // Left out in the legend: close to grey, so the eye goes to what is still on
  if (uMuted > 0.0) {
    float grey = dot(activeColor, vec3(0.299, 0.587, 0.114));
    activeColor = mix(activeColor, vec3(mix(grey, 0.62, 0.5)), uMuted);
  }

  float aa = 0.72 / max(uPixelRatio, 1.0) * uPixelRatio;
  float coreAlpha = 1.0 - smoothstep(max(0.0, vHalfW - aa), vHalfW + aa, d);
  float haloW = uHaloPx * uPixelRatio;

  if (haloW > 0.05) {
    float outer = vHalfW + haloW;
    float haloAlpha = 1.0 - smoothstep(max(0.0, outer - aa), outer + aa, d);
    if (haloAlpha < 0.02) discard;
    if (uEdgePass < 0.5) {
      if (coreAlpha < 0.97) discard;
      gl_FragColor = vec4(activeColor, uOpacity);
    } else if (uEdgePass < 1.5) {
      if (coreAlpha >= 0.97 || haloAlpha < 0.97) discard;
      vec3 col = mix(uHaloColor, activeColor, coreAlpha);
      gl_FragColor = vec4(col, uOpacity);
    } else {
      if (haloAlpha >= 0.97) discard;
      vec3 col = mix(uHaloColor, activeColor, coreAlpha);
      gl_FragColor = vec4(col, haloAlpha * uOpacity);
    }
    return;
  }

  if (coreAlpha < 0.008) discard;
  if (uEdgePass < 0.5) {
    if (coreAlpha < 0.97) discard;
    gl_FragColor = vec4(activeColor, uOpacity);
  } else {
    if (coreAlpha >= 0.97) discard;
    gl_FragColor = vec4(activeColor, coreAlpha * uOpacity);
  }
}
`;

function createSdfMaterial(opts: {
  color: number;
  flownColor?: number;
  haloColor?: number;
  widthMode: 1 | 2;
  widthScale?: number;
  haloPx?: number;
  opacity?: number;
  dashed?: boolean;
  useVertexColor?: boolean;
  depthTest?: boolean;
  edgePass: 0 | 1 | 2;
  stencilBit: number;
}): THREE.ShaderMaterial {
  // Raw ShaderMaterial bypasses Three.js #include <colorspace_fragment>, so convert to sRGB explicitly
  const srgbColor = new THREE.Color(opts.color).convertLinearToSRGB();
  const srgbFlown = new THREE.Color(opts.flownColor ?? FLOWN_HEX).convertLinearToSRGB();
  const srgbHalo = new THREE.Color(opts.haloColor ?? 0xffffff).convertLinearToSRGB();
  const defines: Record<string, string> = {};
  if (opts.dashed) defines.DASHED = '';
  if (opts.useVertexColor) defines.USE_VERTEX_COLOR = '';
  const isSolidPass = opts.edgePass === 0 || (opts.edgePass === 1 && (opts.haloPx ?? 0) > 0.05);
  return new THREE.ShaderMaterial({
    vertexShader: SDF_VERT,
    fragmentShader: SDF_FRAG,
    transparent: true,
    depthTest: opts.depthTest ?? true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -4,
    side: THREE.DoubleSide,
    // Three.js ties GL_STENCIL_TEST to material.stencilWrite, so keep it true
    // on the AA fringe pass and gate actual stencil writes via writeMask / zPass.
    stencilWrite: true,
    stencilWriteMask: isSolidPass ? opts.stencilBit : 0,
    stencilRef: opts.stencilBit,
    stencilFuncMask: opts.stencilBit,
    stencilFunc: THREE.NotEqualStencilFunc,
    stencilFail: THREE.KeepStencilOp,
    stencilZFail: THREE.KeepStencilOp,
    stencilZPass: isSolidPass ? THREE.ReplaceStencilOp : THREE.KeepStencilOp,
    defines,
    uniforms: {
      uViewport: { value: new THREE.Vector2(1280, 720) },
      uPixelRatio: { value: 1 },
      uZoomRadius: { value: 6000 },
      uWidthMode: { value: opts.widthMode },
      uWidthScale: { value: opts.widthScale ?? 1.0 },
      uHaloPx: { value: opts.haloPx ?? 0 },
      uEdgePass: { value: opts.edgePass },
      uColor: { value: srgbColor },
      uFlownColor: { value: srgbFlown },
      uHaloColor: { value: srgbHalo },
      uOpacity: { value: opts.opacity ?? 0.83 },
      uFlightProgress: { value: -1.0 },
      uMuted: { value: 0 },
    },
  });
}

function buildFlatPickGeometry(
  pts: ReadonlyArray<[number, number, number]>,
  halfWidth: number,
  yOffset: number,
): THREE.BufferGeometry {
  const count = pts.length;
  const positions = new Float32Array((count - 1) * 6 * 3);
  let ptr = 0;
  for (let i = 0; i < count - 1; i += 1) {
    const [x0, y0, z0] = pts[i];
    const [x1, y1, z1] = pts[i + 1];
    const dx = x1 - x0;
    const dz = z1 - z0;
    const len = Math.hypot(dx, dz) || 1;
    const nx = (-dz / len) * halfWidth;
    const nz = (dx / len) * halfWidth;

    positions[ptr++] = x0 + nx; positions[ptr++] = y0 + yOffset; positions[ptr++] = z0 + nz;
    positions[ptr++] = x0 - nx; positions[ptr++] = y0 + yOffset; positions[ptr++] = z0 - nz;
    positions[ptr++] = x1 + nx; positions[ptr++] = y1 + yOffset; positions[ptr++] = z1 + nz;
    positions[ptr++] = x1 + nx; positions[ptr++] = y1 + yOffset; positions[ptr++] = z1 + nz;
    positions[ptr++] = x0 - nx; positions[ptr++] = y0 + yOffset; positions[ptr++] = z0 - nz;
    positions[ptr++] = x1 - nx; positions[ptr++] = y1 + yOffset; positions[ptr++] = z1 - nz;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.computeBoundingSphere();
  return geo;
}

function makePinMesh(isStart: boolean): THREE.Group {
  const group = new THREE.Group();
  group.name = isStart ? 'route-start-pin' : 'route-end-pin';
  const accentColor = isStart ? 0x10b981 : 0xef4444;

  // Soft contact shadow disc
  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(15, 32),
    new THREE.MeshBasicMaterial({
      color: 0x0f172a,
      transparent: true,
      opacity: 0.2,
      depthTest: false,
      depthWrite: false,
    }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 5.8;
  shadow.renderOrder = 22;
  group.add(shadow);

  // Subtle pulsing outer halo ring
  const pulseRing = new THREE.Mesh(
    new THREE.RingGeometry(11.5, 16.0, 32),
    new THREE.MeshBasicMaterial({
      color: accentColor,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.45,
      depthTest: false,
      depthWrite: false,
    }),
  );
  pulseRing.name = 'pin-pulse';
  pulseRing.rotation.x = -Math.PI / 2;
  pulseRing.position.y = 5.9;
  pulseRing.renderOrder = 22.5;
  group.add(pulseRing);

  // Crisp white outer casing disc
  const casing = new THREE.Mesh(
    new THREE.CircleGeometry(11.5, 32),
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.98,
      depthTest: false,
      depthWrite: false,
    }),
  );
  casing.rotation.x = -Math.PI / 2;
  casing.position.y = 6.0;
  casing.renderOrder = 23;
  group.add(casing);

  // Colored inner core disc
  const core = new THREE.Mesh(
    new THREE.CircleGeometry(7.8, 32),
    new THREE.MeshBasicMaterial({
      color: accentColor,
      depthTest: false,
      depthWrite: false,
    }),
  );
  core.rotation.x = -Math.PI / 2;
  core.position.y = 6.1;
  core.renderOrder = 24;
  group.add(core);

  // Minimal center distinction glyph (dot = start, square = finish)
  const glyphGeo = isStart
    ? new THREE.CircleGeometry(2.8, 24)
    : new THREE.PlaneGeometry(5.2, 5.2);
  const glyph = new THREE.Mesh(
    glyphGeo,
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      depthTest: false,
      depthWrite: false,
    }),
  );
  glyph.rotation.x = -Math.PI / 2;
  glyph.position.y = 6.2;
  glyph.renderOrder = 25;
  group.add(glyph);

  return group;
}

function estimateDurationSeconds(
  kind: 'piste' | 'lift',
  lengthM: number,
  level: number,
  liftType: string,
  occupancy: number | null,
  bubble: boolean | null,
  explicitSeconds: number | null,
): number {
  if (explicitSeconds !== null && explicitSeconds > 0) return explicitSeconds;
  if (kind === 'lift') {
    if (liftType === 'cable_car') return lengthM / 7.5 + 90;
    if (liftType === 'gondola' || liftType === 'mixed_lift') return lengthM / 5.0 + 60;
    if (liftType === 'magic_carpet') return Math.max(10, lengthM / 0.9);
    if (liftType === 'chair_lift') {
      const highSpeed = (occupancy !== null && occupancy >= 4) || Boolean(bubble);
      return highSpeed ? lengthM / 4.2 + 45 : lengthM / 2.2 + 40;
    }
    return lengthM / 2.5 + 35;
  }
  if (level === 1) return Math.max(15, lengthM / 4.2);
  if (level === BLUE_LEVEL) return Math.max(15, lengthM / 5.0);
  if (level === 2) return Math.max(15, lengthM / 5.5);
  if (level === 3) return Math.max(15, lengthM / 4.8);
  return Math.max(15, lengthM / 5.0);
}

function buildCumLengths(pts: ReadonlyArray<[number, number, number]>): {
  cum: number[];
  total: number;
} {
  const cum: number[] = [0];
  let total = 0;
  for (let i = 1; i < pts.length; i += 1) {
    total += Math.hypot(
      pts[i][0] - pts[i - 1][0],
      pts[i][1] - pts[i - 1][1],
      pts[i][2] - pts[i - 1][2],
    );
    cum.push(total);
  }
  return { cum, total };
}

function bridgePoints3D(
  a: [number, number, number],
  b: [number, number, number],
  sampler: TerrainHeightSampler,
  liftAtEnd: 'none' | 'start' | 'end',
): Array<[number, number, number]> {
  const dist3D = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  if (dist3D <= 0.25) return [];
  const horizDist = Math.hypot(b[0] - a[0], b[2] - a[2]);
  const segs = Math.max(2, Math.ceil(horizDist / 6));
  const out: Array<[number, number, number]> = [];
  for (let k = 1; k < segs; k += 1) {
    const t = k / segs;
    const x = a[0] + (b[0] - a[0]) * t;
    const z = a[2] + (b[2] - a[2]) * t;
    const gy = sampler.sampleHeight(x, z) + 5;
    const ly = a[1] + (b[1] - a[1]) * t;
    let y = gy;
    if (liftAtEnd === 'end') {
      const w = t * t * (3 - 2 * t);
      y = Math.max(gy, gy * (1 - w) + ly * w);
    } else if (liftAtEnd === 'start') {
      const w = (1 - t) * (1 - t) * (3 - 2 * (1 - t));
      y = Math.max(gy, gy * (1 - w) + ly * w);
    }
    out.push([x, y, z]);
  }
  return out;
}

function resampleColoredPolyline3D(
  pts: Array<[number, number, number]>,
  colors: number[],
  stepM: number,
): { pts: Array<[number, number, number]>; colors: number[] } {
  if (pts.length < 2) return { pts, colors };
  const outPts: Array<[number, number, number]> = [[pts[0][0], pts[0][1], pts[0][2]]];
  const outCols: number[] = [colors[0] ?? 0xffffff];
  for (let i = 0; i < pts.length - 1; i += 1) {
    const a = pts[i];
    const b = pts[i + 1];
    const c0 = colors[i] ?? 0xffffff;
    const c1 = colors[i + 1] ?? c0;
    const segLen = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const steps = Math.max(1, Math.ceil(segLen / stepM));
    for (let k = 1; k <= steps; k += 1) {
      const t = k / steps;
      outPts.push([
        a[0] + (b[0] - a[0]) * t,
        a[1] + (b[1] - a[1]) * t,
        a[2] + (b[2] - a[2]) * t,
      ]);
      outCols.push(t < 0.5 ? c0 : c1);
    }
  }
  return { pts: outPts, colors: outCols };
}

function smoothPolyline3D(
  pts: Array<[number, number, number]>,
  passes = 2,
): Array<[number, number, number]> {
  const n = pts.length;
  if (n < 4) return pts;
  let cur = pts.map((p): [number, number, number] => [p[0], p[1], p[2]]);
  for (let pass = 0; pass < passes; pass += 1) {
    const next = cur.map((p): [number, number, number] => [p[0], p[1], p[2]]);
    for (let i = 1; i < n - 1; i += 1) {
      next[i] = [
        cur[i - 1][0] * 0.25 + cur[i][0] * 0.5 + cur[i + 1][0] * 0.25,
        cur[i - 1][1] * 0.25 + cur[i][1] * 0.5 + cur[i + 1][1] * 0.25,
        cur[i - 1][2] * 0.25 + cur[i][2] * 0.5 + cur[i + 1][2] * 0.25,
      ];
    }
    cur = next;
  }
  return cur;
}

function samplePolylineAtDist(
  pts: ReadonlyArray<[number, number, number]>,
  cum: ReadonlyArray<number>,
  dist: number,
  outPos: THREE.Vector3,
): number {
  const total = cum[cum.length - 1] || 1;
  const clamped = Math.max(0, Math.min(total, dist));
  let idx = 1;
  while (idx < cum.length - 1 && cum[idx] < clamped) idx += 1;
  const prevD = cum[idx - 1];
  const segD = Math.max(1e-4, cum[idx] - prevD);
  const t = (clamped - prevD) / segD;
  const p0 = pts[idx - 1];
  const p1 = pts[idx];
  outPos.set(
    p0[0] + (p1[0] - p0[0]) * t,
    p0[1] + (p1[1] - p0[1]) * t,
    p0[2] + (p1[2] - p0[2]) * t,
  );
  return Math.atan2(p1[0] - p0[0], p1[2] - p0[2]);
}

function sampleLiftCable(
  spans: ReadonlyArray<LiftSpan>,
  totalSpanLen: number,
  gauge: number,
  distAlong: number,
  dir: 1 | -1,
  outPos: THREE.Vector3,
): { pos: THREE.Vector3; yaw: number } | null {
  if (spans.length === 0) return null;
  let rem = Math.max(0, Math.min(totalSpanLen, distAlong));
  let si = 0;
  while (si < spans.length - 1 && rem > spans[si].length) {
    rem -= spans[si].length;
    si += 1;
  }
  const sp = spans[si];
  const frac = Math.max(0, Math.min(1, rem / Math.max(1, sp.length)));
  const sag = 4 * frac * (1 - frac) * Math.min(0.014 * sp.length, 1.6);
  const sideOffset = dir * gauge;
  const ox = Math.cos(sp.angle) * sideOffset;
  const oz = -Math.sin(sp.angle) * sideOffset;
  outPos.set(
    sp.a.x + (sp.b.x - sp.a.x) * frac + ox,
    sp.a.y + (sp.b.y - sp.a.y) * frac - sag,
    sp.a.z + (sp.b.z - sp.a.z) * frac + oz,
  );
  return { pos: outPos, yaw: sp.angle };
}

function catmullRomSample(
  pts: ReadonlyArray<[number, number, number]>,
  stepM = 3,
): Array<[number, number, number]> {
  const out: Array<[number, number, number]> = [];
  if (pts.length === 0) return out;
  const pushPt = (x: number, y: number, z: number) => {
    const last = out[out.length - 1];
    if (last && Math.hypot(x - last[0], y - last[1], z - last[2]) < 0.01) return;
    out.push([x, y, z]);
  };
  for (let i = 0; i < pts.length - 1; i += 1) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(pts.length - 1, i + 2)];
    pushPt(p1[0], p1[1], p1[2]);
    const segLen = Math.hypot(p2[0] - p1[0], p2[1] - p1[1], p2[2] - p1[2]);
    const divs = Math.ceil(segLen / stepM);
    for (let k = 1; k < divs; k += 1) {
      const t = k / divs;
      const t2 = t * t;
      const t3 = t2 * t;
      const x =
        0.5 *
        (2 * p1[0] +
          (p2[0] - p0[0]) * t +
          (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 +
          (3 * p1[0] - p0[0] - 3 * p2[0] + p3[0]) * t3);
      const y =
        0.5 *
        (2 * p1[1] +
          (p2[1] - p0[1]) * t +
          (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 +
          (3 * p1[1] - p0[1] - 3 * p2[1] + p3[1]) * t3);
      const z =
        0.5 *
        (2 * p1[2] +
          (p2[2] - p0[2]) * t +
          (2 * p0[2] - 5 * p1[2] + 4 * p2[2] - p3[2]) * t2 +
          (3 * p1[2] - p0[2] - 3 * p2[2] + p3[2]) * t3);
      pushPt(x, y, z);
    }
  }
  const tail = pts[pts.length - 1];
  pushPt(tail[0], tail[1], tail[2]);
  return out;
}

interface GraphArc {
  to: number;
  cost: number;
  step: RouteStep;
  dropM: number;
  penaltyS?: number;
}

/** What each run or lift takes up in a geometry they share, in order. */
interface LineParts {
  geo: THREE.BufferGeometry;
  parts: Array<{ id: string; count: number }>;
}

/** As buildSdfSegmentGeometry lays them out: two triangles for each stretch. */
const segmentParts = (lines: ReadonlyArray<{ id: string; pts: readonly unknown[] }>): LineParts['parts'] =>
  lines.map(({ id, pts }) => ({ id, count: Math.max(0, pts.length - 1) * 6 }));

function placeLiftParts(mesh: THREE.InstancedMesh, matrices: readonly THREE.Matrix4[]): void {
  matrices.forEach((m, i) => mesh.setMatrixAt(i, m));
  mesh.count = matrices.length;
  mesh.visible = matrices.length > 0;
  mesh.instanceMatrix.needsUpdate = true;
}

/** Kinds switched off in the legend stay on the map as faint grey lines. */
const OFF_OPACITY = 0.4;
const OFF_GREY = 0.85;
/** Going through a closed run or lift is worth any way round it, but still better than no way at all. */
const CLOSED_COST = 100;

function avoiding(
  adj: ReadonlyMap<number, readonly GraphArc[]>,
  closed: ReadonlySet<string>,
): Map<number, readonly GraphArc[]> {
  const dearer = (arc: GraphArc): GraphArc => {
    if (!arc.step.id || !closed.has(arc.step.id)) return arc;
    const extra = arc.cost * CLOSED_COST;
    return { ...arc, cost: arc.cost + extra, penaltyS: (arc.penaltyS ?? 0) + extra };
  };
  return new Map([...adj].map(([node, arcs]) => [node, arcs.map(dearer)]));
}

/** How far a point is from a line on the map, and how far along the line that is (0 to 1). */
function nearestOnLine(
  pts: ReadonlyArray<readonly [number, number, number]>,
  x: number,
  z: number,
): { distance: number; along: number } {
  let total = 0;
  let distance = Infinity;
  let at = 0;
  for (let i = 1; i < pts.length; i += 1) {
    const [ax, , az] = pts[i - 1];
    const dx = pts[i][0] - ax;
    const dz = pts[i][2] - az;
    const length = Math.hypot(dx, dz);
    const t = length > 0 ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / length ** 2)) : 0;
    const d = Math.hypot(ax + dx * t - x, az + dz * t - z);
    if (d < distance) {
      distance = d;
      at = total + length * t;
    }
    total += length;
  }
  return { distance, along: total > 0 ? at / total : 0 };
}

interface RouteNetwork {
  nodeCoords: Array<[number, number, number]>;
  edgeStartNodes: Map<string, number>;
  edgeEndNodes: Map<string, number>;
  adj: Map<number, GraphArc[]>;
}

const ROUTE_NETWORK_CACHE_SIZE = 4;
/** How far a place to stop at may be from a run that passes it, and from a junction or lift station. */
const PLACE_RUN_M = 160;
const PLACE_NODE_M = 200;

const pathLength = (pts: ReadonlyArray<readonly [number, number, number]>): number =>
  pts.reduce((sum, [x, , z], i) => (i === 0 ? 0 : sum + Math.hypot(x - pts[i - 1][0], z - pts[i - 1][2])), 0);

export class CleanPisteGraph {
  readonly root = new THREE.Group();
  readonly pistesGroup = new THREE.Group();
  readonly liftsGroup = new THREE.Group();
  readonly trailsGroup = new THREE.Group();
  readonly roadsGroup = new THREE.Group();
  readonly stationClearZones: Array<{ x: number; z: number; radius: number }> = [];
  private readonly liftOverviewGroup = new THREE.Group();
  private readonly liftDetailGroup = new THREE.Group();
  private readonly overlayGroup = new THREE.Group();
  private readonly skiedGroup = new THREE.Group();
  private readonly skiedDisposables: Array<{ dispose(): void }> = [];

  private readonly edges = new Map<string, InternalEdge>();
  private readonly routeNetworks = new Map<string, RouteNetwork>();
  private runGroupCache: string[][] | null = null;
  private readonly pickTargets: THREE.Object3D[] = [];
  private readonly sdfMaterials: THREE.ShaderMaterial[] = [];
  private readonly planSdfMaterials: THREE.ShaderMaterial[] = [];
  private readonly dimmableMaterials: Array<{
    mat: THREE.ShaderMaterial;
    baseOpacity: number;
    level: number;
  }> = [];
  /** What the rider switched off in the legend. Kept in step with `LegendKey`. */
  private off: ReadonlySet<string> = new Set();
  private readonly liftOverviewMaterials: Array<{ mat: THREE.ShaderMaterial; baseOpacity: number }> = [];
  private readonly disposables: Array<{ dispose(): void }> = [];
  private readonly overlayDisposables: Array<{ dispose(): void }> = [];
  private readonly startPin = makePinMesh(true);
  private readonly endPin = makePinMesh(false);
  private pinAnimTime = 0;
  private pinScale = 1;

  private carriers: AnimatedCarrier[] = [];
  private readonly carrierGroups = new Map<string, THREE.InstancedMesh>();
  private readonly liftCableInfo = new Map<string, LiftCableInfo>();
  private readonly activeFlightLiftIds = new Set<string>();
  private flightGroup: THREE.Group | null = null;
  private flightLiftMeshes: Array<{ seg: FlightLiftSegment; mesh: THREE.InstancedMesh }> = [];
  private flightMarkerDot: THREE.Group | null = null;
  private flightMarkerChildren: Array<{ mesh: THREE.Mesh; pxRadius: number }> = [];
  private flightActive = false;
  private liftSurfaceMat: THREE.ShaderMaterial | null = null;
  private liftCableMat: THREE.LineBasicMaterial | null = null;
  private liftDetailBlend = -1;
  private readonly tmpMatrix = new THREE.Matrix4();
  private readonly tmpQuat = new THREE.Quaternion();
  private readonly tmpPos = new THREE.Vector3();
  private readonly tmpScale = new THREE.Vector3(1, 1, 1);
  private readonly tmpFrustum = new THREE.Frustum();
  private readonly tmpProjScreen = new THREE.Matrix4();
  private readonly tmpSphere = new THREE.Sphere();
  private readonly yAxis = new THREE.Vector3(0, 1, 0);

  private catalogEntries: CatalogEntry[] = [];
  /** Runs and lifts taken off the map, and where each one sits in the shared geometry. */
  private hidden: ReadonlySet<string> = new Set();
  private readonly lineParts: LineParts[] = [];
  private readonly liftParts: Array<{ mesh: THREE.InstancedMesh; matrices: THREE.Matrix4[]; lifts: string[] }> = [];
  private dimmed = false;
  private dimFactor = 0.28;
  private readonly projection: LocalProjection;
  private readonly sampler: TerrainHeightSampler;
  private readonly locale: string;

  constructor(
    pisteMap: PisteMapResponse,
    projection: LocalProjection,
    sampler: TerrainHeightSampler,
    locale: string,
  ) {
    this.projection = projection;
    this.sampler = sampler;
    this.locale = locale;

    this.root.name = 'clean-piste-graph';
    this.pistesGroup.name = 'pistes';
    this.liftsGroup.name = 'lifts';
    this.liftOverviewGroup.name = 'lift-overview';
    this.liftDetailGroup.name = 'lift-detail';
    this.liftDetailGroup.visible = false;
    this.trailsGroup.name = 'trails';
    this.roadsGroup.name = 'roads';
    this.overlayGroup.name = 'route-overlay';

    this.liftsGroup.add(this.liftOverviewGroup, this.liftDetailGroup);

    this.startPin.visible = false;
    this.endPin.visible = false;
    this.overlayGroup.add(this.startPin, this.endPin);

    this.root.add(
      this.roadsGroup,
      this.trailsGroup,
      this.pistesGroup,
      this.liftsGroup,
      this.overlayGroup,
      this.skiedGroup,
    );

    this.build(pisteMap);
  }

  private build(pisteMap: PisteMapResponse): void {
    const pickMat = new THREE.MeshBasicMaterial({ visible: false, side: THREE.DoubleSide });
    this.disposables.push(pickMat);

    // Group pistes by difficulty level for ultra-low draw calls
    const levelPolys = new Map<
      number,
      Array<{ id: string; pts: Array<[number, number, number]>; yOffset: number }>
    >();
    for (let lv = 0; lv <= 5; lv += 1) levelPolys.set(lv, []);
    levelPolys.set(BLUE_LEVEL, []);

    for (const feature of pisteMap.pistes.features as GeoFeature<PisteProperties>[]) {
      const lines = extractLines(feature);
      if (lines.length === 0) continue;
      const line = lines[0];
      const level = mapDifficultyToLevel(feature.properties);
      if (isAreaOnlyPisteFeature(feature, line, level)) continue;
      const xzRaw = line.map(([lon, lat]) => this.projection.latLonToWorld(lat, lon));
      const resampled = level === 5 ? resamplePolylineXZ(xzRaw, 12) : smoothPolylineXZ(xzRaw, level <= 3 ? 6 : 10);
      if (resampled.length < 2) continue;

      let points3D: Array<[number, number, number]> = resampled.map(([x, z]) => [
        x,
        this.sampler.sampleHeight(x, z),
        z,
      ]);

      let startLL = { lat: line[0][1], lon: line[0][0] };
      let endLL = { lat: line[line.length - 1][1], lon: line[line.length - 1][0] };
      if (level <= 3 && points3D[0][1] < points3D[points3D.length - 1][1]) {
        points3D = points3D.reverse();
        const tmp = startLL;
        startLL = endLL;
        endLL = tmp;
      }

      const yOffset = level === 5 ? 2.5 : level === 4 ? 3.2 : 4.2;
      levelPolys.get(level)?.push({ id: feature.id, pts: points3D, yOffset });

      const length = polylineLength2D(points3D.map(([x, , z]) => [x, z]));
      const h0 = points3D[0][1];
      const h1 = points3D[points3D.length - 1][1];
      const name = pickLocalizedName(feature.properties.name, feature.properties.names, this.locale);

      const pickGeo = buildFlatPickGeometry(points3D, level === 4 ? 14 : 18, yOffset);
      const pickMesh = new THREE.Mesh(pickGeo, pickMat);
      pickMesh.userData = { kind: 'piste', id: feature.id };
      this.disposables.push(pickGeo);
      this.pickTargets.push(pickMesh);
      const targetGroup =
        level === 5 ? this.roadsGroup : level === 4 ? this.trailsGroup : this.pistesGroup;
      targetGroup.add(pickMesh);

      this.edges.set(feature.id, {
        id: feature.id,
        kind: 'piste',
        name,
        level,
        liftType: '',
        occupancy: null,
        bubble: null,
        length,
        top: Math.max(h0, h1),
        bottom: Math.min(h0, h1),
        seconds: estimateDurationSeconds('piste', length, level, '', null, null, null),
        points3D,
        groundYOffset: yOffset,
        startLatLon: startLL,
        endLatLon: endLL,
        startXZ: [points3D[0][0], points3D[0][2]],
        endXZ: [points3D[points3D.length - 1][0], points3D[points3D.length - 1][2]],
        pickMesh,
      });
    }

    // Create batched 2-pass stencil-deduplicated borderless SDF ribbon meshes per difficulty level
    for (const [level, polys] of levelPolys.entries()) {
      if (polys.length === 0) continue;
      const isTrail = level === 4;
      const isRoad = level === 5;
      const geo = buildSdfSegmentGeometry(polys, isTrail);
      this.lineParts.push({ geo, parts: segmentParts(polys) });
      const baseOpacity = isRoad ? 0.78 : 0.83;
      const targetGroup = isRoad ? this.roadsGroup : isTrail ? this.trailsGroup : this.pistesGroup;
      const renderBase = isRoad ? 4 : isTrail ? 5 : 6;
      const stencilBit = isRoad ? 1 : isTrail ? 2 : 4;

      for (const pass of [0, 1] as const) {
        const mat = createSdfMaterial({
          color: LEVEL_HEX[level] ?? LEVEL_HEX[0],
          widthMode: 1,
          widthScale: isRoad ? 0.85 : isTrail ? 0.9 : 1.0,
          haloPx: 0,
          opacity: baseOpacity,
          dashed: isTrail,
          edgePass: pass,
          stencilBit,
        });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.frustumCulled = false;
        mesh.renderOrder = renderBase + pass * 0.1;
        this.disposables.push(mat);
        this.sdfMaterials.push(mat);
        this.dimmableMaterials.push({ mat, baseOpacity, level });
        targetGroup.add(mesh);
      }
      this.disposables.push(geo);
    }

    // Lifts: black and white overview lines + catenary haul cables + high-detail towers/heads/stations/carriers
    const liftPolys: Array<{ id: string; pts: Array<[number, number, number]>; yOffset: number }> = [];
    const towerMatrices: THREE.Matrix4[] = [];
    const towerHeadBuckets = new Map<
      string,
      { gauge: number; isHeavy: boolean; matrices: THREE.Matrix4[] }
    >();
    const enclosedStationMatrices: THREE.Matrix4[] = [];
    const openStationMatrices: THREE.Matrix4[] = [];
    const haulCablePositions: number[] = [];
    const haulCableParts: LineParts['parts'] = [];
    const liftOf = new Map<THREE.Matrix4, string>();
    const carrierBuckets = new Map<
      string,
      { archetype: CarrierArchetype; list: AnimatedCarrier[] }
    >();

    const addCarrier = (key: string, archetype: CarrierArchetype, carrier: AnimatedCarrier) => {
      let bucket = carrierBuckets.get(key);
      if (!bucket) {
        bucket = { archetype, list: [] };
        carrierBuckets.set(key, bucket);
      }
      bucket.list.push(carrier);
    };

    const SURFACE_LIFT_TYPES = new Set(['t-bar', 'drag_lift', 'j-bar', 'platter', 'rope_tow']);

    for (const feature of pisteMap.lifts.features as GeoFeature<LiftProperties>[]) {
      const lines = extractLines(feature);
      if (lines.length === 0) continue;
      const line = lines[0];
      const xzRaw = line.map(([lon, lat]) => this.projection.latLonToWorld(lat, lon));
      const resampled = resamplePolylineXZ(xzRaw, 35);
      if (resampled.length < 2) continue;

      const liftType = feature.properties.liftType ?? 'chair_lift';
      const occupancyRaw = feature.properties.occupancy ?? null;
      const bubbleRaw = feature.properties.bubble ?? null;
      const name = pickLocalizedName(feature.properties.name, feature.properties.names, this.locale);
      const inferredSeats = inferLiftSeats(
        liftType,
        occupancyRaw,
        feature.properties.name ?? name,
        feature.properties.names,
        bubbleRaw,
      );
      const inferredHood = inferLiftHood(
        liftType,
        bubbleRaw,
        feature.properties.name ?? name,
        feature.properties.names,
      );

      const cableH = liftCableHeight(liftType);
      const isMagicCarpet = liftType === 'magic_carpet';
      const isSurface = SURFACE_LIFT_TYPES.has(liftType);
      const isMixed = liftType === 'mixed_lift';
      const isCabin = liftType === 'gondola' || liftType === 'cable_car';
      const isEnclosed = isCabin || isMixed;
      const isHeavy = liftType === 'cable_car' || isEnclosed;

      let points3D: Array<[number, number, number]> = resampled.map(([x, z]) => [
        x,
        this.sampler.sampleHeight(x, z) + cableH,
        z,
      ]);
      let startLL = { lat: line[0][1], lon: line[0][0] };
      let endLL = { lat: line[line.length - 1][1], lon: line[line.length - 1][0] };

      if (points3D[0][1] > points3D[points3D.length - 1][1]) {
        points3D = points3D.reverse();
        const tmp = startLL;
        startLL = endLL;
        endLL = tmp;
      }

      const { cum, total } = buildCumLengths(points3D);
      const length = polylineLength2D(points3D.map(([x, , z]) => [x, z]));
      const h0 = points3D[0][1] - cableH;
      const h1 = points3D[points3D.length - 1][1] - cableH;

      // Station dimensions
      const scaleX = isMagicCarpet
        ? 4.2
        : liftType === 'cable_car'
          ? 16
          : isEnclosed
            ? 14.5
            : 9.0;
      const scaleY = isMagicCarpet
        ? 2.8
        : liftType === 'cable_car'
          ? 13.5
          : isEnclosed
            ? 10.8
            : 6.8;
      const scaleZ = isMagicCarpet
        ? 7
        : liftType === 'cable_car'
          ? 28
          : isEnclosed
            ? 23
            : 14;

      const stationH = isMagicCarpet ? 2.0 : isEnclosed ? scaleY * 0.72 : scaleY * 0.68;
      const lastIdx = points3D.length - 1;
      const startYaw = Math.atan2(
        points3D[1][0] - points3D[0][0],
        points3D[1][2] - points3D[0][2],
      );
      const endYaw = Math.atan2(
        points3D[lastIdx][0] - points3D[lastIdx - 1][0],
        points3D[lastIdx][2] - points3D[lastIdx - 1][2],
      );

      const computeStationDeckY = (sx: number, sz: number, yaw: number): number => {
        const cosY = Math.cos(yaw);
        const sinY = Math.sin(yaw);
        const hx = scaleX * 0.55;
        const hz = scaleZ * 0.55;
        let maxY = -Infinity;
        for (const ox of [-hx, 0, hx]) {
          for (const oz of [-hz, 0, hz]) {
            const wx = sx + ox * cosY + oz * sinY;
            const wz = sz - ox * sinY + oz * cosY;
            const h = this.sampler.sampleHeight(wx, wz);
            if (h > maxY) maxY = h;
          }
        }
        return maxY + 0.15;
      };

      const startDeckY = computeStationDeckY(points3D[0][0], points3D[0][2], startYaw);
      const endDeckY = computeStationDeckY(points3D[lastIdx][0], points3D[lastIdx][2], endYaw);

      for (const [endIdx, deckY, yaw] of [
        [0, startDeckY, startYaw],
        [lastIdx, endDeckY, endYaw],
      ] as const) {
        const [sx, , sz] = points3D[endIdx];
        const stMat4 = new THREE.Matrix4().compose(
          new THREE.Vector3(sx, deckY, sz),
          new THREE.Quaternion().setFromAxisAngle(this.yAxis, yaw),
          new THREE.Vector3(scaleX, scaleY, scaleZ),
        );
        liftOf.set(stMat4, feature.id);
        if (isEnclosed) enclosedStationMatrices.push(stMat4);
        else openStationMatrices.push(stMat4);

        this.stationClearZones.push({
          x: sx,
          z: sz,
          radius: Math.hypot(scaleX * 0.5, scaleZ * 0.5) + 3.0,
        });
      }

      // Build tower anchors from base station -> intermediate towers -> top station
      const gauge = liftHalfGauge(liftType);
      const liftAnchors: Array<{
        pos: THREE.Vector3;
        groundY: number;
        yaw: number;
        isStation: boolean;
      }> = [
        {
          pos: new THREE.Vector3(points3D[0][0], startDeckY + stationH, points3D[0][2]),
          groundY: startDeckY,
          yaw: 0,
          isStation: true,
        },
      ];

      if (!isMagicCarpet && total > 90) {
        const towerSpacing =
          liftType === 'cable_car' ? 260 : isEnclosed ? 115 : 85;
        const towerCount = Math.max(1, Math.floor(total / towerSpacing) - 1);
        for (let i = 1; i <= towerCount; i += 1) {
          const d = (i / (towerCount + 1)) * total;
          const yaw = samplePolylineAtDist(points3D, cum, d, this.tmpPos);
          const groundY = this.sampler.sampleHeight(this.tmpPos.x, this.tmpPos.z);
          const h = Math.max(5.5, this.tmpPos.y - groundY);
          const topPt = new THREE.Vector3(this.tmpPos.x, groundY + h, this.tmpPos.z);
          liftAnchors.push({ pos: topPt, groundY, yaw, isStation: false });
        }
      }

      liftAnchors.push({
        pos: new THREE.Vector3(points3D[lastIdx][0], endDeckY + stationH, points3D[lastIdx][2]),
        groundY: endDeckY,
        yaw: 0,
        isStation: true,
      });

      // Dynamic per-span terrain clearance enforcement so carriers never clip into snow
      if (!isMagicCarpet && liftAnchors.length >= 2) {
        const hangDepth =
          liftType === 'cable_car'
            ? 6.35
            : isEnclosed
              ? 4.25
              : isSurface
                ? 2.6
                : 3.55;
        const minClearance =
          liftType === 'cable_car'
            ? 10.5
            : isEnclosed
              ? 8.2
              : isSurface
                ? 3.4
                : 6.4;
        const stationClear = Math.min(minClearance, hangDepth + 1.8);

        for (let pass = 0; pass < 2; pass += 1) {
          for (let si = 0; si < liftAnchors.length - 1; si += 1) {
            const a = liftAnchors[si];
            const b = liftAnchors[si + 1];
            const spanLen = a.pos.distanceTo(b.pos);
            const maxSag = Math.min(0.014 * spanLen, 1.6);

            let worstDeficit = 0;
            let tWorst = 0.5;
            for (let k = 1; k <= 15; k += 1) {
              const t = k / 16;
              let reqClear = minClearance;
              if (a.isStation && t < 0.15) {
                reqClear = stationClear + (minClearance - stationClear) * (t / 0.15);
              } else if (b.isStation && t > 0.85) {
                reqClear = stationClear + (minClearance - stationClear) * ((1 - t) / 0.15);
              }
              const sx = a.pos.x + (b.pos.x - a.pos.x) * t;
              const sz = a.pos.z + (b.pos.z - a.pos.z) * t;
              const groundY = this.sampler.sampleHeight(sx, sz);
              const cableY = a.pos.y + (b.pos.y - a.pos.y) * t - 4 * t * (1 - t) * maxSag;
              const deficit = groundY + reqClear - cableY;
              if (deficit > worstDeficit) {
                worstDeficit = deficit;
                tWorst = t;
              }
            }

            if (worstDeficit > 0) {
              if (!a.isStation && !b.isStation) {
                const denom = (1 - tWorst) * (1 - tWorst) + tWorst * tWorst;
                a.pos.y += (worstDeficit * (1 - tWorst)) / denom;
                b.pos.y += (worstDeficit * tWorst) / denom;
              } else if (a.isStation && !b.isStation) {
                b.pos.y += Math.min(18, worstDeficit / Math.max(0.25, tWorst));
              } else if (!a.isStation && b.isStation) {
                a.pos.y += Math.min(18, worstDeficit / Math.max(0.25, 1 - tWorst));
              }
            }
          }
        }
      }

      // Emit tower masts & heads from adjusted anchors
      if (!isMagicCarpet && liftAnchors.some((a) => !a.isStation)) {
        const headKey = `${gauge.toFixed(1)}_${isHeavy ? 'H' : 'L'}`;
        let headBucket = towerHeadBuckets.get(headKey);
        if (!headBucket) {
          headBucket = { gauge, isHeavy, matrices: [] };
          towerHeadBuckets.set(headKey, headBucket);
        }
        const thick = liftType === 'cable_car' ? 1.48 : isEnclosed ? 1.18 : 1.0;

        for (const anchor of liftAnchors) {
          if (anchor.isStation) continue;
          const h = Math.max(5.5, anchor.pos.y - anchor.groundY);
          const quat = new THREE.Quaternion().setFromAxisAngle(this.yAxis, anchor.yaw);
          const mast = new THREE.Matrix4().compose(
            new THREE.Vector3(anchor.pos.x, anchor.groundY, anchor.pos.z),
            quat,
            new THREE.Vector3(thick, h, thick),
          );
          const head = new THREE.Matrix4().compose(anchor.pos.clone(), quat, new THREE.Vector3(1, 1, 1));
          liftOf.set(mast, feature.id).set(head, feature.id);
          towerMatrices.push(mast);
          headBucket.matrices.push(head);
        }
      }

      const towerPoints: THREE.Vector3[] = liftAnchors.map((a) => a.pos);

      // Compute catenary spans & populate dual steel haul cables + exact centerline polyline
      const spans: LiftSpan[] = [];
      let totalSpanLen = 0;
      const cableCenterPoints: Array<[number, number, number]> = [];
      const cableStart = haulCablePositions.length / 3;
      if (!isMagicCarpet) {
        const segs = 8;
        for (let si = 0; si < towerPoints.length - 1; si += 1) {
          const a = towerPoints[si];
          const b = towerPoints[si + 1];
          const spanLen = a.distanceTo(b);
          const angle = Math.atan2(b.x - a.x, b.z - a.z);
          spans.push({ a, b, length: spanLen, angle });
          totalSpanLen += spanLen;

          const maxSag = Math.min(0.014 * spanLen, 1.6);
          const ox = Math.cos(angle) * gauge;
          const oz = -Math.sin(angle) * gauge;

          if (si === 0) {
            cableCenterPoints.push([a.x, a.y, a.z]);
          }
          for (let k = 1; k <= segs; k += 1) {
            const t = k / segs;
            const sag = 4 * t * (1 - t) * maxSag;
            cableCenterPoints.push([
              a.x + (b.x - a.x) * t,
              a.y + (b.y - a.y) * t - sag,
              a.z + (b.z - a.z) * t,
            ]);
          }

          for (const side of [-1, 1]) {
            let px = a.x + ox * side;
            let py = a.y;
            let pz = a.z + oz * side;
            for (let k = 1; k <= segs; k += 1) {
              const t = k / segs;
              const sag = 4 * t * (1 - t) * maxSag;
              const nx = a.x + (b.x - a.x) * t + ox * side;
              const ny = a.y + (b.y - a.y) * t - sag;
              const nz = a.z + (b.z - a.z) * t + oz * side;
              haulCablePositions.push(px, py, pz, nx, ny, nz);
              px = nx;
              py = ny;
              pz = nz;
            }
          }
        }
      }

      haulCableParts.push({ id: feature.id, count: haulCablePositions.length / 3 - cableStart });

      const finalLiftPoints =
        !isMagicCarpet && cableCenterPoints.length >= 2 ? cableCenterPoints : points3D;
      liftPolys.push({ id: feature.id, pts: finalLiftPoints, yOffset: 0 });

      const pickGeo = buildFlatPickGeometry(finalLiftPoints, 18, 0);
      const pickMesh = new THREE.Mesh(pickGeo, pickMat);
      pickMesh.userData = { kind: 'lift', id: feature.id };
      this.disposables.push(pickGeo);
      this.pickTargets.push(pickMesh);
      this.liftsGroup.add(pickMesh);

      const edge: InternalEdge = {
        id: feature.id,
        kind: 'lift',
        name,
        level: 0,
        liftType,
        occupancy: isMagicCarpet ? null : inferredSeats,
        bubble: inferredHood,
        length,
        top: Math.max(h0, h1),
        bottom: Math.min(h0, h1),
        seconds: estimateDurationSeconds(
          'lift',
          length,
          0,
          liftType,
          inferredSeats,
          inferredHood,
          feature.properties.durationSeconds ?? null,
        ),
        points3D: finalLiftPoints,
        groundYOffset: stationH,
        twoWay: feature.properties.twoWay === true,
        startLatLon: startLL,
        endLatLon: endLL,
        startXZ: [finalLiftPoints[0][0], finalLiftPoints[0][2]],
        endXZ: [
          finalLiftPoints[finalLiftPoints.length - 1][0],
          finalLiftPoints[finalLiftPoints.length - 1][2],
        ],
        pickMesh,
      };
      this.edges.set(feature.id, edge);

      // Record cable metadata for synchronized lift-riding aerial preview
      if (!isMagicCarpet && spans.length > 0 && totalSpanLen > 0) {
        const gondolaSeats = inferredSeats >= 10 ? 10 : inferredSeats <= 6 ? 6 : 8;
        const chairSeats = Math.max(1, Math.min(8, inferredSeats));
        let flightKey: string;
        let flightArchetype: CarrierArchetype;
        let flightIsCabin = false;
        if (liftType === 'cable_car') {
          flightKey = 'cable_car';
          flightArchetype = { kind: 'cable_car', seats: inferredSeats };
          flightIsCabin = true;
        } else if (liftType === 'gondola') {
          flightKey = `gondola_${gondolaSeats}`;
          flightArchetype = { kind: 'gondola', seats: gondolaSeats };
          flightIsCabin = true;
        } else if (isMixed) {
          flightKey = `gondola_${gondolaSeats}`;
          flightArchetype = { kind: 'gondola', seats: gondolaSeats };
          flightIsCabin = true;
        } else if (isSurface) {
          flightKey = 'surface';
          flightArchetype = { kind: 'surface' };
        } else {
          flightKey = `chair_${chairSeats}${inferredHood ? '_h' : ''}`;
          flightArchetype = { kind: 'chair', seats: chairSeats, hood: inferredHood };
        }
        this.liftCableInfo.set(feature.id, {
          edge,
          spans,
          totalSpanLen,
          gauge,
          archetypeKey: flightKey,
          archetype: flightArchetype,
          isCabin: flightIsCabin,
        });
      }

      // Populate archetype-distinct animated carriers locked onto the catenary cables
      if (!isMagicCarpet && totalSpanLen > 60) {
        const spacing = liftType === 'cable_car' ? totalSpanLen * 0.9 : isEnclosed ? 105 : 70;
        const perSide =
          liftType === 'cable_car'
            ? 1
            : Math.min(24, Math.max(2, Math.round(totalSpanLen / spacing)));
        const speedMps = liftType === 'cable_car' ? 6.5 : isEnclosed ? 4.5 : 3.2;

        const gondolaSeats = inferredSeats >= 10 ? 10 : inferredSeats <= 6 ? 6 : 8;
        const chairSeats = Math.max(1, Math.min(8, inferredSeats));

        for (const dir of [1, -1] as const) {
          for (let i = 0; i < perSide; i += 1) {
            let key: string;
            let archetype: CarrierArchetype;
            let isCarCabin = false;

            if (liftType === 'cable_car') {
              key = 'cable_car';
              archetype = { kind: 'cable_car', seats: inferredSeats };
              isCarCabin = true;
            } else if (liftType === 'gondola' || (isMixed && i % 4 === 0)) {
              key = `gondola_${gondolaSeats}`;
              archetype = { kind: 'gondola', seats: gondolaSeats };
              isCarCabin = true;
            } else if (isSurface) {
              key = 'surface';
              archetype = { kind: 'surface' };
            } else {
              key = `chair_${chairSeats}${inferredHood ? '_h' : ''}`;
              archetype = { kind: 'chair', seats: chairSeats, hood: inferredHood };
            }

            const stationMargin = Math.min(totalSpanLen * 0.12, isCarCabin ? 12 : 8);
            const carrier: AnimatedCarrier = {
              edge,
              archetypeKey: key,
              isCabin: isCarCabin,
              progress: (i + (dir === 1 ? 0.25 : 0.75)) / perSide,
              dir,
              speedMps,
              spans,
              totalSpanLen,
              sideOffset: dir * gauge,
              stationMargin,
              pos: new THREE.Vector3(),
              yaw: 0,
            };
            addCarrier(key, archetype, carrier);
          }
        }
      }
    }

    // Batched lift SDF cables in black and white railway style (2-pass stencil borderless)
    if (liftPolys.length > 0) {
      const geo = buildSdfSegmentGeometry(liftPolys, true);
      this.lineParts.push({ geo, parts: segmentParts(liftPolys) });
      for (const pass of [0, 1] as const) {
        const mat = createSdfMaterial({
          color: LIFT_HEX,
          widthMode: 1,
          widthScale: 0.92,
          haloPx: 0,
          opacity: 0.88,
          dashed: true,
          edgePass: pass,
          stencilBit: 8,
        });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.frustumCulled = false;
        mesh.renderOrder = 8 + pass * 0.1;
        this.disposables.push(mat);
        this.sdfMaterials.push(mat);
        this.liftOverviewMaterials.push({ mat, baseOpacity: 0.88 });
        this.liftOverviewGroup.add(mesh);
      }
      this.disposables.push(geo);
    }

    // Batched 3D catenary steel haul cables
    if (haulCablePositions.length > 0) {
      const cableGeo = new THREE.BufferGeometry();
      cableGeo.setAttribute(
        'position',
        new THREE.Float32BufferAttribute(haulCablePositions, 3),
      );
      this.lineParts.push({ geo: cableGeo, parts: haulCableParts });
      const cableMat = new THREE.LineBasicMaterial({
        color: 0x263240,
        transparent: true,
        opacity: LIFT_CABLE_BASE_OPACITY,
      });
      this.liftCableMat = cableMat;
      const cableLines = new THREE.LineSegments(cableGeo, cableMat);
      cableLines.name = 'lift_haul_cables';
      this.liftDetailGroup.add(cableLines);
      this.disposables.push(cableGeo, cableMat);
    }

    const addLiftParts = (mesh: THREE.InstancedMesh, matrices: THREE.Matrix4[]) => {
      // Parts can be hidden and come back: the sphere of the first draw must not decide what is on screen
      mesh.frustumCulled = false;
      this.liftParts.push({ mesh, matrices, lifts: matrices.map((m) => liftOf.get(m) ?? '') });
      placeLiftParts(mesh, matrices);
    };

    // Shared custom metallic + reflective panoramic glass material
    this.liftSurfaceMat = createLiftSurfaceMaterial();
    this.disposables.push(this.liftSurfaceMat);

    // Batched high-detail tapered tubular pylons with ladders & flange rings
    if (towerMatrices.length > 0) {
      const mastGeo = buildTowerMastGeometry();
      const masts = new THREE.InstancedMesh(mastGeo, this.liftSurfaceMat, towerMatrices.length);
      addLiftParts(masts, towerMatrices);
      this.liftDetailGroup.add(masts);
      this.disposables.push(mastGeo);
    }

    // Batched tower heads grouped by (gauge, isHeavy) so sheave wheels are undistorted
    for (const [key, bucket] of towerHeadBuckets.entries()) {
      const headGeo = buildTowerHeadGeometry(bucket.gauge, bucket.isHeavy);
      const heads = new THREE.InstancedMesh(headGeo, this.liftSurfaceMat, bucket.matrices.length);
      heads.name = `lift_tower_heads_${key}`;
      addLiftParts(heads, bucket.matrices);
      this.liftDetailGroup.add(heads);
      this.disposables.push(headGeo);
    }

    // Batched architectural enclosed & open stations
    if (enclosedStationMatrices.length > 0) {
      const stGeo = buildStationGeometry(true);
      const stations = new THREE.InstancedMesh(
        stGeo,
        this.liftSurfaceMat,
        enclosedStationMatrices.length,
      );
      stations.name = 'lift_stations_enclosed';
      addLiftParts(stations, enclosedStationMatrices);
      this.liftDetailGroup.add(stations);
      this.disposables.push(stGeo);
    }
    if (openStationMatrices.length > 0) {
      const stGeo = buildStationGeometry(false);
      const stations = new THREE.InstancedMesh(
        stGeo,
        this.liftSurfaceMat,
        openStationMatrices.length,
      );
      stations.name = 'lift_stations_open';
      addLiftParts(stations, openStationMatrices);
      this.liftDetailGroup.add(stations);
      this.disposables.push(stGeo);
    }

    // Batched archetype-distinct animated carriers
    const allCarriers: AnimatedCarrier[] = [];
    for (const [key, bucket] of carrierBuckets.entries()) {
      const geo = buildCarrierGeometry(bucket.archetype);
      const inst = new THREE.InstancedMesh(geo, this.liftSurfaceMat, bucket.list.length);
      inst.name = `lift_carriers_${key}`;
      inst.frustumCulled = false;
      inst.count = 0;
      inst.visible = false;
      this.liftDetailGroup.add(inst);
      this.carrierGroups.set(key, inst);
      this.disposables.push(geo);
      allCarriers.push(...bucket.list);
    }

    this.carriers = allCarriers;
    for (const c of this.carriers) {
      this.computeCarrierPose(c);
    }

    this.catalogEntries = Array.from(this.edges.values())
      .filter((e) => e.kind === 'lift' || e.level <= 3)
      .map((e) => ({
        id: e.id,
        ids: [e.id],
        kind: e.kind,
        name: e.name,
        link: false,
        level: e.level,
        liftType: e.liftType,
        seats: e.occupancy,
        length: e.length,
        top: e.top,
        bottom: e.bottom,
        seconds: e.seconds,
        start: e.startLatLon,
        end: e.endLatLon,
        region: null,
        aliases: '',
      }));
  }

  private computeCarrierPose(c: AnimatedCarrier): boolean {
    if (c.spans.length === 0) return false;
    const usableSpan = Math.max(1, c.totalSpanLen - 2 * c.stationMargin);
    const dist = c.stationMargin + c.progress * usableSpan;
    const gauge = Math.abs(c.sideOffset);
    const sampled = sampleLiftCable(c.spans, c.totalSpanLen, gauge, dist, c.dir, c.pos);
    if (!sampled) return false;
    c.yaw = sampled.yaw;
    return true;
  }

  private syncLiftOverviewOpacity(overviewAlpha: number): void {
    const dimFactor = this.dimmed ? this.dimFactor : 1.0;
    for (const { mat, baseOpacity } of this.liftOverviewMaterials) {
      mat.uniforms.uOpacity.value = baseOpacity * dimFactor * overviewAlpha * this.liftFade;
    }
  }

  private get liftFade(): number {
    return this.off.has('lift') ? OFF_OPACITY : 1;
  }

  private isOff(edge: { kind: 'piste' | 'lift'; level: number }): boolean {
    return this.off.size > 0 && this.off.has(edge.kind === 'lift' ? 'lift' : String(edge.level));
  }

  /** Fades these kinds on the map. They can't be tapped, and planning goes around them. */
  setOff(keys: Iterable<string>): void {
    this.off = new Set(keys);
    for (const { mat, level } of this.dimmableMaterials) {
      mat.uniforms.uMuted.value = this.off.has(String(level)) ? OFF_GREY : 0;
    }
    for (const { mat } of this.liftOverviewMaterials) {
      mat.uniforms.uMuted.value = this.off.has('lift') ? OFF_GREY : 0;
    }
    this.syncDimmed();
  }

  /** Takes single runs and lifts off the map. They can't be tapped; planning still knows them. */
  setHidden(ids: Iterable<string>): void {
    const next = new Set(ids);
    if (next.size === this.hidden.size && [...next].every((id) => this.hidden.has(id))) return;
    this.hidden = next;
    for (const { geo, parts } of this.lineParts) {
      if (!parts.some((part) => next.has(part.id))) {
        geo.setIndex(null);
        continue;
      }
      const index: number[] = [];
      let at = 0;
      for (const { id, count } of parts) {
        if (!next.has(id)) for (let i = at; i < at + count; i += 1) index.push(i);
        at += count;
      }
      geo.setIndex(index);
    }
    for (const { mesh, matrices, lifts } of this.liftParts) {
      placeLiftParts(mesh, matrices.filter((_, i) => !next.has(lifts[i])));
    }
  }

  tick(
    dt: number,
    width: number,
    height: number,
    pixelRatio: number,
    zoomRadius = 6000,
    camera?: THREE.PerspectiveCamera,
    forceLiftDetail = false,
  ): void {
    const showLiftDetail = forceLiftDetail || zoomRadius < LIFT_DETAIL_DIST;
    const targetBlend = showLiftDetail ? 1 : 0;
    if (this.liftDetailBlend < 0) {
      this.liftDetailBlend = targetBlend;
    } else {
      const maxStep = Math.max(
        0.001,
        Math.min(Math.max(dt, 0), 0.1) / LIFT_DETAIL_FADE_DURATION_SEC,
      );
      const diff = targetBlend - this.liftDetailBlend;
      if (Math.abs(diff) <= maxStep) {
        this.liftDetailBlend = targetBlend;
      } else {
        this.liftDetailBlend += Math.sign(diff) * maxStep;
      }
    }
    const detailAlpha =
      this.liftDetailBlend * this.liftDetailBlend * (3 - 2 * this.liftDetailBlend);
    const overviewAlpha = 1 - detailAlpha;

    this.liftOverviewGroup.visible = overviewAlpha > 0.001;
    this.syncLiftOverviewOpacity(overviewAlpha);
    this.liftDetailGroup.visible = detailAlpha > 0.001;
    if (this.liftCableMat) {
      this.liftCableMat.opacity = this.flightActive
        ? 0.91
        : LIFT_CABLE_BASE_OPACITY * detailAlpha * this.liftFade;
    }

    for (const mat of this.sdfMaterials) {
      mat.uniforms.uViewport.value.set(width, height);
      mat.uniforms.uPixelRatio.value = pixelRatio;
      mat.uniforms.uZoomRadius.value = zoomRadius;
    }
    if (this.liftSurfaceMat) {
      const fNear = zoomRadius + 1100;
      const fFar = fNear + 12500 + Math.min(3800, 0.4 * zoomRadius);
      this.liftSurfaceMat.uniforms.uFogNear.value = fNear;
      this.liftSurfaceMat.uniforms.uFogFar.value = fFar;
      const surfaceAlpha = detailAlpha * this.liftFade;
      this.liftSurfaceMat.uniforms.uOpacity.value = surfaceAlpha;
      this.liftSurfaceMat.transparent = surfaceAlpha < 0.999;
    }
    for (const obj of [...this.overlayGroup.children, ...this.skiedGroup.children]) {
      if (obj instanceof THREE.Mesh && obj.material instanceof THREE.ShaderMaterial) {
        if (obj.material.uniforms.uViewport) {
          obj.material.uniforms.uViewport.value.set(width, height);
          obj.material.uniforms.uPixelRatio.value = pixelRatio;
          obj.material.uniforms.uZoomRadius.value = zoomRadius;
        }
      }
    }
    if (this.carriers.length > 0 && dt > 0) {
      for (const c of this.carriers) {
        const usableSpan = Math.max(1, c.totalSpanLen - 2 * c.stationMargin);
        c.progress += (c.dir * c.speedMps * dt) / usableSpan;
        if (c.progress > 1) c.progress -= 1;
        if (c.progress < 0) c.progress += 1;
      }
    }

    for (const inst of this.carrierGroups.values()) {
      inst.count = 0;
    }
    if (detailAlpha > 0.001 && this.liftsGroup.visible && this.carriers.length > 0) {
      let invZoom = 1;
      if (camera) {
        camera.updateMatrixWorld();
        this.tmpProjScreen.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
        this.tmpFrustum.setFromProjectionMatrix(this.tmpProjScreen);
        invZoom = 1 / Math.max(0.01, camera.zoom);
      }
      for (const c of this.carriers) {
        if (this.activeFlightLiftIds.has(c.edge.id) || this.hidden.has(c.edge.id)) continue;
        if (!this.computeCarrierPose(c)) continue;
        if (camera) {
          const effDist = c.pos.distanceTo(camera.position) * invZoom;
          if (effDist > LIFT_CARRIER_MAX_DIST) continue;
          this.tmpSphere.set(c.pos, LIFT_CARRIER_BOUND_RADIUS);
          if (!this.tmpFrustum.intersectsSphere(this.tmpSphere)) continue;
        }
        this.tmpQuat.setFromAxisAngle(this.yAxis, c.yaw + (c.dir < 0 ? Math.PI : 0));
        this.tmpMatrix.compose(c.pos, this.tmpQuat, this.tmpScale);
        const inst = this.carrierGroups.get(c.archetypeKey);
        if (inst) {
          inst.setMatrixAt(inst.count++, this.tmpMatrix);
        }
      }
    }
    for (const inst of this.carrierGroups.values()) {
      inst.visible = inst.count > 0;
      if (inst.visible) {
        inst.instanceMatrix.needsUpdate = true;
      }
    }

    if (dt > 0) this.pinAnimTime += dt;
    this.pinScale = Math.max(0.55, Math.min(2.2, zoomRadius / 1600));
    const animatePin = (pin: THREE.Group, phaseOffset: number) => {
      if (!pin.visible) return;
      pin.scale.setScalar(this.pinScale);
      const pulse = pin.getObjectByName('pin-pulse');
      if (pulse instanceof THREE.Mesh && pulse.material instanceof THREE.MeshBasicMaterial) {
        const phase = (this.pinAnimTime * 0.65 + phaseOffset) % 1;
        pulse.scale.setScalar(1 + 0.28 * phase);
        pulse.material.opacity = 0.45 * (1 - phase);
      }
    };
    animatePin(this.startPin, 0);
    animatePin(this.endPin, 0.5);
  }

  private setDimmed(dim: boolean, factor = 0.28): void {
    if (this.dimmed === dim && this.dimFactor === factor) return;
    this.dimmed = dim;
    this.dimFactor = factor;
    this.syncDimmed();
  }

  private syncDimmed(): void {
    for (const { mat, baseOpacity, level } of this.dimmableMaterials) {
      mat.uniforms.uOpacity.value =
        baseOpacity *
        (this.dimmed ? this.dimFactor : 1) *
        (this.off.has(String(level)) ? OFF_OPACITY : 1);
    }
    const detailAlpha =
      this.liftDetailBlend < 0
        ? 0
        : this.liftDetailBlend * this.liftDetailBlend * (3 - 2 * this.liftDetailBlend);
    this.syncLiftOverviewOpacity(1 - detailAlpha);
  }

  setFlightProgress(t: number | null): void {
    const val = t === null ? -1.0 : Math.max(0, Math.min(1, t));
    for (const mat of this.planSdfMaterials) {
      mat.uniforms.uFlightProgress.value = val;
    }
  }

  runs(): CatalogEntry[] {
    return this.catalogEntries;
  }

  runLabels(): RunLabel[] {
    return buildRunLabels(this.edges.values());
  }

  getEdge(id: string): InternalEdge | undefined {
    return this.edges.get(id);
  }

  getVehiclePose(id: string): { pos: THREE.Vector3; yaw: number; isCabin: boolean } | null {
    const c = this.carriers.find((item) => item.edge.id === id);
    if (!c) return null;
    if (!this.computeCarrierPose(c)) return null;
    // Focus slightly below cable grip on the cabin/chair body
    const center = c.pos.clone();
    center.y -= c.archetypeKey === 'cable_car' ? 4.4 : c.isCabin ? 2.9 : 2.6;
    return { pos: center, yaw: c.yaw, isCabin: c.isCabin };
  }

  getMarkPositions(): { start: THREE.Vector3 | null; end: THREE.Vector3 | null } {
    const offsetY = 24 * this.pinScale;
    return {
      start: this.startPin.visible
        ? this.startPin.position.clone().add(new THREE.Vector3(0, offsetY, 0))
        : null,
      end: this.endPin.visible
        ? this.endPin.position.clone().add(new THREE.Vector3(0, offsetY, 0))
        : null,
    };
  }

  getPisteGeometries(surface: (x: number, z: number) => number) {
    const pistes = Array.from(this.edges.values())
      .filter((e) => e.kind === 'piste' && e.level >= 0 && e.level <= 3)
      .map((e) => ({
        id: e.id,
        name: e.name,
        level: e.level,
        length: e.length,
        points: e.points3D.map(([x, , z]) => [x, z] as [number, number]),
      }));
    return {
      origin: this.projection.origin,
      pistes,
      surface,
    };
  }

  pick(raycaster: THREE.Raycaster): { kind: 'piste' | 'lift'; id: string } | null {
    const hits = raycaster.intersectObjects(this.pickTargets, false);
    for (const hit of hits) {
      const data = hit.object.userData as { kind?: 'piste' | 'lift'; id?: string };
      if (data?.kind && data?.id) {
        const edge = this.edges.get(data.id);
        if (this.hidden.has(data.id) || (edge && this.isOff(edge))) continue;
        return { kind: data.kind, id: data.id };
      }
    }
    return null;
  }

  private clearOverlayMeshes(): void {
    for (const d of this.overlayDisposables) d.dispose();
    this.overlayDisposables.length = 0;
    this.planSdfMaterials.length = 0;
    const toRemove = this.overlayGroup.children.filter(
      (child) => child !== this.startPin && child !== this.endPin,
    );
    for (const child of toRemove) {
      this.overlayGroup.remove(child);
    }
  }

  /** Where someone skied: whole lines as recorded, broken lines for what they filled in themselves. */
  showSkied(lines: ReadonlyArray<{ pts: Array<[number, number, number]>; filled: boolean }>): void {
    for (const d of this.skiedDisposables) d.dispose();
    this.skiedDisposables.length = 0;
    this.skiedGroup.clear();
    for (const filled of [false, true]) {
      const polys = lines
        .filter((line) => line.filled === filled && line.pts.length > 1)
        .map((line) => ({ pts: line.pts, yOffset: 6 }));
      if (polys.length === 0) continue;
      const geo = buildSdfSegmentGeometry(polys, filled);
      this.skiedDisposables.push(geo);
      for (const pass of [0, 1, 2] as const) {
        const mat = createSdfMaterial({
          color: SKIED_HEX,
          haloColor: 0xffffff,
          widthMode: 2,
          widthScale: 1.25,
          haloPx: 1.4,
          opacity: 0.96,
          dashed: filled,
          depthTest: false,
          edgePass: pass,
          stencilBit: filled ? 128 : 64,
        });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.frustumCulled = false;
        mesh.renderOrder = (filled ? 17.5 : 17) + pass * 0.1;
        this.skiedGroup.add(mesh);
        this.skiedDisposables.push(mat);
      }
    }
  }

  showHighlight(id: string | null): THREE.Box3 | null {
    this.clearOverlayMeshes();
    this.startPin.visible = false;
    this.endPin.visible = false;
    if (!id) {
      this.setDimmed(false);
      return null;
    }
    const edge = this.edges.get(id);
    if (!edge) {
      this.setDimmed(false);
      return null;
    }

    this.setDimmed(true);
    const geo = buildSdfSegmentGeometry([
      { pts: edge.points3D, yOffset: edge.kind === 'lift' ? 0 : 6 },
    ]);
    for (const pass of [0, 1, 2] as const) {
      const mat = createSdfMaterial({
        color: edge.kind === 'lift' ? LIFT_HEX : (LEVEL_HEX[edge.level] ?? LEVEL_HEX[0]),
        haloColor: 0xffffff,
        widthMode: 2,
        haloPx: 1.8,
        opacity: 0.98,
        depthTest: false,
        edgePass: pass,
        stencilBit: 16,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.frustumCulled = false;
      mesh.renderOrder = 18 + pass * 0.1;
      this.overlayGroup.add(mesh);
      this.overlayDisposables.push(mat);
    }
    this.overlayDisposables.push(geo);

    const box = new THREE.Box3();
    for (const [x, y, z] of edge.points3D) box.expandByPoint(new THREE.Vector3(x, y, z));
    return box;
  }

  showPoints(
    from: { id: string; at: EndpointAt } | null,
    to: { id: string; at: EndpointAt } | null,
  ): THREE.Box3 | null {
    this.clearOverlayMeshes();
    this.setDimmed(false);
    const box = new THREE.Box3();
    let hasAny = false;

    const placePin = (pin: THREE.Group, ref: { id: string; at: EndpointAt } | null) => {
      if (!ref) {
        pin.visible = false;
        return;
      }
      const edge = this.edges.get(ref.id);
      if (!edge) {
        pin.visible = false;
        return;
      }
      const pt = ref.at === 'start' ? edge.points3D[0] : edge.points3D[edge.points3D.length - 1];
      pin.position.set(pt[0], pt[1] - (edge.kind === 'lift' ? edge.groundYOffset : 0), pt[2]);
      pin.visible = true;
      box.expandByPoint(pin.position);
      hasAny = true;
    };

    placePin(this.startPin, from);
    placePin(this.endPin, to);
    return hasAny ? box : null;
  }

  private resolvePlanSteps(
    steps: ReadonlyArray<{ kind?: string; id?: string; range?: unknown; ski?: boolean }>,
  ): ResolvedPlanStep[] {
    const raw: Array<ResolvedPlanStep | null> = steps.map((step, idx) => {
      if (step.id) {
        const edge = this.edges.get(step.id);
        if (edge) {
          const range =
            Array.isArray(step.range) && step.range.length === 2
              ? ([Number(step.range[0]), Number(step.range[1])] as [number, number])
              : undefined;
          const pts = sliceEdgePoints(edge, range);
          if (pts.length >= 2) {
            return {
              kind: step.kind === 'walk' ? 'walk' : edge.kind,
              stepIndex: idx,
              edge,
              range,
              ski: Boolean(step.ski),
              pts,
            };
          }
        }
      }
      return null;
    });

    const resolved: ResolvedPlanStep[] = [];
    for (let i = 0; i < steps.length; i += 1) {
      const existing = raw[i];
      if (existing) {
        resolved.push(existing);
        continue;
      }
      // Walk / transfer step: bridge nearest previous end to nearest next start
      let prevEnd: [number, number, number] | null = null;
      for (let p = i - 1; p >= 0; p -= 1) {
        if (raw[p]) {
          const pts = raw[p]!.pts;
          prevEnd = pts[pts.length - 1];
          break;
        }
      }
      let nextStart: [number, number, number] | null = null;
      for (let n = i + 1; n < raw.length; n += 1) {
        if (raw[n]) {
          nextStart = raw[n]!.pts[0];
          break;
        }
      }
      if (!prevEnd || !nextStart) continue;
      const dist = Math.hypot(nextStart[0] - prevEnd[0], nextStart[2] - prevEnd[2]);
      if (dist < 0.5) continue;
      const segs = Math.max(2, Math.ceil(dist / 6));
      const pts: Array<[number, number, number]> = [];
      for (let k = 0; k <= segs; k += 1) {
        const t = k / segs;
        const x = prevEnd[0] + (nextStart[0] - prevEnd[0]) * t;
        const z = prevEnd[2] + (nextStart[2] - prevEnd[2]) * t;
        pts.push([x, this.sampler.sampleHeight(x, z), z]);
      }
      resolved.push({
        kind: 'walk',
        stepIndex: i,
        ski: Boolean(steps[i].ski),
        pts,
      });
    }
    return resolved;
  }

  private renderPlanOverlay(
    steps: ReadonlyArray<{ kind?: string; id?: string; range?: unknown; ski?: boolean }>,
    opts?: {
      omitLiftStepIndices?: ReadonlySet<number>;
      weightedSpans?: ReadonlyMap<number, [number, number]>;
      totalWeightedLength?: number;
      dimFactor?: number;
    },
  ): THREE.Box3 | null {
    this.clearOverlayMeshes();
    this.startPin.visible = false;
    this.endPin.visible = false;

    const resolved = this.resolvePlanSteps(steps);
    if (resolved.length === 0) {
      this.setDimmed(false);
      return null;
    }

    this.setDimmed(true, opts?.dimFactor ?? 0.28);
    const box = new THREE.Box3();
    const lengths: number[] = [];
    let totalRouteLen = 0;

    for (const item of resolved) {
      let len = 0;
      for (let i = 1; i < item.pts.length; i += 1) {
        len += Math.hypot(
          item.pts[i][0] - item.pts[i - 1][0],
          item.pts[i][1] - item.pts[i - 1][1],
          item.pts[i][2] - item.pts[i - 1][2],
        );
      }
      lengths.push(len);
      totalRouteLen += len;
    }

    const safeTotal = Math.max(1e-4, totalRouteLen);
    const safeWeighted = Math.max(1e-4, opts?.totalWeightedLength ?? safeTotal);

    let firstPt: [number, number, number] | null = null;
    let lastPt: [number, number, number] | null = null;
    let firstOffset = 0;
    let lastOffset = 0;
    let cum = 0;

    interface RenderedPlanItem {
      kind: ResolvedPlanStep['kind'];
      colorHex: number;
      stepIndex: number;
      pts: Array<[number, number, number]>;
      colors: number[];
      span: [number, number];
    }

    // Resolve difficulty colors (short ski-glide connectors inherit neighboring piste color)
    const itemColors: number[] = resolved.map((item) => {
      if (item.kind === 'lift') return LIFT_HEX;
      if (item.kind === 'piste') return LEVEL_HEX[item.edge?.level ?? 0] ?? LEVEL_HEX[0];
      return WALK_HEX;
    });
    for (let i = 0; i < resolved.length; i += 1) {
      if (resolved[i].kind === 'walk' && resolved[i].ski) {
        let inherited: number | null = null;
        for (let p = i - 1; p >= 0; p -= 1) {
          if (resolved[p].kind === 'piste') {
            inherited = itemColors[p];
            break;
          }
        }
        if (inherited === null) {
          for (let n = i + 1; n < resolved.length; n += 1) {
            if (resolved[n].kind === 'piste') {
              inherited = itemColors[n];
              break;
            }
          }
        }
        if (inherited !== null) itemColors[i] = inherited;
      }
    }

    const items: RenderedPlanItem[] = [];
    for (let i = 0; i < resolved.length; i += 1) {
      const item = resolved[i];
      const len = lengths[i];
      const weighted = opts?.weightedSpans?.get(item.stepIndex);
      const span: [number, number] = weighted
        ? [weighted[0] / safeWeighted, weighted[1] / safeWeighted]
        : [cum / safeTotal, (cum + len) / safeTotal];
      cum += len;

      for (const [x, y, z] of item.pts) box.expandByPoint(new THREE.Vector3(x, y, z));
      if (!firstPt) {
        firstPt = item.pts[0];
        firstOffset = item.kind === 'lift' && item.edge ? item.edge.groundYOffset : 0;
      }
      lastPt = item.pts[item.pts.length - 1];
      lastOffset = item.kind === 'lift' && item.edge ? item.edge.groundYOffset : 0;

      const yOff = item.kind === 'lift' ? 0 : 5;
      const colorHex = itemColors[i];
      items.push({
        kind: item.kind,
        colorHex,
        stepIndex: item.stepIndex,
        pts: item.pts.map(([x, y, z]): [number, number, number] => [x, y + yOff, z]),
        colors: item.pts.map(() => colorHex),
        span,
      });
    }

    // Bridge every gap between consecutive steps so the route is visually continuous
    for (let i = 0; i < items.length - 1; i += 1) {
      const cur = items[i];
      const next = items[i + 1];
      const a = cur.pts[cur.pts.length - 1];
      const b = next.pts[0];
      const gap = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
      if (gap <= 0.25) continue;

      if (cur.kind !== 'lift' && next.kind !== 'lift') {
        const mid = bridgePoints3D(a, b, this.sampler, 'none');
        cur.pts.push(...mid, [b[0], b[1], b[2]]);
        for (let k = 0; k < mid.length; k += 1) cur.colors.push(cur.colorHex);
        cur.colors.push(next.colorHex);
      } else if (cur.kind !== 'lift' && next.kind === 'lift') {
        const mid = bridgePoints3D(a, b, this.sampler, 'end');
        cur.pts.push(...mid, [b[0], b[1], b[2]]);
        for (let k = 0; k < mid.length + 1; k += 1) cur.colors.push(cur.colorHex);
      } else if (cur.kind === 'lift' && next.kind !== 'lift') {
        const mid = bridgePoints3D(a, b, this.sampler, 'start');
        next.pts.unshift([a[0], a[1], a[2]], ...mid);
        const prefix = new Array<number>(mid.length + 1).fill(next.colorHex);
        next.colors.unshift(...prefix);
      }
    }

    // Unify all planned route segments into a single 2-pass stencil-deduplicated geometry
    const routePolys: Array<{
      pts: Array<[number, number, number]>;
      colors: number[];
      yOffset: number;
      progressSpan: [number, number];
    }> = [];

    const emitGroundChain = (
      pts: Array<[number, number, number]>,
      colors: number[],
      span: [number, number],
    ) => {
      if (pts.length < 2) return;
      const dense = resampleColoredPolyline3D(pts, colors, 5);
      const smoothed = smoothPolyline3D(dense.pts, 4);
      routePolys.push({ pts: smoothed, colors: dense.colors, yOffset: 0, progressSpan: span });
    };

    let activeGround: {
      pts: Array<[number, number, number]>;
      colors: number[];
      span: [number, number];
    } | null = null;

    for (const item of items) {
      if (item.kind === 'lift') {
        if (activeGround) {
          emitGroundChain(activeGround.pts, activeGround.colors, activeGround.span);
          activeGround = null;
        }
        if (!opts?.omitLiftStepIndices?.has(item.stepIndex)) {
          const dense = resampleColoredPolyline3D(item.pts, item.colors, 8);
          const smoothed = smoothPolyline3D(dense.pts, 2);
          routePolys.push({ pts: smoothed, colors: dense.colors, yOffset: 0, progressSpan: item.span });
        }
        continue;
      }

      if (activeGround) {
        const tail = activeGround.pts[activeGround.pts.length - 1];
        const head = item.pts[0];
        const joinDist = Math.hypot(head[0] - tail[0], head[1] - tail[1], head[2] - tail[2]);
        if (joinDist <= 0.1) {
          activeGround.pts.push(...item.pts.slice(1));
          activeGround.colors.push(...item.colors.slice(1));
        } else {
          activeGround.pts.push(...item.pts);
          activeGround.colors.push(...item.colors);
        }
        activeGround.span = [activeGround.span[0], item.span[1]];
      } else {
        activeGround = {
          pts: item.pts.slice(),
          colors: item.colors.slice(),
          span: [item.span[0], item.span[1]],
        };
      }
    }
    if (activeGround) {
      emitGroundChain(activeGround.pts, activeGround.colors, activeGround.span);
    }

    if (routePolys.length > 0) {
      const geo = buildSdfSegmentGeometry(routePolys, false, true);
      for (const pass of [0, 1, 2] as const) {
        const mat = createSdfMaterial({
          color: 0xffffff,
          flownColor: FLOWN_HEX,
          haloColor: 0xffffff,
          widthMode: 2,
          widthScale: 1.0,
          haloPx: 1.15,
          opacity: 0.96,
          dashed: false,
          useVertexColor: true,
          depthTest: false,
          edgePass: pass,
          stencilBit: 32,
        });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.frustumCulled = false;
        mesh.renderOrder = 18 + pass * 0.1;
        this.overlayGroup.add(mesh);
        this.overlayDisposables.push(mat);
        this.planSdfMaterials.push(mat);
      }
      this.overlayDisposables.push(geo);
    }

    if (firstPt) {
      this.startPin.position.set(firstPt[0], firstPt[1] - firstOffset, firstPt[2]);
      this.startPin.visible = true;
    }
    if (lastPt) {
      this.endPin.position.set(lastPt[0], lastPt[1] - lastOffset, lastPt[2]);
      this.endPin.visible = true;
    }

    return box.isEmpty() ? null : box;
  }

  showPlan(
    steps: ReadonlyArray<{ kind: string; id?: string; range?: unknown }> | null,
    opts?: { dimFactor?: number },
  ): THREE.Box3 | null {
    if (!steps || steps.length === 0) {
      this.clearOverlayMeshes();
      this.startPin.visible = false;
      this.endPin.visible = false;
      this.setDimmed(false);
      return null;
    }
    return this.renderPlanOverlay(steps, opts);
  }

  /** Nodes and arcs for one filter. Building it is the slow part of planning, so it is kept. */
  private routeNetwork(
    filter: string,
    forcedIdSet: ReadonlySet<string>,
    anchors: InternalEdge[],
    ride: boolean,
  ): RouteNetwork {
    const passesFilter = (e: InternalEdge): boolean => {
      if (filter !== 'all' && this.isOff(e)) return false;
      if (e.kind === 'lift') return true;
      if (e.level > 3) return false; // exclude hiking trails (level 4) and roads (level 5)
      if (filter === 'beginner') return e.level >= 1 && e.level < 2;
      if (filter === 'avoidAdvanced') return e.level <= 2;
      return true;
    };
    const extraIds = (ids: Iterable<string>) =>
      [...new Set(ids)].filter((id) => {
        const e = this.edges.get(id);
        return e && !passesFilter(e);
      }).sort().join(',');
    const cacheKey = [
      filter,
      filter === 'all' ? '' : [...this.off].sort().join(','),
      ride ? 'ride' : '',
      extraIds(forcedIdSet),
      extraIds(anchors.map((e) => e.id)),
    ].join('|');
    const cached = this.routeNetworks.get(cacheKey);
    if (cached) return cached;

    const allowed = Array.from(this.edges.values()).filter(
      (e) => forcedIdSet.has(e.id) || passesFilter(e),
    );

    // 1. Cluster all endpoints into 3D graph nodes (30 m horizontal snap, <= 12 m vertical snap)
    const SNAP_R = 30;
    const SNAP_Y = 12;
    const nodeCoords: Array<[number, number, number]> = [];
    // SNAP_R-sized buckets: only the 3x3 block around a point can hold a node within reach
    const buckets = new Map<string, number[]>();
    const nodesNear = function* (x: number, z: number): Generator<number> {
      const cx = Math.floor(x / SNAP_R);
      const cz = Math.floor(z / SNAP_R);
      for (let dx = -1; dx <= 1; dx += 1) {
        for (let dz = -1; dz <= 1; dz += 1) {
          yield* buckets.get(`${cx + dx},${cz + dz}`) ?? [];
        }
      }
    };
    const findOrAddNode = (xz: [number, number]): number => {
      const y = this.sampler.sampleHeight(xz[0], xz[1]);
      let first = -1;
      for (const i of nodesNear(xz[0], xz[1])) {
        if (
          (first < 0 || i < first) &&
          Math.hypot(nodeCoords[i][0] - xz[0], nodeCoords[i][2] - xz[1]) < SNAP_R &&
          Math.abs(nodeCoords[i][1] - y) <= SNAP_Y
        ) {
          first = i;
        }
      }
      if (first >= 0) return first;
      const added = nodeCoords.push([xz[0], y, xz[1]]) - 1;
      const key = `${Math.floor(xz[0] / SNAP_R)},${Math.floor(xz[1] / SNAP_R)}`;
      const bucket = buckets.get(key);
      if (bucket) bucket.push(added);
      else buckets.set(key, [added]);
      return added;
    };

    const edgeStartNodes = new Map<string, number>();
    const edgeEndNodes = new Map<string, number>();
    for (const edge of allowed) {
      edgeStartNodes.set(edge.id, findOrAddNode(edge.startXZ));
      edgeEndNodes.set(edge.id, findOrAddNode(edge.endXZ));
    }

    // Places the rider picked on an edge the filter leaves out still need a node
    for (const edge of anchors) {
      if (edgeStartNodes.has(edge.id)) continue;
      edgeStartNodes.set(edge.id, findOrAddNode(edge.startXZ));
      edgeEndNodes.set(edge.id, findOrAddNode(edge.endXZ));
    }

    const endpointNodeCount = nodeCoords.length;

    const adj = new Map<number, GraphArc[]>();
    const addArc = (u: number, arc: GraphArc) => {
      let list = adj.get(u);
      if (!list) {
        list = [];
        adj.set(u, list);
      }
      list.push(arc);
    };

    // 2. Add directed edge arcs
    for (const edge of allowed) {
      const uEdge = edgeStartNodes.get(edge.id)!;
      const vEdge = edgeEndNodes.get(edge.id)!;
      const pts = edge.points3D;
      const nPts = pts.length;
      const totalDuration =
        edge.seconds ??
        estimateDurationSeconds(
          edge.kind,
          edge.length,
          edge.level,
          edge.liftType,
          edge.occupancy,
          edge.bubble,
          null,
        );

      // Lifts are atomic (no mid-line boarding) and uphill-only, except cabins marked twoWay
      if (edge.kind === 'lift') {
        if (uEdge !== vEdge) {
          addArc(uEdge, {
            to: vEdge,
            cost: totalDuration,
            step: { kind: 'lift', id: edge.id, metres: edge.length },
            dropM: 0,
          });
          if (edge.twoWay) {
            // Near-level links are the normal way across. Riding a steep one down is a last resort,
            // so it must save a lot of time over skiing.
            const isLink = (edge.top - edge.bottom) / Math.max(1, edge.length) < 0.12;
            const penaltyS = isLink ? 0 : RIDE_DOWN_PENALTY_S;
            addArc(vEdge, {
              to: uEdge,
              cost: totalDuration + penaltyS,
              penaltyS,
              step: { kind: 'lift', id: edge.id, metres: edge.length, range: [nPts - 1, 0] },
              dropM: 0,
            });
          }
        }
        continue;
      }

      // T-junction splitting for ski pistes (level <= 3) with 3D matching
      const splits: Array<{ idx: number; node: number }> = [{ idx: 0, node: uEdge }];
      if (nPts > 2) {
        let lastNode = uEdge;
        for (let i = 1; i < nPts - 1; i += 1) {
          const px = pts[i][0];
          const py = pts[i][1];
          const pz = pts[i][2];
          let bestNode = -1;
          let bestD = SNAP_R;
          for (const ni of nodesNear(px, pz)) {
            const d = Math.hypot(nodeCoords[ni][0] - px, nodeCoords[ni][2] - pz);
            if ((d < bestD || (d === bestD && ni < bestNode)) && Math.abs(nodeCoords[ni][1] - py) <= SNAP_Y) {
              bestD = d;
              bestNode = ni;
            }
          }
          if (bestNode >= 0 && bestNode !== lastNode) {
            splits.push({ idx: i, node: bestNode });
            lastNode = bestNode;
          }
        }
      }
      if (splits[splits.length - 1].node !== vEdge || splits[splits.length - 1].idx !== nPts - 1) {
        splits.push({ idx: nPts - 1, node: vEdge });
      }

      const canSkiSubSegment = (subLen: number, elevGain: number): boolean =>
        elevGain <= 6 && (subLen < 20 || elevGain / subLen <= 0.04);

      if (splits.length === 2) {
        const a = splits[0];
        const b = splits[1];
        if (a.node === b.node) continue;
        const elevGain = pts[b.idx][1] - pts[a.idx][1];
        if (canSkiSubSegment(edge.length, elevGain)) {
          addArc(a.node, {
            to: b.node,
            cost: totalDuration,
            step: { kind: edge.kind, id: edge.id, metres: edge.length },
            dropM: Math.max(0, edge.top - edge.bottom),
          });
        }
      } else {
        // Compute cumulative 2D length for proportional duration weighting
        const cum2D: number[] = [0];
        let tot2D = 0;
        for (let i = 1; i < nPts; i += 1) {
          tot2D += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][2] - pts[i - 1][2]);
          cum2D.push(tot2D);
        }
        const safeTot2D = Math.max(1e-4, tot2D);

        for (let s = 0; s < splits.length - 1; s += 1) {
          const a = splits[s];
          const b = splits[s + 1];
          if (a.node === b.node) continue;
          const subLen = Math.max(0, cum2D[b.idx] - cum2D[a.idx]);
          const elevGain = pts[b.idx][1] - pts[a.idx][1];
          if (!canSkiSubSegment(subLen, elevGain)) continue;
          const subDur = Math.max(2, totalDuration * (subLen / safeTot2D));
          const subDrop = Math.max(0, pts[a.idx][1] - pts[b.idx][1]);
          addArc(a.node, {
            to: b.node,
            cost: subDur,
            step: {
              kind: edge.kind,
              id: edge.id,
              metres: subLen,
              range: [a.idx, b.idx],
            },
            dropM: subDrop,
          });
        }
      }
    }

    // 3. Directional walk transfer arcs (prevent uphill climbs across ski slopes)
    const walkSpeed = ride ? 0.8 : 1.1;
    const walkPenalty = ride ? 70 : 35;
    const liftTops = new Set<number>();
    const liftBases = new Set<number>();
    for (const edge of allowed) {
      if (edge.kind !== 'lift') continue;
      liftBases.add(edgeStartNodes.get(edge.id)!);
      liftTops.add(edgeEndNodes.get(edge.id)!);
      if (edge.twoWay) liftTops.add(edgeStartNodes.get(edge.id)!);
    }
    const addWalkTransfer = (from: number, to: number, d: number) => {
      const dy = nodeCoords[to][1] - nodeCoords[from][1];
      if (dy <= 3 && d > 1 && d <= 120) {
        addArc(from, {
          to,
          cost: d / walkSpeed + walkPenalty,
          step: { kind: 'walk', metres: d, ski: d < 80 },
          dropM: 0,
        });
      } else if (dy > 3 && dy <= 6 && d > 1 && d <= 60 && dy / d <= 0.12) {
        addArc(from, {
          to,
          cost: d / walkSpeed + walkPenalty + dy * 12,
          step: { kind: 'walk', metres: d, ski: false },
          dropM: 0,
        });
      } else if (dy > 3 && dy <= 20 && d > 1 && dy / d <= 0.35 && liftTops.has(from) && liftBases.has(to)) {
        // Changing lifts on foot, up steps or a ramp between two stations (e.g. Vanoise Express -> Peisey)
        addArc(from, {
          to,
          cost: d / walkSpeed + walkPenalty + dy * 12,
          step: { kind: 'walk', metres: d, ski: false },
          dropM: 0,
        });
      }
    };
    for (let i = 0; i < endpointNodeCount; i += 1) {
      for (let j = i + 1; j < endpointNodeCount; j += 1) {
        const d = Math.hypot(
          nodeCoords[i][0] - nodeCoords[j][0],
          nodeCoords[i][2] - nodeCoords[j][2],
        );
        if (d > 1 && d <= 120) {
          addWalkTransfer(i, j, d);
          addWalkTransfer(j, i, d);
        }
      }
    }

    const network: RouteNetwork = { nodeCoords, edgeStartNodes, edgeEndNodes, adj };
    this.routeNetworks.set(cacheKey, network);
    if (this.routeNetworks.size > ROUTE_NETWORK_CACHE_SIZE) {
      this.routeNetworks.delete(this.routeNetworks.keys().next().value!);
    }
    return network;
  }

  planRoute(
    fromId: string,
    toId: string,
    opts?: {
      filter?: string;
      fromAt?: EndpointAt;
      toAt?: EndpointAt;
      ride?: boolean;
      via?: string[];
    },
  ): PlannedRoute | { error: 'SAME_PLACE' } | null {
    const startEdge = this.edges.get(fromId);
    const endEdge = this.edges.get(toId);
    if (!startEdge || !endEdge) return null;

    const fromAt = opts?.fromAt ?? 'start';
    const toAt = opts?.toAt ?? 'end';
    if (fromId === toId && fromAt === toAt) {
      return { error: 'SAME_PLACE' };
    }

    const filter = opts?.filter ?? 'any';
    const forcedIdSet = new Set<string>(opts?.via ?? []);
    if (opts?.ride) {
      forcedIdSet.add(fromId);
      forcedIdSet.add(toId);
    }

    const { edgeStartNodes, edgeEndNodes, adj } = this.routeNetwork(
      filter,
      forcedIdSet,
      [startEdge, endEdge],
      Boolean(opts?.ride),
    );
    const startNode = (fromAt === 'start' ? edgeStartNodes : edgeEndNodes).get(startEdge.id)!;
    const goalNode = (toAt === 'start' ? edgeStartNodes : edgeEndNodes).get(endEdge.id)!;
    if (startNode === goalNode) return { error: 'SAME_PLACE' };

    // Reusable Dijkstra solver between any two nodes
    const runDijkstra = (
      src: number,
      dst: number,
    ): { steps: RouteStep[]; distanceM: number; dropM: number; liftCount: number; durationS: number } | null => {
      if (src === dst) {
        return { steps: [], distanceM: 0, dropM: 0, liftCount: 0, durationS: 0 };
      }
      const dist = new Map<number, number>([[src, 0]]);
      const prev = new Map<number, { from: number; arc: GraphArc }>();
      const visited = new Set<number>();

      while (true) {
        let current: number | null = null;
        let bestDist = Infinity;
        for (const [node, d] of dist.entries()) {
          if (!visited.has(node) && d < bestDist) {
            bestDist = d;
            current = node;
          }
        }
        if (current === null || current === dst) break;
        visited.add(current);

        for (const arc of adj.get(current) ?? []) {
          if (visited.has(arc.to)) continue;
          const nextDist = bestDist + arc.cost;
          if (nextDist < (dist.get(arc.to) ?? Infinity)) {
            dist.set(arc.to, nextDist);
            prev.set(arc.to, { from: current, arc });
          }
        }
      }

      if (!prev.has(dst)) return null;
      const steps: RouteStep[] = [];
      let totalDistanceM = 0;
      let skiDistanceM = 0;
      let dropM = 0;
      let liftCount = 0;
      let durationS = dist.get(dst) ?? 0;

      let cursor = dst;
      while (cursor !== src) {
        const rec = prev.get(cursor);
        if (!rec) break;
        steps.push(rec.arc.step);
        totalDistanceM += rec.arc.step.metres;
        if (rec.arc.step.kind === 'piste') skiDistanceM += rec.arc.step.metres;
        dropM += rec.arc.dropM;
        durationS -= rec.arc.penaltyS ?? 0;
        if (rec.arc.step.kind === 'lift') liftCount += 1;
        cursor = rec.from;
      }
      steps.reverse();
      return {
        steps,
        distanceM: skiDistanceM > 0 ? skiDistanceM : totalDistanceM,
        dropM,
        liftCount,
        durationS,
      };
    };

    const solveWithChain = (forcedEdges: InternalEdge[]): PlannedRoute | null => {
      const steps: RouteStep[] = [];
      let totalDistanceM = 0;
      let skiDistanceM = 0;
      let dropM = 0;
      let liftCount = 0;
      let durationS = 0;
      let curNode = startNode;

      for (const fEdge of forcedEdges) {
        const fStart = edgeStartNodes.get(fEdge.id)!;
        const fEnd = edgeEndNodes.get(fEdge.id)!;
        const conn = runDijkstra(curNode, fStart);
        if (!conn) return null;
        steps.push(...conn.steps);
        for (const s of conn.steps) {
          totalDistanceM += s.metres;
          if (s.kind === 'piste') skiDistanceM += s.metres;
        }
        dropM += conn.dropM;
        liftCount += conn.liftCount;
        durationS += conn.durationS;

        const dur =
          fEdge.seconds ??
          estimateDurationSeconds(
            fEdge.kind,
            fEdge.length,
            fEdge.level,
            fEdge.liftType,
            fEdge.occupancy,
            fEdge.bubble,
            null,
          );
        const drop = fEdge.kind === 'piste' ? Math.max(0, fEdge.top - fEdge.bottom) : 0;
        steps.push({ kind: fEdge.kind, id: fEdge.id, metres: fEdge.length });
        totalDistanceM += fEdge.length;
        if (fEdge.kind === 'piste') skiDistanceM += fEdge.length;
        dropM += drop;
        if (fEdge.kind === 'lift') liftCount += 1;
        durationS += dur;
        curNode = fEnd;
      }

      const tail = runDijkstra(curNode, goalNode);
      if (!tail) return null;
      steps.push(...tail.steps);
      for (const s of tail.steps) {
        totalDistanceM += s.metres;
        if (s.kind === 'piste') skiDistanceM += s.metres;
      }
      dropM += tail.dropM;
      liftCount += tail.liftCount;
      durationS += tail.durationS;

      return {
        steps,
        distanceM: skiDistanceM > 0 ? skiDistanceM : totalDistanceM,
        dropM,
        liftCount,
        durationS,
      };
    };

    const validVia = (opts?.via ?? [])
      .map((id) => this.edges.get(id))
      .filter((e): e is InternalEdge => Boolean(e));

    if (opts?.ride) {
      const forceStart = fromAt === 'start';
      const forceEnd =
        toAt === 'end' &&
        endEdge.id !== startEdge.id &&
        (validVia.length === 0 || validVia[validVia.length - 1].id !== endEdge.id);

      const candidates: InternalEdge[][] = [];
      const full: InternalEdge[] = [];
      if (forceStart && (validVia.length === 0 || validVia[0].id !== startEdge.id)) {
        full.push(startEdge);
      }
      full.push(...validVia);
      if (forceEnd) full.push(endEdge);
      candidates.push(full);

      if (forceEnd) {
        candidates.push(full.filter((e, i) => !(i === full.length - 1 && e.id === endEdge.id)));
      }
      if (forceStart) {
        candidates.push(full.filter((e, i) => !(i === 0 && e.id === startEdge.id)));
      }
      if (forceStart && forceEnd) {
        candidates.push(validVia);
      }

      for (const chain of candidates) {
        const solved = solveWithChain(chain);
        if (solved && solved.steps.length > 0) return solved;
      }
      return null;
    }

    return solveWithChain(validVia);
  }

  /**
   * Maps store one named run as many short pieces. These are the pieces that belong together:
   * same name and touching each other, so that picking a run picks all of it.
   */
  runGroups(): string[][] {
    if (this.runGroupCache) return this.runGroupCache;
    const { adj, edgeStartNodes, edgeEndNodes } = this.routeNetwork('all', new Set(), [], false);
    const parent = new Map<string, string>();
    const find = (id: string): string => {
      const up = parent.get(id) ?? id;
      if (up === id) return id;
      const root = find(up);
      parent.set(id, root);
      return root;
    };
    const firstAt = new Map<string, string>();
    const touch = (node: number, id: string, name: string) => {
      const key = `${node}|${name}`;
      const other = firstAt.get(key);
      if (other === undefined) firstAt.set(key, id);
      else parent.set(find(id), find(other));
    };
    const runs = this.catalogEntries.filter((e) => e.kind === 'piste' && e.name);
    const nameOf = new Map(runs.map((e) => [e.id, e.name]));
    for (const e of runs) {
      touch(edgeStartNodes.get(e.id)!, e.id, e.name);
      touch(edgeEndNodes.get(e.id)!, e.id, e.name);
    }
    for (const [node, arcs] of adj) {
      for (const arc of arcs) {
        const name = nameOf.get(arc.step.id ?? '');
        if (!name) continue;
        touch(node, arc.step.id!, name);
        touch(arc.to, arc.step.id!, name);
      }
    }
    const groups = new Map<string, string[]>();
    for (const e of this.catalogEntries) {
      const root = find(e.id);
      const group = groups.get(root);
      if (group) group.push(e.id);
      else groups.set(root, [e.id]);
    }
    this.runGroupCache = [...groups.values()];
    return this.runGroupCache;
  }

  /**
   * Joins the chosen runs and lifts into one route, optionally from where the rider stands, or
   * from and back to the place they stay.
   * Ways between them keep off what is closed or switched off in the legend, unless there is no
   * other way.
   */
  planChain(
    stops: readonly ChainStop[],
    opts?: {
      from?: { lat: number; lon: number } | null;
      /** `from` is a place in the village: the first lift can be a walk away. */
      onFoot?: boolean;
      to?: { lat: number; lon: number } | null;
      /** Runs and lifts that can't be used now. */
      closed?: ReadonlySet<string>;
    },
  ): RouteChain {
    const ids = new Set(stops.flatMap((stop) => stop.ids));
    const plan = (filter: string): RouteChain => {
      const base = this.routeNetwork(filter, ids, [], false);
      const { network, nodes } = this.withPlaces(base, stops);
      const start = !opts?.from
        ? undefined
        : opts.onFoot
          ? this.nodesAround(network, opts.from)
          : this.nodesAhead(network, opts.from);
      const goal = opts?.to ? this.nodesAround(network, opts.to) : undefined;
      return chainStops(
        opts?.closed?.size ? avoiding(network.adj, opts.closed) : network.adj,
        stops.map((stop, i) => (stop.place ? { ids: [], node: nodes[i] } : stop)),
        start,
        goal,
      );
    };
    const gaps = (chain: RouteChain) => chain.legs.filter((leg) => leg.gap).length;
    const chain = plan('any');
    if (this.off.size === 0 || gaps(chain) === 0) return chain;
    const freer = plan('all');
    return gaps(freer) < gaps(chain) ? { ...freer, usesOff: true } : chain;
  }

  /**
   * The network with the places to stop at on it. A run that passes one gets a junction there, so
   * the rider gets off beside it and carries on down the same run.
   */
  private withPlaces(
    base: RouteNetwork,
    stops: readonly ChainStop[],
  ): { network: RouteNetwork; nodes: Array<number | undefined> } {
    if (!stops.some((stop) => stop.place)) return { network: base, nodes: [] };
    const nodeCoords = [...base.nodeCoords];
    const adj = new Map([...base.adj].map(([node, arcs]) => [node, [...arcs]]));
    const join = (place: { lat: number; lon: number }): number | undefined => {
      const [x, z] = this.projection.latLonToWorld(place.lat, place.lon);
      const y = this.sampler.sampleHeight(x, z);
      const found = nodeCoords.push([x, y, z]) - 1;
      const walk = (node: number) => {
        const [nx, ny, nz] = nodeCoords[node];
        const metres = Math.hypot(nx - x, nz - z);
        const arc = { cost: metres / 0.9 + Math.abs(ny - y) * 6 + 30, step: { kind: 'walk', metres, ski: false } as const, dropM: 0 };
        adj.set(node, [...(adj.get(node) ?? []), { ...arc, to: found }]);
        adj.set(found, [...(adj.get(found) ?? []), { ...arc, to: node }]);
      };
      for (const [from, arcs] of [...adj]) {
        for (const arc of arcs) {
          const edge = arc.step.kind === 'piste' && arc.step.id ? this.edges.get(arc.step.id) : undefined;
          if (!edge) continue;
          const [first, last] = (arc.step.range as [number, number] | undefined) ?? [0, edge.points3D.length - 1];
          const near = nearestOnLine(edge.points3D.slice(first, last + 1), x, z);
          if (near.distance > PLACE_RUN_M) continue;
          let at = first;
          for (let k = first; k <= last; k += 1) {
            const [px, , pz] = edge.points3D[k];
            const [bx, , bz] = edge.points3D[at];
            if (Math.hypot(px - x, pz - z) < Math.hypot(bx - x, bz - z)) at = k;
          }
          if (at === first || at === last) continue;
          const junction = nodeCoords.push([...edge.points3D[at]]) - 1;
          const share = pathLength(edge.points3D.slice(first, at + 1)) / Math.max(1e-4, pathLength(edge.points3D.slice(first, last + 1)));
          const part = (to: number, of: number, range: [number, number]): GraphArc => ({
            ...arc,
            to,
            cost: arc.cost * of,
            step: { ...arc.step, metres: arc.step.metres * of, range },
            dropM: arc.dropM * of,
          });
          adj.get(from)!.push(part(junction, share, [first, at]));
          adj.set(junction, [part(arc.to, 1 - share, [at, last])]);
          walk(junction);
        }
      }
      for (let node = 0; node < base.nodeCoords.length; node += 1) {
        const [nx, , nz] = nodeCoords[node];
        if (Math.hypot(nx - x, nz - z) <= PLACE_NODE_M) walk(node);
      }
      return adj.has(found) ? found : undefined;
    };

    // The same place twice in a day is one place
    const known = new Map<string, number | undefined>();
    const nodes = stops.map(({ place }) => {
      if (!place) return undefined;
      const key = `${place.lat},${place.lon}`;
      if (!known.has(key)) known.set(key, join(place));
      return known.get(key);
    });
    return { network: { ...base, nodeCoords, adj }, nodes };
  }

  /** The junctions a rider can get to without climbing, with the seconds it takes. */
  private nodesAhead(
    { nodeCoords, adj }: RouteNetwork,
    from: { lat: number; lon: number },
  ): Map<number, number> {
    const [x, z] = this.projection.latLonToWorld(from.lat, from.lon);
    const y = this.sampler.sampleHeight(x, z);
    const found = new Map<number, number>();
    const add = (node: number, seconds: number) => {
      if (seconds < (found.get(node) ?? Infinity)) found.set(node, seconds);
    };
    // On a run or a lift: carry on along it to its next junction
    for (const arcs of adj.values()) {
      for (const arc of arcs) {
        const edge = arc.step.id ? this.edges.get(arc.step.id) : undefined;
        if (!edge) continue;
        const range = (arc.step.range as [number, number] | undefined) ?? [0, edge.points3D.length - 1];
        const near = nearestOnLine(sliceEdgePoints(edge, range), x, z);
        if (near.distance > 45) continue;
        add(arc.to, arc.cost * (1 - near.along) + near.distance * 2);
      }
    }
    nodeCoords.forEach(([nx, ny, nz], node) => {
      const d = Math.hypot(nx - x, nz - z);
      if (d <= 250 && ny - y <= 6) add(node, d + 60);
    });
    return found;
  }

  /** The junctions within a walk of a place, with the seconds it takes. */
  private nodesAround({ nodeCoords }: RouteNetwork, place: { lat: number; lon: number }): Map<number, number> {
    const [x, z] = this.projection.latLonToWorld(place.lat, place.lon);
    const y = this.sampler.sampleHeight(x, z);
    const found = new Map<number, number>();
    nodeCoords.forEach(([nx, ny, nz], node) => {
      const d = Math.hypot(nx - x, nz - z);
      if (d <= 900) found.set(node, d / 0.9 + Math.abs(ny - y) * 6);
    });
    return found;
  }

  /** The line of each step on the map, for following a rider along it. */
  stepPaths(
    steps: ReadonlyArray<{ kind?: string; id?: string; range?: unknown }>,
  ): Array<Array<[number, number]>> {
    const paths: Array<Array<[number, number]>> = steps.map(() => []);
    for (const item of this.resolvePlanSteps(steps)) {
      paths[item.stepIndex] = item.pts.map(([px, , pz]) => {
        const ll = this.projection.worldToLatLon(px, pz);
        return [ll.lat, ll.lon];
      });
    }
    return paths;
  }

  exportPlanWaypoints(
    steps: ReadonlyArray<{ kind?: string; id?: string; range?: unknown }>,
  ): Array<{ id: string; lat: number; lon: number; ele?: number; name?: string }> {
    const rawPts: Array<{ lat: number; lon: number; ele?: number; name?: string }> = [];
    for (const step of steps) {
      if (!step.id) continue;
      const edge = this.edges.get(step.id);
      if (!edge) continue;
      const range =
        Array.isArray(step.range) && step.range.length === 2
          ? ([Number(step.range[0]), Number(step.range[1])] as [number, number])
          : undefined;
      const pts = sliceEdgePoints(edge, range);
      if (pts.length === 0) continue;

      const sampleCount = Math.min(6, Math.max(2, Math.floor(pts.length / 8)));
      for (let i = 0; i < sampleCount; i += 1) {
        const idx = Math.min(
          pts.length - 1,
          Math.round((i / (sampleCount - 1)) * (pts.length - 1)),
        );
        const [x, y, z] = pts[idx];
        const ll = this.projection.worldToLatLon(x, z);
        rawPts.push({
          lat: ll.lat,
          lon: ll.lon,
          ele: Math.round(y - (edge.kind === 'lift' ? edge.groundYOffset : 0)),
          name: i === 0 || i === sampleCount - 1 ? edge.name || undefined : undefined,
        });
      }
    }
    const maxPoints = 30;
    const stride = rawPts.length > maxPoints ? Math.ceil(rawPts.length / maxPoints) : 1;
    const sampled: Array<{ id: string; lat: number; lon: number; ele?: number; name?: string }> = [];
    for (let i = 0; i < rawPts.length; i += stride) {
      sampled.push({ id: `wp-${sampled.length + 1}`, ...rawPts[i] });
    }
    const lastRaw = rawPts[rawPts.length - 1];
    if (lastRaw && sampled.length > 0) {
      const tail = sampled[sampled.length - 1];
      if (Math.abs(tail.lat - lastRaw.lat) > 1e-5 || Math.abs(tail.lon - lastRaw.lon) > 1e-5) {
        sampled.push({ id: `wp-${sampled.length + 1}`, ...lastRaw });
      }
    }
    return sampled.slice(0, maxPoints);
  }

  buildFlightPath(
    steps: ReadonlyArray<{ kind?: string; id?: string; range?: unknown }>,
  ): FlightPathResult | null {
    const resolved = this.resolvePlanSteps(steps);
    if (resolved.length === 0) return null;

    const samples: FlightSample[] = [];
    const liftSegments: FlightLiftSegment[] = [];
    const stepLengthSpans = new Map<number, [number, number]>();
    const routeBox = new THREE.Box3();
    let totalWeightedLength = 0;

    const pushSample = (pos: THREE.Vector3, stepIndex: number, weight: number) => {
      const prev = samples[samples.length - 1];
      if (prev) {
        const d = prev.pos.distanceTo(pos);
        if (d < 0.01 && prev.stepIndex === stepIndex) return;
        totalWeightedLength += d * weight;
      }
      routeBox.expandByPoint(pos);
      samples.push({ pos: pos.clone(), length: totalWeightedLength, stepIndex });
    };

    const tempPos = new THREE.Vector3();

    for (const item of resolved) {
      const stepStartLen = totalWeightedLength;
      if (item.kind === 'lift' && item.edge) {
        const info = this.liftCableInfo.get(item.edge.id);
        if (info) {
          const edgePts = item.edge.points3D;
          const first = item.pts[0];
          const last = item.pts[item.pts.length - 1];
          const edgeFirst = edgePts[0];
          const edgeLast = edgePts[edgePts.length - 1];
          const edgeCum: number[] = [0];
          for (let i = 1; i < edgePts.length; i += 1) {
            edgeCum.push(
              edgeCum[i - 1] +
                Math.hypot(
                  edgePts[i][0] - edgePts[i - 1][0],
                  edgePts[i][1] - edgePts[i - 1][1],
                  edgePts[i][2] - edgePts[i - 1][2],
                ),
            );
          }
          const edgeTotalLen = Math.max(1, edgeCum[edgeCum.length - 1]);
          let fromDist: number;
          let toDist: number;
          if (item.range) {
            const maxIdx = Math.max(1, edgePts.length - 1);
            const r0 = Math.max(0, Math.min(maxIdx, Math.round(item.range[0])));
            const r1 = Math.max(0, Math.min(maxIdx, Math.round(item.range[1])));
            fromDist = (edgeCum[r0] / edgeTotalLen) * info.totalSpanLen;
            toDist = (edgeCum[r1] / edgeTotalLen) * info.totalSpanLen;
          } else {
            const dStart = Math.hypot(first[0] - edgeFirst[0], first[2] - edgeFirst[2]);
            const dEnd = Math.hypot(first[0] - edgeLast[0], first[2] - edgeLast[2]);
            const dLastEnd = Math.hypot(last[0] - edgeLast[0], last[2] - edgeLast[2]);
            if (dStart <= dEnd || dLastEnd < dEnd) {
              fromDist = 0;
              toDist = info.totalSpanLen;
            } else {
              fromDist = info.totalSpanLen;
              toDist = 0;
            }
          }
          const sign: 1 | -1 = toDist >= fromDist ? 1 : -1;
          const spanLen = Math.abs(toDist - fromDist);
          const l0 = totalWeightedLength;
          for (let d = 0; d < spanLen + 4; d += 4) {
            const clamped = Math.min(d, spanLen);
            const sampled = sampleLiftCable(
              info.spans,
              info.totalSpanLen,
              info.gauge,
              fromDist + sign * clamped,
              sign,
              tempPos,
            );
            if (!sampled) continue;
            pushSample(
              tempPos.set(sampled.pos.x, sampled.pos.y - 2.5, sampled.pos.z),
              item.stepIndex,
              1,
            );
          }
          const l1 = totalWeightedLength;
          const gap =
            item.edge.liftType === 'cable_car'
              ? info.totalSpanLen
              : info.isCabin
                ? 71
                : 39;
          const nearDist =
            item.edge.liftType === 'cable_car' ? 168 : info.isCabin ? 70 : 34;
          liftSegments.push({
            edgeId: item.edge.id,
            info,
            stepIndex: item.stepIndex,
            fromDist,
            toDist,
            sign,
            gap,
            nearDist,
            l0,
            l1,
          });
          stepLengthSpans.set(item.stepIndex, [l0, l1]);
          continue;
        }
        // Fallback for magic_carpet or lifts without cable spans
        const weight = 1 / 1.7;
        for (let i = 0; i < item.pts.length - 1; i += 1) {
          const p0 = item.pts[i];
          const p1 = item.pts[i + 1];
          const segLen = Math.hypot(p1[0] - p0[0], p1[2] - p0[2]);
          const divs = Math.max(1, Math.ceil(segLen / 4));
          for (let k = i === 0 ? 0 : 1; k <= divs; k += 1) {
            const t = k / divs;
            const x = p0[0] + (p1[0] - p0[0]) * t;
            const z = p0[2] + (p1[2] - p0[2]) * t;
            pushSample(
              tempPos.set(x, this.sampler.sampleHeight(x, z) + 5, z),
              item.stepIndex,
              weight,
            );
          }
        }
        stepLengthSpans.set(item.stepIndex, [stepStartLen, totalWeightedLength]);
        continue;
      }

      if (item.kind === 'walk') {
        const weight = 3;
        for (let i = 0; i < item.pts.length - 1; i += 1) {
          const p0 = item.pts[i];
          const p1 = item.pts[i + 1];
          const segLen = Math.hypot(p1[0] - p0[0], p1[2] - p0[2]);
          const divs = Math.max(1, Math.ceil(segLen / 3));
          for (let k = i === 0 ? 0 : 1; k <= divs; k += 1) {
            const t = k / divs;
            const x = p0[0] + (p1[0] - p0[0]) * t;
            const z = p0[2] + (p1[2] - p0[2]) * t;
            pushSample(
              tempPos.set(x, this.sampler.sampleHeight(x, z) + 5, z),
              item.stepIndex,
              weight,
            );
          }
        }
        stepLengthSpans.set(item.stepIndex, [stepStartLen, totalWeightedLength]);
        continue;
      }

      // Piste: Catmull-Rom spline (~3m sampling), hovering 5m above terrain
      const curved = catmullRomSample(item.pts, 3);
      for (const [x, , z] of curved) {
        pushSample(
          tempPos.set(x, this.sampler.sampleHeight(x, z) + 5, z),
          item.stepIndex,
          1,
        );
      }
      stepLengthSpans.set(item.stepIndex, [stepStartLen, totalWeightedLength]);
    }

    if (samples.length < 2 || totalWeightedLength < 1) return null;

    const durationSec = Math.max(6, totalWeightedLength / 105);
    return {
      samples,
      totalWeightedLength,
      durationSec,
      liftSegments,
      routeBox,
      stepLengthSpans,
    };
  }

  private clearFlightGroup(): void {
    this.activeFlightLiftIds.clear();
    if (!this.flightGroup) return;
    this.flightGroup.removeFromParent();
    this.flightGroup.traverse((obj) => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.InstancedMesh) {
        obj.geometry.dispose();
        if (obj.material !== this.liftSurfaceMat) {
          if (Array.isArray(obj.material)) {
            obj.material.forEach((m) => m.dispose());
          } else {
            obj.material.dispose();
          }
        }
      }
    });
    this.flightGroup = null;
    this.flightLiftMeshes = [];
    this.flightMarkerDot = null;
    this.flightMarkerChildren = [];
  }

  beginFlightVisuals(
    path: FlightPathResult,
    steps: ReadonlyArray<{ kind?: string; id?: string; range?: unknown }>,
  ): void {
    this.clearFlightGroup();
    this.flightActive = true;

    const omitLiftSteps = new Set<number>(path.liftSegments.map((s) => s.stepIndex));
    this.renderPlanOverlay(steps, {
      omitLiftStepIndices: omitLiftSteps,
      weightedSpans: path.stepLengthSpans,
      totalWeightedLength: path.totalWeightedLength,
      dimFactor: 0.06,
    });

    const group = new THREE.Group();
    group.name = 'flight-visuals';
    const liftMeshes: Array<{ seg: FlightLiftSegment; mesh: THREE.InstancedMesh }> = [];

    if (this.liftSurfaceMat) {
      for (const seg of path.liftSegments) {
        const geo = buildCarrierGeometry(seg.info.archetype);
        const cap = 2 * Math.ceil(seg.info.totalSpanLen / Math.max(1, seg.gap)) + 4;
        const mesh = new THREE.InstancedMesh(geo, this.liftSurfaceMat, cap);
        mesh.frustumCulled = false;
        mesh.count = 0;
        mesh.visible = false;
        group.add(mesh);
        liftMeshes.push({ seg, mesh });
      }
    }

    // Screen-constant white-rimmed blue marker dot for the ridden carrier
    const dotGroup = new THREE.Group();
    const dotChildren: Array<{ mesh: THREE.Mesh; pxRadius: number }> = [];
    for (const [color, pxRadius, renderOrder] of [
      [0xffffff, 9, 30],
      [ROUTE_HEX, 6.5, 31],
    ] as const) {
      const geo = new THREE.SphereGeometry(1, 20, 12);
      const mat = new THREE.MeshBasicMaterial({
        color,
        depthTest: false,
        transparent: true,
      });
      const sphere = new THREE.Mesh(geo, mat);
      sphere.renderOrder = renderOrder;
      dotGroup.add(sphere);
      dotChildren.push({ mesh: sphere, pxRadius });
    }
    dotGroup.visible = false;
    group.add(dotGroup);

    this.root.add(group);
    this.flightGroup = group;
    this.flightLiftMeshes = liftMeshes;
    this.flightMarkerDot = dotGroup;
    this.flightMarkerChildren = dotChildren;
  }

  updateFlightVisuals(
    path: FlightPathResult,
    t: number,
    camera: THREE.PerspectiveCamera,
    viewportH: number,
  ): void {
    const clamped = Math.max(0, Math.min(1, t));
    this.setFlightProgress(clamped);
    const dist = clamped * path.totalWeightedLength;

    this.activeFlightLiftIds.clear();
    if (this.flightMarkerDot) {
      this.flightMarkerDot.visible = false;
    }

    const posOut = new THREE.Vector3();
    for (const { seg, mesh } of this.flightLiftMeshes) {
      const isVisible = dist >= seg.l0 && dist <= seg.l1;
      mesh.visible = isVisible;
      if (!isVisible) continue;

      this.activeFlightLiftIds.add(seg.edgeId);
      const spanFrac = (dist - seg.l0) / Math.max(1e-6, seg.l1 - seg.l0);
      const riddenDist = seg.fromDist + seg.sign * spanFrac * Math.abs(seg.toDist - seg.fromDist);
      const total = seg.info.totalSpanLen;
      let count = 0;

      const placeCarrier = (d: number, dir: 1 | -1) => {
        if (d < 6 || d > total - 6) return;
        const sampled = sampleLiftCable(
          seg.info.spans,
          total,
          seg.info.gauge,
          d,
          dir,
          posOut,
        );
        if (!sampled) return;
        this.tmpQuat.setFromAxisAngle(this.yAxis, sampled.yaw + (dir < 0 ? Math.PI : 0));
        this.tmpMatrix.compose(sampled.pos, this.tmpQuat, this.tmpScale);
        if (count < mesh.instanceMatrix.count) {
          mesh.setMatrixAt(count++, this.tmpMatrix);
        }
      };

      const startFwd = riddenDist - Math.floor(riddenDist / seg.gap) * seg.gap;
      for (let d = startFwd; d <= total; d += seg.gap) {
        placeCarrier(d, seg.sign);
      }
      const rem = ((riddenDist + seg.gap * 0.5) % seg.gap + seg.gap) % seg.gap;
      const startRev = seg.gap - rem;
      for (let d = startRev; d <= total; d += seg.gap) {
        placeCarrier(d, seg.sign === 1 ? -1 : 1);
      }

      mesh.count = count;
      mesh.instanceMatrix.needsUpdate = true;

      if (this.flightMarkerDot) {
        const riddenSample = sampleLiftCable(
          seg.info.spans,
          total,
          seg.info.gauge,
          riddenDist,
          seg.sign,
          posOut,
        );
        if (riddenSample) {
          this.flightMarkerDot.position.set(
            riddenSample.pos.x,
            riddenSample.pos.y + 1.5,
            riddenSample.pos.z,
          );
          this.flightMarkerDot.visible = this.liftsGroup.visible;
          const proj5 = Math.max(0.01, camera.projectionMatrix.elements[5]);
          const camDistToDot = this.flightMarkerDot.position.distanceTo(camera.position);
          const safeH = Math.max(1, viewportH);
          for (const { mesh: sphere, pxRadius } of this.flightMarkerChildren) {
            const scale = (2 * camDistToDot * pxRadius) / (safeH * proj5);
            sphere.scale.setScalar(scale);
          }
        }
      }
    }
  }

  endFlightVisuals(
    steps: ReadonlyArray<{ kind?: string; id?: string; range?: unknown }> | null,
  ): THREE.Box3 | null {
    this.flightActive = false;
    this.clearFlightGroup();
    this.setFlightProgress(null);
    if (this.liftCableMat) {
      const detailAlpha =
        this.liftDetailBlend < 0
          ? 0
          : this.liftDetailBlend * this.liftDetailBlend * (3 - 2 * this.liftDetailBlend);
      this.liftCableMat.opacity = LIFT_CABLE_BASE_OPACITY * detailAlpha * this.liftFade;
    }
    if (steps && steps.length > 0) {
      return this.renderPlanOverlay(steps);
    }
    this.setDimmed(false);
    return null;
  }

  dispose(): void {
    this.flightActive = false;
    this.clearFlightGroup();
    this.clearOverlayMeshes();
    this.showSkied([]);
    for (const d of this.disposables) d.dispose();
    this.disposables.length = 0;
    const disposePinGroup = (pin: THREE.Group) => {
      const disposedTextures = new Set<THREE.Texture>();
      pin.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry.dispose();
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          for (const mat of mats) {
            if (mat instanceof THREE.MeshStandardMaterial || mat instanceof THREE.MeshBasicMaterial) {
              if (mat.map && !disposedTextures.has(mat.map)) {
                disposedTextures.add(mat.map);
                mat.map.dispose();
              }
            }
            if (mat instanceof THREE.MeshStandardMaterial) {
              if (mat.emissiveMap && !disposedTextures.has(mat.emissiveMap)) {
                disposedTextures.add(mat.emissiveMap);
                mat.emissiveMap.dispose();
              }
            }
            mat.dispose();
          }
        }
      });
    };
    disposePinGroup(this.startPin);
    disposePinGroup(this.endPin);
  }
}
