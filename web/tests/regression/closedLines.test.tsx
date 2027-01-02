import { fireEvent, render, screen } from '@testing-library/react';
import * as THREE from 'three';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { closedLines as closedLinesIn } from '../../src/data/closedLines.ts';
import type { ConditionItem, ConditionSource, RunCondition } from '../../src/data/resortConditions.ts';
import { MESSAGES } from '../../src/ui/locales.ts';
import { MapLegend, type MapLegendProps } from '../../src/ui/resort/view/MapControls.tsx';
import { readHideClosed, rememberHideClosed } from '../../src/ui/resort/view/legendPrefs.ts';
import { graph } from './paradiski_fixture.ts';

const closedLines = (...args: [Parameters<typeof closedLinesIn>[0], Parameters<typeof closedLinesIn>[1], number]) =>
  closedLinesIn(...args, 'Europe/Paris');

/** In France, in winter. */
const at = (hour: number, minute = 0) => Date.UTC(2027, 0, 2, hour - 1, minute);

const lifts = (open: number, closed: number): ConditionItem[] =>
  Array.from({ length: open + closed }, (_, i) => ({
    kind: 'lift' as const,
    name: `Lift ${i}`,
    status: i < open ? ('open' as const) : ('closed' as const),
    from: '09:00',
    to: '16:30',
  }));
const source = (id: string, items: ConditionItem[], read: number | null): ConditionSource => ({
  id,
  name: id,
  url: 'https://example.com/',
  at: read,
  items,
});
const byId = (...rows: Array<[string, string, RunCondition['status'], boolean?]>): Record<string, RunCondition> =>
  Object.fromEntries(
    rows.map(([id, from, status, over]) => [id, { status, over, source: { id: from, name: from, url: '', at: 0 } }]),
  );

describe('closed runs and lifts', () => {
  const states = byId(['a', 'arcs', 'closed'], ['b', 'arcs', 'open'], ['c', 'arcs', 'unknown'], ['d', 'arcs', 'soon'], ['e', 'arcs', 'closed', true]);

  it('hides only what is closed, also when its own hours are over', () => {
    expect(closedLines([source('arcs', lifts(10, 10), at(12))], states, at(12))).toEqual({ ids: ['a', 'e'], kept: [] });
  });

  it('keeps everything before the lifts start and after they stop', () => {
    for (const now of [at(7), at(9, 10), at(16, 30), at(22)]) {
      expect(closedLines([source('arcs', lifts(10, 10), now)], states, now)).toEqual({
        ids: [],
        kept: [{ name: 'arcs', why: 'hours' }],
      });
    }
  });

  it('keeps everything when hardly a lift runs, and when nothing recent is known', () => {
    const why = (s: ConditionSource[] | null) => closedLines(s, states, at(12)).kept.map((k) => k.why);
    expect(why([source('arcs', lifts(1, 30), at(12))])).toEqual(['few']);
    expect(why([source('arcs', lifts(10, 10), at(11))])).toEqual(['unknown']);
    expect(why([source('arcs', lifts(10, 10), null)])).toEqual(['unknown']);
    expect(why(null)).toEqual(['none']);
  });

  it('goes by the clock of the resort', () => {
    const noonInJapan = at(4);
    expect(closedLinesIn([source('hakuba', lifts(10, 10), noonInJapan)], byId(['h', 'hakuba', 'closed']), noonInJapan, 'Asia/Tokyo')).toEqual({
      ids: ['h'],
      kept: [],
    });
  });

  it('judges each ski area by itself', () => {
    const both = byId(['a', 'arcs', 'closed'], ['p', 'plagne', 'closed']);
    const now = at(12);
    expect(closedLines([source('arcs', lifts(10, 10), now), source('plagne', lifts(1, 40), now)], both, now)).toEqual({
      ids: ['a'],
      kept: [{ name: 'plagne', why: 'few' }],
    });
  });
});

describe('hidden lines on the map', () => {
  it('leaves the map and the tap, and comes back', () => {
    const lift = graph.runs().find((e) => e.kind === 'lift' && e.name)!;
    const edge = graph.getEdge(lift.id)!;
    const mid = edge.points3D[Math.floor(edge.points3D.length / 2)];
    const down = new THREE.Raycaster(new THREE.Vector3(mid[0], mid[1] + 500, mid[2]), new THREE.Vector3(0, -1, 0));
    graph.root.updateMatrixWorld(true);
    const drawn = () => {
      let n = 0;
      graph.root.traverse((o) => {
        if (o instanceof THREE.InstancedMesh) n += o.name.startsWith('lift_carriers') ? 0 : o.count;
        else if (o instanceof THREE.Mesh || o instanceof THREE.LineSegments) {
          n += o.geometry.index?.count ?? o.geometry.attributes.position.count;
        }
      });
      return n;
    };
    const before = drawn();
    expect(graph.pick(down)?.id).toBe(lift.id);
    graph.setHidden([lift.id]);
    expect(graph.pick(down)?.id).not.toBe(lift.id);
    // Two passes of the line, and the cables, towers and stations
    expect(before - drawn()).toBeGreaterThan((edge.points3D.length - 1) * 12);
    graph.setHidden([]);
    expect(drawn()).toBe(before);
    expect(graph.pick(down)?.id).toBe(lift.id);
  });
});

describe('the switch in the legend', () => {
  beforeEach(() => window.localStorage.clear());

  const props = (hideClosed?: MapLegendProps['hideClosed']) =>
    ({
      m: MESSAGES.en.resort3d,
      levels: [],
      layers: {},
      analysis: { state: { freezeEnabled: false } },
      heatmap: { enabled: false, resortActivities: [] },
      off: [],
      onToggle: vi.fn(),
      offNote: '',
      hideClosed,
    }) as unknown as MapLegendProps;

  it('is there only where a resort says what is open, and explains what it keeps', () => {
    const { container, rerender } = render(<MapLegend {...props()} />);
    fireEvent.click(container.querySelector('.mc-legend-pill')!);
    expect(screen.queryByText('Hide what’s closed')).toBeNull();
    const onToggle = vi.fn();
    rerender(<MapLegend {...props({ on: false, kept: [{ name: 'Les Arcs', why: 'few' }], onToggle })} />);
    fireEvent.click(screen.getByRole('switch', { name: /Hide what’s closed/ }));
    expect(onToggle).toHaveBeenCalled();
    rerender(<MapLegend {...props({ on: true, kept: [{ name: 'Les Arcs', why: 'few' }], onToggle })} />);
    expect(screen.getByText('Hardly any lift is running at Les Arcs, so all of it shows.')).toBeVisible();
    rerender(<MapLegend {...{ ...props({ on: true, kept: [], onToggle }), off: ['3'], offNote: 'Left out' }} />);
    expect(screen.getByText('Your route and anything unknown stay on the map')).toBeVisible();
    expect(screen.getByText('Left out')).toBeVisible();
  });

  it('is remembered', () => {
    expect(readHideClosed()).toBe(false);
    rememberHideClosed(true);
    expect(readHideClosed()).toBe(true);
    rememberHideClosed(false);
    expect(readHideClosed()).toBe(false);
  });
});
