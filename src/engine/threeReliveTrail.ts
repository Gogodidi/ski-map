import * as THREE from 'three';
import type { TeamOverlayContext } from './teamOverlay.ts';
import type { ThreeCameraState } from './threeReliveCamera.ts';
import {
  slopeToColor,
  speedToColor,
  type ReliveColorMode,
  type ReliveFrameSample,
  type ReliveParticipantTrack,
} from '../planner/reliveTrackProcessor.ts';

interface RibbonPass {
  mesh: THREE.Mesh;
  mat: THREE.ShaderMaterial;
}

interface TrailEntry {
  id: string;
  color: string;
  isMulti: boolean;
  totalDistM: number;
  passes: RibbonPass[];
  cursor: THREE.Mesh;
  cursorBorder: THREE.Mesh;
  halo: THREE.Mesh;
  pillEl: HTMLDivElement | null;
  pillShown: boolean;
  pillLastTx: string;
}

export interface ThreeReliveTrailController {
  setTracks: (participants: ReadonlyArray<ReliveParticipantTrack>, colorMode: ReliveColorMode) => void;
  updateFrame: (sample: ReliveFrameSample, camState: ThreeCameraState) => void;
  dispose: () => void;
}

/**
 * Screen-space SDF anti-aliased ribbon shaders shared with the aerial preview
 * and `skiPlanOverlay`. The entire terrain-hugging polyline is uploaded once with cumulative
 * arc-length distances (`aDist`), and `uProgressDist` smoothly clips the trail continuously
 * in the fragment shader — eliminating discrete segment popping and flickering.
 */
const RELIVE_RIBBON_VERT = /* glsl */ `
attribute vec3 aStart;
attribute vec3 aEnd;
attribute vec2 aCorner;
attribute vec2 aDist;
attribute vec3 aColor0;
attribute vec3 aColor1;

uniform vec2 uViewport;
uniform float uPixelRatio;
uniform float uHalfWidthPx;

varying vec2 vP0;
varying vec2 vP1;
varying vec2 vDist;
varying vec3 vColor0;
varying vec3 vColor1;

void main() {
  mat4 mvp = projectionMatrix * modelViewMatrix;
  vec4 a = mvp * vec4(aStart, 1.0);
  vec4 b = mvp * vec4(aEnd, 1.0);

  if (a.w < 1.0 && b.w < 1.0) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    vP0 = vec2(-10000.0);
    vP1 = vec2(-10000.0);
    vDist = aDist;
    vColor0 = aColor0;
    vColor1 = aColor1;
    return;
  }

  float d0 = aDist.x;
  float d1 = aDist.y;
  vec3 c0 = aColor0;
  vec3 c1 = aColor1;

  if (a.w < 1.0) {
    float t = clamp((1.0 - a.w) / max(0.0001, b.w - a.w), 0.0, 1.0);
    a = mix(a, b, t);
    d0 = mix(d0, d1, t);
    c0 = mix(c0, c1, t);
  } else if (b.w < 1.0) {
    float t = clamp((1.0 - b.w) / max(0.0001, a.w - b.w), 0.0, 1.0);
    b = mix(b, a, t);
    d1 = mix(d1, d0, t);
    c1 = mix(c1, c0, t);
  }

  vec2 p0 = (a.xy / a.w * 0.5 + 0.5) * uViewport;
  vec2 p1 = (b.xy / b.w * 0.5 + 0.5) * uViewport;
  vec2 delta = p1 - p0;
  float len = length(delta);
  vec2 along = len > 0.001 ? delta / len : vec2(1.0, 0.0);
  vec2 side = vec2(-along.y, along.x);

  float padPx = (uHalfWidthPx + 1.5) * uPixelRatio;
  vec4 q = aCorner.x < 0.0 ? a : b;
  q.xy += (along * aCorner.x + side * aCorner.y) * padPx * 2.0 * q.w / uViewport;

  vP0 = p0;
  vP1 = p1;
  vDist = vec2(d0, d1);
  vColor0 = c0;
  vColor1 = c1;
  gl_Position = q;
}
`;

const RELIVE_RIBBON_FRAG = /* glsl */ `
uniform float uPixelRatio;
uniform float uHalfWidthPx;
uniform float uOpacity;
uniform float uProgressDist;
uniform float uUseVertexColor;
uniform vec3 uSolidColor;
uniform float uCrispEdge;

varying vec2 vP0;
varying vec2 vP1;
varying vec2 vDist;
varying vec3 vColor0;
varying vec3 vColor1;

void main() {
  vec2 pa = gl_FragCoord.xy - vP0;
  vec2 ba = vP1 - vP0;
  float denom = dot(ba, ba);
  float h = denom > 0.0001 ? clamp(dot(pa, ba) / denom, 0.0, 1.0) : 0.0;

  float fragDist = mix(vDist.x, vDist.y, h);
  if (fragDist > uProgressDist) discard;

  float distCss = length(pa - ba * h) / max(0.5, uPixelRatio);
  float alpha;
  if (uCrispEdge > 0.5) {
    if (distCss > uHalfWidthPx) discard;
    alpha = uOpacity;
  } else {
    float aa = 0.85;
    alpha = (1.0 - smoothstep(uHalfWidthPx - aa, uHalfWidthPx + aa, distCss)) * uOpacity;
    if (alpha < 0.02) discard;
  }

  vec3 col = uUseVertexColor > 0.5 ? mix(vColor0, vColor1, h) : uSolidColor;
  gl_FragColor = vec4(col, alpha);
  #include <colorspace_fragment>
}
`;

function makePill(name: string, color: string): HTMLDivElement {
  const el = document.createElement('div');
  el.textContent = name;
  el.style.position = 'absolute';
  el.style.left = '0';
  el.style.top = '0';
  el.style.display = 'none';
  el.style.willChange = 'transform';
  el.style.padding = '2px 7px';
  el.style.borderRadius = '999px';
  el.style.background = 'rgba(15, 23, 42, 0.85)';
  el.style.border = `1.5px solid ${color}`;
  el.style.color = '#f8fafc';
  el.style.fontSize = '11px';
  el.style.fontWeight = '700';
  el.style.whiteSpace = 'nowrap';
  el.style.pointerEvents = 'none';
  return el;
}

interface DenseVertex {
  x: number;
  y: number;
  z: number;
  distM: number;
  color: THREE.Color;
}

function sampleTerrainSlopeDeg(ctx: TeamOverlayContext, x: number, z: number): number {
  const eps = 6;
  const hx = (ctx.surface(x + eps, z) - ctx.surface(x - eps, z)) / (2 * eps);
  const hz = (ctx.surface(x, z + eps) - ctx.surface(x, z - eps)) / (2 * eps);
  if (!Number.isFinite(hx) || !Number.isFinite(hz)) return 0;
  return Math.atan(Math.hypot(hx, hz)) * (180 / Math.PI);
}

/**
 * Densify track points along the 3D heightmap surface (every ~14m) so the ribbon hugs
 * ridges and valleys smoothly without clipping into terrain.
 */
function buildTerrainHuggingVertices(
  ctx: TeamOverlayContext,
  participant: ReliveParticipantTrack,
  isMulti: boolean,
  colorMode: ReliveColorMode,
): DenseVertex[] {
  const pts = participant.points;
  const out: DenseVertex[] = [];
  if (pts.length < 2) return out;

  const participantCol = new THREE.Color(participant.color);

  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    const [x0, z0] = ctx.toWorld(a.lat, a.lon);
    const [x1, z1] = ctx.toWorld(b.lat, b.lon);
    const segLen = Math.hypot(x1 - x0, z1 - z0);
    const steps = Math.max(1, Math.min(24, Math.ceil(segLen / 14)));
    const startStep = i === 0 ? 0 : 1;

    for (let s = startStep; s <= steps; s++) {
      const t = s / steps;
      const sx = x0 + (x1 - x0) * t;
      const sz = z0 + (z1 - z0) * t;
      const sy = ctx.surface(sx, sz) + 4.5;
      const distM = a.distM + (b.distM - a.distM) * t;

      let c: THREE.Color;
      if (isMulti) {
        c = participantCol.clone();
      } else if (colorMode === 'slope') {
        const trackSlope = Math.abs(a.slopeDeg + (b.slopeDeg - a.slopeDeg) * t);
        const demSlope = sampleTerrainSlopeDeg(ctx, sx, sz);
        c = new THREE.Color(slopeToColor(Math.max(demSlope, trackSlope)));
      } else {
        const speedKmh = a.speedKmh + (b.speedKmh - a.speedKmh) * t;
        c = new THREE.Color(speedToColor(speedKmh));
      }

      out.push({ x: sx, y: sy, z: sz, distM, color: c });
    }
  }
  return out;
}

function buildSdfRibbonGeometry(vertices: ReadonlyArray<DenseVertex>): THREE.BufferGeometry {
  const segCount = Math.max(0, vertices.length - 1);
  const positions = new Float32Array(segCount * 4 * 3);
  const starts = new Float32Array(segCount * 4 * 3);
  const ends = new Float32Array(segCount * 4 * 3);
  const corners = new Float32Array(segCount * 4 * 2);
  const dists = new Float32Array(segCount * 4 * 2);
  const colors0 = new Float32Array(segCount * 4 * 3);
  const colors1 = new Float32Array(segCount * 4 * 3);
  const indices = new Uint32Array(segCount * 6);

  const cVals: Array<[number, number]> = [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ];

  for (let i = 0; i < segCount; i++) {
    const a = vertices[i];
    const b = vertices[i + 1];
    const vBase = i * 4;
    for (let k = 0; k < 4; k++) {
      const vi = (vBase + k) * 3;
      const pos = k === 0 || k === 3 ? a : b;
      positions[vi] = pos.x;
      positions[vi + 1] = pos.y;
      positions[vi + 2] = pos.z;

      starts[vi] = a.x;
      starts[vi + 1] = a.y;
      starts[vi + 2] = a.z;

      ends[vi] = b.x;
      ends[vi + 1] = b.y;
      ends[vi + 2] = b.z;

      colors0[vi] = a.color.r;
      colors0[vi + 1] = a.color.g;
      colors0[vi + 2] = a.color.b;

      colors1[vi] = b.color.r;
      colors1[vi + 1] = b.color.g;
      colors1[vi + 2] = b.color.b;

      const ci = (vBase + k) * 2;
      corners[ci] = cVals[k][0];
      corners[ci + 1] = cVals[k][1];
      dists[ci] = a.distM;
      dists[ci + 1] = b.distM;
    }

    const ii = i * 6;
    indices[ii] = vBase;
    indices[ii + 1] = vBase + 1;
    indices[ii + 2] = vBase + 2;
    indices[ii + 3] = vBase;
    indices[ii + 4] = vBase + 2;
    indices[ii + 5] = vBase + 3;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('aStart', new THREE.BufferAttribute(starts, 3));
  geo.setAttribute('aEnd', new THREE.BufferAttribute(ends, 3));
  geo.setAttribute('aCorner', new THREE.BufferAttribute(corners, 2));
  geo.setAttribute('aDist', new THREE.BufferAttribute(dists, 2));
  geo.setAttribute('aColor0', new THREE.BufferAttribute(colors0, 3));
  geo.setAttribute('aColor1', new THREE.BufferAttribute(colors1, 3));
  geo.setIndex(new THREE.BufferAttribute(indices, 1));
  return geo;
}

export function createThreeReliveTrail(ctx: TeamOverlayContext): ThreeReliveTrailController {
  const group = new THREE.Group();
  group.name = 'relive-trail-group';
  ctx.scene.add(group);

  const domLayer = document.createElement('div');
  domLayer.style.position = 'absolute';
  domLayer.style.inset = '0';
  domLayer.style.pointerEvents = 'none';
  domLayer.style.overflow = 'hidden';
  domLayer.style.zIndex = '5';
  ctx.container.appendChild(domLayer);

  const sphereGeo = new THREE.SphereGeometry(1, 18, 14);
  const savedCamPos = ctx.cam.position.clone();
  const savedCamQuat = ctx.cam.quaternion.clone();
  ctx.setExternalCameraControl?.(true);
  const projVec = new THREE.Vector3();
  const viewVec = new THREE.Vector3();

  let entries: TrailEntry[] = [];
  const entriesById = new Map<string, TrailEntry>();

  function makeScreenScaledSphere(
    color: string | number,
    pxRadius: number,
    renderOrder: number,
    opacity = 1,
  ): THREE.Mesh {
    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(color),
      transparent: true,
      opacity,
      depthTest: false,
      depthWrite: false,
      fog: false,
    });
    const mesh = new THREE.Mesh(sphereGeo, mat);
    mesh.frustumCulled = false;
    mesh.renderOrder = renderOrder;
    mesh.onBeforeRender = () => {
      const dist = mesh.position.distanceTo(ctx.cam.position);
      const h = Math.max(1, ctx.renderer.domElement.clientHeight);
      const scale = (2 * dist * pxRadius) / (h * ctx.cam.projectionMatrix.elements[5]);
      mesh.scale.setScalar(scale);
      mesh.updateMatrixWorld(true);
    };
    return mesh;
  }

  function createPass(
    sharedGeo: THREE.BufferGeometry,
    opts: {
      halfWidthPx: number;
      opacity: number;
      depthTest: boolean;
      renderOrder: number;
      useVertexColor: boolean;
      solidColor: number;
      stencilBit?: number;
    },
  ): RibbonPass {
    const viewport = new THREE.Vector2(1, 1);
    ctx.renderer.getDrawingBufferSize(viewport);
    const stencilBit = opts.stencilBit ?? 0;
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthTest: opts.depthTest,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: false,
      ...(stencilBit
        ? {
            stencilWrite: true,
            stencilWriteMask: stencilBit,
            stencilRef: stencilBit,
            stencilFuncMask: stencilBit,
            stencilFunc: THREE.NotEqualStencilFunc,
            stencilZPass: THREE.ReplaceStencilOp,
          }
        : {}),
      uniforms: {
        uViewport: { value: viewport },
        uPixelRatio: { value: ctx.renderer.getPixelRatio() },
        uHalfWidthPx: { value: opts.halfWidthPx },
        uOpacity: { value: opts.opacity },
        uProgressDist: { value: 0 },
        uUseVertexColor: { value: opts.useVertexColor ? 1.0 : 0.0 },
        uSolidColor: { value: new THREE.Color(opts.solidColor) },
        uCrispEdge: { value: stencilBit ? 1.0 : 0.0 },
      },
      vertexShader: RELIVE_RIBBON_VERT,
      fragmentShader: RELIVE_RIBBON_FRAG,
    });

    const mesh = new THREE.Mesh(sharedGeo, mat);
    mesh.frustumCulled = false;
    mesh.renderOrder = opts.renderOrder;
    mesh.onBeforeRender = () => {
      ctx.renderer.getDrawingBufferSize(mat.uniforms.uViewport.value);
      mat.uniforms.uPixelRatio.value = ctx.renderer.getPixelRatio();
    };
    return { mesh, mat };
  }

  function clearEntries(): void {
    for (const e of entries) {
      const disposedGeos = new Set<THREE.BufferGeometry>();
      for (const pass of e.passes) {
        if (!disposedGeos.has(pass.mesh.geometry)) {
          pass.mesh.geometry.dispose();
          disposedGeos.add(pass.mesh.geometry);
        }
        pass.mat.dispose();
        group.remove(pass.mesh);
      }
      (e.cursor.material as THREE.Material).dispose();
      (e.cursorBorder.material as THREE.Material).dispose();
      (e.halo.material as THREE.Material).dispose();
      group.remove(e.cursor, e.cursorBorder, e.halo);
      e.pillEl?.remove();
    }
    entries = [];
    entriesById.clear();
  }

  return {
    setTracks(participants, colorMode) {
      clearEntries();
      const isMulti = participants.length > 1;

      for (const p of participants) {
        if (p.points.length < 2) continue;
        const vertices = buildTerrainHuggingVertices(ctx, p, isMulti, colorMode);
        if (vertices.length < 2) continue;

        const sharedGeo = buildSdfRibbonGeometry(vertices);
        const totalDistM = vertices[vertices.length - 1].distM;

        // 3 passes matching skiPlanOverlay:
        // Pass 0: stencil-deduped through-ridge ghost with crisp edge (no AA fringe seams)
        const ghostPass = createPass(sharedGeo, {
          halfWidthPx: 4.2,
          opacity: 0.34,
          depthTest: false,
          renderOrder: 26,
          useVertexColor: true,
          solidColor: 0xffffff,
          stencilBit: 16,
        });
        // Pass 1: seamless white outer casing draped on terrain depth (no stencil so joints merge cleanly)
        const casingPass = createPass(sharedGeo, {
          halfWidthPx: 6.2,
          opacity: 1.0,
          depthTest: true,
          renderOrder: 27,
          useVertexColor: false,
          solidColor: 0xffffff,
        });
        // Pass 2: seamless speed/slope colored core strictly above casing (no stencil -> 100% continuous)
        const corePass = createPass(sharedGeo, {
          halfWidthPx: 4.2,
          opacity: 1.0,
          depthTest: true,
          renderOrder: 28,
          useVertexColor: true,
          solidColor: 0xffffff,
        });

        const halo = makeScreenScaledSphere(p.color, 15, 31, 0.32);
        const cursorBorder = makeScreenScaledSphere(0xffffff, 8.5, 32, 1);
        const cursor = makeScreenScaledSphere(p.color, 6.0, 33, 1);

        group.add(ghostPass.mesh, casingPass.mesh, corePass.mesh, halo, cursorBorder, cursor);

        // Only show floating name pill in multi-participant team replay (hide single-track route names)
        let pillEl: HTMLDivElement | null = null;
        if (isMulti) {
          pillEl = makePill(p.name, p.color);
          domLayer.appendChild(pillEl);
        }

        const entry: TrailEntry = {
          id: p.id,
          color: p.color,
          isMulti,
          totalDistM,
          passes: [ghostPass, casingPass, corePass],
          cursor,
          cursorBorder,
          halo,
          pillEl,
          pillShown: false,
          pillLastTx: '',
        };
        entries.push(entry);
        entriesById.set(p.id, entry);
      }
    },

    updateFrame(sample, camState) {
      ctx.cam.position.set(camState.position[0], camState.position[1], camState.position[2]);
      ctx.cam.lookAt(camState.target[0], camState.target[1], camState.target[2]);
      ctx.cam.updateMatrixWorld();

      const w = ctx.renderer.domElement.clientWidth;
      const h = ctx.renderer.domElement.clientHeight;

      for (const pSample of sample.participants) {
        const entry = entriesById.get(pSample.id);
        if (!entry) continue;

        const progressDist = Math.max(0, Math.min(entry.totalDistM, pSample.point.distM));
        for (const pass of entry.passes) {
          pass.mat.uniforms.uProgressDist.value = progressDist;
        }

        const [wx, wz] = ctx.toWorld(pSample.point.lat, pSample.point.lon);
        const wy = ctx.surface(wx, wz) + 5.0;
        entry.cursor.position.set(wx, wy, wz);
        entry.cursorBorder.position.set(wx, wy, wz);
        entry.halo.position.set(wx, wy, wz);

        if (entry.pillEl && w > 0 && h > 0) {
          viewVec.set(wx, wy, wz).applyMatrix4(ctx.cam.matrixWorldInverse);
          if (viewVec.z < 0) {
            projVec.set(wx, wy, wz).project(ctx.cam);
            if (projVec.z >= -1 && projVec.z <= 1) {
              const sx = (projVec.x * 0.5 + 0.5) * w;
              const sy = (-projVec.y * 0.5 + 0.5) * h;
              if (!entry.pillShown) {
                entry.pillEl.style.display = 'block';
                entry.pillShown = true;
              }
              const tx = `translate3d(${sx.toFixed(1)}px,${sy.toFixed(1)}px,0) translate(-50%,-145%)`;
              if (entry.pillLastTx !== tx) {
                entry.pillEl.style.transform = tx;
                entry.pillLastTx = tx;
              }
            } else if (entry.pillShown) {
              entry.pillEl.style.display = 'none';
              entry.pillShown = false;
            }
          } else if (entry.pillShown) {
            entry.pillEl.style.display = 'none';
            entry.pillShown = false;
          }
        }
      }

      ctx.renderer.render(ctx.scene, ctx.cam);
    },

    dispose() {
      clearEntries();
      sphereGeo.dispose();
      ctx.scene.remove(group);
      domLayer.remove();
      ctx.cam.position.copy(savedCamPos);
      ctx.cam.quaternion.copy(savedCamQuat);
      ctx.cam.updateMatrixWorld();
      ctx.setExternalCameraControl?.(false);
      ctx.refresh();
    },
  };
}
