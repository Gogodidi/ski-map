import type { MapPlaceKind } from '../data/mapPlaces.ts';

/** How far from the camera a name still shows, by kind and rank 1 to 3, in metres. */
const MAX_DISTANCE_M: Record<MapPlaceKind, readonly [number, number, number]> = {
  village: [26000, 14000, 5000],
  resort: [45000, 30000, 30000],
  peak: [30000, 13000, 7000],
  pass: [7000, 7000, 7000],
  hut: [7000, 7000, 7000],
  station: [14000, 14000, 7000],
  lift: [6000, 6000, 6000],
};

/** Who wins when two names would overlap. Route marks, exits and selected pins stay above these. */
const PRIORITY: Record<MapPlaceKind, readonly [number, number, number]> = {
  village: [98, 62, 34],
  resort: [88, 58, 58],
  peak: [92, 54, 44],
  pass: [30, 30, 30],
  hut: [46, 46, 46],
  station: [42, 42, 42],
  lift: [50, 50, 50],
};

const rankIndex = (rank: number) => Math.min(3, Math.max(1, Math.round(rank))) - 1;

export const nameMaxDistance = (kind: MapPlaceKind, rank: number): number =>
  MAX_DISTANCE_M[kind][rankIndex(rank)];

export const namePriority = (kind: MapPlaceKind, rank: number): number =>
  PRIORITY[kind][rankIndex(rank)];

/** Names on screen at once, so a phone keeps enough free map to read the runs. */
export const maxNamesOnScreen = (widthPx: number): number => (widthPx <= 760 ? 14 : 26);

/** Estimated width of a label, so that laying out names never forces a page reflow. */
export function estimateLabelWidth(text: string, fontPx: number, extraPx: number): number {
  let units = 0;
  for (const ch of text) units += (ch.codePointAt(0) ?? 0) >= 0x2e80 ? 1 : 0.58;
  return Math.ceil(units * fontPx + extraPx);
}

interface Point3 {
  x: number;
  y: number;
  z: number;
}

/** True when a ridge stands between the camera and the place. */
export function isBehindTerrain(
  camera: Point3,
  place: Point3,
  sampleHeight: (x: number, z: number) => number,
): boolean {
  const dx = place.x - camera.x;
  const dy = place.y - camera.y;
  const dz = place.z - camera.z;
  const dist = Math.hypot(dx, dy, dz);
  // The slope the place stands on must not hide it
  const end = 1 - Math.max(250, dist * 0.03) / dist;
  if (!(end > 0.05)) return false;
  const steps = Math.min(48, Math.max(8, Math.ceil(dist / 300)));
  for (let i = 1; i <= steps; i++) {
    const t = (end * i) / steps;
    if (sampleHeight(camera.x + dx * t, camera.z + dz * t) > camera.y + dy * t + 20) return true;
  }
  return false;
}

export interface LabelBox {
  sx: number;
  sy: number;
  /** Full width and height to keep free, centred on sx and sy. */
  width: number;
  height: number;
  priority: number;
  /** Counts against the limit of names on screen. */
  isName: boolean;
}

/** Keeps the most important labels that fit without touching each other. */
export function placeLabels<T extends LabelBox>(labels: readonly T[], maxNames: number): Set<T> {
  const kept = new Set<T>();
  let names = 0;
  for (const label of [...labels].sort((a, b) => b.priority - a.priority)) {
    if (label.isName && names >= maxNames) continue;
    let free = true;
    for (const other of kept) {
      if (
        Math.abs(other.sx - label.sx) < (other.width + label.width) / 2 &&
        Math.abs(other.sy - label.sy) < (other.height + label.height) / 2
      ) {
        free = false;
        break;
      }
    }
    if (!free) continue;
    kept.add(label);
    if (label.isName) names++;
  }
  return kept;
}
