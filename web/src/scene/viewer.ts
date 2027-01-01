import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { loadUint16HeightGrid, TerrainHeightSampler } from '../core/heightSampler';
import { createLocalProjection } from '../core/projection';
import type {
  CameraPreset,
  FeatureInspection,
  LayerVisibility,
  PackManifest,
  PlannedRoute,
  RouteStop,
  TerrainMode,
} from '../types/pack';
import { createPistesAndLiftsRig, type PistesAndLiftsRig } from './pistesAndLifts';
import { SkiRoutePlanner, type MaxDifficultyFilter } from './routePlanner';
import { createStructuresAndForestRig, type StructuresAndForestRig } from './structuresAndForest';
import { createTerrainRig, type TerrainRig } from './terrain';

export interface ViewerCallbacks {
  onStatus?(msg: string): void;
  onInspect?(info: FeatureInspection): void;
}

export interface PresetOption {
  id: string;
  label: string;
  position: [number, number, number];
  target: [number, number, number];
  fov: number;
}

const PRESET_LABELS: Record<string, string> = {
  'yotei-from-hirafu': '羊蹄山眺望',
  'niseko-from-yotei-side': '羊蹄山側看二世谷',
  'summit-west-range': '山頂西側連峰',
};

export class SkiResortViewer {
  private readonly canvas: HTMLCanvasElement;
  private readonly labelLayer: HTMLElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly controls: OrbitControls;
  private readonly skyDome: THREE.Mesh;
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointer = new THREE.Vector2();

  private manifest!: PackManifest;
  private sampler!: TerrainHeightSampler;
  private terrainRig!: TerrainRig;
  private pistesRig!: PistesAndLiftsRig;
  private structuresRig!: StructuresAndForestRig;
  private routePlanner!: SkiRoutePlanner;

  private visibility: LayerVisibility = {
    pistes: true,
    lifts: true,
    trees: true,
    buildings: true,
    peaks: true,
    pois: false,
  };

  private presets: PresetOption[] = [];
  private tweenState: {
    startPos: THREE.Vector3;
    endPos: THREE.Vector3;
    startTarget: THREE.Vector3;
    endTarget: THREE.Vector3;
    startFov: number;
    endFov: number;
    elapsed: number;
    duration: number;
  } | null = null;

  private rafId = 0;
  private lastTime = 0;
  private pointerDownPos: [number, number] = [0, 0];
  private disposed = false;

  private readonly onInspect?: (info: FeatureInspection) => void;
  private readonly onResizeBound: () => void;
  private readonly onPointerDownBound: (e: PointerEvent) => void;
  private readonly onPointerUpBound: (e: PointerEvent) => void;

  constructor(canvas: HTMLCanvasElement, labelLayer: HTMLElement, private readonly callbacks: ViewerCallbacks = {}) {
    this.canvas = canvas;
    this.labelLayer = labelLayer;
    this.onInspect = callbacks.onInspect;

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    // Keep pre-baked winter snow textures crisp and un-greyed
    this.renderer.toneMapping = THREE.NoToneMapping;

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.Fog(0xd4e5f6, 8500, 23500);

    // Alpine sky gradient dome
    this.skyDome = new THREE.Mesh(
      new THREE.SphereGeometry(48000, 32, 16),
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        vertexShader: `
          varying float h;
          void main() {
            h = position.y / 48000.0;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          varying float h;
          void main() {
            gl_FragColor = vec4(mix(vec3(0.83, 0.89, 0.965), vec3(0.22, 0.49, 0.80), smoothstep(-0.055, 0.37, h)), 1.0);
          }
        `,
      }),
    );
    this.skyDome.renderOrder = -10;
    this.scene.add(this.skyDome);

    this.camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 3, 57000);
    this.camera.position.set(2200, 1950, 4600);

    this.controls = new OrbitControls(this.camera, this.canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.07;
    this.controls.maxPolarAngle = Math.PI * 0.49;
    this.controls.minDistance = 80;
    this.controls.maxDistance = 32000;
    this.controls.target.set(250, 620, 50);

    this.controls.addEventListener('start', () => {
      this.tweenState = null;
    });

    this.onResizeBound = () => this.handleResize();
    this.onPointerDownBound = (e) => {
      this.pointerDownPos = [e.clientX, e.clientY];
    };
    this.onPointerUpBound = (e) => this.handleClick(e);

    window.addEventListener('resize', this.onResizeBound);
    this.canvas.addEventListener('pointerdown', this.onPointerDownBound);
    this.canvas.addEventListener('pointerup', this.onPointerUpBound);
  }

  async loadPack(packBaseUrl: string): Promise<void> {
    this.callbacks.onStatus?.('讀取 manifest.json…');
    const manifestResp = await fetch(`${packBaseUrl}/manifest.json`);
    if (!manifestResp.ok) throw new Error(`Failed to fetch manifest.json: HTTP ${manifestResp.status}`);
    if (this.disposed) return;
    this.manifest = (await manifestResp.json()) as PackManifest;
    if (this.disposed) return;

    const projection = createLocalProjection(this.manifest.origin);
    const hm = this.manifest.terrain.heightmap;
    const bd = this.manifest.terrain.backdrop;

    this.callbacks.onStatus?.('載入高程網格 (near / far / peak)…');
    const [nearGrid, farGrid, peakGrid] = await Promise.all([
      loadUint16HeightGrid(
        `${packBaseUrl}/${hm.url}`,
        hm.width,
        hm.height,
        -hm.radius,
        hm.radius,
        -hm.radius,
        hm.radius,
      ),
      loadUint16HeightGrid(
        `${packBaseUrl}/${bd.heightmapUrl}`,
        bd.width,
        bd.width,
        -bd.radius,
        bd.radius,
        -bd.radius,
        bd.radius,
      ),
      bd.detail
        ? loadUint16HeightGrid(
            `${packBaseUrl}/${bd.detail.url}`,
            bd.detail.width,
            bd.detail.width,
            bd.detail.x,
            bd.detail.x + bd.detail.size,
            bd.detail.z,
            bd.detail.z + bd.detail.size,
          )
        : Promise.resolve(null),
    ]);
    if (this.disposed) return;

    this.sampler = new TerrainHeightSampler(nearGrid, farGrid, peakGrid);

    this.callbacks.onStatus?.('建立 3D 地形與高解析瓦片管線…');
    const terrainRig = await createTerrainRig(
      nearGrid,
      farGrid,
      peakGrid,
      `${packBaseUrl}/${this.manifest.terrain.tiers.desktop.url}`,
      `${packBaseUrl}/${bd.textureUrl}`,
      `${packBaseUrl}/${this.manifest.terrain.tiers.desktop.grain}`,
      `${packBaseUrl}/tiles`,
      this.renderer.capabilities.getMaxAnisotropy(),
    );
    if (this.disposed) {
      terrainRig.dispose();
      return;
    }
    this.terrainRig = terrainRig;
    this.scene.add(this.terrainRig.group);

    this.callbacks.onStatus?.('載入雪道、纜車、建築與白樺森林…');
    const [pistesRig, structuresRig] = await Promise.all([
      createPistesAndLiftsRig(packBaseUrl, this.manifest.resortSlugs, projection, this.sampler),
      createStructuresAndForestRig(packBaseUrl, this.sampler, this.labelLayer),
    ]);
    if (this.disposed) {
      pistesRig.dispose();
      structuresRig.dispose();
      return;
    }

    this.pistesRig = pistesRig;
    this.structuresRig = structuresRig;

    this.scene.add(this.pistesRig.pistesGroup);
    this.scene.add(this.pistesRig.liftsGroup);
    this.scene.add(this.structuresRig.buildingsGroup);
    this.scene.add(this.structuresRig.treesGroup);

    this.routePlanner = new SkiRoutePlanner(this.pistesRig.pistes, this.pistesRig.lifts);
    this.scene.add(this.routePlanner.getOverlayGroup());

    this.presets = [
      {
        id: 'overview',
        label: '全景鳥瞰',
        position: [2200, 1950, 4600],
        target: [250, 620, 50],
        fov: 45,
      },
      ...this.manifest.cameraPresets.map((p: CameraPreset) => ({
        id: p.id,
        label: PRESET_LABELS[p.id] ?? p.id,
        position: p.position,
        target: p.target,
        fov: p.fov,
      })),
    ];

    this.applyVisibility();
    this.lastTime = performance.now();
    this.animate(this.lastTime);
  }

  getPresets(): PresetOption[] {
    return this.presets;
  }

  getPackVersion(): string {
    return this.manifest.packVersion;
  }

  getStats(): { pistes: number; lifts: number; trees: number } {
    let trees = 0;
    this.structuresRig.treesGroup.traverse((o) => {
      if (o instanceof THREE.InstancedMesh) trees += o.count;
    });
    return {
      pistes: this.pistesRig.pistes.length,
      lifts: this.pistesRig.lifts.length,
      trees,
    };
  }

  getRouteStops(): RouteStop[] {
    return this.routePlanner.stops;
  }

  setTerrainMode(mode: TerrainMode): void {
    this.terrainRig.setMode(mode);
  }

  setLayerVisibility(patch: Partial<LayerVisibility>): void {
    this.visibility = { ...this.visibility, ...patch };
    this.applyVisibility();
  }

  getLayerVisibility(): LayerVisibility {
    return { ...this.visibility };
  }

  flyToPreset(id: string): void {
    const preset = this.presets.find((p) => p.id === id);
    if (!preset) return;
    this.tweenState = {
      startPos: this.camera.position.clone(),
      endPos: new THREE.Vector3(...preset.position),
      startTarget: this.controls.target.clone(),
      endTarget: new THREE.Vector3(...preset.target),
      startFov: this.camera.fov,
      endFov: preset.fov,
      elapsed: 0,
      duration: 1.1,
    };
  }

  planRoute(startId: string, endId: string, filter: MaxDifficultyFilter): PlannedRoute | null {
    const route = this.routePlanner.plan(startId, endId, filter);
    this.routePlanner.highlightRoute(route);
    return route;
  }

  clearRoute(): void {
    this.routePlanner.clearOverlay();
  }

  private applyVisibility(): void {
    this.pistesRig.pistesGroup.visible = this.visibility.pistes;
    this.pistesRig.liftsGroup.visible = this.visibility.lifts;
    this.structuresRig.treesGroup.visible = this.visibility.trees;
    this.structuresRig.buildingsGroup.visible = this.visibility.buildings;
  }

  private handleResize(): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  private handleClick(e: PointerEvent): void {
    if (!this.pistesRig || !this.terrainRig || !this.sampler || !this.manifest) return;
    const dx = e.clientX - this.pointerDownPos[0];
    const dy = e.clientY - this.pointerDownPos[1];
    if (Math.hypot(dx, dy) > 5) return;

    this.pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
    this.pointer.y = -(e.clientY / window.innerHeight) * 2 + 1;
    this.raycaster.setFromCamera(this.pointer, this.camera);

    const overlayTargets = [
      ...(this.visibility.pistes ? this.pistesRig.pistesGroup.children : []),
      ...(this.visibility.lifts ? this.pistesRig.liftsGroup.children : []),
    ];
    const overlayHits = this.raycaster.intersectObjects(overlayTargets, false);
    if (overlayHits.length > 0) {
      const info = this.pistesRig.getInspection(overlayHits[0].object);
      if (info) {
        this.onInspect?.(info);
        return;
      }
    }

    const terrainHits = this.raycaster.intersectObjects(this.terrainRig.pickTargets, false);
    if (terrainHits.length > 0) {
      const pt = terrainHits[0].point;
      const elev = this.sampler.sampleHeight(pt.x, pt.z);
      const slope = this.sampler.sampleSlopeDeg(pt.x, pt.z);
      const ll = createLocalProjection(this.manifest.origin).worldToLatLon(pt.x, pt.z);
      this.onInspect?.({
        kind: 'terrain',
        name: `地形採樣點`,
        subtitle: `${ll.lat.toFixed(5)}°N, ${ll.lon.toFixed(5)}°E`,
        color: '#64748b',
        stats: [
          { label: '海拔', value: `${elev.toFixed(1)} m` },
          { label: '坡度', value: `${slope.toFixed(1)}°` },
          { label: 'X / Z', value: `${Math.round(pt.x)}, ${Math.round(pt.z)} m` },
        ],
      });
    }
  }

  private animate(now: number): void {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame((t) => this.animate(t));
    const dt = Math.min(0.05, (now - this.lastTime) / 1000);
    this.lastTime = now;

    if (this.tweenState) {
      this.tweenState.elapsed += dt;
      const rawT = Math.min(1, this.tweenState.elapsed / this.tweenState.duration);
      const t = 1 - Math.pow(1 - rawT, 3);
      this.camera.position.lerpVectors(this.tweenState.startPos, this.tweenState.endPos, t);
      this.controls.target.lerpVectors(this.tweenState.startTarget, this.tweenState.endTarget, t);
      this.camera.fov = this.tweenState.startFov + (this.tweenState.endFov - this.tweenState.startFov) * t;
      this.camera.updateProjectionMatrix();
      if (rawT >= 1) this.tweenState = null;
    }

    this.controls.update();

    const groundY = this.sampler.sampleHeight(this.camera.position.x, this.camera.position.z);
    if (this.camera.position.y < groundY + 18) {
      this.camera.position.y = groundY + 18;
    }

    this.terrainRig.update(this.camera, dt);
    this.renderer.render(this.scene, this.camera);
    this.structuresRig.updateLabels(
      this.camera,
      window.innerWidth,
      window.innerHeight,
      this.visibility.peaks,
      this.visibility.pois,
    );
  }

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this.onResizeBound);
    this.canvas.removeEventListener('pointerdown', this.onPointerDownBound);
    this.canvas.removeEventListener('pointerup', this.onPointerUpBound);
    this.controls.dispose();
    this.skyDome.geometry.dispose();
    if (Array.isArray(this.skyDome.material)) {
      this.skyDome.material.forEach((m) => m.dispose());
    } else {
      this.skyDome.material.dispose();
    }
    this.terrainRig?.dispose();
    this.pistesRig?.dispose();
    this.structuresRig?.dispose();
    this.routePlanner?.dispose();
    this.renderer.dispose();
  }
}
