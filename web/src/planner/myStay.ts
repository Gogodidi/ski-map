import resortLocations from '../data/resortLocations.json';
import { haversineDistanceM } from './reliveTrackProcessor.ts';

/** Where somebody stays. A place picked by hand has an id that starts with "custom:". */
export interface Stay {
  id: string;
  name: string;
  lat: number;
  lon: number;
}

/** A stay that the app shows on the map, such as the ones of a ski trip. */
export interface SharedStay extends Stay {
  who?: string;
  mine: boolean;
}

export const STAY_NAME_MAX = 60;
const KEY_PREFIX = 'ski3d.stay.v1.';
/** The app keeps its stays while another resort opens; further away than this they belong to that other one. */
const SAME_RESORT_M = 20_000;

const listeners = new Set<() => void>();
let shared: SharedStay[] = [];

function notify(): void {
  for (const listener of [...listeners]) listener();
}

function toStay(raw: unknown): Stay | null {
  if (!raw || typeof raw !== 'object') return null;
  const { id, name, lat, lon } = raw as Record<string, unknown>;
  if (typeof lat !== 'number' || typeof lon !== 'number' || !Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  const label = typeof name === 'string' ? name.trim().slice(0, STAY_NAME_MAX) : '';
  if (!label) return null;
  return { id: typeof id === 'string' && id ? id : `custom:${lat.toFixed(5)},${lon.toFixed(5)}`, name: label, lat, lon };
}

export function newCustomStayId(): string {
  return `custom:${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

/** The stay saved on this phone. */
export function readSavedStay(resortId: string): Stay | null {
  try {
    return toStay(JSON.parse(window.localStorage.getItem(KEY_PREFIX + resortId) ?? 'null'));
  } catch {
    return null;
  }
}

/** Stays handed over by the app that lie in this resort. */
export function readSharedStays(resortId: string): SharedStay[] {
  const centre = (resortLocations as Record<string, { lat: number; lon: number }>)[resortId];
  if (!centre) return shared;
  return shared.filter((s) => haversineDistanceM(centre.lat, centre.lon, s.lat, s.lon) < SAME_RESORT_M);
}

/** The person's own stay: the one of their ski trip first, else the one saved on this phone. */
export function readMyStay(resortId: string): Stay | null {
  const mine = readSharedStays(resortId).find((s) => s.mine);
  return mine ? { id: mine.id, name: mine.name, lat: mine.lat, lon: mine.lon } : readSavedStay(resortId);
}

/** True when the app decides the stay, so that the map cannot change or remove it. */
export function isStayFromApp(resortId: string): boolean {
  return readSharedStays(resortId).some((s) => s.mine);
}

/** Returns false when the phone could not keep it. */
export function saveMyStay(resortId: string, stay: Stay | null): boolean {
  let kept = true;
  try {
    if (stay) window.localStorage.setItem(KEY_PREFIX + resortId, JSON.stringify(toStay(stay)));
    else window.localStorage.removeItem(KEY_PREFIX + resortId);
  } catch {
    kept = false;
  }
  notify();
  return kept;
}

export function setSharedStays(list: unknown): void {
  shared = (Array.isArray(list) ? list : []).flatMap((raw) => {
    const stay = toStay(raw);
    if (!stay) return [];
    const { who, mine } = raw as { who?: unknown; mine?: unknown };
    return [{ ...stay, who: typeof who === 'string' && who.trim() ? who.trim() : undefined, mine: mine === true }];
  });
  notify();
}

export function subscribeMyStay(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
