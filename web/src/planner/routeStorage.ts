import type { PlannerWaypoint, RouteLeg, RoutingMode, SavedRoute } from '../types/route.ts';

const DRAFT_KEY = 'ski3d.plannerDraft.v1';
const SAVED_LIST_KEY = 'ski3d.savedRoutes.v1';
const ORS_KEY_STORAGE = 'ski3d.orsApiKey';

function makeEmptyPendingLeg(from: PlannerWaypoint, to: PlannerWaypoint, mode?: RoutingMode): RouteLeg {
  return {
    id: `leg-${from.id}-${to.id}`,
    fromId: from.id,
    toId: to.id,
    mode: mode ?? to.routingModeToHere ?? 'trail',
    points: [],
    distance3dM: 0,
    ascentM: 0,
    descentM: 0,
    baseDurationSec: 0,
  };
}

export function sanitizeRouteLegs(route: SavedRoute): SavedRoute {
  const waypoints = Array.isArray(route.waypoints) ? route.waypoints : [];
  const rawLegs = Array.isArray(route.legs) ? route.legs : [];
  const expectedLen = Math.max(0, waypoints.length - 1);
  const legs: RouteLeg[] = [];
  for (let i = 0; i < expectedLen; i++) {
    const raw = rawLegs[i];
    if (raw && typeof raw === 'object' && Array.isArray(raw.points)) {
      legs.push(raw);
    } else {
      legs.push(makeEmptyPendingLeg(waypoints[i], waypoints[i + 1]));
    }
  }
  return { ...route, waypoints, legs };
}

export function loadDraftRoute(): SavedRoute | null {
  try {
    const raw = window.localStorage.getItem(DRAFT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SavedRoute;
    if (parsed && parsed.version === 1 && Array.isArray(parsed.waypoints)) {
      return sanitizeRouteLegs(parsed);
    }
  } catch {
    // Ignore corrupt storage
  }
  return null;
}

export function saveDraftRoute(route: SavedRoute): void {
  try {
    window.localStorage.setItem(DRAFT_KEY, JSON.stringify(route));
  } catch {
    // Ignore quota errors
  }
}

export function clearDraftRoute(): void {
  try {
    window.localStorage.removeItem(DRAFT_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function listSavedRoutes(): SavedRoute[] {
  try {
    const raw = window.localStorage.getItem(SAVED_LIST_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as SavedRoute[];
    if (Array.isArray(parsed)) {
      return parsed
        .filter((r) => r && r.version === 1 && Array.isArray(r.waypoints))
        .map((r) => sanitizeRouteLegs(r))
        .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    }
  } catch {
    // Ignore corrupt storage
  }
  return [];
}

export function saveRouteToLibrary(route: SavedRoute): SavedRoute[] {
  const list = listSavedRoutes();
  const updated: SavedRoute = { ...route, updatedAt: Date.now() };
  const idx = list.findIndex((r) => r.id === updated.id);
  const next = (idx >= 0 ? list.map((r, i) => (i === idx ? updated : r)) : [updated, ...list])
    .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  try {
    window.localStorage.setItem(SAVED_LIST_KEY, JSON.stringify(next));
  } catch {
    // Ignore quota errors
  }
  return next;
}

export function deleteRouteFromLibrary(routeId: string): SavedRoute[] {
  const next = listSavedRoutes().filter((r) => r.id !== routeId);
  try {
    window.localStorage.setItem(SAVED_LIST_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage errors
  }
  return next;
}

export function loadOrsApiKey(): string {
  try {
    return window.localStorage.getItem(ORS_KEY_STORAGE) ?? '';
  } catch {
    return '';
  }
}

export function saveOrsApiKey(key: string): void {
  try {
    const trimmed = key.trim();
    if (trimmed) {
      window.localStorage.setItem(ORS_KEY_STORAGE, trimmed);
    } else {
      window.localStorage.removeItem(ORS_KEY_STORAGE);
    }
  } catch {
    // Ignore storage errors
  }
}
