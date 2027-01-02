import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { DEFAULT_TIME_ZONE, setActiveTimeZone } from '../../src/core/timeZone.ts';
import type { ConditionSource } from '../../src/data/resortConditions.ts';
import { isFreshlyGroomed, readSnow } from '../../src/data/snowReport.ts';
import { I18nProvider } from '../../src/ui/i18n.tsx';
import { MESSAGES } from '../../src/ui/locales.ts';
import { SnowPanel, SnowRow } from '../../src/ui/resort/view/SnowPanel.tsx';

const NOW = Date.parse('2027-01-02T10:00:00+01:00');
const raw = {
  url: 'https://arcs.example/live',
  at: NOW,
  statedAt: Date.parse('2027-01-02T03:05:00+01:00'),
  avalanche: 4,
  places: [{ name: 'Arc 2000', totalCm: 168, freshCm: 55, lastSnow: '2027-01-02' }],
  webcams: [{ name: 'Varet', url: 'https://arcs.example/varet' }, { name: 'bad', url: 'javascript:alert(1)' }],
  webcamsUrl: 'https://arcs.example/cams',
};
const source = (name: string, snow: unknown, extra: Partial<ConditionSource> = {}): ConditionSource => ({
  id: name,
  name,
  url: 'https://arcs.example/',
  at: NOW,
  items: [],
  snow: readSnow(snow),
  ...extra,
});
const show = (ui: React.ReactNode) =>
  render(
    <I18nProvider locale="zh-TW" messages={MESSAGES['zh-TW']}>
      {ui}
    </I18nProvider>,
  );

beforeAll(() => setActiveTimeZone('Europe/Paris'));
afterAll(() => setActiveTimeZone(DEFAULT_TIME_ZONE));

describe('snow today', () => {
  it('in Japan goes by the day there, and leaves out webcams that we have no page for', () => {
    setActiveTimeZone('Asia/Tokyo');
    // 07:00 in Japan is still the evening before in France
    const now = Date.parse('2027-01-02T07:00:00+09:00');
    const snow = { ...raw, at: now, statedAt: now - 3600_000, avalanche: null, webcams: [], webcamsUrl: null, places: [{ name: '山頂', totalCm: 95, freshCm: null }] };
    const { rerender } = show(<SnowPanel now={now} sources={[source('斑尾', snow)]} />);
    expect(screen.queryByText('攝影機')).toBeNull();
    expect(screen.queryByText('不是今天的資料')).toBeNull();
    expect(screen.getByText(/1\/2 07:00 讀取.*1\/2 06:00 更新/)).toBeVisible();
    rerender(
      <I18nProvider locale="zh-TW" messages={MESSAGES['zh-TW']}>
        <SnowRow now={now} sources={[source('斑尾', snow)]} onOpen={() => {}} />
      </I18nProvider>,
    );
    expect(screen.getByText('積雪 95 cm')).toBeVisible();
    setActiveTimeZone('Europe/Paris');
  });

  it('shows what each website says, with its time, and says so when it gives nothing', () => {
    const plagne = {
      ...raw,
      statedAt: null,
      avalanche: null,
      places: [{ name: 'LIVE 3000', altitude: 3000, totalCm: 194, freshCm: null }],
      webcams: [],
    };
    const run = { kind: 'run' as const, status: 'open' as const };
    show(
      <SnowPanel
        now={NOW}
        sources={[
          source('Les Arcs', raw),
          source('La Plagne', plagne, {
            items: [
              { ...run, name: 'PRAJOURDAN', groomedOn: '2027-01-01' },
              { ...run, name: 'OLD', groomedOn: '2026-12-22' },
            ],
          }),
        ]}
      />,
    );
    const arcs = within(screen.getByRole('region', { name: 'Les Arcs' }));
    expect(arcs.getByText('4/5 高')).toBeVisible();
    expect(arcs.getByText('168 cm')).toBeVisible();
    expect(arcs.getByText('55 cm')).toBeVisible();
    expect(arcs.getByText('1/2 10:00 讀取（當地時間），官網標示 1/2 03:05 更新')).toBeVisible();
    expect(arcs.queryByText('不是今天的資料')).toBeNull();
    expect(arcs.getByRole('link', { name: 'Varet' })).toHaveAttribute('href', 'https://arcs.example/varet');
    expect(arcs.queryByText('bad')).toBeNull();

    const other = within(screen.getByRole('region', { name: 'La Plagne' }));
    expect(other.getAllByText('沒有資料')).toHaveLength(2);
    expect(other.getByText('1/2 10:00 讀取（當地時間）')).toBeVisible();
    expect(other.getByText(/PRAJOURDAN/)).not.toHaveTextContent('OLD');
  });

  it('warns about yesterday, and keeps it out of the row', () => {
    const old = [source('Les Arcs', { ...raw, statedAt: raw.statedAt - 24 * 3600_000 }), source('La Plagne', null)];
    const { unmount } = show(<SnowPanel now={NOW} sources={old} />);
    expect(screen.getByText('不是今天的資料')).toBeVisible();
    unmount();
    const onOpen = vi.fn();
    show(<SnowRow now={NOW} sources={old} onOpen={onOpen} />);
    const row = screen.getByRole('button');
    expect(row).toHaveTextContent(/^今日雪況$/);
    fireEvent.click(row);
    expect(onOpen).toHaveBeenCalled();
  });

  it('puts the highest risk in the row', () => {
    show(
      <SnowRow now={NOW} onOpen={() => {}} sources={[source('Les Arcs', { ...raw, avalanche: 3 }), source('La Plagne', raw)]} />,
    );
    expect(screen.getByRole('button')).toHaveTextContent('新雪 55 cm雪崩風險 4/5');
  });

  it('reads an older server and odd values without showing them', () => {
    expect(readSnow(undefined)).toBeNull();
    expect(readSnow({ ...raw, avalanche: 9 })?.avalanche).toBeNull();
    expect(isFreshlyGroomed('2026-12-31', NOW)).toBe(false);
  });
});
