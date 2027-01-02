import * as THREE from 'three';
import { CleanMapCamera } from './cleanMapCamera.ts';
import {
  TerrainHeightSampler,
  loadUint16HeightGrid,
  type HeightGrid,
} from '../core/heightSampler.ts';
import { notifyNativeSkiPlanChanged } from '../core/androidBridge.ts';
import { createLocalProjection, type LocalProjection } from '../core/projection.ts';
import {
  createSkiPlanOverlay,
  type SkiPlanInteractionMode,
  type SkiPlanOverlayController,
} from '../engine/skiPlanOverlay.ts';
import {
  createTeamOverlay,
  type TeamOverlayController,
} from '../engine/teamOverlay.ts';
import {
  createThreeHeatmapOverlay,
  type ThreeHeatmapOverlayController,
  type ThreeHeatmapRenderPayload,
} from '../engine/threeHeatmapOverlay.ts';
import type { TerrainAnalysisShaderPayload } from '../engine/terrainAnalysis.ts';
import type {
  PackManifest,
  PisteMapResponse,
  Poi,
} from '../types/pack.ts';
import { getLevelKey, legendKeyOf } from '../ui/resort/view/resortViewTypes.ts';
import type {
  CatalogEntry,
  EndpointAt,
  LayerState,
  ResortPoi,
  Ski3dViewerHandle,
} from '../ui/resort/view/resortViewTypes.ts';
import {
  CleanPisteGraph,
  sampleFlightPath,
  type FlightLiftSegment,
  type FlightPathResult,
} from './cleanPisteGraph.ts';
import {
  createStructuresAndForestRig,
  type StructuresAndForestRig,
} from './structuresAndForest.ts';
import { CREDITS_MS, mapCreditsLine } from './mapCredits.ts';
import { createTerrainRig, type TerrainRig } from './terrain.ts';
import { inScope, servesMeal, type DiningScope, type MealType } from '../data/dining.ts';
import type { MapPlaceKind } from '../data/mapPlaces.ts';
import {
  estimateLabelWidth,
  fitName,
  isBehindTerrain,
  maxNamesOnScreen,
  nameMaxDistance,
  namePriority,
  nameReach,
  overviewDistance,
  placeLabels,
  type ScreenRect,
} from './mapNames.ts';
import {
  maxRunsOnScreen,
  runLabelDistance,
  runLabelPriority,
  type RunLabel,
} from './runLabels.ts';
import type { RunStatus } from '../data/resortConditions.ts';

interface ManifestWithHome extends PackManifest {
  home?: { x: number; y: number; z: number; a: number; t: number };
}

interface SpotPinItem {
  id: string;
  label: string;
  kind?: string;
  lat: number;
  lon: number;
  el: HTMLButtonElement;
  worldPos: THREE.Vector3;
}

interface NamePinItem {
  el: HTMLDivElement;
  worldPos: THREE.Vector3;
  maxDist: number;
  priority: number;
  width: number;
  isArea: boolean;
  /** Null until the first check. */
  hiddenByTerrain: boolean | null;
}

interface PlacePinItem extends NamePinItem {
  exit: boolean;
  kind: MapPlaceKind;
  label: string;
}

interface RunPinItem extends NamePinItem {
  run: RunLabel;
  anchors: THREE.Vector3[];
  /** Width without the mark for open or closed. */
  nameWidth: number;
  mark: HTMLSpanElement;
}

interface PeakPinItem extends NamePinItem {
  distEl: HTMLSpanElement | null;
}

interface PoiPinItem {
  poi: Poi;
  el: HTMLButtonElement;
  worldPos: THREE.Vector3;
  /** Width with its name beside the icon, or 0 without a name. */
  nameWidth: number;
}

interface StayPinItem {
  id: string;
  mine: boolean;
  el: HTMLElement;
  worldPos: THREE.Vector3;
  width: number;
}

/** How far from the camera places to stay show, and how near they also show their name. */
const LODGING_MAX_DEPTH_M = 4200;
const LODGING_NAME_DEPTH_M = 1300;
/** There are many more places to eat than to stay, so they show from nearer by. */
const DINING_MAX_DEPTH_M = 3000;
const DINING_NAME_DEPTH_M = 1000;

const PIN_SVG =
  '<svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2a7 7 0 0 0-7 7c0 5.25 7 13 7 13s7-7.75 7-13a7 7 0 0 0-7-7zm0 9.5A2.5 2.5 0 1 1 12 6.5a2.5 2.5 0 0 1 0 5z"/></svg>';
const BED_SVG =
  '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 4v16M2 8h18a2 2 0 0 1 2 2v10M2 17h20M6 8v9"/></svg>';

const MEAL_SVG =
  '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 2v6a3.5 3.5 0 0 0 7 0V2M7.5 2v20M19 15V2c-3 1-4.5 4-4.5 8v5zm0 0v7"/></svg>';

const HOUSE_SVG =
  '<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 3 2.5 11h2.7v9.5h5.3v-6h3v6h5.3V11h2.7z"/></svg>';

const FLAG_SVG =
  '<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M5 2.5h2V4h12l-3 4.5 3 4.5H7v8.5H5z"/></svg>';

const nameIcon = (body: string) =>
  `<svg class="ski3d-name-icon" width="11" height="11" viewBox="0 0 12 12" aria-hidden="true">${body}</svg>`;
const NAME_ICONS: Record<MapPlaceKind, string> = {
  village: nameIcon('<circle cx="6" cy="6" r="3.2"/>'),
  resort: nameIcon(
    '<path d="M6 .8v10.4M1.5 3.4l9 5.2M1.5 8.6l9-5.2" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>',
  ),
  peak: nameIcon('<path d="M6 1.5 11.3 10.5H.7z"/>'),
  pass: nameIcon(
    '<path d="M1 2.5c3 1 3 6 5 6s2-5 5-6" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>',
  ),
  hut: nameIcon('<path d="M6 1 11.5 6H10v5H2V6H.5z"/>'),
  station: nameIcon('<path d="M3 1h6a1 1 0 0 1 1 1v5.5a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V2a1 1 0 0 1 1-1zm.5 1.5v2.5h5V2.5zM3 9.3h6l1 2H2z"/>'),
  lift: nameIcon('<path d="M.5 2.6 11.5.9v1.3L6.6 3v1.3H9a1 1 0 0 1 1 1V10a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V5.3a1 1 0 0 1 1-1h2.4V3.2L.5 3.9z"/>'),
};
const statusMark = (body: string) =>
  `<svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><circle cx="6" cy="6" r="5.4"/>${body}</svg>`;
/** The shape says it too, for people who do not see the colours apart. */
const STATUS_MARKS: Record<RunStatus, string> = {
  open: statusMark('<path d="M3.4 6.2 5.3 8l3.4-3.9"/>'),
  soon: statusMark('<path d="M6 3.2V6l1.9 1.2"/>'),
  part: statusMark('<path d="M6 2.6a3.4 3.4 0 0 1 0 6.8z" class="is-solid"/>'),
  closed: statusMark('<path d="M3.9 3.9l4.2 4.2M8.1 3.9 3.9 8.1"/>'),
  unknown: statusMark('<path d="M3.8 6h4.4"/>'),
};
const RUN_STATUSES: readonly RunStatus[] = ['open', 'part', 'soon', 'closed', 'unknown'];
/** Frames between two checks of whether a ridge hides a name. */
const TERRAIN_CHECK_FRAMES = 3;
/** Time between two looks at where the buttons over the map are. */
const COVER_CHECK_MS = 250;

type EventCallback = (payload: unknown) => void;

export function createCleanViewer(container: HTMLElement): Ski3dViewerHandle {
  const width = Math.max(1, container.clientWidth);
  const height = Math.max(1, container.clientHeight);

  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    stencil: true,
    powerPreference: 'high-performance',
    preserveDrawingBuffer: false,
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(width, height);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.domElement.style.display = 'block';
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  renderer.domElement.style.outline = 'none';
  renderer.domElement.style.cursor = 'grab';
  renderer.domElement.tabIndex = 0;
  container.appendChild(renderer.domElement);

  const structuresLabelLayer = document.createElement('div');
  structuresLabelLayer.style.display = 'none';
  container.appendChild(structuresLabelLayer);

  const labelLayer = document.createElement('div');
  labelLayer.className = 'ski3d-labels';
  container.appendChild(labelLayer);

  const markStartEl = document.createElement('div');
  markStartEl.className = 'ski3d-pill mark-start';
  markStartEl.textContent = '起點';
  labelLayer.appendChild(markStartEl);

  const markEndEl = document.createElement('div');
  markEndEl.className = 'ski3d-pill mark-end';
  markEndEl.textContent = '終點';
  labelLayer.appendChild(markEndEl);

  let dismissCredits: (() => void) | null = null;

  const scene = new THREE.Scene();
  const fog = new THREE.Fog(0xd4e5f6, 8500, 23500);
  scene.fog = fog;

  // Alpine sky gradient dome
  const skyDome = new THREE.Mesh(
    new THREE.SphereGeometry(48000, 32, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      vertexShader: /* glsl */ `
        varying float h;
        void main() {
          h = position.y / 48000.0;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        varying float h;
        void main() {
          vec3 horizon = vec3(0.83, 0.89, 0.965);
          vec3 zenith = vec3(0.22, 0.49, 0.80);
          gl_FragColor = vec4(mix(horizon, zenith, smoothstep(-0.055, 0.37, h)), 1.0);
        }
      `,
    }),
  );
  skyDome.renderOrder = -10;
  scene.add(skyDome);

  // Ambient + directional lights for buildings / trees / 3D meshes
  const hemiLight = new THREE.HemisphereLight(0xf0f6fc, 0x9eb4c8, 1.05);
  const sunLight = new THREE.DirectionalLight(0xfff6e5, 0.85);
  sunLight.position.set(-2200, 3800, -1900);
  scene.add(hemiLight, sunLight);

  const camera = new THREE.PerspectiveCamera(43, width / height, 3, 57000);
  camera.position.set(2200, 1950, 4600);

  const mapCamera = new CleanMapCamera(camera, renderer.domElement, {
    onMoveStart: () => {
      followVehicleLiftId = null;
      emit('moved');
    },
    onHover: (clientX, clientY) => {
      if (groundPick) return 'crosshair';
      if (!pisteGraph) return 'grab';
      const rect = renderer.domElement.getBoundingClientRect();
      pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointerNdc, camera);
      return pisteGraph.pick(raycaster) ? 'pointer' : 'grab';
    },
    onClick: (clientX, clientY) => {
      if (groundPick) {
        const place = skiPlanOverlay?.pickGround(clientX, clientY);
        emit('groundPicked', place ?? null);
        return;
      }
      if (!pisteGraph || skiPlanOverlay?.isPlacingPoints()) return;
      const rect = renderer.domElement.getBoundingClientRect();
      pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointerNdc, camera);
      const hit = pisteGraph.pick(raycaster);
      if (!hit) {
        emit('pisteSelected', null);
        return;
      }
      if (hit.kind === 'lift') emit('liftSelected', { id: hit.id });
      else emit('pisteSelected', { id: hit.id });
    },
  });

  // User GPS blue dot mesh
  const gpsGroup = new THREE.Group();
  gpsGroup.visible = false;
  const gpsHalo = new THREE.Mesh(
    new THREE.RingGeometry(18, 34, 24),
    new THREE.MeshBasicMaterial({
      color: 0x3b82f6,
      transparent: true,
      opacity: 0.35,
      side: THREE.DoubleSide,
      depthTest: false,
    }),
  );
  gpsHalo.rotation.x = -Math.PI / 2;
  const gpsDot = new THREE.Mesh(
    new THREE.SphereGeometry(14, 14, 10),
    new THREE.MeshBasicMaterial({ color: 0x2563eb, depthTest: false }),
  );
  gpsGroup.add(gpsHalo, gpsDot);
  gpsGroup.renderOrder = 25;
  scene.add(gpsGroup);

  const raycaster = new THREE.Raycaster();
  const pointerNdc = new THREE.Vector2();
  const projVec = new THREE.Vector3();
  const tmpTargetVec = new THREE.Vector3();
  const camForwardVec = new THREE.Vector3();
  const toPoiVec = new THREE.Vector3();

  const listeners = new Map<string, Set<EventCallback>>();
  const emit = (event: string, payload?: unknown) => {
    const set = listeners.get(event);
    if (!set) return;
    for (const cb of set) {
      cb(payload);
    }
  };

  let manifest: ManifestWithHome | null = null;
  let projection: LocalProjection | null = null;
  let sampler: TerrainHeightSampler | null = null;
  let terrainRig: TerrainRig | null = null;
  let pendingTerrainAnalysis: TerrainAnalysisShaderPayload | null = null;
  let activeOverlayModeCode = 0;
  let structuresRig: StructuresAndForestRig | null = null;
  let pisteGraph: CleanPisteGraph | null = null;
  let skiPlanOverlay: SkiPlanOverlayController | null = null;
  let teamOverlay: TeamOverlayController | null = null;
  let heatmapOverlay: ThreeHeatmapOverlayController | null = null;

  let pois: Poi[] = [];
  let peakPins: PeakPinItem[] = [];
  let spotPins: SpotPinItem[] = [];
  let routeMarks: Array<{ el: HTMLElement; worldPos: THREE.Vector3; now: boolean }> = [];
  let placePins: PlacePinItem[] = [];
  let runPins: RunPinItem[] = [];
  let namedLifts = new Set<string>();
  let runStatuses: Readonly<Record<string, RunStatus>> | null = null;
  let poiPins: PoiPinItem[] = [];
  let stayPins: StayPinItem[] = [];
  let meetPins: StayPinItem[] = [];
  let groundPick = false;
  let nearRadiusM = 4096;
  let nameLocale = 'zh-TW';
  let nameFrame = 0;
  let readCovers: (() => ScreenRect[]) | null = null;
  let nameCovers: ScreenRect[] = [];
  let coversReadAt = -Infinity;
  let selectedSpotId: string | null = null;
  let selectedPoiId: string | null = null;
  let mealFilter: MealType | null = null;
  let diningScope: DiningScope = 'ski';
  let lastHeadingDeg = NaN;
  let active = true;
  let disposed = false;
  let rafId = 0;
  let lastFrameMs = 0;
  let currentInsets = { left: 0, bottom: 0, top: 0, still: false };

  let currentLayers: LayerState = {
    contours: false,
    slope: false,
    pistes: true,
    lifts: true,
    trails: false,
    roads: false,
    labels: false,
    runNames: false,
    parking: false,
    lodging: false,
    dining: false,
    spots: false,
  };

  let followVehicleLiftId: string | null = null;
  let externalReliveControl = false;
  let activeFlightSteps: Array<{ kind?: string; id?: string; range?: unknown }> | null = null;
  let flight: {
    path: FlightPathResult;
    t: number;
    playing: boolean;
    speed: number;
    snapNext: boolean;
    lastEmitT: number;
    lastEmitIdx: number;
    lastEmitPlaying: boolean;
    baseRadius: number | null;
    userZoomScale: number;
    lastLiftRadius: number;
  } | null = null;

  const cleanupFlight = (restorePlan: boolean): THREE.Box3 | null => {
    if (!flight) return null;
    const fallbackBox = flight.path.routeBox.clone();
    flight = null;
    mapCamera.exitFlightMode();
    const restoredBox = pisteGraph?.endFlightVisuals(restorePlan ? activeFlightSteps : null) ?? null;
    return restoredBox ?? (fallbackBox.isEmpty() ? null : fallbackBox);
  };

  const applyFlightFrame = (t: number, forceEmit = false) => {
    if (!flight) return;
    const clamped = Math.max(0, Math.min(1, t));
    flight.t = clamped;
    const path = flight.path;
    const l = clamped * path.totalWeightedLength;

    const cur = sampleFlightPath(path, l);
    const ahead = sampleFlightPath(path, l + 160);
    const behind = sampleFlightPath(path, l - 90);
    const tx = ahead.pos.x - behind.pos.x;
    const tz = ahead.pos.z - behind.pos.z;

    const proxSpan = 120 / 1.7;
    let s = 0;
    let activeLift: FlightLiftSegment | null = null;
    for (const seg of path.liftSegments) {
      const enter = Math.max(0, Math.min(1, (l - seg.l0 + proxSpan) / (2 * proxSpan)));
      const exit = Math.max(0, Math.min(1, (seg.l1 + proxSpan - l) / (2 * proxSpan)));
      const w = Math.min(enter, exit);
      if (w > s) {
        s = w;
        activeLift = seg;
      }
    }
    s = s * s * (3 - 2 * s);

    const offsets = mapCamera.getFlightOffsets() ?? { spin: 0, tilt: 0.46 };
    const pose: { x: number; y: number; z: number; r?: number; a?: number; t: number } = {
      x: cur.pos.x,
      y: cur.pos.y + 19 - 21 * s,
      z: cur.pos.z,
      t: THREE.MathUtils.clamp(offsets.tilt - 0.16 * s, 0.095, 1.49),
    };
    if (Math.hypot(tx, tz) > 0.01) {
      pose.a = Math.atan2(-tx, -tz) + offsets.spin + 0.75 * s;
    }

    const goalR = mapCamera.getGoalRadius();
    if (activeLift) {
      if (flight.baseRadius === null) {
        flight.baseRadius = goalR;
        flight.userZoomScale = 1;
      } else if (Math.abs(goalR - flight.lastLiftRadius) > 0.01 && flight.lastLiftRadius > 0) {
        flight.userZoomScale *= goalR / flight.lastLiftRadius;
      }
      const nextR = THREE.MathUtils.clamp(
        (flight.baseRadius + (activeLift.nearDist - flight.baseRadius) * s) * flight.userZoomScale,
        20,
        1900,
      );
      flight.lastLiftRadius = nextR;
      pose.r = nextR;
    } else if (flight.baseRadius !== null) {
      pose.r = THREE.MathUtils.clamp(flight.baseRadius * flight.userZoomScale, 85, 1900);
      flight.baseRadius = null;
      flight.userZoomScale = 1;
    }

    mapCamera.setFlightPose(pose, flight.snapNext, s);
    flight.snapNext = false;

    pisteGraph?.updateFlightVisuals(
      path,
      clamped,
      camera,
      renderer.domElement.clientHeight || 1,
    );

    const stepIndex = cur.stepIndex;
    if (
      forceEmit ||
      stepIndex !== flight.lastEmitIdx ||
      flight.playing !== flight.lastEmitPlaying ||
      Math.abs(clamped - flight.lastEmitT) >= 0.004 ||
      clamped === 1
    ) {
      flight.lastEmitT = clamped;
      flight.lastEmitIdx = stepIndex;
      flight.lastEmitPlaying = flight.playing;
      emit('flight', { t: clamped, index: stepIndex, playing: flight.playing });
    }
  };

  /** A tall, narrow view needs more distance before all of a box fits across it. */
  const backToFitAll = (): number => {
    const wide = renderer.domElement.clientWidth || 1;
    const high = (renderer.domElement.clientHeight || 1) - currentInsets.top - currentInsets.bottom;
    return Math.max(1, Math.min(1.6, (0.95 * high) / (wide - currentInsets.left)));
  };

  const endFlight = () => {
    const box = cleanupFlight(true);
    if (box) {
      mapCamera.frameBox(box, 0.72);
    }
    emit('ended');
  };

  const overviewSpherical = () => {
    const w = renderer.domElement.clientWidth || window.innerWidth || 1280;
    const h = renderer.domElement.clientHeight || window.innerHeight || 720;
    const dist = overviewDistance(w, h, currentInsets.left);
    if (manifest?.home) {
      const { x, y, z, a, t } = manifest.home;
      return { x, y, z, r: dist, a, t, fov: 43 };
    }
    const baseElev = sampler ? sampler.sampleHeight(0, 0) : 600;
    return { x: 0, y: baseElev, z: 0, r: dist, a: 0.52, t: 0.48, fov: 43 };
  };

  const applyViewOffset = () => {
    mapCamera.setInsets(currentInsets);
  };

  const projectToScreen = (worldPos: THREE.Vector3, w: number, h: number) => {
    projVec.copy(worldPos).project(camera);
    if (projVec.z < -1 || projVec.z > 1) return null;
    const sx = (projVec.x * 0.5 + 0.5) * w;
    const sy = (-projVec.y * 0.5 + 0.5) * h;
    if (sx < -40 || sx > w + 40 || sy < -40 || sy > h + 40) return null;
    return { sx, sy };
  };

  const syncDomPins = () => {
    const w = renderer.domElement.clientWidth || 1;
    const h = renderer.domElement.clientHeight || 1;

    interface DrawEntry {
      el: HTMLElement;
      sx: number;
      sy: number;
      width: number;
      height: number;
      priority: number;
      isName: boolean;
      isRun?: boolean;
      transform: string;
    }

    const candidates: DrawEntry[] = [];
    const hidden: HTMLElement[] = [];

    // Start / End route marks (priority 180)
    const marks = pisteGraph?.getMarkPositions();
    for (const [el, pos] of [
      [markStartEl, marks?.start ?? null],
      [markEndEl, marks?.end ?? null],
    ] as const) {
      const screen = pos ? projectToScreen(pos, w, h) : null;
      if (!screen) {
        hidden.push(el);
      } else {
        candidates.push({
          el,
          sx: screen.sx,
          sy: screen.sy,
          width: 46,
          height: 24,
          isName: false,
          priority: 180,
          transform: `translate(${screen.sx.toFixed(1)}px, ${screen.sy.toFixed(1)}px) translate(-50%, -100%)`,
        });
      }
    }

    // Names of resorts, villages, peaks and other landmarks, and exits to other ski areas
    nameFrame = (nameFrame + 1) % TERRAIN_CHECK_FRAMES;
    const now = performance.now();
    if (readCovers && now - coversReadAt > COVER_CHECK_MS) {
      coversReadAt = now;
      nameCovers = readCovers();
    }
    const nameView = {
      left: currentInsets.left,
      top: 2,
      right: w,
      bottom: h - currentInsets.bottom,
    };
    const reach = nameReach(overviewDistance(w, h, currentInsets.left));
    const addName = (item: NamePinItem, index: number, isName: boolean, isRun = false) => {
      const dist = camera.position.distanceTo(item.worldPos);
      const spot = dist <= item.maxDist * reach ? projectToScreen(item.worldPos, w, h) : null;
      const screen = spot && fitName(spot, item.width, item.isArea, nameView, nameCovers);
      if (!screen) {
        hidden.push(item.el);
        return;
      }
      if ((isName || isRun) && sampler && (item.hiddenByTerrain === null || index % TERRAIN_CHECK_FRAMES === nameFrame)) {
        const heights = sampler;
        item.hiddenByTerrain = isBehindTerrain(camera.position, item.worldPos, (x, z) =>
          heights.sampleHeight(x, z),
        );
      }
      if (item.hiddenByTerrain) {
        hidden.push(item.el);
        return;
      }
      const shown = item.el.style.display !== 'none' && item.el.style.display !== '';
      candidates.push({
        el: item.el,
        sx: screen.sx,
        sy: screen.sy,
        width: item.width,
        height: 24,
        // A name already on screen keeps its place, so names do not blink while the map moves
        priority: item.priority + (shown ? 3 : 0),
        isName,
        isRun,
        transform: `translate(${screen.sx.toFixed(1)}px, ${screen.sy.toFixed(1)}px) translate(-50%, -50%)`,
      });
    };
    peakPins.forEach((item, i) => {
      if (!currentLayers.labels) {
        hidden.push(item.el);
        return;
      }
      if (item.distEl) {
        const km = `${Math.round(camera.position.distanceTo(item.worldPos) / 1000)} km`;
        if (item.distEl.textContent !== km) item.distEl.textContent = km;
      }
      addName(item, i, true);
    });
    placePins.forEach((item, i) => {
      // A big lift can also be a landmark: its own label on the line says it already
      const twice = item.kind === 'lift' && currentLayers.runNames && currentLayers.lifts && namedLifts.has(item.label);
      if ((currentLayers.labels && !twice) || item.exit) addName(item, i, !item.exit);
      else hidden.push(item.el);
    });
    const runMargin = 24;
    const inView = (pos: THREE.Vector3) => {
      const s = projectToScreen(pos, w, h);
      return Boolean(
        s &&
          s.sx > nameView.left + runMargin &&
          s.sx < nameView.right - runMargin &&
          s.sy > nameView.top + runMargin &&
          s.sy < nameView.bottom - runMargin,
      );
    };
    runPins.forEach((item, i) => {
      const lineShown = item.run.kind === 'lift' ? currentLayers.lifts : currentLayers.pistes;
      if (
        !currentLayers.runNames ||
        !lineShown ||
        item.run.ids.every((id) => hiddenLines.has(id)) ||
        camera.position.distanceTo(item.worldPos) > item.maxDist * reach + item.run.lengthM
      ) {
        hidden.push(item.el);
        return;
      }
      // Close up, the middle of a long run is often off the screen: name the part that is on it
      if (item.anchors.length > 1 && (item.hiddenByTerrain || !inView(item.worldPos))) {
        const start = item.anchors.indexOf(item.worldPos);
        for (let k = 1; k < item.anchors.length; k++) {
          const next = item.anchors[(start + k) % item.anchors.length];
          if (!inView(next)) continue;
          item.worldPos = next;
          item.hiddenByTerrain = null;
          break;
        }
      }
      addName(item, i, false, true);
    });

    // Numbers along the rider's own route
    for (const [i, item] of routeMarks.entries()) {
      const screen = flight ? null : projectToScreen(item.worldPos, w, h);
      if (!screen) {
        hidden.push(item.el);
      } else {
        candidates.push({
          el: item.el,
          sx: screen.sx,
          sy: screen.sy,
          width: 26,
          height: 26,
          isName: false,
          priority: item.now ? 195 : 190 - i * 0.01,
          transform: `translate(${screen.sx.toFixed(1)}px, ${screen.sy.toFixed(1)}px) translate(-50%, -50%)`,
        });
      }
    }

    // Spot pins (selected = 200, normal = 60)
    for (const item of spotPins) {
      const selected = item.id === selectedSpotId;
      item.el.classList.toggle('is-selected', selected);
      const screen = currentLayers.spots ? projectToScreen(item.worldPos, w, h) : null;
      if (!screen) {
        hidden.push(item.el);
      } else {
        candidates.push({
          el: item.el,
          sx: screen.sx,
          sy: screen.sy,
          width: 78,
          height: 26,
          isName: false,
          priority: selected ? 200 : 60,
          transform: `translate(${screen.sx.toFixed(1)}px, ${screen.sy.toFixed(1)}px) translate(-50%, -100%)`,
        });
      }
    }

    // POI pins (parking = 40, lodging = 20, dining = 16, selected = 200)
    camera.getWorldDirection(camForwardVec);
    for (const item of poiPins) {
      const isParking = item.poi.kind === 'parking';
      const isDining = item.poi.kind === 'dining';
      const layerOn = isParking
        ? currentLayers.parking
        : isDining
          ? currentLayers.dining && inScope(item.poi.dining, diningScope) && servesMeal(item.poi.dining, mealFilter)
          : currentLayers.lodging;
      const selected = item.poi.id === selectedPoiId;
      let inRange = isParking || selected;
      let named = false;
      if (!isParking && (layerOn || selected)) {
        const depth = toPoiVec.subVectors(item.worldPos, camera.position).dot(camForwardVec);
        inRange ||= depth > 0 && depth <= (isDining ? DINING_MAX_DEPTH_M : LODGING_MAX_DEPTH_M);
        named = item.nameWidth > 0 && (selected || (depth > 0 && depth <= (isDining ? DINING_NAME_DEPTH_M : LODGING_NAME_DEPTH_M)));
      }
      // The stay has a pin of its own on the same spot
      const isStay = stayPins.some((stay) => stay.id === item.poi.id);
      // A place picked from the list shows even while the layer is off
      const visible = !isStay && (selected || layerOn) && inRange;
      item.el.classList.toggle('is-selected', selected);
      const screen = visible ? projectToScreen(item.worldPos, w, h) : null;
      // Without room for the name between the buttons, the icon alone shows
      if (named && screen && !selected) named = Boolean(fitName(screen, item.nameWidth, false, nameView, nameCovers));
      item.el.classList.toggle('has-name', named);
      if (!screen) {
        hidden.push(item.el);
      } else {
        candidates.push({
          el: item.el,
          sx: screen.sx,
          sy: screen.sy,
          width: named ? item.nameWidth : 28,
          height: 28,
          isName: false,
          priority: selected ? 200 : isParking ? 40 : isDining ? 16 : 20,
          transform: `translate(${screen.sx.toFixed(1)}px, ${screen.sy.toFixed(1)}px) translate(-50%, -50%)`,
        });
      }
    }

    for (const item of [...stayPins, ...meetPins]) {
      const screen = projectToScreen(item.worldPos, w, h);
      if (!screen) {
        hidden.push(item.el);
      } else {
        candidates.push({
          el: item.el,
          sx: screen.sx,
          sy: screen.sy,
          width: item.width,
          height: 32,
          isName: false,
          priority: item.mine ? 220 : 210,
          transform: `translate(${screen.sx.toFixed(1)}px, ${screen.sy.toFixed(1)}px) translate(-50%, -100%)`,
        });
      }
    }

    for (const el of hidden) el.style.display = 'none';

    const kept = placeLabels(candidates, maxNamesOnScreen(w), maxRunsOnScreen(w));
    for (const entry of candidates) {
      if (!kept.has(entry)) {
        entry.el.style.display = 'none';
        continue;
      }
      entry.el.style.display = 'inline-flex';
      entry.el.style.transform = entry.transform;
    }
  };

  const syncTopoAndTreeDim = () => {
    terrainRig?.setTopoAnalysis?.({
      contours: currentLayers.contours,
      slope: currentLayers.slope,
      ...(pendingTerrainAnalysis
        ? {
            overlayModeCode: pendingTerrainAnalysis.overlayModeCode,
            sunEnabled: pendingTerrainAnalysis.sunEnabled,
            sunDir: pendingTerrainAnalysis.sunDir,
            sunAltDeg: pendingTerrainAnalysis.sunAltDeg,
            freezeEnabled: pendingTerrainAnalysis.freezeEnabled,
            freezeElevationM: pendingTerrainAnalysis.freezeElevationM,
          }
        : {}),
    });
    const shouldDimTrees =
      activeOverlayModeCode > 0 ||
      currentLayers.slope ||
      currentLayers.contours ||
      Boolean(pendingTerrainAnalysis?.freezeEnabled);
    const treeDim = shouldDimTrees ? 0.28 : 1.0;
    structuresRig?.setTreeDim?.(treeDim);
    terrainRig?.setTreeDim?.(treeDim);
  };

  const applyLayerVisibility = () => {
    syncTopoAndTreeDim();
    if (pisteGraph) {
      pisteGraph.pistesGroup.visible = currentLayers.pistes;
      pisteGraph.liftsGroup.visible = currentLayers.lifts;
      pisteGraph.trailsGroup.visible = currentLayers.trails;
      pisteGraph.roadsGroup.visible = currentLayers.roads;
    }
  };

  const renderFrame = (dt: number) => {
    if (externalReliveControl) {
      mapCamera.setExternalControl(true);
    } else if (flight) {
      mapCamera.setExternalControl(false);
      if (flight.playing) {
        const nextT = Math.min(1, flight.t + (dt * flight.speed) / flight.path.durationSec);
        applyFlightFrame(nextT);
        if (nextT >= 1) {
          endFlight();
        }
      } else if (mapCamera.consumeFlightMoved()) {
        applyFlightFrame(flight.t, false);
      }
      mapCamera.update(dt);
    } else {
      mapCamera.setExternalControl(false);
      if (followVehicleLiftId && pisteGraph) {
        const edge = pisteGraph.getEdge(followVehicleLiftId);
        const veh = pisteGraph.getVehiclePose(followVehicleLiftId);
        if (edge && veh) {
          const dist = edge.liftType === 'cable_car' ? 92 : veh.isCabin ? 44 : 30;
          const angle = veh.yaw + Math.PI / 2;
          const desiredPos = veh.pos.clone().add(
            new THREE.Vector3(Math.sin(angle) * dist, dist * 0.28, Math.cos(angle) * dist),
          );
          const alpha = 1 - Math.exp(-dt * 5.0);
          camera.position.lerp(desiredPos, alpha);
          camera.lookAt(veh.pos);
          mapCamera.setExternalControl(true);
        } else {
          followVehicleLiftId = null;
          mapCamera.update(dt);
        }
      } else {
        mapCamera.update(dt);
      }
    }

    const camDist = mapCamera.getDistance();
    fog.near = camDist + 1100;
    fog.far = fog.near + 12500 + Math.min(3800, 0.4 * camDist);
    skyDome.position.copy(camera.position);

    const topoZoom = flight && camDist < 700 ? 4000 : camDist;
    terrainRig?.update(camera, dt, topoZoom);
    mapCamera.getTarget(tmpTargetVec);
    structuresRig?.updateForest?.(camera, tmpTargetVec, dt);
    const w = renderer.domElement.clientWidth || 1;
    const h = renderer.domElement.clientHeight || 1;
    if (flight) {
      pisteGraph?.updateFlightVisuals(flight.path, flight.t, camera, h);
    }
    pisteGraph?.tick(
      dt,
      w,
      h,
      renderer.getPixelRatio(),
      camDist,
      camera,
      Boolean(flight || followVehicleLiftId),
    );
    skiPlanOverlay?.syncPins();
    teamOverlay?.syncDom();
    syncDomPins();

    const heading = mapCamera.getHeadingDeg();
    if (!Number.isFinite(lastHeadingDeg) || Math.abs(heading - lastHeadingDeg) > 0.4) {
      lastHeadingDeg = heading;
      emit('heading', { degrees: heading });
    }

    renderer.render(scene, camera);
  };

  const loop = (nowMs: number) => {
    if (disposed) return;
    rafId = requestAnimationFrame(loop);
    if (!active) {
      lastFrameMs = nowMs;
      return;
    }
    const dt = lastFrameMs ? Math.min(0.1, (nowMs - lastFrameMs) / 1000) : 0.016;
    lastFrameMs = nowMs;
    renderFrame(dt);
  };
  rafId = requestAnimationFrame(loop);

  const resizeObserver = new ResizeObserver(() => {
    if (disposed) return;
    const w = Math.max(1, container.clientWidth);
    const h = Math.max(1, container.clientHeight);
    renderer.setSize(w, h);
    camera.aspect = w / h;
    applyViewOffset();
  });
  resizeObserver.observe(container);

  const buildPoiPins = () => {
    for (const item of poiPins) item.el.remove();
    poiPins = [];
    if (!sampler) return;
    for (const poi of pois) {
      const el = document.createElement('button');
      el.type = 'button';
      const isParking = poi.kind === 'parking';
      el.className = isParking ? 'ski3d-pin-parking' : `ski3d-pin-lodging${poi.kind === 'dining' ? ' is-dining' : ''}`;
      if (isParking) {
        el.textContent = 'P';
      } else {
        el.innerHTML = poi.kind === 'dining' ? MEAL_SVG : BED_SVG;
      }
      const { ja, en, zh } = poi.name ?? { ja: null, en: null, zh: null };
      const label = (nameLocale.startsWith('en') ? en : nameLocale.startsWith('ja') ? ja : zh) || ja || en || zh;
      el.setAttribute('aria-label', label || poi.kind);
      let nameWidth = 0;
      if (!isParking && label) {
        const short = label.length > 24 ? `${label.slice(0, 23)}…` : label;
        const text = document.createElement('span');
        text.textContent = short;
        el.appendChild(text);
        nameWidth = estimateLabelWidth(short, 12, 36);
      }
      el.addEventListener('click', (ev) => {
        ev.stopPropagation();
        emit('poiSelected', poi);
      });
      labelLayer.appendChild(el);
      const y = sampler.sampleHeight(poi.x, poi.z) + 18;
      poiPins.push({ poi, el, worldPos: new THREE.Vector3(poi.x, y, poi.z), nameWidth });
    }
  };

  const createNameEl = (kind: MapPlaceKind, rank: number, label: string) => {
    const el = document.createElement('div');
    el.className = `ski3d-name is-${kind} rank-${rank}`;
    el.innerHTML = NAME_ICONS[kind];
    const text = document.createElement('span');
    text.textContent = label;
    el.appendChild(text);
    return { el, width: estimateLabelWidth(label, rank === 1 ? 13 : 11.5, kind === 'resort' ? 36 : 24) };
  };

  let legendOff: ReadonlySet<string> = new Set();
  let hiddenLines: ReadonlySet<string> = new Set();
  const showLegendOff = (item: RunPinItem) =>
    item.el.classList.toggle('is-off', legendOff.has(legendKeyOf(item.run)));

  const showRunStatus = (item: RunPinItem) => {
    const states = runStatuses ? item.run.ids.map((id) => runStatuses![id] ?? 'unknown') : [];
    const state = RUN_STATUSES.find((s) => states.includes(s)) ?? null;
    for (const s of RUN_STATUSES) item.el.classList.toggle(`is-${s}`, s === state);
    item.mark.innerHTML = state ? STATUS_MARKS[state] : '';
    item.width = item.nameWidth + (state ? 15 : 0);
  };

  const buildRunPins = () => {
    for (const item of runPins) item.el.remove();
    const labels = pisteGraph?.runLabels() ?? [];
    namedLifts = new Set(labels.filter((l) => l.kind === 'lift').map((l) => l.name));
    runPins = labels.map((run) => {
      const el = document.createElement('div');
      el.className = `ski3d-run is-${run.kind === 'lift' ? 'lift' : getLevelKey(run.level)}`;
      if (run.kind === 'lift') el.innerHTML = NAME_ICONS.lift;
      const text = document.createElement('span');
      text.textContent = run.name;
      const mark = document.createElement('span');
      mark.className = 'ski3d-run-mark';
      el.append(text, mark);
      labelLayer.appendChild(el);
      const anchors = run.anchors.map(([x, y, z]) => new THREE.Vector3(x, y + 6, z));
      const nameWidth = estimateLabelWidth(run.name, 11, run.kind === 'lift' ? 30 : 16);
      const item: RunPinItem = {
        run,
        el,
        mark,
        anchors,
        worldPos: anchors[0],
        maxDist: runLabelDistance(run),
        priority: runLabelPriority(run),
        nameWidth,
        width: nameWidth,
        isArea: false,
        hiddenByTerrain: null,
      };
      showRunStatus(item);
      showLegendOff(item);
      return item;
    });
  };

  const buildPeakPins = () => {
    for (const item of peakPins) item.el.remove();
    peakPins = [];
    if (!structuresRig || !sampler) return;
    for (const lm of structuresRig.landmarks) {
      const localized = nameLocale.startsWith('ja') ? lm.ja : nameLocale.startsWith('en') ? lm.en : lm.zh;
      const name = localized || lm.ja || lm.en || lm.zh;
      if (!name) continue;
      const rank = lm.tier === 1 ? 1 : 2;
      const label = lm.elevation ? `${name} ${Math.round(lm.elevation)}m` : name;
      const { el, width } = createNameEl('peak', rank, label);

      const isFar = Math.hypot(lm.x, lm.z) > nearRadiusM;
      let distEl: HTMLSpanElement | null = null;
      if (isFar) {
        distEl = document.createElement('span');
        distEl.className = 'ski3d-dist';
        el.appendChild(distEl);
      }

      labelLayer.appendChild(el);
      peakPins.push({
        el,
        distEl,
        worldPos: new THREE.Vector3(
          lm.x,
          Math.max(lm.elevation, sampler.sampleHeight(lm.x, lm.z)) + 52,
          lm.z,
        ),
        maxDist: lm.tier === 1 ? 52000 : 24000,
        priority: namePriority('peak', rank),
        width: width + (isFar ? 38 : 0),
        isArea: false,
        hiddenByTerrain: null,
      });
    }
  };

  /**
   * Credits the map data when the map opens, then gets out of the way: OpenStreetMap asks for the
   * credit to be seen without a tap, and lets it go after five seconds or once the map is used.
   * The full list with licenses stays in the drawer's About tab.
   */
  const showCredits = (strings: Record<string, string> = {}) => {
    dismissCredits?.();
    const text = mapCreditsLine(manifest?.attribution, strings);
    if (!text) return;

    const el = document.createElement('div');
    el.className = 'ski3d-credits';
    el.textContent = text;
    container.appendChild(el);

    const canvas = renderer.domElement;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const dismiss = () => {
      clearTimeout(timer);
      canvas.removeEventListener('pointerdown', dismiss);
      canvas.removeEventListener('wheel', dismiss);
      el.remove();
      dismissCredits = null;
    };
    // The first frames of a big map can take seconds, so count from when the credit is on screen
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        if (el.isConnected) timer = setTimeout(dismiss, CREDITS_MS);
      }),
    );
    canvas.addEventListener('pointerdown', dismiss);
    canvas.addEventListener('wheel', dismiss, { passive: true });
    dismissCredits = dismiss;
  };

  const fetchOptionalJson = async <T,>(url: string): Promise<T | null> => {
    try {
      const resp = await fetch(url);
      if (!resp.ok) return null;
      return (await resp.json()) as T;
    } catch {
      return null;
    }
  };

  const handle: Ski3dViewerHandle = {
    async load({ packUrl, strings, locale }) {
      try {
        if (locale) nameLocale = locale;
        if (strings?.['mark.start']) markStartEl.textContent = strings['mark.start'];
        if (strings?.['mark.end']) markEndEl.textContent = strings['mark.end'];
        const base = packUrl.replace(/\/+$/, '');
        const manifestResp = await fetch(`${base}/manifest.json`);
        if (!manifestResp.ok) throw new Error(`manifest HTTP ${manifestResp.status}`);
        manifest = (await manifestResp.json()) as ManifestWithHome;
        projection = createLocalProjection(manifest.origin);

        const totalBytes =
          (manifest as { sizes?: { desktopBytes?: number } }).sizes?.desktopBytes ?? 7_500_000;
        let loadedBytes = 0;
        const bumpProgress = (bytes: number) => {
          loadedBytes = Math.min(totalBytes, loadedBytes + bytes);
          emit('progress', { loadedBytes, totalBytes });
        };

        const nearMeta = manifest.terrain.heightmap;
        const farMeta = manifest.terrain.backdrop;
        const nearR = nearMeta.radius;
        nearRadiusM = nearR;

        const [nearGrid, farGrid, peakGrid] = await Promise.all([
          loadUint16HeightGrid(
            `${base}/${nearMeta.url}`,
            nearMeta.width,
            nearMeta.height,
            -nearR,
            nearR,
            -nearR,
            nearR,
            0.1,
          ).then((g) => {
            bumpProgress(g.data.byteLength);
            return g;
          }),
          loadUint16HeightGrid(
            `${base}/${farMeta.heightmapUrl}`,
            farMeta.width,
            farMeta.width,
            -farMeta.radius,
            farMeta.radius,
            -farMeta.radius,
            farMeta.radius,
            0.1,
          ).then((g) => {
            bumpProgress(g.data.byteLength);
            return g;
          }),
          farMeta.detail
            ? loadUint16HeightGrid(
                `${base}/${farMeta.detail.url}`,
                farMeta.detail.width,
                farMeta.detail.width,
                farMeta.detail.x,
                farMeta.detail.x + farMeta.detail.size,
                farMeta.detail.z,
                farMeta.detail.z + farMeta.detail.size,
                0.1,
              ).catch(() => null)
            : Promise.resolve(null),
        ]);

        if (disposed) return;

        sampler = new TerrainHeightSampler(nearGrid, farGrid, peakGrid);
        mapCamera.setSampler(sampler);
        mapCamera.setPanBounds(farMeta ? farMeta.radius - 1000 : nearR);
        const isSmallScreen = window.innerWidth <= 760;
        const tierCfg = isSmallScreen ? manifest.terrain.tiers.phone : manifest.terrain.tiers.desktop;
        const maxAniso = renderer.capabilities.getMaxAnisotropy();

        terrainRig = await createTerrainRig(
          nearGrid,
          farGrid,
          peakGrid,
          `${base}/${tierCfg.url}`,
          `${base}/${farMeta.textureUrl}`,
          `${base}/${tierCfg.grain}`,
          base,
          maxAniso,
        );
        bumpProgress(2_500_000);
        if (disposed) {
          terrainRig.dispose();
          return;
        }
        scene.add(terrainRig.group);
        syncTopoAndTreeDim();

        const poisJson = await fetchOptionalJson<Poi[]>(`${base}/${manifest.layers.pois.url}`);
        bumpProgress(totalBytes);
        if (disposed) return;

        pois = Array.isArray(poisJson) ? poisJson : [];
        buildPoiPins();

        try {
          structuresRig = await createStructuresAndForestRig(
            base,
            sampler,
            structuresLabelLayer,
            terrainRig?.getTopoUniforms?.(),
          );
          if (!disposed) {
            scene.add(structuresRig.buildingsGroup);
            scene.add(structuresRig.treesGroup);
            syncTopoAndTreeDim();
            terrainRig?.setForestOverlay?.(
              structuresRig.forestOverlayTexture,
              structuresRig.forestHalfSpan,
            );
            buildPeakPins();
            if (pisteGraph) {
              structuresRig.setClearZones?.(pisteGraph.stationClearZones);
            }
          }
        } catch (err) {
          console.warn('[cleanEngine] createStructuresAndForestRig failed:', err);
        }

        const surfaceFn = (x: number, z: number) => sampler?.sampleHeight(x, z) ?? 0;
        const toWorldFn = (lat: number, lon: number): [number, number] =>
          projection ? projection.latLonToWorld(lat, lon) : [0, 0];
        const toGeoFn = (x: number, z: number) =>
          projection ? projection.worldToLatLon(x, z) : { lat: 0, lon: 0 };

        skiPlanOverlay = createSkiPlanOverlay({
          container,
          scene,
          cam: camera,
          renderer,
          surface: surfaceFn,
          toWorld: toWorldFn,
          toGeo: toGeoFn,
          nearRadius: nearR,
          snap: () => renderer.render(scene, camera),
          onWaypointsChange: notifyNativeSkiPlanChanged,
        });

        teamOverlay = createTeamOverlay({
          container,
          scene,
          cam: camera,
          renderer,
          surface: surfaceFn,
          toWorld: toWorldFn,
          nearRadius: nearR,
          setExternalCameraControl: (active) => {
            externalReliveControl = active;
            mapCamera.setExternalControl(active);
          },
          refresh: () => renderer.render(scene, camera),
        });

        heatmapOverlay = createThreeHeatmapOverlay({
          scene,
          cam: camera,
          renderer,
          surface: surfaceFn,
          toWorld: toWorldFn,
          nearRadius: nearR,
          refresh: () => renderer.render(scene, camera),
        });

        const overview = overviewSpherical();
        mapCamera.setPose(overview, true);

        const parkingCount = pois.filter((p) => p.kind === 'parking').length;
        const lodgingCount = pois.filter((p) => p.kind !== 'parking').length;

        emit('ready', {
          packVersion: manifest.packVersion,
          tier: isSmallScreen ? 'phone' : 'desktop',
          pois: { parking: parkingCount, lodging: lodgingCount },
        });
        showCredits(strings);
      } catch (err) {
        emit('error', err);
      }
    },

    async setPisteMap(rawMap) {
      if (disposed || !projection || !sampler) return;
      if (pisteGraph) {
        scene.remove(pisteGraph.root);
        pisteGraph.dispose();
        pisteGraph = null;
      }
      pisteGraph = new CleanPisteGraph(
        rawMap as PisteMapResponse,
        projection,
        sampler,
        document.documentElement.lang || 'zh-TW',
      );
      scene.add(pisteGraph.root);
      buildRunPins();
      structuresRig?.setClearZones?.(pisteGraph.stationClearZones);
      applyLayerVisibility();
    },

    setPlaces({ places }) {
      for (const item of placePins) item.el.remove();
      placePins = [];
      if (!projection || !sampler) return;
      for (const p of places) {
        const label = String(p.label ?? '');
        const lat = Number(p.lat);
        const lon = Number(p.lon);
        const exit = Boolean(p.exit);
        if (!label || !Number.isFinite(lat) || !Number.isFinite(lon)) continue;
        const [x, z] = projection.latLonToWorld(lat, lon);
        const y = sampler.sampleHeight(x, z) + 55;
        const kind = (p.kind as MapPlaceKind | undefined) ?? 'village';
        const rank = Number(p.rank ?? 1);
        let pin: { el: HTMLDivElement; width: number };
        if (exit) {
          const el = document.createElement('div');
          el.className = 'ski3d-pill exit';
          el.textContent = label;
          pin = { el, width: estimateLabelWidth(label, 11, 24) };
        } else {
          pin = createNameEl(kind, rank, label);
        }
        labelLayer.appendChild(pin.el);
        placePins.push({
          ...pin,
          exit,
          kind,
          label,
          worldPos: new THREE.Vector3(x, y, z),
          maxDist: exit ? Infinity : nameMaxDistance(kind, rank),
          priority: exit ? 110 : namePriority(kind, rank),
          isArea: kind === 'resort' && !exit,
          hiddenByTerrain: exit ? false : null,
        });
      }
    },

    runLabels() {
      return runPins.map((item) => item.run);
    },

    setRunStatus(statuses) {
      runStatuses = statuses;
      for (const item of runPins) showRunStatus(item);
    },

    setNameCovers(read) {
      readCovers = read;
      coversReadAt = -Infinity;
    },

    setSpots({ spots, selected }) {
      selectedSpotId = selected;
      for (const item of spotPins) item.el.remove();
      spotPins = [];
      if (!projection || !sampler) return;
      for (const s of spots) {
        const id = String(s.id ?? '');
        const label = String(s.label ?? '');
        const lat = Number(s.lat);
        const lon = Number(s.lon);
        if (!id || !Number.isFinite(lat) || !Number.isFinite(lon)) continue;
        const [x, z] = projection.latLonToWorld(lat, lon);
        const y = sampler.sampleHeight(x, z) + 45;
        const el = document.createElement('button');
        el.type = 'button';
        el.className = 'ski3d-pill spot';
        el.innerHTML = `${PIN_SVG}<span></span>`;
        const span = el.querySelector('span');
        if (span) span.textContent = label;
        el.addEventListener('click', (ev) => {
          ev.stopPropagation();
          emit('spotSelected', { id });
        });
        labelLayer.appendChild(el);
        spotPins.push({ id, label, lat, lon, el, worldPos: new THREE.Vector3(x, y, z) });
      }
    },

    setPoi({ id }) {
      selectedPoiId = id;
    },

    addLodging(list) {
      if (!projection || !sampler) return 0;
      const known = new Set(pois.map((p) => p.id));
      const added: Poi[] = [];
      for (const p of list) {
        if (known.has(p.id)) continue;
        const [x, z] = projection.latLonToWorld(p.lat, p.lon);
        if (!sampler.isInsideNear(x, z)) continue;
        added.push({
          id: p.id,
          x,
          z,
          lat: p.lat,
          lon: p.lon,
          name: { ja: p.name?.ja ?? null, en: p.name?.en ?? null, zh: p.name?.zh ?? null, ko: p.name?.ko ?? null },
          kind: p.kind,
          type: p.type || null,
          stars: null,
          rooms: null,
          website: p.website ?? null,
          ...(p.dining ? { dining: p.dining, ele: Math.round(sampler.sampleHeight(x, z)) } : {}),
        });
      }
      pois = pois.concat(added);
      buildPoiPins();
      return added.length;
    },

    lodging() {
      return pois.filter((p) => p.kind === 'lodging') as unknown as ResortPoi[];
    },

    dining() {
      return pois.filter((p) => p.kind === 'dining') as unknown as ResortPoi[];
    },

    setMealFilter(type, scope) {
      mealFilter = type;
      diningScope = scope;
    },

    setStays(stays) {
      for (const item of stayPins) item.el.remove();
      stayPins = [];
      if (!projection || !sampler) return;
      for (const s of stays) {
        const [x, z] = projection.latLonToWorld(s.lat, s.lon);
        const label = s.label.length > 18 ? `${s.label.slice(0, 17)}…` : s.label;
        const el = document.createElement('div');
        el.className = `ski3d-pin-stay${s.mine ? ' is-mine' : ''}`;
        el.innerHTML = `${HOUSE_SVG}<span></span>`;
        const text = el.querySelector('span');
        if (text) text.textContent = label;
        labelLayer.appendChild(el);
        stayPins.push({
          id: s.id,
          mine: s.mine,
          el,
          worldPos: new THREE.Vector3(x, sampler.sampleHeight(x, z) + 8, z),
          width: estimateLabelWidth(label, 13, 40),
        });
      }
    },

    setMeetups(flags) {
      for (const item of meetPins) item.el.remove();
      meetPins = [];
      if (!projection || !sampler) return;
      for (const { id, lat, lon, label: full } of flags) {
        const [x, z] = projection.latLonToWorld(lat, lon);
        const label = full.length > 24 ? `${full.slice(0, 23)}…` : full;
        const el = document.createElement('button');
        el.type = 'button';
        el.className = 'ski3d-pin-stay is-meetup';
        el.innerHTML = `${FLAG_SVG}<span></span>`;
        const text = el.querySelector('span');
        if (text) text.textContent = label;
        el.setAttribute('aria-label', full);
        el.addEventListener('click', (ev) => {
          ev.stopPropagation();
          emit('meetupSelected', { id });
        });
        labelLayer.appendChild(el);
        meetPins.push({
          id,
          mine: true,
          el,
          worldPos: new THREE.Vector3(x, sampler.sampleHeight(x, z) + 8, z),
          width: estimateLabelWidth(label, 13, 40),
        });
      }
    },

    setGroundPick(on) {
      groundPick = on;
      labelLayer.classList.toggle('is-picking', on);
    },

    focusPlace({ lat, lon }) {
      if (!projection || !sampler) return;
      cleanupFlight(false);
      followVehicleLiftId = null;
      const [x, z] = projection.latLonToWorld(lat, lon);
      const y = sampler.sampleHeight(x, z);
      // Aims a little before the place, so the card at the bottom does not cover it
      mapCamera.animateTo(new THREE.Vector3(x + 306, y + 520, z + 660), new THREE.Vector3(x + 46, y, z + 100), 43, 0.75);
    },

    setLayers(layers) {
      const prevSlope = currentLayers.slope;
      currentLayers = { ...layers };
      if (layers.slope !== prevSlope) {
        if (layers.slope) {
          activeOverlayModeCode = 1;
          if (pendingTerrainAnalysis) {
            pendingTerrainAnalysis = { ...pendingTerrainAnalysis, overlayModeCode: 1 };
          }
        } else if (activeOverlayModeCode === 1) {
          activeOverlayModeCode = 0;
          if (pendingTerrainAnalysis) {
            pendingTerrainAnalysis = { ...pendingTerrainAnalysis, overlayModeCode: 0 };
          }
        }
      }
      applyLayerVisibility();
    },

    setInsets(insets) {
      currentInsets = { ...insets };
      applyViewOffset();
    },

    setCamera({ mode, presetId }) {
      cleanupFlight(false);
      followVehicleLiftId = null;
      if (mode === 'overview') {
        const pose = overviewSpherical();
        mapCamera.setPose(pose, false);
        return;
      }
      if (mode === 'north') {
        mapCamera.setNorth();
        return;
      }
      if (mode === 'preset' && presetId && manifest) {
        const preset = manifest.cameraPresets.find((p) => p.id === presetId);
        if (preset) {
          mapCamera.animateTo(
            new THREE.Vector3(...preset.position),
            new THREE.Vector3(...preset.target),
            preset.fov,
            0.9,
          );
        }
      }
    },

    setActive(nextActive) {
      active = nextActive;
    },

    setPlan(plan, opts) {
      cleanupFlight(false);
      followVehicleLiftId = null;
      if (!pisteGraph) return;
      const box = pisteGraph.showPlan(
        (plan?.steps as Array<{ kind: string; id?: string; range?: unknown }>) ?? null,
        opts?.picking ? { dimFactor: 0.62 } : undefined,
      );
      if (box && !opts?.still) {
        mapCamera.frameBox(box, undefined, opts?.whole ? backToFitAll() : 1);
      }
    },

    setRouteMarks(marks) {
      for (const item of routeMarks) item.el.remove();
      routeMarks = [];
      if (!projection || !sampler) return;
      for (const mark of marks) {
        const [x, z] = projection.latLonToWorld(mark.lat, mark.lon);
        const el = document.createElement('div');
        el.className = `ski3d-pill route-mark is-${mark.state}`;
        el.textContent = mark.label;
        labelLayer.appendChild(el);
        routeMarks.push({
          el,
          worldPos: new THREE.Vector3(x, sampler.sampleHeight(x, z) + 14, z),
          now: mark.state === 'now',
        });
      }
    },

    setLegendOff(keys) {
      legendOff = new Set(keys);
      pisteGraph?.setOff(keys);
      for (const item of runPins) showLegendOff(item);
    },

    setHiddenLines(ids) {
      hiddenLines = new Set(ids);
      pisteGraph?.setHidden(ids);
    },

    runGroups() {
      return pisteGraph?.runGroups() ?? [];
    },

    planChain(stops, opts) {
      return pisteGraph
        ? pisteGraph.planChain(stops, opts)
        : { legs: [], distanceM: 0, dropM: 0, liftCount: 0, durationS: 0, tail: null, next: [] };
    },

    setSkied(lines, opts) {
      const place = projection;
      const ground = sampler;
      if (!pisteGraph || !place || !ground) return;
      const box = new THREE.Box3();
      pisteGraph.showSkied(
        lines.map(({ path, filled }) => ({
          filled,
          pts: path.flatMap(([lat, lon]): Array<[number, number, number]> => {
            const [x, z] = place.latLonToWorld(lat, lon);
            // Skied somewhere else
            if (!ground.isInsideNear(x, z)) return [];
            const y = ground.sampleHeight(x, z);
            box.expandByPoint(new THREE.Vector3(x, y, z));
            return [[x, y, z]];
          }),
        })),
      );
      if (opts?.frame && !box.isEmpty()) mapCamera.frameBox(box, undefined, backToFitAll());
    },

    stepPaths(steps) {
      return pisteGraph?.stepPaths(steps) ?? [];
    },

    flyPlan({ speed }) {
      cleanupFlight(false);
      followVehicleLiftId = null;
      if (!pisteGraph || !activeFlightSteps) return;
      const path = pisteGraph.buildFlightPath(activeFlightSteps);
      if (!path) return;
      const isPhone = (renderer.domElement.clientWidth || window.innerWidth || 1280) <= 760;
      const initR = Math.min(isPhone ? 460 : 380, Math.max(105, 0.68 * path.totalWeightedLength));
      pisteGraph.beginFlightVisuals(path, activeFlightSteps);
      mapCamera.enterFlightMode(initR, 0.46);
      flight = {
        path,
        t: 0,
        playing: true,
        speed: Math.max(0.25, speed || 1),
        snapNext: true,
        lastEmitT: -1,
        lastEmitIdx: -1,
        lastEmitPlaying: false,
        baseRadius: null,
        userZoomScale: 1,
        lastLiftRadius: initR,
      };
      applyFlightFrame(0, true);
    },

    controlFlight({ action }) {
      if (!flight) return;
      if (action === 'stop') {
        endFlight();
      } else if (action === 'toggle') {
        if (flight.t >= 1) {
          flight.t = 0;
          flight.snapNext = true;
        }
        flight.playing = !flight.playing;
        const cur = sampleFlightPath(flight.path, flight.t * flight.path.totalWeightedLength);
        flight.lastEmitT = flight.t;
        flight.lastEmitIdx = cur.stepIndex;
        flight.lastEmitPlaying = flight.playing;
        emit('flight', { t: flight.t, index: cur.stepIndex, playing: flight.playing });
      }
    },

    seekFlight({ t }) {
      if (!flight) return;
      flight.snapNext = flight.snapNext || Math.abs(flight.t - t) > 0.025;
      applyFlightFrame(t, true);
    },

    zoom({ factor }) {
      mapCamera.zoomBy(factor);
    },

    heading() {
      return mapCamera.getHeadingDeg();
    },

    select({ id }) {
      cleanupFlight(false);
      followVehicleLiftId = null;
      if (!pisteGraph) return;
      const box = pisteGraph.showHighlight(id);
      if (box) mapCamera.frameBox(box);
    },

    look({ step, at }) {
      cleanupFlight(false);
      if (!pisteGraph) return;
      const edge = pisteGraph.getEdge(step.id);
      if (!edge) return;
      if (at === 'whole') {
        followVehicleLiftId = null;
        const box = pisteGraph.showHighlight(step.id);
        if (box) mapCamera.frameBox(box);
        return;
      }
      if (at === 'vehicle') {
        const veh = pisteGraph.getVehiclePose(step.id);
        if (veh) {
          followVehicleLiftId = step.id;
          pisteGraph.showHighlight(step.id);
          const dist = edge.liftType === 'cable_car' ? 92 : veh.isCabin ? 44 : 30;
          const angle = veh.yaw + Math.PI / 2;
          const pos = veh.pos.clone().add(
            new THREE.Vector3(Math.sin(angle) * dist, dist * 0.28, Math.cos(angle) * dist),
          );
          mapCamera.animateTo(pos, veh.pos, 43, 0.7);
          return;
        }
      }
      followVehicleLiftId = null;
      const pt =
        at === 'start'
          ? edge.points3D[0]
          : at === 'end'
            ? edge.points3D[edge.points3D.length - 1]
            : edge.points3D[Math.floor(edge.points3D.length * 0.5)];
      const target = new THREE.Vector3(pt[0], pt[1], pt[2]);
      const pos = target.clone().add(new THREE.Vector3(240, 180, 260));
      pisteGraph.showHighlight(step.id);
      mapCamera.animateTo(pos, target, 43, 0.6);
    },

    points(pts, fit) {
      if (!pisteGraph) return;
      const box = pisteGraph.showPoints(
        pts.from ? { id: pts.from.step.id, at: pts.from.at } : null,
        pts.to ? { id: pts.to.step.id, at: pts.to.at } : null,
      );
      if (box && fit) mapCamera.frameBox(box);
    },

    runs(): CatalogEntry[] {
      return pisteGraph ? pisteGraph.runs() : [];
    },

    planRoute(fromId, toId, opts) {
      if (!pisteGraph) return null;
      return pisteGraph.planRoute(fromId, toId, opts);
    },

    exportPlanWaypoints(steps) {
      if (!pisteGraph) return [];
      return pisteGraph.exportPlanWaypoints(steps as Array<{ kind?: string; id?: string }>);
    },

    on(event, cb) {
      let set = listeners.get(event);
      if (!set) {
        set = new Set();
        listeners.set(event, set);
      }
      set.add(cb);
      return () => {
        set?.delete(cb);
      };
    },

    setUserLocation(loc) {
      const point = loc as { lat?: number; lon?: number } | null;
      if (!point || typeof point.lat !== 'number' || typeof point.lon !== 'number' || !projection || !sampler) {
        gpsGroup.visible = false;
        return;
      }
      const [x, z] = projection.latLonToWorld(point.lat, point.lon);
      const y = sampler.sampleHeight(x, z) + 12;
      gpsGroup.position.set(x, y, z);
      gpsGroup.visible = true;
    },

    focusUserLocation(loc) {
      if (!loc || !projection || !sampler) {
        return { inBounds: false, distanceKm: null, elevation: null };
      }
      const [x, z] = projection.latLonToWorld(loc.lat, loc.lon);
      const inBounds = sampler.isInsideNear(x, z);
      const distKm = Math.hypot(x, z) / 1000;
      const elev = Math.round(sampler.sampleHeight(x, z));
      if (inBounds) {
        gpsGroup.position.set(x, elev + 12, z);
        gpsGroup.visible = true;
        mapCamera.animateTo(
          new THREE.Vector3(x + 280, elev + 320, z + 360),
          new THREE.Vector3(x, elev, z),
          43,
          0.75,
        );
      }
      return { inBounds, distanceKm: distKm, elevation: elev };
    },

    setTeammates(list) {
      teamOverlay?.setTeammates(list as never);
    },

    setMultiReplay(data) {
      teamOverlay?.setMultiReplay(data as never);
    },

    controlMultiReplay(cmd) {
      teamOverlay?.controlMultiReplay(cmd as never);
    },

    setPlanInteractionMode(mode) {
      skiPlanOverlay?.setInteractionMode(mode as SkiPlanInteractionMode);
    },

    setDrawMode(on) {
      skiPlanOverlay?.setDrawMode(on);
    },

    setSkiPlanWaypoints(waypoints) {
      skiPlanOverlay?.setPlanWaypoints(waypoints as never);
    },

    undoSkiPlan() {
      skiPlanOverlay?.undo();
    },

    clearSkiPlan() {
      skiPlanOverlay?.clear();
    },

    reverseSkiPlan() {
      skiPlanOverlay?.reverse();
    },

    setNavigationRoute(nav) {
      skiPlanOverlay?.setNavigationOverlay(nav as never);
    },

    setPlanHoverPoint(pt) {
      skiPlanOverlay?.setHoverPoint(pt);
    },

    setTerrainAnalysis(cfg) {
      if (!cfg) return;
      const payload = cfg as TerrainAnalysisShaderPayload;
      pendingTerrainAnalysis = payload;
      activeOverlayModeCode = payload.overlayModeCode;
      if (payload.overlayModeCode === 1) {
        currentLayers = { ...currentLayers, slope: true };
      } else if (currentLayers.slope) {
        currentLayers = { ...currentLayers, slope: false };
      }
      syncTopoAndTreeDim();
    },

    setSeasonHeatmap(payload) {
      heatmapOverlay?.setHeatmap((payload as ThreeHeatmapRenderPayload | null) ?? null);
    },

    pisteGeometries() {
      const surfaceFn = (x: number, z: number) => sampler?.sampleHeight(x, z) ?? 0;
      if (!pisteGraph) {
        return {
          origin: projection?.origin ?? null,
          pistes: [],
          surface: surfaceFn,
        };
      }
      return pisteGraph.getPisteGeometries(surfaceFn);
    },

    captureCanvasDataUrl() {
      try {
        renderer.render(scene, camera);
        return renderer.domElement.toDataURL('image/png');
      } catch {
        return null;
      }
    },

    destroy() {
      cleanupFlight(false);
      disposed = true;
      cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      mapCamera.dispose();
      pisteGraph?.dispose();
      terrainRig?.dispose();
      structuresRig?.dispose();
      skiPlanOverlay?.destroy();
      teamOverlay?.destroy();
      heatmapOverlay?.destroy();
      skyDome.geometry.dispose();
      (skyDome.material as THREE.Material).dispose();
      renderer.dispose();
      renderer.domElement.remove();
      dismissCredits?.();
      structuresLabelLayer.remove();
      labelLayer.remove();
      listeners.clear();
    },
  };

  // Remember latest plan steps so flyPlan() can animate them cleanly
  const origSetPlan = handle.setPlan;
  handle.setPlan = (plan, opts) => {
    activeFlightSteps = (plan?.steps as Array<{ kind?: string; id?: string; range?: unknown }>) ?? null;
    origSetPlan(plan, opts);
  };

  return handle;
}

// Re-export helpers for type consistency
export type { EndpointAt, HeightGrid };
