export type ActivityType = 'ski' | 'hike';

export type RoutingMode = 'trail' | 'straight';

export type RoutePreference = 'default' | 'mountain' | 'gentle';

export interface TrackPoint {
  lat: number;
  lon: number;
  ele: number;
}

export interface ScheduledTrackPoint extends TrackPoint {
  cumDistM: number;
  dayDistM: number;
  etaMs: number;
  dayIndex: number;
  legIndex: number;
}

export interface PlannerWaypoint {
  id: string;
  lat: number;
  lon: number;
  ele: number;
  name: string;
  note?: string;
  isOvernight: boolean;
  restMinutes: number;
  routingModeToHere: RoutingMode;
}

export interface RouteLeg {
  id: string;
  fromId: string;
  toId: string;
  mode: RoutingMode;
  points: TrackPoint[];
  distance3dM: number;
  ascentM: number;
  descentM: number;
  baseDurationSec: number;
  fallbackFromTrail?: boolean;
}

export interface DayConfig {
  date: string; // YYYY-MM-DD (JST)
  startTime: string; // HH:mm (JST)
}

export interface WaypointSchedule {
  waypointId: string;
  waypointIndex: number;
  dayIndex: number;
  arrivalMs: number;
  departureMs: number;
  cumDistM: number;
  legDistM: number;
  legAscentM: number;
  legDescentM: number;
  legDurationSec: number;
  legMode: RoutingMode | null;
  fallbackFromTrail?: boolean;
}

export interface DaySchedule {
  dayIndex: number;
  date: string;
  startTime: string;
  sunrise: string | null;
  sunset: string | null;
  startMs: number;
  endMs: number;
  afterSunset: boolean;
  distance3dM: number;
  ascentM: number;
  descentM: number;
  movingSec: number;
  restSec: number;
  waypointSchedules: WaypointSchedule[];
  points: ScheduledTrackPoint[];
}

export interface SavedRoute {
  version: 1;
  id: string;
  title: string;
  notes?: string;
  routePreference?: RoutePreference;
  activityType: ActivityType;
  pacePct: number; // 50..200 step 10
  dayConfigs: DayConfig[];
  waypoints: PlannerWaypoint[];
  legs: RouteLeg[];
  createdAt: number;
  updatedAt: number;
}

export interface RouteSummaryStats {
  totalDistance3dM: number;
  totalAscentM: number;
  totalDescentM: number;
  minEleM: number;
  maxEleM: number;
  totalMovingSec: number;
  totalRestSec: number;
}

export interface RouteWeatherSample {
  dayIndex: number;
  timeIso: string; // YYYY-MM-DDTHH:00 (JST)
  hourLabel: string; // HH:mm
  lat: number;
  lon: number;
  elevationM: number;
  cumDistKm: number;
  isOvernight?: boolean;
  tempC: number | null;
  precipMm: number | null;
  snowfallCm: number | null;
  snowDepthCm: number | null;
  windMs: number | null;
  gustMs: number | null;
  windDirDeg: number | null;
}

export interface ResortLocationMeta {
  lat: number;
  lon: number;
  botEle: number;
  midEle: number;
  topEle: number;
}
