import * as THREE from 'three';
import type { BridgeNavOverlay, BridgePlanWaypoint } from '../core/androidBridge.ts';

export interface SkiPlanOverlayContext {
  container: HTMLElement;
  scene: THREE.Scene;
  cam: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
  surface: (x: number, z: number) => number;
  toWorld: (lat: number, lon: number) => [number, number];
  toGeo: (x: number, z: number) => { lat: number; lon: number };
  nearRadius?: number;
  snap: () => void;
  onWaypointsChange: (waypoints: BridgePlanWaypoint[]) => void;
}

export type SkiPlanInteractionMode = 'browse' | 'tap' | 'draw';

export interface SkiPlanOverlayController {
  setDrawMode: (enabled: boolean) => void;
  setInteractionMode: (mode: SkiPlanInteractionMode) => void;
  /** Taps add route points now, so the map must not also select a run and move the camera. */
  isPlacingPoints: () => boolean;
  /** The place on the ground under a point of the screen, or null off the detailed map. */
  pickGround: (clientX: number, clientY: number) => { lat: number; lon: number } | null;
  setPlanWaypoints: (waypoints: BridgePlanWaypoint[]) => void;
  setNavigationOverlay: (nav: BridgeNavOverlay | null) => void;
  setHoverPoint: (pt: { lat: number; lon: number; ele?: number } | null) => void;
  syncPins: () => void;
  undo: () => void;
  reverse: () => void;
  clear: () => void;
  destroy: () => void;
}

interface Vec3 {
  x: number;
  y: number;
  z: number;
}

interface RibbonOptions {
  color: number;
  halfWidthPx: number;
  opacity: number;
  depthTest: boolean;
  renderOrder: number;
  stencilBit?: number;
}

function pointToSegmentDistSq3D(p: Vec3, a: Vec3, b: Vec3): number {
  const vx = b.x - a.x;
  const vy = b.y - a.y;
  const vz = b.z - a.z;
  const lenSq = vx * vx + vy * vy + vz * vz;
  if (lenSq < 1e-6) {
    const dx = p.x - a.x;
    const dy = p.y - a.y;
    const dz = p.z - a.z;
    return dx * dx + dy * dy + dz * dz;
  }
  let t = ((p.x - a.x) * vx + (p.y - a.y) * vy + (p.z - a.z) * vz) / lenSq;
  t = Math.max(0, Math.min(1, t));
  const dx = p.x - (a.x + vx * t);
  const dy = p.y - (a.y + vy * t);
  const dz = p.z - (a.z + vz * t);
  return dx * dx + dy * dy + dz * dz;
}

function simplifyRange3D(
  pts: ReadonlyArray<Vec3>,
  start: number,
  end: number,
  tolSq: number,
  keep: Uint8Array,
): void {
  if (end <= start + 1) return;
  let maxDistSq = -1;
  let splitIdx = start;
  const first = pts[start];
  const last = pts[end];
  for (let i = start + 1; i < end; i++) {
    const dSq = pointToSegmentDistSq3D(pts[i], first, last);
    if (dSq > maxDistSq) {
      maxDistSq = dSq;
      splitIdx = i;
    }
  }
  if (maxDistSq > tolSq) {
    keep[splitIdx] = 1;
    simplifyRange3D(pts, start, splitIdx, tolSq, keep);
    simplifyRange3D(pts, splitIdx, end, tolSq, keep);
  }
}

/**
 * 3D Douglas-Peucker simplification for freehand terrain strokes (Spec §10).
 */
export function simplifyPolyline3D(pts: Vec3[], toleranceM = 20): Vec3[] {
  const n = pts.length;
  if (n <= 2) return pts.slice();
  const keep = new Uint8Array(n);
  keep[0] = 1;
  keep[n - 1] = 1;
  simplifyRange3D(pts, 0, n - 1, toleranceM * toleranceM, keep);
  const out: Vec3[] = [];
  for (let i = 0; i < n; i++) {
    if (keep[i]) out.push(pts[i]);
  }
  return out;
}

function pointToSeg2D(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const vx = bx - ax;
  const vy = by - ay;
  const lenSq = vx * vx + vy * vy;
  if (lenSq < 1e-4) return Math.hypot(px - ax, py - ay);
  const t = Math.max(0, Math.min(1, ((px - ax) * vx + (py - ay) * vy) / lenSq));
  return Math.hypot(px - (ax + vx * t), py - (ay + vy * t));
}

function makeWpId(): string {
  return `wp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

const RIBBON_VERT = /* glsl */ `
attribute vec3 aStart;
attribute vec3 aEnd;
attribute vec2 aCorner;

uniform vec2 uViewport;
uniform float uPixelRatio;
uniform float uHalfWidthPx;

varying vec2 vP0;
varying vec2 vP1;

void main() {
  mat4 mvp = projectionMatrix * modelViewMatrix;
  vec4 a = mvp * vec4(aStart, 1.0);
  vec4 b = mvp * vec4(aEnd, 1.0);

  if (a.w < 1.0 && b.w < 1.0) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    vP0 = vec2(-10000.0);
    vP1 = vec2(-10000.0);
    return;
  }

  if (a.w < 1.0) {
    float t = (1.0 - a.w) / max(0.0001, b.w - a.w);
    a = mix(a, b, clamp(t, 0.0, 1.0));
  } else if (b.w < 1.0) {
    float t = (1.0 - b.w) / max(0.0001, a.w - b.w);
    b = mix(b, a, clamp(t, 0.0, 1.0));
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
  gl_Position = q;
}
`;

const RIBBON_FRAG = /* glsl */ `
uniform float uPixelRatio;
uniform float uHalfWidthPx;
uniform vec3 uColor;
uniform float uOpacity;

varying vec2 vP0;
varying vec2 vP1;

void main() {
  vec2 pa = gl_FragCoord.xy - vP0;
  vec2 ba = vP1 - vP0;
  float denom = dot(ba, ba);
  float h = denom > 0.0001 ? clamp(dot(pa, ba) / denom, 0.0, 1.0) : 0.0;
  float distCss = length(pa - ba * h) / max(0.5, uPixelRatio);

  float aa = 0.8;
  float alpha = (1.0 - smoothstep(uHalfWidthPx - aa, uHalfWidthPx + aa, distCss)) * uOpacity;
  if (alpha < 0.02) discard;

  gl_FragColor = vec4(uColor, alpha);
  #include <colorspace_fragment>
}
`;

export function createSkiPlanOverlay(ctx: SkiPlanOverlayContext): SkiPlanOverlayController {
  const { container, scene, cam, renderer, surface, toWorld, toGeo, snap, onWaypointsChange } = ctx;
  const nearRadius = ctx.nearRadius && ctx.nearRadius > 0 ? ctx.nearRadius : 4096;
  const maxNear = nearRadius * 0.96;
  const clampLimit = nearRadius * 1.35;

  const planGroup = new THREE.Group();
  const strokeGroup = new THREE.Group();
  const navGroup = new THREE.Group();
  const hoverGroup = new THREE.Group();
  scene.add(planGroup, strokeGroup, navGroup, hoverGroup);

  const raycaster = new THREE.Raycaster();
  const pinLayerEl = document.createElement('div');
  pinLayerEl.style.cssText =
    'position:absolute;inset:0;z-index:20;pointer-events:none;overflow:hidden;';
  const planPinsEl = document.createElement('div');
  planPinsEl.style.cssText = 'position:absolute;inset:0;pointer-events:none;';
  const navPinsEl = document.createElement('div');
  navPinsEl.style.cssText = 'position:absolute;inset:0;pointer-events:none;';
  pinLayerEl.append(planPinsEl, navPinsEl);
  container.appendChild(pinLayerEl);

  const overlayEl = document.createElement('div');
  overlayEl.style.cssText =
    'position:absolute;inset:0;z-index:21;pointer-events:none;touch-action:none;cursor:crosshair;';
  container.appendChild(overlayEl);

  interface DomPinRecord {
    el: HTMLDivElement;
    worldPos: THREE.Vector3;
    shown: boolean;
    lastTx: string;
  }
  let planPinNodes: DomPinRecord[] = [];
  let navPinNodes: DomPinRecord[] = [];
  const _projVec = new THREE.Vector3();
  const _viewVec = new THREE.Vector3();
  const _ndcVec = new THREE.Vector2();

  let interactionMode: SkiPlanInteractionMode = 'browse';
  let drawMode = false;
  let planWaypoints: BridgePlanWaypoint[] = [];
  let undoStack: BridgePlanWaypoint[][] = [];
  let navOverlay: BridgeNavOverlay | null = null;

  let activePointerId: number | null = null;
  let dragIndex: number | null = null;
  let strokePts: Vec3[] = [];
  let strokeActiveInsideNear = false;
  let tapDownPos: { id: number; x: number; y: number; time: number } | null = null;

  const sharedAnchorGeo = new THREE.SphereGeometry(1, 14, 10);
  const sharedHaloGeo = new THREE.SphereGeometry(1, 18, 14);

  function createRibbonMesh(points: THREE.Vector3[], options: RibbonOptions): THREE.Mesh | null {
    if (points.length < 2) return null;
    const segCount = points.length - 1;
    const positions = new Float32Array(segCount * 4 * 3);
    const starts = new Float32Array(segCount * 4 * 3);
    const ends = new Float32Array(segCount * 4 * 3);
    const corners = new Float32Array(segCount * 4 * 2);
    const indices = new Uint32Array(segCount * 6);

    for (let i = 0; i < segCount; i++) {
      const a = points[i];
      const b = points[i + 1];
      const vBase = i * 4;
      const cVals = [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ];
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

        const ci = (vBase + k) * 2;
        corners[ci] = cVals[k][0];
        corners[ci + 1] = cVals[k][1];
      }
      const ii = i * 6;
      indices[ii] = vBase;
      indices[ii + 1] = vBase + 1;
      indices[ii + 2] = vBase + 2;
      indices[ii + 3] = vBase;
      indices[ii + 4] = vBase + 2;
      indices[ii + 5] = vBase + 3;
    }

    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geom.setAttribute('aStart', new THREE.BufferAttribute(starts, 3));
    geom.setAttribute('aEnd', new THREE.BufferAttribute(ends, 3));
    geom.setAttribute('aCorner', new THREE.BufferAttribute(corners, 2));
    geom.setIndex(new THREE.BufferAttribute(indices, 1));

    const viewport = new THREE.Vector2(1, 1);
    renderer.getDrawingBufferSize(viewport);
    const stencilBit = options.stencilBit ?? 0;
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthTest: options.depthTest,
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
        uPixelRatio: { value: renderer.getPixelRatio() },
        uHalfWidthPx: { value: options.halfWidthPx },
        uColor: { value: new THREE.Color(options.color) },
        uOpacity: { value: options.opacity },
      },
      vertexShader: RIBBON_VERT,
      fragmentShader: RIBBON_FRAG,
    });

    const mesh = new THREE.Mesh(geom, mat);
    mesh.frustumCulled = false;
    mesh.renderOrder = options.renderOrder;
    mesh.onBeforeRender = () => {
      renderer.getDrawingBufferSize(mat.uniforms.uViewport.value);
      mat.uniforms.uPixelRatio.value = renderer.getPixelRatio();
    };
    return mesh;
  }

  function addTwoPassRibbon(
    group: THREE.Group,
    pts: THREE.Vector3[],
    colorHex: number,
    halfWidthPx: number,
    casingPx: number,
    renderOrderBase: number,
    mainOpacity = 0.98,
    ghostOpacity = 0.34,
    stencilBit = 16,
  ): void {
    // Pass 0: stencil-deduped through-ridge ghost fill (never double-blends or washes out white)
    const ghost = createRibbonMesh(pts, {
      color: colorHex,
      halfWidthPx,
      opacity: ghostOpacity,
      depthTest: false,
      renderOrder: renderOrderBase,
      stencilBit,
    });
    // Pass 1: pure white outer casing draped onto terrain depth
    const casing = createRibbonMesh(pts, {
      color: 0xffffff,
      halfWidthPx: halfWidthPx + casingPx,
      opacity: 0.95,
      depthTest: true,
      renderOrder: renderOrderBase + 1,
    });
    // Pass 2: pure colored core drawn strictly ABOVE casing so dense segments never whiten the center
    const core = createRibbonMesh(pts, {
      color: colorHex,
      halfWidthPx,
      opacity: mainOpacity,
      depthTest: true,
      renderOrder: renderOrderBase + 2,
    });
    if (ghost) group.add(ghost);
    if (casing) group.add(casing);
    if (core) group.add(core);
  }

  function makeScreenScaledSphere(
    geo: THREE.SphereGeometry,
    colorHex: number,
    pxRadius: number,
    renderOrder: number,
    opacity = 1,
  ): THREE.Mesh {
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      depthTest: false,
      fog: false,
      transparent: opacity < 1,
      opacity,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    mesh.renderOrder = renderOrder;
    mesh.onBeforeRender = () => {
      const dist = mesh.position.distanceTo(cam.position);
      const h = Math.max(1, renderer.domElement.clientHeight);
      const scale = (2 * dist * pxRadius) / (h * cam.projectionMatrix.elements[5]);
      mesh.scale.setScalar(scale);
      mesh.updateMatrixWorld(true);
    };
    return mesh;
  }

  function createDomPin(
    label: string,
    fillCss: string,
    diameterPx: number,
    zIndex: number,
    extraShadow = '',
    opacity = 1,
  ): HTMLDivElement {
    const el = document.createElement('div');
    const fontSize = label.length >= 3 ? 9 : label.length === 2 ? 11 : 12;
    const shadow = extraShadow
      ? `${extraShadow},0 2px 6px rgba(15,23,42,0.38)`
      : '0 2px 6px rgba(15,23,42,0.38)';
    el.textContent = label;
    el.style.cssText =
      `position:absolute;left:0;top:0;width:${diameterPx}px;height:${diameterPx}px;` +
      `border-radius:9999px;background:${fillCss};color:#ffffff;border:2.5px solid #ffffff;` +
      `box-sizing:border-box;display:none;align-items:center;justify-content:center;` +
      `font:800 ${fontSize}px/1 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;` +
      `box-shadow:${shadow};opacity:${opacity};z-index:${zIndex};` +
      `will-change:transform;pointer-events:none;user-select:none;`;
    return el;
  }

  function syncPinList(list: DomPinRecord[], w: number, h: number): void {
    for (let i = 0; i < list.length; i++) {
      const item = list[i];
      _viewVec.copy(item.worldPos).applyMatrix4(cam.matrixWorldInverse);
      if (_viewVec.z >= 0) {
        if (item.shown) {
          item.el.style.display = 'none';
          item.shown = false;
        }
        continue;
      }
      _projVec.copy(item.worldPos).project(cam);
      if (_projVec.z < -1 || _projVec.z > 1) {
        if (item.shown) {
          item.el.style.display = 'none';
          item.shown = false;
        }
        continue;
      }
      const sx = (_projVec.x * 0.5 + 0.5) * w;
      const sy = (-_projVec.y * 0.5 + 0.5) * h;
      if (sx < -40 || sx > w + 40 || sy < -40 || sy > h + 40) {
        if (item.shown) {
          item.el.style.display = 'none';
          item.shown = false;
        }
        continue;
      }
      if (!item.shown) {
        item.el.style.display = 'flex';
        item.shown = true;
      }
      const tx = `translate3d(${sx.toFixed(1)}px,${(sy - 6).toFixed(1)}px,0) translate(-50%,-100%)`;
      if (item.lastTx !== tx) {
        item.el.style.transform = tx;
        item.lastTx = tx;
      }
    }
  }

  function syncPins(): void {
    const w = renderer.domElement.clientWidth;
    const h = renderer.domElement.clientHeight;
    if (w <= 0 || h <= 0) return;
    if (planPinNodes.length > 0) syncPinList(planPinNodes, w, h);
    if (navPinNodes.length > 0) syncPinList(navPinNodes, w, h);
  }

  function clearGroup(group: THREE.Group): void {
    while (group.children.length > 0) {
      const child = group.children.pop()!;
      if (child instanceof THREE.Sprite) {
        const mat = child.material;
        mat.map?.dispose();
        mat.dispose();
      } else if (child instanceof THREE.Mesh || child instanceof THREE.Line) {
        if (child.geometry !== sharedAnchorGeo && child.geometry !== sharedHaloGeo) {
          child.geometry.dispose();
        }
        const mat = child.material;
        if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
        else mat.dispose();
      }
    }
  }

  function buildSegmentPoints(a: BridgePlanWaypoint, b: BridgePlanWaypoint): THREE.Vector3[] {
    const [x0, z0] = toWorld(a.lat, a.lon);
    const [x1, z1] = toWorld(b.lat, b.lon);
    const segLen = Math.hypot(x1 - x0, z1 - z0);
    const steps = Math.max(1, Math.min(60, Math.ceil(segLen / 20)));
    const out: THREE.Vector3[] = [];
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const sx = x0 + (x1 - x0) * t;
      const sz = z0 + (z1 - z0) * t;
      out.push(new THREE.Vector3(sx, surface(sx, sz) + 4.5, sz));
    }
    return out;
  }

  function buildTerrainHuggingPoints(wps: BridgePlanWaypoint[], startIdx = 0, endIdx = wps.length - 1): THREE.Vector3[] {
    const out: THREE.Vector3[] = [];
    const lo = Math.max(0, startIdx);
    const hi = Math.min(wps.length - 1, endIdx);
    for (let i = lo; i < hi; i++) {
      const seg = buildSegmentPoints(wps[i], wps[i + 1]);
      if (i > lo) seg.shift();
      out.push(...seg);
    }
    return out;
  }

  function renderPlan(): void {
    clearGroup(planGroup);
    planPinNodes = [];
    planPinsEl.replaceChildren();
    if (planWaypoints.length >= 2) {
      const linePts = buildTerrainHuggingPoints(planWaypoints);
      addTwoPassRibbon(planGroup, linePts, 0x0284c7, 3.8, 1.6, 18, 1.0, 0.35, 16);
    }
    planWaypoints.forEach((wp, idx) => {
      const [wx, wz] = toWorld(wp.lat, wp.lon);
      const wy = surface(wx, wz) + 4.5;
      const isDragging = idx === dragIndex;
      const isStart = idx === 0;
      const isFinish = idx === planWaypoints.length - 1 && planWaypoints.length > 1;

      const pinColor = isDragging
        ? '#f59e0b'
        : isStart
          ? '#16a34a'
          : isFinish
            ? '#dc2626'
            : '#0284c7';
      const anchorHex = isDragging ? 0xf59e0b : isStart ? 0x16a34a : isFinish ? 0xdc2626 : 0x0284c7;
      const pxDiameter = isDragging ? 30 : isStart || isFinish ? 26 : 22;
      const zIdx = isDragging ? 6 : isStart || isFinish ? 4 : 2;
      const extraShadow = isDragging ? '0 0 0 5px rgba(245,158,11,0.35)' : '';

      const anchorBorder = makeScreenScaledSphere(sharedAnchorGeo, 0xffffff, 5.2, 22);
      anchorBorder.position.set(wx, wy, wz);
      const anchorDot = makeScreenScaledSphere(sharedAnchorGeo, anchorHex, 3.6, 23);
      anchorDot.position.set(wx, wy, wz);
      planGroup.add(anchorBorder, anchorDot);

      const pinEl = createDomPin(String(idx + 1), pinColor, pxDiameter, zIdx, extraShadow);
      planPinsEl.appendChild(pinEl);
      planPinNodes.push({ el: pinEl, worldPos: new THREE.Vector3(wx, wy, wz), shown: false, lastTx: '' });
    });
    syncPins();
    snap();
  }

  function renderStroke(): void {
    clearGroup(strokeGroup);
    if (strokePts.length >= 2) {
      const pts = strokePts.map((p) => new THREE.Vector3(p.x, p.y + 4.8, p.z));
      const casing = createRibbonMesh(pts, {
        color: 0xffffff,
        halfWidthPx: 5.6,
        opacity: 0.9,
        depthTest: false,
        renderOrder: 26,
      });
      const core = createRibbonMesh(pts, {
        color: 0xf59e0b,
        halfWidthPx: 4.0,
        opacity: 0.96,
        depthTest: false,
        renderOrder: 27,
      });
      if (casing) strokeGroup.add(casing);
      if (core) strokeGroup.add(core);
    }
    snap();
  }

  function renderNav(): void {
    clearGroup(navGroup);
    navPinNodes = [];
    navPinsEl.replaceChildren();
    const hasNav = Boolean(navOverlay && navOverlay.waypoints.length);
    planGroup.visible = !hasNav;
    planPinsEl.style.display = hasNav ? 'none' : '';
    if (!hasNav || !navOverlay) {
      snap();
      return;
    }
    const wps = navOverlay.waypoints;
    const activeIdx = Math.max(0, Math.min(wps.length - 1, navOverlay.activeWaypointIndex));

    if (wps.length >= 2) {
      // Completed legs strictly prior to the leg currently approaching activeIdx
      if (activeIdx >= 2) {
        const passedPts = buildTerrainHuggingPoints(wps, 0, activeIdx - 1);
        if (passedPts.length >= 2) {
          addTwoPassRibbon(navGroup, passedPts, 0x94a3b8, 3.0, 1.4, 17, 1.0, 0.28, 32);
        }
      }
      // Active approaching leg + upcoming route
      const upcomingStart = Math.max(0, activeIdx - 1);
      if (upcomingStart < wps.length - 1) {
        const upcomingPts = buildTerrainHuggingPoints(wps, upcomingStart, wps.length - 1);
        if (upcomingPts.length >= 2) {
          addTwoPassRibbon(navGroup, upcomingPts, 0x10b981, 4.2, 1.8, 20, 1.0, 0.35, 64);
        }
      }
    }

    wps.forEach((wp, idx) => {
      const [wx, wz] = toWorld(wp.lat, wp.lon);
      const wy = surface(wx, wz) + 4.5;
      if (idx === activeIdx) {
        const halo = makeScreenScaledSphere(sharedHaloGeo, 0x10b981, 20, 24, 0.30);
        halo.position.set(wx, wy, wz);
        const anchorBorder = makeScreenScaledSphere(sharedAnchorGeo, 0xffffff, 6.2, 25);
        anchorBorder.position.set(wx, wy, wz);
        const anchorCore = makeScreenScaledSphere(sharedAnchorGeo, 0x059669, 4.2, 26);
        anchorCore.position.set(wx, wy, wz);
        navGroup.add(halo, anchorBorder, anchorCore);

        const pinEl = createDomPin(String(idx + 1), '#059669', 30, 7, '0 0 0 6px rgba(16,185,129,0.35)');
        navPinsEl.appendChild(pinEl);
        navPinNodes.push({ el: pinEl, worldPos: new THREE.Vector3(wx, wy, wz), shown: false, lastTx: '' });
      } else if (idx < activeIdx) {
        const anchor = makeScreenScaledSphere(sharedAnchorGeo, 0x64748b, 3.2, 24, 0.8);
        anchor.position.set(wx, wy, wz);
        navGroup.add(anchor);

        const pinEl = createDomPin(String(idx + 1), '#64748b', 20, 2, '', 0.85);
        navPinsEl.appendChild(pinEl);
        navPinNodes.push({ el: pinEl, worldPos: new THREE.Vector3(wx, wy, wz), shown: false, lastTx: '' });
      } else {
        const anchorBorder = makeScreenScaledSphere(sharedAnchorGeo, 0xffffff, 4.8, 24);
        anchorBorder.position.set(wx, wy, wz);
        const anchorDot = makeScreenScaledSphere(sharedAnchorGeo, 0x10b981, 3.4, 25);
        anchorDot.position.set(wx, wy, wz);
        navGroup.add(anchorBorder, anchorDot);

        const pinEl = createDomPin(String(idx + 1), '#10b981', 23, 3);
        navPinsEl.appendChild(pinEl);
        navPinNodes.push({ el: pinEl, worldPos: new THREE.Vector3(wx, wy, wz), shown: false, lastTx: '' });
      }
    });
    syncPins();
    snap();
  }

  function projectToScreen(x: number, y: number, z: number): { x: number; y: number; visible: boolean } {
    _projVec.set(x, y, z).project(cam);
    const rect = renderer.domElement.getBoundingClientRect();
    return {
      x: (_projVec.x * 0.5 + 0.5) * rect.width,
      y: (-_projVec.y * 0.5 + 0.5) * rect.height,
      visible: _projVec.z >= -1 && _projVec.z <= 1,
    };
  }

  /**
   * Occlusion-aware ray-march against the resort heightmap surface(x, z),
   * constrained to the high-resolution `near` DEM bounds so overview swipes
   * never latch onto distant backdrop peaks.
   */
  function pickTerrain(clientX: number, clientY: number, clampIfOutside = false): Vec3 | null {
    const rect = renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const ndcX = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ndcY = -((clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(_ndcVec.set(ndcX, ndcY), cam);

    const origin = raycaster.ray.origin;
    const dir = raycaster.ray.direction;

    let t = 10;
    let prevT = 0;

    while (t < 20000) {
      const px = origin.x + dir.x * t;
      const py = origin.y + dir.y * t;
      const pz = origin.z + dir.z * t;
      const h = surface(px, pz);
      if (py - h <= 0) {
        let lo = prevT;
        let hi = t;
        for (let iter = 0; iter < 7; iter++) {
          const mid = (lo + hi) * 0.5;
          const mx = origin.x + dir.x * mid;
          const my = origin.y + dir.y * mid;
          const mz = origin.z + dir.z * mid;
          if (my - surface(mx, mz) <= 0) hi = mid;
          else lo = mid;
        }
        let fx = origin.x + dir.x * hi;
        let fz = origin.z + dir.z * hi;
        if (Math.abs(fx) > maxNear || Math.abs(fz) > maxNear) {
          if (clampIfOutside && Math.abs(fx) <= clampLimit && Math.abs(fz) <= clampLimit) {
            fx = Math.max(-maxNear, Math.min(maxNear, fx));
            fz = Math.max(-maxNear, Math.min(maxNear, fz));
          } else {
            return null;
          }
        }
        return { x: fx, y: surface(fx, fz), z: fz };
      }
      prevT = t;
      t += Math.max(5, t * 0.012);
    }
    return null;
  }

  function pushUndoSnapshot(): void {
    undoStack.push(planWaypoints.map((w) => ({ ...w })));
    if (undoStack.length > 25) undoStack.shift();
  }

  function onPointerDown(e: PointerEvent): void {
    if (!drawMode || activePointerId !== null) return;
    if (e.pointerType === 'mouse' && e.button === 2) {
      e.preventDefault();
      e.stopPropagation();
      renderer.domElement.onpointerdown?.(e);
      return;
    }
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    try {
      overlayEl.setPointerCapture(e.pointerId);
    } catch {
      // Ignore if pointer cannot be captured
    }
    activePointerId = e.pointerId;

    const rect = renderer.domElement.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;

    // 1. Check hit on existing waypoint pin/anchor -> drag it
    for (let i = 0; i < planWaypoints.length; i++) {
      const [wx, wz] = toWorld(planWaypoints[i].lat, planWaypoints[i].lon);
      const sc = projectToScreen(wx, surface(wx, wz) + 4.5, wz);
      if (sc.visible && Math.hypot(sc.x - sx, sc.y - sy) <= 28) {
        pushUndoSnapshot();
        dragIndex = i;
        renderPlan();
        return;
      }
    }

    // 2. Check hit near existing segment -> insert & drag
    for (let i = 1; i < planWaypoints.length; i++) {
      const [ax, az] = toWorld(planWaypoints[i - 1].lat, planWaypoints[i - 1].lon);
      const [bx, bz] = toWorld(planWaypoints[i].lat, planWaypoints[i].lon);
      const pa = projectToScreen(ax, surface(ax, az) + 4.5, az);
      const pb = projectToScreen(bx, surface(bx, bz) + 4.5, bz);
      if (pa.visible && pb.visible && pointToSeg2D(sx, sy, pa.x, pa.y, pb.x, pb.y) <= 20) {
        const hit = pickTerrain(e.clientX, e.clientY, false);
        if (hit) {
          pushUndoSnapshot();
          const geo = toGeo(hit.x, hit.z);
          planWaypoints.splice(i, 0, {
            id: makeWpId(),
            lat: geo.lat,
            lon: geo.lon,
            ele: hit.y,
            name: `P${i + 1}`,
          });
          dragIndex = i;
          renderPlan();
          return;
        }
      }
    }

    // 3. Otherwise start freehand stroke on near terrain
    strokePts = [];
    strokeActiveInsideNear = false;
    const hit = pickTerrain(e.clientX, e.clientY, false);
    if (hit) {
      strokeActiveInsideNear = true;
      strokePts.push(hit);
      renderStroke();
    }
  }

  function onPointerMove(e: PointerEvent): void {
    if (!drawMode || e.pointerId !== activePointerId) return;
    e.preventDefault();
    e.stopPropagation();

    const hit = pickTerrain(e.clientX, e.clientY, dragIndex !== null || strokeActiveInsideNear);
    if (!hit) return;

    if (dragIndex !== null && dragIndex < planWaypoints.length) {
      const geo = toGeo(hit.x, hit.z);
      planWaypoints[dragIndex] = {
        ...planWaypoints[dragIndex],
        lat: geo.lat,
        lon: geo.lon,
        ele: hit.y,
      };
      renderPlan();
      return;
    }

    if (!strokeActiveInsideNear) strokeActiveInsideNear = true;
    const last = strokePts[strokePts.length - 1];
    if (!last || Math.hypot(hit.x - last.x, hit.z - last.z) >= 10) {
      strokePts.push(hit);
      renderStroke();
    }
  }

  function onPointerUp(e: PointerEvent): void {
    if (!drawMode || e.pointerId !== activePointerId) return;
    e.preventDefault();
    e.stopPropagation();
    activePointerId = null;

    if (dragIndex !== null) {
      dragIndex = null;
      renderPlan();
      onWaypointsChange(planWaypoints.map((w) => ({ ...w })));
      return;
    }

    if (strokePts.length >= 2) {
      pushUndoSnapshot();
      let simplified = simplifyPolyline3D(strokePts, 20);
      if (simplified.length > 40) {
        const step = (simplified.length - 1) / 39;
        const capped: Vec3[] = [];
        for (let i = 0; i < 40; i++) {
          capped.push(simplified[Math.round(i * step)]);
        }
        simplified = capped;
      }
      const nextWps = simplified.map((pt, idx) => {
        const geo = toGeo(pt.x, pt.z);
        return {
          id: makeWpId(),
          lat: geo.lat,
          lon: geo.lon,
          ele: pt.y,
          name: `P${planWaypoints.length + idx + 1}`,
        };
      });
      planWaypoints = planWaypoints.concat(nextWps);
      renderPlan();
      onWaypointsChange(planWaypoints.map((w) => ({ ...w })));
    } else if (strokePts.length === 1) {
      pushUndoSnapshot();
      const pt = strokePts[0];
      const geo = toGeo(pt.x, pt.z);
      planWaypoints = planWaypoints.concat([
        {
          id: makeWpId(),
          lat: geo.lat,
          lon: geo.lon,
          ele: pt.y,
          name: `P${planWaypoints.length + 1}`,
        },
      ]);
      renderPlan();
      onWaypointsChange(planWaypoints.map((w) => ({ ...w })));
    }

    strokePts = [];
    strokeActiveInsideNear = false;
    renderStroke();
  }

  function onPointerCancel(e: PointerEvent): void {
    if (e.pointerId !== activePointerId) return;
    activePointerId = null;
    if (dragIndex !== null) {
      dragIndex = null;
      const prev = undoStack.pop();
      if (prev) planWaypoints = prev;
      renderPlan();
    }
    strokePts = [];
    strokeActiveInsideNear = false;
    renderStroke();
  }

  function onContextMenu(e: MouseEvent): void {
    if (!drawMode) return;
    e.preventDefault();
  }

  function onOverlayWheel(e: WheelEvent): void {
    if (!drawMode) return;
    renderer.domElement.onwheel?.(e);
  }

  function onCanvasPointerDown(e: PointerEvent): void {
    if (interactionMode !== 'tap' || e.target !== renderer.domElement) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    tapDownPos = { id: e.pointerId, x: e.clientX, y: e.clientY, time: performance.now() };
  }

  function onCanvasPointerUp(e: PointerEvent): void {
    if (interactionMode !== 'tap' || !tapDownPos || e.pointerId !== tapDownPos.id) return;
    const dx = e.clientX - tapDownPos.x;
    const dy = e.clientY - tapDownPos.y;
    const dt = performance.now() - tapDownPos.time;
    tapDownPos = null;
    if (Math.hypot(dx, dy) >= 6 || dt >= 400) return;
    const hit = pickTerrain(e.clientX, e.clientY, false);
    if (!hit) return;
    pushUndoSnapshot();
    const geo = toGeo(hit.x, hit.z);
    planWaypoints = planWaypoints.concat([
      {
        id: makeWpId(),
        lat: geo.lat,
        lon: geo.lon,
        ele: hit.y,
        name: `P${planWaypoints.length + 1}`,
      },
    ]);
    renderPlan();
    onWaypointsChange(planWaypoints.map((w) => ({ ...w })));
  }

  // Two quick points close together are not a request to zoom in
  function onDoubleClickCapture(e: MouseEvent): void {
    if (interactionMode === 'tap' && e.target === renderer.domElement) e.stopPropagation();
  }

  function onCanvasPointerCancel(): void {
    tapDownPos = null;
  }

  function applyInteractionMode(mode: SkiPlanInteractionMode): void {
    interactionMode = mode;
    drawMode = mode === 'draw';
    overlayEl.style.pointerEvents = mode === 'draw' ? 'auto' : 'none';
    if (mode !== 'draw') {
      activePointerId = null;
      if (dragIndex !== null) {
        dragIndex = null;
        const prev = undoStack.pop();
        if (prev) planWaypoints = prev;
        renderPlan();
      }
      strokePts = [];
      strokeActiveInsideNear = false;
      renderStroke();
    }
    if (mode !== 'tap') {
      tapDownPos = null;
    }
  }

  function renderHoverPoint(pt: { lat: number; lon: number; ele?: number } | null): void {
    clearGroup(hoverGroup);
    if (!pt || !Number.isFinite(pt.lat) || !Number.isFinite(pt.lon)) {
      snap();
      return;
    }
    const [wx, wz] = toWorld(pt.lat, pt.lon);
    const wy = surface(wx, wz) + 5.2;
    const halo = makeScreenScaledSphere(sharedHaloGeo, 0x0ea5e9, 14, 28, 0.34);
    halo.position.set(wx, wy, wz);
    const border = makeScreenScaledSphere(sharedAnchorGeo, 0xffffff, 6.2, 29);
    border.position.set(wx, wy, wz);
    const core = makeScreenScaledSphere(sharedAnchorGeo, 0x0284c7, 4.2, 30);
    core.position.set(wx, wy, wz);
    hoverGroup.add(halo, border, core);
    snap();
  }

  overlayEl.addEventListener('pointerdown', onPointerDown);
  overlayEl.addEventListener('pointermove', onPointerMove);
  overlayEl.addEventListener('pointerup', onPointerUp);
  overlayEl.addEventListener('pointercancel', onPointerCancel);
  overlayEl.addEventListener('contextmenu', onContextMenu);
  overlayEl.addEventListener('wheel', onOverlayWheel, { passive: false });
  renderer.domElement.addEventListener('pointerdown', onCanvasPointerDown);
  renderer.domElement.addEventListener('pointerup', onCanvasPointerUp);
  renderer.domElement.addEventListener('pointercancel', onCanvasPointerCancel);
  container.addEventListener('dblclick', onDoubleClickCapture, true);

  return {
    setDrawMode(enabled) {
      applyInteractionMode(enabled ? 'draw' : 'browse');
    },
    setInteractionMode(mode) {
      applyInteractionMode(mode);
    },
    isPlacingPoints: () => interactionMode === 'tap',
    pickGround(clientX, clientY) {
      const hit = pickTerrain(clientX, clientY);
      return hit ? toGeo(hit.x, hit.z) : null;
    },
    setPlanWaypoints(waypoints) {
      // The app echoes our own edits back; taking them as new would wipe the undo history.
      if (JSON.stringify(waypoints) === JSON.stringify(planWaypoints)) return;
      undoStack = [];
      planWaypoints = Array.isArray(waypoints) ? waypoints.map((w) => ({ ...w })) : [];
      renderPlan();
    },
    setNavigationOverlay(nav) {
      navOverlay =
        nav && Array.isArray(nav.waypoints)
          ? { ...nav, waypoints: nav.waypoints.map((w) => ({ ...w })) }
          : null;
      renderNav();
    },
    setHoverPoint(pt) {
      renderHoverPoint(pt);
    },
    syncPins,
    undo() {
      const prev = undoStack.pop();
      if (prev) {
        planWaypoints = prev;
      } else if (planWaypoints.length > 0) {
        planWaypoints = planWaypoints.slice(0, -1);
      }
      renderPlan();
      onWaypointsChange(planWaypoints.map((w) => ({ ...w })));
    },
    reverse() {
      if (planWaypoints.length < 2) return;
      pushUndoSnapshot();
      planWaypoints = planWaypoints.slice().reverse();
      renderPlan();
      onWaypointsChange(planWaypoints.map((w) => ({ ...w })));
    },
    clear() {
      if (planWaypoints.length > 0) pushUndoSnapshot();
      planWaypoints = [];
      renderPlan();
      onWaypointsChange([]);
    },
    destroy() {
      overlayEl.removeEventListener('pointerdown', onPointerDown);
      overlayEl.removeEventListener('pointermove', onPointerMove);
      overlayEl.removeEventListener('pointerup', onPointerUp);
      overlayEl.removeEventListener('pointercancel', onPointerCancel);
      overlayEl.removeEventListener('contextmenu', onContextMenu);
      overlayEl.removeEventListener('wheel', onOverlayWheel);
      renderer.domElement.removeEventListener('pointerdown', onCanvasPointerDown);
      renderer.domElement.removeEventListener('pointerup', onCanvasPointerUp);
      renderer.domElement.removeEventListener('pointercancel', onCanvasPointerCancel);
      container.removeEventListener('dblclick', onDoubleClickCapture, true);
      overlayEl.remove();
      planPinNodes = [];
      navPinNodes = [];
      pinLayerEl.remove();
      clearGroup(planGroup);
      clearGroup(strokeGroup);
      clearGroup(navGroup);
      clearGroup(hoverGroup);
      sharedAnchorGeo.dispose();
      sharedHaloGeo.dispose();
      scene.remove(planGroup, strokeGroup, navGroup, hoverGroup);
    },
  };
}
