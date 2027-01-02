import { SOS_COLOR, TEAMMATE_AGE_REFRESH_MS, teammateAge, teammatePinColor } from '../core/teammateAge.ts';
import { createTeammateAvatar } from '../core/teammateAvatar.ts';
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { MountainSnow } from 'lucide-react';
import * as maplibregl from 'maplibre-gl';
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import 'maplibre-gl/dist/maplibre-gl.css';
import '../planner.css';
import './glass.css';
import { registerContourProtocol } from '../planner/contourTiles.ts';
import { registerSkiPistesProtocol } from '../planner/skiPistesTiles.ts';
import {
  ESRI_WORLD_IMAGERY_SOURCE,
  MAPTILER_ATTRIBUTION,
  buildMapTilerSatelliteTiles,
  buildMapTilerWinterTiles,
  getUserMapTilerKey,
  isMapTilerFallbackError,
  resolveMapTilerKey,
  setUserMapTilerKey,
} from '../planner/maptilerConfig.ts';
import {
  EMPTY_SKI_OVERLAY_GEOJSON,
  createSkiStationImage,
  fetchSkiOverlayGeoJson,
} from '../planner/skiOverlayFeatures.ts';
import {
  ensureSkiResortBridge,
  isAndroidEmbedMode,
  registerBridgeHandlers,
  type BridgeReplayCommand,
  type BridgeState,
} from '../core/androidBridge.ts';
import { fetchEcmwfForecast, type EcmwfForecast } from '../data/ecmwfWeather.ts';
import { JAPAN_PEAKS_INDEX, type MountainPoi } from '../data/japanPeaksIndex.ts';
import resortLocationsRaw from '../data/resortLocations.json';
import {
  getLocalizedResortName,
  getPrefectureDisplayName,
} from '../data/resortMetadata.ts';
import { downloadGpx, exportRouteToGpx, parseGpxToRoute } from '../planner/gpx.ts';
import {
  fetchOverpassMountainPois,
  searchPlacesWithNominatim,
  type PlaceSearchResult,
} from '../planner/placeSearch.ts';
import {
  buildSummaryStats,
  computeMultiDaySchedule,
  ensureDayConfigs,
  getDefaultJstDateString,
} from '../planner/routeMath.ts';
import {
  DEFAULT_CAMERA_OFFSETS,
  buildReliveTimeline,
  detectReliveEngine,
  parseGpxToRawTrack,
  processReliveTrack,
  sampleReliveTimeline,
  slopeToColor,
  speedToColor,
  type RawTrackPoint,
  type ReliveTrackSummary,
  type ReliveCameraOffsets,
  type ReliveColorMode,
  type ReliveFocusMode,
  type ReliveFrameSample,
  type ReliveParticipantTrack,
} from '../planner/reliveTrackProcessor.ts';
import { computeMapLibreCameraState, type MapLibreCameraState } from '../planner/reliveCamera.ts';
import { useReliveMediaAndProjects } from '../planner/useReliveMediaAndProjects.ts';
import {
  computeMediaFocusWeight,
  DEFAULT_MEDIA_DISPLAY_MODE,
  findActiveMediaAt,
  resolveMediaAnchorCoords,
  type ActiveMediaOverlay,
  type ProjectedMediaPin,
  type ReliveMediaDisplayMode,
  type ReliveMediaItem,
} from '../planner/reliveMedia.ts';
import type { ReliveProjectRecord } from '../planner/reliveProjectStore.ts';
import { computeHeatmapGrid } from '../planner/seasonRecap.ts';
import { densityHeatToHex } from '../engine/threeHeatmapOverlay.ts';
import {
  exportReliveVideo,
  sendExportToAndroidHost,
  triggerBrowserDownload,
  type ReliveAspectRatio,
} from '../planner/reliveExporter.ts';
import { buildReliveSharePayload, createShareableReplayLink } from '../planner/reliveShareLink.ts';
import { ReliveReplayOverlay } from './planner/ReliveReplayOverlay.tsx';
import {
  clearDraftRoute,
  deleteRouteFromLibrary,
  listSavedRoutes,
  loadDraftRoute,
  loadOrsApiKey,
  sanitizeRouteLegs,
  saveDraftRoute,
  saveOrsApiKey,
  saveRouteToLibrary,
} from '../planner/routeStorage.ts';
import { sampleTerrariumElevation } from '../planner/terrariumDem.ts';
import { reverseLegGeometry, routeBetweenWaypoints } from '../planner/trailRouter.ts';
import type {
  DayConfig,
  PlannerWaypoint,
  ResortLocationMeta,
  RouteLeg,
  RoutePreference,
  RoutingMode,
  SavedRoute,
  ScheduledTrackPoint,
} from '../types/route.ts';
import { useFormat, useLocale, useMessages } from './i18n.tsx';
import { GoogleMyLocationIcon } from './GpsIcon.tsx';
import type { AppMessages, PlannerMessages, Resort3dMessages } from './locales.ts';
import { SeasonHeatmapPanel, useSeasonHeatmap } from './resort/SeasonHeatmapPanel.tsx';
import type { ResortCatalogItem } from './PortalPage.tsx';
import { ElevationProfile } from './planner/ElevationProfile.tsx';
import {
  ExploreLeftPanel,
  RouteIcon,
  type ExploreLeftTab,
  type ExploreMobileSheet,
} from './planner/ExploreLeftPanel.tsx';
import { RouteWeatherPanel } from './planner/RouteWeatherPanel.tsx';
import { ExploreRoutePlanPanel } from './planner/ExploreRoutePlanPanel.tsx';

const MOBILE_MEDIA_QUERY = '(max-width: 760px)';

function subscribeMobileQuery(cb: () => void): () => void {
  const mq = window.matchMedia(MOBILE_MEDIA_QUERY);
  mq.addEventListener('change', cb);
  return () => mq.removeEventListener('change', cb);
}

function getMobileSnapshot(): boolean {
  return window.matchMedia(MOBILE_MEDIA_QUERY).matches;
}

function getServerMobileSnapshot(): boolean {
  return false;
}

// Configure explicit MapLibre v6 worker URL so Vite dev/build & Android WebViewAssetLoader load it reliably
maplibregl.setWorkerUrl(maplibreWorkerUrl);
registerContourProtocol();
registerSkiPistesProtocol();

const resortLocations = resortLocationsRaw as Record<string, ResortLocationMeta>;

type BaseMapId = 'maptiler-sat' | 'maptiler-winter' | 'osm' | 'gsi-std';

const BASE_MAPS: Record<
  BaseMapId,
  {
    tiles: string[];
    tileSize: number;
    minzoom?: number;
    maxzoom: number;
    attribution: string;
    fallback?: {
      tiles: string[];
      tileSize: number;
      maxzoom: number;
      attribution: string;
    };
  }
> = {
  'maptiler-sat': {
    tiles: [...ESRI_WORLD_IMAGERY_SOURCE.tiles],
    tileSize: ESRI_WORLD_IMAGERY_SOURCE.tileSize,
    maxzoom: ESRI_WORLD_IMAGERY_SOURCE.maxzoom,
    attribution: ESRI_WORLD_IMAGERY_SOURCE.attribution,
  },
  'maptiler-winter': {
    tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
    tileSize: 256,
    maxzoom: 19,
    attribution: '© OpenStreetMap contributors',
  },
  'gsi-std': {
    tiles: ['https://cyberjapandata.gsi.go.jp/xyz/std/{z}/{x}/{y}.png'],
    tileSize: 256,
    maxzoom: 18,
    attribution: '© 国土地理院 (GSI)',
  },
  osm: {
    tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
    tileSize: 256,
    maxzoom: 19,
    attribution: '© OpenStreetMap contributors',
  },
};

const DAY_COLORS = ['#1d5c99', '#0d8a72', '#c26d1f', '#7a3eb1', '#b83b5e'];
const CONTOUR_LAYER_ID = 'contour-lines-layer';
const SKI_PISTES_LAYER_ID = 'ski-pistes-layer';
const SKI_DETAIL_LAYER_IDS = [
  'ski-boundary-line',
  'ski-backcountry-fill',
  'ski-backcountry-line',
  'ski-lit-piste-glow',
  'ski-snowpark-fill',
  'ski-snowpark-outline',
  'ski-station-building',
  'ski-station-icon',
] as const;
const RESORT_LAYER_ID = 'ski-resorts-circle';
const RESORT_LABEL_LAYER_ID = 'ski-resorts-label';
const PEAK_LAYER_ID = 'mountain-pois-circle';
const PEAK_LABEL_LAYER_ID = 'mountain-pois-label';

export interface ExploreWatchPin {
  lat: number;
  lon: number;
  name: string;
  color: string;
  ele?: number | null;
  updatedAtMs?: number;
}

interface ExplorePlannerPageProps {
  resorts: ResortCatalogItem[];
  onOpenResort: (resortId: string) => void;
  watchPin?: ExploreWatchPin | null;
}

interface RouteSnapshot {
  waypoints: PlannerWaypoint[];
  legs: RouteLeg[];
  dayConfigs: DayConfig[];
  title: string;
  notes: string;
  routePreference: RoutePreference;
  pacePct: number;
}

interface SelectedResortCard {
  resort: ResortCatalogItem;
  loc: ResortLocationMeta;
  weather: EcmwfForecast | null;
  loading: boolean;
}

function createArrowImage(): ImageData {
  const size = 24;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 4.2;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(7, 5);
  ctx.lineTo(17, 12);
  ctx.lineTo(7, 19);
  ctx.stroke();

  ctx.strokeStyle = '#0f2d4a';
  ctx.lineWidth = 2.1;
  ctx.beginPath();
  ctx.moveTo(7, 5);
  ctx.lineTo(17, 12);
  ctx.lineTo(7, 19);
  ctx.stroke();
  return ctx.getImageData(0, 0, size, size);
}

function buildRouteStyle(
  baseMapId: BaseMapId,
  showContours: boolean,
  showSkiPistes: boolean,
  options?: { maptilerKey?: string; forceEsriFallback?: boolean },
): maplibregl.StyleSpecification {
  const bm = BASE_MAPS[baseMapId];
  const isMapTilerBase = baseMapId === 'maptiler-sat' || baseMapId === 'maptiler-winter';
  const useMapTiler =
    isMapTilerBase &&
    Boolean(options?.maptilerKey) &&
    !options?.forceEsriFallback;
  const basemapSource: maplibregl.RasterSourceSpecification = useMapTiler
    ? {
        type: 'raster',
        tiles:
          baseMapId === 'maptiler-winter'
            ? buildMapTilerWinterTiles(options!.maptilerKey!)
            : buildMapTilerSatelliteTiles(options!.maptilerKey!),
        tileSize: baseMapId === 'maptiler-winter' ? 256 : 512,
        maxzoom: 22,
        attribution: MAPTILER_ATTRIBUTION,
      }
    : baseMapId === 'maptiler-sat'
      ? {
          type: 'raster',
          tiles: [...ESRI_WORLD_IMAGERY_SOURCE.tiles],
          tileSize: ESRI_WORLD_IMAGERY_SOURCE.tileSize,
          maxzoom: ESRI_WORLD_IMAGERY_SOURCE.maxzoom,
          attribution: ESRI_WORLD_IMAGERY_SOURCE.attribution,
        }
      : {
          type: 'raster',
          tiles: bm.tiles,
          tileSize: bm.tileSize,
          ...(bm.minzoom !== undefined ? { minzoom: bm.minzoom } : {}),
          maxzoom: bm.maxzoom,
          attribution: bm.attribution,
        };
  const isDarkBasemap = baseMapId === 'maptiler-sat';
  const sources: maplibregl.StyleSpecification['sources'] = {
    ...(bm.fallback
      ? {
          'basemap-fallback': {
            type: 'raster',
            tiles: bm.fallback.tiles,
            tileSize: bm.fallback.tileSize,
            maxzoom: bm.fallback.maxzoom,
            attribution: bm.fallback.attribution,
          },
        }
      : {}),
    basemap: basemapSource,
    terrainDem: {
      type: 'raster-dem',
      tiles: ['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'],
      encoding: 'terrarium',
      tileSize: 256,
      maxzoom: 15,
      attribution: 'Terrain: AWS Terrarium',
    },
    hillshadeDem: {
      type: 'raster-dem',
      tiles: ['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'],
      encoding: 'terrarium',
      tileSize: 256,
      maxzoom: 15,
    },
    contours: {
      type: 'raster',
      tiles: [`contour://{z}/{x}/{y}?theme=${isDarkBasemap ? 'dark' : 'light'}`],
      tileSize: 256,
      minzoom: 6,
      maxzoom: 15,
    },
    skiPistes: {
      type: 'raster',
      tiles: ['skipistes://{z}/{x}/{y}'],
      tileSize: 256,
      minzoom: 9,
      maxzoom: 18,
      attribution: '© OpenSnowMap.org',
    },
  };
  const layers: maplibregl.StyleSpecification['layers'] = [
    ...(bm.fallback
      ? [
          {
            id: 'basemap-fallback-layer',
            type: 'raster' as const,
            source: 'basemap-fallback',
          },
        ]
      : []),
    {
      id: 'basemap-layer',
      type: 'raster',
      source: 'basemap',
      paint:
        baseMapId === 'maptiler-sat'
          ? {
              'raster-fade-duration': 200,
              'raster-contrast': 0.04,
              'raster-saturation': 0.04,
            }
          : { 'raster-fade-duration': 200 },
    },
    {
      id: 'hillshade-layer',
      type: 'hillshade',
      source: 'hillshadeDem',
      paint: {
        'hillshade-exaggeration': 0.28,
        'hillshade-shadow-color': '#2b435a',
      },
    },
    {
      id: CONTOUR_LAYER_ID,
      type: 'raster',
      source: 'contours',
      layout: { visibility: showContours ? 'visible' : 'none' },
      paint: { 'raster-opacity': 0.92, 'raster-fade-duration': 150 },
    },
    {
      id: SKI_PISTES_LAYER_ID,
      type: 'raster',
      source: 'skiPistes',
      layout: { visibility: showSkiPistes ? 'visible' : 'none' },
      paint: { 'raster-opacity': 0.92, 'raster-fade-duration': 150 },
    },
  ];
  return {
    version: 8,
    glyphs: 'https://demotiles.maplibre.org/font/{fontstack}/{range}.pbf',
    sources,
    layers,
    sky: {
      'sky-color': '#88b8e6',
      'horizon-color': '#d8e6f3',
      'fog-color': '#d6e3ef',
      'fog-ground-blend':
        baseMapId === 'maptiler-sat' ? 0.42 : 0.55,
      'horizon-fog-blend': 0.85,
      'sky-horizon-blend': 0.65,
    },
    terrain: { source: 'terrainDem', exaggeration: 1.25 },
  };
}

function makeUid(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function GoogleLayersIcon({ size = 22 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      focusable="false"
      style={{ display: 'block', flexShrink: 0 }}
    >
      <path d="M11.99 18.54l-7.37-5.73L3 14.07l9 7 9-7-1.63-1.27zM12 16l7.36-5.73L21 9l-9-7-9 7 1.63 1.27L12 16zm0-11.47L17.74 9 12 13.47 6.26 9 12 4.53z" />
    </svg>
  );
}

function CompassNeedleIcon({ bearing, size = 24 }: { bearing: number; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
      style={{ display: 'block', flexShrink: 0 }}
    >
      <circle cx="12" cy="12" r="10.25" fill="none" stroke="rgba(24, 51, 75, 0.22)" strokeWidth="1.2" />
      <g transform={`rotate(${-bearing} 12 12)`}>
        <polygon points="12,3 8.5,12 12,12" fill="#ea4335" />
        <polygon points="12,3 15.5,12 12,12" fill="#c5221f" />
        <polygon points="12,21 8.5,12 12,12" fill="#cbd5e1" />
        <polygon points="12,21 15.5,12 12,12" fill="#64748b" />
        <circle cx="12" cy="12" r="1.6" fill="#ffffff" stroke="#475569" strokeWidth="0.7" />
      </g>
    </svg>
  );
}

function ContourIcon({ size = 22 }: { size?: number }) {
  return (
    <MountainSnow
      size={size}
      strokeWidth={1.8}
      aria-hidden="true"
      focusable="false"
      style={{ display: 'block', flexShrink: 0 }}
    />
  );
}

export function ExplorePlannerPage({
  resorts,
  onOpenResort,
  watchPin = null,
}: ExplorePlannerPageProps) {
  const locale = useLocale();
  const appMsg = useMessages<AppMessages>('app');
  const msg = useMessages<PlannerMessages>('planner');
  const resort3dMsg = useMessages<Resort3dMessages>('resort3d');
  const format = useFormat();
  const embedMode = isAndroidEmbedMode();
  const isMobile = useSyncExternalStore(
    subscribeMobileQuery,
    getMobileSnapshot,
    getServerMobileSnapshot,
  );

  // Route state (initialized from local draft if available)
  const initialDraft = useMemo(() => loadDraftRoute(), []);
  const [routeId, setRouteId] = useState<string>(() => initialDraft?.id ?? makeUid('route'));
  const [routeTitle, setRouteTitle] = useState<string>(
    () => initialDraft?.title ?? msg.untitledRoute,
  );
  const [routeNotes, setRouteNotes] = useState<string>(
    () => initialDraft?.notes ?? '',
  );
  const [routePreference, setRoutePreference] = useState<RoutePreference>(
    () => initialDraft?.routePreference ?? 'default',
  );
  const [pacePct, setPacePct] = useState<number>(() => initialDraft?.pacePct ?? 100);
  const [dayConfigs, setDayConfigs] = useState<DayConfig[]>(() =>
    initialDraft?.dayConfigs?.length
      ? initialDraft.dayConfigs
      : [{ date: getDefaultJstDateString(1), startTime: '06:00' }],
  );
  const [waypoints, setWaypoints] = useState<PlannerWaypoint[]>(
    () => initialDraft?.waypoints ?? [],
  );
  const [legs, setLegs] = useState<RouteLeg[]>(() => initialDraft?.legs ?? []);
  const [undoStack, setUndoStack] = useState<RouteSnapshot[]>([]);

  // Interaction & UI state (default collapsed on compact mobile / Android embed for ~75-80% map viewport)
  const isCompactViewport =
    typeof window !== 'undefined' && (embedMode || window.innerWidth <= 960);
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(() => !isCompactViewport);
  const [leftTab, setLeftTab] = useState<ExploreLeftTab>('plan');
  const [mobileSheet, setMobileSheet] = useState<ExploreMobileSheet>(() =>
    embedMode || (typeof window !== 'undefined' && window.innerWidth <= 760)
      ? 'fold'
      : 'summary',
  );
  const [addOnClick, setAddOnClick] = useState<boolean>(false);
  const [routingMode, setRoutingMode] = useState<RoutingMode>('trail');
  const [routingCount, setRoutingCount] = useState<number>(0);
  const [dockTab, setDockTab] = useState<'elevation' | 'weather'>('elevation');
  const [dockOpen, setDockOpen] = useState<boolean>(() => !isCompactViewport);
  const [toast, setToast] = useState<string | null>(null);

  // Relive 3D flight replay state (MapLibre global engine + §9 multi-user)
  const [reliveRawTracks, setReliveRawTracks] = useState<
    Array<{
      id: string;
      name: string;
      color: string;
      isSelf: boolean;
      activityMode: 'ski' | 'hike';
      points: RawTrackPoint[];
      summary?: ReliveTrackSummary;
      turnsEstimated?: boolean;
    }>
  >([]);
  const [reliveOpen, setReliveOpen] = useState<boolean>(false);
  const [relivePlaying, setRelivePlaying] = useState<boolean>(false);
  const [reliveElapsedSec, setReliveElapsedSec] = useState<number>(0);
  const [reliveTargetDurationSec, setReliveTargetDurationSec] = useState<number | null>(30);
  const [relivePlaybackRate, setRelivePlaybackRate] = useState<number>(2);
  const [reliveColorMode, setReliveColorMode] = useState<ReliveColorMode>('speed');
  const [reliveSkipLifts, setReliveSkipLifts] = useState<boolean>(false);
  const [relivePrivacyMaskM, setRelivePrivacyMaskM] = useState<number>(0);
  const [reliveFocusMode, setReliveFocusMode] = useState<ReliveFocusMode>('self');
  const [reliveFocusParticipantId, setReliveFocusParticipantId] = useState<string | undefined>();
  const [reliveSample, setReliveSample] = useState<ReliveFrameSample | null>(null);
  const [reliveExporting, setReliveExporting] = useState<boolean>(false);
  const [reliveExportProgress, setReliveExportProgress] = useState<number>(0);
  const [reliveExportAspect, setReliveExportAspect] = useState<ReliveAspectRatio>('9:16');
  const [reliveIncludeGpx, setReliveIncludeGpx] = useState<boolean>(true);
  const [reliveCamOffsets, setReliveCamOffsets] = useState<ReliveCameraOffsets>({ ...DEFAULT_CAMERA_OFFSETS });
  const reliveCamOffsetsRef = useRef<ReliveCameraOffsets>(reliveCamOffsets);
  reliveCamOffsetsRef.current = reliveCamOffsets;
  const [reliveCinematicCamera, setReliveCinematicCamera] = useState<boolean>(true);
  const reliveCinematicCameraRef = useRef<boolean>(reliveCinematicCamera);
  reliveCinematicCameraRef.current = reliveCinematicCamera;
  const [reliveMediaDisplayMode, setReliveMediaDisplayMode] = useState<ReliveMediaDisplayMode>(
    DEFAULT_MEDIA_DISPLAY_MODE,
  );
  const reliveMediaDisplayModeRef = useRef<ReliveMediaDisplayMode>(reliveMediaDisplayMode);
  reliveMediaDisplayModeRef.current = reliveMediaDisplayMode;
  const reliveMediaItemsRef = useRef<ReliveMediaItem[]>([]);
  const [reliveProjectedPins, setReliveProjectedPins] = useState<ProjectedMediaPin[]>([]);
  const relivePlayingRef = useRef<boolean>(relivePlaying);
  relivePlayingRef.current = relivePlaying;
  const reliveExportAbortRef = useRef<AbortController | null>(null);
  const reliveCamRef = useRef<MapLibreCameraState | null>(null);
  const reliveRafRef = useRef<number | null>(null);
  const reliveElapsedRef = useRef<number>(0);
  const reliveLastMsRef = useRef<number>(0);
  const reliveSavedViewRef = useRef<{
    center: [number, number];
    zoom: number;
    pitch: number;
    bearing: number;
    was3d: boolean;
  } | null>(null);

  // Map layer & control state
  const [baseMap, setBaseMap] = useState<BaseMapId>('osm');
  const [userMapTilerKey, setUserMapTilerKeyState] = useState<string>(() => getUserMapTilerKey());
  const [maptilerKeyDraft, setMaptilerKeyDraft] = useState<string>(() => getUserMapTilerKey());
  const [maptilerFallback, setMaptilerFallback] = useState<boolean>(false);
  const resolvedMapTiler = useMemo(
    () => resolveMapTilerKey({ embedMode }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [embedMode, userMapTilerKey],
  );
  const isMapTilerActive =
    (baseMap === 'maptiler-sat' || baseMap === 'maptiler-winter') &&
    Boolean(resolvedMapTiler.key) &&
    !maptilerFallback;
  const [is3d, setIs3d] = useState<boolean>(false);
  const [bearing, setBearing] = useState<number>(0);
  const [layerPopoverOpen, setLayerPopoverOpen] = useState<boolean>(false);
  const [showContours, setShowContours] = useState<boolean>(false);
  const [showSkiPistes, setShowSkiPistes] = useState<boolean>(true);
  const [skiOverlayGeoJson, setSkiOverlayGeoJson] =
    useState<GeoJSON.FeatureCollection>(EMPTY_SKI_OVERLAY_GEOJSON);
  const [showResorts, setShowResorts] = useState<boolean>(true);
  const [showPeaks, setShowPeaks] = useState<boolean>(true);
  const seasonHeatmap = useSeasonHeatmap({
    resortId: 'explore',
    resortName: msg.controls.showSeasonHeatmap,
    viewer: null,
    ready: false,
    allResorts: true,
  });
  const showSeasonHeatmap = seasonHeatmap.enabled;
  const setShowSeasonHeatmap = seasonHeatmap.setEnabled;
  const [overpassPois, setOverpassPois] = useState<MountainPoi[]>([]);
  const [loadingPois, setLoadingPois] = useState<boolean>(false);
  const [mapReady, setMapReady] = useState<boolean>(false);
  const [styleSeq, setStyleSeq] = useState<number>(0);

  // Selection popups
  const [selectedResort, setSelectedResort] = useState<SelectedResortCard | null>(null);
  const [selectedPoi, setSelectedPoi] = useState<MountainPoi | null>(null);

  // Search state
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [searchResults, setSearchResults] = useState<PlaceSearchResult[]>([]);
  const [searchOpen, setSearchOpen] = useState<boolean>(false);

  // Saved routes modal & settings
  const [modalOpen, setModalOpen] = useState<boolean>(false);
  const [savedRoutes, setSavedRoutes] = useState<SavedRoute[]>(() => listSavedRoutes());
  const [orsApiKey, setOrsApiKey] = useState<string>(() => loadOrsApiKey());
  const [orsKeyInput, setOrsKeyInput] = useState<string>(() => loadOrsApiKey());

  // Bridge / GPS state
  const [bridgeState, setBridgeState] = useState<BridgeState>(() =>
    ensureSkiResortBridge().getState(),
  );
  const [gpsState, setGpsState] = useState<'idle' | 'locating' | 'active'>('idle');
  const gpsWatchIdRef = useRef<number | null>(null);
  const watchPinMarkerRef = useRef<maplibregl.Marker | null>(null);
  const watchPinAutoFocusedRef = useRef(false);
  const gpsCenteredRef = useRef(false);

  // Refs for MapLibre & async guards
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const wpMarkersRef = useRef<maplibregl.Marker[]>([]);
  const userMarkerRef = useRef<maplibregl.Marker | null>(null);
  const userBeamRef = useRef<HTMLDivElement | null>(null);
  const hoverMarkerRef = useRef<maplibregl.Marker | null>(null);
  const teammateMarkersRef = useRef<maplibregl.Marker[]>([]);
  const replayMarkerRef = useRef<maplibregl.Marker | null>(null);
  const navTargetMarkerRef = useRef<maplibregl.Marker | null>(null);
  const lastNavRouteIdRef = useRef<string | null>(null);
  const replayRafRef = useRef<number | null>(null);
  const replayStateRef = useRef<{ playing: boolean; cursorMs: number; rate: number; lastFrameMs: number }>({
    playing: false,
    cursorMs: 0,
    rate: 1,
    lastFrameMs: 0,
  });
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const mountedRef = useRef<boolean>(true);
  const legAbortMapRef = useRef<Map<string, AbortController>>(new Map());
  const undoStackRef = useRef<RouteSnapshot[]>(undoStack);
  undoStackRef.current = undoStack;
  const is3dRef = useRef<boolean>(is3d);
  is3dRef.current = is3d;
  const baseMapRef = useRef<BaseMapId>(baseMap);
  baseMapRef.current = baseMap;
  const maptilerFallbackRef = useRef<boolean>(maptilerFallback);
  maptilerFallbackRef.current = maptilerFallback;

  // Latest-state refs for MapLibre event handlers
  const waypointsRef = useRef(waypoints);
  const legsRef = useRef(legs);
  const dayConfigsRef = useRef(dayConfigs);
  const titleRef = useRef(routeTitle);
  const notesRef = useRef(routeNotes);
  const routePreferenceRef = useRef(routePreference);
  const prefRerouteGenRef = useRef(0);
  const paceRef = useRef(pacePct);
  const addOnClickRef = useRef(addOnClick);
  const routingModeRef = useRef(routingMode);
  const orsKeyRef = useRef(orsApiKey);
  const msgRef = useRef(msg);
  const overpassPoisRef = useRef(overpassPois);

  waypointsRef.current = waypoints;
  legsRef.current = legs;
  dayConfigsRef.current = dayConfigs;
  titleRef.current = routeTitle;
  notesRef.current = routeNotes;
  routePreferenceRef.current = routePreference;
  paceRef.current = pacePct;
  addOnClickRef.current = addOnClick;
  routingModeRef.current = routingMode;
  orsKeyRef.current = orsApiKey;
  msgRef.current = msg;
  overpassPoisRef.current = overpassPois;

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    map.getCanvas().style.cursor = addOnClick ? 'crosshair' : 'default';
  }, [addOnClick, mapReady]);

  const showToast = useCallback((text: string) => {
    setToast(text);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2600);
  }, []);

  // Computed multi-day schedule & summary stats
  const days = useMemo(
    () => computeMultiDaySchedule(waypoints, legs, pacePct, dayConfigs),
    [waypoints, legs, pacePct, dayConfigs],
  );
  const summary = useMemo(() => buildSummaryStats(days), [days]);
  const hasFallbackLeg = useMemo(() => legs.some((l) => Boolean(l?.fallbackFromTrail)), [legs]);

  // Keep dayConfigs array synced when overnight markers change
  useEffect(() => {
    const needed = Math.max(1, days.length);
    if (dayConfigs.length < needed) {
      setDayConfigs((prev) => ensureDayConfigs(needed, prev));
    }
  }, [days.length, dayConfigs.length]);

  const reliveParticipants = useMemo<ReliveParticipantTrack[]>(
    () =>
      reliveRawTracks.map((rt) =>
        processReliveTrack(rt.points, {
          id: rt.id,
          name: rt.name,
          color: rt.color,
          isSelf: rt.isSelf,
          activityMode: rt.activityMode,
          privacyMaskMeters: relivePrivacyMaskM,
          summary: rt.summary,
          turnsEstimated: rt.turnsEstimated,
        }),
      ),
    [reliveRawTracks, relivePrivacyMaskM],
  );

  const reliveEngineDecision = useMemo(() => {
    const primary = reliveParticipants.find((p) => p.isSelf) ?? reliveParticipants[0];
    if (!primary) return { engine: 'maplibre' as const, coverage: 0 };
    return detectReliveEngine(primary.points, resortLocations);
  }, [reliveParticipants]);

  const reliveTimeline = useMemo(
    () =>
      buildReliveTimeline(reliveParticipants, {
        targetDurationSec: reliveTargetDurationSec,
        playbackRate: relivePlaybackRate,
        skipLifts: reliveSkipLifts,
      }),
    [reliveParticipants, reliveTargetDurationSec, relivePlaybackRate, reliveSkipLifts],
  );

  const clearReliveLayers = useCallback((map: maplibregl.Map | null) => {
    if (!map) return;
    for (const id of [
      'relive-cursor-label',
      'relive-cursor-circle',
      'relive-lift-line',
      'relive-trail-line',
      'relive-trail-casing',
    ]) {
      if (map.getLayer(id)) map.removeLayer(id);
    }
    for (const sid of ['relive-cursor-src', 'relive-lift-src', 'relive-trail-src']) {
      if (map.getSource(sid)) map.removeSource(sid);
    }
  }, []);

  const setStaticRouteVisibility = useCallback((map: maplibregl.Map | null, visible: boolean) => {
    const vis = visible ? 'visible' : 'none';
    if (map) {
      for (const id of ['route-casing', 'route-line-trail', 'route-line-straight', 'route-arrows']) {
        if (map.getLayer(id)) {
          map.setLayoutProperty(id, 'visibility', vis);
        }
      }
    }
    for (const m of wpMarkersRef.current) {
      m.getElement().style.display = visible ? '' : 'none';
    }
  }, []);

  const reliveStaticSegmentsByParticipant = useMemo(() => {
    const multi = reliveParticipants.length > 1;
    const map = new Map<
      string,
      { track: ReliveParticipantTrack; segments: GeoJSON.Feature<GeoJSON.LineString>[] }
    >();
    for (const track of reliveParticipants) {
      const segments: GeoJSON.Feature<GeoJSON.LineString>[] = [];
      for (let i = 1; i < track.points.length; i++) {
        const a = track.points[i - 1];
        const b = track.points[i];
        segments.push({
          type: 'Feature',
          properties: {
            color: multi
              ? track.color
              : reliveColorMode === 'slope'
                ? slopeToColor(b.slopeDeg)
                : speedToColor(b.speedKmh),
          },
          geometry: {
            type: 'LineString',
            coordinates: [
              [a.lon, a.lat],
              [b.lon, b.lat],
            ],
          },
        });
      }
      map.set(track.id, { track, segments });
    }
    return map;
  }, [reliveParticipants, reliveColorMode]);

  const syncReliveMapLayers = useCallback(
    (map: maplibregl.Map, sample: ReliveFrameSample) => {
      const trailFeatures: GeoJSON.Feature[] = [];
      const liftFeatures: GeoJSON.Feature[] = [];
      const cursorFeatures: GeoJSON.Feature[] = [];
      const multi = sample.participants.length > 1;

      for (const ps of sample.participants) {
        const entry = reliveStaticSegmentsByParticipant.get(ps.id);
        if (!entry || entry.track.points.length < 2) continue;
        const { track, segments } = entry;
        const maxDiscreteIdx = Math.min(track.points.length - 1, Math.max(0, ps.pointIndex));
        for (let i = 0; i < maxDiscreteIdx; i++) {
          trailFeatures.push(segments[i]);
        }
        // Continuous interpolated tip segment ending at exact cursor position (no overshoot/flicker)
        const anchorPt = track.points[maxDiscreteIdx];
        if (
          Math.abs(ps.point.lon - anchorPt.lon) > 1e-7 ||
          Math.abs(ps.point.lat - anchorPt.lat) > 1e-7
        ) {
          const tipFeat: GeoJSON.Feature<GeoJSON.LineString> = {
            type: 'Feature',
            properties: {
              color: multi
                ? ps.color
                : reliveColorMode === 'slope'
                  ? slopeToColor(ps.point.slopeDeg)
                  : speedToColor(ps.point.speedKmh),
            },
            geometry: {
              type: 'LineString',
              coordinates: [
                [anchorPt.lon, anchorPt.lat],
                [ps.point.lon, ps.point.lat],
              ],
            },
          };
          trailFeatures.push(tipFeat);
        }
        cursorFeatures.push({
          type: 'Feature',
          properties: { name: multi ? ps.name : '', color: ps.color },
          geometry: {
            type: 'Point',
            coordinates: [ps.point.lon, ps.point.lat],
          },
        });
      }

      const trailGeo: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: trailFeatures };
      const liftGeo: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: liftFeatures };
      const cursorGeo: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: cursorFeatures };

      if (!map.getSource('relive-trail-src')) {
        map.addSource('relive-trail-src', { type: 'geojson', data: trailGeo });
        map.addLayer({
          id: 'relive-trail-casing',
          type: 'line',
          source: 'relive-trail-src',
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: { 'line-color': '#ffffff', 'line-width': 12, 'line-opacity': 0.88 },
        });
        map.addLayer({
          id: 'relive-trail-line',
          type: 'line',
          source: 'relive-trail-src',
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: { 'line-color': ['get', 'color'], 'line-width': 8, 'line-opacity': 0.98 },
        });
      } else {
        (map.getSource('relive-trail-src') as maplibregl.GeoJSONSource).setData(trailGeo);
      }

      if (!map.getSource('relive-lift-src')) {
        map.addSource('relive-lift-src', { type: 'geojson', data: liftGeo });
        map.addLayer({
          id: 'relive-lift-line',
          type: 'line',
          source: 'relive-lift-src',
          paint: {
            'line-color': '#94a3b8',
            'line-width': 3,
            'line-dasharray': [2, 2],
            'line-opacity': 0.72,
          },
        });
      } else {
        (map.getSource('relive-lift-src') as maplibregl.GeoJSONSource).setData(liftGeo);
      }

      if (!map.getSource('relive-cursor-src')) {
        map.addSource('relive-cursor-src', { type: 'geojson', data: cursorGeo });
        map.addLayer({
          id: 'relive-cursor-circle',
          type: 'circle',
          source: 'relive-cursor-src',
          paint: {
            'circle-radius': 7,
            'circle-color': ['get', 'color'],
            'circle-stroke-color': '#ffffff',
            'circle-stroke-width': 2.5,
          },
        });
        map.addLayer({
          id: 'relive-cursor-label',
          type: 'symbol',
          source: 'relive-cursor-src',
          layout: {
            'text-field': ['get', 'name'],
            'text-size': 11,
            'text-offset': [0, -1.5],
          },
          paint: {
            'text-color': '#ffffff',
            'text-halo-color': '#0f172a',
            'text-halo-width': 1.5,
          },
        });
      } else {
        (map.getSource('relive-cursor-src') as maplibregl.GeoJSONSource).setData(cursorGeo);
      }
    },
    [reliveStaticSegmentsByParticipant, reliveColorMode],
  );

  const closeRelive = useCallback(() => {
    setRelivePlaying(false);
    setReliveOpen(false);
    if (reliveRafRef.current !== null) {
      cancelAnimationFrame(reliveRafRef.current);
      reliveRafRef.current = null;
    }
    const map = mapRef.current;
    clearReliveLayers(map);
    setStaticRouteVisibility(map, true);
    const saved = reliveSavedViewRef.current;
    if (map && saved) {
      if (!saved.was3d) {
        try {
          map.setTerrain(null);
        } catch {
          // ignore
        }
        setIs3d(false);
      }
      map.easeTo({
        center: saved.center,
        zoom: saved.zoom,
        pitch: saved.pitch,
        bearing: saved.bearing,
        duration: 450,
      });
    }
    reliveSavedViewRef.current = null;
    reliveCamRef.current = null;
    setReliveCamOffsets({ ...DEFAULT_CAMERA_OFFSETS });
    setReliveSample(null);
    if (embedMode) {
      try {
        window.AndroidHost?.onCloseReplay?.();
      } catch {
        // Ignore outside Android WebView
      }
    }
  }, [clearReliveLayers, embedMode]);

  const startReliveWithTracks = useCallback(
    (
      tracks: Array<{
        id: string;
        name: string;
        color: string;
        isSelf: boolean;
        activityMode: 'ski' | 'hike';
        points: RawTrackPoint[];
        summary?: ReliveTrackSummary;
        turnsEstimated?: boolean;
      }>,
    ) => {
      const map = mapRef.current;
      if (!map || tracks.length === 0) return;
      const c = map.getCenter();
      reliveSavedViewRef.current = {
        center: [c.lng, c.lat],
        zoom: map.getZoom(),
        pitch: map.getPitch(),
        bearing: map.getBearing(),
        was3d: is3dRef.current,
      };
      if (!is3dRef.current) {
        try {
          map.setTerrain({ source: 'terrainDem', exaggeration: 1.25 });
          setIs3d(true);
        } catch {
          // ignore
        }
      }
      setReliveRawTracks(tracks);
      setStaticRouteVisibility(map, false);
      reliveElapsedRef.current = 0;
      setReliveElapsedSec(0);
      reliveCamRef.current = null;
      setReliveOpen(true);
      setRelivePlaying(true);
    },
    [],
  );

  const handleOpenReliveFromPlanner = useCallback(() => {
    // 1. Prefer Android multi-replay if present (§9)
    if (bridgeState.multiReplay?.participants?.length) {
      const multi = bridgeState.multiReplay.participants
        .filter((p) => p.points.length >= 2)
        .map((p, idx) => ({
          id: p.id || `p${idx}`,
          name: p.name || `Rider ${idx + 1}`,
          color: p.color || DAY_COLORS[idx % DAY_COLORS.length],
          isSelf: idx === 0,
          activityMode: 'ski' as const,
          points: p.points.map(([epochMs, lat, lon]) => ({
            lat,
            lon,
            ele: 0,
            timeMs: epochMs,
          })),
        }));
      if (multi.length > 0) {
        startReliveWithTracks(multi);
        return;
      }
    }
    // 2. Otherwise use Android single replay track (§4)
    if (bridgeState.replayTrack?.points?.length && bridgeState.replayTrack.points.length >= 2) {
      startReliveWithTracks([
        {
          id: 'self',
          name: bridgeState.replayTrack.resortSlugs?.[0] || 'Replay',
          color: '#f97316',
          isSelf: true,
          activityMode: bridgeState.replayTrack.resortSlugs?.length ? 'ski' : 'hike',
          points: bridgeState.replayTrack.points.map(([epochMs, lat, lon]) => ({
            lat,
            lon,
            ele: 0,
            timeMs: epochMs,
          })),
          summary: bridgeState.replayTrack.summary,
          turnsEstimated: bridgeState.replayTrack.turnsEstimated,
        },
      ]);
      return;
    }
    // 3. Otherwise use current planned route points
    const flatPts = days.flatMap((d) => d.points);
    if (flatPts.length >= 2) {
      startReliveWithTracks([
        {
          id: 'self',
          name: routeTitle.trim() || msg.untitledRoute,
          color: '#f97316',
          isSelf: true,
          activityMode: 'hike',
          points: flatPts.map((pt) => ({
            lat: pt.lat,
            lon: pt.lon,
            ele: pt.ele,
            timeMs: pt.etaMs,
          })),
        },
      ]);
      return;
    }
    // 4. Fallback to waypoints
    if (waypoints.length >= 2) {
      const baseMs = Date.UTC(2026, 1, 1, 9, 0, 0);
      startReliveWithTracks([
        {
          id: 'self',
          name: routeTitle.trim() || msg.untitledRoute,
          color: '#f97316',
          isSelf: true,
          activityMode: 'hike',
          points: waypoints.map((wp, i) => ({
            lat: wp.lat,
            lon: wp.lon,
            ele: wp.ele,
            timeMs: baseMs + i * 15000,
          })),
        },
      ]);
    }
  }, [
    bridgeState.multiReplay,
    bridgeState.replayTrack,
    days,
    waypoints,
    routeTitle,
    msg.untitledRoute,
    startReliveWithTracks,
  ]);

  const handleImportReliveGpx = useCallback(
    async (file: File) => {
      try {
        const text = await file.text();
        const parsed = parseGpxToRawTrack(text);
        if (parsed.points.length < 2) {
          showToast(format(msg.modal.gpxImportError, { msg: 'Need >= 2 points' }));
          return;
        }
        startReliveWithTracks([
          {
            id: 'self',
            name: parsed.title || file.name.replace(/\.gpx$/i, ''),
            color: '#f97316',
            isSelf: true,
            activityMode: 'ski',
            points: parsed.points,
          },
        ]);
      } catch (err) {
        const m = err instanceof Error ? err.message : String(err);
        showToast(format(msg.modal.gpxImportError, { msg: m }));
      }
    },
    [msg.modal.gpxImportError, showToast, startReliveWithTracks],
  );

  const computeMapLibreProjectedPins = useCallback(
    (
      map: maplibregl.Map,
      items: ReadonlyArray<ReliveMediaItem>,
      timeline: typeof reliveTimeline,
      active: ActiveMediaOverlay | null,
    ): ProjectedMediaPin[] => {
      if (items.length === 0) return [];
      const container = map.getContainer();
      const w = container.clientWidth || 1;
      const h = container.clientHeight || 1;
      const primaryTrack =
        timeline.participants.find((p) => p.isSelf) ?? timeline.participants[0];
      return items.map((item) => {
        const coords = resolveMediaAnchorCoords(item, primaryTrack);
        if (!coords) {
          return {
            item,
            baseX: 0.5,
            baseY: 0.5,
            depth: 1,
            visible: false,
            isActive: active?.item.id === item.id,
            activeProgress01: active?.item.id === item.id ? active.progress01 : 0,
          };
        }
        const pt = map.project([coords.lon, coords.lat]);
        const baseX = pt.x / w;
        const baseY = pt.y / h;
        const visible = baseX >= -0.1 && baseX <= 1.1 && baseY >= -0.1 && baseY <= 1.15;
        return {
          item,
          baseX,
          baseY,
          depth: 1 - baseY, // lower on screen = closer to camera
          visible,
          isActive: active?.item.id === item.id,
          activeProgress01: active?.item.id === item.id ? active.progress01 : 0,
        };
      });
    },
    [],
  );

  // Render initial Relive frame when tracks/settings change
  useEffect(() => {
    if (!reliveOpen || !mapReady || reliveParticipants.length === 0) return;
    const map = mapRef.current;
    if (!map) return;
    const s = sampleReliveTimeline(reliveTimeline, reliveElapsedRef.current);
    if (!s) return;
    const active = findActiveMediaAt(
      reliveMediaItemsRef.current,
      reliveTimeline,
      reliveElapsedRef.current,
    );
    const mediaFocusWeight = computeMediaFocusWeight(active, reliveMediaDisplayModeRef.current);
    const cam = computeMapLibreCameraState(s, reliveTimeline.bounds, reliveCamRef.current, 0.016, {
      focusMode: reliveFocusMode,
      focusParticipantId: reliveFocusParticipantId,
      offsets: reliveCamOffsetsRef.current,
      cinematic: reliveCinematicCameraRef.current,
      mediaFocusWeight,
      snapPosition: !relivePlayingRef.current,
    });
    reliveCamRef.current = cam;
    syncReliveMapLayers(map, s);
    map.jumpTo({ center: cam.center, zoom: cam.zoom, pitch: cam.pitch, bearing: cam.bearing });
    setReliveSample(s);
    if (reliveMediaDisplayModeRef.current === 'spatial') {
      setReliveProjectedPins(
        computeMapLibreProjectedPins(map, reliveMediaItemsRef.current, reliveTimeline, active),
      );
    } else {
      setReliveProjectedPins([]);
    }
  }, [
    reliveOpen,
    mapReady,
    reliveParticipants,
    reliveTimeline,
    reliveFocusMode,
    reliveFocusParticipantId,
    reliveCamOffsets,
    reliveCinematicCamera,
    reliveMediaDisplayMode,
    computeMapLibreProjectedPins,
    syncReliveMapLayers,
  ]);

  // Animation loop for MapLibre Relive flythrough
  useEffect(() => {
    if (!reliveOpen || !relivePlaying || !mapReady) {
      if (reliveRafRef.current !== null) {
        cancelAnimationFrame(reliveRafRef.current);
        reliveRafRef.current = null;
      }
      return;
    }
    const map = mapRef.current;
    if (!map) return;
    reliveLastMsRef.current = performance.now();
    const tick = (now: number) => {
      const dtSec = Math.min(0.1, Math.max(0.001, (now - reliveLastMsRef.current) / 1000));
      reliveLastMsRef.current = now;
      const prevActive = findActiveMediaAt(
        reliveMediaItemsRef.current,
        reliveTimeline,
        reliveElapsedRef.current,
      );
      const prevFocus = computeMediaFocusWeight(prevActive, reliveMediaDisplayModeRef.current);
      const cineSlow =
        reliveMediaDisplayModeRef.current === 'cinematic' && prevFocus > 0.1
          ? 1 - 0.38 * prevFocus
          : 1;
      const nextElapsed = Math.min(
        reliveTimeline.totalVideoSec,
        reliveElapsedRef.current + dtSec * cineSlow,
      );
      reliveElapsedRef.current = nextElapsed;
      setReliveElapsedSec(nextElapsed);
      const s = sampleReliveTimeline(reliveTimeline, nextElapsed);
      if (s) {
        const active = findActiveMediaAt(reliveMediaItemsRef.current, reliveTimeline, nextElapsed);
        const mediaFocusWeight = computeMediaFocusWeight(active, reliveMediaDisplayModeRef.current);
        const cam = computeMapLibreCameraState(s, reliveTimeline.bounds, reliveCamRef.current, dtSec, {
          focusMode: reliveFocusMode,
          focusParticipantId: reliveFocusParticipantId,
          offsets: reliveCamOffsetsRef.current,
          cinematic: reliveCinematicCameraRef.current,
          mediaFocusWeight,
        });
        reliveCamRef.current = cam;
        syncReliveMapLayers(map, s);
        map.jumpTo({ center: cam.center, zoom: cam.zoom, pitch: cam.pitch, bearing: cam.bearing });
        setReliveSample(s);
        if (reliveMediaDisplayModeRef.current === 'spatial') {
          setReliveProjectedPins(
            computeMapLibreProjectedPins(map, reliveMediaItemsRef.current, reliveTimeline, active),
          );
        }
      }
      if (nextElapsed >= reliveTimeline.totalVideoSec) {
        setRelivePlaying(false);
        reliveRafRef.current = null;
      } else {
        reliveRafRef.current = requestAnimationFrame(tick);
      }
    };
    reliveRafRef.current = requestAnimationFrame(tick);
    return () => {
      if (reliveRafRef.current !== null) {
        cancelAnimationFrame(reliveRafRef.current);
        reliveRafRef.current = null;
      }
    };
  }, [
    reliveOpen,
    relivePlaying,
    mapReady,
    reliveTimeline,
    reliveFocusMode,
    reliveFocusParticipantId,
    computeMapLibreProjectedPins,
    syncReliveMapLayers,
  ]);

  const handleSeekRelive = useCallback(
    (sec: number) => {
      const clamped = Math.max(0, Math.min(reliveTimeline.totalVideoSec, sec));
      reliveElapsedRef.current = clamped;
      setReliveElapsedSec(clamped);
      const map = mapRef.current;
      const s = sampleReliveTimeline(reliveTimeline, clamped);
      if (map && s) {
        const active = findActiveMediaAt(reliveMediaItemsRef.current, reliveTimeline, clamped);
        const mediaFocusWeight = computeMediaFocusWeight(active, reliveMediaDisplayModeRef.current);
        const cam = computeMapLibreCameraState(s, reliveTimeline.bounds, reliveCamRef.current, 0.05, {
          focusMode: reliveFocusMode,
          focusParticipantId: reliveFocusParticipantId,
          offsets: reliveCamOffsetsRef.current,
          cinematic: reliveCinematicCameraRef.current,
          mediaFocusWeight,
        });
        reliveCamRef.current = cam;
        syncReliveMapLayers(map, s);
        map.jumpTo({ center: cam.center, zoom: cam.zoom, pitch: cam.pitch, bearing: cam.bearing });
        setReliveSample(s);
        if (reliveMediaDisplayModeRef.current === 'spatial') {
          setReliveProjectedPins(
            computeMapLibreProjectedPins(map, reliveMediaItemsRef.current, reliveTimeline, active),
          );
        }
      }
    },
    [
      reliveTimeline,
      reliveFocusMode,
      reliveFocusParticipantId,
      computeMapLibreProjectedPins,
      syncReliveMapLayers,
    ],
  );

  const handleSeekReliveMediaItem = useCallback(
    (item: ReliveMediaItem) => {
      const clampedProg = Math.max(0.02, Math.min(0.98, item.anchorProgress));
      handleSeekRelive(reliveTimeline.introSec + clampedProg * reliveTimeline.followSec + 0.05);
    },
    [handleSeekRelive, reliveTimeline.followSec, reliveTimeline.introSec],
  );

  const handleResetReliveCamera = useCallback(() => {
    const resetOffsets = { ...DEFAULT_CAMERA_OFFSETS };
    reliveCamOffsetsRef.current = resetOffsets;
    reliveCamRef.current = null;
    setReliveCamOffsets(resetOffsets);
    const map = mapRef.current;
    const s = sampleReliveTimeline(reliveTimeline, reliveElapsedRef.current);
    if (!map || !s) return;
    const active = findActiveMediaAt(
      reliveMediaItemsRef.current,
      reliveTimeline,
      reliveElapsedRef.current,
    );
    const mediaFocusWeight = computeMediaFocusWeight(active, reliveMediaDisplayModeRef.current);
    const cam = computeMapLibreCameraState(s, reliveTimeline.bounds, null, 0.016, {
      focusMode: reliveFocusMode,
      focusParticipantId: reliveFocusParticipantId,
      offsets: resetOffsets,
      cinematic: reliveCinematicCameraRef.current,
      mediaFocusWeight,
      snapPosition: true,
    });
    reliveCamRef.current = cam;
    syncReliveMapLayers(map, s);
    map.jumpTo({ center: cam.center, zoom: cam.zoom, pitch: cam.pitch, bearing: cam.bearing });
    setReliveSample(s);
    if (reliveMediaDisplayModeRef.current === 'spatial') {
      setReliveProjectedPins(
        computeMapLibreProjectedPins(map, reliveMediaItemsRef.current, reliveTimeline, active),
      );
    }
  }, [
    reliveTimeline,
    reliveFocusMode,
    reliveFocusParticipantId,
    computeMapLibreProjectedPins,
    syncReliveMapLayers,
  ]);

  const handleToggleRelivePlay = useCallback(() => {
    setRelivePlaying((p) => {
      if (!p && reliveElapsedRef.current >= reliveTimeline.totalVideoSec) {
        reliveElapsedRef.current = 0;
        setReliveElapsedSec(0);
        reliveCamRef.current = null;
      }
      return !p;
    });
  }, [reliveTimeline.totalVideoSec]);

  const handleReliveFocus = useCallback((mode: ReliveFocusMode, participantId?: string) => {
    setReliveFocusMode(mode);
    setReliveFocusParticipantId(participantId);
  }, []);

  const reliveMedia = useReliveMediaAndProjects({
    reliveOpen,
    timeline: reliveTimeline,
    elapsedSec: reliveElapsedSec,
    engineHint: reliveEngineDecision.engine,
    resortId: reliveEngineDecision.resortId,
    getTitle: () => routeTitle.trim() || msg.untitledRoute,
    getRawTracks: () => reliveRawTracks,
    getSettings: () => ({
      targetDurationSec: reliveTargetDurationSec,
      playbackRate: relivePlaybackRate,
      colorMode: reliveColorMode,
      skipLifts: reliveSkipLifts,
      privacyMaskMeters: relivePrivacyMaskM,
      focusMode: reliveFocusMode,
      focusParticipantId: reliveFocusParticipantId,
      mediaDisplayMode: reliveMediaDisplayMode,
    }),
    onLoadProjectData: (record: ReliveProjectRecord) => {
      setReliveRawTracks(record.rawTracks);
      setReliveTargetDurationSec(record.settings.targetDurationSec);
      setRelivePlaybackRate(record.settings.playbackRate);
      setReliveColorMode(record.settings.colorMode);
      setReliveSkipLifts(record.settings.skipLifts);
      setRelivePrivacyMaskM(record.settings.privacyMaskMeters);
      setReliveFocusMode(record.settings.focusMode);
      setReliveFocusParticipantId(record.settings.focusParticipantId);
      setReliveMediaDisplayMode(record.settings.mediaDisplayMode ?? DEFAULT_MEDIA_DISPLAY_MODE);
      reliveElapsedRef.current = 0;
      setReliveElapsedSec(0);
      reliveCamRef.current = null;
    },
    onToast: showToast,
    savedToastText: msg.relive.projectSavedToast,
  });
  reliveMediaItemsRef.current = reliveMedia.mediaItems;

  const handleExportReliveVideo = useCallback(async () => {
    const map = mapRef.current;
    if (!map || reliveTimeline.participants.length === 0 || reliveExporting) return;
    setRelivePlaying(false);
    setReliveExporting(true);
    setReliveExportProgress(0);
    const abortCtrl = new AbortController();
    reliveExportAbortRef.current = abortCtrl;
    const container = map.getContainer();
    const prevW = container.style.width;
    const prevH = container.style.height;
    let exportCam: MapLibreCameraState | null = null;

    try {
      const result = await exportReliveVideo({
        timeline: reliveTimeline,
        mediaItems: reliveMedia.mediaItems,
        mediaDisplayMode: reliveMediaDisplayMode,
        projectMediaPins: (_sample, active) =>
          reliveMediaDisplayMode === 'spatial'
            ? computeMapLibreProjectedPins(map, reliveMedia.mediaItems, reliveTimeline, active)
            : [],
        sourceCanvas: map.getCanvas(),
        aspect: reliveExportAspect,
        fps: 30,
        title: routeTitle.trim() || msg.untitledRoute,
        isMapTilerActive,
        colorMode: reliveColorMode,
        includeGpx: reliveIncludeGpx,
        signal: abortCtrl.signal,
        onProgress: setReliveExportProgress,
        renderFrame: async (sample, dtSec) => {
          const active = findActiveMediaAt(
            reliveMedia.mediaItems,
            reliveTimeline,
            sample.videoTimeSec,
          );
          const mediaFocusWeight = computeMediaFocusWeight(active, reliveMediaDisplayMode);
          const cam = computeMapLibreCameraState(sample, reliveTimeline.bounds, exportCam, dtSec, {
            focusMode: reliveFocusMode,
            focusParticipantId: reliveFocusParticipantId,
            offsets: reliveCamOffsetsRef.current,
            cinematic: reliveCinematicCameraRef.current,
            mediaFocusWeight,
          });
          exportCam = cam;
          syncReliveMapLayers(map, sample);
          map.jumpTo({ center: cam.center, zoom: cam.zoom, pitch: cam.pitch, bearing: cam.bearing });
          await new Promise<void>((resolve) => {
            let done = false;
            let tRender = 0;
            let tMax = 0;
            const onRender = () => {
              tRender = window.setTimeout(finish, 30);
            };
            const finish = () => {
              if (!done) {
                done = true;
                window.clearTimeout(tRender);
                window.clearTimeout(tMax);
                map.off('idle', finish);
                map.off('render', onRender);
                resolve();
              }
            };
            map.once('idle', finish);
            map.once('render', onRender);
            tMax = window.setTimeout(finish, 300);
          });
        },
      });

      const sent =
        embedMode &&
        sendExportToAndroidHost(result.arrayBuffer, {
          filename: result.filename,
          mimeType: result.mimeType,
          gpxXml: result.gpxXml,
          gpxFilename: result.gpxFilename,
        });
      if (!sent) {
        triggerBrowserDownload(result.blob, result.filename);
        if (result.gpxXml && result.gpxFilename) {
          triggerBrowserDownload(
            new Blob([result.gpxXml], { type: 'application/gpx+xml;charset=utf-8' }),
            result.gpxFilename,
          );
        }
      }
      showToast(
        result.downgradedTo720p
          ? msg.relive.exportDowngradedToast
          : msg.relive.exportDoneToast,
      );
    } catch (err) {
      if (!(err instanceof DOMException && err.name === 'AbortError')) {
        showToast(msg.relive.exportErrorToast);
      }
    } finally {
      container.style.width = prevW;
      container.style.height = prevH;
      map.resize();
      setReliveExporting(false);
      reliveExportAbortRef.current = null;
    }
  }, [
    embedMode,
    isMapTilerActive,
    msg.relive.exportDoneToast,
    msg.relive.exportDowngradedToast,
    msg.relive.exportErrorToast,
    msg.untitledRoute,
    reliveExportAspect,
    reliveExporting,
    reliveFocusMode,
    reliveFocusParticipantId,
    reliveIncludeGpx,
    reliveMedia.mediaItems,
    reliveMediaDisplayMode,
    reliveTimeline,
    computeMapLibreProjectedPins,
    routeTitle,
    showToast,
    syncReliveMapLayers,
  ]);

  const handleShareReliveLink = useCallback(async () => {
    try {
      const payload = buildReliveSharePayload({
        title: routeTitle.trim() || msg.untitledRoute,
        engineHint: reliveEngineDecision.engine,
        resortId: reliveEngineDecision.resortId,
        rawTracks: reliveRawTracks,
        settings: {
          targetDurationSec: reliveTargetDurationSec,
          playbackRate: relivePlaybackRate,
          colorMode: reliveColorMode,
          skipLifts: reliveSkipLifts,
          privacyMaskMeters: relivePrivacyMaskM,
          focusMode: reliveFocusMode,
          focusParticipantId: reliveFocusParticipantId,
        },
      });
      const res = await createShareableReplayLink(payload);
      await navigator.clipboard?.writeText(res.url).catch(() => {});
      showToast(`${msg.relive.shareCopiedToast}`);
    } catch {
      showToast(msg.relive.exportErrorToast);
    }
  }, [
    msg.relive.exportErrorToast,
    msg.relive.shareCopiedToast,
    msg.untitledRoute,
    reliveColorMode,
    reliveEngineDecision.engine,
    reliveEngineDecision.resortId,
    reliveFocusMode,
    reliveFocusParticipantId,
    relivePlaybackRate,
    relivePrivacyMaskM,
    reliveRawTracks,
    reliveSkipLifts,
    reliveTargetDurationSec,
    routeTitle,
    showToast,
  ]);

  const buildCurrentSavedRoute = useCallback((): SavedRoute => {
    const now = Date.now();
    return {
      version: 1,
      id: routeId,
      title: routeTitle.trim() || msg.untitledRoute,
      notes: routeNotes.trim() ? routeNotes : undefined,
      routePreference,
      activityType: 'hike',
      pacePct,
      dayConfigs,
      waypoints,
      legs,
      createdAt: now,
      updatedAt: now,
    };
  }, [routeId, routeTitle, routeNotes, routePreference, msg.untitledRoute, pacePct, dayConfigs, waypoints, legs]);

  // Persist draft automatically
  useEffect(() => {
    if (waypoints.length === 0) {
      clearDraftRoute();
      return;
    }
    const timer = window.setTimeout(() => {
      saveDraftRoute(buildCurrentSavedRoute());
    }, 350);
    return () => window.clearTimeout(timer);
  }, [waypoints, legs, dayConfigs, routeTitle, routeNotes, routePreference, pacePct, buildCurrentSavedRoute]);

  const pushUndo = useCallback(() => {
    setUndoStack((prev) => [
      ...prev.slice(-24),
      {
        waypoints: waypointsRef.current,
        legs: legsRef.current,
        dayConfigs: dayConfigsRef.current,
        title: titleRef.current,
        notes: notesRef.current,
        routePreference: routePreferenceRef.current,
        pacePct: paceRef.current,
      },
    ]);
  }, []);

  // Sample elevation using Terrarium DEM with MapLibre terrain fallback
  const resolveElevation = useCallback(async (lat: number, lon: number): Promise<number> => {
    const dem = await sampleTerrariumElevation(lat, lon);
    if (dem !== null) return Math.round(dem);
    const map = mapRef.current;
    if (map) {
      try {
        const te = map.queryTerrainElevation({ lng: lon, lat });
        if (typeof te === 'number' && Number.isFinite(te)) {
          return Math.round(te);
        }
      } catch {
        // Ignore terrain query error
      }
    }
    return 0;
  }, []);

  const makePendingLeg = useCallback(
    (from: PlannerWaypoint, to: PlannerWaypoint, mode?: RoutingMode): RouteLeg => ({
      id: `leg-${from.id}-${to.id}`,
      fromId: from.id,
      toId: to.id,
      mode: mode ?? to.routingModeToHere ?? 'trail',
      points: [],
      distance3dM: 0,
      ascentM: 0,
      descentM: 0,
      baseDurationSec: 0,
    }),
    [],
  );

  // Add a waypoint and compute leg from previous waypoint
  const appendWaypoint = useCallback(
    async (
      lat: number,
      lon: number,
      opts?: { name?: string; elevation?: number; mode?: RoutingMode; note?: string },
    ) => {
      const mode = opts?.mode ?? routingModeRef.current;
      const ele =
        typeof opts?.elevation === 'number' && Number.isFinite(opts.elevation)
          ? Math.round(opts.elevation)
          : await resolveElevation(lat, lon);

      pushUndo();
      const currentWps = waypointsRef.current;
      const nextIdx = currentWps.length;
      const newWp: PlannerWaypoint = {
        id: makeUid('wp'),
        lat,
        lon,
        ele,
        name:
          opts?.name?.trim() ||
          (nextIdx === 0
            ? msgRef.current.waypoint.startName
            : msgRef.current.waypoint.defaultName.replace('{{n}}', String(nextIdx + 1))),
        note: opts?.note,
        isOvernight: false,
        restMinutes: 0,
        routingModeToHere: mode,
      };

      const prevWp = currentWps.length > 0 ? currentWps[currentWps.length - 1] : null;
      const nextWps = [...currentWps, newWp];
      waypointsRef.current = nextWps;
      setWaypoints(nextWps);

      if (prevWp) {
        const pendingIdx = currentWps.length - 1;
        const pendingLeg = makePendingLeg(prevWp, newWp, mode);
        const withPending = [...legsRef.current];
        for (let k = 0; k < pendingIdx; k++) {
          if (!withPending[k] && nextWps[k] && nextWps[k + 1]) {
            withPending[k] = makePendingLeg(nextWps[k], nextWps[k + 1]);
          }
        }
        withPending[pendingIdx] = pendingLeg;
        legsRef.current = withPending;
        setLegs(withPending);

        const pairKey = `${prevWp.id}->${newWp.id}`;
        legAbortMapRef.current.get(pairKey)?.abort();
        const controller = new AbortController();
        legAbortMapRef.current.set(pairKey, controller);

        setRoutingCount((c) => c + 1);
        try {
          const leg = await routeBetweenWaypoints(prevWp, newWp, mode, {
            orsApiKey: orsKeyRef.current,
            preference: routePreferenceRef.current,
            signal: controller.signal,
          });
          if (controller.signal.aborted || !mountedRef.current) return;
          setLegs((prev) => {
            // Match exact adjacent pair in case of rapid clicks
            const wps = waypointsRef.current;
            const pairIdx = wps.findIndex((w) => w.id === newWp.id) - 1;
            if (pairIdx < 0 || wps[pairIdx]?.id !== prevWp.id) return prev;
            const next = [...prev];
            for (let k = 0; k < pairIdx; k++) {
              if (!next[k] && wps[k] && wps[k + 1]) {
                next[k] = makePendingLeg(wps[k], wps[k + 1]);
              }
            }
            next[pairIdx] = leg;
            legsRef.current = next;
            return next;
          });
        } catch (err) {
          if (!controller.signal.aborted) {
            console.warn('appendWaypoint routing failed', err);
          }
        } finally {
          if (legAbortMapRef.current.get(pairKey) === controller) {
            legAbortMapRef.current.delete(pairKey);
          }
          setRoutingCount((c) => Math.max(0, c - 1));
        }
      }
    },
    [makePendingLeg, pushUndo, resolveElevation],
  );

  // Re-route a single leg by index
  const rerouteLegAt = useCallback(
    async (
      _legIndex: number,
      fromWp: PlannerWaypoint,
      toWp: PlannerWaypoint,
      mode: RoutingMode,
      preference?: RoutePreference,
    ) => {
      const pairKey = `${fromWp.id}->${toWp.id}`;
      legAbortMapRef.current.get(pairKey)?.abort();
      const controller = new AbortController();
      legAbortMapRef.current.set(pairKey, controller);

      setRoutingCount((c) => c + 1);
      try {
        const leg = await routeBetweenWaypoints(fromWp, toWp, mode, {
          orsApiKey: orsKeyRef.current,
          preference: preference ?? routePreferenceRef.current,
          signal: controller.signal,
        });
        if (controller.signal.aborted || !mountedRef.current) return;
        setLegs((prev) => {
          const wps = waypointsRef.current;
          const liveIdx = wps.findIndex((w) => w.id === fromWp.id);
          if (liveIdx < 0 || wps[liveIdx + 1]?.id !== toWp.id) {
            return prev;
          }
          const next = [...prev];
          for (let k = 0; k < liveIdx; k++) {
            if (!next[k] && wps[k] && wps[k + 1]) {
              next[k] = makePendingLeg(wps[k], wps[k + 1]);
            }
          }
          next[liveIdx] = leg;
          legsRef.current = next;
          return next;
        });
      } catch (err) {
        if (!controller.signal.aborted) {
          console.warn('rerouteLegAt failed', err);
        }
      } finally {
        if (legAbortMapRef.current.get(pairKey) === controller) {
          legAbortMapRef.current.delete(pairKey);
        }
        setRoutingCount((c) => Math.max(0, c - 1));
      }
    },
    [makePendingLeg],
  );

  // Handle dragging a waypoint marker: re-route only adjacent legs (i-1 and i)
  const handleWaypointDragEnd = useCallback(
    async (wpId: string, newLat: number, newLon: number) => {
      if (waypointsRef.current.findIndex((w) => w.id === wpId) < 0) return;
      const ele = await resolveElevation(newLat, newLon);
      if (!mountedRef.current) return;
      const idx = waypointsRef.current.findIndex((w) => w.id === wpId);
      if (idx < 0) return;
      pushUndo();
      const updatedWp: PlannerWaypoint = {
        ...waypointsRef.current[idx],
        lat: newLat,
        lon: newLon,
        ele,
      };
      const nextWps = waypointsRef.current.map((w, i) => (i === idx ? updatedWp : w));
      waypointsRef.current = nextWps;
      setWaypoints(nextWps);

      const tasks: Promise<void>[] = [];
      if (idx > 0) {
        const prevWp = nextWps[idx - 1];
        const mode = updatedWp.routingModeToHere;
        tasks.push(rerouteLegAt(idx - 1, prevWp, updatedWp, mode));
      }
      if (idx < nextWps.length - 1) {
        const nextWp = nextWps[idx + 1];
        const mode = nextWp.routingModeToHere;
        tasks.push(rerouteLegAt(idx, updatedWp, nextWp, mode));
      }
      await Promise.all(tasks);
    },
    [pushUndo, resolveElevation, rerouteLegAt],
  );

  const handleToggleLegMode = useCallback(
    async (legIndex: number) => {
      const fromWp = waypointsRef.current[legIndex];
      const toWp = waypointsRef.current[legIndex + 1];
      if (!fromWp || !toWp) return;
      pushUndo();
      const nextMode: RoutingMode = toWp.routingModeToHere === 'trail' ? 'straight' : 'trail';
      const updatedTo: PlannerWaypoint = { ...toWp, routingModeToHere: nextMode };
      const nextWps = waypointsRef.current.map((w, i) => (i === legIndex + 1 ? updatedTo : w));
      waypointsRef.current = nextWps;
      setWaypoints(nextWps);
      await rerouteLegAt(legIndex, fromWp, updatedTo, nextMode);
    },
    [pushUndo, rerouteLegAt],
  );

  const handleDeleteWaypoint = useCallback(
    async (wpIndex: number) => {
      const currentWps = waypointsRef.current;
      if (wpIndex < 0 || wpIndex >= currentWps.length) return;
      pushUndo();
      const nextWps = currentWps.filter((_, i) => i !== wpIndex);
      const currentLegs = legsRef.current;
      let nextLegs: RouteLeg[];
      if (nextWps.length < 2) {
        nextLegs = [];
      } else if (wpIndex === 0) {
        nextLegs = currentLegs.slice(1);
      } else if (wpIndex === currentWps.length - 1) {
        nextLegs = currentLegs.slice(0, nextWps.length - 1);
      } else {
        const bridge = makePendingLeg(
          nextWps[wpIndex - 1],
          nextWps[wpIndex],
          nextWps[wpIndex].routingModeToHere,
        );
        nextLegs = [...currentLegs];
        nextLegs.splice(wpIndex - 1, 2, bridge);
      }
      for (let k = 0; k < Math.max(0, nextWps.length - 1); k++) {
        if (!nextLegs[k]) {
          nextLegs[k] = makePendingLeg(nextWps[k], nextWps[k + 1]);
        }
      }
      nextLegs = nextLegs.slice(0, Math.max(0, nextWps.length - 1));
      waypointsRef.current = nextWps;
      legsRef.current = nextLegs;
      setWaypoints(nextWps);
      setLegs(nextLegs);

      // Re-route bridge leg across deleted middle waypoint
      if (wpIndex > 0 && wpIndex < currentWps.length - 1) {
        const left = nextWps[wpIndex - 1];
        const right = nextWps[wpIndex];
        await rerouteLegAt(wpIndex - 1, left, right, right.routingModeToHere);
      }
    },
    [makePendingLeg, pushUndo, rerouteLegAt],
  );

  const abortAllLegRequests = useCallback(() => {
    prefRerouteGenRef.current += 1;
    legAbortMapRef.current.forEach((ctrl) => ctrl.abort());
    legAbortMapRef.current.clear();
  }, []);

  const handleUndo = useCallback(() => {
    const stack = undoStackRef.current;
    if (stack.length === 0) return;
    abortAllLegRequests();
    const last = stack[stack.length - 1];
    const nextStack = stack.slice(0, -1);
    undoStackRef.current = nextStack;
    waypointsRef.current = last.waypoints;
    legsRef.current = last.legs;
    titleRef.current = last.title;
    notesRef.current = last.notes;
    routePreferenceRef.current = last.routePreference;
    paceRef.current = last.pacePct;
    setUndoStack(nextStack);
    setWaypoints(last.waypoints);
    setLegs(last.legs);
    setDayConfigs(last.dayConfigs);
    setRouteTitle(last.title);
    setRouteNotes(last.notes);
    setRoutePreference(last.routePreference);
    setPacePct(last.pacePct);
  }, [abortAllLegRequests]);

  const handleOutAndBack = useCallback(() => {
    const wps = waypointsRef.current;
    const currentLegs = legsRef.current;
    if (
      wps.length < 2 ||
      currentLegs.length < wps.length - 1 ||
      currentLegs.slice(0, wps.length - 1).some((l) => !l || l.points.length < 2)
    ) {
      return;
    }
    pushUndo();

    const returnWps: PlannerWaypoint[] = [];
    const returnLegs: RouteLeg[] = [];
    let prevId = wps[wps.length - 1].id;

    for (let i = wps.length - 2; i >= 0; i--) {
      const srcWp = wps[i];
      const srcLeg = currentLegs[i];
      const clone: PlannerWaypoint = {
        id: makeUid('wp'),
        lat: srcWp.lat,
        lon: srcWp.lon,
        ele: srcWp.ele,
        name: `${srcWp.name}${msg.waypoint.returnSuffix}`,
        isOvernight: false,
        restMinutes: 0,
        routingModeToHere: srcLeg.mode,
      };
      returnWps.push(clone);
      returnLegs.push(reverseLegGeometry(srcLeg, prevId, clone.id));
      prevId = clone.id;
    }

    const nextWps = [...wps, ...returnWps];
    const nextLegs = [...currentLegs, ...returnLegs];
    waypointsRef.current = nextWps;
    legsRef.current = nextLegs;
    setWaypoints(nextWps);
    setLegs(nextLegs);
  }, [pushUndo, msg.waypoint.returnSuffix]);

  const handleLoop = useCallback(async () => {
    const wps = waypointsRef.current;
    if (wps.length < 2) return;
    const start = wps[0];
    await appendWaypoint(start.lat, start.lon, {
      name: `${start.name}${msg.waypoint.returnSuffix}`,
      elevation: start.ele,
      mode: routingModeRef.current,
    });
  }, [appendWaypoint, msg.waypoint.returnSuffix]);

  const handleClear = useCallback(() => {
    if (waypointsRef.current.length === 0) return;
    abortAllLegRequests();
    pushUndo();
    waypointsRef.current = [];
    legsRef.current = [];
    titleRef.current = msg.untitledRoute;
    notesRef.current = '';
    routePreferenceRef.current = 'default';
    setWaypoints([]);
    setLegs([]);
    setRouteTitle(msg.untitledRoute);
    setRouteNotes('');
    setRoutePreference('default');
    setDayConfigs([{ date: getDefaultJstDateString(1), startTime: '06:00' }]);
    clearDraftRoute();
  }, [abortAllLegRequests, pushUndo, msg.untitledRoute]);

  const handleRoutePreferenceChange = useCallback(
    (nextPref: RoutePreference) => {
      const prevPref = routePreferenceRef.current;
      if (nextPref === prevPref) return;
      pushUndo();
      routePreferenceRef.current = nextPref;
      setRoutePreference(nextPref);

      // Without an ORS key, BRouter maps both 'default' and 'mountain' to 'hiking-mountain'.
      if (!orsKeyRef.current.trim() && (prevPref === 'gentle') === (nextPref === 'gentle')) {
        return;
      }

      const wps = waypointsRef.current;
      const queue: Array<() => Promise<void>> = [];
      for (let i = 0; i < wps.length - 1; i++) {
        const fromWp = wps[i];
        const toWp = wps[i + 1];
        if (toWp.routingModeToHere === 'trail') {
          queue.push(() => rerouteLegAt(i, fromWp, toWp, 'trail', nextPref));
        }
      }
      if (queue.length > 0) {
        const gen = ++prefRerouteGenRef.current;
        const concurrency = Math.min(2, queue.length);
        let cursor = 0;
        const worker = async () => {
          while (cursor < queue.length) {
            if (prefRerouteGenRef.current !== gen || !mountedRef.current) return;
            const idx = cursor++;
            await queue[idx]();
          }
        };
        void Promise.all(Array.from({ length: concurrency }, () => worker()));
      }
    },
    [pushUndo, rerouteLegAt],
  );

  const handleFocusWaypoint = useCallback((wp: PlannerWaypoint) => {
    mapRef.current?.easeTo({ center: [wp.lon, wp.lat], duration: 350 });
  }, []);

  // Clean up live GPS watchPosition on unmount
  useEffect(() => {
    return () => {
      if (gpsWatchIdRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(gpsWatchIdRef.current);
        gpsWatchIdRef.current = null;
      }
    };
  }, []);

  const stopGpsWatch = useCallback(() => {
    if (gpsWatchIdRef.current !== null && navigator.geolocation) {
      navigator.geolocation.clearWatch(gpsWatchIdRef.current);
      gpsWatchIdRef.current = null;
    }
    gpsCenteredRef.current = false;
    setGpsState('idle');
    if (!embedMode) {
      ensureSkiResortBridge().setUserLocation(null);
    }
  }, [embedMode]);

  const handleUseMyLocation = useCallback(
    (addAsWaypoint: boolean) => {
      if (typeof window !== 'undefined' && !window.isSecureContext) {
        showToast(msg.modal.geoHttpsRequired);
        return;
      }
      if (!navigator.geolocation) {
        showToast(msg.modal.geoError);
        return;
      }

      // Live tracking button (non-waypoint): toggle re-center / stop when already active
      if (!addAsWaypoint && gpsState === 'active' && bridgeState.userLocation) {
        const loc = bridgeState.userLocation;
        const map = mapRef.current;
        if (map) {
          const c = map.getCenter();
          const movedDeg = Math.hypot(c.lat - loc.lat, c.lng - loc.lon);
          if (movedDeg > 0.001) {
            map.flyTo({ center: [loc.lon, loc.lat], zoom: Math.max(map.getZoom(), 13) });
            return;
          }
        }
        stopGpsWatch();
        showToast(msg.modal.geoTrackingStop);
        return;
      }

      if (!addAsWaypoint && (gpsState === 'locating' || gpsWatchIdRef.current !== null)) {
        stopGpsWatch();
        return;
      }

      if (addAsWaypoint) {
        navigator.geolocation.getCurrentPosition(
          (pos) => {
            if (!mountedRef.current) return;
            const { latitude: lat, longitude: lon, altitude, accuracy, heading } = pos.coords;
            ensureSkiResortBridge().setUserLocation({
              lat,
              lon,
              ele: typeof altitude === 'number' ? altitude : undefined,
              heading: typeof heading === 'number' && Number.isFinite(heading) ? heading : undefined,
              accuracy,
            });
            mapRef.current?.flyTo({ center: [lon, lat], zoom: Math.max(mapRef.current.getZoom(), 12.5) });
            void appendWaypoint(lat, lon, {
              name: msg.useMyLocation,
              elevation: typeof altitude === 'number' ? altitude : undefined,
            });
          },
          (err) => {
            if (!mountedRef.current) return;
            showToast(err.code === 1 ? msg.modal.geoPermissionDenied : msg.modal.geoError);
          },
          { enableHighAccuracy: true, timeout: 15000 },
        );
        return;
      }

      setGpsState('locating');
      gpsCenteredRef.current = false;
      showToast(msg.modal.geoLocating);
      gpsWatchIdRef.current = navigator.geolocation.watchPosition(
        (pos) => {
          if (!mountedRef.current) return;
          const { latitude: lat, longitude: lon, altitude, accuracy, heading } = pos.coords;
          ensureSkiResortBridge().setUserLocation({
            lat,
            lon,
            ele: typeof altitude === 'number' ? altitude : undefined,
            heading: typeof heading === 'number' && Number.isFinite(heading) ? heading : undefined,
            accuracy,
          });
          setGpsState('active');
          if (!gpsCenteredRef.current) {
            gpsCenteredRef.current = true;
            mapRef.current?.flyTo({ center: [lon, lat], zoom: Math.max(mapRef.current.getZoom(), 13) });
          }
        },
        (err) => {
          if (!mountedRef.current) return;
          stopGpsWatch();
          showToast(err.code === 1 ? msg.modal.geoPermissionDenied : msg.modal.geoError);
        },
        { enableHighAccuracy: true, maximumAge: 5000, timeout: 15000 },
      );
    },
    [
      appendWaypoint,
      bridgeState.userLocation,
      gpsState,
      msg.modal.geoError,
      msg.modal.geoHttpsRequired,
      msg.modal.geoLocating,
      msg.modal.geoPermissionDenied,
      msg.modal.geoTrackingStop,
      msg.useMyLocation,
      showToast,
      stopGpsWatch,
    ],
  );

  // Open Resort Summary Card (never auto-switch engines)
  const openResortCard = useCallback((resortId: string) => {
    const resort = resorts.find((r) => r.id === resortId);
    const loc = resortLocations[resortId];
    if (!resort || !loc) return;
    setSelectedPoi(null);
    setSelectedResort({ resort, loc, weather: null, loading: true });
    if (isMobile) setMobileSheet('fold');

    fetchEcmwfForecast(resort.id, 'mid', {
      lat: loc.lat,
      lon: loc.lon,
      elevations: { top: loc.topEle, mid: loc.midEle, bot: loc.botEle },
    })
      .then((weather) => {
        setSelectedResort((prev) =>
          prev && prev.resort.id === resort.id ? { ...prev, weather, loading: false } : prev,
        );
      })
      .catch(() => {
        setSelectedResort((prev) =>
          prev && prev.resort.id === resort.id ? { ...prev, weather: null, loading: false } : prev,
        );
      });
  }, [isMobile, resorts]);

  const buildCurrentSavedRouteRef = useRef(buildCurrentSavedRoute);
  buildCurrentSavedRouteRef.current = buildCurrentSavedRoute;
  const daysRef = useRef(days);
  daysRef.current = days;

  // Register Android bridge handlers & subscribe to native GPS / teammate state (mount-only)
  useEffect(() => {
    const bridge = ensureSkiResortBridge();
    const unsub = bridge.subscribe((st) => setBridgeState(st));
    const unreg = registerBridgeHandlers({
      loadRouteJson(route) {
        abortAllLegRequests();
        const sanitized = sanitizeRouteLegs(route);
        setRouteId(sanitized.id || makeUid('route'));
        setRouteTitle(sanitized.title || msgRef.current.untitledRoute);
        setRouteNotes(sanitized.notes ?? '');
        setRoutePreference(sanitized.routePreference ?? 'default');
        setPacePct(sanitized.pacePct || 100);
        setDayConfigs(
          sanitized.dayConfigs?.length
            ? sanitized.dayConfigs
            : [{ date: getDefaultJstDateString(1), startTime: '06:00' }],
        );
        waypointsRef.current = sanitized.waypoints;
        legsRef.current = sanitized.legs;
        setWaypoints(sanitized.waypoints);
        setLegs(sanitized.legs);
      },
      exportRouteJson() {
        return buildCurrentSavedRouteRef.current();
      },
      exportRouteGpx() {
        return exportRouteToGpx(buildCurrentSavedRouteRef.current(), daysRef.current);
      },
    });
    return () => {
      unsub();
      unreg();
    };
  }, []);

  // Build GeoJSON sources for resorts, POIs, and route lines
  const resortsGeoJson = useMemo<GeoJSON.FeatureCollection>(() => {
    const features: GeoJSON.Feature[] = [];
    for (const r of resorts) {
      const loc = resortLocations[r.id];
      if (!loc) continue;
      features.push({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [loc.lon, loc.lat] },
        properties: {
          id: r.id,
          name: getLocalizedResortName(r.id, r.name, locale),
          region: getPrefectureDisplayName(r.regionName, locale),
        },
      });
    }
    return { type: 'FeatureCollection', features };
  }, [resorts, locale]);

  const poisGeoJson = useMemo<GeoJSON.FeatureCollection>(() => {
    const merged = [...JAPAN_PEAKS_INDEX, ...overpassPois];
    const seen = new Set<string>();
    const features: GeoJSON.Feature[] = [];
    for (const p of merged) {
      const key = `${p.lat.toFixed(4)},${p.lon.toFixed(4)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      features.push({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [p.lon, p.lat] },
        properties: {
          id: p.id,
          kind: p.kind,
          name: p.name[locale === 'fr' ? 'en' : locale],
          ele: p.elevation ?? '',
        },
      });
    }
    return { type: 'FeatureCollection', features };
  }, [overpassPois, locale]);

  const routeGeoJson = useMemo<GeoJSON.FeatureCollection>(() => {
    const features: GeoJSON.Feature[] = [];
    for (let i = 0; i < legs.length; i++) {
      const leg = legs[i];
      if (!leg || leg.points.length < 2) continue;
      const wpIdx = waypoints.findIndex((w) => w.id === leg.toId);
      const dayIdx = wpIdx >= 0
        ? days.findIndex((d) => d.waypointSchedules.some((ws) => ws.waypointIndex === wpIdx))
        : 0;
      const safeDay = dayIdx >= 0 ? dayIdx : 0;
      features.push({
        type: 'Feature',
        geometry: {
          type: 'LineString',
          coordinates: leg.points.map((p) => [p.lon, p.lat]),
        },
        properties: {
          legIndex: i,
          mode: leg.mode,
          color: DAY_COLORS[safeDay % DAY_COLORS.length],
        },
      });
    }
    return { type: 'FeatureCollection', features };
  }, [legs, waypoints, days]);

  const resortsGeoJsonRef = useRef(resortsGeoJson);
  const poisGeoJsonRef = useRef(poisGeoJson);
  const routeGeoJsonRef = useRef(routeGeoJson);
  const skiOverlayGeoJsonRef = useRef(skiOverlayGeoJson);
  const showContoursRef = useRef(showContours);
  const showSkiPistesRef = useRef(showSkiPistes);
  const showResortsRef = useRef(showResorts);
  const showPeaksRef = useRef(showPeaks);
  resortsGeoJsonRef.current = resortsGeoJson;
  poisGeoJsonRef.current = poisGeoJson;
  routeGeoJsonRef.current = routeGeoJson;
  skiOverlayGeoJsonRef.current = skiOverlayGeoJson;
  showContoursRef.current = showContours;
  showSkiPistesRef.current = showSkiPistes;
  showResortsRef.current = showResorts;
  showPeaksRef.current = showPeaks;

  const ensureOverlayLayers = useCallback(
    (map: maplibregl.Map) => {
      if (!map.hasImage('route-arrow')) {
        map.addImage('route-arrow', createArrowImage(), { pixelRatio: 1 });
      }
      if (!map.hasImage('ski-station-icon')) {
        map.addImage('ski-station-icon', createSkiStationImage(), { pixelRatio: 2 });
      }

      // OSM winter-sports vector details source & layers (tied to showSkiPistes toggle)
      if (!map.getSource('ski-details-src')) {
        map.addSource('ski-details-src', {
          type: 'geojson',
          data: skiOverlayGeoJsonRef.current,
        });
      }
      const pisteBeforeId = map.getLayer(SKI_PISTES_LAYER_ID) ? SKI_PISTES_LAYER_ID : undefined;
      const skiVis = showSkiPistesRef.current ? 'visible' : 'none';

      // Under-piste layers (so OpenSnowMap green/red piste lines remain crisp on top)
      if (!map.getLayer('ski-boundary-line')) {
        map.addLayer(
          {
            id: 'ski-boundary-line',
            type: 'line',
            source: 'ski-details-src',
            minzoom: 11,
            filter: ['==', ['get', 'kind'], 'boundary'],
            layout: { visibility: skiVis, 'line-cap': 'round', 'line-join': 'round' },
            paint: {
              'line-color': '#2563eb',
              'line-width': 2.2,
              'line-dasharray': [5, 3],
              'line-opacity': 0.85,
            },
          },
          pisteBeforeId,
        );
      }
      if (!map.getLayer('ski-backcountry-fill')) {
        map.addLayer(
          {
            id: 'ski-backcountry-fill',
            type: 'fill',
            source: 'ski-details-src',
            minzoom: 12,
            filter: ['==', ['get', 'kind'], 'backcountry-area'],
            layout: { visibility: skiVis },
            paint: { 'fill-color': '#b47850', 'fill-opacity': 0.16 },
          },
          pisteBeforeId,
        );
      }
      if (!map.getLayer('ski-backcountry-line')) {
        map.addLayer(
          {
            id: 'ski-backcountry-line',
            type: 'line',
            source: 'ski-details-src',
            minzoom: 12,
            filter: ['in', ['get', 'kind'], ['literal', ['backcountry-area', 'backcountry-line']]],
            layout: { visibility: skiVis, 'line-cap': 'round', 'line-join': 'round' },
            paint: {
              'line-color': '#b91c1c',
              'line-width': 2.2,
              'line-dasharray': [4, 3],
              'line-opacity': 0.88,
            },
          },
          pisteBeforeId,
        );
      }
      if (!map.getLayer('ski-lit-piste-glow')) {
        map.addLayer(
          {
            id: 'ski-lit-piste-glow',
            type: 'line',
            source: 'ski-details-src',
            minzoom: 12,
            filter: ['==', ['get', 'kind'], 'lit-piste'],
            layout: { visibility: skiVis, 'line-cap': 'round', 'line-join': 'round' },
            paint: {
              'line-color': '#fde047',
              'line-width': ['interpolate', ['linear'], ['zoom'], 12, 4, 15, 9, 17, 13],
              'line-opacity': 0.72,
            },
          },
          pisteBeforeId,
        );
      }

      // Above-piste, below-route layers
      if (!map.getLayer('ski-snowpark-fill')) {
        map.addLayer({
          id: 'ski-snowpark-fill',
          type: 'fill',
          source: 'ski-details-src',
          minzoom: 12,
          filter: ['all', ['==', ['get', 'kind'], 'snow-park'], ['==', ['geometry-type'], 'Polygon']],
          layout: { visibility: skiVis },
          paint: { 'fill-color': '#3b82f6', 'fill-opacity': 0.16 },
        });
      }
      if (!map.getLayer('ski-snowpark-outline')) {
        map.addLayer({
          id: 'ski-snowpark-outline',
          type: 'line',
          source: 'ski-details-src',
          minzoom: 12,
          filter: ['==', ['get', 'kind'], 'snow-park'],
          layout: { visibility: skiVis, 'line-cap': 'round', 'line-join': 'round' },
          paint: { 'line-color': '#1d4ed8', 'line-width': 2.4, 'line-opacity': 0.92 },
        });
      }
      if (!map.getLayer('ski-station-building')) {
        map.addLayer({
          id: 'ski-station-building',
          type: 'fill',
          source: 'ski-details-src',
          minzoom: 13,
          filter: ['==', ['get', 'kind'], 'station-building'],
          layout: { visibility: skiVis },
          paint: {
            'fill-color': '#fef08a',
            'fill-opacity': 0.82,
            'fill-outline-color': '#ca8a04',
          },
        });
      }
      if (!map.getLayer('ski-station-icon')) {
        map.addLayer({
          id: 'ski-station-icon',
          type: 'symbol',
          source: 'ski-details-src',
          minzoom: 12.5,
          filter: ['==', ['get', 'kind'], 'station'],
          layout: {
            visibility: skiVis,
            'icon-image': 'ski-station-icon',
            'icon-size': 0.95,
            'icon-allow-overlap': true,
            'text-field': ['get', 'name'],
            'text-size': 10.5,
            'text-offset': [0, 1.35],
            'text-anchor': 'top',
            'text-optional': true,
          },
          paint: {
            'text-color': '#1e3a5f',
            'text-halo-color': '#ffffff',
            'text-halo-width': 1.5,
          },
        });
      }

      // Route sources & layers
      if (!map.getSource('route-src')) {
        map.addSource('route-src', { type: 'geojson', data: routeGeoJsonRef.current });
      }
      if (!map.getLayer('route-casing')) {
        map.addLayer({
          id: 'route-casing',
          type: 'line',
          source: 'route-src',
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: { 'line-color': '#ffffff', 'line-width': 8, 'line-opacity': 0.92 },
        });
      }
      if (!map.getLayer('route-line-trail')) {
        map.addLayer({
          id: 'route-line-trail',
          type: 'line',
          source: 'route-src',
          filter: ['==', ['get', 'mode'], 'trail'],
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: { 'line-color': ['get', 'color'], 'line-width': 4.5 },
        });
      }
      if (!map.getLayer('route-line-straight')) {
        map.addLayer({
          id: 'route-line-straight',
          type: 'line',
          source: 'route-src',
          filter: ['==', ['get', 'mode'], 'straight'],
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: {
            'line-color': ['get', 'color'],
            'line-width': 4,
            'line-dasharray': [2, 1.5],
          },
        });
      }
      if (!map.getLayer('route-arrows')) {
        map.addLayer({
          id: 'route-arrows',
          type: 'symbol',
          source: 'route-src',
          layout: {
            'symbol-placement': 'line',
            'symbol-spacing': 84,
            'icon-image': 'route-arrow',
            'icon-size': 0.62,
            'icon-rotation-alignment': 'map',
            'icon-allow-overlap': true,
            'icon-ignore-placement': true,
          },
        });
      }

      // Mountain POIs source & layers
      if (!map.getSource('pois-src')) {
        map.addSource('pois-src', { type: 'geojson', data: poisGeoJsonRef.current });
      }
      if (!map.getLayer(PEAK_LAYER_ID)) {
        map.addLayer({
          id: PEAK_LAYER_ID,
          type: 'circle',
          source: 'pois-src',
          layout: { visibility: showPeaksRef.current ? 'visible' : 'none' },
          paint: {
            'circle-radius': ['match', ['get', 'kind'], 'peak', 5.5, 'hut', 5.5, 'trailhead', 5, 4.5],
            'circle-color': [
              'match',
              ['get', 'kind'],
              'peak',
              '#166534',
              'hut',
              '#b45309',
              'trailhead',
              '#0f766e',
              '#475569',
            ],
            'circle-stroke-color': '#ffffff',
            'circle-stroke-width': 1.8,
          },
        });
      }
      if (!map.getLayer(PEAK_LABEL_LAYER_ID)) {
        map.addLayer({
          id: PEAK_LABEL_LAYER_ID,
          type: 'symbol',
          source: 'pois-src',
          minzoom: 7.5,
          layout: {
            visibility: showPeaksRef.current ? 'visible' : 'none',
            'text-field': ['get', 'name'],
            'text-size': 11,
            'text-offset': [0, 1.15],
            'text-anchor': 'top',
            'text-optional': true,
          },
          paint: {
            'text-color': '#14532d',
            'text-halo-color': '#ffffff',
            'text-halo-width': 1.5,
          },
        });
      }

      // 60 Ski Resorts source & layers
      if (!map.getSource('resorts-src')) {
        map.addSource('resorts-src', { type: 'geojson', data: resortsGeoJsonRef.current });
      }
      if (!map.getLayer(RESORT_LAYER_ID)) {
        map.addLayer({
          id: RESORT_LAYER_ID,
          type: 'circle',
          source: 'resorts-src',
          layout: { visibility: showResortsRef.current ? 'visible' : 'none' },
          paint: {
            'circle-radius': 7.5,
            'circle-color': '#1d5c99',
            'circle-stroke-color': '#ffffff',
            'circle-stroke-width': 2.2,
          },
        });
      }
      if (!map.getLayer(RESORT_LABEL_LAYER_ID)) {
        map.addLayer({
          id: RESORT_LABEL_LAYER_ID,
          type: 'symbol',
          source: 'resorts-src',
          minzoom: 6.5,
          layout: {
            visibility: showResortsRef.current ? 'visible' : 'none',
            'text-field': ['get', 'name'],
            'text-size': 11.5,
            'text-offset': [0, 1.2],
            'text-anchor': 'top',
            'text-optional': true,
          },
          paint: {
            'text-color': '#0f2d4a',
            'text-halo-color': '#ffffff',
            'text-halo-width': 1.7,
          },
        });
      }
    },
    [],
  );

  // Initialize MapLibre GL JS once
  useEffect(() => {
    const container = mapContainerRef.current;
    if (!container) return;

    let map: maplibregl.Map;
    try {
      const initialStyle = buildRouteStyle('osm', false, true);
      delete initialStyle.terrain;
      map = new maplibregl.Map({
        container,
        style: initialStyle,
        center: [138.2, 36.7],
        zoom: 6.2,
        pitch: 0,
        bearing: 0,
        maxPitch: 75,
        canvasContextAttributes: { preserveDrawingBuffer: true },
      });
    } catch (err) {
      console.error('Failed to initialize MapLibre map:', err);
      showToast(err instanceof Error ? err.message : String(err));
      return;
    }
    mapRef.current = map;

    const collapseAttribution = () => {
      const attrib = container.querySelector('.maplibregl-ctrl-attrib');
      if (attrib) {
        attrib.classList.remove('maplibregl-compact-show');
        attrib.removeAttribute('open');
      }
    };
    collapseAttribution();
    map.once('style.load', collapseAttribution);

    map.on('rotate', () => {
      const next = Math.round(map.getBearing());
      setBearing((prev) => (prev === next ? prev : next));
    });

    map.on('style.load', () => {
      ensureOverlayLayers(map);
      if (is3dRef.current) {
        try {
          map.setTerrain({ source: 'terrainDem', exaggeration: 1.25 });
        } catch {
          // Ignore if terrain source is unavailable
        }
      }
      setMapReady(true);
      setStyleSeq((s) => s + 1);
    });

    map.on('error', (e) => {
      if (
        (baseMapRef.current === 'maptiler-sat' || baseMapRef.current === 'maptiler-winter') &&
        !maptilerFallbackRef.current &&
        isMapTilerFallbackError(e?.error)
      ) {
        maptilerFallbackRef.current = true;
        setMaptilerFallback(true);
        const fallbackStyle = buildRouteStyle(
          baseMapRef.current,
          showContoursRef.current,
          showSkiPistesRef.current,
          { forceEsriFallback: true },
        );
        if (!is3dRef.current) {
          delete fallbackStyle.terrain;
        }
        setMapReady(false);
        map.setStyle(fallbackStyle);
        showToast(msgRef.current.controls.maptilerFallbackToast);
      }
    });

    const clickableLayers = [RESORT_LAYER_ID, RESORT_LABEL_LAYER_ID, PEAK_LAYER_ID, PEAK_LABEL_LAYER_ID];
    let hoverRaf: number | null = null;
    let lastHoverPoint: maplibregl.Point | null = null;
    map.on('mousemove', (e) => {
      if (map.isMoving()) return;
      lastHoverPoint = e.point;
      if (hoverRaf !== null) return;
      hoverRaf = requestAnimationFrame(() => {
        hoverRaf = null;
        if (!mountedRef.current || !lastHoverPoint || map.isMoving()) return;
        const existing = clickableLayers.filter((id) => map.getLayer(id));
        const hit =
          existing.length > 0
            ? map.queryRenderedFeatures(lastHoverPoint, { layers: existing })
            : [];
        map.getCanvas().style.cursor =
          hit.length > 0 ? 'pointer' : addOnClickRef.current ? 'crosshair' : 'default';
      });
    });

    map.on('click', (e) => {
      // 1. Check Ski Resort pin click first (never auto-switch engines)
      const resortLayers = [RESORT_LAYER_ID, RESORT_LABEL_LAYER_ID].filter((id) => map.getLayer(id));
      if (resortLayers.length > 0) {
        const resortHits = map.queryRenderedFeatures(e.point, { layers: resortLayers });
        if (resortHits.length > 0) {
          const rid = resortHits[0].properties?.id;
          if (typeof rid === 'string') {
            openResortCard(rid);
            return;
          }
        }
      }

      // 2. Check Mountain POI click
      const poiLayers = [PEAK_LAYER_ID, PEAK_LABEL_LAYER_ID].filter((id) => map.getLayer(id));
      if (poiLayers.length > 0) {
        const poiHits = map.queryRenderedFeatures(e.point, { layers: poiLayers });
        if (poiHits.length > 0) {
          const pid = poiHits[0].properties?.id;
          const all = [...JAPAN_PEAKS_INDEX, ...overpassPoisRef.current];
          const found = all.find((p) => p.id === pid);
          if (found) {
            setSelectedResort(null);
            setSelectedPoi(found);
            if (window.matchMedia(MOBILE_MEDIA_QUERY).matches) {
              setMobileSheet('fold');
            }
            return;
          }
        }
      }

      // 3. Otherwise close popup & optionally add a waypoint
      setSelectedResort(null);
      setSelectedPoi(null);
      setLayerPopoverOpen(false);
      if (addOnClickRef.current) {
        void appendWaypoint(e.lngLat.lat, e.lngLat.lng);
      }
    });

    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (hoverRaf !== null) {
        cancelAnimationFrame(hoverRaf);
        hoverRaf = null;
      }
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
        toastTimerRef.current = null;
      }
      legAbortMapRef.current.forEach((ctrl) => ctrl.abort());
      legAbortMapRef.current.clear();
      wpMarkersRef.current.forEach((m) => m.remove());
      wpMarkersRef.current = [];
      userMarkerRef.current?.remove();
      userMarkerRef.current = null;
      userBeamRef.current = null;
      hoverMarkerRef.current?.remove();
      hoverMarkerRef.current = null;
      teammateMarkersRef.current.forEach((m) => m.remove());
      teammateMarkersRef.current = [];
      replayMarkerRef.current?.remove();
      replayMarkerRef.current = null;
      navTargetMarkerRef.current?.remove();
      navTargetMarkerRef.current = null;
      lastNavRouteIdRef.current = null;
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Switch base map cleanly
  const handleBaseMapChange = useCallback(
    (next: BaseMapId) => {
      setBaseMap(next);
      baseMapRef.current = next;
      const map = mapRef.current;
      let forceEsriFallback = false;
      if (next === 'maptiler-sat' || next === 'maptiler-winter') {
        maptilerFallbackRef.current = false;
        setMaptilerFallback(false);
        if (!resolvedMapTiler.key) {
          forceEsriFallback = true;
          showToast(msg.controls.maptilerFallbackToast);
        }
      }
      if (!map) return;
      const style = buildRouteStyle(next, showContoursRef.current, showSkiPistesRef.current, {
        maptilerKey: resolvedMapTiler.key,
        forceEsriFallback,
      });
      if (!is3d) {
        delete style.terrain;
      }
      setMapReady(false);
      map.setStyle(style);
    },
    [is3d, msg.controls.maptilerFallbackToast, resolvedMapTiler.key, showToast],
  );

  const handleApplyMapTilerKey = useCallback(
    (nextKey: string) => {
      const trimmed = nextKey.trim();
      setUserMapTilerKey(trimmed);
      setUserMapTilerKeyState(trimmed);
      setMaptilerKeyDraft(trimmed);
      maptilerFallbackRef.current = false;
      setMaptilerFallback(false);
      const resolved = resolveMapTilerKey({ embedMode });
      const map = mapRef.current;
      if (map && (baseMapRef.current === 'maptiler-sat' || baseMapRef.current === 'maptiler-winter')) {
        const style = buildRouteStyle(
          baseMapRef.current,
          showContoursRef.current,
          showSkiPistesRef.current,
          {
            maptilerKey: resolved.key,
            forceEsriFallback: !resolved.key,
          },
        );
        if (!is3dRef.current) {
          delete style.terrain;
        }
        setMapReady(false);
        map.setStyle(style);
        if (!resolved.key) {
          showToast(msg.controls.maptilerFallbackToast);
        }
      }
    },
    [embedMode, msg.controls.maptilerFallbackToast, showToast],
  );

  // Sync 2D / 3D terrain & pitch
  const handleToggle3d = useCallback(() => {
    const map = mapRef.current;
    const next = !is3d;
    setIs3d(next);
    if (!map || !map.getStyle()) return;
    try {
      if (next) {
        if (map.getSource('terrainDem')) {
          map.setTerrain({ source: 'terrainDem', exaggeration: 1.25 });
        }
        map.easeTo({ pitch: 52, duration: 450 });
      } else {
        map.setTerrain(null);
        map.easeTo({ pitch: 0, duration: 450 });
      }
    } catch {
      // Ignore transient style reload race
    }
  }, [is3d]);

  // Sync GeoJSON sources on data change
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const src = map.getSource('route-src') as maplibregl.GeoJSONSource | undefined;
    src?.setData(routeGeoJson);
  }, [routeGeoJson, mapReady]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const src = map.getSource('resorts-src') as maplibregl.GeoJSONSource | undefined;
    src?.setData(resortsGeoJson);
  }, [resortsGeoJson, mapReady]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const src = map.getSource('pois-src') as maplibregl.GeoJSONSource | undefined;
    src?.setData(poisGeoJson);
  }, [poisGeoJson, mapReady]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    if (map.getLayer(CONTOUR_LAYER_ID)) {
      map.setLayoutProperty(CONTOUR_LAYER_ID, 'visibility', showContours ? 'visible' : 'none');
    }
  }, [showContours, mapReady]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const vis = showSkiPistes ? 'visible' : 'none';
    if (map.getLayer(SKI_PISTES_LAYER_ID)) {
      map.setLayoutProperty(SKI_PISTES_LAYER_ID, 'visibility', vis);
    }
    for (const id of SKI_DETAIL_LAYER_IDS) {
      if (map.getLayer(id)) {
        map.setLayoutProperty(id, 'visibility', vis);
      }
    }
  }, [showSkiPistes, mapReady]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const src = map.getSource('ski-details-src') as maplibregl.GeoJSONSource | undefined;
    src?.setData(skiOverlayGeoJson);
  }, [skiOverlayGeoJson, mapReady]);

  // Viewport-cached OSM Overpass loader for ski resort boundaries, stations, lit pistes, snowparks, and backcountry zones
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !showSkiPistes) return;

    let timer: number | null = null;
    let activeAbort: AbortController | null = null;

    const triggerFetch = () => {
      if (timer !== null) window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        if (!mapRef.current || mapRef.current.getZoom() < 11.5) return;
        activeAbort?.abort();
        const controller = new AbortController();
        activeAbort = controller;
        const b = mapRef.current.getBounds();
        fetchSkiOverlayGeoJson(
          {
            south: b.getSouth(),
            west: b.getWest(),
            north: b.getNorth(),
            east: b.getEast(),
          },
          controller.signal,
        )
          .then((fc) => {
            if (!controller.signal.aborted) {
              setSkiOverlayGeoJson(fc);
            }
          })
          .catch(() => {
            // Silently ignore abort / transient Overpass network errors
          });
      }, 450);
    };

    triggerFetch();
    map.on('moveend', triggerFetch);

    return () => {
      if (timer !== null) window.clearTimeout(timer);
      activeAbort?.abort();
      map.off('moveend', triggerFetch);
    };
  }, [mapReady, showSkiPistes]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const vis = showResorts ? 'visible' : 'none';
    if (map.getLayer(RESORT_LAYER_ID)) map.setLayoutProperty(RESORT_LAYER_ID, 'visibility', vis);
    if (map.getLayer(RESORT_LABEL_LAYER_ID)) map.setLayoutProperty(RESORT_LABEL_LAYER_ID, 'visibility', vis);
  }, [showResorts, mapReady]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const vis = showPeaks ? 'visible' : 'none';
    if (map.getLayer(PEAK_LAYER_ID)) map.setLayoutProperty(PEAK_LAYER_ID, 'visibility', vis);
    if (map.getLayer(PEAK_LABEL_LAYER_ID)) map.setLayoutProperty(PEAK_LABEL_LAYER_ID, 'visibility', vis);
  }, [showPeaks, mapReady]);

  // Multi-day / Season cumulative glowing heatmap layer shared with 3D Resort View IndexedDB store
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const srcId = 'season-heatmap-src';
    const glowId = 'season-heatmap-glow';
    const coreId = 'season-heatmap-core';

    const hideLayers = () => {
      if (map.getLayer(glowId)) map.setLayoutProperty(glowId, 'visibility', 'none');
      if (map.getLayer(coreId)) map.setLayoutProperty(coreId, 'visibility', 'none');
    };

    if (!showSeasonHeatmap) {
      hideLayers();
      return;
    }

    const curMap = mapRef.current;
    if (!curMap) return;
    const grid = computeHeatmapGrid(seasonHeatmap.resortActivities, {
      includeLifts: seasonHeatmap.includeLifts,
    });
    const features: GeoJSON.Feature<GeoJSON.LineString>[] = [];
    for (const trk of grid.tracks) {
      for (let i = 0; i < trk.points.length - 1; i++) {
        const p0 = trk.points[i];
        const p1 = trk.points[i + 1];
        if (p1.breakBefore) continue;
        const color =
          seasonHeatmap.colorMode === 'day'
            ? trk.dayColor
            : seasonHeatmap.colorMode === 'speed'
              ? speedToColor((p0.speedKmh + p1.speedKmh) * 0.5)
              : densityHeatToHex((p0.heat + p1.heat) * 0.5);
        const h = (p0.heat + p1.heat) * 0.5;
        features.push({
          type: 'Feature',
          properties: {
            color,
            width: 2.2 + h * 3.4,
          },
          geometry: {
            type: 'LineString',
            coordinates: [
              [p0.lon, p0.lat],
              [p1.lon, p1.lat],
            ],
          },
        });
      }
    }
    const fc: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features };
    try {
      const existingSrc = curMap.getSource(srcId) as maplibregl.GeoJSONSource | undefined;
      if (existingSrc) {
        existingSrc.setData(fc);
      } else {
        curMap.addSource(srcId, { type: 'geojson', data: fc });
      }
      if (features.length === 0) {
        hideLayers();
        return;
      }
      if (!curMap.getLayer(glowId)) {
        curMap.addLayer({
          id: glowId,
          type: 'line',
          source: srcId,
          layout: { 'line-cap': 'round', 'line-join': 'round', visibility: 'visible' },
          paint: {
            'line-color': ['get', 'color'],
            'line-width': ['*', ['get', 'width'], 2.4],
            'line-opacity': 0.32,
            'line-blur': 3,
          },
        });
      } else {
        curMap.setLayoutProperty(glowId, 'visibility', 'visible');
      }
      if (!curMap.getLayer(coreId)) {
        curMap.addLayer({
          id: coreId,
          type: 'line',
          source: srcId,
          layout: { 'line-cap': 'round', 'line-join': 'round', visibility: 'visible' },
          paint: {
            'line-color': ['get', 'color'],
            'line-width': ['get', 'width'],
            'line-opacity': 0.92,
          },
        });
      } else {
        curMap.setLayoutProperty(coreId, 'visibility', 'visible');
      }
    } catch {
      // Ignore MapLibre style-transition race; effect re-runs on styleSeq
    }
  }, [
    showSeasonHeatmap,
    seasonHeatmap.resortActivities,
    seasonHeatmap.includeLifts,
    seasonHeatmap.colorMode,
    mapReady,
    styleSeq,
  ]);

  // Sync draggable waypoint markers
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    wpMarkersRef.current.forEach((m) => m.remove());
    wpMarkersRef.current = waypoints.map((wp, idx) => {
      const el = document.createElement('div');
      el.className = 'ml-wp-marker';
      if (idx === 0) el.classList.add('is-start');
      else if (idx === waypoints.length - 1) el.classList.add('is-end');
      else if (wp.isOvernight) el.classList.add('is-camp');
      el.textContent = wp.isOvernight && idx > 0 && idx < waypoints.length - 1 ? '⛺' : String(idx + 1);
      el.title = `${wp.name} (${wp.ele}m)`;

      const marker = new maplibregl.Marker({ element: el, draggable: true })
        .setLngLat([wp.lon, wp.lat])
        .addTo(map);
      marker.on('dragend', () => {
        const ll = marker.getLngLat();
        void handleWaypointDragEnd(wp.id, ll.lat, ll.lng);
      });
      return marker;
    });
  }, [waypoints, handleWaypointDragEnd]);

  // Sync user blue dot from Android bridge / geolocation
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (bridgeState.userLocation) {
      if (!userMarkerRef.current) {
        const el = document.createElement('div');
        el.className = 'ml-user-dot';

        const halo = document.createElement('div');
        halo.className = 'ml-user-dot-halo';

        const beam = document.createElement('div');
        beam.className = 'ml-user-dot-beam';
        userBeamRef.current = beam;

        const core = document.createElement('div');
        core.className = 'ml-user-dot-core';

        el.append(halo, beam, core);

        userMarkerRef.current = new maplibregl.Marker({ element: el, anchor: 'center' })
          .setLngLat([bridgeState.userLocation.lon, bridgeState.userLocation.lat])
          .addTo(map);
      } else {
        userMarkerRef.current.setLngLat([
          bridgeState.userLocation.lon,
          bridgeState.userLocation.lat,
        ]);
      }
    } else if (userMarkerRef.current) {
      userMarkerRef.current.remove();
      userMarkerRef.current = null;
      userBeamRef.current = null;
    }
  }, [bridgeState.userLocation]);

  const [teammateAgeTick, setTeammateAgeTick] = useState(0);
  const hasTeammates = bridgeState.teammates.length > 0;
  useEffect(() => {
    if (!hasTeammates) return;
    const timer = window.setInterval(() => setTeammateAgeTick((n) => n + 1), TEAMMATE_AGE_REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [hasTeammates]);

  // Sync teammates separately so 1Hz user GPS ticks never tear down teammate DOM markers
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    teammateMarkersRef.current.forEach((m) => m.remove());
    teammateMarkersRef.current = bridgeState.teammates
      .filter(
        (tm) =>
          Number.isFinite(tm.lat) &&
          Number.isFinite(tm.lon) &&
          (!watchPin || !tm.id.startsWith('watch-')),
      )
      .map((tm) => {
        const { text: ageText, stale } = teammateAge(tm.updatedAt);
        const el = document.createElement('div');
        el.style.cssText =
          'display:inline-flex;align-items:center;gap:5px;padding:3px 8px;border-radius:9999px;' +
          `background:${tm.sos ? SOS_COLOR : 'rgba(15,23,42,0.88)'};color:#fff;border:1.5px solid #fff;` +
          'font:700 11px/1.1 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;' +
          `box-shadow:0 2px 8px rgba(15,23,42,0.35);white-space:nowrap;opacity:${stale && !tm.sos ? '0.68' : '0.96'};`;
        const dot = createTeammateAvatar(teammatePinColor(tm, stale), tm.avatar);
        const nameEl = document.createElement('span');
        nameEl.textContent = tm.sos ? `SOS ${tm.name}` : tm.name;
        const badge = document.createElement('span');
        badge.textContent = ageText;
        badge.style.cssText =
          `font-size:9px;padding:1px 4px;border-radius:6px;` +
          `background:${stale ? 'rgba(148,163,184,0.35)' : 'rgba(16,185,129,0.35)'};` +
          `color:${stale ? '#e2e8f0' : '#a7f3d0'};`;
        el.append(dot, nameEl, badge);
        return new maplibregl.Marker({ element: el, anchor: 'bottom' })
          .setLngLat([tm.lon, tm.lat])
          .addTo(map);
      });
  }, [bridgeState.teammates, watchPin, teammateAgeTick, locale]);

  // Render dedicated live / last-known Watch (平安回報) pin in Explore Planner
  useEffect(() => {
    const map = mapRef.current;
    if (!mapReady || !map) return;
    if (!watchPin || !Number.isFinite(watchPin.lat) || !Number.isFinite(watchPin.lon)) {
      watchPinMarkerRef.current?.remove();
      watchPinMarkerRef.current = null;
      watchPinAutoFocusedRef.current = false;
      return;
    }

    let marker = watchPinMarkerRef.current;
    if (!marker) {
      const el = document.createElement('div');
      el.className = 'explore-watch-pin';
      el.style.cssText =
        'display:inline-flex;flex-direction:column;align-items:center;pointer-events:auto;';

      const pill = document.createElement('div');
      pill.dataset.role = 'pill';
      pill.style.cssText =
        'display:inline-flex;align-items:center;gap:5px;padding:3px 9px;border-radius:9999px;' +
        'background:rgba(15,23,42,0.92);color:#fff;border:1.5px solid #fff;' +
        'font:700 11px/1.15 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;' +
        'box-shadow:0 3px 10px rgba(15,23,42,0.42);white-space:nowrap;margin-bottom:4px;';

      const nameEl = document.createElement('span');
      nameEl.dataset.role = 'name';
      pill.appendChild(nameEl);

      const dotWrap = document.createElement('div');
      dotWrap.style.cssText = 'position:relative;width:16px;height:16px;display:flex;align-items:center;justify-content:center;';
      const halo = document.createElement('span');
      halo.dataset.role = 'halo';
      halo.style.cssText =
        'position:absolute;inset:-4px;border-radius:9999px;opacity:0.32;';
      const dot = document.createElement('span');
      dot.dataset.role = 'dot';
      dot.style.cssText =
        'position:relative;width:12px;height:12px;border-radius:9999px;border:2px solid #fff;' +
        'box-shadow:0 2px 6px rgba(15,23,42,0.45);';
      dotWrap.append(halo, dot);

      el.append(pill, dotWrap);
      marker = new maplibregl.Marker({ element: el, anchor: 'bottom' })
        .setLngLat([watchPin.lon, watchPin.lat])
        .addTo(map);
      watchPinMarkerRef.current = marker;
    } else {
      marker.setLngLat([watchPin.lon, watchPin.lat]);
    }

    const root = marker.getElement();
    const nameEl = root.querySelector('[data-role="name"]');
    if (nameEl) {
      const eleText =
        watchPin.ele !== null && watchPin.ele !== undefined && Number.isFinite(watchPin.ele)
          ? ` · ${Math.round(watchPin.ele)}m`
          : '';
      nameEl.textContent = `${watchPin.name}${eleText}`;
    }
    const dot = root.querySelector('[data-role="dot"]') as HTMLElement | null;
    if (dot) dot.style.backgroundColor = watchPin.color;
    const halo = root.querySelector('[data-role="halo"]') as HTMLElement | null;
    if (halo) halo.style.backgroundColor = watchPin.color;

    if (!watchPinAutoFocusedRef.current) {
      watchPinAutoFocusedRef.current = true;
      map.flyTo({
        center: [watchPin.lon, watchPin.lat],
        zoom: Math.max(map.getZoom(), 14),
        duration: 900,
      });
    }
  }, [mapReady, watchPin]);

  useEffect(() => {
    return () => {
      watchPinMarkerRef.current?.remove();
      watchPinMarkerRef.current = null;
    };
  }, []);

  // Focus MapLibre camera when WatchOverlayBanner dispatches 'ski3d:focus-location'
  useEffect(() => {
    if (!mapReady) return;
    const onFocus = (ev: Event) => {
      const map = mapRef.current;
      const detail = (ev as CustomEvent<{ lat?: number; lon?: number }>).detail;
      if (!map || !detail || !Number.isFinite(detail.lat) || !Number.isFinite(detail.lon)) return;
      map.flyTo({
        center: [detail.lon!, detail.lat!],
        zoom: Math.max(map.getZoom(), 14),
        duration: 750,
      });
    };
    window.addEventListener('ski3d:focus-location', onFocus);
    return () => window.removeEventListener('ski3d:focus-location', onFocus);
  }, [mapReady]);

  // Auto-launch full Relive 3D Flight Replay when Android pushes replayTrack or multiReplay
  useEffect(() => {
    if (!embedMode || !mapReady) return;
    const multi = bridgeState.multiReplay;
    const single = bridgeState.replayTrack;
    if (multi && Array.isArray(multi.participants) && multi.participants.length > 0) {
      const tracks = multi.participants
        .filter((p) => Array.isArray(p.points) && p.points.length >= 2)
        .map((p, idx) => ({
          id: p.id || `p${idx}`,
          name: p.name || `Rider ${idx + 1}`,
          color: p.color || DAY_COLORS[idx % DAY_COLORS.length],
          isSelf: idx === 0,
          activityMode: 'ski' as const,
          points: p.points.map(([epochMs, lat, lon]) => ({
            lat,
            lon,
            ele: 0,
            timeMs: epochMs,
          })),
        }));
      if (tracks.length > 0) {
        startReliveWithTracks(tracks);
      }
      return;
    }
    if (single && Array.isArray(single.points) && single.points.length >= 2) {
      startReliveWithTracks([
        {
          id: 'self',
          name: '',
          color: '#f97316',
          isSelf: true,
          activityMode: single.resortSlugs?.length ? 'ski' : 'hike',
          points: single.points.map(([epochMs, lat, lon]) => ({
            lat,
            lon,
            ele: 0,
            timeMs: epochMs,
          })),
          summary: single.summary,
          turnsEstimated: single.turnsEstimated,
        },
      ]);
      return;
    }
  }, [embedMode, mapReady, bridgeState.multiReplay, bridgeState.replayTrack, startReliveWithTracks]);

  // Render & animate multi-user synchronized replay from Android bridge on MapLibre (Spec §9)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || embedMode) return;
    const multi = bridgeState.multiReplay;
    const srcId = 'bridge-multi-replay-src';
    const casingId = 'bridge-multi-replay-casing';
    const lineId = 'bridge-multi-replay-line';
    const markers: maplibregl.Marker[] = [];
    let rafId: number | null = null;
    let playing = false;
    let cursorMs = 0;
    let rate = 1;
    let lastFrame = 0;

    const cleanup = () => {
      playing = false;
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      markers.forEach((m) => m.remove());
      try {
        if (!mapRef.current || !map.getStyle()) return;
        if (map.getLayer(lineId)) map.removeLayer(lineId);
        if (map.getLayer(casingId)) map.removeLayer(casingId);
        if (map.getSource(srcId)) map.removeSource(srcId);
      } catch {
        // Map instance may already be torn down on unmount.
      }
    };

    if (!multi || !multi.participants?.length) {
      cleanup();
      return;
    }

    const sanitizedParticipants = multi.participants
      .map((p) => {
        const pts = (Array.isArray(p.points) ? p.points : []).filter(
          (pt): pt is [number, number, number] =>
            Array.isArray(pt) &&
            pt.length >= 3 &&
            Number.isFinite(pt[0]) &&
            Number.isFinite(pt[1]) &&
            Number.isFinite(pt[2]),
        );
        return { ...p, points: pts };
      })
      .filter((p) => p.points.length > 0);

    if (sanitizedParticipants.length === 0) {
      cleanup();
      return;
    }

    let derivedStart = Infinity;
    let derivedEnd = -Infinity;
    const features: GeoJSON.Feature[] = [];
    let minLon = Infinity;
    let maxLon = -Infinity;
    let minLat = Infinity;
    let maxLat = -Infinity;
    for (const p of sanitizedParticipants) {
      for (const pt of p.points) {
        if (pt[0] < derivedStart) derivedStart = pt[0];
        if (pt[0] > derivedEnd) derivedEnd = pt[0];
      }
      if (p.points.length < 2) continue;
      const coords = p.points.map((pt) => {
        const lon = pt[2];
        const lat = pt[1];
        if (lon < minLon) minLon = lon;
        if (lon > maxLon) maxLon = lon;
        if (lat < minLat) minLat = lat;
        if (lat > maxLat) maxLat = lat;
        return [lon, lat];
      });
      features.push({
        type: 'Feature',
        geometry: { type: 'LineString', coordinates: coords },
        properties: { color: p.color || '#0284c7', name: p.name },
      });
    }

    const safeStartMs = Number.isFinite(multi.startMs) ? multi.startMs : derivedStart;
    const safeEndMs = Number.isFinite(multi.endMs) ? multi.endMs : derivedEnd;
    if (!Number.isFinite(safeStartMs) || !Number.isFinite(safeEndMs)) {
      cleanup();
      return;
    }

    const fc: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features };
    const existing = map.getSource(srcId) as maplibregl.GeoJSONSource | undefined;
    if (existing) {
      existing.setData(fc);
    } else {
      map.addSource(srcId, { type: 'geojson', data: fc });
      map.addLayer({
        id: casingId,
        type: 'line',
        source: srcId,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': '#ffffff', 'line-width': 6.5, 'line-opacity': 0.9 },
      });
      map.addLayer({
        id: lineId,
        type: 'line',
        source: srcId,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': ['get', 'color'], 'line-width': 3.8 },
      });
    }

    if (Number.isFinite(minLon) && Number.isFinite(minLat)) {
      map.fitBounds(
        [
          [minLon, minLat],
          [maxLon, maxLat],
        ],
        { padding: 56, duration: 500, maxZoom: 15 },
      );
    }

    const posAt = (pts: Array<[number, number, number]>, t: number): [number, number] => {
      if (t <= pts[0][0]) return [pts[0][2], pts[0][1]];
      const last = pts[pts.length - 1];
      if (t >= last[0]) return [last[2], last[1]];
      let lo = 0;
      let hi = pts.length - 1;
      while (lo + 1 < hi) {
        const mid = (lo + hi) >> 1;
        if (pts[mid][0] <= t) lo = mid;
        else hi = mid;
      }
      const a = pts[lo];
      const b = pts[hi];
      const r = b[0] > a[0] ? (t - a[0]) / (b[0] - a[0]) : 0;
      return [a[2] + (b[2] - a[2]) * r, a[1] + (b[1] - a[1]) * r];
    };

    cursorMs = safeStartMs;
    sanitizedParticipants.forEach((p) => {
      const el = document.createElement('div');
      el.style.cssText =
        `display:inline-flex;align-items:center;gap:4px;padding:2px 7px;border-radius:9999px;` +
        `color:#fff;border:2px solid #fff;` +
        `font:800 10px/1.1 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;` +
        `box-shadow:0 2px 6px rgba(0,0,0,0.35);white-space:nowrap;`;
      el.style.backgroundColor = p.color || '#0284c7';
      el.textContent = p.name;
      const mk = new maplibregl.Marker({ element: el })
        .setLngLat(posAt(p.points, cursorMs))
        .addTo(map);
      markers.push(mk);
    });

    const syncMarkers = () => {
      for (let mi = 0; mi < sanitizedParticipants.length; mi++) {
        markers[mi]?.setLngLat(posAt(sanitizedParticipants[mi].points, cursorMs));
      }
    };

    const step = (now: number) => {
      if (!playing) {
        rafId = null;
        return;
      }
      const dt = Math.min(100, Math.max(0, now - lastFrame));
      lastFrame = now;
      cursorMs += dt * rate * 20;
      if (cursorMs >= safeEndMs) {
        cursorMs = safeEndMs;
        playing = false;
      }
      syncMarkers();
      if (playing) rafId = requestAnimationFrame(step);
      else rafId = null;
    };

    const unregReplay = registerBridgeHandlers({
      onReplayCommand(cmd: BridgeReplayCommand) {
        if (cmd.action === 'play') {
          if (cursorMs >= safeEndMs) cursorMs = safeStartMs;
          playing = true;
          lastFrame = performance.now();
          if (rafId === null) rafId = requestAnimationFrame(step);
        } else if (cmd.action === 'pause') {
          playing = false;
        } else if (cmd.action === 'seek' && typeof cmd.value === 'number' && Number.isFinite(cmd.value)) {
          cursorMs = Math.max(safeStartMs, Math.min(safeEndMs, cmd.value));
          syncMarkers();
        } else if (cmd.action === 'rate' && typeof cmd.value === 'number' && Number.isFinite(cmd.value)) {
          rate = Math.max(0.5, cmd.value);
        }
      },
    });

    return () => {
      unregReplay();
      cleanup();
    };
  }, [bridgeState.multiReplay, mapReady, styleSeq]);

  // Render & animate replay track from Android bridge on MapLibre (Spec §4 hike / off-resort replay)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || embedMode) return;
    const track = bridgeState.replayTrack;
    const srcId = 'bridge-replay-source';
    const casingId = 'bridge-replay-casing';
    const lineId = 'bridge-replay-line';

    const clearReplay = () => {
      if (replayRafRef.current !== null) {
        cancelAnimationFrame(replayRafRef.current);
        replayRafRef.current = null;
      }
      replayStateRef.current.playing = false;
      replayMarkerRef.current?.remove();
      replayMarkerRef.current = null;
      try {
        if (!mapRef.current || !map.getStyle()) return;
        if (map.getLayer(lineId)) map.removeLayer(lineId);
        if (map.getLayer(casingId)) map.removeLayer(casingId);
        if (map.getSource(srcId)) map.removeSource(srcId);
      } catch {
        // Map instance may already be torn down on unmount.
      }
    };

    if (!track || !track.points.length) {
      clearReplay();
      return;
    }

    const coords: [number, number][] = track.points.map((p) => [p[2], p[1]]);
    const geoJson: GeoJSON.FeatureCollection = {
      type: 'FeatureCollection',
      features:
        coords.length >= 2
          ? [
              {
                type: 'Feature',
                geometry: { type: 'LineString', coordinates: coords },
                properties: {},
              },
            ]
          : [],
    };

    const existing = map.getSource(srcId) as maplibregl.GeoJSONSource | undefined;
    if (existing) {
      existing.setData(geoJson);
    } else {
      map.addSource(srcId, { type: 'geojson', data: geoJson });
      map.addLayer({
        id: casingId,
        type: 'line',
        source: srcId,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': '#ffffff', 'line-width': 7, 'line-opacity': 0.9 },
      });
      map.addLayer({
        id: lineId,
        type: 'line',
        source: srcId,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': '#f97316', 'line-width': 4 },
      });
    }

    // Fit map bounds to replay track
    let minLon = coords[0][0];
    let maxLon = coords[0][0];
    let minLat = coords[0][1];
    let maxLat = coords[0][1];
    for (const [lon, lat] of coords) {
      if (lon < minLon) minLon = lon;
      if (lon > maxLon) maxLon = lon;
      if (lat < minLat) minLat = lat;
      if (lat > maxLat) maxLat = lat;
    }
    if (minLon === maxLon && minLat === maxLat) {
      map.flyTo({ center: [minLon, minLat], zoom: 13 });
    } else {
      map.fitBounds(
        [
          [minLon, minLat],
          [maxLon, maxLat],
        ],
        { padding: 56, duration: 500, maxZoom: 15 },
      );
    }

    const tStart = track.points[0][0];
    const tEnd = track.points[track.points.length - 1][0];
    replayStateRef.current.cursorMs = tStart;
    replayStateRef.current.playing = false;

    const positionAt = (tMs: number): [number, number] => {
      const pts = track.points;
      if (tMs <= pts[0][0]) return [pts[0][2], pts[0][1]];
      if (tMs >= pts[pts.length - 1][0]) {
        const last = pts[pts.length - 1];
        return [last[2], last[1]];
      }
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
      return [a[2] + (b[2] - a[2]) * ratio, a[1] + (b[1] - a[1]) * ratio];
    };

    if (!replayMarkerRef.current) {
      const el = document.createElement('div');
      el.style.width = '16px';
      el.style.height = '16px';
      el.style.borderRadius = '999px';
      el.style.background = '#ea580c';
      el.style.border = '3px solid #ffffff';
      el.style.boxShadow = '0 2px 8px rgba(0,0,0,0.35)';
      replayMarkerRef.current = new maplibregl.Marker({ element: el })
        .setLngLat(positionAt(tStart))
        .addTo(map);
    } else {
      replayMarkerRef.current.setLngLat(positionAt(tStart));
    }

    const step = (now: number) => {
      const rs = replayStateRef.current;
      if (!rs.playing) {
        replayRafRef.current = null;
        return;
      }
      const dt = Math.min(100, Math.max(0, now - rs.lastFrameMs));
      rs.lastFrameMs = now;
      rs.cursorMs += dt * rs.rate * 20;
      if (rs.cursorMs >= tEnd) {
        rs.cursorMs = tEnd;
        rs.playing = false;
      }
      replayMarkerRef.current?.setLngLat(positionAt(rs.cursorMs));
      if (rs.playing) {
        replayRafRef.current = requestAnimationFrame(step);
      } else {
        replayRafRef.current = null;
      }
    };

    const unregReplay = registerBridgeHandlers({
      onReplayCommand(cmd: BridgeReplayCommand) {
        const rs = replayStateRef.current;
        if (cmd.action === 'play') {
          if (rs.cursorMs >= tEnd) rs.cursorMs = tStart;
          rs.playing = true;
          rs.lastFrameMs = performance.now();
          if (replayRafRef.current === null) {
            replayRafRef.current = requestAnimationFrame(step);
          }
        } else if (cmd.action === 'pause') {
          rs.playing = false;
        } else if (cmd.action === 'seek' && typeof cmd.value === 'number' && Number.isFinite(cmd.value)) {
          rs.cursorMs = Math.max(tStart, Math.min(tEnd, cmd.value));
          replayMarkerRef.current?.setLngLat(positionAt(rs.cursorMs));
        } else if (cmd.action === 'rate' && typeof cmd.value === 'number' && Number.isFinite(cmd.value)) {
          rs.rate = Math.max(0.5, cmd.value);
        }
      },
    });

    return () => {
      unregReplay();
      if (replayRafRef.current !== null) {
        cancelAnimationFrame(replayRafRef.current);
        replayRafRef.current = null;
      }
    };
  }, [bridgeState.replayTrack, mapReady, styleSeq]);

  // Render offline navigation route overlay from Android bridge on MapLibre (Spec §8 hike mode)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const nav = bridgeState.navigationRoute;
    const srcId = 'bridge-nav-source';
    const casingId = 'bridge-nav-casing';
    const lineId = 'bridge-nav-line';

    if (!nav || !nav.waypoints.length) {
      lastNavRouteIdRef.current = null;
      navTargetMarkerRef.current?.remove();
      navTargetMarkerRef.current = null;
      try {
        if (!mapRef.current || !map.getStyle()) return;
        if (map.getLayer(lineId)) map.removeLayer(lineId);
        if (map.getLayer(casingId)) map.removeLayer(casingId);
        if (map.getSource(srcId)) map.removeSource(srcId);
      } catch {
        // Map instance may already be torn down on unmount.
      }
      return;
    }

    const coords: [number, number][] = nav.waypoints.map((w) => [w.lon, w.lat]);
    const geoJson: GeoJSON.FeatureCollection = {
      type: 'FeatureCollection',
      features:
        coords.length >= 2
          ? [
              {
                type: 'Feature',
                geometry: { type: 'LineString', coordinates: coords },
                properties: {},
              },
            ]
          : [],
    };
    const existing = map.getSource(srcId) as maplibregl.GeoJSONSource | undefined;
    if (existing) {
      existing.setData(geoJson);
    } else {
      map.addSource(srcId, { type: 'geojson', data: geoJson });
      map.addLayer({
        id: casingId,
        type: 'line',
        source: srcId,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': '#ffffff', 'line-width': 8, 'line-opacity': 0.92 },
      });
      map.addLayer({
        id: lineId,
        type: 'line',
        source: srcId,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': '#10b981', 'line-width': 4.5 },
      });
    }

    if (lastNavRouteIdRef.current !== nav.routeId) {
      lastNavRouteIdRef.current = nav.routeId;
      let minLon = coords[0][0];
      let maxLon = coords[0][0];
      let minLat = coords[0][1];
      let maxLat = coords[0][1];
      for (const [lon, lat] of coords) {
        if (lon < minLon) minLon = lon;
        if (lon > maxLon) maxLon = lon;
        if (lat < minLat) minLat = lat;
        if (lat > maxLat) maxLat = lat;
      }
      if (minLon !== maxLon || minLat !== maxLat) {
        map.fitBounds(
          [
            [minLon, minLat],
            [maxLon, maxLat],
          ],
          { padding: 64, duration: 500, maxZoom: 15 },
        );
      } else {
        map.flyTo({ center: [minLon, minLat], zoom: 14 });
      }
    }

    const target = nav.waypoints[Math.max(0, Math.min(nav.waypoints.length - 1, nav.activeWaypointIndex))];
    if (target) {
      if (!navTargetMarkerRef.current) {
        const el = document.createElement('div');
        el.style.width = '18px';
        el.style.height = '18px';
        el.style.borderRadius = '999px';
        el.style.background = '#059669';
        el.style.border = '3px solid #ffffff';
        el.style.boxShadow = '0 0 0 6px rgba(16, 185, 129, 0.28)';
        navTargetMarkerRef.current = new maplibregl.Marker({ element: el })
          .setLngLat([target.lon, target.lat])
          .addTo(map);
      } else {
        navTargetMarkerRef.current.setLngLat([target.lon, target.lat]);
      }
    }
  }, [bridgeState.navigationRoute, mapReady, styleSeq]);

  // Keep optional directional cone synced with heading & map bearing
  useEffect(() => {
    const beam = userBeamRef.current;
    if (!beam) return;
    const heading = bridgeState.userLocation?.heading;
    if (typeof heading === 'number' && Number.isFinite(heading)) {
      beam.style.display = 'block';
      beam.style.transform = `translate(-50%, -50%) rotate(${heading - bearing}deg)`;
    } else {
      beam.style.display = 'none';
    }
  }, [bridgeState.userLocation?.heading, bearing]);

  // Elevation profile hover marker sync
  const handleHoverProfilePoint = useCallback((pt: ScheduledTrackPoint | null) => {
    const map = mapRef.current;
    if (!map) return;
    if (!pt) {
      hoverMarkerRef.current?.remove();
      hoverMarkerRef.current = null;
      return;
    }
    if (!hoverMarkerRef.current) {
      const el = document.createElement('div');
      el.className = 'ml-hover-dot';
      hoverMarkerRef.current = new maplibregl.Marker({ element: el })
        .setLngLat([pt.lon, pt.lat])
        .addTo(map);
    } else {
      hoverMarkerRef.current.setLngLat([pt.lon, pt.lat]);
    }
  }, []);

  // Debounced place search
  useEffect(() => {
    const q = searchQuery.trim();
    if (!q) {
      setSearchResults([]);
      return;
    }
    const ctrl = new AbortController();
    const timer = window.setTimeout(() => {
      searchPlacesWithNominatim(q, locale, resorts, ctrl.signal)
        .then((res) => {
          if (!ctrl.signal.aborted) setSearchResults(res);
        })
        .catch(() => {
          // Ignore aborted/failed search
        });
    }, 300);
    return () => {
      window.clearTimeout(timer);
      ctrl.abort();
    };
  }, [searchQuery, locale, resorts]);

  // Load Overpass mountain POIs inside viewport
  const handleLoadAreaPois = useCallback(async () => {
    const map = mapRef.current;
    if (!map) return;
    if (map.getZoom() < 10.5) {
      showToast(msg.controls.zoomInToLoadPois);
      return;
    }
    const b = map.getBounds();
    setLoadingPois(true);
    try {
      const pois = await fetchOverpassMountainPois({
        south: b.getSouth(),
        west: b.getWest(),
        north: b.getNorth(),
        east: b.getEast(),
      });
      setOverpassPois((prev) => {
        const mapById = new Map(prev.map((p) => [p.id, p]));
        for (const p of pois) mapById.set(p.id, p);
        return Array.from(mapById.values());
      });
      setShowPeaks(true);
    } catch {
      // Non-fatal
    } finally {
      setLoadingPois(false);
    }
  }, [msg.controls.zoomInToLoadPois, showToast]);

  // Save / Load / GPX actions
  const handleSaveRoute = useCallback(() => {
    const saved = buildCurrentSavedRoute();
    const next = saveRouteToLibrary(saved);
    setSavedRoutes(next);
    showToast(msg.savedToast);
  }, [buildCurrentSavedRoute, msg.savedToast, showToast]);

  const handleLoadSavedRoute = useCallback((route: SavedRoute) => {
    abortAllLegRequests();
    const sanitized = sanitizeRouteLegs(route);
    setRouteId(sanitized.id);
    setRouteTitle(sanitized.title);
    setRouteNotes(sanitized.notes ?? '');
    setRoutePreference(sanitized.routePreference ?? 'default');
    setPacePct(sanitized.pacePct);
    setDayConfigs(sanitized.dayConfigs?.length ? sanitized.dayConfigs : [{ date: getDefaultJstDateString(1), startTime: '06:00' }]);
    waypointsRef.current = sanitized.waypoints;
    legsRef.current = sanitized.legs;
    setWaypoints(sanitized.waypoints);
    setLegs(sanitized.legs);
    setUndoStack([]);
    setModalOpen(false);
    const map = mapRef.current;
    if (map && sanitized.waypoints.length > 0) {
      const bounds = new maplibregl.LngLatBounds();
      for (const wp of sanitized.waypoints) bounds.extend([wp.lon, wp.lat]);
      map.fitBounds(bounds, { padding: 64, maxZoom: 13 });
    }
  }, [abortAllLegRequests]);

  const handleImportGpxFile = useCallback(
    async (file: File) => {
      try {
        const text = await file.text();
        const imported = parseGpxToRoute(text);
        handleLoadSavedRoute(imported);
        showToast(msg.modal.gpxImportedToast);
      } catch (err) {
        const m = err instanceof Error ? err.message : 'Error';
        showToast(format(msg.modal.gpxImportError, { msg: m }));
      }
    },
    [format, handleLoadSavedRoute, msg.modal.gpxImportError, msg.modal.gpxImportedToast, showToast],
  );

  // Trigger map resize when sidebar or dock toggles
  useEffect(() => {
    const timer = window.setTimeout(() => mapRef.current?.resize(), 60);
    return () => window.clearTimeout(timer);
  }, [sidebarOpen, dockOpen]);

  const startWp = waypoints[0];
  const gmapsUrl = startWp
    ? `https://www.google.com/maps/dir/?api=1&destination=${startWp.lat.toFixed(6)},${startWp.lon.toFixed(6)}`
    : null;
  const gpxSizeBytes = useMemo(() => {
    if (waypoints.length === 0) return 0;
    let pts = 0;
    for (const d of days) pts += d.points.length;
    const trimmedNotes = routeNotes.trim();
    const notesBytes = trimmedNotes ? new TextEncoder().encode(trimmedNotes).length + 24 : 0;
    return 420 + notesBytes + waypoints.length * 180 + pts * 82;
  }, [waypoints.length, days, routeNotes]);

  return (
    <div className={`planner-shell ${embedMode ? 'is-embed' : ''}`}>
      {/* Hidden GPX file input */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".gpx,application/gpx+xml,text/xml"
        style={{ display: 'none' }}
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void handleImportGpxFile(f);
          e.target.value = '';
        }}
      />

      {/* Main Map & Bottom Dock */}
      <div className="planner-main">
        <div className="planner-map-wrap">
          <div ref={mapContainerRef} className="planner-map-canvas" />

          {/* Floating Left Panel (Desktop card / Mobile draggable sheet) */}
          <ExploreLeftPanel
            mobile={isMobile}
            open={sidebarOpen}
            onOpen={setSidebarOpen}
            sheet={mobileSheet}
            onSheet={setMobileSheet}
            tab={leftTab}
            onTab={(nextTab) => {
              setLeftTab(nextTab);
              if (isMobile) setMobileSheet('expand');
            }}
            title={appMsg.navExplore}
            planLabel={resort3dMsg.tabs.plan}
            heatmapLabel={`${resort3dMsg.tools.heatmap}${
              seasonHeatmap.resortActivities.length > 0
                ? ` (${seasonHeatmap.resortActivities.length})`
                : ''
            }`}
            foldLabel={resort3dMsg.panel.fold}
            unfoldLabel={resort3dMsg.panel.unfold}
            hidden={reliveOpen}
            footer={
              leftTab === 'plan' ? (
                <div className="planner-footer-btns">
                  <button
                    type="button"
                    className="planner-footer-btn is-secondary"
                    disabled={waypoints.length === 0}
                    onClick={handleSaveRoute}
                  >
                    <svg
                      width="15"
                      height="15"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth={2}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z" />
                    </svg>
                    <span>{msg.save}</span>
                  </button>
                  <button
                    type="button"
                    className="planner-footer-btn is-primary"
                    disabled={
                      waypoints.length < 2 &&
                      !(bridgeState.replayTrack?.points?.length && bridgeState.replayTrack.points.length >= 2) &&
                      !bridgeState.multiReplay?.participants?.length
                    }
                    onClick={handleOpenReliveFromPlanner}
                  >
                    <svg
                      width="15"
                      height="15"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth={2}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <polygon points="3 11 22 2 13 21 11 13 3 11" />
                    </svg>
                    <span>{msg.relive.openBtn}</span>
                  </button>
                </div>
              ) : undefined
            }
          >
            {leftTab === 'plan' ? (
              <ExploreRoutePlanPanel
                locale={locale}
                msg={msg}
                routeTitle={routeTitle}
                onRouteTitleChange={setRouteTitle}
                routeNotes={routeNotes}
                onRouteNotesChange={setRouteNotes}
                routePreference={routePreference}
                onRoutePreferenceChange={handleRoutePreferenceChange}
                pacePct={pacePct}
                onPacePctChange={setPacePct}
                addOnClick={addOnClick}
                onToggleAddOnClick={() => setAddOnClick((v) => !v)}
                routingMode={routingMode}
                onRoutingModeChange={setRoutingMode}
                routingCount={routingCount}
                hasFallbackLeg={hasFallbackLeg}
                canUndo={undoStack.length > 0}
                onUndo={handleUndo}
                onUseMyLocation={() => handleUseMyLocation(true)}
                savedRoutesCount={savedRoutes.length}
                onOpenSavedModal={() => {
                  setSavedRoutes(listSavedRoutes());
                  setModalOpen(true);
                }}
                onClear={handleClear}
                onOutAndBack={handleOutAndBack}
                onLoop={() => void handleLoop()}
                onImportGpx={() => fileInputRef.current?.click()}
                onExportGpx={() => downloadGpx(buildCurrentSavedRoute(), days)}
                gpxSizeBytes={gpxSizeBytes}
                gmapsUrl={gmapsUrl}
                waypoints={waypoints}
                days={days}
                summary={summary}
                onUpdateDayConfig={(dayIndex, patch) => {
                  setDayConfigs((prev) => {
                    const next = ensureDayConfigs(days.length, prev);
                    next[dayIndex] = { ...next[dayIndex], ...patch };
                    return next;
                  });
                }}
                onUpdateWaypoint={(wpId, patch, recordUndo) => {
                  if (recordUndo) pushUndo();
                  setWaypoints((prev) =>
                    prev.map((item) => (item.id === wpId ? { ...item, ...patch } : item)),
                  );
                }}
                onDeleteWaypoint={(wpIndex) => void handleDeleteWaypoint(wpIndex)}
                onToggleLegMode={(legIndex) => void handleToggleLegMode(legIndex)}
                onFocusWaypoint={handleFocusWaypoint}
                onHoverProfilePoint={handleHoverProfilePoint}
              />
            ) : (
              <SeasonHeatmapPanel
                controller={seasonHeatmap}
                m={resort3dMsg.seasonHeatmap}
                locale={locale}
                hideDemo
                embedded
              />
            )}
          </ExploreLeftPanel>

          {isMapTilerActive && (
            <a
              href="https://www.maptiler.com"
              target="_blank"
              rel="noopener noreferrer"
              className={`planner-maptiler-logo${!isMobile && sidebarOpen && !reliveOpen ? ' has-left-panel' : ''}`}
              aria-label="MapTiler"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
                <rect width="24" height="24" rx="5" fill="#1b59d4" />
                <path
                  d="M5 17V7l4.5 5L14 7l5 10h-2.8l-2.6-5.2L9.5 16.3 7 13.5V17H5z"
                  fill="#ffffff"
                />
              </svg>
              <span>MapTiler</span>
            </a>
          )}

          {toast && <div className="planner-toast">{toast}</div>}

          {reliveOpen && (
            <ReliveReplayOverlay
              labels={msg.relive}
              engine={reliveEngineDecision.engine}
              coveragePct={reliveEngineDecision.coverage * 100}
              participants={reliveParticipants}
              sample={reliveSample}
              playing={relivePlaying}
              totalSec={reliveTimeline.totalVideoSec}
              elapsedSec={reliveElapsedSec}
              targetDurationSec={reliveTargetDurationSec}
              playbackRate={relivePlaybackRate}
              colorMode={reliveColorMode}
              skipLifts={reliveSkipLifts}
              privacyMaskMeters={relivePrivacyMaskM}
              focusMode={reliveFocusMode}
              focusParticipantId={reliveFocusParticipantId}
              mediaItems={reliveMedia.mediaItems}
              activeMedia={reliveMedia.activeMedia}
              mediaDisplayMode={reliveMediaDisplayMode}
              onMediaDisplayModeChange={setReliveMediaDisplayMode}
              projectedMediaPins={reliveProjectedPins}
              onSeekMediaItem={handleSeekReliveMediaItem}
              bgm={reliveMedia.bgm}
              savedProjects={reliveMedia.savedProjects}
              onImportMediaFiles={(files) => void reliveMedia.importFiles(files)}
              onUpdateMediaItem={reliveMedia.updateMediaItem}
              onMoveMediaItem={reliveMedia.moveMediaItem}
              onDeleteMediaItem={reliveMedia.deleteMediaItem}
              onSelectBgmFile={reliveMedia.selectBgmFile}
              onClearBgm={reliveMedia.clearBgm}
              onBgmVolumeChange={reliveMedia.setBgmVolume}
              onSaveProject={() => void reliveMedia.saveCurrentProject()}
              onLoadProject={reliveMedia.loadProject}
              onDeleteProject={(id) => void reliveMedia.removeSavedProject(id)}
              exporting={reliveExporting}
              exportProgress={reliveExportProgress}
              exportAspect={reliveExportAspect}
              includeGpxInExport={reliveIncludeGpx}
              onExportAspectChange={setReliveExportAspect}
              onIncludeGpxChange={setReliveIncludeGpx}
              onExportVideo={() => void handleExportReliveVideo()}
              onCancelExport={() => reliveExportAbortRef.current?.abort()}
              onShareLink={() => void handleShareReliveLink()}
              cameraOffsets={reliveCamOffsets}
              onCameraOffsetsChange={setReliveCamOffsets}
              onResetCamera={handleResetReliveCamera}
              cinematicCamera={reliveCinematicCamera}
              onCinematicCameraChange={setReliveCinematicCamera}
              onTogglePlay={handleToggleRelivePlay}
              onSeek={handleSeekRelive}
              onTargetDurationChange={setReliveTargetDurationSec}
              onPlaybackRateChange={setRelivePlaybackRate}
              onColorModeChange={setReliveColorMode}
              onSkipLiftsChange={setReliveSkipLifts}
              onPrivacyMaskChange={setRelivePrivacyMaskM}
              onFocusChange={handleReliveFocus}
              onImportGpxFile={(file) => void handleImportReliveGpx(file)}
              onClose={closeRelive}
            />
          )}

          {/* Top-left: Sidebar toggle & Place Search */}
          <div
            className={`planner-map-topleft${!isMobile && sidebarOpen && !reliveOpen ? ' has-left-panel' : ''}`}
          >
            {!isMobile && !sidebarOpen && !reliveOpen && (
              <button
                type="button"
                className="planner-left-unfold-btn"
                aria-expanded={false}
                onClick={() => setSidebarOpen(true)}
              >
                <RouteIcon size={18} />
                <span>{resort3dMsg.panel.unfold}</span>
              </button>
            )}

            <div className="planner-search-box">
              <input
                type="search"
                className="planner-search-input"
                value={searchQuery}
                placeholder={msg.search.placeholder}
                aria-label={msg.search.ariaLabel}
                onFocus={() => setSearchOpen(true)}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setSearchOpen(true);
                }}
              />

              {searchOpen && searchQuery.trim().length > 0 && (
                <div className="planner-search-dropdown">
                  {searchResults.length === 0 ? (
                    <div className="planner-search-item">
                      <span className="planner-search-item-sub">
                        {format(msg.search.noResults, { query: searchQuery })}
                      </span>
                    </div>
                  ) : (
                    searchResults.map((res) => (
                      <div key={res.id} className="planner-search-item">
                        <button
                          type="button"
                          className="planner-search-item-main"
                          onClick={() => {
                            mapRef.current?.flyTo({
                              center: [res.lon, res.lat],
                              zoom: res.source === 'resort' ? 12 : 12.8,
                            });
                            if (res.resortId) {
                              openResortCard(res.resortId);
                            }
                            setSearchOpen(false);
                          }}
                        >
                          <div className="planner-search-item-name">
                            <span className="planner-search-badge">
                              {res.source === 'resort'
                                ? msg.search.sourceResort
                                : res.source === 'peak'
                                  ? msg.search.sourcePeak
                                  : msg.search.sourceOsm}
                            </span>
                            <span>{res.name}</span>
                          </div>
                          {res.subtitle && (
                            <div className="planner-search-item-sub">{res.subtitle}</div>
                          )}
                        </button>
                        <div className="planner-search-actions">
                          {res.resortId && (
                            <button
                              type="button"
                              className="planner-btn is-sm is-primary"
                              onClick={() => onOpenResort(res.resortId!)}
                            >
                              {msg.search.openResort}
                            </button>
                          )}
                          <button
                            type="button"
                            className="planner-btn is-sm"
                            onClick={() => {
                              void appendWaypoint(res.lat, res.lon, {
                                name: res.name,
                                elevation: res.elevation,
                              });
                              mapRef.current?.flyTo({
                                center: [res.lon, res.lat],
                                zoom: Math.max(mapRef.current.getZoom(), 11.8),
                              });
                              setSearchOpen(false);
                            }}
                          >
                            + {msg.search.addPoint}
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Top-right: Unified Controls (Spec §15.3 / §15.4) */}
          <div className="planner-map-topright">
            {embedMode && (
              <span className="planner-status-capsule">{msg.onlineCapsule}</span>
            )}
            <div className="planner-ctrl-stack">
              <button
                type="button"
                className="planner-ctrl-btn"
                title={msg.controls.compass}
                aria-label={msg.controls.compass}
                onClick={() => mapRef.current?.easeTo({ bearing: 0, duration: 300 })}
              >
                <CompassNeedleIcon bearing={bearing} size={24} />
              </button>
              <button
                type="button"
                className={`planner-ctrl-btn ${is3d ? 'active' : ''}`}
                title={is3d ? msg.controls.toggle2d : msg.controls.toggle3d}
                onClick={handleToggle3d}
              >
                {is3d ? msg.controls.toggle3d : msg.controls.toggle2d}
              </button>
              <button
                type="button"
                className={`planner-ctrl-btn ${showContours ? 'active' : ''}`}
                title={msg.controls.contours}
                aria-label={msg.controls.contours}
                aria-pressed={showContours}
                onClick={() => setShowContours((v) => !v)}
              >
                <ContourIcon size={22} />
              </button>
              <button
                type="button"
                className={`planner-ctrl-btn ${
                  gpsState === 'locating'
                    ? 'is-locating'
                    : gpsState === 'active' || bridgeState.userLocation
                      ? 'is-located'
                      : ''
                }`}
                aria-pressed={gpsState === 'active' || gpsState === 'locating'}
                title={msg.controls.locate}
                aria-label={msg.controls.locate}
                onClick={() => handleUseMyLocation(false)}
              >
                <GoogleMyLocationIcon size={22} />
              </button>
              <button
                type="button"
                className={`planner-ctrl-btn ${layerPopoverOpen ? 'active' : ''}`}
                title={msg.controls.layers}
                aria-label={msg.controls.layers}
                onClick={() => setLayerPopoverOpen((v) => !v)}
              >
                <GoogleLayersIcon size={22} />
              </button>
              {embedMode && (
                <>
                  <button
                    type="button"
                    className={`planner-ctrl-btn planner-ctrl-watch ${bridgeState.watchActive ? 'is-watch-active' : ''}`}
                    title={bridgeState.watchActive ? msg.controls.watchActive : msg.controls.watch}
                    aria-label={bridgeState.watchActive ? msg.controls.watchActive : msg.controls.watch}
                    onClick={() => window.AndroidHost?.onOpenWatch?.()}
                  >
                    {/* 38 px wide: green says that it is on, the longer name is read aloud */}
                    {msg.controls.watch}
                  </button>
                  <button
                    type="button"
                    className="planner-ctrl-btn planner-ctrl-sos"
                    title={msg.controls.sos}
                    aria-label={msg.controls.sos}
                    onClick={() => window.AndroidHost?.onOpenSos?.()}
                  >
                    {msg.controls.sos}
                  </button>
                </>
              )}
            </div>

            {layerPopoverOpen && (
              <div className="planner-layer-popover">
                <span className="planner-layer-title">{msg.controls.baseMap}</span>
                <div className="planner-basemap-grid">
                  <button
                    type="button"
                    className={`planner-btn is-sm planner-basemap-full ${baseMap === 'maptiler-sat' ? 'is-primary' : ''}`}
                    onClick={() => handleBaseMapChange('maptiler-sat')}
                  >
                    {msg.controls.baseSatellite}
                  </button>
                  <button
                    type="button"
                    className={`planner-btn is-sm planner-basemap-full ${baseMap === 'maptiler-winter' ? 'is-primary' : ''}`}
                    onClick={() => handleBaseMapChange('maptiler-winter')}
                  >
                    {msg.controls.baseWinter}
                  </button>
                  {(['osm', 'gsi-std'] as const).map((bm) => (
                    <button
                      key={bm}
                      type="button"
                      className={`planner-btn is-sm ${baseMap === bm ? 'is-primary' : ''}`}
                      onClick={() => handleBaseMapChange(bm)}
                    >
                      {bm === 'gsi-std' ? msg.controls.baseGsiStd : msg.controls.baseOsm}
                    </button>
                  ))}
                </div>

                {(baseMap === 'maptiler-sat' || baseMap === 'maptiler-winter') && (
                  <div className="planner-key-box">
                    <div className="planner-key-hint">
                      {isMapTilerActive
                        ? msg.controls.maptilerActiveHint
                        : msg.controls.maptilerUsingEsriHint}
                    </div>
                    <label className="planner-metric-label" htmlFor="maptiler-key-input">
                      {msg.controls.maptilerKeyLabel}
                    </label>
                    <div className="planner-key-row">
                      <input
                        id="maptiler-key-input"
                        type="password"
                        className="planner-key-input"
                        value={maptilerKeyDraft}
                        placeholder={msg.controls.maptilerKeyPlaceholder}
                        onChange={(e) => setMaptilerKeyDraft(e.target.value)}
                      />
                      <button
                        type="button"
                        className="planner-btn is-sm is-primary"
                        onClick={() => handleApplyMapTilerKey(maptilerKeyDraft)}
                      >
                        {msg.controls.maptilerKeySave}
                      </button>
                      {userMapTilerKey && (
                        <button
                          type="button"
                          className="planner-btn is-sm"
                          onClick={() => handleApplyMapTilerKey('')}
                        >
                          {msg.controls.maptilerKeyClear}
                        </button>
                      )}
                    </div>
                  </div>
                )}

                <span className="planner-layer-title">{msg.controls.overlays}</span>
                <label className="planner-layer-check">
                  <input
                    type="checkbox"
                    checked={showContours}
                    onChange={(e) => setShowContours(e.target.checked)}
                  />
                  <span>{msg.controls.showContours}</span>
                </label>
                <label className="planner-layer-check">
                  <input
                    type="checkbox"
                    checked={showSkiPistes}
                    onChange={(e) => setShowSkiPistes(e.target.checked)}
                  />
                  <span>{msg.controls.showSkiPistes}</span>
                </label>
                <label className="planner-layer-check">
                  <input
                    type="checkbox"
                    checked={showResorts}
                    onChange={(e) => setShowResorts(e.target.checked)}
                  />
                  <span>{msg.controls.showResorts}</span>
                </label>
                <label className="planner-layer-check">
                  <input
                    type="checkbox"
                    checked={showPeaks}
                    onChange={(e) => setShowPeaks(e.target.checked)}
                  />
                  <span>{msg.controls.showPeaks}</span>
                </label>
                <label className="planner-layer-check">
                  <input
                    type="checkbox"
                    checked={showSeasonHeatmap}
                    onChange={(e) => setShowSeasonHeatmap(e.target.checked)}
                  />
                  <span>{msg.controls.showSeasonHeatmap}</span>
                </label>
                <button
                  type="button"
                  className="planner-btn is-sm"
                  disabled={loadingPois}
                  onClick={() => void handleLoadAreaPois()}
                >
                  {loadingPois ? msg.controls.loadingAreaPois : msg.controls.loadAreaPois}
                </button>
              </div>
            )}
          </div>

          {/* Ski Resort Summary Card (explicit button to enter Three.js offline view) */}
          {selectedResort && (
            <div className="planner-popup-card">
              <div className="planner-popup-head">
                <div>
                  <h3 className="planner-popup-title">
                    {getLocalizedResortName(
                      selectedResort.resort.id,
                      selectedResort.resort.name,
                      locale,
                    )}
                  </h3>
                  <div className="planner-popup-sub">
                    {getPrefectureDisplayName(selectedResort.resort.regionName, locale)} ·{' '}
                    {format(msg.resortPopup.elevation, {
                      bot: selectedResort.loc.botEle,
                      top: selectedResort.loc.topEle,
                    })}
                  </div>
                </div>
                <button
                  type="button"
                  className="planner-wp-del"
                  onClick={() => setSelectedResort(null)}
                >
                  ×
                </button>
              </div>

              <div className="planner-popup-weather">
                {selectedResort.loading && (
                  <span className="planner-popup-sub">{msg.resortPopup.loadingWeather}</span>
                )}
                {!selectedResort.loading && !selectedResort.weather && (
                  <span className="planner-popup-sub">{msg.resortPopup.noWeather}</span>
                )}
                {selectedResort.weather && (
                  <>
                    <span className="planner-popup-pill">
                      {msg.resortPopup.temp}{' '}
                      {selectedResort.weather.current?.tempC !== null &&
                      selectedResort.weather.current?.tempC !== undefined
                        ? `${selectedResort.weather.current.tempC.toFixed(1)}°C`
                        : '—'}
                    </span>
                    <span className="planner-popup-pill">
                      {msg.resortPopup.snow24h} {Math.round(selectedResort.weather.next24hSnowCm)} cm
                    </span>
                    <span className="planner-popup-pill">
                      {msg.resortPopup.snow14d} {Math.round(selectedResort.weather.totalSnow14dCm)} cm
                    </span>
                  </>
                )}
              </div>

              <div className="planner-popup-actions">
                <button
                  type="button"
                  className="planner-btn is-primary"
                  style={{ flex: 1 }}
                  onClick={() => onOpenResort(selectedResort.resort.id)}
                >
                  {msg.resortPopup.enter3d}
                </button>
                <button
                  type="button"
                  className="planner-btn"
                  onClick={() => {
                    void appendWaypoint(selectedResort.loc.lat, selectedResort.loc.lon, {
                      name: getLocalizedResortName(
                        selectedResort.resort.id,
                        selectedResort.resort.name,
                        locale,
                      ),
                      elevation: selectedResort.loc.midEle,
                    });
                    setSelectedResort(null);
                  }}
                >
                  {msg.resortPopup.addToRoute}
                </button>
              </div>
            </div>
          )}

          {/* Mountain POI Popup Card */}
          {selectedPoi && (
            <div className="planner-popup-card">
              <div className="planner-popup-head">
                <div>
                  <h3 className="planner-popup-title">{selectedPoi.name[locale === 'fr' ? 'en' : locale]}</h3>
                  <div className="planner-popup-sub">
                    {msg.poiPopup[selectedPoi.kind]}
                    {selectedPoi.elevation ? ` · ${selectedPoi.elevation} m` : ''}
                    {selectedPoi.prefecture ? ` · ${selectedPoi.prefecture}` : ''}
                  </div>
                </div>
                <button
                  type="button"
                  className="planner-wp-del"
                  onClick={() => setSelectedPoi(null)}
                >
                  ×
                </button>
              </div>
              <div className="planner-popup-actions">
                <button
                  type="button"
                  className="planner-btn is-primary"
                  style={{ flex: 1 }}
                  onClick={() => {
                    void appendWaypoint(selectedPoi.lat, selectedPoi.lon, {
                      name: selectedPoi.name[locale === 'fr' ? 'en' : locale],
                      elevation: selectedPoi.elevation,
                    });
                    setSelectedPoi(null);
                  }}
                >
                  {msg.poiPopup.addToRoute}
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Bottom Dock: Interactive Elevation Profile & Route Weather */}
        <section className="planner-dock">
          <div className="planner-dock-tabs">
            <div className="planner-dock-tab-group">
              <button
                type="button"
                className={`planner-dock-tab ${dockTab === 'elevation' && dockOpen ? 'active' : ''}`}
                onClick={() => {
                  setDockTab('elevation');
                  setDockOpen(true);
                }}
              >
                {msg.dock.elevationTab}
              </button>
              <button
                type="button"
                className={`planner-dock-tab ${dockTab === 'weather' && dockOpen ? 'active' : ''}`}
                onClick={() => {
                  setDockTab('weather');
                  setDockOpen(true);
                }}
              >
                {msg.dock.weatherTab}
              </button>
            </div>
            <button
              type="button"
              className="planner-btn is-sm"
              onClick={() => setDockOpen((v) => !v)}
            >
              {dockOpen ? `▾ ${msg.dock.collapse}` : `▴ ${msg.dock.expand}`}
            </button>
          </div>

          {dockOpen && (
            <div className="planner-dock-body">
              {dockTab === 'elevation' ? (
                <ElevationProfile
                  days={days}
                  msg={msg.elevation}
                  onHoverPoint={handleHoverProfilePoint}
                />
              ) : (
                <RouteWeatherPanel
                  days={days}
                  msg={msg.weather}
                  dayMsgTitle={msg.day.title}
                  locale={locale}
                />
              )}
            </div>
          )}
        </section>
      </div>

      {/* Saved Routes & Settings Modal */}
      {modalOpen && (
        <div
          className="planner-modal-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget) setModalOpen(false);
          }}
        >
          <div className="planner-modal">
            <div className="planner-modal-head">
              <h3>{msg.modal.savedTitle}</h3>
              <button
                type="button"
                className="planner-btn is-sm"
                onClick={() => setModalOpen(false)}
              >
                {msg.modal.close}
              </button>
            </div>
            <div className="planner-modal-body">
              {savedRoutes.length === 0 ? (
                <div className="planner-mode-hint">{msg.modal.noSavedRoutes}</div>
              ) : (
                savedRoutes.map((sr) => (
                  <div key={sr.id} className="planner-saved-item">
                    <div className="planner-saved-info">
                      <strong>{sr.title}</strong>
                      <span>
                        {format(msg.modal.waypointsCount, { n: sr.waypoints.length })} ·{' '}
                        {new Date(sr.updatedAt).toLocaleDateString()}
                      </span>
                    </div>
                    <button
                      type="button"
                      className="planner-btn is-sm is-primary"
                      onClick={() => handleLoadSavedRoute(sr)}
                    >
                      {msg.modal.load}
                    </button>
                    <button
                      type="button"
                      className="planner-btn is-sm is-danger"
                      onClick={() => setSavedRoutes(deleteRouteFromLibrary(sr.id))}
                    >
                      {msg.modal.delete}
                    </button>
                  </div>
                ))
              )}

              <div className="planner-summary-card">
                <strong style={{ fontSize: 12.5 }}>{msg.modal.settingsTitle}</strong>
                <label className="planner-metric-label" htmlFor="ors-key-input">
                  {msg.modal.orsKeyLabel}
                </label>
                <div style={{ display: 'flex', gap: 6 }}>
                  <input
                    id="ors-key-input"
                    type="password"
                    className="planner-title-input"
                    style={{ height: 30, fontSize: 12 }}
                    value={orsKeyInput}
                    placeholder="Optional ORS API key"
                    onChange={(e) => setOrsKeyInput(e.target.value)}
                  />
                  <button
                    type="button"
                    className="planner-btn is-sm is-primary"
                    onClick={() => {
                      saveOrsApiKey(orsKeyInput);
                      setOrsApiKey(orsKeyInput.trim());
                      showToast(msg.savedToast);
                    }}
                  >
                    {msg.modal.saveKey}
                  </button>
                </div>
                <p className="planner-mode-hint">{msg.modal.orsKeyHint}</p>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default ExplorePlannerPage;
