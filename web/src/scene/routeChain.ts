import type { RouteStep } from '../ui/resort/view/resortViewTypes.ts';

/** One way along the map: a stretch of run, a lift ride or a short walk. */
export interface ChainArc {
  to: number;
  cost: number;
  step: RouteStep;
  dropM: number;
  penaltyS?: number;
}

export interface ChainStop {
  /** The pieces that make up this run, or the one lift. */
  ids: readonly string[];
  /** The piece the rider pointed at: the route must go over it. */
  at?: string;
  /** Somewhere beside the runs, such as a restaurant, to go to and carry on from. */
  place?: { lat: number; lon: number };
  /** The place on the network. Left out when nothing leads there. */
  node?: number;
}

export interface ChainLeg {
  /** How to get to this stop from the one before. Empty when they meet. */
  connect: RouteStep[];
  /** The part of the stop itself that is ridden. Empty when the stop is not on this map. */
  ride: RouteStep[];
  /** No way was found from the stop before, so the route starts again here. */
  gap: boolean;
  /** The stop is not on this map, or nothing leads to it. */
  missing?: boolean;
  durationS: number;
}

export interface RouteChain {
  legs: ChainLeg[];
  distanceM: number;
  dropM: number;
  liftCount: number;
  durationS: number;
  /** The way from the last stop to where the day ends. Null when there is none to be found. */
  tail: RouteStep[] | null;
  /** Runs and lifts that can be taken right after the last stop, nearest first. */
  next: string[];
  /** Some of the way between stops is of a kind the rider switched off. */
  usesOff?: boolean;
}

type Adjacency = ReadonlyMap<number, readonly ChainArc[]>;

interface Ride {
  from: number;
  to: number;
  arcs: ChainArc[];
  seconds: number;
}

/** Skipping part of a chosen run costs this share of the time it would take to ski that part. */
const SKIP_WEIGHT = 0.6;
/** Picked from a list, without a place on the run: at least this much of it must be skied. */
const MIN_SHARE = 0.4;
/** Outweighs any run, so that the longest way down always takes in the piece asked for. */
const MUST_PASS_S = 1e6;
/** An extra lift nobody asked for is worth some detour on skis. */
const EXTRA_LIFT_S = 180;
/** What counts as "connected" when suggesting the next stop. */
const NEXT_REACH_S = 160;

class MinHeap {
  private readonly items: Array<[number, number]> = [];

  get size(): number {
    return this.items.length;
  }

  push(cost: number, node: number): void {
    const a = this.items;
    let i = a.push([cost, node]) - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (a[p][0] <= a[i][0]) break;
      [a[p], a[i]] = [a[i], a[p]];
      i = p;
    }
  }

  pop(): [number, number] {
    const a = this.items;
    const top = a[0];
    const last = a.pop()!;
    if (a.length > 0) {
      a[0] = last;
      let i = 0;
      for (;;) {
        let s = i;
        const l = 2 * i + 1;
        if (l < a.length && a[l][0] < a[s][0]) s = l;
        if (l + 1 < a.length && a[l + 1][0] < a[s][0]) s = l + 1;
        if (s === i) break;
        [a[s], a[i]] = [a[i], a[s]];
        i = s;
      }
    }
    return top;
  }
}

function spread(
  adj: Adjacency,
  seeds: ReadonlyMap<number, number>,
  extraLiftS: number,
  reach = Infinity,
  canUse: (arc: ChainArc) => boolean = () => true,
) {
  const cost = new Map<number, number>(seeds);
  const via = new Map<number, { from: number; arc: ChainArc }>();
  const done = new Set<number>();
  const heap = new MinHeap();
  for (const [node, c] of seeds) heap.push(c, node);
  while (heap.size > 0) {
    const [c, node] = heap.pop();
    if (done.has(node)) continue;
    done.add(node);
    for (const arc of adj.get(node) ?? []) {
      if (!canUse(arc)) continue;
      const next = c + arc.cost + (arc.step.kind === 'lift' ? extraLiftS : 0);
      if (next > reach || next >= (cost.get(arc.to) ?? Infinity)) continue;
      cost.set(arc.to, next);
      via.set(arc.to, { from: node, arc });
      heap.push(next, arc.to);
    }
  }
  return { cost, via };
}

const arcSeconds = (arc: ChainArc) => arc.cost - (arc.penaltyS ?? 0);

/** Every way to ride a stop: a lift is taken whole, a run from any junction down to any later one. */
function ridesOf(adj: Adjacency, stop: ChainStop): Ride[] {
  if (stop.node !== undefined) return [{ from: stop.node, to: stop.node, arcs: [], seconds: 0 }];
  const ids = new Set(stop.ids);
  const own = new Map<number, ChainArc[]>();
  for (const [node, arcs] of adj) {
    const mine = arcs.filter((arc) => arc.step.kind !== 'walk' && ids.has(arc.step.id ?? ''));
    if (mine.length > 0) own.set(node, mine);
  }

  const rides: Ride[] = [];
  for (const start of own.keys()) {
    if (own.get(start)!.some((arc) => arc.step.kind === 'lift')) {
      for (const arc of own.get(start)!) {
        rides.push({ from: start, to: arc.to, arcs: [arc], seconds: arc.cost });
      }
      continue;
    }
    // The longest way down to each junction. Flat stretches can form loops, so arcs back are left out.
    const order: number[] = [];
    const state = new Map<number, 1 | 2>();
    const ahead = new Map<number, ChainArc[]>();
    const visit = (node: number) => {
      state.set(node, 1);
      const kept: ChainArc[] = [];
      for (const arc of own.get(node) ?? []) {
        if (state.get(arc.to) === 1) continue;
        kept.push(arc);
        if (!state.has(arc.to)) visit(arc.to);
      }
      ahead.set(node, kept);
      state.set(node, 2);
      order.push(node);
    };
    visit(start);
    order.reverse();

    const best = new Map<number, { seconds: number; from: number; arc: ChainArc | null }>([
      [start, { seconds: 0, from: start, arc: null }],
    ]);
    for (const node of order) {
      const here = best.get(node)!;
      for (const arc of ahead.get(node)!) {
        const seconds =
          here.seconds + arcSeconds(arc) + (stop.at && arc.step.id === stop.at ? MUST_PASS_S : 0);
        if (seconds > (best.get(arc.to)?.seconds ?? -1)) {
          best.set(arc.to, { seconds, from: node, arc });
        }
      }
    }
    for (const [end] of best) {
      if (end === start) continue;
      const arcs: ChainArc[] = [];
      for (let node = end; node !== start; node = best.get(node)!.from) {
        arcs.push(best.get(node)!.arc!);
      }
      rides.push({
        from: start,
        to: end,
        arcs: arcs.reverse(),
        seconds: arcs.reduce((sum, arc) => sum + arcSeconds(arc), 0),
      });
    }
  }
  return rides;
}

/**
 * Joins the chosen stops, in order, into one route.
 * Each stop is ridden as fully as makes sense: a run is left or joined half-way only when going
 * all the way would cost more than it gives.
 */
export function chainStops(
  adj: Adjacency,
  stops: readonly ChainStop[],
  /** Where the rider is now, with the seconds to get to each place. */
  start?: ReadonlyMap<number, number>,
  /** Where the day ends, with the seconds it takes to get there from each place. */
  goal?: ReadonlyMap<number, number>,
): RouteChain {
  interface Layer {
    gap: boolean;
    missing: boolean;
    via: Map<number, { from: number; arc: ChainArc }>;
    /** Where the way into this stop began, by the node it ends at. */
    exits: Map<number, { cost: number; ride: Ride }>;
  }

  const layers: Layer[] = [];
  let exits: ReadonlyMap<number, number> | null = start && start.size > 0 ? start : null;
  for (const stop of stops) {
    const rides = ridesOf(adj, stop);
    if (rides.length === 0) {
      layers.push({ gap: false, missing: true, via: new Map(), exits: new Map() });
      continue;
    }
    const whole = Math.max(...rides.map((ride) => ride.seconds));
    const isLift = rides[0].arcs[0]?.step.kind === 'lift';
    const wanted = rides.filter((ride) =>
      isLift ||
      (stop.at
        ? ride.arcs.some((arc) => arc.step.id === stop.at)
        : ride.seconds >= MIN_SHARE * whole),
    );
    const solve = (
      reached: ReadonlyMap<number, number> | null,
      choice = wanted.length > 0 ? wanted : rides,
    ) => {
      const out = new Map<number, { cost: number; ride: Ride }>();
      for (const ride of choice) {
        const before = reached ? reached.get(ride.from) : 0;
        if (before === undefined) continue;
        const skipped = isLift ? 0 : SKIP_WEIGHT * (whole - ride.seconds);
        const cost = before + skipped + (isLift ? ride.arcs[0].cost : 0);
        if (cost < (out.get(ride.to)?.cost ?? Infinity)) out.set(ride.to, { cost, ride });
      }
      return out;
    };

    const way = exits ? spread(adj, exits, EXTRA_LIFT_S) : null;
    let solved = way ? solve(way.cost) : solve(null);
    if (way && solved.size === 0) solved = solve(way.cost, rides);
    const gap = way !== null && solved.size === 0;
    if (gap) solved = solve(null);
    layers.push({
      gap,
      missing: false,
      via: way && !gap ? way.via : new Map(),
      exits: solved,
    });
    exits = new Map([...solved].map(([node, rec]) => [node, rec.cost]));
  }

  const chain: RouteChain = {
    legs: stops.map(() => ({ connect: [], ride: [], gap: false, durationS: 0 })),
    distanceM: 0,
    dropM: 0,
    liftCount: 0,
    durationS: 0,
    tail: null,
    next: [],
  };
  const count = (arc: ChainArc, leg: { durationS: number }) => {
    if (arc.step.kind === 'piste') chain.distanceM += arc.step.metres;
    if (arc.step.kind === 'lift') chain.liftCount += 1;
    chain.dropM += arc.dropM;
    leg.durationS += arcSeconds(arc);
  };

  let end: number | null = null;
  let last: Ride | null = null;
  if (goal && goal.size > 0 && exits) {
    const way = spread(adj, exits, EXTRA_LIFT_S);
    let best = Infinity;
    for (const [node, seconds] of goal) {
      const total = (way.cost.get(node) ?? Infinity) + seconds;
      if (total < best) {
        best = total;
        end = node;
      }
    }
    if (end !== null) {
      const home = { durationS: goal.get(end)! };
      chain.tail = [];
      for (let rec = way.via.get(end); rec; rec = way.via.get(end)) {
        chain.tail.unshift(rec.arc.step);
        count(rec.arc, home);
        end = rec.from;
      }
      chain.durationS += home.durationS;
    }
  }
  for (let i = layers.length - 1; i >= 0; i -= 1) {
    const layer = layers[i];
    const leg = chain.legs[i];
    if (layer.missing) {
      leg.missing = true;
      continue;
    }
    if (end === null || !layer.exits.has(end)) {
      let best = Infinity;
      for (const [node, rec] of layer.exits) {
        if (rec.cost < best) {
          best = rec.cost;
          end = node;
        }
      }
    }
    const ride: Ride = layer.exits.get(end!)!.ride;
    last ??= ride;
    leg.ride = ride.arcs.map((arc) => arc.step);
    for (const arc of ride.arcs) count(arc, leg);

    let node = ride.from;
    for (let rec = layer.via.get(node); rec; rec = layer.via.get(node)) {
      leg.connect.unshift(rec.arc.step);
      count(rec.arc, leg);
      node = rec.from;
    }
    leg.gap = layer.gap;
    chain.durationS += leg.durationS;
    end = layer.gap ? null : node;
  }

  if (last) {
    const seeds = new Map<number, number>([[last.to, 0]]);
    const reached = spread(adj, seeds, 0, NEXT_REACH_S, (arc) => arc.step.kind !== 'lift').cost;
    // Lifts and runs along the last stop are connected too, they just come after those at its end
    for (const arc of last.arcs.slice(0, -1)) {
      if (!reached.has(arc.to)) reached.set(arc.to, NEXT_REACH_S);
    }
    const own = new Set(last.arcs.map((arc) => arc.step.id));
    const next = new Map<string, number>();
    for (const [node, cost] of reached) {
      for (const arc of adj.get(node) ?? []) {
        const id = arc.step.id;
        if (!id || arc.step.kind === 'walk' || own.has(id)) continue;
        if (cost < (next.get(id) ?? Infinity)) next.set(id, cost);
      }
    }
    chain.next = [...next].sort((a, b) => a[1] - b[1]).map(([id]) => id);
  }
  return chain;
}
