import { describe, expect, it } from 'vitest';
import { loadGraph } from './pack_fixture.ts';

/** From one lift, the ids of every other lift that can be reached and returned from. */
function linkedLifts(id: string, from: string) {
  const { graph, map } = loadGraph(id);
  const named = (name: string) => {
    const lift = map.lifts.features.find((f) => f.properties.name === name);
    if (!lift) throw new Error(`${id} has no lift called ${name}`);
    return String(lift.id);
  };
  const plan = (a: string, b: string) => graph.planRoute(a, b, { fromAt: 'start', toAt: 'start' });
  const hub = named(from);
  return (to: string) => {
    const there = plan(hub, named(to));
    const back = plan(named(to), hub);
    return [there, back].every((route) => route !== null && !('error' in route));
  };
}

describe('French areas that are joined on skis', () => {
  it.each([
    ['trois-vallees', 'Saulire Express 1', ['Bouquetin', 'Cime Caron']],
    ['tignes-val-disere', 'Tovière', ['Grande Motte', 'Solaise', 'Aiguille Percée']],
    ['portes-du-soleil', 'Mossettes', ['Chavanette', 'Super-Morzine', 'Linga', 'Super-Châtel', 'Morgins-Foilleuse']],
    ['grand-massif', 'Grandes Platières', ['Plan Moulin', 'Vernant']],
    ['alpe-dhuez', 'Pic Blanc', ['TC Alpette', 'Signal', 'Auris Express']],
    ['serre-chevalier', 'Cucumelle', ['Yret', 'Eychauda', 'Prorel']],
    ['les-2-alpes', 'Jandri I', ['Diable', 'Vallée Blanche']],
    ['chamonix', 'Brévent', ['Index', 'Flégère', 'Parsa']],
  ])('%s', (id, from, lifts) => {
    const linked = linkedLifts(id, from);
    expect(lifts.filter((lift) => !linked(lift))).toEqual([]);
  });
});
