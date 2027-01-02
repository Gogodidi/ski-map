import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import diningJson from '../../src/data/dining.json';
import { loadDining, MEAL_TYPES, mealCounts, openingHoursLines, type DiningInfo, type MealType } from '../../src/data/dining.ts';
import { I18nProvider } from '../../src/ui/i18n.tsx';
import { MESSAGES } from '../../src/ui/locales.ts';
import { DiningCard, DiningPage } from '../../src/ui/resort/view/DiningPanel.tsx';
import { nearestLiftTo } from '../../src/ui/resort/view/StayPanel.tsx';
import type { CatalogEntry, ResortPoi } from '../../src/ui/resort/view/resortViewTypes.ts';

const m = MESSAGES.en.resort3d;
const words = m.dining.hoursWords;
const wrap = (ui: React.ReactNode) => (
  <I18nProvider locale="en" messages={MESSAGES.en}>
    {ui}
  </I18nProvider>
);
const place = (name: string, lat: number, types: MealType[], rest: Partial<DiningInfo> = {}): ResortPoi => ({
  id: name, kind: 'dining', type: '', lat, lon: 6.8, name: { ja: name }, dining: { types, extras: [], source: 'osm', ...rest },
});
const lift = { id: 'l', ids: ['l'], kind: 'lift', name: 'Transarc', start: { lat: 45.57, lon: 6.8 }, end: { lat: 45.58, lon: 6.8 } } as unknown as CatalogEntry;

describe('opening hours', () => {
  it('reads the common forms', () => {
    expect(openingHoursLines('Mo-Su 09:00-17:00', words, 'en')).toEqual(['Daily 09:00–17:00']);
    expect(openingHoursLines('11:30-14:00, 17:00-21:00', words, 'en')).toEqual(['Daily 11:30–14:00, 17:00–21:00']);
    expect(openingHoursLines('Tu-Th,PH 09:00-22:00; We off', words, 'en')).toEqual(['Tue–Thu, holidays 09:00–22:00', 'Wed closed']);
    expect(openingHoursLines('Dec-Apr: Mo-Su 09:00-17:00', words, 'en')).toEqual(['Dec–Apr Daily 09:00–17:00']);
    expect(openingHoursLines('Mo-Fr 12:00-20:00', { ...words, daily: '每天' }, 'zh-TW')).toEqual(['週一–週五 12:00–20:00']);
    expect(openingHoursLines('24/7', words, 'en')).toEqual(['Open 24 hours']);
  });

  it('shows nothing when it is not sure', () => {
    for (const text of [undefined, '', 'sunrise-sunset', 'Mo-Su', 'Dec 15-Apr 20 09:00-17:00', 'Mo 9-5 "ask"', 'We[1] 09:00-12:00', 'Xx 09:00-12:00']) {
      expect(openingHoursLines(text, words, 'en')).toBeNull();
    }
  });
});

describe('places to eat', () => {
  it('ships every resort with known meal types and its own ids', async () => {
    const known = new Set<string>(MEAL_TYPES);
    for (const [resort, rows] of Object.entries(diningJson as Record<string, Array<{ id: string; t?: string[]; name: string }>>)) {
      expect(new Set(rows.map((r) => r.id)).size, resort).toBe(rows.length);
      for (const row of rows) {
        expect(row.name).toBeTruthy();
        expect((row.t ?? []).every((t) => known.has(t)), row.id).toBe(true);
      }
    }
    const paradiski = await loadDining('paradiski');
    expect(paradiski.length).toBeGreaterThan(300);
    expect(paradiski.find((p) => p.name?.ja === 'Chalet de la Grande Rochette')?.dining?.extras).toContain('terrace');
    expect(await loadDining('nowhere')).toEqual([]);
  });

  it('filters by meal type and puts places near a lift first', () => {
    const places = [place('Far pizza', 45.59, ['pizza']), place('Near pizza', 45.5701, ['pizza', 'italian']), place('Bar', 45.57, ['bar']), place('Plain', 45.57, [])];
    expect(mealCounts(places)[0]).toEqual({ type: 'pizza', count: 2 });
    const onFilter = vi.fn();
    const onPick = vi.fn();
    render(wrap(<DiningPage m={m} locale="en" places={places} entries={[lift]} filter="pizza" onFilter={onFilter} onPick={onPick} />));
    const rows = screen.getAllByRole('button').filter((b) => b.className.includes('st-row'));
    expect(rows.map((r) => r.querySelector('.st-name')?.textContent)).toEqual(['Near pizza', 'Far pizza']);
    expect(rows[0].textContent).toContain('Pizza, Italian');
    fireEvent.click(screen.getByRole('button', { name: /^Bar/ }));
    expect(onFilter).toHaveBeenCalledWith('bar');
    fireEvent.click(rows[0]);
    expect(onPick).toHaveBeenCalledWith(places[1]);
  });

  it('counts the top of a lift as near for someone on skis', () => {
    const top = { lat: 45.58, lon: 6.8 };
    expect(nearestLiftTo(top, [lift])?.metres).toBeGreaterThan(1000);
    expect(nearestLiftTo(top, [lift], true)?.metres).toBe(0);
  });

  it('shows only what is known on the card', () => {
    const full = place('Chalet', 45.57, ['local', 'pizza'], { hours: 'Mo-Su 09:00-17:00', tel: '+33 4 79 09 09 08', extras: ['terrace'] });
    const card = (poi: ResortPoi) => (
      <DiningCard m={m} locale="en" poi={{ ...poi, dining: poi.dining! }} nearestLift={null} onClose={() => {}} />
    );
    const { unmount } = render(wrap(card({ ...full, ele: 2100 })));
    expect(screen.getByText('Local')).toBeTruthy();
    expect(screen.getByText('2,100 m altitude')).toBeTruthy();
    expect(screen.getByText('Daily 09:00–17:00')).toBeTruthy();
    expect(screen.getByRole('link', { name: /Call/ }).getAttribute('href')).toBe('tel:+33479090908');
    unmount();
    const { container } = render(wrap(card(place('Unknown', 45.57, []))));
    expect(container.querySelector('.dn-meals')).toBeNull();
    expect(container.querySelector('.r3d-card-facts')).toBeNull();
    expect(screen.queryByRole('link', { name: /Call/ })).toBeNull();
  });
});
