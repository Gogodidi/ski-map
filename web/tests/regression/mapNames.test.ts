import { describe, expect, it } from 'vitest';
import catalog from '../../src/data/resortsCatalog.json';
import { buildMapNames, loadMapPlaces, toMapName, type MapPlace } from '../../src/data/mapPlaces.ts';
import {
  estimateLabelWidth,
  fitName,
  isBehindTerrain,
  nameMaxDistance,
  namePriority,
  placeLabels,
} from '../../src/scene/mapNames.ts';

const box = (sx: number, priority: number, isName = true) => ({
  sx,
  sy: 100,
  width: 80,
  height: 24,
  priority,
  isName,
});

describe('map place data', () => {
  it('names the villages, neighbouring resorts and peaks around Les Arcs and La Plagne', async () => {
    const places = await loadMapPlaces('paradiski');
    const named = (kind: string) => places.filter((p) => p.kind === kind).map((p) => p.name);
    expect(named('village')).toEqual(
      expect.arrayContaining(['Arc 1600', 'Arc 1800', 'Arc 1950', 'Arc 2000', 'Plagne Centre', 'Belle Plagne', 'Montchavin']),
    );
    expect(named('resort')).toEqual(expect.arrayContaining(['Tignes', "Val d'Isère", 'Courchevel', 'La Rosière']));
    expect(named('peak')).toContain('Roche de Mio');
    expect(named('hut')).toContain('Refuge du Mont Pourri');
    expect(named('lift')).toContain('Vanoise Express 1');
  });

  it('covers every resort with valid, unrepeated names close to it', async () => {
    for (const { id } of catalog.resorts) {
      const places = await loadMapPlaces(id);
      expect(places.length, id).toBeGreaterThan(3);
      expect(new Set(places.map((p) => p.name)).size, id).toBe(places.length);
      const lats = places.map((p) => p.lat);
      expect(Math.max(...lats) - Math.min(...lats), id).toBeLessThan(0.7);
      for (const p of places) expect(nameMaxDistance(p.kind, p.rank), `${id} ${p.name}`).toBeGreaterThan(0);
    }
  });

  it('returns no names for an unknown resort', async () => {
    expect(await loadMapPlaces('nowhere')).toEqual([]);
  });

  it('labels a place in the language of the app', () => {
    const place: MapPlace = { kind: 'peak', rank: 2, lat: 0, lon: 0, name: '唐松岳', en: 'Mt. Karamatsu', ele: 2696 };
    expect(toMapName(place, 'ja').label).toBe('唐松岳 2696m');
    expect(toMapName(place, 'zh-TW').label).toBe('唐松岳 2696m');
    expect(toMapName(place, 'en').label).toBe('Mt. Karamatsu 2696m');
    expect(toMapName({ ...place, zh: '唐松山' }, 'zh-TW').label).toBe('唐松山 2696m');
  });

  const regionsOf = (id: string) =>
    (catalog.resorts.find((r) => r.id === id)!.props.regions ?? []) as unknown as Array<{
      name: string;
      label: [number, number];
    }>;

  it('names every Les Arcs and La Plagne village once and keeps areas without a village', async () => {
    const labels = buildMapNames(await loadMapPlaces('paradiski'), regionsOf('paradiski'), 'zh-TW').map((n) => n.label);
    for (const name of ['Arc 1600', 'Arc 1800', 'Arc 1950', 'Arc 2000', 'Plagne Centre', 'Villaroger', 'Bellecôte 冰川']) {
      expect(labels.filter((l) => l === name), name).toHaveLength(1);
    }
    expect(labels).not.toContain('Plagne Centre / Aime 2000');
  });

  it('does not repeat a Niseko area as its station', async () => {
    const names = buildMapNames(await loadMapPlaces('niseko-united'), regionsOf('niseko-united'), 'zh-TW');
    expect(names.filter((n) => n.label === '比羅夫').map((n) => n.kind)).toEqual(['village']);
  });
});

describe('name layout', () => {
  it('keeps the more important of two overlapping labels', () => {
    const minor = box(100, 30);
    const major = box(130, 98);
    const apart = box(400, 10);
    expect([...placeLabels([minor, major, apart], 10)]).toEqual([major, apart]);
  });

  it('limits names but never route marks or pins', () => {
    const names = [0, 1, 2, 3].map((i) => box(i * 200, 50 - i));
    const pin = box(1000, 20, false);
    const kept = placeLabels([...names, pin], 2);
    expect(kept).toEqual(new Set([names[0], names[1], pin]));
  });

  it('ranks main villages above peaks and small hamlets', () => {
    expect(namePriority('village', 1)).toBeGreaterThan(namePriority('peak', 1));
    expect(namePriority('peak', 2)).toBeGreaterThan(namePriority('village', 3));
  });

  it('reserves more width for Chinese and Japanese than for Latin letters', () => {
    expect(estimateLabelWidth('羊蹄山', 12, 20)).toBe(56);
    expect(estimateLabelWidth('abc', 12, 20)).toBeLessThan(56);
  });
});

describe('names behind a ridge', () => {
  const ridge = (x: number) => (Math.abs(x - 2000) < 400 ? 1500 : 0);
  const place = { x: 4000, y: 50, z: 0 };

  it('hides a place on the far side', () => {
    expect(isBehindTerrain({ x: 0, y: 800, z: 0 }, place, ridge)).toBe(true);
  });

  it('shows it from above the ridge and when nothing is in between', () => {
    expect(isBehindTerrain({ x: 0, y: 6000, z: 0 }, place, ridge)).toBe(false);
    expect(isBehindTerrain({ x: 0, y: 800, z: 0 }, place, () => 0)).toBe(false);
  });

  it('does not let the slope under a place hide it', () => {
    expect(isBehindTerrain({ x: 0, y: 800, z: 0 }, place, (x) => (x > 3800 ? 90 : 0))).toBe(false);
  });
});

describe('names and the buttons over the map', () => {
  const view = { left: 0, top: 0, right: 390, bottom: 640 };
  const keys = { left: 322, top: 150, right: 378, bottom: 480 };
  const back = { left: 8, top: 50, right: 110, bottom: 98 };
  const fit = (sx: number, sy: number, isArea = false) => fitName({ sx, sy }, 100, isArea, view, [keys, back]);

  it('leaves a clear name where it is', () => {
    expect(fit(200, 300)).toEqual({ sx: 200, sy: 300 });
    expect(fit(330, 560)).toEqual({ sx: 330, sy: 560 });
  });

  it('hides a place whose name a button or an edge would cover', () => {
    expect(fit(300, 300)).toBeNull();
    expect(fit(120, 70)).toBeNull();
    expect(fit(30, 300)).toBeNull();
    expect(fit(200, 635)).toBeNull();
    expect(fitName({ sx: 200, sy: 20 }, 100, false, view, [{ left: 0, top: 0, right: 390, bottom: 47 }])).toBeNull();
  });

  it('slides the name of a resort clear of the buttons and edges', () => {
    expect(fit(340, 300, true)).toEqual({ sx: 272, sy: 300 });
    expect(fit(60, 70, true)).toEqual({ sx: 160, sy: 70 });
    expect(fit(10, 300, true)).toEqual({ sx: 50, sy: 300 });
  });
});
