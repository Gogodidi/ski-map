import type { DiningInfo } from '../data/dining.ts';

export interface LatLon {
  lat: number;
  lon: number;
}

export interface BBox {
  west: number;
  east: number;
  south: number;
  north: number;
}

export interface CameraPreset {
  id: string;
  labelKey: string;
  position: [number, number, number];
  target: [number, number, number];
  fov: number;
  labels: string[];
}

export interface AttributionItem {
  id: string;
  labelKey: string;
  url: string;
  license: string;
}

export interface PackManifest {
  origin: LatLon;
  bbox: BBox;
  resortSlugs: string[];
  packVersion: string;
  contract: string;
  cameraPresets: CameraPreset[];
  terrain: {
    heightmap: {
      url: string;
      width: number;
      height: number;
      encoding: string;
      min: number;
      max: number;
      radius: number;
    };
    tiers: {
      phone: { url: string; grain: string; tiles: string[] };
      desktop: { url: string; grain: string; tiles: string[] };
    };
    backdrop: {
      heightmapUrl: string;
      textureUrl: string;
      extent: BBox;
      width: number;
      radius: number;
      detail?: {
        url: string;
        x: number;
        z: number;
        size: number;
        width: number;
      };
    };
  };
  layers: {
    landmarks: { url: string };
    buildings: { url: string };
    vegetation: { url: string };
    pois: { url: string };
  };
  attribution: AttributionItem[];
}

export interface VegetationMeta {
  source: string;
  classes: string[];
  grid: string;
  atlas: string;
  size: number;
  /** Rounded to whole metres in older packs; the engine takes the exact step from the terrain. */
  spacing: number;
  /** Side of the grid that `patches` indexes, when it is coarser than `size`. */
  patchSize?: number;
  treelineMetres: number;
  patches: string;
}

export interface Landmark {
  source: string;
  kind: string;
  tier: number;
  x: number;
  z: number;
  elevation: number;
  ja: string | null;
  en: string | null;
  zh: string | null;
}

export interface Building {
  source: string;
  rings: Array<Array<[number, number]>>;
  height: number;
  floors: number | null;
  estimated: boolean;
  roof: string | null;
  type: string | null;
}

export interface Poi {
  id: string;
  x: number;
  z: number;
  lat: number;
  lon: number;
  name: {
    ja: string | null;
    en: string | null;
    zh: string | null;
    ko: string | null;
  } | null;
  kind: 'lodging' | 'parking' | string;
  type: string | null;
  stars: number | null;
  rooms: number | null;
  website: string | null;
  /** Set for places to eat, which the app adds itself. */
  ele?: number;
  dining?: DiningInfo;
}

export type PisteDifficulty = 'easy' | 'intermediate' | 'advanced' | 'expert' | 'freeride';

export type GeoGeometry =
  | { type: 'LineString'; coordinates: Array<[number, number]> }
  | { type: 'MultiLineString'; coordinates: Array<Array<[number, number]>> }
  | { type: 'Polygon'; coordinates: Array<Array<[number, number]>> };

export interface PisteProperties {
  name: string | null;
  names: Record<string, string>;
  difficulty: PisteDifficulty | string | null;
  pisteType: string | null;
}

export interface LiftProperties {
  name: string | null;
  names: Record<string, string>;
  liftType: string | null;
  occupancy: number | null;
  durationSeconds: number | null;
  bubble: boolean | null;
  /** Cabins that also carry passengers down, e.g. the Vanoise Express between two resorts. */
  twoWay?: boolean;
}

export interface GeoFeature<P> {
  type: 'Feature';
  id: string;
  geometry: GeoGeometry;
  properties: P;
}

export interface FeatureCollection<P> {
  type: 'FeatureCollection';
  features: Array<GeoFeature<P>>;
}

export interface PisteMapResponse {
  attribution: { label: string; url: string; license: string };
  fetchedAt: string;
  areas: FeatureCollection<{ name: string | null; names: Record<string, string>; sharedWith?: string[] }>;
  pistes: FeatureCollection<PisteProperties>;
  lifts: FeatureCollection<LiftProperties>;
}

export type TerrainMode = 'textured' | 'slope' | 'wireframe';

export interface LayerVisibility {
  pistes: boolean;
  lifts: boolean;
  trees: boolean;
  buildings: boolean;
  peaks: boolean;
  pois: boolean;
}

export interface FeatureInspection {
  kind: 'piste' | 'lift' | 'terrain';
  name: string;
  subtitle: string;
  stats: Array<{ label: string; value: string }>;
  color?: string;
}

export interface RouteStop {
  id: string;
  label: string;
  kind: 'lift_top' | 'lift_bottom';
  x: number;
  z: number;
  elevation: number;
}

export interface RouteSegment {
  kind: 'lift' | 'piste' | 'walk';
  name: string;
  difficulty?: string;
  liftType?: string;
  lengthM: number;
  elevDeltaM: number;
  durationSec: number;
  points: Array<[number, number, number]>;
}

export interface PlannedRoute {
  segments: RouteSegment[];
  totalDistanceM: number;
  totalDescentM: number;
  totalAscentM: number;
  estimatedMinutes: number;
}
