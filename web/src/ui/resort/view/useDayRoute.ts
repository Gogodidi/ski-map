import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { ensureSkiResortBridge } from '../../../core/androidBridge.ts';
import {
  MAX_STOPS,
  activeLive,
  buildRouteLines,
  keepDraft,
  liveUntil,
  matchStop,
  newRouteId,
  readDayRoutes,
  readDraft,
  parseRoute,
  placeStop,
  sameStop,
  slimStop,
  startProgress,
  stepAtProgress,
  stopFromId,
  subscribeDayRoutes,
  tapStop,
  trackProgress,
  updateDayRoutes,
  type DayRoute,
  type Fix,
  type LiveRoute,
  type Progress,
  type RouteDraft,
  type RoutePlace,
  type RouteStop,
  type StopCatalog,
} from '../../../planner/dayRoute.ts';
import type { ChainStop, RouteChain } from '../../../scene/routeChain.ts';
import type { RunCondition } from '../../../data/resortConditions.ts';
import { formatTemplate } from '../../i18n.tsx';
import type { DayRouteMessages } from './dayRouteMessages.ts';
import {
  formatLength,
  legendKeyOf,
  type CatalogEntry,
  type RouteMark,
  type RouteStep,
  type Ski3dViewerHandle,
} from './resortViewTypes.ts';

export type DayRouteView = 'list' | 'route' | 'edit' | 'live';

/** What is wrong with a stop, if anything. */
export type StopProblem = 'gap' | 'missing' | 'closed' | null;

/** A lift and a run often share one name, so the kind is told too. */
export interface ClosedPiece {
  id: string;
  kind: RouteStep['kind'];
}

export interface PlannedStops {
  stops: RouteStop[];
  chain: RouteChain;
  steps: RouteStep[];
  problems: StopProblem[];
  /** What is closed on the way to each stop, because there was no way round it. */
  closedOn: ClosedPiece[][];
  /** The same for the way home. */
  closedHome: ClosedPiece[];
  /** The day should end somewhere, but no way there was found. */
  noWayHome: boolean;
}

interface PlanEnds {
  /** Being skied now: what has shut for the day counts too. */
  live?: boolean;
  from?: { lat: number; lon: number } | null;
  start?: RoutePlace | null;
  end?: RoutePlace | null;
}

interface Options {
  viewer: Ski3dViewerHandle | null;
  resortId: string;
  entries: CatalogEntry[];
  entryById: ReadonlyMap<string, CatalogEntry>;
  enabled: boolean;
  /** The drawer shows this tool, so it may draw on the map. */
  front: boolean;
  /** Nothing else is using the map, so the route being skied may stay on it. */
  quiet: boolean;
  legendOff: readonly string[];
  conditions: Readonly<Record<string, RunCondition>>;
  m: DayRouteMessages;
  entryName: (entry: CatalogEntry) => string;
  onToast: (text: string) => void;
  onFly: (steps: RouteStep[], names: string[]) => void;
  /** Brings this tool to the front, half open so that the map shows. */
  onShow: () => void;
}

/** The app sends positions itself. If it stays silent this long, the page asks for them. */
const NATIVE_FIX_WAIT_MS = 4000;
const STALE_FIX_MS = 45_000;

const NO_CHAIN: RouteChain = {
  legs: [],
  distanceM: 0,
  dropM: 0,
  liftCount: 0,
  durationS: 0,
  tail: null,
  next: [],
};

/** Crossing a closed run for a few metres is not worth a warning. */
const CLOSED_MIN_M = 80;

function closedAmong(steps: readonly RouteStep[], closed: ReadonlySet<string>): ClosedPiece[] {
  const found = new Map<string, { kind: RouteStep['kind']; metres: number }>();
  for (const { kind, id, metres: m } of steps) {
    if (id && closed.has(id)) found.set(id, { kind, metres: (found.get(id)?.metres ?? 0) + (kind === 'lift' ? Infinity : m) });
  }
  return [...found].filter(([, { metres }]) => metres >= CLOSED_MIN_M).map(([id, { kind }]) => ({ id, kind }));
}

const chainStop = ({ ids, at, place }: RouteStop): ChainStop => (place ? { ids: [], place } : { ids, at });

function readFix(loc: unknown): Fix | null {
  const l = loc as Partial<Fix> | null;
  return l && typeof l.lat === 'number' && typeof l.lon === 'number'
    ? { lat: l.lat, lon: l.lon, accuracy: l.accuracy }
    : null;
}

export function useDayRoute({
  viewer,
  resortId,
  entries,
  entryById,
  enabled,
  front,
  quiet,
  legendOff,
  conditions,
  m,
  entryName,
  onToast,
  onFly,
  onShow,
}: Options) {
  const store = useSyncExternalStore(subscribeDayRoutes, readDayRoutes, readDayRoutes);
  const [now, setNow] = useState(() => Date.now());
  const anyLive = enabled ? activeLive(store, now) : null;
  const live = anyLive?.resortId === resortId ? anyLive : null;

  const [view, setView] = useState<DayRouteView>(() => (live ? 'live' : 'list'));
  const [openId, setOpenId] = useState<string | null>(null);
  const [draft, setDraft] = useState<RouteDraft | null>(() => readDraft(resortId));
  const [liveDraft, setLiveDraft] = useState<RouteDraft | null>(null);
  const [history, setHistory] = useState<RouteDraft[]>([]);
  const [fitSeq, setFitSeq] = useState(0);

  const routes = useMemo(
    () =>
      store.routes
        .filter((route) => route.resortId === resortId)
        .sort((a, b) => b.updatedAt - a.updatedAt),
    [store, resortId],
  );
  /** A route someone sent: shown, but not among the saved ones until the person says so. */
  const [guest, setGuest] = useState<DayRoute | null>(null);
  const opened = routes.find((route) => route.id === openId) ?? (guest?.id === openId ? guest : null);
  const editing = liveDraft ?? draft;

  // A view whose subject is gone falls back to the list
  const shown: DayRouteView =
    (view === 'live' && !live) || (view === 'route' && !opened) || (view === 'edit' && !editing)
      ? 'list'
      : view;

  const onMap = enabled && (front || (shown === 'live' && quiet));

  useEffect(() => {
    if (!anyLive) return;
    const timer = window.setInterval(() => setNow(Date.now()), 15_000);
    return () => window.clearInterval(timer);
  }, [anyLive]);

  const catalog = useMemo<StopCatalog | null>(() => {
    if (!viewer?.runGroups || entries.length === 0) return null;
    const groupOf = new Map<string, readonly string[]>();
    for (const group of viewer.runGroups()) for (const id of group) groupOf.set(id, group);
    return { groupOf, info: (id) => entryById.get(id) };
  }, [viewer, entries, entryById]);

  const stopName = useCallback(
    (stop: RouteStop): string => {
      const entry = stop.ids.map((id) => entryById.get(id)).find(Boolean);
      return entry ? entryName(entry) : stop.name;
    },
    [entryById, entryName],
  );

  // Conditions are matched anew every minute. Routes only change when something opens or closes.
  const known = Object.entries(conditions).filter(([, c]) => c.status !== 'unknown');
  const shutKey = known.map(([id, c]) => `${id} ${c.status !== 'closed' ? 'open' : c.over ? 'over' : 'closed'}`).join('|');
  const shut = useMemo(() => {
    const states = shutKey ? shutKey.split('|').map((row) => row.split(' ')) : [];
    const ids = (...wanted: string[]) => new Set(states.filter(([, s]) => wanted.includes(s)).map(([id]) => id));
    return { known: ids('open', 'over', 'closed'), today: ids('closed'), now: ids('closed', 'over') };
  }, [shutKey]);

  const plan = useCallback(
    (stops: RouteStop[], ends: PlanEnds = {}): PlannedStops => {
      if (!viewer?.planChain || !catalog || stops.length === 0) {
        return {
          stops,
          chain: NO_CHAIN,
          steps: [],
          problems: stops.map(() => null),
          closedOn: stops.map(() => []),
          closedHome: [],
          noWayHome: false,
        };
      }
      const closed = ends.live ? shut.now : shut.today;
      const matched = stops.map((stop) => matchStop(stop, catalog));
      const chain = viewer.planChain(
        matched.map((stop) => (stop ? chainStop(stop) : { ids: [] })),
        { from: ends.from ?? ends.start, onFoot: !ends.from, to: ends.end, closed },
      );
      return {
        stops: matched.map((stop, i) => stop ?? stops[i]),
        chain,
        steps: [...chain.legs.flatMap((leg) => [...leg.connect, ...leg.ride]), ...(chain.tail ?? [])],
        noWayHome: Boolean(ends.end) && !chain.tail,
        closedOn: chain.legs.map((leg) => closedAmong(leg.connect, closed)),
        closedHome: closedAmong(chain.tail ?? [], closed),
        problems: matched.map((stop, i): StopProblem => {
          if (!stop) return 'missing';
          if (chain.legs[i].gap || chain.legs[i].missing) return 'gap';
          const told = stop.ids.filter((id) => shut.known.has(id));
          return told.length > 0 && told.every((id) => closed.has(id)) ? 'closed' : null;
        }),
      };
    },
    // The legend changes what the viewer plans with
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [viewer, catalog, shut, legendOff],
  );

  // ---------- The route on screen ----------

  const subject = shown === 'edit' ? editing : shown === 'route' ? opened : null;
  const { stops: shownStops, start: shownStart, end: shownEnd } = subject ?? {};
  const editsLive = Boolean(liveDraft);
  const planned = useMemo(
    () => (shownStops ? plan(shownStops, { start: shownStart, end: shownEnd, live: editsLive }) : null),
    [shownStops, shownStart, shownEnd, editsLive, plan],
  );

  const liveStops = live?.stops;
  const liveFrom = live?.from;
  const liveStart = live?.start;
  const liveEnd = live?.end;
  const liveBase = liveFrom?.at ?? 0;
  const livePlan = useMemo(
    () =>
      liveStops
        ? plan(liveStops.slice(liveFrom?.at ?? 0), { from: liveFrom, start: liveStart, end: liveEnd, live: true })
        : null,
    [liveStops, liveFrom, liveStart, liveEnd, plan],
  );
  const lines = useMemo(
    () =>
      livePlan && viewer?.stepPaths
        ? buildRouteLines(livePlan.chain, (steps) => viewer.stepPaths!(steps))
        : null,
    [livePlan, viewer],
  );

  // ---------- Following the rider ----------

  const [fix, setFix] = useState<(Fix & { time: number }) | null>(null);
  const [denied, setDenied] = useState(false);
  const liveAt = live?.at ?? 0;
  const [progress, setProgress] = useState<Progress>(() => startProgress(liveAt - liveBase));
  const progressRef = useRef(progress);
  const follow = (next: Progress) => {
    progressRef.current = next;
    setProgress(next);
  };

  const setLive = useCallback((change: (live: LiveRoute) => LiveRoute | null) => {
    updateDayRoutes((s) => ({ live: s.live ? change(s.live) : null }));
  }, []);

  const place = useCallback(
    (l: LiveRoute, at: number): LiveRoute => {
      const index = Math.max(0, Math.min(l.stops.length - 1, at));
      const after = l.stops[index + 1];
      return {
        ...l,
        at: index,
        now: stopName(l.stops[index]),
        next: after ? stopName(after) : '',
      };
    },
    [stopName],
  );

  const linesRef = useRef(lines);
  useEffect(() => {
    if (linesRef.current === lines) return;
    linesRef.current = lines;
    const leg = liveAt - liveBase;
    follow({
      ...startProgress(leg),
      along: progressRef.current.leg === leg ? progressRef.current.along : 0,
    });
  }, [lines, liveAt, liveBase]);

  const onFixRef = useRef<(loc: Fix) => void>(() => {});
  onFixRef.current = (loc) => {
    setFix({ ...loc, time: Date.now() });
    setDenied(false);
    if (!lines || !live) return;
    const before = progressRef.current;
    const next = trackProgress(lines, before, loc);
    follow(next);
    if (next.leg !== before.leg) setLive((l) => place(l, liveBase + next.leg));
  };

  // Opened to see where I am: go there as soon as the first position comes in
  const wantsFixRef = useRef(Boolean(live));

  const tracking = Boolean(live && viewer);
  useEffect(() => {
    if (!tracking) return;
    let watch: number | null = null;
    let timer = 0;
    let lastNative = '';
    const stop = () => {
      window.clearTimeout(timer);
      if (watch !== null) navigator.geolocation?.clearWatch(watch);
      watch = null;
    };
    const start = () => {
      stop();
      if (document.visibilityState !== 'visible') return;
      timer = window.setTimeout(() => {
        if (!navigator.geolocation) return setDenied(true);
        watch = navigator.geolocation.watchPosition(
          ({ coords }) =>
            ensureSkiResortBridge().setUserLocation({
              lat: coords.latitude,
              lon: coords.longitude,
              ele: coords.altitude ?? undefined,
              heading: coords.heading ?? undefined,
              accuracy: coords.accuracy,
            }),
          (error) => {
            if (error.code === error.PERMISSION_DENIED) setDenied(true);
          },
          { enableHighAccuracy: true, maximumAge: 2000, timeout: 30_000 },
        );
      }, NATIVE_FIX_WAIT_MS);
    };
    const unsubscribe = ensureSkiResortBridge().subscribe((state) => {
      const next = readFix(state.userLocation);
      const key = JSON.stringify(state.userLocation);
      // The bridge also speaks up when something else changed
      if (!next || key === lastNative) return;
      lastNative = key;
      if (watch === null) window.clearTimeout(timer);
      onFixRef.current(next);
    });
    start();
    document.addEventListener('visibilitychange', start);
    return () => {
      stop();
      unsubscribe();
      document.removeEventListener('visibilitychange', start);
    };
  }, [tracking]);

  const freshFix = fix && now - fix.time < STALE_FIX_MS ? fix : null;
  const line = lines?.legs[progress.leg];
  const liveLeg = livePlan?.chain.legs[progress.leg];
  const liveStep = stepAtProgress(line, progress.along);
  const rideAt = line?.stepAt[liveLeg?.connect.length ?? 0] ?? 0;
  // At a place there is nothing to ride: all of the leg is the way there
  const onTheWay = Boolean(liveLeg?.ride.length && liveStep && liveLeg?.connect.includes(liveStep));
  const connecting =
    liveLeg && liveStep && liveLeg.connect.includes(liveStep)
      ? (liveLeg.connect
          .slice(liveLeg.connect.indexOf(liveStep))
          .map((step) => entryById.get(step.id ?? ''))
          .find((entry) => entry?.name) ?? null)
      : null;

  // ---------- On the map ----------

  const mapPlan = useMemo<{ steps: RouteStep[]; fitKey: string } | null>(() => {
    if (!onMap) return null;
    if (shown === 'live' && livePlan) {
      const steps = livePlan.chain.legs
        .slice(Math.max(0, liveAt - liveBase))
        .flatMap((leg) => [...leg.connect, ...leg.ride])
        .concat(livePlan.chain.tail ?? []);
      return { steps, fitKey: `live${fitSeq}` };
    }
    if (planned) return { steps: planned.steps, fitKey: `${shown}${openId ?? ''}${fitSeq}` };
    return null;
  }, [onMap, shown, livePlan, liveAt, liveBase, planned, openId, fitSeq]);

  const marks = useMemo<RouteMark[]>(() => {
    const source = !onMap ? null : shown === 'live' ? livePlan : planned;
    if (!source || !viewer?.stepPaths) return [];
    const base = shown === 'live' ? liveBase : 0;
    const out: RouteMark[] = [];
    source.chain.legs.forEach((leg, i) => {
      const index = base + i;
      if (shown === 'live' && index < liveAt) return;
      const at = source.stops[i].place;
      const start = at ? [at.lat, at.lon] : viewer.stepPaths!(leg.ride.slice(0, 1))[0]?.[0];
      if (!start) return;
      const label = String(index + 1);
      const same = out.find(
        (mark) => Math.hypot(mark.lat - start[0], (mark.lon - start[1]) * 0.7) * 110950 < 30,
      );
      // A lift taken twice gets one mark with both numbers
      if (same) same.label += `·${label}`;
      else {
        out.push({
          lat: start[0],
          lon: start[1],
          label,
          state: shown === 'live' && index === liveAt ? 'now' : 'ahead',
        });
      }
    });
    return out;
  }, [onMap, shown, livePlan, planned, viewer, liveBase, liveAt]);
  useEffect(() => {
    viewer?.setRouteMarks?.(marks);
  }, [viewer, marks]);

  // ---------- Changes ----------

  const edit = (next: RouteDraft, remember = true) => {
    if (remember && editing) setHistory((list) => [...list.slice(-30), editing]);
    if (liveDraft) setLiveDraft(next);
    else {
      setDraft(next);
      keepDraft(resortId, next);
    }
  };

  const say = (text: string, values: Record<string, string | number> = {}) =>
    onToast(formatTemplate(text, values));

  /** `exact` is off for a pick from a list, which names the run but no place on it. */
  const addId = (id: string, exact = true): void => {
    const stop = catalog && stopFromId(id, catalog);
    if (!stop || !editing) return;
    if (legendOff.includes(legendKeyOf(entryById.get(id)!))) return say(m.offInLegend);
    const next = tapStop(editing.stops, editing.cursor, slimStop(exact ? stop : { ...stop, at: undefined }));
    if (next.added && next.stops.length > MAX_STOPS) return say(m.full, { n: MAX_STOPS });
    edit({ ...editing, stops: next.stops, cursor: next.cursor });
    say(next.added ? m.added : m.removed, { name: stopName(stop) });
  };

  /** Adds somewhere to eat to what is being planned or skied, or begins a route with it. */
  const addPlace = (place: RoutePlace & { id: string }, stayHere = false): void => {
    const stop = placeStop(place);
    const insert = (base: RouteDraft): RouteDraft | null => {
      // Already the stop before or after this point
      if (sameStop(base.stops[base.cursor - 1], stop) || sameStop(base.stops[base.cursor], stop)) return base;
      if (base.stops.length >= MAX_STOPS) return null;
      return {
        ...base,
        stops: [...base.stops.slice(0, base.cursor), stop, ...base.stops.slice(base.cursor)],
        cursor: base.cursor + 1,
      };
    };
    const open = shown === 'route' && opened && opened !== guest ? opened : null;
    const base: RouteDraft =
      (shown === 'edit' && editing) ||
      (live && { routeId: live.routeId, name: live.title, stops: live.stops.slice(live.at), start: null, end: live.end, cursor: 1 }) ||
      (open && { routeId: open.id, name: open.name, stops: open.stops, start: open.start, end: open.end, cursor: open.stops.length }) ||
      (draft && !draft.routeId && draft) ||
      { routeId: null, name: '', stops: [], start: null, end: null, cursor: 0 };
    const next = insert(base);
    if (!next) return say(m.full, { n: MAX_STOPS });
    if (shown === 'edit' && editing) edit(next);
    else if (live) {
      setLiveDraft(next);
      setHistory([]);
      setView('edit');
    } else openEdit(next);
    if (!stayHere) onShow();
    say(m.added, { name: place.name });
  };

  const autoName = (stops: RouteStop[]): string => {
    const first = stopName(stops[0]);
    const last = stopName(stops[stops.length - 1]);
    return stops.length > 1 ? `${first} → ${last}` : first;
  };

  const openEdit = (next: RouteDraft | null) => {
    if (next) {
      setDraft(next);
      keepDraft(resortId, next.routeId ? null : next);
    }
    setLiveDraft(null);
    setHistory([]);
    setView('edit');
    onShow();
  };

  const suggestions = useMemo<RouteStop[]>(() => {
    if (shown !== 'edit' || !planned || !catalog || !viewer?.planChain || !editing) return [];
    const upTo = editing.cursor;
    const closed = editsLive ? shut.now : shut.today;
    if (upTo === 0) return [];
    const chain =
      upTo === planned.stops.length
        ? planned.chain
        : viewer.planChain(planned.stops.slice(0, upTo).map(chainStop), { closed });
    const found: RouteStop[] = [];
    for (const id of chain.next) {
      const stop = stopFromId(id, catalog);
      if (!stop?.name || closed.has(id) || legendOff.includes(legendKeyOf(entryById.get(id)!))) continue;
      if (found.some((other) => sameStop(other, stop))) continue;
      found.push(stop);
      if (found.length >= 14) break;
    }
    // After a run the way on is mostly up, so lifts come first
    return [...found.filter((s) => s.kind === 'lift'), ...found.filter((s) => s.kind === 'piste')].slice(0, 8);
  }, [shown, planned, catalog, viewer, editing, editsLive, shut, legendOff, entryById]);

  const startLive = (route: DayRoute) => {
    wantsFixRef.current = true;
    const startedAt = Date.now();
    setNow(startedAt);
    progressRef.current = startProgress(0);
    setProgress(progressRef.current);
    updateDayRoutes(() => ({
      live: place(
        {
          routeId: routes.some((saved) => saved.id === route.id) ? route.id : null,
          title: route.name || autoName(route.stops),
          resortId,
          stops: route.stops,
          start: route.start,
          end: route.end,
          at: 0,
          from: null,
          startedAt,
          until: liveUntil(startedAt),
          now: '',
          next: '',
        },
        0,
      ),
    }));
    setView('live');
    setFitSeq((n) => n + 1);
    onShow();
  };

  const saveRoute = (
    { name, stops, start, end }: Pick<DayRoute, 'name' | 'stops' | 'start' | 'end'>,
    routeId: string | null,
  ): string => {
    const id = routeId ?? newRouteId();
    const time = Date.now();
    updateDayRoutes((s) => {
      const old = s.routes.find((route) => route.id === id);
      const route: DayRoute = {
        id,
        // A name the app made up follows the stops; one that somebody typed stays
        name: (old && name.trim() === autoName(old.stops) ? '' : name.trim()) || autoName(stops),
        resortId,
        stops,
        start,
        end,
        createdAt: old?.createdAt ?? time,
        updatedAt: time,
      };
      return { routes: [...s.routes.filter((other) => other.id !== id), route] };
    });
    return id;
  };

  const goTo = (at: number) => {
    if (!live) return;
    const leg = Math.max(0, at - liveBase);
    // Back before the place where the route was last joined: that start no longer counts
    if (at < liveBase) setLive((l) => place({ ...l, from: null }, at));
    else setLive((l) => place(l, at));
    follow(startProgress(leg));
  };

  const fly = (source: PlannedStops | null) => {
    if (!source || source.steps.length === 0) return;
    onFly(
      source.steps,
      source.steps.map((step) => {
        const entry = entryById.get(step.id ?? '');
        return entry ? entryName(entry) : '';
      }),
    );
  };

  const actions = {
    newRoute: () => openEdit({ routeId: null, name: '', stops: [], start: null, end: null, cursor: 0 }),
    resumeDraft: () => openEdit(null),
    discardDraft: () => {
      setDraft(null);
      keepDraft(resortId, null);
      setHistory([]);
    },
    openRoute: (id: string) => {
      setOpenId(id);
      setView('route');
      setFitSeq((n) => n + 1);
      onShow();
    },
    editRoute: (route: DayRoute) =>
      openEdit({
        routeId: route.id,
        name: route.name,
        stops: route.stops,
        start: route.start,
        end: route.end,
        cursor: route.stops.length,
      }),
    removeRoute: (id: string) => {
      updateDayRoutes((s) => ({ routes: s.routes.filter((route) => route.id !== id) }));
      setView('list');
    },
    setEnds: (ends: Pick<RouteDraft, 'start' | 'end'>) => editing && edit({ ...editing, ...ends }),
    keepGuest: () => {
      if (!guest) return;
      setOpenId(saveRoute(guest, null));
      setGuest(null);
      say(m.saved);
    },
    toList: () => setView('list'),
    addId,
    addPlace,
    undo: () => {
      const last = history.at(-1);
      if (!last) return;
      setHistory((list) => list.slice(0, -1));
      edit(last, false);
    },
    setName: (name: string) => editing && edit({ ...editing, name }, false),
    setCursor: (cursor: number) => editing && edit({ ...editing, cursor }, false),
    removeAt: (index: number) => {
      if (!editing) return;
      const stops = editing.stops.filter((_, i) => i !== index);
      edit({ ...editing, stops, cursor: editing.cursor > index ? editing.cursor - 1 : editing.cursor });
    },
    move: (index: number, by: -1 | 1) => {
      if (!editing || !editing.stops[index + by]) return;
      const stops = [...editing.stops];
      [stops[index], stops[index + by]] = [stops[index + by], stops[index]];
      edit({ ...editing, stops });
    },
    clearAfter: (index: number) => {
      if (!editing) return;
      const stops = editing.stops.slice(0, index);
      edit({ ...editing, stops, cursor: Math.min(editing.cursor, stops.length) });
    },
    save: () => {
      if (!draft || draft.stops.length === 0) return;
      const id = saveRoute(draft, draft.routeId);
      setDraft(null);
      keepDraft(resortId, null);
      setHistory([]);
      setOpenId(id);
      setView('route');
      setFitSeq((n) => n + 1);
      onShow();
      say(m.saved);
    },
    start: startLive,
    change: () => {
      if (!live) return;
      setLiveDraft({
        routeId: live.routeId,
        name: live.title,
        stops: live.stops.slice(live.at),
        start: null,
        end: live.end,
        cursor: 1,
      });
      setHistory([]);
      setView('edit');
      onShow();
    },
    apply: () => {
      if (!live || !liveDraft || liveDraft.stops.length === 0) return;
      const keepsCurrent = sameStop(live.stops[live.at], liveDraft.stops[0]);
      setLive((l) =>
        place(
          {
            ...l,
            end: liveDraft.end,
            stops: [...l.stops.slice(0, l.at), ...liveDraft.stops].slice(-MAX_STOPS),
            from: keepsCurrent || !freshFix ? l.from : { lat: freshFix.lat, lon: freshFix.lon, at: l.at },
          },
          l.at,
        ),
      );
      if (!keepsCurrent) follow(startProgress(liveAt - liveBase));
      setLiveDraft(null);
      setHistory([]);
      setView('live');
      say(m.applied);
    },
    saveAsNew: () => {
      if (!liveDraft || liveDraft.stops.length === 0) return;
      saveRoute({ ...liveDraft, name: '' }, null);
      say(m.saved);
    },
    cancelEdit: () => {
      if (liveDraft) {
        setLiveDraft(null);
        setView('live');
      } else {
        // An opened route goes back to how it was saved; a new one waits in the list
        const from = draft?.routeId;
        if (from || draft?.stops.length === 0) {
          setDraft(null);
          keepDraft(resortId, null);
        }
        setOpenId(from ?? null);
        setView(from ? 'route' : 'list');
      }
      setHistory([]);
    },
    goTo,
    rejoin: () => {
      if (!live || !freshFix) return;
      const from = { lat: freshFix.lat, lon: freshFix.lon, at: live.at };
      if (plan(live.stops.slice(live.at), { from, live: true }).chain.legs[0]?.gap) return say(m.rejoinFailed);
      setLive((l) => ({ ...l, from }));
      follow(startProgress(0));
    },
    where: () => {
      if (fix) viewer?.focusUserLocation?.({ lat: fix.lat, lon: fix.lon });
      else say(denied ? m.noPermission : m.noFix);
    },
    end: () => {
      updateDayRoutes(() => ({ live: null }));
      setLiveDraft(null);
      setView('list');
    },
    fit: () => setFitSeq((n) => n + 1),
    flyPlanned: () => fly(planned),
  };

  const openLive = () => {
    if (!live) return;
    setLiveDraft(null);
    setView('live');
    setFitSeq((n) => n + 1);
    wantsFixRef.current = true;
    onShow();
  };
  const near = progress.off === null || progress.off < 1500;
  useEffect(() => {
    if (!wantsFixRef.current || !freshFix || !viewer || shown !== 'live' || !onMap || !near) return;
    wantsFixRef.current = false;
    // After the route itself was brought into view
    const timer = window.setTimeout(
      () => viewer.focusUserLocation?.({ lat: freshFix.lat, lon: freshFix.lon }),
      900,
    );
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [Boolean(freshFix), viewer, shown, onMap]);

  const showGuest = (json: string) => {
    const route = parseRoute(json);
    if (!route || route.resortId !== resortId) return;
    setGuest(route);
    actions.openRoute(route.id);
  };

  /** Closes what is open. Returns false when there is nothing to close. */
  const back = (): boolean => {
    if (shown === 'edit') actions.cancelEdit();
    else if (shown === 'route') setView('list');
    else return false;
    return true;
  };

  return {
    view: shown,
    onMap,
    routes,
    opened,
    isGuest: Boolean(opened && opened === guest),
    draft,
    editing: shown === 'edit' ? editing : null,
    editsLive,
    canUndo: history.length > 0,
    planned,
    suggestions,
    anyLive,
    live: live && {
      route: live,
      plan: livePlan,
      base: liveBase,
      progress,
      hasFix: Boolean(freshFix),
      denied,
      /** To the end of this stop, or to where it begins while still on the way there. */
      leftM: line ? Math.max(0, (onTheWay ? rideAt : line.total) - progress.along) : 0,
      onTheWay,
      connecting,
    },
    mapPlan,
    stopName,
    plan,
    actions,
    openLive,
    showGuest,
    back,
  };
}

export type DayRouteController = ReturnType<typeof useDayRoute>;

/** Rounded for reading at a glance while skiing. */
export function roughLength(metres: number): string {
  return metres >= 1000 ? `${(metres / 1000).toFixed(1)} km` : formatLength(Math.round(metres / 10) * 10);
}
