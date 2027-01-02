import { useEffect, useMemo, useRef, useState } from 'react';
import {
  MAX_STOPS,
  matchStop,
  slimStop,
  stopFromId,
  tapStop,
  type RouteStop,
  type StopCatalog,
} from '../../../planner/dayRoute.ts';
import { parseSkied, sumAdded, type SkiedAdded, type SkiedView } from '../../../planner/skied.ts';
import { formatTemplate } from '../../i18n.tsx';
import type { SkiedMessages } from './skiedMessages.ts';
import type { CatalogEntry, RouteStep, Ski3dViewerHandle, SkiedLine } from './resortViewTypes.ts';

interface Options {
  viewer: Ski3dViewerHandle | null;
  entries: CatalogEntry[];
  entryById: ReadonlyMap<string, CatalogEntry>;
  m: SkiedMessages;
  entryName: (entry: CatalogEntry) => string;
  onToast: (text: string) => void;
  /** After each run or lift that someone adds or takes away. */
  onChanged: (added: SkiedAdded) => void;
  onClosed: () => void;
}

interface AddedRide {
  stop: RouteStop;
  steps: RouteStep[];
  distanceM: number;
  dropM: number;
  missing: boolean;
}

/** Shows where someone skied, and lets them add what the phone did not record. */
export function useSkied({ viewer, entries, entryById, m, entryName, onToast, onChanged, onClosed }: Options) {
  const [shown, setShown] = useState<SkiedView | null>(null);
  const frameNext = useRef(false);

  const catalog = useMemo<StopCatalog | null>(() => {
    if (!shown || !viewer?.runGroups || entries.length === 0) return null;
    const groupOf = new Map<string, readonly string[]>();
    for (const group of viewer.runGroups()) for (const id of group) groupOf.set(id, group);
    return { groupOf, info: (id) => entryById.get(id) };
    // Only whether something is shown matters here
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewer, entries, entryById, shown === null]);

  /** Each one stands alone: how someone got from one to the next is not known. */
  const rideOf = (stop: RouteStop): AddedRide => {
    const found = catalog && matchStop(stop, catalog);
    const chain = found && viewer?.planChain?.([{ ids: found.ids, at: found.at }], { onFoot: true });
    return {
      stop: found ?? stop,
      steps: chain?.legs[0]?.ride ?? [],
      distanceM: chain?.distanceM ?? 0,
      dropM: chain?.dropM ?? 0,
      missing: !found,
    };
  };
  const added = shown?.added;
  const rides = useMemo(
    () => (added && catalog ? added.map(rideOf) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [added, catalog, viewer],
  );

  const tracks = shown?.tracks;
  useEffect(() => {
    if (!viewer?.setSkied) return;
    if (!tracks) {
      viewer.setSkied([]);
      return;
    }
    const filled = (viewer.stepPaths?.(rides.flatMap((ride) => ride.steps)) ?? [])
      .filter((path) => path.length > 1)
      .map((path): SkiedLine => ({ path, filled: true }));
    viewer.setSkied([...tracks.map((path): SkiedLine => ({ path, filled: false })), ...filled], {
      frame: frameNext.current,
    });
    if (catalog) frameNext.current = false;
  }, [viewer, tracks, rides, catalog]);

  const nameOf = (stop: RouteStop): string => {
    const entry = stop.ids.map((id) => entryById.get(id)).find(Boolean);
    return entry ? entryName(entry) : stop.name;
  };

  const change = (stops: RouteStop[]) => {
    if (!shown?.date) return;
    setShown({ ...shown, added: stops });
    onChanged(sumAdded(shown.date, stops, rideOf));
  };

  return {
    shown,
    rides,
    nameOf,
    editable: Boolean(shown?.date),
    totals: shown?.date ? sumAdded(shown.date, rides.map((r) => r.stop), rideOf) : null,
    open(json: string): boolean {
      const view = parseSkied(json);
      if (!view) return false;
      setShown(view);
      frameNext.current = true;
      return true;
    },
    tap(id: string): void {
      const stop = catalog && stopFromId(id, catalog);
      if (!stop || !shown) return;
      const next = tapStop(shown.added, shown.added.length, slimStop(stop));
      if (next.stops.length > MAX_STOPS) return onToast(formatTemplate(m.full, { n: MAX_STOPS }));
      change(next.stops);
      onToast(formatTemplate(next.added ? m.added : m.removed, { name: nameOf(stop) }));
    },
    remove(index: number): void {
      if (shown) change(shown.added.filter((_, i) => i !== index));
    },
    /** Something else takes its place on the map. */
    dismiss: () => setShown(null),
    close(): void {
      setShown(null);
      onClosed();
    },
  };
}

export type SkiedController = ReturnType<typeof useSkied>;
