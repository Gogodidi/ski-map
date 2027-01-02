import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type RefObject,
} from 'react';
import * as THREE from 'three';
import type {
  BridgeNavOverlay,
  BridgePlanInteractionMode,
  BridgePlanWaypoint,
} from '../../core/androidBridge.ts';
import { downloadGpx, parseGpxToRoute } from '../../planner/gpx.ts';
import {
  deleteRouteFromLibrary,
  listSavedRoutes,
  saveRouteToLibrary,
} from '../../planner/routeStorage.ts';
import {
  buildSkiDaySchedule,
  computeNavigationTick,
  computeSkiRouteMetrics,
  createInitialNavigationState,
  skiWaypointsToSavedRoute,
  type SkiRouteMetrics,
  type WebNavigationState,
} from '../../planner/webNavigationEngine.ts';
import type { DaySchedule, SavedRoute, ScheduledTrackPoint } from '../../types/route.ts';
import { cx } from '../cx.ts';
import { useFormat, useMessages } from '../i18n.tsx';
import type { PlannerMessages, Resort3dMessages, SeasonHeatmapMessages, SupportedLocale } from '../locales.ts';
import { SeasonHeatmapPanel, type SeasonHeatmapController } from './SeasonHeatmapPanel.tsx';
import { ElevationProfile } from '../planner/ElevationProfile.tsx';
import { ReliveReplayOverlay } from '../planner/ReliveReplayOverlay.tsx';
import {
  getActiveThreeReliveContext,
  subscribeThreeReliveContext,
  type TeamOverlayContext,
} from '../../engine/teamOverlay.ts';
import { computeThreeCameraState, type ThreeCameraState } from '../../engine/threeReliveCamera.ts';
import { createThreeReliveTrail, type ThreeReliveTrailController } from '../../engine/threeReliveTrail.ts';
import {
  DEFAULT_CAMERA_OFFSETS,
  buildReliveTimeline,
  parseGpxToRawTrack,
  processReliveTrack,
  sampleReliveTimeline,
  type RawTrackPoint,
  type ReliveTrackSummary,
  type ReliveCameraOffsets,
  type ReliveColorMode,
  type ReliveFocusMode,
  type ReliveFrameSample,
} from '../../planner/reliveTrackProcessor.ts';
import { useReliveMediaAndProjects } from '../../planner/useReliveMediaAndProjects.ts';
import {
  computeMediaFocusWeight,
  DEFAULT_MEDIA_DISPLAY_MODE,
  findActiveMediaAt,
  resolveMediaAnchorCoords,
  type ActiveMediaOverlay,
  type ProjectedMediaPin,
  type ReliveMediaDisplayMode,
  type ReliveMediaItem,
} from '../../planner/reliveMedia.ts';
import type { ReliveProjectRecord } from '../../planner/reliveProjectStore.ts';
import {
  exportReliveVideo,
  sendExportToAndroidHost,
  triggerBrowserDownload,
  type ReliveAspectRatio,
} from '../../planner/reliveExporter.ts';
import { buildReliveSharePayload, createShareableReplayLink } from '../../planner/reliveShareLink.ts';
import { ensureSkiResortBridge, isAndroidEmbedMode } from '../../core/androidBridge.ts';
import './skiResortPlanner.css';

export interface ExternalSkiPlanImport {
  seq: number;
  title: string;
  waypoints: BridgePlanWaypoint[];
}

export interface SkiResortViewerHandle {
  on: (event: string, cb: (payload: unknown) => void) => () => void;
  setPlanInteractionMode?: (mode: BridgePlanInteractionMode) => void;
  setSkiPlanWaypoints?: (waypoints: BridgePlanWaypoint[]) => void;
  undoSkiPlan?: () => void;
  reverseSkiPlan?: () => void;
  clearSkiPlan?: () => void;
  setCamera?: (camera: { mode: 'overview' }) => void;
  setNavigationRoute?: (nav: BridgeNavOverlay | null) => void;
  setPlanHoverPoint?: (pt: { lat: number; lon: number; ele?: number } | null) => void;
  setUserLocation?: (loc: {
    lat: number;
    lon: number;
    ele?: number;
    heading?: number;
    accuracy?: number;
  } | null) => void;
}

export interface UseSkiResortPlannerOptions {
  enabled: boolean;
  resortId: string;
  resortName: string;
  viewer: SkiResortViewerHandle | null;
  m: Resort3dMessages['skiPlanner'];
  externalImport: ExternalSkiPlanImport | null;
  onClearExternalImport: () => void;
  onToast: (text: string) => void;
  onNavStarted?: () => void;
}

export interface SkiResortPlannerController {
  m: Resort3dMessages['skiPlanner'];
  title: string;
  setTitle: (v: string) => void;
  waypoints: BridgePlanWaypoint[];
  metrics: SkiRouteMetrics;
  daySchedules: DaySchedule[];
  interactionMode: BridgePlanInteractionMode;
  setInteractionMode: (mode: BridgePlanInteractionMode) => void;
  savedRoutes: SavedRoute[];
  savedOpen: boolean;
  toggleSavedOpen: () => void;
  elevOpen: boolean;
  setElevOpen: (v: boolean) => void;
  navState: WebNavigationState | null;
  navCollapsed: boolean;
  setNavCollapsed: (v: boolean) => void;
  fileInputRef: RefObject<HTMLInputElement>;
  undo: () => void;
  reverse: () => void;
  clear: () => void;
  updateWaypoint: (idx: number, patch: Partial<BridgePlanWaypoint>) => void;
  deleteWaypoint: (idx: number) => void;
  saveRoute: () => void;
  loadRoute: (route: SavedRoute) => void;
  deleteSaved: (routeId: string) => void;
  importGpxFile: (e: ChangeEvent<HTMLInputElement>) => Promise<void>;
  exportGpx: () => void;
  startNav: () => void;
  skipNavWaypoint: () => void;
  stopNav: () => void;
  hoverElevation: (pt: ScheduledTrackPoint | null) => void;
  reliveOpen: boolean;
  relivePlaying: boolean;
  reliveElapsedSec: number;
  reliveTotalSec: number;
  reliveSample: ReliveFrameSample | null;
  reliveTargetDurationSec: number | null;
  relivePlaybackRate: number;
  reliveColorMode: ReliveColorMode;
  reliveSkipLifts: boolean;
  relivePrivacyMaskM: number;
  reliveFocusMode: ReliveFocusMode;
  reliveFocusParticipantId?: string;
  reliveParticipants: ReturnType<typeof processReliveTrack>[];
  openRelive: () => void;
  closeRelive: () => void;
  toggleRelivePlay: () => void;
  seekRelive: (sec: number) => void;
  setReliveTargetDuration: (sec: number | null) => void;
  setRelivePlaybackRate: (rate: number) => void;
  setReliveColorMode: (mode: ReliveColorMode) => void;
  setReliveSkipLifts: (skip: boolean) => void;
  setRelivePrivacyMask: (meters: number) => void;
  setReliveFocus: (mode: ReliveFocusMode, participantId?: string) => void;
  importReliveGpx: (file: File) => Promise<void>;
  reliveMedia: ReturnType<typeof useReliveMediaAndProjects>;
  reliveExporting: boolean;
  reliveExportProgress: number;
  reliveExportAspect: ReliveAspectRatio;
  reliveIncludeGpx: boolean;
  setReliveExportAspect: (aspect: ReliveAspectRatio) => void;
  setReliveIncludeGpx: (include: boolean) => void;
  exportRelive: () => Promise<void>;
  cancelReliveExport: () => void;
  shareReliveLink: () => Promise<void>;
  reliveCamOffsets: ReliveCameraOffsets;
  setReliveCamOffsets: (next: ReliveCameraOffsets) => void;
  resetReliveCamera: () => void;
  reliveCinematicCamera: boolean;
  setReliveCinematicCamera: (enabled: boolean) => void;
  reliveMediaDisplayMode: ReliveMediaDisplayMode;
  setReliveMediaDisplayMode: (mode: ReliveMediaDisplayMode) => void;
  reliveProjectedPins: ProjectedMediaPin[];
  seekReliveMediaItem: (item: ReliveMediaItem) => void;
}

const formatDistShort = (meters: number): string => {
  if (!Number.isFinite(meters) || meters <= 0) return '0 m';
  if (meters >= 1000) return `${(meters / 1000).toFixed(2)} km`;
  return `${Math.round(meters)} m`;
}

function formatDurationShort(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return '0 min';
  const totalMin = Math.max(1, Math.round(sec / 60));
  if (totalMin < 60) return `${totalMin} min`;
  const h = Math.floor(totalMin / 60);
  const mm = totalMin % 60;
  return mm > 0 ? `${h}h ${mm}m` : `${h}h`;
}

function makeRouteId(resortId: string): string {
  return `ski-${resortId}-${Date.now().toString(36)}`;
}

function isTrackWithinResortBounds(
  points: ReadonlyArray<{ lat: number; lon: number }>,
  ctx: TeamOverlayContext,
): boolean {
  if (points.length < 2) return false;
  const limit = (ctx.nearRadius && ctx.nearRadius > 0 ? ctx.nearRadius : 4096) * 1.02;
  for (const pt of points) {
    const [wx, wz] = ctx.toWorld(pt.lat, pt.lon);
    if (!Number.isFinite(wx) || !Number.isFinite(wz)) return false;
    if (Math.abs(wx) > limit || Math.abs(wz) > limit) return false;
  }
  return true;
}

export function useSkiResortPlanner({
  enabled,
  resortId,
  resortName,
  viewer,
  m,
  externalImport,
  onClearExternalImport,
  onToast,
  onNavStarted,
}: UseSkiResortPlannerOptions): SkiResortPlannerController {
  const [elevOpen, setElevOpen] = useState(false);
  const [savedOpen, setSavedOpen] = useState(false);
  const [interactionMode, setInteractionMode] = useState<BridgePlanInteractionMode>('browse');
  const [title, setTitle] = useState(`${resortName} Plan`);
  const [activeRouteId, setActiveRouteId] = useState<string>(() => makeRouteId(resortId));
  const [waypoints, setWaypoints] = useState<BridgePlanWaypoint[]>([]);
  const [savedRoutes, setSavedRoutes] = useState<SavedRoute[]>(() =>
    listSavedRoutes().filter((r) => r.activityType === 'ski'),
  );

  // Live navigation state
  const [navState, setNavState] = useState<WebNavigationState | null>(null);
  const [navCollapsed, setNavCollapsed] = useState(false);

  // Relive 3D replay state (Three.js offline pack engine)
  const [reliveRawTracks, setReliveRawTracks] = useState<
    Array<{
      id: string;
      name: string;
      color: string;
      isSelf: boolean;
      smoothWindow?: number;
      points: RawTrackPoint[];
      summary?: ReliveTrackSummary;
      turnsEstimated?: boolean;
    }>
  >([]);
  const [reliveOpen, setReliveOpen] = useState(false);
  const reliveOpenRef = useRef(reliveOpen);
  reliveOpenRef.current = reliveOpen;
  const [relivePlaying, setRelivePlaying] = useState(false);
  const [reliveElapsedSec, setReliveElapsedSec] = useState(0);
  const [reliveTargetDurationSec, setReliveTargetDurationSec] = useState<number | null>(30);
  const [relivePlaybackRate, setRelivePlaybackRate] = useState<number>(2);
  const [reliveColorMode, setReliveColorMode] = useState<ReliveColorMode>('speed');
  const [reliveSkipLifts, setReliveSkipLifts] = useState<boolean>(false);
  const [relivePrivacyMaskM, setRelivePrivacyMaskM] = useState<number>(0);
  const [reliveFocusMode, setReliveFocusMode] = useState<ReliveFocusMode>('self');
  const [reliveFocusParticipantId, setReliveFocusParticipantId] = useState<string | undefined>();
  const [reliveSample, setReliveSample] = useState<ReliveFrameSample | null>(null);
  const [reliveExporting, setReliveExporting] = useState(false);
  const [reliveExportProgress, setReliveExportProgress] = useState(0);
  const [reliveExportAspect, setReliveExportAspect] = useState<ReliveAspectRatio>('9:16');
  const [reliveIncludeGpx, setReliveIncludeGpx] = useState(true);
  const [reliveCamOffsets, setReliveCamOffsets] = useState<ReliveCameraOffsets>({ ...DEFAULT_CAMERA_OFFSETS });
  const reliveCamOffsetsRef = useRef<ReliveCameraOffsets>(reliveCamOffsets);
  reliveCamOffsetsRef.current = reliveCamOffsets;
  const [reliveCinematicCamera, setReliveCinematicCamera] = useState(true);
  const reliveCinematicCameraRef = useRef(reliveCinematicCamera);
  reliveCinematicCameraRef.current = reliveCinematicCamera;
  const [reliveMediaDisplayMode, setReliveMediaDisplayMode] = useState<ReliveMediaDisplayMode>(
    DEFAULT_MEDIA_DISPLAY_MODE,
  );
  const reliveMediaDisplayModeRef = useRef<ReliveMediaDisplayMode>(reliveMediaDisplayMode);
  reliveMediaDisplayModeRef.current = reliveMediaDisplayMode;
  const reliveMediaItemsRef = useRef<ReliveMediaItem[]>([]);
  const [reliveProjectedPins, setReliveProjectedPins] = useState<ProjectedMediaPin[]>([]);
  const relivePlayingRef = useRef(relivePlaying);
  relivePlayingRef.current = relivePlaying;
  const reliveOutOfBoundsMsgRef = useRef('');
  const [threeCtxVersion, setThreeCtxVersion] = useState(0);
  const reliveExportAbortRef = useRef<AbortController | null>(null);
  const reliveTrailRef = useRef<ThreeReliveTrailController | null>(null);
  const reliveCamRef = useRef<ThreeCameraState | null>(null);
  const reliveRafRef = useRef<number | null>(null);
  const reliveElapsedRef = useRef<number>(0);
  const reliveLastMsRef = useRef<number>(0);
  const headingRef = useRef<number | null>(null);
  const watchIdRef = useRef<number | null>(null);
  const navOwnedGpsRef = useRef(false);
  const waypointsRef = useRef<BridgePlanWaypoint[]>(waypoints);
  waypointsRef.current = waypoints;
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const onNavStartedRef = useRef(onNavStarted);
  onNavStartedRef.current = onNavStarted;
  const onToastRef = useRef(onToast);
  onToastRef.current = onToast;
  const onClearExternalImportRef = useRef(onClearExternalImport);
  onClearExternalImportRef.current = onClearExternalImport;

  const metrics = useMemo(() => computeSkiRouteMetrics(waypoints), [waypoints]);
  const daySchedules = useMemo(() => buildSkiDaySchedule(waypoints), [waypoints]);

  // Reset title/route id when switching resorts
  useEffect(() => {
    setTitle(`${resortName} Plan`);
    setActiveRouteId(makeRouteId(resortId));
  }, [resortId, resortName]);

  // Listen to 3D overlay waypoint changes (tap / draw / drag / undo / reverse / clear)
  useEffect(() => {
    if (!enabled || !viewer) return;
    const off = viewer.on('skiPlanChanged', (payload) => {
      if (Array.isArray(payload)) {
        setWaypoints(payload as BridgePlanWaypoint[]);
      }
    });
    return () => {
      off();
    };
  }, [enabled, viewer]);

  // Sync interaction mode to 3D overlay even when panel is folded or on another tab
  useEffect(() => {
    if (!enabled || !viewer) return;
    viewer.setPlanInteractionMode?.(!navState?.isActive ? interactionMode : 'browse');
  }, [enabled, viewer, interactionMode, navState?.isActive]);

  // Clean up overlay & geolocation on unmount / viewer change
  useEffect(() => {
    return () => {
      if (enabled && viewer) {
        viewer.setPlanInteractionMode?.('browse');
        viewer.setPlanHoverPoint?.(null);
        viewer.setNavigationRoute?.(null);
      }
      if (watchIdRef.current !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
      if (navOwnedGpsRef.current && viewer) {
        navOwnedGpsRef.current = false;
        viewer.setUserLocation?.(null);
      }
    };
  }, [enabled, viewer]);

  // Push incoming auto-route conversion into the planner
  useEffect(() => {
    if (!enabled || !viewer || !externalImport) return;
    const nextWps = externalImport.waypoints.map((w) => ({ ...w }));
    setTitle(externalImport.title || `${resortName} Plan`);
    setActiveRouteId(makeRouteId(resortId));
    setWaypoints(nextWps);
    setInteractionMode('browse');
    setElevOpen(nextWps.length >= 2);
    viewer.setSkiPlanWaypoints?.(nextWps);
    onToastRef.current(m.convertedToast);
    onClearExternalImportRef.current();
  }, [
    enabled,
    externalImport,
    resortId,
    resortName,
    viewer,
    m.convertedToast,
  ]);

  // Sync navigation overlay into Three.js scene
  useEffect(() => {
    if (!enabled || !viewer) return;
    if (!navState || !navState.isActive) {
      viewer.setNavigationRoute?.(null);
      return;
    }
    viewer.setNavigationRoute?.({
      routeId: navState.routeId,
      title: navState.title,
      activityType: 'ski',
      waypoints: navState.waypoints,
      activeWaypointIndex: navState.targetIndex,
    });
  }, [enabled, viewer, navState]);

  // Manage live geolocation + compass heading during active navigation
  useEffect(() => {
    if (!enabled || !viewer || !navState?.isActive) {
      if (watchIdRef.current !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
      return;
    }

    const onOrientation = (ev: DeviceOrientationEvent) => {
      const webkitHeading = (ev as unknown as { webkitCompassHeading?: number }).webkitCompassHeading;
      if (typeof webkitHeading === 'number' && Number.isFinite(webkitHeading)) {
        headingRef.current = webkitHeading;
      } else if (typeof ev.alpha === 'number' && Number.isFinite(ev.alpha)) {
        headingRef.current = (360 - ev.alpha) % 360;
      }
    };
    window.addEventListener('deviceorientation', onOrientation);

    if (typeof navigator !== 'undefined' && navigator.geolocation) {
      watchIdRef.current = navigator.geolocation.watchPosition(
        (pos) => {
          const loc = {
            lat: pos.coords.latitude,
            lon: pos.coords.longitude,
            ele: Number.isFinite(pos.coords.altitude) ? (pos.coords.altitude as number) : undefined,
            heading:
              typeof pos.coords.heading === 'number' && Number.isFinite(pos.coords.heading)
                ? pos.coords.heading
                : undefined,
            accuracy: pos.coords.accuracy,
          };
          navOwnedGpsRef.current = true;
          viewer.setUserLocation?.(loc);
          setNavState((prev) =>
            prev ? computeNavigationTick(prev, loc, headingRef.current) : prev,
          );
        },
        () => {
          onToastRef.current(m.gpsUnavailable);
        },
        { enableHighAccuracy: true, maximumAge: 2000, timeout: 10000 },
      );
    } else {
      onToastRef.current(m.gpsUnavailable);
    }

    return () => {
      window.removeEventListener('deviceorientation', onOrientation);
      if (watchIdRef.current !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
    };
  }, [enabled, navState?.isActive, viewer, m.gpsUnavailable]);

  const updateWaypoint = useCallback(
    (idx: number, patch: Partial<BridgePlanWaypoint>) => {
      const next = waypointsRef.current.map((wp, i) => (i === idx ? { ...wp, ...patch } : wp));
      waypointsRef.current = next;
      setWaypoints(next);
      viewer?.setSkiPlanWaypoints?.(next);
    },
    [viewer],
  );

  const deleteWaypoint = useCallback(
    (idx: number) => {
      const next = waypointsRef.current.filter((_, i) => i !== idx);
      waypointsRef.current = next;
      setWaypoints(next);
      viewer?.setSkiPlanWaypoints?.(next);
    },
    [viewer],
  );

  const undo = useCallback(() => {
    viewer?.undoSkiPlan?.();
  }, [viewer]);

  const reverse = useCallback(() => {
    viewer?.reverseSkiPlan?.();
  }, [viewer]);

  const clear = useCallback(() => {
    viewer?.clearSkiPlan?.();
  }, [viewer]);

  const saveRoute = useCallback(() => {
    if (waypoints.length < 2) return;
    const saved = skiWaypointsToSavedRoute(
      activeRouteId,
      title.trim() || `${resortName} Plan`,
      waypoints,
    );
    const updated = saveRouteToLibrary(saved);
    setSavedRoutes(updated.filter((r) => r.activityType === 'ski'));
    onToast(m.savedToast);
  }, [activeRouteId, title, resortName, waypoints, onToast, m.savedToast]);

  const toggleSavedOpen = useCallback(() => {
    setSavedRoutes(listSavedRoutes().filter((r) => r.activityType === 'ski'));
    setSavedOpen((v) => !v);
  }, []);

  const loadRoute = useCallback(
    (route: SavedRoute) => {
      const nextWps: BridgePlanWaypoint[] = route.waypoints.map((w, i) => ({
        id: w.id || `wp_${i}`,
        lat: w.lat,
        lon: w.lon,
        ele: w.ele || 0,
        name: w.name || `P${i + 1}`,
        note: w.note,
      }));
      const ctx = getActiveThreeReliveContext();
      if (ctx && !isTrackWithinResortBounds(nextWps, ctx)) {
        onToast(reliveOutOfBoundsMsgRef.current || m.importErrorToast);
        return;
      }
      setActiveRouteId(route.id);
      setTitle(route.title || `${resortName} Plan`);
      setWaypoints(nextWps);
      viewer?.setSkiPlanWaypoints?.(nextWps);
      setSavedOpen(false);
      setElevOpen(nextWps.length >= 2);
      onToast(m.loadedToast);
    },
    [resortName, viewer, onToast, m.loadedToast],
  );

  const deleteSaved = useCallback((routeId: string) => {
    const next = deleteRouteFromLibrary(routeId);
    setSavedRoutes(next.filter((r) => r.activityType === 'ski'));
  }, []);

  const importGpxFile = useCallback(
    async (e: ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;
      try {
        const xml = await file.text();
        const parsed = parseGpxToRoute(xml);
        const legPoints = parsed.legs.flatMap((l) => l.points);
        let nextWps: BridgePlanWaypoint[];
        if (parsed.waypoints.length <= 2 && legPoints.length > 2) {
          const maxPts = 40;
          const sampled: typeof legPoints = [];
          if (legPoints.length <= maxPts) {
            sampled.push(...legPoints);
          } else {
            for (let i = 0; i < maxPts; i++) {
              const idx = Math.round((i * (legPoints.length - 1)) / (maxPts - 1));
              sampled.push(legPoints[idx]);
            }
          }
          nextWps = sampled.map((pt, i) => ({
            id: `gpx_${i}`,
            lat: pt.lat,
            lon: pt.lon,
            ele: pt.ele || 0,
            name:
              i === 0
                ? parsed.waypoints[0]?.name || 'P1'
                : i === sampled.length - 1
                  ? parsed.waypoints[parsed.waypoints.length - 1]?.name || `P${i + 1}`
                  : `P${i + 1}`,
          }));
        } else {
          nextWps = parsed.waypoints.map((w, i) => ({
            id: w.id || `gpx_${i}`,
            lat: w.lat,
            lon: w.lon,
            ele: w.ele || 0,
            name: w.name || `P${i + 1}`,
            note: w.note,
          }));
        }
        if (nextWps.length === 0) {
          onToast(m.importErrorToast);
          return;
        }
        const ctx = getActiveThreeReliveContext();
        if (ctx && !isTrackWithinResortBounds(nextWps, ctx)) {
          onToast(reliveOutOfBoundsMsgRef.current || m.importErrorToast);
          return;
        }
        setActiveRouteId(makeRouteId(resortId));
        setTitle(parsed.title || file.name.replace(/\.gpx$/i, ''));
        setWaypoints(nextWps);
        viewer?.setSkiPlanWaypoints?.(nextWps);
        setElevOpen(nextWps.length >= 2);
        onToast(m.importedToast);
      } catch {
        onToast(m.importErrorToast);
      }
    },
    [resortId, viewer, onToast, m.importedToast, m.importErrorToast],
  );

  const exportGpx = useCallback(() => {
    if (waypoints.length === 0) return;
    const saved = skiWaypointsToSavedRoute(
      activeRouteId,
      title.trim() || `${resortName} Plan`,
      waypoints,
    );
    downloadGpx(saved, daySchedules);
  }, [activeRouteId, title, resortName, waypoints, daySchedules]);

  const startNav = useCallback(() => {
    if (waypoints.length < 2) return;
    const ctx = getActiveThreeReliveContext();
    if (ctx && !isTrackWithinResortBounds(waypoints, ctx)) {
      onToast(reliveOutOfBoundsMsgRef.current || m.importErrorToast);
      return;
    }
    setInteractionMode('browse');
    setNavCollapsed(false);
    setNavState(
      createInitialNavigationState(activeRouteId, title.trim() || `${resortName} Plan`, waypoints),
    );
    onNavStartedRef.current?.();
  }, [waypoints, activeRouteId, title, resortName, onToast, m.importErrorToast]);

  const skipNavWaypoint = useCallback(() => {
    setNavState((prev) => {
      if (!prev || prev.targetIndex >= prev.waypoints.length - 1) return prev;
      return { ...prev, targetIndex: prev.targetIndex + 1, isArrived: false };
    });
  }, []);

  const stopNav = useCallback(() => {
    setNavState(null);
    setNavCollapsed(false);
    viewer?.setNavigationRoute?.(null);
    if (navOwnedGpsRef.current) {
      navOwnedGpsRef.current = false;
      viewer?.setUserLocation?.(null);
    }
  }, [viewer]);

  const hoverElevation = useCallback(
    (pt: ScheduledTrackPoint | null) => {
      viewer?.setPlanHoverPoint?.(pt ? { lat: pt.lat, lon: pt.lon, ele: pt.ele } : null);
    },
    [viewer],
  );

  const reliveParticipants = useMemo(
    () =>
      reliveRawTracks.map((rt) =>
        processReliveTrack(rt.points, {
          id: rt.id,
          name: rt.name,
          color: rt.color,
          isSelf: rt.isSelf,
          activityMode: 'ski',
          privacyMaskMeters: relivePrivacyMaskM,
          smoothWindow: rt.smoothWindow,
          summary: rt.summary,
          turnsEstimated: rt.turnsEstimated,
        }),
      ),
    [reliveRawTracks, relivePrivacyMaskM],
  );

  const reliveTimeline = useMemo(
    () =>
      buildReliveTimeline(reliveParticipants, {
        targetDurationSec: reliveTargetDurationSec,
        playbackRate: relivePlaybackRate,
        skipLifts: reliveSkipLifts,
      }),
    [reliveParticipants, reliveTargetDurationSec, relivePlaybackRate, reliveSkipLifts],
  );

  const stopRelive = useCallback(() => {
    setRelivePlaying(false);
    setReliveOpen(false);
    if (reliveRafRef.current !== null) {
      cancelAnimationFrame(reliveRafRef.current);
      reliveRafRef.current = null;
    }
    reliveTrailRef.current?.dispose();
    reliveTrailRef.current = null;
    reliveCamRef.current = null;
    setReliveCamOffsets({ ...DEFAULT_CAMERA_OFFSETS });
    setReliveSample(null);
    // Restore static planner pins & blue route
    viewer?.setSkiPlanWaypoints?.(waypointsRef.current);
  }, [viewer]);

  const closeRelive = useCallback(() => {
    const wasOpen = reliveOpenRef.current;
    stopRelive();
    if (wasOpen && isAndroidEmbedMode()) {
      try {
        window.AndroidHost?.onCloseReplay?.();
      } catch {
        // Ignore outside Android WebView
      }
    }
  }, [stopRelive]);

  // Watch Three.js context readiness so Android bridge replays can auto-launch Relive
  useEffect(() => {
    return subscribeThreeReliveContext((ctx) => {
      if (ctx) setThreeCtxVersion((v) => v + 1);
    });
  }, []);

  // Auto-launch full Relive 3D Flight Replay when Android pushes replayTrack or multiReplay
  useEffect(() => {
    if (!isAndroidEmbedMode()) return;
    const bridge = ensureSkiResortBridge();
    let lastKey = '';
    const unsub = bridge.subscribe((st) => {
      const ctx = getActiveThreeReliveContext();
      const multi = st.multiReplay;
      const single = st.replayTrack;
      const key = multi
        ? `m:${multi.title}:${multi.startMs}:${multi.participants?.length ?? 0}`
        : single
          ? `s:${single.points?.length ?? 0}:${single.points?.[0]?.[0] ?? 0}`
          : '';
      if (key === lastKey) return;
      if (!key) {
        lastKey = '';
        // The app keeps this page for the next time the map opens, so leave nothing of the replay behind
        stopRelive();
        viewer?.setCamera?.({ mode: 'overview' });
        return;
      }
      if (!ctx) return; // Wait until Three.js context is ready (threeCtxVersion will re-trigger)
      lastKey = key;

      if (multi && Array.isArray(multi.participants) && multi.participants.length > 0) {
        const tracks = multi.participants
          .filter((p) => Array.isArray(p.points) && p.points.length >= 2)
          .map((p, idx) => ({
            id: p.id || `p${idx}`,
            name: p.name || `Rider ${idx + 1}`,
            color: p.color || '#f97316',
            isSelf: idx === 0,
            points: p.points.map(([epochMs, lat, lon]) => ({
              lat,
              lon,
              ele: ctx.surface(...ctx.toWorld(lat, lon)),
              timeMs: epochMs,
            })),
          }));
        if (tracks.length === 0) return;
        const allInBounds = tracks.every((t) => isTrackWithinResortBounds(t.points, ctx));
        if (!allInBounds) {
          onToastRef.current(reliveOutOfBoundsMsgRef.current || 'Track out of 3D resort bounds');
          return;
        }
        setReliveRawTracks(tracks);
        reliveElapsedRef.current = 0;
        setReliveElapsedSec(0);
        reliveCamRef.current = null;
        setReliveOpen(true);
        setRelivePlaying(true);
      } else if (single && Array.isArray(single.points) && single.points.length >= 2) {
        const pts: RawTrackPoint[] = single.points.map(([epochMs, lat, lon]) => ({
          lat,
          lon,
          ele: ctx.surface(...ctx.toWorld(lat, lon)),
          timeMs: epochMs,
        }));
        if (!isTrackWithinResortBounds(pts, ctx)) {
          onToastRef.current(reliveOutOfBoundsMsgRef.current || 'Track out of 3D resort bounds');
          return;
        }
        setReliveRawTracks([
          { id: 'self', name: resortName, color: '#f97316', isSelf: true, points: pts, summary: single.summary, turnsEstimated: single.turnsEstimated },
        ]);
        reliveElapsedRef.current = 0;
        setReliveElapsedSec(0);
        reliveCamRef.current = null;
        setReliveOpen(true);
        setRelivePlaying(true);
      }
    });
    return () => unsub();
  }, [threeCtxVersion, resortName, viewer, stopRelive]);

  const openRelive = useCallback(() => {
    if (waypoints.length < 2) {
      onToast(m.importErrorToast);
      return;
    }
    const ctx = getActiveThreeReliveContext();
    if (!ctx) {
      onToast('3D viewer not ready');
      return;
    }
    if (!isTrackWithinResortBounds(waypoints, ctx)) {
      onToast(reliveOutOfBoundsMsgRef.current || 'Track exceeds 3D resort bounds');
      return;
    }
    const baseMs = Date.UTC(2026, 1, 1, 9, 0, 0);
    let cursorMs = baseMs;
    const pts: RawTrackPoint[] = waypoints.map((wp, i) => {
      if (i > 0) {
        const prev = waypoints[i - 1];
        const dLat = (wp.lat - prev.lat) * 110950;
        const dLon = (wp.lon - prev.lon) * 111320 * Math.cos((wp.lat * Math.PI) / 180);
        const distM = Math.hypot(dLat, dLon);
        const dEle = (wp.ele || 0) - (prev.ele || 0);
        // Realistic synthetic speeds for planned waypoints: ~14 km/h uphill, ~36 km/h downhill
        const speedMs = dEle > 10 ? 3.8 : 10.0;
        cursorMs += Math.max(4000, Math.round((distM / speedMs) * 1000));
      }
      return {
        lat: wp.lat,
        lon: wp.lon,
        ele: wp.ele || 0,
        timeMs: cursorMs,
      };
    });
    setReliveRawTracks([
      {
        id: 'self',
        name: title.trim() || resortName,
        color: '#f97316',
        isSelf: true,
        smoothWindow: 0,
        points: pts,
      },
    ]);
    // Hide static planner pins & blue route during Relive playback
    viewer?.setSkiPlanWaypoints?.([]);
    reliveElapsedRef.current = 0;
    setReliveElapsedSec(0);
    reliveCamRef.current = null;
    setReliveOpen(true);
    setRelivePlaying(true);
  }, [waypoints, title, resortName, onToast, m.importErrorToast, viewer]);

  const importReliveGpx = useCallback(
    async (file: File) => {
      try {
        const text = await file.text();
        const parsed = parseGpxToRawTrack(text);
        if (parsed.points.length < 2) {
          onToast(m.importErrorToast);
          return;
        }
        const ctx = getActiveThreeReliveContext();
        if (!ctx || !isTrackWithinResortBounds(parsed.points, ctx)) {
          onToast(reliveOutOfBoundsMsgRef.current || 'GPX exceeds 3D resort bounds');
          closeRelive();
          return;
        }
        setReliveRawTracks([
          {
            id: 'self',
            name: parsed.title || file.name.replace(/\.gpx$/i, ''),
            color: '#f97316',
            isSelf: true,
            points: parsed.points,
          },
        ]);
        viewer?.setSkiPlanWaypoints?.([]);
        reliveElapsedRef.current = 0;
        setReliveElapsedSec(0);
        reliveCamRef.current = null;
        setReliveOpen(true);
        setRelivePlaying(true);
      } catch {
        onToast(m.importErrorToast);
      }
    },
    [onToast, m.importErrorToast, viewer, closeRelive],
  );

  const computeThreeProjectedPins = useCallback(
    (
      ctx: TeamOverlayContext,
      items: ReadonlyArray<ReliveMediaItem>,
      timeline: typeof reliveTimeline,
      active: ActiveMediaOverlay | null,
    ): ProjectedMediaPin[] => {
      if (items.length === 0) return [];
      ctx.cam.updateMatrixWorld();
      const primaryTrack =
        timeline.participants.find((p) => p.isSelf) ?? timeline.participants[0];
      const v = new THREE.Vector3();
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
        const [wx, wz] = ctx.toWorld(coords.lat, coords.lon);
        const wy = ctx.surface(wx, wz) + 8;
        v.set(wx, wy, wz).project(ctx.cam);
        const inFront = v.z >= -1 && v.z <= 1;
        const baseX = (v.x + 1) * 0.5;
        const baseY = (1 - v.y) * 0.5;
        const visible = inFront && baseX >= -0.1 && baseX <= 1.1 && baseY >= -0.1 && baseY <= 1.15;
        return {
          item,
          baseX,
          baseY,
          depth: Math.max(0, Math.min(1, v.z * 0.5 + 0.5)),
          visible,
          isActive: active?.item.id === item.id,
          activeProgress01: active?.item.id === item.id ? active.progress01 : 0,
        };
      });
    },
    [],
  );

  // Manage Three.js trail controller lifecycle while Relive is open
  useEffect(() => {
    if (!reliveOpen || reliveParticipants.length === 0) return;
    const ctx = getActiveThreeReliveContext();
    if (!ctx) return;
    if (!reliveTrailRef.current) {
      reliveTrailRef.current = createThreeReliveTrail(ctx);
    }
    reliveTrailRef.current.setTracks(reliveParticipants, reliveColorMode);
    const s = sampleReliveTimeline(reliveTimeline, reliveElapsedRef.current);
    if (s) {
      const active = findActiveMediaAt(
        reliveMediaItemsRef.current,
        reliveTimeline,
        reliveElapsedRef.current,
      );
      const mediaFocusWeight = computeMediaFocusWeight(active, reliveMediaDisplayModeRef.current);
      const camState = computeThreeCameraState(s, reliveTimeline.bounds, ctx, reliveCamRef.current, 0.016, {
        focusMode: reliveFocusMode,
        focusParticipantId: reliveFocusParticipantId,
        offsets: reliveCamOffsetsRef.current,
        cinematic: reliveCinematicCameraRef.current,
        mediaFocusWeight,
        snapPosition: !relivePlayingRef.current,
      });
      reliveCamRef.current = camState;
      reliveTrailRef.current.updateFrame(s, camState);
      setReliveSample(s);
      if (reliveMediaDisplayModeRef.current === 'spatial') {
        setReliveProjectedPins(
          computeThreeProjectedPins(ctx, reliveMediaItemsRef.current, reliveTimeline, active),
        );
      } else {
        setReliveProjectedPins([]);
      }
    }
  }, [
    reliveOpen,
    reliveParticipants,
    reliveColorMode,
    reliveTimeline,
    reliveFocusMode,
    reliveFocusParticipantId,
    reliveCamOffsets,
    reliveCinematicCamera,
    reliveMediaDisplayMode,
    computeThreeProjectedPins,
  ]);

  // Dispose trail resources on unmount without triggering AndroidHost.onCloseReplay
  useEffect(
    () => () => {
      if (reliveRafRef.current !== null) {
        cancelAnimationFrame(reliveRafRef.current);
        reliveRafRef.current = null;
      }
      reliveTrailRef.current?.dispose();
      reliveTrailRef.current = null;
      reliveCamRef.current = null;
    },
    [],
  );

  // Animation loop
  useEffect(() => {
    if (!reliveOpen || !relivePlaying) {
      if (reliveRafRef.current !== null) {
        cancelAnimationFrame(reliveRafRef.current);
        reliveRafRef.current = null;
      }
      return;
    }
    const ctx = getActiveThreeReliveContext();
    if (!ctx) return;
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
      if (s && reliveTrailRef.current) {
        const active = findActiveMediaAt(reliveMediaItemsRef.current, reliveTimeline, nextElapsed);
        const mediaFocusWeight = computeMediaFocusWeight(active, reliveMediaDisplayModeRef.current);
        const camState = computeThreeCameraState(s, reliveTimeline.bounds, ctx, reliveCamRef.current, dtSec, {
          focusMode: reliveFocusMode,
          focusParticipantId: reliveFocusParticipantId,
          offsets: reliveCamOffsetsRef.current,
          cinematic: reliveCinematicCameraRef.current,
          mediaFocusWeight,
        });
        reliveCamRef.current = camState;
        reliveTrailRef.current.updateFrame(s, camState);
        setReliveSample(s);
        if (reliveMediaDisplayModeRef.current === 'spatial') {
          setReliveProjectedPins(
            computeThreeProjectedPins(ctx, reliveMediaItemsRef.current, reliveTimeline, active),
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
    reliveTimeline,
    reliveFocusMode,
    reliveFocusParticipantId,
    computeThreeProjectedPins,
  ]);

  const seekRelive = useCallback(
    (sec: number) => {
      const clamped = Math.max(0, Math.min(reliveTimeline.totalVideoSec, sec));
      reliveElapsedRef.current = clamped;
      setReliveElapsedSec(clamped);
      const ctx = getActiveThreeReliveContext();
      const s = sampleReliveTimeline(reliveTimeline, clamped);
      if (s && ctx && reliveTrailRef.current) {
        const active = findActiveMediaAt(reliveMediaItemsRef.current, reliveTimeline, clamped);
        const mediaFocusWeight = computeMediaFocusWeight(active, reliveMediaDisplayModeRef.current);
        const camState = computeThreeCameraState(s, reliveTimeline.bounds, ctx, reliveCamRef.current, 0.05, {
          focusMode: reliveFocusMode,
          focusParticipantId: reliveFocusParticipantId,
          offsets: reliveCamOffsetsRef.current,
          cinematic: reliveCinematicCameraRef.current,
          mediaFocusWeight,
        });
        reliveCamRef.current = camState;
        reliveTrailRef.current.updateFrame(s, camState);
        setReliveSample(s);
        if (reliveMediaDisplayModeRef.current === 'spatial') {
          setReliveProjectedPins(
            computeThreeProjectedPins(ctx, reliveMediaItemsRef.current, reliveTimeline, active),
          );
        }
      }
    },
    [reliveTimeline, reliveFocusMode, reliveFocusParticipantId, computeThreeProjectedPins],
  );

  const seekReliveMediaItem = useCallback(
    (item: ReliveMediaItem) => {
      const clampedProg = Math.max(0.02, Math.min(0.98, item.anchorProgress));
      seekRelive(reliveTimeline.introSec + clampedProg * reliveTimeline.followSec + 0.05);
    },
    [seekRelive, reliveTimeline.followSec, reliveTimeline.introSec],
  );

  const resetReliveCamera = useCallback(() => {
    const resetOffsets = { ...DEFAULT_CAMERA_OFFSETS };
    reliveCamOffsetsRef.current = resetOffsets;
    reliveCamRef.current = null;
    setReliveCamOffsets(resetOffsets);
    const ctx = getActiveThreeReliveContext();
    const s = sampleReliveTimeline(reliveTimeline, reliveElapsedRef.current);
    if (!ctx || !s || !reliveTrailRef.current) return;
    const active = findActiveMediaAt(
      reliveMediaItemsRef.current,
      reliveTimeline,
      reliveElapsedRef.current,
    );
    const mediaFocusWeight = computeMediaFocusWeight(active, reliveMediaDisplayModeRef.current);
    const camState = computeThreeCameraState(s, reliveTimeline.bounds, ctx, null, 0.016, {
      focusMode: reliveFocusMode,
      focusParticipantId: reliveFocusParticipantId,
      offsets: resetOffsets,
      cinematic: reliveCinematicCameraRef.current,
      mediaFocusWeight,
      snapPosition: true,
    });
    reliveCamRef.current = camState;
    reliveTrailRef.current.updateFrame(s, camState);
    setReliveSample(s);
    if (reliveMediaDisplayModeRef.current === 'spatial') {
      setReliveProjectedPins(
        computeThreeProjectedPins(ctx, reliveMediaItemsRef.current, reliveTimeline, active),
      );
    }
  }, [reliveTimeline, reliveFocusMode, reliveFocusParticipantId, computeThreeProjectedPins]);

  const toggleRelivePlay = useCallback(() => {
    setRelivePlaying((p) => {
      if (!p && reliveElapsedRef.current >= reliveTimeline.totalVideoSec) {
        reliveElapsedRef.current = 0;
        setReliveElapsedSec(0);
        reliveCamRef.current = null;
      }
      return !p;
    });
  }, [reliveTimeline.totalVideoSec]);

  const setReliveFocus = useCallback((mode: ReliveFocusMode, participantId?: string) => {
    setReliveFocusMode(mode);
    setReliveFocusParticipantId(participantId);
  }, []);

  const plannerMsgForToast = useMessages('planner') as PlannerMessages;
  reliveOutOfBoundsMsgRef.current = plannerMsgForToast.relive.outOfBoundsError;
  const reliveMedia = useReliveMediaAndProjects({
    reliveOpen,
    timeline: reliveTimeline,
    elapsedSec: reliveElapsedSec,
    engineHint: 'three',
    resortId,
    getTitle: () => title.trim() || resortName,
    getRawTracks: () => reliveRawTracks.map((t) => ({ ...t, activityMode: 'ski' as const })),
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
      const ctx = getActiveThreeReliveContext();
      if (ctx && !record.rawTracks.every((t) => isTrackWithinResortBounds(t.points, ctx))) {
        onToast(plannerMsgForToast.relive.outOfBoundsError);
        return;
      }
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
    onToast,
    savedToastText: plannerMsgForToast.relive.projectSavedToast,
  });
  reliveMediaItemsRef.current = reliveMedia.mediaItems;

  const exportRelive = useCallback(async () => {
    const ctx = getActiveThreeReliveContext();
    if (!ctx || !reliveTrailRef.current || reliveTimeline.participants.length === 0 || reliveExporting) {
      return;
    }
    setRelivePlaying(false);
    setReliveExporting(true);
    setReliveExportProgress(0);
    const abortCtrl = new AbortController();
    reliveExportAbortRef.current = abortCtrl;
    const prevW = ctx.renderer.domElement.clientWidth;
    const prevH = ctx.renderer.domElement.clientHeight;
    const prevAspect = ctx.cam.aspect;
    let exportCam: ThreeCameraState | null = null;

    try {
      const targetW = reliveExportAspect === '9:16' ? 720 : 1280;
      const targetH = reliveExportAspect === '9:16' ? 1280 : 720;
      ctx.cam.aspect = targetW / targetH;
      ctx.cam.updateProjectionMatrix();
      ctx.renderer.setSize(targetW, targetH, false);

      const result = await exportReliveVideo({
        timeline: reliveTimeline,
        mediaItems: reliveMedia.mediaItems,
        mediaDisplayMode: reliveMediaDisplayMode,
        projectMediaPins: (_sample, active) =>
          reliveMediaDisplayMode === 'spatial'
            ? computeThreeProjectedPins(ctx, reliveMedia.mediaItems, reliveTimeline, active)
            : [],
        sourceCanvas: ctx.renderer.domElement,
        aspect: reliveExportAspect,
        fps: 30,
        title: title.trim() || resortName,
        colorMode: reliveColorMode,
        includeGpx: reliveIncludeGpx,
        signal: abortCtrl.signal,
        onProgress: setReliveExportProgress,
        renderFrame: (sample, dtSec) => {
          const active = findActiveMediaAt(
            reliveMedia.mediaItems,
            reliveTimeline,
            sample.videoTimeSec,
          );
          const mediaFocusWeight = computeMediaFocusWeight(active, reliveMediaDisplayMode);
          const camState = computeThreeCameraState(sample, reliveTimeline.bounds, ctx, exportCam, dtSec, {
            focusMode: reliveFocusMode,
            focusParticipantId: reliveFocusParticipantId,
            offsets: reliveCamOffsetsRef.current,
            cinematic: reliveCinematicCameraRef.current,
            mediaFocusWeight,
          });
          exportCam = camState;
          reliveTrailRef.current?.updateFrame(sample, camState);
        },
      });

      const sent =
        isAndroidEmbedMode() &&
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
      onToast(
        result.downgradedTo720p
          ? plannerMsgForToast.relive.exportDowngradedToast
          : plannerMsgForToast.relive.exportDoneToast,
      );
    } catch (err) {
      if (!(err instanceof DOMException && err.name === 'AbortError')) {
        onToast(plannerMsgForToast.relive.exportErrorToast);
      }
    } finally {
      if (prevW > 0 && prevH > 0) {
        ctx.renderer.setSize(prevW, prevH, false);
      }
      ctx.cam.aspect = prevAspect;
      ctx.cam.updateProjectionMatrix();
      ctx.refresh();
      setReliveExporting(false);
      reliveExportAbortRef.current = null;
    }
  }, [
    onToast,
    plannerMsgForToast.relive.exportDoneToast,
    plannerMsgForToast.relive.exportDowngradedToast,
    plannerMsgForToast.relive.exportErrorToast,
    reliveExportAspect,
    reliveExporting,
    reliveFocusMode,
    reliveFocusParticipantId,
    reliveIncludeGpx,
    reliveMedia.mediaItems,
    reliveMediaDisplayMode,
    reliveTimeline,
    computeThreeProjectedPins,
    resortName,
    title,
  ]);

  const cancelReliveExport = useCallback(() => {
    reliveExportAbortRef.current?.abort();
  }, []);

  const shareReliveLink = useCallback(async () => {
    try {
      const payload = buildReliveSharePayload({
        title: title.trim() || resortName,
        engineHint: 'three',
        resortId,
        rawTracks: reliveRawTracks.map((t) => ({ ...t, activityMode: 'ski' as const })),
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
      onToast(plannerMsgForToast.relive.shareCopiedToast);
    } catch {
      onToast(plannerMsgForToast.relive.exportErrorToast);
    }
  }, [
    onToast,
    plannerMsgForToast.relive.exportErrorToast,
    plannerMsgForToast.relive.shareCopiedToast,
    reliveColorMode,
    reliveFocusMode,
    reliveFocusParticipantId,
    relivePlaybackRate,
    relivePrivacyMaskM,
    reliveRawTracks,
    reliveSkipLifts,
    reliveTargetDurationSec,
    reliveTimeline,
    resortId,
    resortName,
    title,
  ]);

  return {
    m,
    title,
    setTitle,
    waypoints,
    metrics,
    daySchedules,
    interactionMode,
    setInteractionMode,
    savedRoutes,
    savedOpen,
    toggleSavedOpen,
    elevOpen,
    setElevOpen,
    navState,
    navCollapsed,
    setNavCollapsed,
    fileInputRef,
    undo,
    reverse,
    clear,
    updateWaypoint,
    deleteWaypoint,
    saveRoute,
    loadRoute,
    deleteSaved,
    importGpxFile,
    exportGpx,
    startNav,
    skipNavWaypoint,
    stopNav,
    hoverElevation,
    reliveOpen,
    relivePlaying,
    reliveElapsedSec,
    reliveTotalSec: reliveTimeline.totalVideoSec,
    reliveSample,
    reliveTargetDurationSec,
    relivePlaybackRate,
    reliveColorMode,
    reliveSkipLifts,
    relivePrivacyMaskM,
    reliveFocusMode,
    reliveFocusParticipantId,
    reliveParticipants,
    openRelive,
    closeRelive,
    toggleRelivePlay,
    seekRelive,
    setReliveTargetDuration: setReliveTargetDurationSec,
    setRelivePlaybackRate,
    setReliveColorMode,
    setReliveSkipLifts,
    setRelivePrivacyMask: setRelivePrivacyMaskM,
    setReliveFocus,
    importReliveGpx,
    reliveMedia,
    reliveExporting,
    reliveExportProgress,
    reliveExportAspect,
    reliveIncludeGpx,
    setReliveExportAspect,
    setReliveIncludeGpx,
    exportRelive,
    cancelReliveExport,
    shareReliveLink,
    reliveCamOffsets,
    setReliveCamOffsets,
    resetReliveCamera,
    reliveCinematicCamera,
    setReliveCinematicCamera,
    reliveMediaDisplayMode,
    setReliveMediaDisplayMode,
    reliveProjectedPins,
    seekReliveMediaItem,
  };
}

interface SkiResortPlannerTabContentProps {
  planner: SkiResortPlannerController;
  heatmap?: SeasonHeatmapController;
  heatmapMessages?: SeasonHeatmapMessages;
  heatmapLabel?: string;
  locale?: SupportedLocale;
}

/**
 * Inline 4th-tab body rendered inside the existing (路線 | 雪道 | 纜車 | 規劃路徑) panel.
 */
export function SkiResortPlannerTabContent({
  planner,
  heatmap,
  heatmapMessages,
  heatmapLabel,
  locale,
}: SkiResortPlannerTabContentProps) {
  const plannerMsg = useMessages('planner') as PlannerMessages;
  const { m, waypoints, metrics, interactionMode } = planner;
  const modeHint =
    interactionMode === 'tap'
      ? m.modeHintTap
      : interactionMode === 'draw'
        ? m.modeHintDraw
        : null;

  return (
    <div className="srp-tab">
      {/* Route title */}
      <input
        type="text"
        value={planner.title}
        onChange={(e) => planner.setTitle(e.target.value)}
        placeholder={m.titlePlaceholder}
        aria-label={m.titlePlaceholder}
        className="srp-title-input"
      />

      {/* Mode tabs */}
      <div className="srp-mode-section">
        <div className="srp-mode-bar" role="radiogroup">
          {(
            [
              ['browse', m.modeBrowse],
              ['tap', m.modeTap],
              ['draw', m.modeDraw],
            ] as const
          ).map(([mode, label]) => (
            <button
              key={mode}
              type="button"
              role="radio"
              aria-checked={interactionMode === mode}
              onClick={() => planner.setInteractionMode(mode)}
              className={cx('srp-mode-btn', interactionMode === mode && 'is-active')}
            >
              {label}
            </button>
          ))}
        </div>
        {modeHint && <p className="srp-hint">{modeHint}</p>}
      </div>

      {/* Utility actions */}
      <div className="srp-util-row">
        <button
          type="button"
          disabled={waypoints.length === 0}
          onClick={planner.undo}
          className="srp-util-btn"
        >
          ↶ {m.undo}
        </button>
        <button
          type="button"
          disabled={waypoints.length < 2}
          onClick={planner.reverse}
          className="srp-util-btn"
        >
          ⇅ {m.reverse}
        </button>
        <button
          type="button"
          disabled={waypoints.length === 0}
          onClick={planner.clear}
          className="srp-util-btn is-danger"
        >
          {m.clear}
        </button>
      </div>

      {/* Live metrics */}
      <div data-summary-end="" className="srp-metrics">
        <span className="srp-metric-pts">
          {waypoints.length} {m.pointsUnit}
        </span>
        <span>{formatDistShort(metrics.totalDistance3dM)}</span>
        <span className="srp-metric-up">+{Math.round(metrics.verticalAscentM)}m</span>
        <span className="srp-metric-down">-{Math.round(metrics.verticalDropM)}m</span>
        <span className="srp-metric-eta">~{formatDurationShort(metrics.estimatedDurationSec)}</span>
      </div>

      {/* Primary start/stop navigation CTA */}
      {planner.navState?.isActive ? (
        <button
          type="button"
          onClick={planner.stopNav}
          className="srp-nav-cta is-stop"
        >
          ■ {m.stopNav}
        </button>
      ) : (
        <button
          type="button"
          onClick={planner.startNav}
          disabled={waypoints.length < 2}
          className="srp-nav-cta"
        >
          ▶ {m.startNav}
        </button>
      )}

      {/* Save / Saved Routes / Import / Export */}
      <div className="srp-io-grid">
        <button
          type="button"
          onClick={planner.saveRoute}
          disabled={waypoints.length < 2}
          className="srp-io-btn"
        >
          {m.save}
        </button>
        <button
          type="button"
          onClick={planner.toggleSavedOpen}
          className={cx('srp-io-btn', planner.savedOpen && 'is-active')}
        >
          {m.savedRoutes}
        </button>
        <button
          type="button"
          onClick={() => planner.fileInputRef.current?.click()}
          className="srp-io-btn is-neutral"
        >
          {m.importGpx}
        </button>
        <button
          type="button"
          onClick={planner.exportGpx}
          disabled={waypoints.length === 0}
          className="srp-io-btn is-neutral"
        >
          {m.exportGpx}
        </button>
      </div>

      {/* Relive 3D Flight Replay Trigger */}
      <button
        type="button"
        onClick={planner.openRelive}
        disabled={waypoints.length < 2}
        className="srp-nav-cta"
        style={{ background: '#0ea5e9', marginTop: 4 }}
      >
        🎬 {plannerMsg.relive.openBtn}
      </button>

      {/* Embedded 3D Season Heatmap */}
      {heatmap && heatmapMessages && (
        <div className="sh-embed">
          <button
            type="button"
            aria-expanded={heatmap.open}
            onClick={heatmap.toggleOpen}
            className={cx(
              'sh-embed-toggle',
              (heatmap.open || (heatmap.enabled && heatmap.resortActivities.length > 0)) && 'is-active',
            )}
          >
            <span>
              🔥 {heatmapLabel || heatmapMessages.tabHeatmap}
              {heatmap.enabled && heatmap.resortActivities.length > 0
                ? ` (${heatmap.resortActivities.length})`
                : ''}
            </span>
            <span>{heatmap.open ? '▴' : '▾'}</span>
          </button>
          {heatmap.open && (
            <SeasonHeatmapPanel
              controller={heatmap}
              m={heatmapMessages}
              locale={locale ?? 'zh-TW'}
            />
          )}
        </div>
      )}

      {/* Inline Collapsible Elevation Profile */}
      {waypoints.length >= 2 && (
        <div className="srp-elev-inline">
          <button
            type="button"
            aria-expanded={planner.elevOpen}
            onClick={() => {
              const next = !planner.elevOpen;
              planner.setElevOpen(next);
              if (!next) planner.hoverElevation(null);
            }}
            className="srp-elev-toggle"
          >
            <span>{m.elevationTitle}</span>
            <span className="srp-elev-toggle-meta">
              <span>
                +{Math.round(metrics.verticalAscentM)}m / -{Math.round(metrics.verticalDropM)}m
              </span>
              <span>{planner.elevOpen ? '▴' : '▾'}</span>
            </span>
          </button>
          {planner.elevOpen && (
            <div className="srp-elev-body">
              <ElevationProfile
                days={planner.daySchedules}
                msg={plannerMsg.elevation}
                onHoverPoint={planner.hoverElevation}
              />
            </div>
          )}
        </div>
      )}

      {/* Saved Routes Drawer */}
      {planner.savedOpen && (
        <div className="srp-saved-drawer">
          {planner.savedRoutes.length === 0 ? (
            <p className="srp-saved-empty">{m.noSavedRoutes}</p>
          ) : (
            <ul className="srp-saved-list">
              {planner.savedRoutes.map((r) => (
                <li key={r.id} className="srp-saved-item">
                  <span className="srp-saved-title">
                    {r.title} ({r.waypoints.length})
                  </span>
                  <button
                    type="button"
                    onClick={() => planner.loadRoute(r)}
                    className="srp-saved-load"
                  >
                    {m.loadRoute}
                  </button>
                  <button
                    type="button"
                    onClick={() => planner.deleteSaved(r.id)}
                    className="srp-saved-del"
                  >
                    {m.deleteRoute}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* Waypoint list */}
      {waypoints.length === 0 ? (
        <p className="srp-wp-empty">{m.emptyWaypoints}</p>
      ) : (
        <ul className="srp-wp-list">
          {waypoints.map((wp, idx) => (
            <li key={wp.id} className="srp-wp-item">
              <span
                className={cx(
                  'srp-wp-badge',
                  idx === 0
                    ? 'is-start'
                    : idx === waypoints.length - 1
                      ? 'is-end'
                      : '',
                )}
              >
                {idx + 1}
              </span>
              <div className="srp-wp-inputs">
                <input
                  type="text"
                  value={wp.name ?? ''}
                  onChange={(e) => planner.updateWaypoint(idx, { name: e.target.value })}
                  placeholder={m.waypointNamePlaceholder}
                  className="srp-wp-name"
                />
                <div className="srp-wp-meta">
                  <input
                    type="text"
                    value={wp.note ?? ''}
                    onChange={(e) => planner.updateWaypoint(idx, { note: e.target.value })}
                    placeholder={m.waypointNotePlaceholder}
                    className="srp-wp-note"
                  />
                  <span className="srp-wp-ele">{Math.round(wp.ele || 0)}m</span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => planner.deleteWaypoint(idx)}
                aria-label={m.deleteRoute}
                className="srp-wp-del"
              >
                ✕
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

interface SkiResortPlannerMapOverlaysProps {
  planner: SkiResortPlannerController;
  mobile: boolean;
  panelCollapsed: boolean;
  onExpandPanel: () => void;
}

/**
 * Canvas-level overlays for live navigation HUD and active tap/draw mode reminder pill.
 * Elevation profile is merged inside SkiResortPlannerTabContent (not a separate floating dock).
 */
export function SkiResortPlannerMapOverlays({
  planner,
  mobile,
  panelCollapsed,
  onExpandPanel,
}: SkiResortPlannerMapOverlaysProps) {
  const format = useFormat();
  const plannerMsg = useMessages('planner') as PlannerMessages;
  const { m, navState, navCollapsed, waypoints, interactionMode } = planner;
  const targetWp = navState?.waypoints[navState.targetIndex];

  return (
    <>
      {planner.reliveOpen && (
        <ReliveReplayOverlay
          labels={plannerMsg.relive}
          engine="three"
          coveragePct={100}
          participants={planner.reliveParticipants}
          sample={planner.reliveSample}
          playing={planner.relivePlaying}
          totalSec={planner.reliveTotalSec}
          elapsedSec={planner.reliveElapsedSec}
          targetDurationSec={planner.reliveTargetDurationSec}
          playbackRate={planner.relivePlaybackRate}
          colorMode={planner.reliveColorMode}
          skipLifts={planner.reliveSkipLifts}
          privacyMaskMeters={planner.relivePrivacyMaskM}
          focusMode={planner.reliveFocusMode}
          focusParticipantId={planner.reliveFocusParticipantId}
          mediaItems={planner.reliveMedia.mediaItems}
          activeMedia={planner.reliveMedia.activeMedia}
          mediaDisplayMode={planner.reliveMediaDisplayMode}
          onMediaDisplayModeChange={planner.setReliveMediaDisplayMode}
          projectedMediaPins={planner.reliveProjectedPins}
          onSeekMediaItem={planner.seekReliveMediaItem}
          bgm={planner.reliveMedia.bgm}
          savedProjects={planner.reliveMedia.savedProjects}
          onImportMediaFiles={(files) => void planner.reliveMedia.importFiles(files)}
          onUpdateMediaItem={planner.reliveMedia.updateMediaItem}
          onMoveMediaItem={planner.reliveMedia.moveMediaItem}
          onDeleteMediaItem={planner.reliveMedia.deleteMediaItem}
          onSelectBgmFile={planner.reliveMedia.selectBgmFile}
          onClearBgm={planner.reliveMedia.clearBgm}
          onBgmVolumeChange={planner.reliveMedia.setBgmVolume}
          onSaveProject={() => void planner.reliveMedia.saveCurrentProject()}
          onLoadProject={planner.reliveMedia.loadProject}
          onDeleteProject={(id) => void planner.reliveMedia.removeSavedProject(id)}
          exporting={planner.reliveExporting}
          exportProgress={planner.reliveExportProgress}
          exportAspect={planner.reliveExportAspect}
          includeGpxInExport={planner.reliveIncludeGpx}
          onExportAspectChange={planner.setReliveExportAspect}
          onIncludeGpxChange={planner.setReliveIncludeGpx}
          onExportVideo={() => void planner.exportRelive()}
          onCancelExport={planner.cancelReliveExport}
          onShareLink={() => void planner.shareReliveLink()}
          cameraOffsets={planner.reliveCamOffsets}
          onCameraOffsetsChange={planner.setReliveCamOffsets}
          onResetCamera={planner.resetReliveCamera}
          cinematicCamera={planner.reliveCinematicCamera}
          onCinematicCameraChange={planner.setReliveCinematicCamera}
          onTogglePlay={planner.toggleRelivePlay}
          onSeek={planner.seekRelive}
          onTargetDurationChange={planner.setReliveTargetDuration}
          onPlaybackRateChange={planner.setRelivePlaybackRate}
          onColorModeChange={planner.setReliveColorMode}
          onSkipLiftsChange={planner.setReliveSkipLifts}
          onPrivacyMaskChange={planner.setRelivePrivacyMask}
          onFocusChange={planner.setReliveFocus}
          onImportGpxFile={(file) => void planner.importReliveGpx(file)}
          onClose={planner.closeRelive}
        />
      )}
      <input
        ref={planner.fileInputRef}
        type="file"
        accept=".gpx,application/gpx+xml,text/xml"
        className="srp-hidden-input"
        onChange={planner.importGpxFile}
      />

      {/* Active Navigation HUD (collapsible) */}
      {navState?.isActive && (
        <div className="srp-nav-hud-wrap">
          {navCollapsed ? (
            <button
              type="button"
              onClick={() => planner.setNavCollapsed(false)}
              className="srp-nav-pill"
            >
              <span
                className="srp-nav-pill-arrow"
                style={{ transform: `rotate(${navState.relativeArrowDeg}deg)` }}
                aria-hidden="true"
              >
                ↑
              </span>
              <span>
                {navState.isArrived ? m.arrived : formatDistShort(navState.distanceToNextM)}
              </span>
              {navState.isOffRoute && (
                <span className="srp-nav-offdot" aria-label={m.offRoute} />
              )}
              <span className="srp-nav-pill-expand">{m.expand} ▾</span>
            </button>
          ) : (
            <div className="srp-nav-stack">
              <div className="srp-nav-card">
                <div
                  className={cx('srp-nav-arrow-box', navState.isArrived && 'is-arrived')}
                  style={{
                    transform: navState.isArrived
                      ? undefined
                      : `rotate(${navState.relativeArrowDeg}deg)`,
                  }}
                >
                  {navState.isArrived ? '✓' : '↑'}
                </div>
                <div className="srp-nav-body">
                  <div className="srp-nav-primary">
                    {navState.isArrived
                      ? m.arrived
                      : `${formatDistShort(navState.distanceToNextM)} → ${targetWp?.name || `P${navState.targetIndex + 1}`}`}
                  </div>
                  <div className="srp-nav-secondary">
                    {navState.targetIndex + 1}/{navState.waypoints.length} · {m.remaining}{' '}
                    {formatDistShort(navState.remainingDistanceM)} · {m.eta}{' '}
                    {formatDurationShort(navState.remainingEtaSec)}
                  </div>
                </div>
                {!navState.isArrived && navState.targetIndex < navState.waypoints.length - 1 && (
                  <button
                    type="button"
                    onClick={planner.skipNavWaypoint}
                    title={m.skipWp}
                    className="srp-nav-skip"
                  >
                    {m.skipWp}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => planner.setNavCollapsed(true)}
                  title={m.collapse}
                  className="srp-nav-icon-btn"
                >
                  ▴
                </button>
                <button
                  type="button"
                  onClick={planner.stopNav}
                  title={m.stopNav}
                  className="srp-nav-icon-btn is-stop"
                >
                  ✕
                </button>
              </div>
              {navState.isOffRoute && (
                <div className="srp-nav-offroute">
                  ⚠ {format(m.offRoute, { m: formatDistShort(navState.offRouteDistanceM) })}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Compact Active Tap/Draw Mode Pill when panel is collapsed */}
      {panelCollapsed && interactionMode !== 'browse' && !navState?.isActive && (
        <div className={cx('srp-mode-pill', mobile && 'is-mobile')}>
          <span className="srp-mode-pill-label">
            {interactionMode === 'tap' ? m.modeTap : m.modeDraw}
          </span>
          <span className="srp-mode-pill-pts">
            · {waypoints.length} {m.pointsUnit}
          </span>
          <button
            type="button"
            onClick={() => planner.setInteractionMode('browse')}
            className="srp-mode-pill-btn"
          >
            {m.modeBrowse}
          </button>
          <button
            type="button"
            onClick={onExpandPanel}
            className="srp-mode-pill-btn is-primary"
          >
            {m.expand}
          </button>
        </div>
      )}
    </>
  );
}
