import { useEffect, useMemo, useState } from 'react';
import {
  REFRESH_MS,
  conditionsTimeZone,
  fetchConditions,
  matchConditions,
  type ConditionSource,
  type RunCondition,
} from '../../../data/resortConditions.ts';
import { closedLines, type ClosedLines } from '../../../data/closedLines.ts';
import { hasConditions } from '../../../data/officialStatus.ts';
import type { CatalogEntry, Ski3dViewerHandle } from './resortViewTypes.ts';

export interface ResortConditions {
  /** False for resorts that nobody publishes this for. */
  available: boolean;
  /** By run or lift id. */
  byId: Readonly<Record<string, RunCondition>>;
  /** As the resorts' websites gave it, with snow; null until the first answer. */
  sources?: readonly ConditionSource[] | null;
  closed?: ClosedLines;
}

const NONE: ResortConditions = { available: false, byId: {} };

/** What is open now, kept up to date while the map is on screen, and drawn beside the names on it. */
export function useResortConditions(
  resortId: string | undefined,
  viewer: Ski3dViewerHandle | null,
  entries: CatalogEntry[],
  enabled: boolean,
): ResortConditions {
  const active = enabled && hasConditions(resortId);
  const [sources, setSources] = useState<ConditionSource[] | null>(null);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    setSources(null);
    if (!active || !resortId) return;
    const abort = new AbortController();
    let askedAt = -Infinity;
    const check = () => {
      if (document.visibilityState !== 'visible') return;
      setNow(Date.now());
      if (Date.now() - askedAt < REFRESH_MS) return;
      askedAt = Date.now();
      fetchConditions(resortId, abort.signal)
        .then((next) => {
          if (abort.signal.aborted) return;
          setSources(next);
          setNow(Date.now());
        })
        .catch(() => {
          // No signal on the mountain: what was read before stays until it is too old, and we ask again soon
          askedAt = Date.now() - REFRESH_MS + 60_000;
        });
    };
    check();
    const timer = setInterval(check, 30_000);
    document.addEventListener('visibilitychange', check);
    window.addEventListener('online', check);
    return () => {
      abort.abort();
      clearInterval(timer);
      document.removeEventListener('visibilitychange', check);
      window.removeEventListener('online', check);
    };
  }, [active, resortId]);

  const labels = useMemo(() => {
    if (!active || !viewer?.runLabels) return [];
    const starts = new Map(entries.map((entry) => [entry.id, entry.start]));
    return viewer.runLabels().flatMap((label) => {
      const start = starts.get(label.ids[0]);
      return start ? [{ ...label, lat: start.lat, lon: start.lon }] : [];
    });
  }, [active, viewer, entries]);

  // Only the minute matters: matching again on every check would be wasted work
  const minute = Math.floor(now / 60_000);
  const result = useMemo<ResortConditions>(() => {
    if (!active || !resortId) return NONE;
    const at = minute * 60_000;
    const byId = sources ? matchConditions(labels, sources, at, resortId) : {};
    return { available: true, sources, byId, closed: closedLines(sources, byId, at, conditionsTimeZone(resortId)) };
  }, [active, labels, sources, minute, resortId]);

  useEffect(() => {
    if (!result.available) viewer?.setRunStatus?.(null);
    else {
      viewer?.setRunStatus?.(
        Object.fromEntries(Object.entries(result.byId).map(([id, condition]) => [id, condition.status])),
      );
    }
  }, [viewer, result]);

  return result;
}
