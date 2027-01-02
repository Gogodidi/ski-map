import { act, renderHook } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { ensureSkiResortBridge, registerBridgeHandlers } from '../../src/core/androidBridge.ts';
import { parseSkied, type SkiedAdded } from '../../src/planner/skied.ts';
import type { CatalogEntry, Ski3dViewerHandle, SkiedLine } from '../../src/ui/resort/view/resortViewTypes.ts';
import { skiedMessages } from '../../src/ui/resort/view/skiedMessages.ts';
import { useSkied } from '../../src/ui/resort/view/useSkied.ts';
import { graph, map } from './paradiski_fixture.ts';

const lift = map.lifts.features.find((f) => f.properties.name === 'Transarc I')!.id;
const run = graph.runGroups().flat().map((id) => graph.getEdge(id)!)
  .filter((e) => e.kind === 'piste' && e.name).sort((a, b) => b.length - a.length)[0];

const drawn: SkiedLine[][] = [];
const viewer = {
  runGroups: () => graph.runGroups(),
  planChain: (...args: Parameters<typeof graph.planChain>) => graph.planChain(...args),
  stepPaths: (...args: Parameters<typeof graph.stepPaths>) => graph.stepPaths(...args),
  setSkied: (lines: SkiedLine[]) => drawn.push(lines),
  frameSkied: vi.fn(),
} as unknown as Ski3dViewerHandle;
const entries = graph.runGroups().flat().map((id) => graph.getEdge(id) as unknown as CatalogEntry);
const sent: SkiedAdded[] = [];
const onClosed = vi.fn();
const options = {
  viewer,
  entries,
  entryById: new Map(entries.map((e) => [e.id, e])),
  m: skiedMessages('en'),
  entryName: (e: CatalogEntry) => e.name,
  onToast: () => {},
  onChanged: (added: SkiedAdded) => sent.push(added),
  onClosed,
};

const line = [[45.57, 6.8], [45.571, 6.801], [45.58, 6.82], [45.581, 6.821]];
const day = (added: unknown = []) => JSON.stringify({ title: 'Day 1', date: '2027-02-10', tracks: [line], added });

it('leaves a gap open where the phone lost its position', () => {
  const view = parseSkied(JSON.stringify({ title: 'x', tracks: [line, [[45.5, 6.8]], ['bad', [1, 'a'], [200, 3]]] }))!;
  expect(view.tracks).toEqual([line.slice(0, 2), line.slice(2)]);
  expect(view.date).toBeNull();
  expect(parseSkied('{')).toBeNull();
  expect(parseSkied('null')).toBeNull();
});

it('adds and takes away runs, apart from what was recorded', () => {
  const { result } = renderHook(() => useSkied(options));
  act(() => void result.current.open(day()));
  expect(drawn.at(-1)!.map((l) => l.filled)).toEqual([false, false]);

  act(() => result.current.tap(lift));
  act(() => result.current.tap(run.id));
  expect(sent.at(-1)).toMatchObject({ date: '2027-02-10', runs: 1, lifts: 1 });
  expect(sent.at(-1)!.dropM).toBeGreaterThan(50);
  expect(sent.at(-1)!.distanceM).toBeGreaterThan(run.length / 2);
  expect(drawn.at(-1)!.filter((l) => l.filled).length).toBeGreaterThanOrEqual(2);

  // What was sent can be shown again
  act(() => void result.current.open(day(sent.at(-1)!.stops)));
  expect(result.current.rides.map((r) => r.missing)).toEqual([false, false]);
  act(() => result.current.remove(0));
  act(() => result.current.tap(run.id));
  expect(sent.at(-1)).toMatchObject({ stops: [], runs: 0, lifts: 0, dropM: 0 });

  act(() => result.current.close());
  expect(onClosed).toHaveBeenCalledTimes(1);
  expect(drawn.at(-1)).toEqual([]);
});

it('only shows a whole trip, without changing it', () => {
  const { result } = renderHook(() => useSkied(options));
  const before = sent.length;
  act(() => void result.current.open(JSON.stringify({ title: 'Trip', tracks: [line], added: [] })));
  expect(result.current.editable).toBe(false);
  act(() => result.current.tap(lift));
  expect(sent).toHaveLength(before);
});

it("keeps the app's request until the map is ready", () => {
  ensureSkiResortBridge().showSkied(day());
  const showSkied = vi.fn();
  registerBridgeHandlers({ openDayRoute: () => {}, showSkied });
  expect(showSkied).toHaveBeenCalledWith(day());
});
