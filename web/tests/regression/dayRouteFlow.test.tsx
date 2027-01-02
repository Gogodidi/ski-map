import { act, render, renderHook } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { ensureSkiResortBridge } from '../../src/core/androidBridge.ts';
import { forgetDayRoutes, readDayRoutes } from '../../src/planner/dayRoute.ts';
import { LiveNow } from '../../src/ui/resort/view/DayRoutePanel.tsx';
import { dayRouteMessages } from '../../src/ui/resort/view/dayRouteMessages.ts';
import type { CatalogEntry, Ski3dViewerHandle } from '../../src/ui/resort/view/resortViewTypes.ts';
import { useDayRoute } from '../../src/ui/resort/view/useDayRoute.ts';
import { graph, map } from './paradiski_fixture.ts';

const lift = (name: string) => map.lifts.features.find((f) => f.properties.name === name)!.id;
const lifts = ['Transarc I', 'Transarc II', 'Vanoise Express 1'].map(lift);

const viewer = {
  runGroups: () => graph.runGroups(),
  planChain: (...args: Parameters<typeof graph.planChain>) => graph.planChain(...args),
  stepPaths: (...args: Parameters<typeof graph.stepPaths>) => graph.stepPaths(...args),
  focusUserLocation: vi.fn(),
} as unknown as Ski3dViewerHandle;
const entries = graph.runGroups().flat().map((id) => graph.getEdge(id) as unknown as CatalogEntry);
const options = {
  viewer,
  resortId: 'paradiski',
  entries,
  entryById: new Map(entries.map((e) => [e.id, e])),
  enabled: true,
  front: true,
  quiet: true,
  legendOff: [],
  conditions: {},
  m: dayRouteMessages('en'),
  entryName: (e: CatalogEntry) => e.name,
  onToast: () => {},
  onFly: () => {},
  onShow: () => {},
};

beforeEach(() => {
  window.localStorage.clear();
  forgetDayRoutes();
});

it('plans, saves, skis and changes a route', () => {
  const sent: string[] = [];
  window.AndroidHost = { onDayRoutesChanged: (json: string) => sent.push(json) } as unknown as typeof window.AndroidHost;
  const { result } = renderHook(() => useDayRoute(options));
  const day = () => result.current;

  act(() => day().actions.newRoute());
  for (const id of lifts.slice(0, 2)) act(() => void day().actions.addId(id));
  expect(day().planned?.problems).toEqual([null, null]);
  act(() => day().actions.save());
  expect(day().view).toBe('route');
  expect(readDayRoutes().routes[0].stops).toHaveLength(2);

  act(() => day().actions.start(day().opened!));
  expect(day().view).toBe('live');
  expect(JSON.parse(sent.at(-1)!).live).toMatchObject({ resortId: 'paradiski', now: 'Transarc I', next: 'Transarc II' });

  // At the top of the first lift the next one is up
  const [path] = graph.stepPaths(day().live!.plan!.chain.legs[0].ride);
  const [lat, lon] = path.at(-1)!;
  act(() => ensureSkiResortBridge().setUserLocation({ lat, lon, accuracy: 5 }));
  expect(JSON.parse(sent.at(-1)!).live).toMatchObject({ at: 1, now: 'Transarc II', next: '' });

  act(() => day().actions.change());
  act(() => void day().actions.addId(lifts[2]));
  act(() => day().actions.apply());
  expect(day().live?.route.stops.map((s) => s.name)).toEqual(['Transarc I', 'Transarc II', 'Vanoise Express 1']);
  expect(JSON.parse(sent.at(-1)!).live.next).toBe('Vanoise Express 1');
  // The saved route stays as it was planned
  expect(readDayRoutes().routes[0].stops).toHaveLength(2);

  act(() => day().actions.end());
  expect(JSON.parse(sent.at(-1)!).live).toBeNull();
  expect(day().view).toBe('list');
});

it('keeps the saved route when a change is given up', () => {
  const { result } = renderHook(() => useDayRoute(options));
  const day = () => result.current;
  act(() => day().actions.newRoute());
  act(() => void day().actions.addId(lifts[0]));
  act(() => day().actions.save());
  act(() => day().actions.editRoute(day().opened!));
  act(() => void day().actions.addId(lifts[1]));
  act(() => void day().back());
  expect(day().view).toBe('route');
  expect(day().opened?.stops).toHaveLength(1);
});

it('keeps where the day starts and ends with the route', () => {
  const { result } = renderHook(() => useDayRoute(options));
  const day = () => result.current;
  const stay = { id: 's', name: 'Chalet', lat: 45.5727, lon: 6.7776 };
  act(() => day().actions.newRoute());
  act(() => void day().actions.addId(lifts[0]));
  act(() => day().actions.setEnds({ start: stay, end: stay }));
  act(() => day().actions.save());
  expect(readDayRoutes().routes[0]).toMatchObject({ start: stay, end: stay });
});

it('says which stop is closed, the one being skied or the next one', () => {
  const { result } = renderHook(() => useDayRoute(options));
  const day = () => result.current;
  act(() => day().actions.newRoute());
  for (const id of lifts) act(() => void day().actions.addId(id));
  act(() => day().actions.save());
  act(() => day().actions.start(day().opened!));
  const live = day().live!;
  const lines = (problems: Array<'closed' | null>, leg = 0) => {
    const at = { ...live, route: { ...live.route, at: leg }, progress: { ...live.progress, leg }, plan: { ...live.plan!, problems } };
    const { container, unmount } = render(<LiveNow d={options.m} day={{ ...day(), live: at } as never} />);
    const text = [container.querySelector('.dr-now em')?.textContent, container.querySelector('.dr-next em')?.textContent];
    unmount();
    return text;
  };
  expect(lines(['closed', null, null])).toEqual(['Closed today', undefined]);
  expect(lines([null, 'closed', null])).toEqual([undefined, 'Closed today']);
  expect(lines([null, 'closed', 'closed'], 1)).toEqual(['Closed today', 'Closed today']);
  expect(lines([null, null, 'closed'], 2)).toEqual(['Closed today', undefined]);
});

it('renames a route it named itself when the stops change, and keeps a typed name', () => {
  const { result } = renderHook(() => useDayRoute(options));
  const day = () => result.current;
  act(() => day().actions.newRoute());
  for (const id of lifts.slice(0, 2)) act(() => void day().actions.addId(id));
  act(() => day().actions.save());
  const addThird = () => {
    act(() => day().actions.editRoute(day().opened!));
    act(() => void day().actions.addId(lifts[2]));
    act(() => day().actions.save());
  };
  addThird();
  expect(readDayRoutes().routes[0].name).toBe('Transarc I → Vanoise Express 1');
  act(() => day().actions.editRoute(day().opened!));
  act(() => day().actions.setName('My day'));
  act(() => day().actions.save());
  addThird();
  expect(readDayRoutes().routes[0].name).toBe('My day');
});
