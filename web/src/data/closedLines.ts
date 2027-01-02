import { MAX_AGE_MS, clockInFrance, type ConditionSource, type RunCondition } from './resortConditions.ts';

/** Why a ski area keeps its closed runs and lifts on the map: nobody is meant to ski now, hardly a lift runs, nothing recent is known, or no answer came at all. */
export type KeptReason = 'hours' | 'few' | 'unknown' | 'none';

export interface ClosedLines {
  /** Runs and lifts that are closed while the rest of their ski area is open. */
  ids: string[];
  /** Ski areas where hiding would say nothing, or empty the map. */
  kept: Array<{ name: string; why: KeptReason }>;
}

/** Lifts start one after another: this long after most should run, what is closed is likely to stay so for now. */
const STARTING_MIN = 30;
const FEW_LIFTS = 0.1;

const minutes = (clock: string): number => Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3, 5));
const middle = (values: number[]): number => values.sort((a, b) => a - b)[Math.floor(values.length / 2)];

function keptReason(source: ConditionSource, now: number): KeptReason | null {
  const lifts = source.items.filter((i) => i.kind === 'lift');
  const known = lifts.filter((i) => i.status !== 'unknown');
  if (source.at === null || now - source.at > MAX_AGE_MS || known.length === 0) return 'unknown';
  // Before the first lift and after the last one, the websites call nearly everything closed
  const timed = lifts.filter((i) => i.from && i.to && i.from < i.to);
  if (timed.length > 0) {
    const clock = minutes(clockInFrance(now));
    const opens = middle(timed.map((i) => minutes(i.from!)));
    const closes = middle(timed.map((i) => minutes(i.to!)));
    if (clock < opens + STARTING_MIN || clock >= closes) return 'hours';
  }
  const going = known.filter((i) => i.status !== 'closed');
  return going.length < known.length * FEW_LIFTS ? 'few' : null;
}

export function closedLines(
  sources: readonly ConditionSource[] | null | undefined,
  byId: Readonly<Record<string, RunCondition>>,
  now: number,
): ClosedLines {
  if (!sources || sources.length === 0) return { ids: [], kept: [{ name: '', why: 'none' }] };
  const reasons = new Map(sources.map((source) => [source.id, keptReason(source, now)]));
  return {
    ids: Object.entries(byId).flatMap(([id, c]) => (c.status === 'closed' && reasons.get(c.source.id) === null ? [id] : [])),
    kept: sources.flatMap(({ id, name }) => {
      const why = reasons.get(id);
      return why ? [{ name, why }] : [];
    }),
  };
}
