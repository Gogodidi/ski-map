import * as THREE from 'three';
import type { PlannedRoute, RouteSegment, RouteStop } from '../types/pack';
import type { ParsedLift, ParsedPiste } from './pistesAndLifts';

export type MaxDifficultyFilter = 'all' | 'intermediate' | 'easy';

interface GraphNode {
  id: number;
  x: number;
  y: number;
  z: number;
  edges: GraphEdge[];
}

interface GraphEdge {
  to: number;
  cost: number;
  segment: RouteSegment;
}

const DIFF_RANK: Record<string, number> = {
  easy: 1,
  intermediate: 2,
  advanced: 3,
  expert: 4,
  freeride: 5,
};

function allowedDifficulty(diff: string | undefined, filter: MaxDifficultyFilter): boolean {
  if (!diff) return true;
  const r = DIFF_RANK[diff] ?? 2;
  if (filter === 'easy') return r <= 1;
  if (filter === 'intermediate') return r <= 2;
  return true;
}

export class SkiRoutePlanner {
  private readonly nodes: GraphNode[] = [];
  readonly stops: RouteStop[] = [];
  private readonly overlayGroup = new THREE.Group();

  constructor(pistes: ParsedPiste[], lifts: ParsedLift[]) {
    this.overlayGroup.name = 'planned_route';

    const getOrAddNode = (x: number, y: number, z: number, mergeRadius = 42): GraphNode => {
      for (const n of this.nodes) {
        if (Math.hypot(n.x - x, n.z - z) <= mergeRadius) {
          return n;
        }
      }
      const node: GraphNode = { id: this.nodes.length, x, y, z, edges: [] };
      this.nodes.push(node);
      return node;
    };

    const stopSeen = new Set<string>();
    const addStop = (id: string, label: string, kind: 'lift_top' | 'lift_bottom', n: GraphNode) => {
      if (stopSeen.has(id)) return;
      stopSeen.add(id);
      this.stops.push({ id, label, kind, x: n.x, z: n.z, elevation: n.y });
    };

    // Add lift edges (strictly bottom -> top)
    for (const lift of lifts) {
      if (lift.points3D.length < 2) continue;
      const first = lift.points3D[0];
      const last = lift.points3D[lift.points3D.length - 1];
      const oriented = first[1] <= last[1] ? lift.points3D : [...lift.points3D].reverse();
      const b = oriented[0];
      const t = oriented[oriented.length - 1];
      const nBottom = getOrAddNode(b[0], b[1], b[2], 35);
      const nTop = getOrAddNode(t[0], t[1], t[2], 35);
      const dur = lift.durationSeconds ?? Math.max(60, lift.lengthM / 3.2);
      nBottom.edges.push({
        to: nTop.id,
        cost: dur * 1.15,
        segment: {
          kind: 'lift',
          name: lift.name,
          liftType: lift.liftType,
          lengthM: lift.lengthM,
          elevDeltaM: t[1] - b[1],
          durationSec: dur,
          points: oriented,
        },
      });

      if (lift.name && lift.name !== '未命名纜車' && lift.liftType !== 'magic_carpet') {
        addStop(`bot:${nBottom.id}`, `${lift.name} 山麓 (${Math.round(nBottom.y)}m)`, 'lift_bottom', nBottom);
        addStop(`top:${nTop.id}`, `${lift.name} 山頂 (${Math.round(nTop.y)}m)`, 'lift_top', nTop);
      }
    }

    // Add downhill piste edges (LineString only, high -> low)
    for (const piste of pistes) {
      if (piste.isPolygon || piste.points3D.length < 2) continue;
      const first = piste.points3D[0];
      const last = piste.points3D[piste.points3D.length - 1];
      const oriented = first[1] >= last[1] ? piste.points3D : [...piste.points3D].reverse();
      const startPt = oriented[0];
      const endPt = oriented[oriented.length - 1];
      const nStart = getOrAddNode(startPt[0], startPt[1], startPt[2], 42);
      const nEnd = getOrAddNode(endPt[0], endPt[1], endPt[2], 42);
      if (nStart.id === nEnd.id) continue;

      const dur = Math.max(25, piste.lengthM / 9.5); // ~34 km/h average cruise
      const diffPenalty = (DIFF_RANK[piste.difficulty] ?? 2) * 8;
      nStart.edges.push({
        to: nEnd.id,
        cost: dur + diffPenalty,
        segment: {
          kind: 'piste',
          name: piste.name,
          difficulty: piste.difficulty,
          lengthM: piste.lengthM,
          elevDeltaM: endPt[1] - startPt[1],
          durationSec: dur,
          points: oriented,
        },
      });
    }

    // Directional short transfer walk links between adjacent nodes (no uphill climbing across slopes)
    const maxWalk = 95;
    const addWalkEdge = (from: GraphNode, to: GraphNode, d: number) => {
      const dy = to.y - from.y;
      const dur = d / 1.2;
      if (dy <= 3 && d <= maxWalk) {
        from.edges.push({
          to: to.id,
          cost: dur * 1.8 + 20,
          segment: {
            kind: 'walk',
            name: '連接滑行/步行',
            lengthM: d,
            elevDeltaM: dy,
            durationSec: dur,
            points: [
              [from.x, from.y, from.z],
              [to.x, to.y, to.z],
            ],
          },
        });
      } else if (dy > 3 && dy <= 6 && d <= 60 && dy / d <= 0.12) {
        from.edges.push({
          to: to.id,
          cost: dur * 1.8 + 20 + dy * 12,
          segment: {
            kind: 'walk',
            name: '連接滑行/步行',
            lengthM: d,
            elevDeltaM: dy,
            durationSec: dur,
            points: [
              [from.x, from.y, from.z],
              [to.x, to.y, to.z],
            ],
          },
        });
      }
    };
    for (let i = 0; i < this.nodes.length; i++) {
      const a = this.nodes[i];
      for (let j = i + 1; j < this.nodes.length; j++) {
        const b = this.nodes[j];
        const d = Math.hypot(a.x - b.x, a.z - b.z);
        if (d > 0 && d <= maxWalk) {
          addWalkEdge(a, b, d);
          addWalkEdge(b, a, d);
        }
      }
    }

    this.stops.sort((a, b) => b.elevation - a.elevation);
  }

  getOverlayGroup(): THREE.Group {
    return this.overlayGroup;
  }

  private findNearestNode(x: number, z: number): number {
    let best = 0;
    let bestDist = Infinity;
    for (const n of this.nodes) {
      const d = Math.hypot(n.x - x, n.z - z);
      if (d < bestDist) {
        bestDist = d;
        best = n.id;
      }
    }
    return best;
  }

  plan(startStopId: string, endStopId: string, filter: MaxDifficultyFilter): PlannedRoute | null {
    const startStop = this.stops.find((s) => s.id === startStopId);
    const endStop = this.stops.find((s) => s.id === endStopId);
    if (!startStop || !endStop) return null;

    const startId = this.findNearestNode(startStop.x, startStop.z);
    const endId = this.findNearestNode(endStop.x, endStop.z);
    if (startId === endId) return null;

    const n = this.nodes.length;
    const dist = new Float64Array(n).fill(Infinity);
    const prevNode = new Int32Array(n).fill(-1);
    const prevEdge: Array<GraphEdge | null> = new Array(n).fill(null);
    const visited = new Uint8Array(n);

    dist[startId] = 0;

    for (let iter = 0; iter < n; iter++) {
      let u = -1;
      let best = Infinity;
      for (let i = 0; i < n; i++) {
        if (!visited[i] && dist[i] < best) {
          best = dist[i];
          u = i;
        }
      }
      if (u === -1 || u === endId) break;
      visited[u] = 1;

      for (const edge of this.nodes[u].edges) {
        if (edge.segment.kind === 'piste' && !allowedDifficulty(edge.segment.difficulty, filter)) {
          continue;
        }
        const alt = dist[u] + edge.cost;
        if (alt < dist[edge.to]) {
          dist[edge.to] = alt;
          prevNode[edge.to] = u;
          prevEdge[edge.to] = edge;
        }
      }
    }

    if (!Number.isFinite(dist[endId])) return null;

    const segments: RouteSegment[] = [];
    let cur = endId;
    while (cur !== startId && prevEdge[cur] !== null) {
      segments.push(prevEdge[cur]!.segment);
      cur = prevNode[cur];
    }
    segments.reverse();

    let totalDistanceM = 0;
    let totalDescentM = 0;
    let totalAscentM = 0;
    let totalSec = 0;
    for (const s of segments) {
      totalDistanceM += s.lengthM;
      totalSec += s.durationSec;
      if (s.elevDeltaM < 0) totalDescentM += Math.abs(s.elevDeltaM);
      else totalAscentM += s.elevDeltaM;
    }

    return {
      segments,
      totalDistanceM,
      totalDescentM,
      totalAscentM,
      estimatedMinutes: Math.max(1, Math.round(totalSec / 60)),
    };
  }

  highlightRoute(route: PlannedRoute | null): void {
    this.clearOverlay();
    if (!route || route.segments.length === 0) return;

    for (const seg of route.segments) {
      const yOff = seg.kind === 'lift' ? 20 : 8.5;
      const pts = seg.points.map(([x, y, z]) => new THREE.Vector3(x, y + yOff, z));
      if (pts.length < 2) continue;
      const curve = new THREE.CatmullRomCurve3(pts);
      const geo = new THREE.TubeGeometry(curve, Math.max(8, Math.min(64, pts.length * 2)), 7.5, 8, false);
      const mat = new THREE.MeshBasicMaterial({
        color: seg.kind === 'lift' ? 0xfacc15 : seg.kind === 'walk' ? 0xe2e8f0 : 0x22d3ee,
        transparent: true,
        opacity: 0.95,
      });
      const mesh = new THREE.Mesh(geo, mat);
      this.overlayGroup.add(mesh);
    }

    // Start & end beacon spheres
    const firstPt = route.segments[0].points[0];
    const lastSeg = route.segments[route.segments.length - 1];
    const lastPt = lastSeg.points[lastSeg.points.length - 1];

    const startPin = new THREE.Mesh(
      new THREE.SphereGeometry(24, 16, 12),
      new THREE.MeshBasicMaterial({ color: 0x10b981 }),
    );
    startPin.position.set(firstPt[0], firstPt[1] + 28, firstPt[2]);
    this.overlayGroup.add(startPin);

    const endPin = new THREE.Mesh(
      new THREE.SphereGeometry(24, 16, 12),
      new THREE.MeshBasicMaterial({ color: 0xf43f5e }),
    );
    endPin.position.set(lastPt[0], lastPt[1] + 28, lastPt[2]);
    this.overlayGroup.add(endPin);
  }

  clearOverlay(): void {
    while (this.overlayGroup.children.length > 0) {
      const child = this.overlayGroup.children.pop() as THREE.Mesh;
      child.geometry?.dispose();
      const mat = child.material;
      if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
      else mat?.dispose();
    }
  }

  dispose(): void {
    this.clearOverlay();
  }
}
