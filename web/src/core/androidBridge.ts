import { setMeetupFlags, type MeetupFlag } from '../planner/meetups.ts';
import { setSharedStays, type SharedStay } from '../planner/myStay.ts';
import { adoptDayRoutes } from '../planner/dayRoute.ts';
import type { SavedRoute } from '../types/route.ts';

export interface BridgeLocation {
  lat: number;
  lon: number;
  ele?: number;
  heading?: number;
  accuracy?: number;
}

export interface BridgeTeammate extends BridgeLocation {
  id: string;
  name: string;
  color?: string;
  /** A `data:image/jpeg;base64,…` photo or one emoji. Without it the pin shows a dot in `color`. */
  avatar?: string;
  updatedAt?: number;
  /** Calls the team for help. */
  sos?: boolean;
}

/** Everyone else in the team, also those whose position nobody knows. Positions come with `setTeammates`. */
export interface BridgeTeamMember {
  id: string;
  name: string;
  color?: string;
  avatar?: string;
  sos?: boolean;
}

export interface BridgeTeam {
  name: string;
  members: BridgeTeamMember[];
}

export interface BridgeReplaySegment {
  n: number;
  kind: 'run' | 'lift';
  start: number;
  end: number;
  difficulty?: string;
}

/** The numbers on the app's record page; runs are the stretches that count as skiing. */
export interface BridgeReplaySummary {
  distanceM: number;
  dropM: number;
  maxSpeedKmh: number;
  runs: Array<{ startMs: number; endMs: number; dropM: number }>;
}

export interface BridgeReplayTrack {
  contract: 'ride-replay-v1';
  timezone: string;
  resortSlugs: string[];
  points: Array<[number, number, number]>; // [epochMs, lat, lon] strictly increasing timestamps
  segments: BridgeReplaySegment[];
  media: Array<{ id: string; t: number; kind: 'photo' | 'video' }>;
  summary?: BridgeReplaySummary;
  /** The turns between the GPS points were worked out from the movement of the phone. */
  turnsEstimated?: boolean;
}

export interface BridgeReplayCommand {
  action: 'play' | 'pause' | 'seek' | 'rate';
  value?: number;
}

export interface BridgePlanWaypoint {
  id: string;
  lat: number;
  lon: number;
  ele: number;
  name?: string;
  note?: string;
}

export interface BridgeNavOverlay {
  routeId: string;
  title: string;
  activityType: 'ski' | 'hike';
  waypoints: BridgePlanWaypoint[];
  activeWaypointIndex: number;
}

export interface BridgeMultiReplayParticipant {
  id: string;
  name: string;
  color: string;
  points: Array<[number, number, number]>; // [epochMs, lat, lon]
}

export interface BridgeMultiReplay {
  contract: 'multi-replay-v1';
  title: string;
  startMs: number;
  endMs: number;
  participants: BridgeMultiReplayParticipant[];
}

export interface BridgeState {
  userLocation: BridgeLocation | null;
  teammates: BridgeTeammate[];
  team: BridgeTeam | null;
  replayTrack: BridgeReplayTrack | null;
  multiReplay: BridgeMultiReplay | null;
  drawMode: boolean;
  planInteractionMode: BridgePlanInteractionMode;
  skiPlanWaypoints: BridgePlanWaypoint[];
  navigationRoute: BridgeNavOverlay | null;
  watchActive: boolean;
}

export type BridgeListener = (state: BridgeState) => void;

export type BridgePlanInteractionMode = 'browse' | 'tap' | 'draw';

export interface SkiResortBridgeApi {
  openView: (view: 'portal' | 'explore' | 'resort', resortId?: string) => void;
  setUserLocation: (loc: BridgeLocation | null) => void;
  setTeammates: (list: BridgeTeammate[]) => void;
  /** The team for the list on the map, without the person with this phone. Null without a team. */
  setTeam: (team: BridgeTeam | null) => void;
  setReplayTrack: (track: BridgeReplayTrack | null) => void;
  setMultiReplay: (data: BridgeMultiReplay | null) => void;
  controlReplay: (cmd: BridgeReplayCommand) => void;
  setDrawMode: (enabled: boolean) => void;
  setPlanInteractionMode: (mode: BridgePlanInteractionMode) => void;
  setSkiPlanWaypoints: (waypoints: BridgePlanWaypoint[]) => void;
  undoSkiPlan: () => void;
  reverseSkiPlan: () => void;
  clearSkiPlan: () => void;
  setNavigationRoute: (route: BridgeNavOverlay | null) => void;
  setWatchActive: (active: boolean) => void;
  /** Where the members of a ski trip stay. The one with `mine` takes the place of the stay saved on this phone. */
  setStays: (list: Array<Omit<SharedStay, 'id'> & { id?: string }>) => void;
  /**
   * Opens the page to choose a place to stay. The answer comes as `AndroidHost.onStayPicked`.
   * With `save` the place also becomes the stay saved on this phone.
   */
  pickStay: (save?: boolean) => void;
  /** Meeting points to mark with a flag. A tap on one comes as `AndroidHost.onMeetupTapped`. */
  setMeetups: (list: MeetupFlag[]) => void;
  /** Opens the page to choose where to meet. The answer comes as `AndroidHost.onMeetupPicked`. */
  pickMeetup: () => void;
  /** Moves the map to a place, also when the map is still loading. */
  showPlace: (place: { lat: number; lon: number }) => void;
  /** The routes the app kept, sent when the page opens. */
  setDayRoutes: (json: string) => void;
  /** Opens the route being skied, from the app's own shortcut. */
  openDayRoute: () => void;
  /** Starts choosing stops for a new route. */
  openDayPlanner: () => void;
  /** Shows one route, such as a friend's, without adding it to the saved ones. */
  showDayRoute: (json: string) => void;
  /** Shows where someone skied. With a date, they can add what the phone missed. */
  showSkied: (json: string) => void;
  loadRouteJson: (json: string | SavedRoute) => void;
  exportRouteJson: () => SavedRoute | null;
  exportRouteGpx: () => string | null;
  /** Closes the top open panel. Returns false when nothing was open, so the app leaves the page. */
  handleBack: () => boolean;
  getState: () => BridgeState;
  subscribe: (listener: BridgeListener) => () => void;
}

export interface BridgeHandlers {
  openView?: (view: 'portal' | 'explore' | 'resort', resortId?: string) => void;
  onReplayCommand?: (cmd: BridgeReplayCommand) => void;
  onSkiPlanAction?: (action: 'undo' | 'clear' | 'reverse') => void;
  onPlanInteractionMode?: (mode: BridgePlanInteractionMode) => void;
  loadRouteJson?: (route: SavedRoute) => void;
  exportRouteJson?: () => SavedRoute | null;
  exportRouteGpx?: () => string | null;
  handleBack?: () => boolean;
  pickStay?: (save: boolean) => void;
  openDayRoute?: () => void;
  openDayPlanner?: () => void;
  showDayRoute?: (json: string) => void;
  pickMeetup?: () => void;
  showPlace?: (place: { lat: number; lon: number }) => void;
  showSkied?: (json: string) => void;
}

declare global {
  interface Window {
    SkiResortBridge?: SkiResortBridgeApi;
    __reliveExportPort?: MessagePort;
    AndroidHost?: {
      openView?: (view: string, resortId?: string) => void;
      onOpenSkiPlan?: () => void;
      onSkiPlanChanged?: (json: string) => void;
      onSkiPlanImported?: (title: string, json: string) => void;
      onPickReliveMedia?: () => void;
      onSaveReliveProject?: (projectJson: string) => void;
      onLoadReliveProjects?: () => string;
      onDeleteReliveProject?: (id: string) => void;
      onReliveExportStart?: (metaJson: string) => void;
      onReliveExportChunk?: (base64Chunk: string) => void;
      onReliveExportFinish?: () => void;
      onCloseReplay?: () => void;
      onOpenWatch?: () => void;
      onOpenSos?: () => void;
      onBack?: () => void;
      onOpenAr?: () => void;
      /** Leaves the map for the app's own team page. */
      onOpenTeam?: () => void;
      /** The chosen place `{id,name,lat,lon}` as JSON, or an empty text when nothing was chosen. */
      onStayPicked?: (json: string) => void;
      /** The stay saved on this phone for a resort, sent when its map opens and after each change. */
      onStayChanged?: (resortId: string, json: string) => void;
      /** The person wants to plan a meeting point. The app answers with `pickMeetup` once it can go on. */
      onMeetupNew?: () => void;
      /** The chosen place `{name,lat,lon}` as JSON, or an empty text when nothing was chosen. */
      onMeetupPicked?: (json: string) => void;
      onMeetupTapped?: (id: string) => void;
      onChromeReady?: (ready: boolean) => void;
      /** Keeps the rider's own routes with the app, and lets it show the one being skied. */
      onDayRoutesChanged?: (json: string) => void;
      /** What someone added to a day by hand: `{date,stops,runs,lifts,distanceM,dropM}`. */
      onSkiedChanged?: (json: string) => void;
      /** They are done looking at where they skied. */
      onSkiedClosed?: () => void;
    };
  }
}

const state: BridgeState = {
  userLocation: null,
  teammates: [],
  team: null,
  replayTrack: null,
  multiReplay: null,
  drawMode: false,
  planInteractionMode: 'browse',
  skiPlanWaypoints: [],
  navigationRoute: null,
  watchActive: false,
};

const listeners = new Set<BridgeListener>();
let activeHandlers: BridgeHandlers = {};
/** The app asked for a place to stay before the map was ready. */
let stayPickWaiting: { save: boolean } | null = null;
/** Asked for before the map was ready. */
let waiting: { needs: keyof BridgeHandlers; ask: (handlers: BridgeHandlers) => void } | null = null;

function whenMapReady(
  ask: (handlers: BridgeHandlers) => void,
  needs: keyof BridgeHandlers = 'openDayRoute',
): void {
  if (activeHandlers[needs]) ask(activeHandlers);
  else waiting = { needs, ask };
}

function cloneState(): BridgeState {
  return {
    userLocation: state.userLocation ? { ...state.userLocation } : null,
    teammates: state.teammates.map((t) => ({ ...t })),
    team: state.team,
    replayTrack: state.replayTrack,
    multiReplay: state.multiReplay,
    drawMode: state.drawMode,
    planInteractionMode: state.planInteractionMode,
    skiPlanWaypoints: state.skiPlanWaypoints.map((w) => ({ ...w })),
    navigationRoute: state.navigationRoute
      ? {
          ...state.navigationRoute,
          waypoints: Array.isArray(state.navigationRoute.waypoints)
            ? state.navigationRoute.waypoints.map((w) => ({ ...w }))
            : [],
        }
      : null,
    watchActive: state.watchActive,
  };
}

function emit(): void {
  const snapshot = cloneState();
  for (const fn of listeners) {
    try {
      fn(snapshot);
    } catch {
      // Isolate throwing subscriber so other subscribers still update
    }
  }
}

export function registerBridgeHandlers(handlers: BridgeHandlers): () => void {
  activeHandlers = { ...activeHandlers, ...handlers };
  if (stayPickWaiting && handlers.pickStay) {
    const { save } = stayPickWaiting;
    stayPickWaiting = null;
    handlers.pickStay(save);
  }
  if (waiting && handlers[waiting.needs]) {
    const { ask } = waiting;
    waiting = null;
    ask(activeHandlers);
  }
  return () => {
    const next: BridgeHandlers = { ...activeHandlers };
    (Object.keys(handlers) as Array<keyof BridgeHandlers>).forEach((k) => {
      if (handlers[k] !== undefined && next[k] === handlers[k]) {
        delete next[k];
      }
    });
    activeHandlers = next;
  };
}

const backStack: Array<() => void> = [];

/** While a card is open over any page, the phone's Back key closes it first. */
export function closeOnBack(close: () => void): () => void {
  backStack.push(close);
  return () => {
    const at = backStack.lastIndexOf(close);
    if (at >= 0) backStack.splice(at, 1);
  };
}

export function notifyNativeSkiPlanChanged(waypoints: BridgePlanWaypoint[]): void {
  state.skiPlanWaypoints = waypoints.map((w) => ({ ...w }));
  try {
    window.AndroidHost?.onSkiPlanChanged?.(JSON.stringify(state.skiPlanWaypoints));
  } catch {
    // Ignore outside Android WebView
  }
}

export function ensureSkiResortBridge(): SkiResortBridgeApi {
  if (typeof window !== 'undefined' && window.SkiResortBridge) {
    return window.SkiResortBridge;
  }

  if (typeof window !== 'undefined') {
    window.addEventListener('message', (event) => {
      if (event.data === 'relive-export-port' && event.ports && event.ports.length > 0) {
        window.__reliveExportPort = event.ports[0];
      }
    });
  }

  const api: SkiResortBridgeApi = {
    openView(view, resortId) {
      activeHandlers.openView?.(view, resortId);
    },
    setUserLocation(loc) {
      state.userLocation = loc;
      emit();
    },
    setTeammates(list) {
      state.teammates = Array.isArray(list) ? list : [];
      emit();
    },
    setTeam(team) {
      state.team =
        team && Array.isArray(team.members)
          ? {
              name: typeof team.name === 'string' ? team.name : '',
              members: team.members.filter((t) => typeof t?.id === 'string' && typeof t.name === 'string'),
            }
          : null;
      emit();
    },
    setReplayTrack(track) {
      state.replayTrack = track ?? null;
      emit();
    },
    setMultiReplay(data) {
      state.multiReplay = data ?? null;
      emit();
    },
    controlReplay(cmd) {
      if (cmd && cmd.action) {
        activeHandlers.onReplayCommand?.(cmd);
      }
    },
    setDrawMode(enabled) {
      const mode: BridgePlanInteractionMode = enabled ? 'draw' : 'browse';
      state.planInteractionMode = mode;
      state.drawMode = mode === 'draw';
      activeHandlers.onPlanInteractionMode?.(mode);
      emit();
    },
    setPlanInteractionMode(mode) {
      const normalized: BridgePlanInteractionMode =
        mode === 'draw' || mode === 'tap' ? mode : 'browse';
      state.planInteractionMode = normalized;
      state.drawMode = normalized === 'draw';
      activeHandlers.onPlanInteractionMode?.(normalized);
      emit();
    },
    setSkiPlanWaypoints(waypoints) {
      state.skiPlanWaypoints = Array.isArray(waypoints) ? waypoints : [];
      emit();
    },
    undoSkiPlan() {
      activeHandlers.onSkiPlanAction?.('undo');
    },
    reverseSkiPlan() {
      activeHandlers.onSkiPlanAction?.('reverse');
    },
    clearSkiPlan() {
      activeHandlers.onSkiPlanAction?.('clear');
    },
    setNavigationRoute(route) {
      state.navigationRoute =
        route && Array.isArray(route.waypoints) ? route : null;
      emit();
    },
    setWatchActive(active) {
      state.watchActive = Boolean(active);
      emit();
    },
    setStays(list) {
      setSharedStays(list);
    },
    pickStay(save = false) {
      if (activeHandlers.pickStay) activeHandlers.pickStay(save === true);
      else stayPickWaiting = { save: save === true };
    },
    setMeetups(list) {
      setMeetupFlags(list);
    },
    pickMeetup() {
      whenMapReady((handlers) => handlers.pickMeetup?.(), 'pickMeetup');
    },
    showPlace(place) {
      if (Number.isFinite(place?.lat) && Number.isFinite(place?.lon)) {
        whenMapReady((handlers) => handlers.showPlace?.({ lat: place.lat, lon: place.lon }), 'showPlace');
      }
    },
    setDayRoutes(json) {
      if (typeof json === 'string') adoptDayRoutes(json);
    },
    openDayRoute() {
      whenMapReady((handlers) => handlers.openDayRoute?.());
    },
    openDayPlanner() {
      whenMapReady((handlers) => handlers.openDayPlanner?.());
    },
    showDayRoute(json) {
      if (typeof json === 'string') whenMapReady((handlers) => handlers.showDayRoute?.(json));
    },
    showSkied(json) {
      if (typeof json === 'string') whenMapReady((handlers) => handlers.showSkied?.(json));
    },
    loadRouteJson(json) {
      let parsed: SavedRoute | null = null;
      try {
        parsed =
          typeof json === 'string' ? (JSON.parse(json) as SavedRoute) : json;
      } catch {
        return;
      }
      if (parsed && parsed.version === 1 && Array.isArray(parsed.waypoints)) {
        activeHandlers.loadRouteJson?.(parsed);
      }
    },
    exportRouteJson() {
      return activeHandlers.exportRouteJson?.() ?? null;
    },
    exportRouteGpx() {
      return activeHandlers.exportRouteGpx?.() ?? null;
    },
    handleBack() {
      const close = backStack[backStack.length - 1];
      if (close) {
        close();
        return true;
      }
      return activeHandlers.handleBack?.() ?? false;
    },
    getState() {
      return cloneState();
    },
    subscribe(listener) {
      listeners.add(listener);
      try {
        listener(api.getState());
      } catch {
        // Isolate throwing subscriber so subscribe() still returns a working disposer
      }
      return () => {
        listeners.delete(listener);
      };
    },
  };

  if (typeof window !== 'undefined') {
    window.SkiResortBridge = api;
  }
  return api;
}

export function isAndroidEmbedMode(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return new URLSearchParams(window.location.search).get('embed') === 'android';
  } catch {
    return false;
  }
}
