/** What a label needs to know about one drawn piece of a run or lift. */
export interface LabelledEdge {
  id: string;
  kind: 'piste' | 'lift';
  name: string;
  level: number;
  liftType: string;
  length: number;
  points3D: ReadonlyArray<readonly [number, number, number]>;
}

export interface RunLabel {
  /** Every piece that carries this label. */
  ids: string[];
  kind: 'piste' | 'lift';
  name: string;
  level: number;
  liftType: string;
  lengthM: number;
  /** Places on the line where the name may stand, best first. */
  anchors: Array<[number, number, number]>;
}

/** Pieces of one run are often drawn with a gap where it crosses another run. */
const SAME_RUN_GAP_M = 300;
/** Trails and roads are levels 4 and 5: they are not ski runs and have layers of their own. */
const MAX_RUN_LEVEL = 3;

function gapBetween(a: LabelledEdge, b: LabelledEdge): number {
  let best = Infinity;
  const ends = (e: LabelledEdge) => [e.points3D[0], e.points3D[e.points3D.length - 1]];
  for (const [from, to] of [
    [a, b],
    [b, a],
  ]) {
    for (const [x, , z] of ends(from)) {
      for (const [px, , pz] of to.points3D) best = Math.min(best, Math.hypot(px - x, pz - z));
    }
  }
  return best;
}

function pointAlong(edge: LabelledEdge, share: number): [number, number, number] {
  const pts = edge.points3D;
  const cum = [0];
  for (let i = 1; i < pts.length; i++) {
    cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][2] - pts[i - 1][2]));
  }
  const want = cum[cum.length - 1] * share;
  let i = 1;
  while (i < pts.length - 1 && cum[i] < want) i++;
  const t = (want - cum[i - 1]) / Math.max(1e-6, cum[i] - cum[i - 1]);
  const [a, b] = [pts[i - 1], pts[i]];
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

/** One label for each named run and lift, also when the map data cuts it into pieces. */
export function buildRunLabels(edges: Iterable<LabelledEdge>): RunLabel[] {
  const byName = new Map<string, LabelledEdge[]>();
  for (const edge of edges) {
    if (!edge.name || edge.points3D.length < 2) continue;
    if (edge.kind === 'piste' && edge.level > MAX_RUN_LEVEL) continue;
    const key = edge.kind === 'lift' ? `lift|${edge.name}|${edge.liftType}` : `piste|${edge.name}|${edge.level}`;
    const list = byName.get(key);
    if (list) list.push(edge);
    else byName.set(key, [edge]);
  }

  const labels: RunLabel[] = [];
  for (const sameName of byName.values()) {
    // Les Arcs and La Plagne reuse names, so only pieces that touch are the same run
    const groups: LabelledEdge[][] = [];
    for (const edge of sameName) {
      const near = groups.filter((g) => g.some((other) => gapBetween(edge, other) < SAME_RUN_GAP_M));
      const merged = [edge, ...near.flat()];
      for (const g of near) groups.splice(groups.indexOf(g), 1);
      groups.push(merged);
    }
    for (const group of groups) {
      const pieces = [...group].sort((a, b) => b.length - a.length);
      const [main] = pieces;
      const anchors = [pointAlong(main, 0.5)];
      if (main.length > 600) anchors.push(pointAlong(main, 0.25), pointAlong(main, 0.75));
      for (const piece of pieces.slice(1, 4)) if (piece.length > 200) anchors.push(pointAlong(piece, 0.5));
      labels.push({
        ids: group.map((e) => e.id),
        kind: main.kind,
        name: main.name,
        level: main.level,
        liftType: main.liftType,
        lengthM: pieces.reduce((sum, e) => sum + e.length, 0),
        anchors,
      });
    }
  }
  return labels;
}

/** How far from the camera the name still shows, in metres. Long lifts and runs are what people look for first. */
export function runLabelDistance(label: Pick<RunLabel, 'kind' | 'lengthM'>): number {
  if (label.kind === 'lift') return label.lengthM > 1200 ? 12000 : label.lengthM > 350 ? 7000 : 2500;
  return label.lengthM > 2500 ? 8500 : label.lengthM > 900 ? 6000 : 3000;
}

/** Below the main villages and peaks, above small hamlets. Lifts go first: there are fewer of them. */
export function runLabelPriority(label: Pick<RunLabel, 'kind' | 'lengthM'>): number {
  const size = Math.min(1, label.lengthM / 3000);
  return label.kind === 'lift' ? 47 + 6 * size : 36 + 10 * size;
}

/** Runs and lifts named at once: a phone keeps enough map free to see the lines themselves. */
export const maxRunsOnScreen = (widthPx: number): number => (widthPx <= 760 ? 18 : 40);
