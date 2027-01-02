import type { CatalogEntry, ResortPoi } from '../ui/resort/view/resortViewTypes.ts';
import { haversineDistanceM } from './reliveTrackProcessor.ts';

/** A meeting point on the map. The app keeps the times and the answers; the map only needs its flag. */
export interface MeetupFlag {
  id: string;
  lat: number;
  lon: number;
  /** What the flag says, such as "10:30 Transarc". */
  label: string;
}

/** Somewhere to meet that has a name of its own. */
export interface MeetPlace {
  id: string;
  kind: 'bottom' | 'top' | 'place';
  name: string;
  lat: number;
  lon: number;
}

const STATION_NEARBY_M = 150;
const PLACE_NEARBY_M = 60;

const listeners = new Set<() => void>();
let flags: MeetupFlag[] = [];

export function setMeetupFlags(list: unknown): void {
  flags = (Array.isArray(list) ? list : []).flatMap((raw) => {
    const { id, lat, lon, label } = (raw ?? {}) as Record<string, unknown>;
    if (typeof id !== 'string' || !Number.isFinite(lat) || !Number.isFinite(lon)) return [];
    return [{ id, lat: lat as number, lon: lon as number, label: typeof label === 'string' ? label : '' }];
  });
  for (const listener of [...listeners]) listener();
}

export const readMeetupFlags = (): MeetupFlag[] => flags;

export function subscribeMeetupFlags(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Both stations of every named lift, then every named building the map knows. */
export function meetPlaces(
  entries: readonly CatalogEntry[],
  buildings: readonly ResortPoi[],
  poiName: (poi: ResortPoi) => string | null,
): MeetPlace[] {
  const out: MeetPlace[] = [];
  for (const entry of entries) {
    if (entry.kind !== 'lift' || !entry.name) continue;
    out.push({ id: `${entry.id}:bottom`, kind: 'bottom', name: entry.name, ...entry.start });
    out.push({ id: `${entry.id}:top`, kind: 'top', name: entry.name, ...entry.end });
  }
  for (const poi of buildings) {
    const name = poiName(poi);
    if (name) out.push({ id: poi.id, kind: 'place', name, lat: poi.lat, lon: poi.lon });
  }
  return out;
}

/** What is right next to a tapped spot, to name it after. */
export function nearestMeetPlace(
  spot: { lat: number; lon: number },
  places: readonly MeetPlace[],
): MeetPlace | null {
  let best: MeetPlace | null = null;
  let bestShare = 1;
  for (const place of places) {
    const metres = haversineDistanceM(spot.lat, spot.lon, place.lat, place.lon);
    // A station is larger than a house, so it may be further away and still be the one that was meant
    const share = metres / (place.kind === 'place' ? PLACE_NEARBY_M : STATION_NEARBY_M);
    if (share <= bestShare) {
      best = place;
      bestShare = share;
    }
  }
  return best;
}
