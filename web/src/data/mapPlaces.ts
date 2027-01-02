import type { SupportedLocale } from '../ui/locales.ts';

export type MapPlaceKind = 'village' | 'resort' | 'peak' | 'pass' | 'hut' | 'station' | 'lift';

/** One entry of mapPlaces.json, built by scripts/build_map_places.py from OpenStreetMap. */
export interface MapPlace {
  kind: MapPlaceKind;
  /** 1 shows from far away, 3 only close up. */
  rank: number;
  lat: number;
  lon: number;
  name: string;
  zh?: string;
  en?: string;
  ele?: number;
}

export interface MapName {
  kind: MapPlaceKind;
  rank: number;
  lat: number;
  lon: number;
  label: string;
}

/** The file ships with the app, so names also work offline. A failed load leaves the map unnamed. */
export async function loadMapPlaces(resortId: string): Promise<MapPlace[]> {
  try {
    const all = (await import('./mapPlaces.json')).default as unknown as Record<string, MapPlace[]>;
    return all[resortId] ?? [];
  } catch {
    return [];
  }
}

export function toMapName(place: MapPlace, locale: SupportedLocale): MapName {
  const { kind, rank, lat, lon, ele } = place;
  const name = (locale === 'en' || locale === 'fr' ? place.en : locale === 'ja' ? undefined : place.zh) ?? place.name;
  return { kind, rank, lat, lon, label: ele ? `${name} ${ele}m` : name };
}

const SAME_SPOT_M = 900;

/** True when a main village already names this spot, so a region label there would repeat it. */
function isNamedByVillage(places: readonly MapPlace[], lat: number, lon: number): boolean {
  const metresPerLon = 111320 * Math.cos((lat * Math.PI) / 180);
  return places.some(
    (p) =>
      p.kind === 'village' &&
      p.rank === 1 &&
      Math.hypot((p.lat - lat) * 110574, (p.lon - lon) * metresPerLon) < SAME_SPOT_M,
  );
}

/** Everything to name on a resort's map: its own areas, then the places around it, each once. */
export function buildMapNames(
  places: readonly MapPlace[],
  regions: ReadonlyArray<{ name: string; label: readonly [number, number] }>,
  locale: SupportedLocale,
): MapName[] {
  const areas = (regions.length > 1 ? regions : []).filter(
    (region) => !isNamedByVillage(places, region.label[0], region.label[1]),
  );
  // A station or hamlet often shares the name of an area that is drawn already
  const drawn = new Set(areas.map((area) => area.name));
  return [
    ...areas.map(({ name, label }) => ({
      kind: 'village' as const,
      rank: 1,
      lat: label[0],
      lon: label[1],
      label: name,
    })),
    ...places.map((place) => toMapName(place, locale)).filter((name) => !drawn.has(name.label)),
  ];
}
