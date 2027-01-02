import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { loadExtraLodging } from '../../src/data/lodging.ts';
import { ensureSkiResortBridge, registerBridgeHandlers } from '../../src/core/androidBridge.ts';
import { chosenBaseId } from '../../src/planner/lastLift.ts';
import { isStayFromApp, readMyStay, readSharedStays, saveMyStay, setSharedStays, subscribeMyStay } from '../../src/planner/myStay.ts';
import { I18nProvider } from '../../src/ui/i18n.tsx';
import { MESSAGES } from '../../src/ui/locales.ts';
import { GroundPickCard, searchLodging, StayPage } from '../../src/ui/resort/view/StayPanel.tsx';
import type { CatalogEntry } from '../../src/ui/resort/view/resortViewTypes.ts';

const YAMA = { id: 'custom:a', name: 'Yama Lodge', lat: 36.84681, lon: 138.2903 };
const m = MESSAGES.en.resort3d;
const wrap = (ui: React.ReactNode) => (
  <I18nProvider locale="en" messages={MESSAGES.en}>
    {ui}
  </I18nProvider>
);
const lift = (name: string, lat: number, lon: number) =>
  ({ id: name, ids: [name], kind: 'lift', name, start: { lat, lon }, end: { lat, lon } }) as unknown as CatalogEntry;

beforeEach(() => {
  window.localStorage.clear();
  setSharedStays([]);
});

describe('my stay', () => {
  it('keeps one stay per resort and tells who listens', () => {
    const heard = vi.fn();
    const stop = subscribeMyStay(heard);
    expect(saveMyStay('madarao', YAMA)).toBe(true);
    expect(readMyStay('madarao')).toEqual(YAMA);
    expect(readMyStay('paradiski')).toBeNull();
    saveMyStay('madarao', null);
    expect(readMyStay('madarao')).toBeNull();
    expect(heard).toHaveBeenCalledTimes(2);
    stop();
  });

  it('ignores a broken saved value', () => {
    window.localStorage.setItem('ski3d.stay.v1.madarao', '{"name":"x","lat":"36"}');
    expect(readMyStay('madarao')).toBeNull();
  });

  it('puts the stay of a ski trip first, and only in its own resort', () => {
    saveMyStay('madarao', YAMA);
    saveMyStay('paradiski', { ...YAMA, name: 'Arc 1800', lat: 45.57, lon: 6.78 });
    setSharedStays([
      { id: 't1', name: 'Kuma Lodge', lat: 36.8506, lon: 138.2903, mine: true },
      { name: 'Chill', lat: 36.8532, lon: 138.2901, who: 'Amy', mine: false },
      { name: 'no place', mine: true },
    ]);
    expect(readMyStay('madarao')?.name).toBe('Kuma Lodge');
    expect(isStayFromApp('madarao')).toBe(true);
    expect(readSharedStays('madarao').map((s) => s.who)).toEqual([undefined, 'Amy']);
    expect(readMyStay('paradiski')?.name).toBe('Arc 1800');
    setSharedStays([]);
    expect(readMyStay('madarao')).toEqual(YAMA);
  });

  it('opens the choice once the map is ready when the app asked too early', () => {
    const bridge = ensureSkiResortBridge();
    bridge.pickStay(true);
    const pickStay = vi.fn();
    const stop = registerBridgeHandlers({ pickStay });
    expect(pickStay.mock.calls).toEqual([[true]]);
    bridge.pickStay();
    expect(pickStay.mock.calls[1]).toEqual([false]);
    stop();
  });

  it('lets a new stay replace the lift chosen for the way home', () => {
    const cfg = { enabled: true, baseId: 'lift', closingMinutes: 960, filter: 'any' as const, fromId: null, simulatedNowMinutes: null };
    expect(chosenBaseId(cfg, null)).toBe('lift');
    expect(chosenBaseId(cfg, 'custom:a')).toBeNull();
    expect(chosenBaseId({ ...cfg, baseForStay: 'custom:a' }, 'custom:a')).toBe('lift');
  });
});

describe('places to stay', () => {
  it('ships Yama Lodge in Madarao, and finds it by part of its name', async () => {
    const list = await loadExtraLodging('madarao');
    expect(searchLodging(list, 'yama lodge').map((p) => p.name?.ja)).toContain('Yama Lodge Madarao');
    expect(searchLodging(list, 'ﾛｯｼﾞ').length).toBeGreaterThan(0);
    expect(new Set(list.map((p) => p.id)).size).toBe(list.length);
    expect(await loadExtraLodging('nowhere')).toEqual([]);
  });

  it('lists the ones nearest to a lift first and hands over the chosen one', () => {
    const onPick = vi.fn();
    const poi = (id: string, lat: number) => ({ id, kind: 'lodging' as const, type: 'hotel', lat, lon: 138.29, name: { ja: id } });
    render(wrap(
      <StayPage
        m={m} locale="en" state={{ stay: null, own: null, friends: [], fromApp: false }} picking={false}
        lodging={[poi('Far', 36.87), poi('Near', 36.851)]} entries={[lift('第一', 36.85, 138.29)]}
        onShow={vi.fn()} onPick={onPick} onPickOnMap={vi.fn()} onRemove={vi.fn()}
      />,
    ));
    const rows = screen.getAllByRole('button').filter((b) => b.className.includes('st-row'));
    expect(rows.map((r) => r.querySelector('.st-name')?.textContent)).toEqual(['Near', 'Far']);
    fireEvent.click(rows[0]);
    expect(onPick.mock.calls[0][0].id).toBe('Near');
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'zzz' } });
    expect(screen.getByText(m.stay.none)).toBeInTheDocument();
  });

  it('saves a spot only after the map was tapped', () => {
    const onSave = vi.fn();
    const props = { m, name: '', onName: vi.fn(), onSave, onCancel: vi.fn() };
    const { rerender } = render(wrap(<GroundPickCard {...props} place={null} />));
    expect(screen.queryByText(m.stay.save)).toBeNull();
    rerender(wrap(<GroundPickCard {...props} place={{ lat: 1, lon: 2 }} />));
    fireEvent.click(screen.getByText(m.stay.save));
    expect(onSave).toHaveBeenCalledTimes(1);
  });
});
