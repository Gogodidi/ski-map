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
