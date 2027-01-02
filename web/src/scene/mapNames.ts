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

/** Camera distance the limits above are made for. */
const REFERENCE_VIEW_M = 11000;

/** The camera distance at which a whole resort fits the width of the map. */
export const overviewDistance = (widthPx: number, heightPx: number, leftPx: number): number =>
  Math.max(5870, (8240 * heightPx) / Math.max(320, widthPx - leftPx));

/** A tall phone starts further away from the resort, so its names have to carry further. */
export const nameReach = (overviewM: number): number =>
  Math.min(2, Math.max(1, overviewM / REFERENCE_VIEW_M));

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

export interface ScreenRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

const NAME_HALF_HEIGHT = 12;

/**
 * Where a name is drawn, or null when an edge would cut it off or a button would cover it.
 * The name of a whole area may slide sideways to fit; other names stay on their place.
 */
export function fitName(
  spot: { sx: number; sy: number },
  width: number,
  isArea: boolean,
  view: ScreenRect,
  covers: readonly ScreenRect[],
): { sx: number; sy: number } | null {
  const { sx, sy } = spot;
  const half = width / 2;
  if (sx <= view.left || sx >= view.right) return null;
  if (sy - NAME_HALF_HEIGHT < view.top || sy + NAME_HALF_HEIGHT > view.bottom) return null;
  const inRow = covers.filter(
    (c) => sy + NAME_HALF_HEIGHT > c.top && sy - NAME_HALF_HEIGHT < c.bottom,
  );
  if (!isArea) {
    const free =
      sx - half >= view.left &&
      sx + half <= view.right &&
      inRow.every((c) => sx + half <= c.left || sx - half >= c.right);
    return free ? spot : null;
  }
  let left = view.left;
  let right = view.right;
  const middle = (view.left + view.right) / 2;
  for (const c of inRow) {
    if ((c.left + c.right) / 2 > middle) right = Math.min(right, c.left);
    else left = Math.max(left, c.right);
  }
  if (right - left < width) return null;
  return { sx: Math.min(right - half, Math.max(left + half, sx)), sy };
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
  /** Name of a run or lift: these have a limit of their own. */
  isRun?: boolean;
}

/** Keeps the most important labels that fit without touching each other. */
export function placeLabels<T extends LabelBox>(labels: readonly T[], maxNames: number, maxRuns = Infinity): Set<T> {
  const kept = new Set<T>();
  let names = 0;
  let runs = 0;
  for (const label of [...labels].sort((a, b) => b.priority - a.priority)) {
    if (label.isName && names >= maxNames) continue;
    if (label.isRun && runs >= maxRuns) continue;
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
    if (label.isRun) runs++;
  }
  return kept;
}
