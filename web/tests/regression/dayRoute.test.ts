import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  activeLive,
  adoptDayRoutes,
  buildRouteLines,
  type DayRoute,
  type Fix,
  forgetDayRoutes,
  keepDraft,
  matchStop,
  parseRoute,
  parseStore,
  readDayRoutes,
  readDraft,
  type RouteStop,
  slimStop,
  startProgress,
  stopFromId,
  tapStop,
  trackProgress,
  updateDayRoutes,
} from '../../src/planner/dayRoute.ts';
import type { RouteChain } from '../../src/scene/routeChain.ts';
import type { RouteStep } from '../../src/ui/resort/view/resortViewTypes.ts';

const stop = (name: string, ids = [name]): RouteStop => ({ kind: 'piste', name, level: 1, ids });
const route = (id: string, stops = [stop('a')]): DayRoute => ({
  id,
  name: id,
  resortId: 'paradiski',
  stops,
  start: null,
  end: null,
  createdAt: 1,
  updatedAt: 1,
});

beforeEach(() => {
  window.localStorage.clear();
  forgetDayRoutes();
  delete window.AndroidHost;
});

describe('saved routes', () => {
  it('stay on the phone and go to the app', () => {
    const onDayRoutesChanged = vi.fn();
    window.AndroidHost = { onDayRoutesChanged } as unknown as typeof window.AndroidHost;
    updateDayRoutes(() => ({ routes: [route('r1')] }));
    forgetDayRoutes();
    expect(readDayRoutes().routes.map((r) => r.id)).toEqual(['r1']);
    expect(parseStore(onDayRoutesChanged.mock.calls[0][0])).toEqual(readDayRoutes());
  });

  it("come back from the app's copy when the page lost its own, but an older copy never wins", () => {
    updateDayRoutes(() => ({ routes: [route('r1')] }));
    const old = JSON.stringify(readDayRoutes());
    updateDayRoutes(() => ({ routes: [route('r2')] }));
    adoptDayRoutes(old);
    expect(readDayRoutes().routes[0].id).toBe('r2');

    window.localStorage.clear();
    forgetDayRoutes();
    adoptDayRoutes(old);
    expect(readDayRoutes().routes[0].id).toBe('r1');
  });

  it('leave out what this version does not know and keep the rest', () => {
    const json = JSON.stringify({
      ...route('r1'),
      stops: [stop('a'), { kind: 'place', name: 'Lunch', lat: 45.5, lon: 6.8 }, stop('b')],
    });
    expect(parseRoute(json)?.stops.map((s) => s.name)).toEqual(['a', 'b']);
    const store = parseStore(`{"v":1,"savedAt":5,"routes":[{"id":3},${json}],"live":{"resortId":"x"}}`);
    expect(store?.routes).toHaveLength(1);
    expect(store?.live).toBeNull();
    expect(parseStore('{broken')).toBeNull();
  });

  it('offers the route being skied until its day is over', () => {
    const live = { resortId: 'paradiski', stops: [stop('a')], until: 2000, at: 9 };
    const store = parseStore(JSON.stringify({ v: 1, savedAt: 1, routes: [], live }))!;
    expect(activeLive(store, 1999)?.at).toBe(0);
    expect(activeLive(store, 2000)).toBeNull();
  });

  it('keep an unfinished route for its own resort', () => {
    keepDraft('paradiski', { routeId: null, name: '', stops: [stop('a')], start: null, end: null, cursor: 0 });
    expect(readDraft('paradiski')?.cursor).toBe(1);
    expect(readDraft('niseko')).toBeNull();
    keepDraft('paradiski', null);
    expect(readDraft('paradiski')).toBeNull();
  });
});

describe('choosing stops', () => {
  it('adds a tapped run at the cursor, and takes it away when tapped again', () => {
    const added = tapStop([stop('a'), stop('c')], 1, stop('b'));
    expect(added.stops.map((s) => s.name)).toEqual(['a', 'b', 'c']);
    const gone = tapStop(added.stops, added.cursor, stop('b'));
    expect(gone.stops.map((s) => s.name)).toEqual(['a', 'c']);
    expect(gone).toMatchObject({ cursor: 1, added: false });
  });

  const pieces: Record<string, { kind: 'piste' | 'lift'; name: string; level: number; length: number }> = {
    t1: { kind: 'piste', name: 'Aiguille', level: 2, length: 900 },
    t2: { kind: 'piste', name: 'Aiguille', level: 3, length: 400 },
    s1: { kind: 'piste', name: 'Aiguille', level: 1, length: 50 },
    l1: { kind: 'lift', name: 'Aiguille', level: 0, length: 5000 },
  };
  const catalog = {
    groupOf: new Map([['t1', ['t1', 't2']], ['t2', ['t1', 't2']], ['s1', ['s1']], ['l1', ['l1']]]),
    info: (id: string) => pieces[id],
  };

  it('takes the whole run and its hardest part from one tap', () => {
    expect(stopFromId('t1', catalog)).toEqual({
      kind: 'piste', name: 'Aiguille', level: 3, ids: ['t1', 't2'], at: 't1',
    });
  });

  it('finds a run by name after a map update renamed its pieces', () => {
    expect(matchStop({ ...stop('aiguille ', ['gone']), at: 'gone' }, catalog)?.ids).toEqual(['t1', 't2']);
    expect(matchStop(stop('Removed', ['gone']), catalog)).toBeNull();
  });

  it('can still be found from the few pieces that are saved', () => {
    const ids = Array.from({ length: 30 }, (_, i) => `p${i}`);
    expect(slimStop(stop('long', ids)).ids).toEqual(['p0', 'p9', 'p19', 'p29']);
  });
});

describe('following the rider', () => {
  // Three stops of about 1.1 km each: north, east, north
  const at = (x: number, y: number): Fix => ({ lat: 45 + y / 110950, lon: 6 + x / (111320 * Math.cos(Math.PI / 4)) });
  const corners = [at(0, 0), at(0, 1100), at(1100, 1100), at(1100, 2200)];
  const step = (id: string) => ({ id }) as unknown as RouteStep;
  const chain = {
    legs: ['a', 'b', 'c'].map((id) => ({ connect: [], ride: [step(id)], gap: false, durationS: 60 })),
  } as unknown as RouteChain;
  const lines = buildRouteLines(chain, (steps) =>
    steps.map((_, i) => [corners[i], corners[i + 1]].map((p): [number, number] => [p.lat, p.lon])),
  );
  const go = (fixes: Fix[], from = startProgress(0)) => fixes.reduce((p, fix) => trackProgress(lines, p, fix), from);

  it('moves to the next stop at the end of each one, and finishes the last', () => {
    expect(go([at(0, 500)])).toMatchObject({ leg: 0, off: null });
    expect(go([at(0, 500), at(0, 1080)]).leg).toBe(1);
    expect(go([at(0, 1080), at(550, 1100), at(1090, 1100), at(1100, 1700), at(1100, 2190)]).finished).toBe(true);
  });

  it('says how far off the route the rider is, after more than one fix', () => {
    expect(go([at(0, 500), at(-400, 500)]).off).toBeNull();
    const lost = go([at(0, 500), at(-400, 500), at(-400, 520)]);
    expect(lost.off).toBe(400);
    expect(go([at(0, 560)], lost).off).toBeNull();
  });

  it('follows a rider who skipped a stop, but not on one fix', () => {
    const near = [at(1100, 1600), at(1100, 1650), at(1100, 1700)];
    expect(go(near.slice(0, 1)).leg).toBe(0);
    expect(go(near).leg).toBe(2);
  });

  it('ignores a poor fix', () => {
    const before = go([at(0, 500)]);
    expect(go([{ ...at(900, 500), accuracy: 300 }], before)).toBe(before);
  });
});
