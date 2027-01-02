import { afterEach, describe, expect, it } from 'vitest';
import type { RouteChain } from '../../src/scene/routeChain.ts';
import { graph, map } from './paradiski_fixture.ts';

const groups = graph.runGroups();
const groupOf = (name: string) => {
  const sizeOf = (ids: string[]) => ids.reduce((sum, id) => sum + graph.getEdge(id)!.length, 0);
  const found = groups.filter((ids) => ids.some((id) => graph.getEdge(id)?.name === name));
  if (found.length === 0) throw new Error(`no run ${name}`);
  return found.sort((a, b) => sizeOf(b) - sizeOf(a))[0];
};
const lift = (name: string) => map.lifts.features.find((f) => f.properties.name === name)!.id;
const steps = (chain: RouteChain) => chain.legs.flatMap((leg) => [...leg.connect, ...leg.ride]);

afterEach(() => graph.setOff([]));

describe('routes over Paradiski', () => {
  it('treats the pieces of a run as one, each in exactly one group', () => {
    const all = groups.flat();
    expect(new Set(all).size).toBe(all.length);
    for (const run of graph.runs()) expect(all).toContain(run.id);
    expect(groups.some((ids) => ids.length > 1)).toBe(true);
  });

  it('joins lifts far apart into one route, in the order chosen', () => {
    const stops = ['Transarc I', 'Vanoise Express 1', 'Roche de Mio 1'].map((name) => ({ ids: [lift(name)] }));
    const chain = graph.planChain(stops)!;
    expect(chain.legs.map((leg) => leg.gap)).toEqual([false, false, false]);
    expect(chain.legs.map((leg) => leg.ride[0]?.id)).toEqual(stops.map((s) => s.ids[0]));
    expect(chain.liftCount).toBeGreaterThanOrEqual(3);
    expect(chain.next.length).toBeGreaterThan(0);
  });

  it('goes over the piece that was tapped', () => {
    // A few leftovers of a run, a few metres long, lead nowhere. Everything else must be skied.
    const missed = groups
      .filter((ids) => ids.length > 1)
      .flatMap((ids) => ids.map((at) => ({ ids, at })))
      .filter(({ at }) => graph.getEdge(at)!.length > 150)
      .filter(({ ids, at }) => !graph.planChain([{ ids, at }])!.legs[0].ride.some((s) => s.id === at));
    expect(missed.map(({ at }) => at)).toEqual([]);
  });

  it('marks a stop that is no longer on the map and carries on', () => {
    const chain = graph.planChain([{ ids: [lift('Transarc I')] }, { ids: ['gone'] }, { ids: [lift('Vanoise Express 1')] }])!;
    expect(chain.legs[1].ride).toEqual([]);
    expect(chain.legs[2].ride).not.toEqual([]);
  });

  it('plans around the colours switched off in the legend', () => {
    const stops = [{ ids: [lift('Transarc I')] }, { ids: [lift('Vanoise Express 1')] }];
    const levels = () =>
      steps(graph.planChain(stops)!).map((s) => graph.getEdge(s.id ?? '')).filter((e) => e?.kind === 'piste').map((e) => e!.level);
    graph.setOff(['2', '3']);
    expect(graph.planChain(stops)!.usesOff).toBeFalsy();
    for (const level of levels()) expect(level).toBeLessThan(2);
  });

  it('says so when there is no way without a colour that is off', () => {
    graph.setOff(['1', '1.5', '2', '3']);
    const chain = graph.planChain([{ ids: [lift('Transarc I')] }, { ids: [lift('Roche de Mio 1')] }])!;
    expect(chain.usesOff).toBe(true);
    expect(chain.legs[1].gap).toBe(false);
  });

  it('goes around what is closed, and through it only when there is no other way', () => {
    const stops = [{ ids: [lift('Transarc I')] }, { ids: [lift('Roche de Mio 1')] }];
    const used = (closed?: ReadonlySet<string>) => {
      const chain = graph.planChain(stops, { closed })!;
      expect(chain.legs[1].gap).toBe(false);
      return { chain, ids: chain.legs[1].connect.flatMap((s) => s.id ?? []) };
    };
    const first = used();
    const pistes = first.ids.filter((id) => graph.getEdge(id)!.kind === 'piste' && graph.getEdge(id)!.length > 300);
    const avoided = pistes.filter((id) => !used(new Set([id])).ids.includes(id));
    expect(avoided.length).toBeGreaterThan(0);

    // The only lifts between the two valleys
    const bridge = new Set(['Vanoise Express 1', 'Vanoise Express 2'].map(lift));
    const through = used(bridge);
    expect(through.ids.some((id) => bridge.has(id))).toBe(true);
    // Time is told as it is, without what was added to keep off closed lifts
    expect(through.chain.durationS).toBeLessThan(first.chain.durationS * 1.5);
  });

  it('starts and ends the day where the person stays', () => {
    // In the village, a short walk from Transarc
    const stay = { lat: 45.5727, lon: 6.7776 };
    const chain = graph.planChain([{ ids: [lift('Vanoise Express 1')] }], { from: stay, onFoot: true, to: stay })!;
    expect(chain.legs[0].gap).toBe(false);
    expect(chain.legs[0].connect.length).toBeGreaterThan(0);
    expect(chain.tail?.length).toBeGreaterThan(0);
    const nowhere = { lat: 46.5, lon: 7.9 };
    expect(graph.planChain([{ ids: [lift('Transarc I')] }], { to: nowhere })!.tail).toBeNull();
  });

  it('knows runs by the name on the piste', () => {
    expect(groupOf('Aiguille Rouge').length).toBeGreaterThan(0);
  });
});

describe('lunch on the way', () => {
  // Beside Le Forperet, Plagne Montalbert, and beside the run down from Roche de Mio
  const places = { forperet: { lat: 45.52618, lon: 6.63285 }, valley: { lat: 45.5546, lon: 6.64079 } };
  const gentil = { ids: [lift('TKE - Gentil')] };

  it('goes to the restaurant and carries on from it', () => {
    const chain = graph.planChain([gentil, { ids: [], place: places.forperet }, gentil])!;
    expect(chain.legs.map((leg) => [leg.gap, leg.missing])).toEqual([[false, undefined], [false, undefined], [false, undefined]]);
    expect(chain.legs[1].ride).toEqual([]);
    expect(chain.legs[1].connect.length).toBeGreaterThan(0);
    // The way there ends beside the restaurant, and the way on starts in the same spot
    const ends = (i: number) => graph.stepPaths(chain.legs[i].connect.filter((s) => s.kind !== 'walk'));
    const arrive = ends(1).at(-1)!.at(-1)!;
    const metres = Math.hypot((arrive[0] - places.forperet.lat) * 110950, (arrive[1] - places.forperet.lon) * 78000);
    expect(metres).toBeLessThan(160);
  });

  it('says so when skis do not get there', () => {
    const chain = graph.planChain([gentil, { ids: [], place: places.valley }, gentil])!;
    expect(chain.legs[1].missing).toBe(true);
    expect(chain.legs[2].gap).toBe(false);
  });

  it('leaves routes without a restaurant as they were', () => {
    const stops = ['Transarc I', 'Vanoise Express 1'].map((name) => ({ ids: [lift(name)] }));
    const before = graph.planChain(stops);
    graph.planChain([...stops, { ids: [], place: places.forperet }]);
    expect(graph.planChain(stops)).toEqual(before);
  });
});
