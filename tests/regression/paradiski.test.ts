import { describe, expect, it } from 'vitest';
import { BLUE_LEVEL } from '../../src/scene/cleanPisteGraph.ts';
import type { PlannedRoute } from '../../src/ui/resort/view/resortViewTypes.ts';
import { graph, map } from './paradiski_fixture.ts';

const liftId = (name: string) => {
  const lift = map.lifts.features.find((f) => f.properties.name === name);
  if (!lift) throw new Error(`no lift ${name}`);
  return lift.id;
};
const plan = (from: string, to: string, filter = 'any'): string[] => {
  const route = graph.planRoute(liftId(from), liftId(to), {
    fromAt: 'start',
    toAt: 'start',
    filter,
  }) as PlannedRoute | { error: string } | null;
  if (!route || 'error' in route) throw new Error(`no route ${from} -> ${to} (${filter})`);
  return route.steps.map((s) => (s.id && graph.getEdge(s.id)?.name) || '');
};

describe('Paradiski pack', () => {
  it('keeps European blue runs apart from green and red', () => {
    const levels = new Set(graph.runs().map((e) => e.level));
    for (const level of [1, BLUE_LEVEL, 2, 3]) expect(levels).toContain(level);
  });

  it.each(['any', 'avoidAdvanced', 'beginner'])('crosses the Vanoise Express both ways (%s)', (filter) => {
    expect(plan('Varet', 'Roche de Mio 1', filter).join()).toContain('Vanoise Express');
    expect(plan('Roche de Mio 1', 'Varet', filter).join()).toContain('Vanoise Express');
  });

  it('can reach every main lift from Arc 1800 and come back', () => {
    const stuck: string[] = [];
    for (const lift of map.lifts.features) {
      const entry = graph.getEdge(lift.id);
      if (!entry || entry.length <= 300 || lift.id === liftId('Transarc I')) continue;
      for (const [from, to, fromAt] of [
        [liftId('Transarc I'), lift.id, 'start'],
        [lift.id, liftId('Transarc I'), 'end'],
      ] as const) {
        const route = graph.planRoute(from, to, { fromAt, toAt: 'start' });
        if (!route) stuck.push(`${graph.getEdge(from)?.name} -> ${graph.getEdge(to)?.name}`);
      }
    }
    expect(stuck).toEqual([]);
  });
});
