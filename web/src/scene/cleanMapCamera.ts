import * as THREE from 'three';
import type { TerrainHeightSampler } from '../core/heightSampler.ts';

export interface SphericalPose {
  x: number;
  y: number;
  z: number;
  r: number;
  a: number;
  t: number;
  fov?: number;
}

export interface CameraInsets {
  left: number;
  bottom: number;
  top: number;
  still: boolean;
}

export interface CleanMapCameraCallbacks {
  onClick?: (clientX: number, clientY: number) => void;
  onMoveStart?: () => void;
  onHover?: (clientX: number, clientY: number) => string;
}

interface ActivePointer {
  id: number;
  x: number;
  y: number;
  type: string;
}

interface TwoFingerGesture {
  dist: number;
  angle: number;
  midX: number;
  midY: number;
  startTime: number;
  moved: number;
}

const MIN_DIST = 80;
const MAX_DIST = 18000;
/** The column of buttons on the right of the map. */
const BUTTONS_W = 64;
const MIN_PITCH = 0.08;
const MAX_PITCH = 1.48;
const MIN_CLEARANCE = 28;
const FLIGHT_MIN_DIST = 20;
const FLIGHT_MAX_DIST = 1900;
const FLIGHT_MIN_PITCH = 0.095;
const FLIGHT_MAX_PITCH = 1.49;
const FLIGHT_CLEARANCE = 45;
const FLIGHT_DAMP_TAU = 0.16;
const DAMP_RATE_IDLE = 10.5;
const DAMP_RATE_DRAG = 24;
const INERTIA_DECAY = 5.2;

export class CleanMapCamera {
  private readonly camera: THREE.PerspectiveCamera;
  private readonly dom: HTMLCanvasElement;
  private readonly callbacks: CleanMapCameraCallbacks;
  private sampler: TerrainHeightSampler | null = null;
  private panLimit = 3900;
  private externalControl = false;
  private flightMode: { spin: number; tilt: number; moved: boolean } | null = null;

  private readonly goal: SphericalPose = { x: 0, y: 500, z: 0, r: 6200, a: 0.5, t: 0.5, fov: 43 };
  private readonly cur: SphericalPose = { x: 0, y: 500, z: 0, r: 6200, a: 0.5, t: 0.5, fov: 43 };
  private panVelX = 0;
  private panVelZ = 0;
  private lastSampleX = 0;
  private lastSampleZ = 0;
  private lastSampleTime = 0;

  private tween: {
    start: SphericalPose;
    end: SphericalPose;
    elapsed: number;
    duration: number;
  } | null = null;

  /** What `framePoints` is moving to. Any other move replaces the tween. */
  private framed: { points: THREE.Vector3[]; tween: unknown } | null = null;

  private insets: CameraInsets = { left: 0, bottom: 0, top: 0, still: false };
  private readonly pointers = new Map<number, ActivePointer>();
  private dragMode: 'none' | 'pan' | 'orbit' = 'none';
  private dragStartPos: [number, number] = [0, 0];
  private dragMoved = 0;
  private grabAnchorY = 0;
  private grabAnchorWorld = new THREE.Vector3();
  private grabActive = false;
  private readonly dragStartCamera = new THREE.PerspectiveCamera();
  private dragStartGoalX = 0;
  private dragStartGoalZ = 0;
  private dragStartRadius = 6200;
  private twoFinger: TwoFingerGesture | null = null;
  private lastHoverCheckMs = 0;

  private readonly raycaster = new THREE.Raycaster();
  private readonly ndc = new THREE.Vector2();
  private readonly tmpPlane = new THREE.Plane();
  private readonly tmpHit = new THREE.Vector3();
  private readonly tmpDir = new THREE.Vector3();
  private readonly tmpRight = new THREE.Vector3();
  private readonly tmpFwd = new THREE.Vector3();
  private readonly upVec = new THREE.Vector3(0, 1, 0);

  constructor(
    camera: THREE.PerspectiveCamera,
    dom: HTMLCanvasElement,
    callbacks: CleanMapCameraCallbacks = {},
  ) {
    this.camera = camera;
    this.dom = dom;
    this.callbacks = callbacks;

    this.dom.style.outline = 'none';
    this.dom.style.cursor = 'grab';
    this.dom.style.touchAction = 'none';
    this.dom.tabIndex = 0;

    this.bindEvents();
    this.applyCameraTransform();
  }

  setSampler(sampler: TerrainHeightSampler): void {
    this.sampler = sampler;
  }

  setPanBounds(limit: number): void {
    this.panLimit = Math.max(1000, limit);
  }

  setExternalControl(active: boolean): void {
    this.externalControl = active;
    if (active) {
      this.panVelX = 0;
      this.panVelZ = 0;
      this.tween = null;
    }
  }

  enterFlightMode(initialRadius: number, initialTilt = 0.46): void {
    this.flightMode = {
      spin: 0,
      tilt: THREE.MathUtils.clamp(initialTilt, FLIGHT_MIN_PITCH, FLIGHT_MAX_PITCH),
      moved: false,
    };
    this.tween = null;
    this.panVelX = 0;
    this.panVelZ = 0;
    this.dragMode = 'none';
    this.grabActive = false;
    this.externalControl = false;
    this.goal.r = THREE.MathUtils.clamp(initialRadius, FLIGHT_MIN_DIST, FLIGHT_MAX_DIST);
  }

  exitFlightMode(): void {
    this.flightMode = null;
  }

  getFlightOffsets(): { spin: number; tilt: number } | null {
    if (!this.flightMode) return null;
    return { spin: this.flightMode.spin, tilt: this.flightMode.tilt };
  }

  consumeFlightMoved(): boolean {
    if (!this.flightMode || !this.flightMode.moved) return false;
    this.flightMode.moved = false;
    return true;
  }

  getGoalRadius(): number {
    return this.goal.r;
  }

  setFlightPose(
    pose: Partial<SphericalPose>,
    snap = false,
    posSnapWeight = 0,
  ): void {
    if (pose.x !== undefined) this.goal.x = pose.x;
    if (pose.y !== undefined) this.goal.y = pose.y;
    if (pose.z !== undefined) this.goal.z = pose.z;
    if (pose.r !== undefined) {
      this.goal.r = THREE.MathUtils.clamp(pose.r, FLIGHT_MIN_DIST, FLIGHT_MAX_DIST);
    }
    if (pose.t !== undefined) {
      this.goal.t = THREE.MathUtils.clamp(pose.t, FLIGHT_MIN_PITCH, FLIGHT_MAX_PITCH);
    }
    if (pose.a !== undefined) {
      this.goal.a += this.shortestAngleDelta(this.goal.a, pose.a);
    }
    if (pose.fov !== undefined) {
      this.goal.fov = pose.fov;
    }
    if (posSnapWeight > 0) {
      this.cur.x += (this.goal.x - this.cur.x) * posSnapWeight;
      this.cur.y += (this.goal.y - this.cur.y) * posSnapWeight;
      this.cur.z += (this.goal.z - this.cur.z) * posSnapWeight;
    }
    if (snap) {
      Object.assign(this.cur, this.goal);
      this.applyCameraTransform();
    }
  }

  setInsets(insets: CameraInsets): void {
    const { left, top, bottom } = this.insets;
    this.insets = { ...insets };
    this.applyViewOffset();
    // The panel that belongs to what is being shown opens a moment after it.
    const moved = left !== insets.left || top !== insets.top || bottom !== insets.bottom;
    if (moved && this.framed && this.tween === this.framed.tween) this.framePoints(this.framed.points);
  }

  applyViewOffset(): void {
    const w = this.dom.clientWidth || 1;
    const h = this.dom.clientHeight || 1;
    const offX = -this.insets.left * 0.35;
    const offY = (this.insets.bottom - this.insets.top) * 0.35;
    if (Math.abs(offX) < 1 && Math.abs(offY) < 1) {
      this.camera.clearViewOffset();
    } else {
      this.camera.setViewOffset(w, h, offX, offY, w, h);
    }
    this.camera.updateProjectionMatrix();
  }

  getHeadingDeg(): number {
    return ((this.cur.a * 180) / Math.PI + 360) % 360;
  }

  getDistance(): number {
    return this.cur.r;
  }

  getTarget(out = new THREE.Vector3()): THREE.Vector3 {
    return out.set(this.cur.x, this.cur.y, this.cur.z);
  }

  private clampGoal(): void {
    if (this.flightMode) {
      this.goal.r = THREE.MathUtils.clamp(this.goal.r, FLIGHT_MIN_DIST, FLIGHT_MAX_DIST);
      this.goal.t = THREE.MathUtils.clamp(this.goal.t, FLIGHT_MIN_PITCH, FLIGHT_MAX_PITCH);
      return;
    }
    this.goal.x = THREE.MathUtils.clamp(this.goal.x, -this.panLimit, this.panLimit);
    this.goal.z = THREE.MathUtils.clamp(this.goal.z, -this.panLimit, this.panLimit);
    this.goal.r = THREE.MathUtils.clamp(this.goal.r, MIN_DIST, MAX_DIST);
    this.goal.t = THREE.MathUtils.clamp(this.goal.t, MIN_PITCH, MAX_PITCH);
  }

  private shortestAngleDelta(from: number, to: number): number {
    let diff = (to - from) % (Math.PI * 2);
    if (diff > Math.PI) diff -= Math.PI * 2;
    if (diff < -Math.PI) diff += Math.PI * 2;
    return diff;
  }

  private poseFromPosTarget(pos: THREE.Vector3, target: THREE.Vector3, fov = 43): SphericalPose {
    const dx = pos.x - target.x;
    const dy = pos.y - target.y;
    const dz = pos.z - target.z;
    const r = Math.max(MIN_DIST, Math.min(MAX_DIST, Math.hypot(dx, dy, dz)));
    const t = THREE.MathUtils.clamp(Math.asin(THREE.MathUtils.clamp(dy / r, -1, 1)), MIN_PITCH, MAX_PITCH);
    const a = Math.atan2(dx, dz);
    return { x: target.x, y: target.y, z: target.z, r, a, t, fov };
  }

  setPose(pose: SphericalPose, immediate = false): void {
    this.panVelX = 0;
    this.panVelZ = 0;
    this.tween = null;
    this.goal.x = pose.x;
    this.goal.y = pose.y;
    this.goal.z = pose.z;
    this.goal.r = pose.r;
    this.goal.a = pose.a;
    this.goal.t = pose.t;
    this.goal.fov = pose.fov ?? 43;
    this.clampGoal();
    if (immediate) {
      Object.assign(this.cur, this.goal);
      this.applyCameraTransform();
    }
  }

  animateTo(pos: THREE.Vector3, target: THREE.Vector3, fov = 43, duration = 0.72): void {
    this.panVelX = 0;
    this.panVelZ = 0;
    const end = this.poseFromPosTarget(pos, target, fov);
    end.x = THREE.MathUtils.clamp(end.x, -this.panLimit, this.panLimit);
    end.z = THREE.MathUtils.clamp(end.z, -this.panLimit, this.panLimit);
    this.tween = {
      start: { ...this.cur },
      end,
      elapsed: 0,
      duration: Math.max(0.08, duration),
    };
  }

  /** `back` steps further away, to get a wide box onto an upright phone. */
  frameBox(box: THREE.Box3, duration = 0.68, back = 1): void {
    const center = new THREE.Vector3();
    const size = new THREE.Vector3();
    box.getCenter(center);
    box.getSize(size);
    const radius = Math.max(260, size.length() * 0.55);
    const dist = THREE.MathUtils.clamp(radius * 2.15 * back, 420, 9800 * back);
    const pitch = THREE.MathUtils.clamp(this.goal.t, 0.36, 0.85);
    this.panVelX = 0;
    this.panVelZ = 0;
    this.tween = {
      start: { ...this.cur },
      end: {
        x: THREE.MathUtils.clamp(center.x, -this.panLimit, this.panLimit),
        y: center.y,
        z: THREE.MathUtils.clamp(center.z, -this.panLimit, this.panLimit),
        r: dist,
        a: this.goal.a,
        t: pitch,
        fov: 43,
      },
      elapsed: 0,
      duration: Math.max(0.1, duration),
    };
  }

  /**
   * Moves to where all of these places can be seen, as close as that allows. Turns the map only when that shows them
   * much larger, as for days in two far apart valleys on a narrow screen.
   */
  framePoints(points: THREE.Vector3[], duration = 0.68): void {
    if (points.length === 0) return;
    const t = THREE.MathUtils.clamp(this.goal.t, 0.36, 0.85);
    let best = this.fit(points, this.goal.a, t);
    for (let i = 1; i < 12; i++) {
      const turned = this.fit(points, this.goal.a + (i * Math.PI) / 6, t);
      if (turned.r < best.r * (best.a === this.goal.a ? 0.6 : 1)) best = turned;
    }
    this.panVelX = 0;
    this.panVelZ = 0;
    this.tween = {
      start: { ...this.cur },
      end: {
        ...best,
        x: THREE.MathUtils.clamp(best.x, -this.panLimit, this.panLimit),
        z: THREE.MathUtils.clamp(best.z, -this.panLimit, this.panLimit),
        r: Math.min(best.r, MAX_DIST),
      },
      elapsed: 0,
      duration,
    };
    this.framed = { points, tween: this.tween };
  }

  private fit(points: THREE.Vector3[], a: number, t: number): SphericalPose {
    const right = new THREE.Vector3(Math.cos(a), 0, -Math.sin(a));
    const back = new THREE.Vector3(Math.sin(a) * Math.cos(t), Math.sin(t), Math.cos(a) * Math.cos(t));
    const up = new THREE.Vector3().crossVectors(back, right);
    const ahead = new THREE.Vector3(Math.sin(a), 0, Math.cos(a));
    const middle = (axis: THREE.Vector3) => {
      let low = Infinity;
      let high = -Infinity;
      for (const p of points) {
        const along = p.dot(axis);
        low = Math.min(low, along);
        high = Math.max(high, along);
      }
      return (low + high) / 2;
    };
    const centre = new THREE.Vector3()
      .addScaledVector(right, middle(right))
      .addScaledVector(ahead, middle(ahead))
      .setY(middle(this.upVec));

    // What the panels leave free, measured from where the centre of the view is drawn.
    const w = this.dom.clientWidth || 1;
    const h = this.dom.clientHeight || 1;
    const cx = w / 2 + this.insets.left * 0.35;
    const cy = h / 2 - (this.insets.bottom - this.insets.top) * 0.35;
    const perPixel = (Math.tan(THREE.MathUtils.degToRad(43 / 2)) / (h / 2)) * 0.88;
    const room = (pixels: number) => Math.max(40, pixels) * perPixel;
    const side = room(Math.min(w - BUTTONS_W - cx, cx - this.insets.left));
    const above = room(cy - this.insets.top);
    const below = room(h - this.insets.bottom - cy);

    let r = 560;
    const q = new THREE.Vector3();
    for (let pass = 0; ; pass++) {
      // How far back it takes for what lies to the sides, in the upper and in the lower half.
      let beside = 0;
      let upper = 0;
      let lower = 0;
      for (const p of points) {
        q.subVectors(p, centre);
        const nearer = q.dot(back);
        const y = q.dot(up);
        beside = Math.max(beside, nearer + Math.abs(q.dot(right)) / side);
        if (y > 0) upper = Math.max(upper, nearer + y / above);
        else lower = Math.max(lower, nearer - y / below);
      }
      r = Math.max(560, beside, upper, lower);
      if (pass === 8) break;
      // What is near looks larger, so the middle of the screen is not the middle of the places.
      centre.addScaledVector(ahead, (lower - upper) * 0.15);
    }
    return { x: centre.x, y: centre.y, z: centre.z, r, a, t, fov: 43 };
  }

  zoomBy(factor: number): void {
    this.tween = null;
    if (this.flightMode) {
      this.goal.r = THREE.MathUtils.clamp(this.goal.r * factor, FLIGHT_MIN_DIST, FLIGHT_MAX_DIST);
      this.flightMode.moved = true;
      return;
    }
    this.goal.r = THREE.MathUtils.clamp(this.goal.r * factor, MIN_DIST, MAX_DIST);
  }

  setNorth(): void {
    this.panVelX = 0;
    this.panVelZ = 0;
    this.tween = {
      start: { ...this.cur },
      end: { ...this.goal, a: 0 },
      elapsed: 0,
      duration: 0.55,
    };
  }

  private setRayFromClient(
    clientX: number,
    clientY: number,
    camera: THREE.PerspectiveCamera = this.camera,
  ): boolean {
    const rect = this.dom.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return false;
    this.ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.ndc, camera);
    return true;
  }

  private snapshotDragStartCamera(): void {
    this.camera.updateMatrixWorld();
    const src = this.camera;
    const dst = this.dragStartCamera;
    dst.position.copy(src.position);
    dst.quaternion.copy(src.quaternion);
    dst.fov = src.fov;
    dst.aspect = src.aspect;
    dst.near = src.near;
    dst.far = src.far;
    dst.view = src.view ? { ...src.view } : null;
    dst.matrixWorld.copy(src.matrixWorld);
    dst.matrixWorldInverse.copy(src.matrixWorldInverse);
    dst.projectionMatrix.copy(src.projectionMatrix);
    dst.projectionMatrixInverse.copy(src.projectionMatrixInverse);
  }

  private pickGroundPoint(clientX: number, clientY: number, out: THREE.Vector3): boolean {
    if (!this.setRayFromClient(clientX, clientY)) return false;
    const ro = this.raycaster.ray.origin;
    const rd = this.raycaster.ray.direction;

    if (this.sampler) {
      let prevT = 0;
      let prevDiff = ro.y - this.sampler.sampleHeight(ro.x, ro.z);
      const step = Math.max(25, this.cur.r * 0.025);
      const maxT = Math.min(40000, this.cur.r * 3.5);
      for (let t = step; t <= maxT; t += step) {
        const px = ro.x + rd.x * t;
        const py = ro.y + rd.y * t;
        const pz = ro.z + rd.z * t;
        const diff = py - this.sampler.sampleHeight(px, pz);
        if (diff <= 0 && prevDiff > 0) {
          const frac = prevDiff / Math.max(1e-4, prevDiff - diff);
          const hitT = prevT + (t - prevT) * frac;
          out.set(ro.x + rd.x * hitT, ro.y + rd.y * hitT, ro.z + rd.z * hitT);
          return true;
        }
        prevT = t;
        prevDiff = diff;
      }
    }

    this.tmpPlane.set(this.upVec, -this.goal.y);
    return this.raycaster.ray.intersectPlane(this.tmpPlane, out) !== null;
  }

  private zoomAtClient(clientX: number, clientY: number, factor: number, smooth = false): void {
    const prevR = this.goal.r;
    const nextR = THREE.MathUtils.clamp(prevR * factor, MIN_DIST, MAX_DIST);
    const ratio = nextR / prevR;
    if (Math.abs(ratio - 1) < 1e-4) return;

    let shiftX = 0;
    let shiftZ = 0;
    if (this.pickGroundPoint(clientX, clientY, this.tmpHit)) {
      shiftX = (this.tmpHit.x - this.goal.x) * (1 - ratio) * 0.85;
      shiftZ = (this.tmpHit.z - this.goal.z) * (1 - ratio) * 0.85;
    }

    if (smooth) {
      this.tween = {
        start: { ...this.cur },
        end: {
          ...this.goal,
          x: THREE.MathUtils.clamp(this.goal.x + shiftX, -this.panLimit, this.panLimit),
          z: THREE.MathUtils.clamp(this.goal.z + shiftZ, -this.panLimit, this.panLimit),
          r: nextR,
        },
        elapsed: 0,
        duration: 0.34,
      };
      return;
    }

    this.tween = null;
    this.goal.x += shiftX;
    this.goal.z += shiftZ;
    this.goal.r = nextR;
    this.clampGoal();
  }

  private panScreenDelta(dx: number, dy: number): void {
    const scale = this.cur.r * 0.00145;
    this.tmpFwd.set(-Math.sin(this.cur.a), 0, -Math.cos(this.cur.a));
    this.tmpRight.set(Math.cos(this.cur.a), 0, -Math.sin(this.cur.a));
    this.goal.x += (-dx * this.tmpRight.x + dy * this.tmpFwd.x) * scale;
    this.goal.z += (-dx * this.tmpRight.z + dy * this.tmpFwd.z) * scale;
    if (this.sampler) {
      this.goal.y = this.sampler.sampleHeight(this.goal.x, this.goal.z);
    }
    this.clampGoal();
  }

  private applyCameraTransform(): void {
    const horiz = Math.cos(this.cur.t) * this.cur.r;
    const camX = this.cur.x + Math.sin(this.cur.a) * horiz;
    let camY = this.cur.y + Math.sin(this.cur.t) * this.cur.r;
    const camZ = this.cur.z + Math.cos(this.cur.a) * horiz;

    if (this.sampler) {
      const ground = this.sampler.sampleHeight(camX, camZ);
      const minClear = this.flightMode ? FLIGHT_CLEARANCE : MIN_CLEARANCE;
      if (camY < ground + minClear) {
        camY = ground + minClear;
      }
    }

    this.camera.position.set(camX, camY, camZ);
    this.camera.lookAt(this.cur.x, this.cur.y, this.cur.z);
    if (this.cur.fov && Math.abs(this.camera.fov - this.cur.fov) > 0.05) {
      this.camera.fov = this.cur.fov;
      this.camera.updateProjectionMatrix();
    }
  }

  update(dt: number): void {
    if (this.externalControl) return;

    if (this.tween) {
      this.tween.elapsed += dt;
      const p = Math.min(1, this.tween.elapsed / this.tween.duration);
      const ease = 1 - Math.pow(1 - p, 3);
      this.cur.x = THREE.MathUtils.lerp(this.tween.start.x, this.tween.end.x, ease);
      this.cur.y = THREE.MathUtils.lerp(this.tween.start.y, this.tween.end.y, ease);
      this.cur.z = THREE.MathUtils.lerp(this.tween.start.z, this.tween.end.z, ease);
      this.cur.r = THREE.MathUtils.lerp(this.tween.start.r, this.tween.end.r, ease);
      this.cur.t = THREE.MathUtils.lerp(this.tween.start.t, this.tween.end.t, ease);
      this.cur.a =
        this.tween.start.a +
        this.shortestAngleDelta(this.tween.start.a, this.tween.end.a) * ease;
      this.cur.fov = THREE.MathUtils.lerp(
        this.tween.start.fov ?? 43,
        this.tween.end.fov ?? 43,
        ease,
      );
      Object.assign(this.goal, this.cur);
      if (p >= 1) this.tween = null;
      this.applyCameraTransform();
      return;
    }

    if (this.flightMode) {
      const k = 1 - Math.exp(-dt / FLIGHT_DAMP_TAU);
      this.cur.x += (this.goal.x - this.cur.x) * k;
      this.cur.y += (this.goal.y - this.cur.y) * k;
      this.cur.z += (this.goal.z - this.cur.z) * k;
      this.cur.r += (this.goal.r - this.cur.r) * k;
      this.cur.t += (this.goal.t - this.cur.t) * k;
      this.cur.a += this.shortestAngleDelta(this.cur.a, this.goal.a) * k;
      this.applyCameraTransform();
      return;
    }

    // Release coasting inertia
    if (this.dragMode === 'none' && !this.twoFinger) {
      const speed = Math.hypot(this.panVelX, this.panVelZ);
      if (speed > 2) {
        this.goal.x += this.panVelX * dt;
        this.goal.z += this.panVelZ * dt;
        this.clampGoal();
        if (this.sampler) {
          this.goal.y = this.sampler.sampleHeight(this.goal.x, this.goal.z);
        }
        const decay = Math.exp(-INERTIA_DECAY * dt);
        this.panVelX *= decay;
        this.panVelZ *= decay;
      } else {
        this.panVelX = 0;
        this.panVelZ = 0;
      }
    }

    // Smooth exponential damping (higher rate while dragging for crisp 1:1 ground tracking)
    const dampRate = this.dragMode !== 'none' || this.twoFinger !== null ? DAMP_RATE_DRAG : DAMP_RATE_IDLE;
    const k = 1 - Math.exp(-dampRate * dt);
    this.cur.x += (this.goal.x - this.cur.x) * k;
    this.cur.y += (this.goal.y - this.cur.y) * k;
    this.cur.z += (this.goal.z - this.cur.z) * k;
    this.cur.r += (this.goal.r - this.cur.r) * k;
    this.cur.t += (this.goal.t - this.cur.t) * k;
    this.cur.a += this.shortestAngleDelta(this.cur.a, this.goal.a) * k;
    this.applyCameraTransform();
  }

  private readonly onContextMenu = (e: MouseEvent) => e.preventDefault();

  private readonly onPointerDown = (e: PointerEvent) => {
    this.dom.setPointerCapture(e.pointerId);
    this.pointers.set(e.pointerId, { id: e.pointerId, x: e.clientX, y: e.clientY, type: e.pointerType });
    this.tween = null;
    this.panVelX = 0;
    this.panVelZ = 0;

    if (e.pointerType === 'mouse') {
      this.dom.focus({ preventScroll: true });
    }

    if (this.pointers.size === 2) {
      const [p0, p1] = Array.from(this.pointers.values());
      this.dragMode = 'none';
      this.grabActive = false;
      this.twoFinger = {
        dist: Math.max(12, Math.hypot(p1.x - p0.x, p1.y - p0.y)),
        angle: Math.atan2(p1.y - p0.y, p1.x - p0.x),
        midX: (p0.x + p1.x) * 0.5,
        midY: (p0.y + p1.y) * 0.5,
        startTime: performance.now(),
        moved: 0,
      };
      return;
    }

    this.dragStartPos = [e.clientX, e.clientY];
    this.dragMoved = 0;
    if (this.flightMode) {
      this.dragMode = 'orbit';
      this.grabActive = false;
      this.dom.style.cursor = 'grabbing';
      return;
    }
    const wantOrbit =
      e.button === 2 ||
      (e.button === 0 && (e.ctrlKey || e.shiftKey || e.altKey || e.metaKey));
    this.dragMode = wantOrbit ? 'orbit' : 'pan';
    this.dom.style.cursor = 'grabbing';

    if (this.dragMode === 'pan') {
      this.snapshotDragStartCamera();
      this.dragStartGoalX = this.goal.x;
      this.dragStartGoalZ = this.goal.z;
      this.dragStartRadius = this.cur.r;
      this.grabActive = this.pickGroundPoint(e.clientX, e.clientY, this.grabAnchorWorld);
      this.grabAnchorY = this.grabAnchorWorld.y;
      this.lastSampleX = this.goal.x;
      this.lastSampleZ = this.goal.z;
      this.lastSampleTime = performance.now();
    }
  };

  private readonly onPointerMove = (e: PointerEvent) => {
    const prev = this.pointers.get(e.pointerId);
    if (!prev) {
      if (e.pointerType === 'mouse' && this.callbacks.onHover) {
        const now = performance.now();
        if (now - this.lastHoverCheckMs >= 80) {
          this.lastHoverCheckMs = now;
          this.dom.style.cursor = this.callbacks.onHover(e.clientX, e.clientY);
        }
      }
      return;
    }

    const dx = e.clientX - prev.x;
    const dy = e.clientY - prev.y;
    prev.x = e.clientX;
    prev.y = e.clientY;

    if (this.pointers.size === 2 && this.twoFinger) {
      const [p0, p1] = Array.from(this.pointers.values());
      const dist = Math.max(12, Math.hypot(p1.x - p0.x, p1.y - p0.y));
      const angle = Math.atan2(p1.y - p0.y, p1.x - p0.x);
      const midX = (p0.x + p1.x) * 0.5;
      const midY = (p0.y + p1.y) * 0.5;

      const dMidX = midX - this.twoFinger.midX;
      const dMidY = midY - this.twoFinger.midY;
      this.twoFinger.moved += Math.hypot(dMidX, dMidY) + Math.abs(dist - this.twoFinger.dist);

      // Pinch zoom toward midpoint
      const ratio = this.twoFinger.dist / dist;
      if (this.flightMode) {
        if (Math.abs(ratio - 1) > 0.002) {
          this.goal.r = THREE.MathUtils.clamp(
            this.goal.r * ratio,
            FLIGHT_MIN_DIST,
            FLIGHT_MAX_DIST,
          );
        }
        const dAngle = this.shortestAngleDelta(this.twoFinger.angle, angle);
        this.flightMode.spin += dAngle;
        this.flightMode.tilt = THREE.MathUtils.clamp(
          this.flightMode.tilt + dMidY * 0.0045,
          FLIGHT_MIN_PITCH,
          FLIGHT_MAX_PITCH,
        );
        this.flightMode.moved = true;
      } else {
        if (Math.abs(ratio - 1) > 0.002) {
          this.zoomAtClient(midX, midY, ratio);
        }
        // Twist azimuth
        const dAngle = this.shortestAngleDelta(this.twoFinger.angle, angle);
        this.goal.a += dAngle;
        // Two-finger vertical drag tilts pitch
        this.goal.t = THREE.MathUtils.clamp(this.goal.t + dMidY * 0.0045, MIN_PITCH, MAX_PITCH);
      }

      this.twoFinger.dist = dist;
      this.twoFinger.angle = angle;
      this.twoFinger.midX = midX;
      this.twoFinger.midY = midY;
      this.clampGoal();
      return;
    }

    if (this.dragMode === 'none') return;
    this.dragMoved += Math.hypot(dx, dy);
    if (this.flightMode) {
      this.flightMode.spin -= dx * 0.006;
      this.flightMode.tilt = THREE.MathUtils.clamp(
        this.flightMode.tilt + dy * 0.005,
        FLIGHT_MIN_PITCH,
        FLIGHT_MAX_PITCH,
      );
      this.flightMode.moved = true;
      return;
    }
    if (this.dragMoved > 8) {
      this.callbacks.onMoveStart?.();
    }

    if (this.dragMode === 'orbit') {
      this.goal.a -= dx * 0.006;
      this.goal.t = THREE.MathUtils.clamp(this.goal.t + dy * 0.005, MIN_PITCH, MAX_PITCH);
      this.clampGoal();
      return;
    }

    // Ground-grab pan against frozen drag-start camera snapshot (prevents damping feedback loop)
    if (this.grabActive && this.setRayFromClient(e.clientX, e.clientY, this.dragStartCamera)) {
      this.tmpPlane.set(this.upVec, -this.grabAnchorY);
      const hit = this.raycaster.ray.intersectPlane(this.tmpPlane, this.tmpHit);
      const maxRayDist = Math.max(2000, this.dragStartRadius * 4.5);
      const rayDist = hit ? hit.distanceTo(this.raycaster.ray.origin) : Infinity;
      if (hit && rayDist > 0 && rayDist < maxRayDist) {
        this.goal.x = this.dragStartGoalX + (this.grabAnchorWorld.x - hit.x);
        this.goal.z = this.dragStartGoalZ + (this.grabAnchorWorld.z - hit.z);
        this.clampGoal();
        if (this.sampler) {
          this.goal.y = this.sampler.sampleHeight(this.goal.x, this.goal.z);
        }
      } else {
        this.panScreenDelta(dx, dy);
      }
    } else {
      this.panScreenDelta(dx, dy);
    }

    const now = performance.now();
    const elapsed = (now - this.lastSampleTime) / 1000;
    if (elapsed >= 0.016) {
      this.panVelX = THREE.MathUtils.clamp((this.goal.x - this.lastSampleX) / elapsed, -4500, 4500);
      this.panVelZ = THREE.MathUtils.clamp((this.goal.z - this.lastSampleZ) / elapsed, -4500, 4500);
      this.lastSampleX = this.goal.x;
      this.lastSampleZ = this.goal.z;
      this.lastSampleTime = now;
    }
  };

  private readonly onPointerUp = (e: PointerEvent) => {
    const wasTwoTap =
      this.twoFinger &&
      this.pointers.size === 2 &&
      this.twoFinger.moved < 14 &&
      performance.now() - this.twoFinger.startTime < 280;

    this.pointers.delete(e.pointerId);
    if (this.pointers.size < 2) this.twoFinger = null;

    if (wasTwoTap) {
      if (!this.flightMode) {
        this.zoomAtClient(e.clientX, e.clientY, 1.8, true);
      }
      return;
    }

    if (this.pointers.size === 0) {
      const clickMove = Math.hypot(e.clientX - this.dragStartPos[0], e.clientY - this.dragStartPos[1]);
      this.dragMode = 'none';
      this.grabActive = false;
      this.dom.style.cursor = 'grab';
      if (this.flightMode) {
        this.panVelX = 0;
        this.panVelZ = 0;
        return;
      }
      if (clickMove <= 8 && e.button === 0) {
        this.panVelX = 0;
        this.panVelZ = 0;
        this.callbacks.onClick?.(e.clientX, e.clientY);
      } else if (performance.now() - this.lastSampleTime > 120) {
        this.panVelX = 0;
        this.panVelZ = 0;
      }
    }
  };

  private readonly onPointerCancel = (e: PointerEvent) => {
    this.pointers.delete(e.pointerId);
    this.twoFinger = null;
    this.dragMode = 'none';
    this.grabActive = false;
    this.dom.style.cursor = 'grab';
  };

  private readonly onWheel = (e: WheelEvent) => {
    e.preventDefault();
    const scale = e.deltaMode === 1 ? 40 : e.deltaMode === 2 ? 800 : 1;
    const dy = THREE.MathUtils.clamp(e.deltaY * scale, -240, 240);
    const isTrackpadPinch = e.ctrlKey && e.deltaMode === 0;
    const factor = Math.exp(dy * (isTrackpadPinch ? 0.008 : 0.00145));
    if (this.flightMode) {
      this.zoomBy(factor);
      return;
    }
    this.callbacks.onMoveStart?.();
    this.zoomAtClient(e.clientX, e.clientY, factor);
  };

  private readonly onDoubleClick = (e: MouseEvent) => {
    if (this.flightMode) {
      this.zoomBy(e.shiftKey ? 2.0 : 0.5);
      return;
    }
    this.callbacks.onMoveStart?.();
    this.zoomAtClient(e.clientX, e.clientY, e.shiftKey ? 2.0 : 0.5, true);
  };

  private readonly onKeyDown = (e: KeyboardEvent) => {
    const arrowMap: Record<string, [number, number]> = {
      ArrowLeft: [90, 0],
      ArrowRight: [-90, 0],
      ArrowUp: [0, 90],
      ArrowDown: [0, -90],
    };
    if (e.key in arrowMap) {
      e.preventDefault();
      this.tween = null;
      const [ax, ay] = arrowMap[e.key];
      if (this.flightMode) {
        this.flightMode.spin -= ax * 0.0025;
        this.flightMode.tilt = THREE.MathUtils.clamp(
          this.flightMode.tilt - ay * 0.0012,
          FLIGHT_MIN_PITCH,
          FLIGHT_MAX_PITCH,
        );
        this.flightMode.moved = true;
        return;
      }
      if (e.shiftKey) {
        this.goal.a -= ax * 0.0025;
        this.goal.t = THREE.MathUtils.clamp(this.goal.t - ay * 0.0012, MIN_PITCH, MAX_PITCH);
        this.clampGoal();
      } else {
        this.panScreenDelta(ax, ay);
      }
      return;
    }
    if (e.key === '+' || e.key === '=') {
      this.zoomBy(0.7);
    } else if (e.key === '-' || e.key === '_') {
      this.zoomBy(1 / 0.7);
    }
  };

  private bindEvents(): void {
    this.dom.addEventListener('contextmenu', this.onContextMenu);
    this.dom.addEventListener('pointerdown', this.onPointerDown);
    this.dom.addEventListener('pointermove', this.onPointerMove);
    this.dom.addEventListener('pointerup', this.onPointerUp);
    this.dom.addEventListener('pointercancel', this.onPointerCancel);
    this.dom.addEventListener('lostpointercapture', this.onPointerCancel);
    this.dom.addEventListener('wheel', this.onWheel, { passive: false });
    this.dom.addEventListener('dblclick', this.onDoubleClick);
    this.dom.addEventListener('keydown', this.onKeyDown);
  }

  dispose(): void {
    this.dom.removeEventListener('contextmenu', this.onContextMenu);
    this.dom.removeEventListener('pointerdown', this.onPointerDown);
    this.dom.removeEventListener('pointermove', this.onPointerMove);
    this.dom.removeEventListener('pointerup', this.onPointerUp);
    this.dom.removeEventListener('pointercancel', this.onPointerCancel);
    this.dom.removeEventListener('lostpointercapture', this.onPointerCancel);
    this.dom.removeEventListener('wheel', this.onWheel);
    this.dom.removeEventListener('dblclick', this.onDoubleClick);
    this.dom.removeEventListener('keydown', this.onKeyDown);
    void this.tmpDir;
  }
}
