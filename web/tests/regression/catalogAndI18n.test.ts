import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import catalogRaw from '../../src/data/resortsCatalog.json';
import locationsRaw from '../../src/data/resortLocations.json';
import {
  BACKCOUNTRY_RESORT_IDS,
  buildSnowForecastUrl,
  buildWindyUrl,
  comparePrefectures,
  formatPrefectureTitle,
  getBackcountryBadgeLabel,
  getPrefectureAreaGroup,
  getLocalizedResortSubtitle,
  getPrefectureDisplayName,
  getResortShortName,
  getWeatherForecasts,
  isBackcountryResort,
  isFrenchRegion,
  PREFECTURE_LIST,
  RESORT_LOCALIZED_NAMES,
  searchKey,
} from '../../src/data/resortMetadata.ts';
import {
  getLocalizedRegionName,
  getLocalizedRouteName,
  getLocalizedViewLabel,
  localizeSpot,
} from '../../src/data/resortContentI18n.ts';
import {
  detectInitialLocale,
  LOCALE_STORAGE_KEY,
  MESSAGES,
} from '../../src/ui/locales.ts';
import { formatTemplate } from '../../src/ui/i18n.tsx';
import {
  isValidOsmElementId,
  mergePisteMaps,
  pickLocalizedPisteName,
} from '../../src/ui/pisteHelpers.ts';

interface CatalogResort {
  id: string;
  name: string;
  regionName: string;
  props: {
    slugs?: string[];
    routes?: Array<{ id: string; name: string; from?: string; to?: string; via?: string[] }>;
    views?: Array<{ id: string; label: string }>;
  };
}

interface LocationEntry {
  lat: number;
  lon: number;
  botEle?: number;
  topEle?: number;
}

const catalogResorts = (catalogRaw as { resorts: CatalogResort[] }).resorts;
const locations = locationsRaw as Record<string, LocationEntry>;

function collectLeafEntries(obj: unknown, prefix = ''): Array<[string, unknown]> {
  const entries: Array<[string, unknown]> = [];
  if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
    for (const [k, v] of Object.entries(obj)) {
      const path = prefix ? `${prefix}.${k}` : k;
      if (v && typeof v === 'object' && !Array.isArray(v)) {
        entries.push(...collectLeafEntries(v, path));
      } else {
        entries.push([path, v]);
      }
    }
  }
  return entries;
}

describe('catalog and location integrity', () => {
  it('contains 90 unique resorts with exact 1:1 parity to resortLocations.json', () => {
    expect(catalogResorts).toHaveLength(90);
    const catalogIds = catalogResorts.map((r) => r.id);
    const uniqueIds = new Set(catalogIds);
    expect(uniqueIds.size).toBe(90);

    for (const r of catalogResorts) {
      expect(r.name.trim().length).toBeGreaterThan(0);
      expect(r.regionName.trim().length).toBeGreaterThan(0);
    }

    const locationIds = Object.keys(locations);
    expect(new Set(locationIds)).toEqual(uniqueIds);
  });

  it('has valid coordinates and consistent elevation ordering for every resort', () => {
    for (const [id, loc] of Object.entries(locations)) {
      expect(Number.isFinite(loc.lat), `${id}.lat`).toBe(true);
      expect(Number.isFinite(loc.lon), `${id}.lon`).toBe(true);
      const country = catalogResorts.find((r) => r.id === id)?.country;
      const [south, north, west, east] = country === 'FR' ? [44, 47, 5, 8] : [24, 46, 122, 149];
      expect(loc.lat, `${id}.lat bounds`).toBeGreaterThanOrEqual(south);
      expect(loc.lat, `${id}.lat bounds`).toBeLessThanOrEqual(north);
      expect(loc.lon, `${id}.lon bounds`).toBeGreaterThanOrEqual(west);
      expect(loc.lon, `${id}.lon bounds`).toBeLessThanOrEqual(east);
      if (typeof loc.topEle === 'number' && typeof loc.botEle === 'number') {
        expect(loc.topEle, `${id} topEle >= botEle`).toBeGreaterThanOrEqual(loc.botEle);
      }
    }
  });

  it('includes merged yuzawa-snow-link and excludes legacy unmerged resort IDs', () => {
    const idSet = new Set(catalogResorts.map((r) => r.id));
    expect(idSet.has('yuzawa-snow-link')).toBe(true);
    for (const legacy of ['akakura', 'ishiuchi-maruyama', 'gala-yuzawa', 'yuzawa-kogen']) {
      expect(idSet.has(legacy), `legacy id ${legacy} should be absent`).toBe(false);
    }
  });
});

describe('resortMetadata', () => {
  it('words French resorts as France and finds them without accents or apostrophes', () => {
    const french = catalogResorts.filter((r) => isFrenchRegion(r.regionName));
    expect(french.map((r) => r.id).sort()).toEqual([
      'alpe-dhuez',
      'chamonix',
      'grand-massif',
      'les-2-alpes',
      'paradiski',
      'portes-du-soleil',
      'serre-chevalier',
      'tignes-val-disere',
      'trois-vallees',
    ]);
    for (const r of french) {
      for (const locale of ['ja', 'en'] as const) {
        expect(getLocalizedResortSubtitle(r.regionName, undefined, locale)).not.toMatch(/Japan|日本/);
        expect((getResortShortName(r.id, locale) ?? RESORT_LOCALIZED_NAMES[r.id][locale]).length).toBeLessThanOrEqual(22);
      }
    }
    expect(getLocalizedResortSubtitle('長野縣', undefined, 'en')).toBe('Nagano, Japan');
    expect(searchKey("Tignes & Val d'Isère")).toContain(searchKey('val disere'));
    expect(searchKey('ガーラ')).not.toBe(searchKey('カーラ'));
  });

  it('provides localized ja and en names for all 90 catalog resorts', () => {
    for (const r of catalogResorts) {
      const entry = RESORT_LOCALIZED_NAMES[r.id];
      expect(entry, `missing RESORT_LOCALIZED_NAMES[${r.id}]`).toBeDefined();
      expect(entry.ja.trim().length).toBeGreaterThan(0);
      expect(entry.en.trim().length).toBeGreaterThan(0);
    }
  });

  it('validates all 22 backcountry IDs exist in catalog and localizes BC badge', () => {
    const catalogIds = new Set(catalogResorts.map((r) => r.id));
    expect(BACKCOUNTRY_RESORT_IDS.size).toBe(22);
    for (const bcId of BACKCOUNTRY_RESORT_IDS) {
      expect(catalogIds.has(bcId), `BC id ${bcId} missing in catalog`).toBe(true);
      expect(isBackcountryResort(bcId)).toBe(true);
    }
    expect(isBackcountryResort('niseko-united')).toBe(false);
    expect(getBackcountryBadgeLabel('zh-TW')).toContain('野雪');
    expect(getBackcountryBadgeLabel('ja')).toContain('野雪');
    expect(getBackcountryBadgeLabel('en')).toContain('Backcountry');
  });

  it('orders 21 regions strictly ascending and formats titles with unknown fallback', () => {
    expect(PREFECTURE_LIST).toHaveLength(21);
    const orders = PREFECTURE_LIST.map((p) => p.order);
    expect(orders).toEqual(Array.from({ length: 21 }, (_, i) => i));

    expect(comparePrefectures('北海道', '鳥取縣')).toBeLessThan(0);
    expect(comparePrefectures('長野縣', '北海道')).toBeGreaterThan(0);

    expect(formatPrefectureTitle('北海道', 'zh-TW')).toBe('北海道');
    expect(formatPrefectureTitle('長野縣', 'zh-TW')).toBe('長野縣 / 長野県');
    expect(formatPrefectureTitle('長野縣', 'ja')).toBe('長野県');
    expect(formatPrefectureTitle('長野縣', 'en')).toBe('Nagano');

    expect(getPrefectureDisplayName('新潟縣', 'en')).toBe('Niigata');
    expect(getPrefectureAreaGroup('青森縣', 'ja')).toBe('東北');
    expect(getPrefectureAreaGroup('青森縣', 'en')).toBe('Tohoku');

    // Unknown prefecture fallback
    expect(formatPrefectureTitle('未知縣', 'en')).toBe('未知縣');
    expect(getPrefectureAreaGroup('未知縣', 'en')).toBe('Other');
  });

  it('builds snow-forecast and windy URLs and returns single/multi weather targets', () => {
    expect(getWeatherForecasts('niseko-united')).toHaveLength(1);
    expect(getWeatherForecasts('naeba').length).toBeGreaterThanOrEqual(2);
    expect(getWeatherForecasts('yuzawa-snow-link')).toHaveLength(3);
    expect(getWeatherForecasts('myoko')).toHaveLength(3);
    expect(getWeatherForecasts('non-existent')).toEqual([]);

    expect(buildSnowForecastUrl('Niseko', 'top', 'en')).toBe(
      'https://www.snow-forecast.com/resorts/Niseko/6day/top',
    );
    expect(buildSnowForecastUrl('Happo-One', 'bot', 'ja')).toBe(
      'https://ja.snow-forecast.com/resorts/Happo-One/6day/bot',
    );
    expect(buildSnowForecastUrl('Niseko', 'mid', 'zh-TW')).toBe(
      'https://www.snow-forecast.com/resorts/Niseko/6day/mid',
    );

    expect(buildWindyUrl(42.867, 140.67, 11, 'wind')).toBe(
      'https://www.windy.com/42.8670/140.6700?wind,42.8670,140.6700,11',
    );
  });
});

describe('resortContentI18n', () => {
  it('localizes routes, exact & generic camera views, regions, and spots', () => {
    expect(
      getLocalizedRouteName('niseko-united', 'hirafu-holiday', '預設', 'ja'),
    ).toBe('比羅夫 ホリデーロングコース');
    expect(
      getLocalizedRouteName('niseko-united', 'hirafu-holiday', '預設', 'en'),
    ).toBe('Hirafu Holiday Long Run');
    expect(
      getLocalizedRouteName('unknown', 'missing', 'Fallback', 'en'),
    ).toBe('Fallback');

    expect(
      getLocalizedViewLabel('niseko-united', 'yotei-from-hirafu', '預設', 'en'),
    ).toBe('Mt. Yotei from Hirafu');
    expect(
      getLocalizedViewLabel('any', 'resort-from-valley', '預設', 'ja'),
    ).toBe('山麓から全エリアを望む');
    expect(
      getLocalizedViewLabel('any', 'side-panorama', '預設', 'en'),
    ).toBe('Side Panorama View');
    expect(
      getLocalizedViewLabel('any', 'peak-from-top', '從山頂遠眺苗場山', 'en'),
    ).toBe('Mt. Naeba from Summit');
    expect(
      getLocalizedViewLabel('any', 'peak-from-top', '從山頂遠眺未知山', 'ja'),
    ).toBe('山頂からの眺望');

    expect(getLocalizedRegionName('比羅夫', 'ja')).toBe('比羅夫');
    expect(getLocalizedRegionName('比羅夫', 'en')).toBe('Hirafu');
    expect(getLocalizedRegionName('Unknown Region', 'en')).toBe('Unknown Region');

    const spot = localizeSpot(
      {
        id: 'asahidake-summit',
        title: '旭岳山頂',
        body: '中文說明',
        resortName: '大雪山旭岳',
      },
      'en',
    );
    expect(spot.title).toBe('Mt. Asahidake (2,291 m) — Highest Peak in Hokkaido');
    expect(spot.resortName).toBe('大雪山旭岳');
  });
});

describe('locales and i18n helpers', () => {
  afterEach(() => {
    window.history.replaceState(null, '', '/');
  });

  it('maintains deep key parity and non-empty strings across zh-TW, ja, and en', () => {
    const zh = collectLeafEntries(MESSAGES['zh-TW']);
    const ja = collectLeafEntries(MESSAGES.ja);
    const en = collectLeafEntries(MESSAGES.en);

    const zhKeys = zh.map(([k]) => k).sort();
    expect(ja.map(([k]) => k).sort()).toEqual(zhKeys);
    expect(en.map(([k]) => k).sort()).toEqual(zhKeys);

    // Keys intentionally empty in English (no counter suffix after numbers)
    const allowedEmptyKeys = new Set(['en.resort3d.route.liftsUnit']);
    for (const [localeName, list] of [
      ['zh-TW', zh],
      ['ja', ja],
      ['en', en],
    ] as const) {
      for (const [key, val] of list) {
        const fqKey = `${localeName}.${key}`;
        expect(typeof val, `${fqKey} type`).toBe('string');
        if (!allowedEmptyKeys.has(fqKey)) {
          expect((val as string).trim().length, `${fqKey} non-empty`).toBeGreaterThan(0);
        }
      }
    }
  });

  it('detects initial locale in priority order: query > localStorage > navigator > zh-TW', () => {
    vi.spyOn(navigator, 'language', 'get').mockReturnValue('en-US');
    window.localStorage.setItem(LOCALE_STORAGE_KEY, 'ja');
    window.history.replaceState(null, '', '/?lang=zh-TW');
    expect(detectInitialLocale()).toBe('zh-TW');

    window.history.replaceState(null, '', '/');
    expect(detectInitialLocale()).toBe('ja');

    window.localStorage.clear();
    expect(detectInitialLocale()).toBe('en');

    vi.spyOn(navigator, 'language', 'get').mockReturnValue('fr-FR');
    expect(detectInitialLocale()).toBe('zh-TW');
  });

  it('formats template strings with locale-aware numbers and preserves missing keys', () => {
    expect(formatTemplate('Hello {{name}}, {{count}} resorts', { name: 'Che-An', count: 1234 }, 'en')).toBe(
      'Hello Che-An, 1,234 resorts',
    );
    expect(formatTemplate('Keep {{unknown}} intact', {})).toBe('Keep {{unknown}} intact');
  });
});

describe('pisteHelpers', () => {
  it('matches only valid OSM way/relation IDs with isValidOsmElementId', () => {
    expect(isValidOsmElementId('way/12345')).toBe(true);
    expect(isValidOsmElementId('relation/987')).toBe(true);
    expect(isValidOsmElementId('node/1')).toBe(false);
    expect(isValidOsmElementId('way/0')).toBe(false);
    expect(isValidOsmElementId('way/abc')).toBe(false);
  });

  it('selects localized feature names with fallback order via pickLocalizedPisteName', () => {
    const props = { name: 'Default', names: { 'zh-Hant': '繁中', ja: '日本語', en: 'English' } };
    expect(pickLocalizedPisteName(props, 'zh-TW')).toBe('繁中');
    expect(pickLocalizedPisteName(props, 'ja')).toBe('日本語');
    expect(pickLocalizedPisteName(props, 'en')).toBe('English');
    expect(pickLocalizedPisteName({ name: 'FallbackOnly', names: {} }, 'fr')).toBe('FallbackOnly');
  });

  it('merges piste maps, deduplicates features by id, and picks earliest fetchedAt via mergePisteMaps', () => {
    expect(mergePisteMaps([])).toBeNull();
    const merged = mergePisteMaps([
      {
        attribution: 'OSM',
        fetchedAt: '2026-02-02T00:00:00Z',
        areas: { type: 'FeatureCollection', features: [{ id: 'a1' }] },
        pistes: { type: 'FeatureCollection', features: [{ id: 'p1' }, { id: 'p2' }] },
        lifts: { type: 'FeatureCollection', features: [{ id: 'l1' }] },
      },
      {
        attribution: 'OSM2',
        fetchedAt: '2026-01-01T00:00:00Z',
        areas: { type: 'FeatureCollection', features: [{ id: 'a1' }, { id: 'a2' }] },
        pistes: { type: 'FeatureCollection', features: [{ id: 'p2' }, { id: 'p3' }] },
        lifts: { type: 'FeatureCollection', features: [{ id: 'l1' }] },
      },
    ]);
    expect(merged).not.toBeNull();
    expect(merged!.attribution).toBe('OSM');
    expect(merged!.fetchedAt).toBe('2026-01-01T00:00:00Z');
    expect(merged!.areas.features.map((f) => f.id)).toEqual(['a1', 'a2']);
    expect(merged!.pistes.features.map((f) => f.id)).toEqual(['p1', 'p2', 'p3']);
    expect(merged!.lifts.features.map((f) => f.id)).toEqual(['l1']);
  });

  it('every resort in resortsCatalog loads piste JSONs with both road and skitour (hiking trail) layers', () => {
    const pistesDir = path.resolve(process.cwd(), 'public/pistes');
    for (const resort of catalogResorts) {
      const slugs = resort.props.slugs ?? [];
      expect(slugs.length, `${resort.id} should have at least one piste slug`).toBeGreaterThan(0);

      let roadCount = 0;
      let skitourCount = 0;
      for (const slug of slugs) {
        const filePath = path.join(pistesDir, `${slug}.json`);
        expect(fs.existsSync(filePath), `${resort.id} missing piste file ${slug}.json`).toBe(true);
        const data = JSON.parse(fs.readFileSync(filePath, 'utf-8')) as {
          pistes?: { features?: Array<{ properties?: { pisteType?: string } }> };
        };
        for (const feat of data.pistes?.features ?? []) {
          const pt = feat.properties?.pisteType;
          if (pt === 'road') roadCount++;
          else if (pt === 'skitour') skitourCount++;
        }
      }
      expect(roadCount, `${resort.id} (${slugs.join(',')}) missing road layer features`).toBeGreaterThan(0);
      expect(skitourCount, `${resort.id} (${slugs.join(',')}) missing skitour/hiking trail features`).toBeGreaterThan(0);
    }
  });
});
