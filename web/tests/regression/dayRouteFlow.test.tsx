import { act, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { ensureSkiResortBridge } from '../../src/core/androidBridge.ts';
import { forgetDayRoutes, readDayRoutes } from '../../src/planner/dayRoute.ts';
import { I18nProvider } from '../../src/ui/i18n.tsx';
import { MESSAGES } from '../../src/ui/locales.ts';
import { DayRouteTab, LiveNow } from '../../src/ui/resort/view/DayRoutePanel.tsx';
import { dayRouteMessages } from '../../src/ui/resort/view/dayRouteMessages.ts';
import type { CatalogEntry, ResortPoi, Ski3dViewerHandle } from '../../src/ui/resort/view/resortViewTypes.ts';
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

it('adds a place for lunch to a new route, a saved one and the one being skied', () => {
  const { result } = renderHook(() => useDayRoute(options));
  const day = () => result.current;
  const lunch = { id: 'way/1', name: 'Le Forperet', lat: 45.52618, lon: 6.63285 };
  act(() => day().actions.addPlace(lunch));
  expect(day().view).toBe('edit');
  act(() => day().actions.addPlace(lunch));
  expect(day().editing?.stops).toHaveLength(1);
  act(() => day().actions.discardDraft());

  act(() => day().actions.newRoute());
  act(() => void day().actions.addId(lift('TKE - Gentil')));
  act(() => day().actions.save());
  act(() => day().actions.start(day().opened!));
  act(() => day().actions.addPlace(lunch));
  expect(day().editsLive).toBe(true);
  expect(day().planned?.problems).toEqual([null, null]);
  act(() => day().actions.apply());
  expect(day().live?.route).toMatchObject({ now: 'TKE - Gentil', next: 'Le Forperet' });
  // Kept and read back with its place
  const json = window.localStorage.getItem('skiresort:day-routes');
  forgetDayRoutes();
  expect(JSON.parse(json!).live.stops[1]).toMatchObject({ kind: 'place', place: { lat: lunch.lat } });
  expect(readDayRoutes().live?.stops[1]).toMatchObject({ kind: 'place', name: 'Le Forperet', ids: ['way/1'] });

  // On the way there it counts down, and at the door the next stop comes up
  act(() => day().actions.goTo(1));
  expect(day().live?.onTheWay).toBe(false);
});

it('finds a restaurant by name while putting a route together', () => {
  const place: ResortPoi = {
    id: 'way/1', kind: 'dining', type: '', lat: 45.52618, lon: 6.63285, name: { ja: 'Le Forperet' },
    dining: { types: ['local'], extras: [], source: 'osm', ski: 28 },
  };
  let day: ReturnType<typeof useDayRoute>;
  function Panel() {
    day = useDayRoute(options);
    return (
      <I18nProvider locale="en" messages={MESSAGES.en}>
        <DayRouteTab m={MESSAGES.en.resort3d} d={options.m} day={day} nameOf={() => ''} entries={[]} places={[place]} locale="en" regions={[]} legendOff={[]} />
      </I18nProvider>
    );
  }
  render(<Panel />);
  act(() => day.actions.newRoute());
  fireEvent.change(screen.getByPlaceholderText(options.m.search), { target: { value: 'forperet' } });
  fireEvent.click(screen.getByRole('button', { name: /Le Forperet/ }));
  expect(day!.editing?.stops).toMatchObject([{ kind: 'place', name: 'Le Forperet' }]);
});

it('names a closed lift it could not avoid, but not once the day is over', () => {
  const source = { id: 'les-arcs', name: 'Les Arcs', url: 'https://example.com', at: 0 };
  const bridge = ['Vanoise Express 1', 'Vanoise Express 2'].map(lift);
  let over = false;
  let day: ReturnType<typeof useDayRoute>;
  function Panel() {
    const conditions = Object.fromEntries(bridge.map((id) => [id, { status: 'closed' as const, source, over }]));
    day = useDayRoute({ ...options, conditions });
    return (
      <I18nProvider>
        <DayRouteTab
          m={MESSAGES.en.resort3d}
          d={options.m}
          day={day}
          nameOf={(id) => graph.getEdge(id)?.name ?? ''}
          entries={[]}
          places={[]}
          locale="en"
          regions={[]}
          legendOff={[]}
        />
      </I18nProvider>
    );
  }
  const { rerender } = render(<Panel />);
  act(() => day.actions.newRoute());
  for (const name of ['Transarc I', 'Roche de Mio 1']) act(() => void day.actions.addId(lift(name)));
  expect(screen.getByText(/Via Vanoise Express \d lift \(closed today\)/)).toBeTruthy();
  expect(screen.getByRole('status').textContent).toMatch(/Can’t avoid Vanoise Express \d lift, closed today/);

  // In the evening everything is closed, and the route is for tomorrow
  over = true;
  rerender(<Panel />);
  expect(screen.queryByText(/closed today/)).toBeNull();

  // Out skiing, a lift that has shut for the day is no way home
  act(() => day.actions.save());
  act(() => day.actions.start(day.opened!));
  expect(screen.getByRole('status').textContent).toMatch(/Can’t avoid Vanoise Express \d lift, closed today/);

  // A chosen stop that is closed is named before the rider gets there
  act(() => day.actions.change());
  act(() => void day.actions.addId(bridge[0]));
  expect(screen.getByRole('status').textContent).toMatch(/Vanoise Express 1 lift: closed today/);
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
    const { container, unmount } = render(<LiveNow d={options.m} nameOf={() => ''} day={{ ...day(), live: at } as never} />);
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
