import { beforeEach, describe, expect, it } from 'vitest';
import { JAPAN_RESORTS } from '../../../server/src/conditionsJapan.js';
import { SITES } from '../../../server/src/conditionsJapanSites.js';
import { JAPAN_PAGES, LINK_ONLY_PAGES } from '../../src/data/japanStatusPages.ts';
import { hasConditions, officialStatusPages } from '../../src/data/officialStatus.ts';
import catalog from '../../src/data/resortsCatalog.json';
import { readLayerChoices, rememberLayerChoice } from '../../src/ui/resort/view/layerPrefs.ts';

describe('remembered map layers', () => {
  beforeEach(() => window.localStorage.clear());

  it('remembers each layer that was switched, and nothing else', () => {
    expect(readLayerChoices()).toEqual({});
    rememberLayerChoice('contours', true);
    rememberLayerChoice('runNames', false);
    rememberLayerChoice('contours', false);
    expect(readLayerChoices()).toEqual({ contours: false, runNames: false });
  });

  it('keeps place names off for people who switched them off in an older version', () => {
    window.localStorage.setItem('skiresort:names-off', '1');
    expect(readLayerChoices()).toEqual({ labels: false });
    rememberLayerChoice('slope', true);
    expect(readLayerChoices()).toEqual({ labels: false, slope: true });
    rememberLayerChoice('labels', true);
    expect(readLayerChoices()).toEqual({ labels: true, slope: true });
  });

  it('ignores damaged or unknown settings', () => {
    window.localStorage.setItem('skiresort:layers', '{"slope":"yes","gone":true,"roads":true}');
    expect(readLayerChoices()).toEqual({ roads: true });
    window.localStorage.setItem('skiresort:layers', '{broken');
    expect(readLayerChoices()).toEqual({});
  });
});

describe('official page on what is open', () => {
  it('points to the side of the valley the run is on', () => {
    const side = (lat: number, lon: number) => officialStatusPages('paradiski', { lat, lon })[0].name;
    expect(side(45.573, 6.801)).toBe('Les Arcs');
    expect(side(45.553, 6.765)).toBe('Les Arcs');
    expect(side(45.56, 6.735)).toBe('La Plagne');
    expect(side(45.495, 6.77)).toBe('La Plagne');
  });

  it('in Japan starts with the resort of the map, and still links where we may not read the website', () => {
    expect(officialStatusPages('hakuba-happo-one')[0].name).toBe('白馬八方尾根');
    expect(hasConditions('naeba')).toBe(false);
    expect(officialStatusPages('naeba').map((p) => p.name)).toEqual(['苗場スキー場', 'かぐらスキー場']);
    expect(officialStatusPages('mt-fuji')).toEqual([]);
    expect(officialStatusPages('constructor')).toEqual([]);
  });

  it('knows the same websites as the server', () => {
    const ours = Object.entries(JAPAN_PAGES).map(([resort, pages]) => [resort, pages.map((p) => p.id)]);
    expect(Object.fromEntries(ours)).toEqual(JAPAN_RESORTS);
    for (const page of Object.values(JAPAN_PAGES).flat()) {
      expect([page.name, page.url]).toEqual([SITES[page.id].name, SITES[page.id].url]);
    }
    const known = new Set(Object.values(catalog.resorts).map((r) => r.id));
    for (const resort of [...Object.keys(JAPAN_PAGES), ...Object.keys(LINK_ONLY_PAGES)]) {
      expect(known.has(resort), resort).toBe(true);
    }
  });
});
