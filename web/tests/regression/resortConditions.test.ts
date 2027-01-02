import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  MAX_AGE_MS,
  fetchConditions,
  matchConditions,
  nameKey,
  type ConditionItem,
  type ConditionSource,
} from '../../src/data/resortConditions.ts';

const NOW = Date.UTC(2027, 0, 2, 10);
const ARCS = { lat: 45.57, lon: 6.8 };
const PLAGNE = { lat: 45.5, lon: 6.7 };

const source = (id: string, items: ConditionItem[], at: number | null = NOW): ConditionSource => ({
  id,
  name: id,
  url: 'https://example.com/',
  at,
  items,
});
const run = (name: string, color: string, status: ConditionItem['status']): ConditionItem => ({
  kind: 'run',
  name,
  color,
  status,
});
const label = (name: string, level: number, at = ARCS, kind: 'piste' | 'lift' = 'piste') => ({
  ids: [`${name}-${level}`],
  kind,
  name,
  level,
  ...at,
});
const statusOf = (labels: ReturnType<typeof label>[], sources: ConditionSource[], now = NOW) =>
  Object.fromEntries(Object.entries(matchConditions(labels, sources, now)).map(([id, c]) => [id, c.status]));

afterEach(() => vi.unstubAllGlobals());

describe('resort conditions', () => {
  it('reads different spellings of a name as the same', () => {
    expect(nameKey("L'Arpette II")).toBe(nameKey('ARPETTE 2'));
    expect(nameKey('Télésiège')).not.toBe(nameKey('Plan Bois'));
  });

  it('keeps the two ski areas apart', () => {
    const sources = [
      source('les-arcs', [run('Belvédère', 'blue', 'open')]),
      source('la-plagne', [run('Belvédère', 'blue', 'closed')]),
    ];
    const at = (place: typeof ARCS) => Object.values(statusOf([label('Belvedere', 2, place)], sources))[0];
    expect([at(ARCS), at(PLAGNE)]).toEqual(['open', 'closed']);
  });

  it('tells a lift that has shut for the day from one that did not open', () => {
    // NOW is 11:00 in France
    const closed = (name: string, to: string) => ({ ...run(name, 'blue', 'closed'), from: '09:00', to });
    const found = matchConditions(
      [label('Early', 1.5), label('Late', 1.5)],
      [source('les-arcs', [closed('Early', '10:30'), closed('Late', '16:20')])],
      NOW,
    );
    expect(found['Early-1.5'].over).toBe(true);
    expect(found['Late-1.5'].over).toBeUndefined();
  });

  it('does not give a run the status of its neighbour in another colour', () => {
    const sources = [source('les-arcs', [run('Aigle', 'red', 'open')])];
    expect(statusOf([label('Aigle', 2), label('Aigle', 3)], sources)).toEqual({
      'Aigle-2': 'open',
      'Aigle-3': 'unknown',
    });
  });

  it('calls a run partly open when only some of its parts are', () => {
    const parts = (a: ConditionItem['status'], b: ConditionItem['status']) =>
      statusOf([label('Arpette', 2)], [source('les-arcs', [run('Arpette 1', 'red', a), run('Arpette 2', 'red', b)])])['Arpette-2'];
    expect(parts('open', 'open')).toBe('open');
    expect(parts('open', 'closed')).toBe('part');
    expect(parts('closed', 'unknown')).toBe('unknown');
    expect(parts('closed', 'closed')).toBe('closed');
  });

  it('shows unknown, never open, for what is missing, old or never read', () => {
    const items = [run('Aigle', 'red', 'open')];
    const aigle = [label('Aigle', 2)];
    expect(statusOf([label('Renard', 2)], [source('les-arcs', items)])).toEqual({ 'Renard-2': 'unknown' });
    expect(statusOf(aigle, [source('les-arcs', items)], NOW + MAX_AGE_MS + 1)).toEqual({ 'Aigle-2': 'unknown' });
    expect(statusOf(aigle, [source('les-arcs', items, null)])).toEqual({ 'Aigle-2': 'unknown' });
    expect(statusOf([label('Aigle', 2, ARCS, 'lift')], [source('les-arcs', items)])).toEqual({ 'Aigle-2': 'unknown' });
  });

  it("counts age by the server's clock and drops what it does not understand", async () => {
    const body = {
      now: 1_000_000,
      sources: [
        { ...source('les-arcs', [], 1_000_000 - 60_000), items: [run('Aigle', 'red', 'open'), { kind: 'run', name: 'X', status: 'new' }] },
        { id: 'bad', name: 'bad', url: 'javascript:alert(1)', at: 1, items: [] },
      ],
    };
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(body))));
    const read = await fetchConditions('paradiski');
    expect(read.map((s) => [s.id, s.items.length])).toEqual([['les-arcs', 1]]);
    expect(Math.abs(Date.now() - 60_000 - read[0].at!)).toBeLessThan(1000);
  });
});
