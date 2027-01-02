import * as THREE from 'three';
import { SOS_COLOR, TEAMMATE_AGE_REFRESH_MS, teammateAge, teammatePinColor } from '../core/teammateAge.ts';
import { createTeammateAvatar } from '../core/teammateAvatar.ts';
import type {
  BridgeMultiReplay,
  BridgeMultiReplayParticipant,
  BridgeReplayCommand,
  BridgeTeammate,
} from '../core/androidBridge.ts';

export interface TeamOverlayContext {
  container: HTMLElement;
  scene: THREE.Scene;
  cam: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
  surface: (x: number, z: number) => number;
  toWorld: (lat: number, lon: number) => [number, number];
  nearRadius?: number;
  setExternalCameraControl?: (active: boolean) => void;
  refresh: () => void;
}

export interface TeamOverlayController {
  setTeammates: (list: BridgeTeammate[]) => void;
  isOnMap: (place: { lat: number; lon: number }) => boolean;
  setMultiReplay: (data: BridgeMultiReplay | null) => void;
  controlMultiReplay: (cmd: BridgeReplayCommand) => void;
  syncDom: () => void;
  destroy: () => void;
}

let activeReliveCtx: TeamOverlayContext | null = null;
const reliveCtxListeners = new Set<(ctx: TeamOverlayContext | null) => void>();

export function getActiveThreeReliveContext(): TeamOverlayContext | null {
  return activeReliveCtx;
}

export function subscribeThreeReliveContext(
  cb: (ctx: TeamOverlayContext | null) => void,
): () => void {
  reliveCtxListeners.add(cb);
  cb(activeReliveCtx);
  return () => {
    reliveCtxListeners.delete(cb);
  };
}

function notifyActiveReliveCtx(ctx: TeamOverlayContext | null): void {
  activeReliveCtx = ctx;
  reliveCtxListeners.forEach((cb) => cb(ctx));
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

  float aa = 0.75;
  float alpha = (1.0 - smoothstep(uHalfWidthPx - aa, uHalfWidthPx + aa, distCss)) * uOpacity;
  if (alpha < 0.02) discard;

  gl_FragColor = vec4(uColor, alpha);
  #include <colorspace_fragment>
}
`;

function interpolateParticipant(
  p: BridgeMultiReplayParticipant,
  tMs: number,
): [number, number] | null {
  const pts = p.points;
  if (!pts || pts.length === 0 || !Number.isFinite(tMs)) return null;
  if (tMs <= pts[0][0]) return [pts[0][1], pts[0][2]];
  const last = pts[pts.length - 1];
  if (tMs >= last[0]) return [last[1], last[2]];
  let lo = 0;
  let hi = pts.length - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (pts[mid][0] <= tMs) lo = mid;
    else hi = mid;
  }
  const a = pts[lo];
  const b = pts[hi];
  const ratio = b[0] > a[0] ? (tMs - a[0]) / (b[0] - a[0]) : 0;
  return [a[1] + (b[1] - a[1]) * ratio, a[2] + (b[2] - a[2]) * ratio];
}

interface DomPinNode {
  el: HTMLDivElement;
  worldPos: THREE.Vector3;
  shown: boolean;
  lastTx: string;
}

interface ReplayCursorState {
  participant: BridgeMultiReplayParticipant;
  dot: THREE.Mesh;
  halo: THREE.Mesh;
  pin: DomPinNode;
}

export function createTeamOverlay(ctx: TeamOverlayContext): TeamOverlayController {
  notifyActiveReliveCtx(ctx);
  const { container, scene, cam, renderer, surface, toWorld, refresh } = ctx;
  const maxDist = (ctx.nearRadius && ctx.nearRadius > 0 ? ctx.nearRadius : 4096) * 1.25;

  const teammateGroup = new THREE.Group();
  const replayGroup = new THREE.Group();
  scene.add(teammateGroup, replayGroup);

  const domLayer = document.createElement('div');
  domLayer.style.cssText =
    'position:absolute;inset:0;z-index:19;pointer-events:none;overflow:hidden;';
  const teammatesEl = document.createElement('div');
  teammatesEl.style.cssText = 'position:absolute;inset:0;pointer-events:none;';
  const replayTagsEl = document.createElement('div');
  replayTagsEl.style.cssText = 'position:absolute;inset:0;pointer-events:none;';
  domLayer.append(teammatesEl, replayTagsEl);
  container.appendChild(domLayer);

  const sharedSphereGeo = new THREE.SphereGeometry(1, 16, 12);
  let teammatePins: DomPinNode[] = [];
  let lastTeammates: BridgeTeammate[] = [];
  let replayCursors: ReplayCursorState[] = [];
  let replayPinNodes: DomPinNode[] = [];
  let activeReplay: BridgeMultiReplay | null = null;
  let cursorMs = 0;
  let playing = false;
  let rate = 1;
  let rafId: number | null = null;
  let lastFrameMs = 0;

  const _viewVec = new THREE.Vector3();
  const _projVec = new THREE.Vector3();

  function clearGroup(group: THREE.Group): void {
    while (group.children.length > 0) {
      const child = group.children.pop()!;
      if (child instanceof THREE.Mesh) {
        if (child.geometry !== sharedSphereGeo) child.geometry.dispose();
        const mat = child.material;
        if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
        else mat.dispose();
      }
    }
  }

  function makeScaledSphere(
    colorCss: string | number,
    pxRadius: number,
    renderOrder: number,
    opacity = 1,
  ): THREE.Mesh {
    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(colorCss),
      depthTest: false,
      fog: false,
      transparent: opacity < 1,
      opacity,
    });
    const mesh = new THREE.Mesh(sharedSphereGeo, mat);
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

  function createRibbon(
    points: THREE.Vector3[],
    color: string | number,
    halfWidthPx: number,
    opacity: number,
    renderOrder: number,
  ): THREE.Mesh | null {
    if (points.length < 2) return null;
    const segCount = points.length - 1;
    const positions = new Float32Array(segCount * 4 * 3);
    const starts = new Float32Array(segCount * 4 * 3);
    const ends = new Float32Array(segCount * 4 * 3);
    const corners = new Float32Array(segCount * 4 * 2);
    const indices = new Uint32Array(segCount * 6);
    const cVals = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ];
    for (let i = 0; i < segCount; i++) {
      const a = points[i];
      const b = points[i + 1];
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

    const vp = new THREE.Vector2(1, 1);
    renderer.getDrawingBufferSize(vp);
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthTest: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: false,
      uniforms: {
        uViewport: { value: vp },
        uPixelRatio: { value: renderer.getPixelRatio() },
        uHalfWidthPx: { value: halfWidthPx },
        uColor: { value: new THREE.Color(color) },
        uOpacity: { value: opacity },
      },
      vertexShader: RIBBON_VERT,
      fragmentShader: RIBBON_FRAG,
    });
    const mesh = new THREE.Mesh(geom, mat);
    mesh.frustumCulled = false;
    mesh.renderOrder = renderOrder;
    mesh.onBeforeRender = () => {
      renderer.getDrawingBufferSize(mat.uniforms.uViewport.value);
      mat.uniforms.uPixelRatio.value = renderer.getPixelRatio();
    };
    return mesh;
  }

  function makePillEl(name: string, color: string, ageText?: string, stale = false, avatar?: string, sos = false): HTMLDivElement {
    const el = document.createElement('div');
    el.style.cssText =
      'position:absolute;left:0;top:0;display:none;align-items:center;gap:5px;' +
      'padding:3px 8px;border-radius:9999px;' +
      `background:${sos ? SOS_COLOR : 'rgba(15,23,42,0.88)'};` +
      'color:#ffffff;border:1.5px solid #ffffff;' +
      'font:700 11px/1.1 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;' +
      'box-shadow:0 2px 8px rgba(15,23,42,0.38);white-space:nowrap;' +
      `opacity:${stale && !sos ? '0.68' : '0.96'};will-change:transform;pointer-events:none;`;

    const dot = createTeammateAvatar(color, avatar);
    const label = document.createElement('span');
    label.textContent = sos ? `SOS ${name}` : name;
    el.append(dot, label);
    if (ageText) {
      const age = document.createElement('span');
      age.textContent = ageText;
      age.style.cssText =
        `font-size:9px;font-weight:700;padding:1px 4px;border-radius:6px;` +
        `background:${stale ? 'rgba(148,163,184,0.35)' : 'rgba(16,185,129,0.35)'};` +
        `color:${stale ? '#e2e8f0' : '#a7f3d0'};`;
      el.appendChild(age);
    }
    return el;
  }

  function syncList(list: DomPinNode[], w: number, h: number): void {
    for (let i = 0; i < list.length; i++) {
      const node = list[i];
      _viewVec.copy(node.worldPos).applyMatrix4(cam.matrixWorldInverse);
      if (_viewVec.z >= 0) {
        if (node.shown) {
          node.el.style.display = 'none';
          node.shown = false;
        }
        continue;
      }
      _projVec.copy(node.worldPos).project(cam);
      if (_projVec.z < -1 || _projVec.z > 1) {
        if (node.shown) {
          node.el.style.display = 'none';
          node.shown = false;
        }
        continue;
      }
      const sx = (_projVec.x * 0.5 + 0.5) * w;
      const sy = (-_projVec.y * 0.5 + 0.5) * h;
      if (sx < -80 || sx > w + 80 || sy < -40 || sy > h + 40) {
        if (node.shown) {
          node.el.style.display = 'none';
          node.shown = false;
        }
        continue;
      }
      if (!node.shown) {
        node.el.style.display = 'flex';
        node.shown = true;
      }
      const tx = `translate3d(${sx.toFixed(1)}px,${(sy - 9).toFixed(1)}px,0) translate(-50%,-100%)`;
      if (node.lastTx !== tx) {
        node.el.style.transform = tx;
        node.lastTx = tx;
      }
    }
  }

  function syncDom(): void {
    const w = renderer.domElement.clientWidth;
    const h = renderer.domElement.clientHeight;
    if (w <= 0 || h <= 0) return;
    if (teammatePins.length > 0) syncList(teammatePins, w, h);
    if (replayPinNodes.length > 0) syncList(replayPinNodes, w, h);
  }

  function updateReplayPositions(): void {
    for (const rc of replayCursors) {
      const ll = interpolateParticipant(rc.participant, cursorMs);
      if (!ll) continue;
      const [wx, wz] = toWorld(ll[0], ll[1]);
      const wy = surface(wx, wz) + 5.0;
      rc.dot.position.set(wx, wy, wz);
      rc.halo.position.set(wx, wy, wz);
      rc.pin.worldPos.set(wx, wy, wz);
    }
    syncDom();
    refresh();
  }

  function stopAnim(): void {
    playing = false;
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
  }

  function tick(now: number): void {
    if (!playing || !activeReplay) {
      rafId = null;
      return;
    }
    const dt = Math.min(100, Math.max(0, now - lastFrameMs));
    lastFrameMs = now;
    cursorMs += dt * rate * 20;
    if (cursorMs >= activeReplay.endMs) {
      cursorMs = activeReplay.endMs;
      playing = false;
    }
    updateReplayPositions();
    if (playing) {
      rafId = requestAnimationFrame(tick);
    } else {
      rafId = null;
    }
  }

  const ageTimer = window.setInterval(() => {
    if (lastTeammates.length > 0) controller.setTeammates(lastTeammates);
  }, TEAMMATE_AGE_REFRESH_MS);

  const controller: TeamOverlayController = {
    isOnMap({ lat, lon }) {
      const [wx, wz] = toWorld(lat, lon);
      return Math.abs(wx) <= maxDist && Math.abs(wz) <= maxDist;
    },

    setTeammates(list) {
      lastTeammates = Array.isArray(list) ? list : [];
      clearGroup(teammateGroup);
      teammatePins = [];
      teammatesEl.replaceChildren();
      if (!Array.isArray(list)) {
        refresh();
        return;
      }
      for (const tm of list) {
        if (!Number.isFinite(tm.lat) || !Number.isFinite(tm.lon)) continue;
        const [wx, wz] = toWorld(tm.lat, tm.lon);
        if (Math.abs(wx) > maxDist || Math.abs(wz) > maxDist) continue;
        const wy = surface(wx, wz) + 4.8;
        const age = teammateAge(tm.updatedAt);
        const color = teammatePinColor(tm, age.stale);
        const halo = makeScaledSphere(color, 13, 24, age.stale ? 0.16 : 0.3);
        halo.position.set(wx, wy, wz);
        const border = makeScaledSphere(0xffffff, 7.2, 25, 1);
        border.position.set(wx, wy, wz);
        const core = makeScaledSphere(color, 5.2, 26, age.stale ? 0.72 : 1);
        core.position.set(wx, wy, wz);
        teammateGroup.add(halo, border, core);

        const pill = makePillEl(tm.name, color, age.text, age.stale, tm.avatar, tm.sos);
        teammatesEl.appendChild(pill);
        teammatePins.push({ el: pill, worldPos: new THREE.Vector3(wx, wy, wz), shown: false, lastTx: '' });
      }
      syncDom();
      refresh();
    },

    setMultiReplay(data) {
      stopAnim();
      clearGroup(replayGroup);
      replayCursors = [];
      replayPinNodes = [];
      replayTagsEl.replaceChildren();
      const validStart = data && Number.isFinite(data.startMs) ? data.startMs : NaN;
      const validEnd = data && Number.isFinite(data.endMs) ? data.endMs : NaN;
      activeReplay =
        data &&
        Array.isArray(data.participants) &&
        data.participants.length > 0 &&
        Number.isFinite(validStart) &&
        Number.isFinite(validEnd)
          ? {
              ...data,
              startMs: validStart,
              endMs: Math.max(validStart, validEnd),
            }
          : null;
      const hasReplay = Boolean(activeReplay);
      teammateGroup.visible = !hasReplay;
      teammatesEl.style.display = hasReplay ? 'none' : '';
      if (!activeReplay) {
        refresh();
        return;
      }
      cursorMs = activeReplay.startMs;

      activeReplay.participants.forEach((p, idx) => {
        if (!Array.isArray(p.points) || p.points.length < 2) return;
        const cleanPts = p.points.filter(
          (pt) =>
            Array.isArray(pt) &&
            pt.length >= 3 &&
            Number.isFinite(pt[0]) &&
            Number.isFinite(pt[1]) &&
            Number.isFinite(pt[2]),
        );
        if (cleanPts.length < 2) return;
        const cleanParticipant: BridgeMultiReplayParticipant = { ...p, points: cleanPts };
        const worldPts: THREE.Vector3[] = [];
        for (const pt of cleanPts) {
          const [wx, wz] = toWorld(pt[1], pt[2]);
          if (Math.abs(wx) > maxDist || Math.abs(wz) > maxDist) continue;
          worldPts.push(new THREE.Vector3(wx, surface(wx, wz) + 4.5 + idx * 0.25, wz));
        }
        if (worldPts.length >= 2) {
          const casing = createRibbon(worldPts, 0xffffff, 4.4, 0.92, 18 + idx * 2);
          const core = createRibbon(worldPts, p.color || '#0284c7', 3.1, 0.96, 19 + idx * 2);
          if (casing) replayGroup.add(casing);
          if (core) replayGroup.add(core);
        }

        const ll = interpolateParticipant(cleanParticipant, cursorMs);
        if (!ll) return;
        const [sx, sz] = toWorld(ll[0], ll[1]);
        const sy = surface(sx, sz) + 5.0;
        const color = p.color || '#0284c7';
        const halo = makeScaledSphere(color, 14, 27, 0.32);
        halo.position.set(sx, sy, sz);
        const dot = makeScaledSphere(color, 6.2, 28, 1);
        dot.position.set(sx, sy, sz);
        replayGroup.add(halo, dot);

        const el = makePillEl(p.name, color);
        el.style.zIndex = String(10 + idx);
        replayTagsEl.appendChild(el);
        const pinNode: DomPinNode = {
          el,
          worldPos: new THREE.Vector3(sx, sy, sz),
          shown: false,
          lastTx: '',
        };
        replayPinNodes.push(pinNode);
        replayCursors.push({
          participant: cleanParticipant,
          dot,
          halo,
          pin: pinNode,
        });
      });

      syncDom();
      refresh();
    },

    controlMultiReplay(cmd) {
      if (!activeReplay || !cmd) return;
      if (cmd.action === 'play') {
        if (cursorMs >= activeReplay.endMs) cursorMs = activeReplay.startMs;
        playing = true;
        lastFrameMs = performance.now();
        if (rafId === null) rafId = requestAnimationFrame(tick);
      } else if (cmd.action === 'pause') {
        stopAnim();
      } else if (cmd.action === 'seek' && typeof cmd.value === 'number' && Number.isFinite(cmd.value)) {
        cursorMs = Math.max(activeReplay.startMs, Math.min(activeReplay.endMs, cmd.value));
        updateReplayPositions();
      } else if (cmd.action === 'rate' && typeof cmd.value === 'number' && Number.isFinite(cmd.value)) {
        rate = Math.max(0.5, cmd.value);
      }
    },

    syncDom,

    destroy() {
      if (activeReliveCtx === ctx) {
        notifyActiveReliveCtx(null);
      }
      window.clearInterval(ageTimer);
      stopAnim();
      clearGroup(teammateGroup);
      clearGroup(replayGroup);
      sharedSphereGeo.dispose();
      scene.remove(teammateGroup, replayGroup);
      teammatePins = [];
      replayCursors = [];
      replayPinNodes = [];
      domLayer.remove();
    },
  };
  return controller;
}
