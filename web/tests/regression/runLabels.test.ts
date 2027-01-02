import { describe, expect, it } from 'vitest';
import { placeLabels } from '../../src/scene/mapNames.ts';
import { buildRunLabels, type LabelledEdge } from '../../src/scene/runLabels.ts';
import { graph } from './paradiski_fixture.ts';

const edge = (id: string, x: number, extra: Partial<LabelledEdge> = {}): LabelledEdge => ({
  id,
  kind: 'piste',
  name: 'Arpette',
  level: 2,
  liftType: '',
  length: 1000,
  points3D: [
    [x, 0, 0],
    [x + 1000, -200, 0],
  ],
  ...extra,
});

describe('names of runs and lifts', () => {
  it('gives the pieces of one run a single name', () => {
    const labels = buildRunLabels([edge('a', 0), edge('c', 2100), edge('b', 1050)]);
    expect(labels).toHaveLength(1);
    expect([...labels[0].ids].sort()).toEqual(['a', 'b', 'c']);
    expect(labels[0].lengthM).toBe(3000);
  });

  it('keeps runs apart that only share a name', () => {
    expect(buildRunLabels([edge('a', 0), edge('b', 9000)])).toHaveLength(2);
    expect(buildRunLabels([edge('a', 0), edge('b', 0, { level: 3 })])).toHaveLength(2);
    expect(buildRunLabels([edge('a', 0), edge('b', 0, { kind: 'lift', level: 0 })])).toHaveLength(2);
  });

  it('leaves out trails, roads and lines without a name', () => {
    expect(buildRunLabels([edge('a', 0, { level: 4 }), edge('b', 0, { level: 5 }), edge('c', 0, { name: '' })])).toEqual([]);
  });

  it('names every named run and lift of Les Arcs and La Plagne once', () => {
    const labels = graph.runLabels();
    const ids = labels.flatMap((l) => l.ids);
    expect(new Set(ids).size).toBe(ids.length);
    const named = graph.runs().filter((r) => r.name);
    expect(new Set(ids)).toEqual(new Set(named.map((r) => r.id)));
    const names = (kind: string) => labels.filter((l) => l.kind === kind).map((l) => l.name);
    expect(names('lift')).toEqual(expect.arrayContaining(['Transarc I', 'Varet', 'Arpette', 'Roche de Mio']));
    expect(names('piste')).toEqual(expect.arrayContaining(['Aiguille Rouge', 'Arpette']));
    for (const label of labels) for (const p of label.anchors) expect(p.every(Number.isFinite), label.name).toBe(true);
  });

  it('limits run names without taking room from place names', () => {
    const box = (sx: number, isRun: boolean) => ({ sx, sy: 0, width: 50, height: 20, priority: isRun ? 50 : 10, isName: !isRun, isRun });
    const all = [box(0, true), box(100, true), box(200, true), box(300, false)];
    const kept = placeLabels(all, 1, 2);
    expect([...kept].filter((l) => l.isRun)).toHaveLength(2);
    expect([...kept].filter((l) => l.isName)).toHaveLength(1);
  });
});
