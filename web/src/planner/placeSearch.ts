import { JAPAN_PEAKS_INDEX, type MountainPoi, type MountainPoiKind } from '../data/japanPeaksIndex.ts';
import resortLocationsRaw from '../data/resortLocations.json';
import { getLocalizedResortName, RESORT_LOCALIZED_NAMES } from '../data/resortMetadata.ts';
import type { ResortLocationMeta } from '../types/route.ts';
import type { SupportedLocale } from '../ui/locales.ts';

const resortLocations = resortLocationsRaw as Record<string, ResortLocationMeta>;

export interface PlaceSearchResult {
  id: string;
  source: 'resort' | 'peak' | 'nominatim';
  kind: 'resort' | MountainPoiKind | 'place';
  name: string;
  subtitle?: string;
  lat: number;
  lon: number;
  elevation?: number;
  resortId?: string;
}

interface NominatimItem {
  place_id: number;
  lat: string;
  lon: string;
  display_name: string;
  name?: string;
  type?: string;
  class?: string;
}

interface OverpassElement {
  type: string;
  id: number;
  lat?: number;
  lon?: number;
  tags?: Record<string, string>;
}

const MAX_OVERPASS_CACHE = 48;
const overpassCache = new Map<string, MountainPoi[]>();

function setOverpassCache(key: string, value: MountainPoi[]): void {
  if (overpassCache.has(key)) overpassCache.delete(key);
  overpassCache.set(key, value);
  while (overpassCache.size > MAX_OVERPASS_CACHE) {
    const oldest = overpassCache.keys().next().value;
    if (oldest === undefined) break;
    overpassCache.delete(oldest);
  }
}

export function searchLocalPlaces(
  query: string,
  locale: SupportedLocale,
  resorts: ReadonlyArray<{ id: string; name: string; regionName: string }>,
): PlaceSearchResult[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];

  const results: PlaceSearchResult[] = [];

  for (const r of resorts) {
    const loc = resortLocations[r.id];
    if (!loc) continue;
    const alt = RESORT_LOCALIZED_NAMES[r.id];
    const hay = [r.id, r.name, alt?.ja ?? '', alt?.en ?? '', r.regionName]
      .join(' ')
      .toLowerCase();
    if (hay.includes(q)) {
      results.push({
        id: `resort-${r.id}`,
        source: 'resort',
        kind: 'resort',
        name: getLocalizedResortName(r.id, r.name, locale),
        subtitle: r.regionName,
        lat: loc.lat,
        lon: loc.lon,
        elevation: loc.topEle,
        resortId: r.id,
      });
    }
  }

  for (const p of JAPAN_PEAKS_INDEX) {
    const hay = [p.name['zh-TW'], p.name.ja, p.name.en, p.prefecture ?? '']
      .join(' ')
      .toLowerCase();
    if (hay.includes(q)) {
      results.push({
        id: p.id,
        source: 'peak',
        kind: p.kind,
        name: p.name[locale === 'fr' ? 'en' : locale],
        subtitle: [p.prefecture, p.elevation ? `${p.elevation} m` : null]
          .filter(Boolean)
          .join(' · '),
        lat: p.lat,
        lon: p.lon,
        elevation: p.elevation,
      });
    }
  }

  return results.slice(0, 12);
}

export async function searchPlacesWithNominatim(
  query: string,
  locale: SupportedLocale,
  resorts: ReadonlyArray<{ id: string; name: string; regionName: string }>,
  signal?: AbortSignal,
): Promise<PlaceSearchResult[]> {
  const local = searchLocalPlaces(query, locale, resorts);
  const trimmed = query.trim();
  if (trimmed.length < 2) return local;

  const acceptLang = locale === 'ja' ? 'ja' : locale === 'en' ? 'en' : locale === 'fr' ? 'fr,en' : 'zh-TW,ja,en';
  const url =
    `https://nominatim.openstreetmap.org/search?` +
    new URLSearchParams({
      q: trimmed,
      countrycodes: 'jp',
      format: 'json',
      limit: '8',
    }).toString();

  try {
    const res = await fetch(url, {
      headers: {
        'Accept-Language': acceptLang,
      },
      signal,
    });
    if (!res.ok) return local;
    const data = (await res.json()) as NominatimItem[];
    const remote: PlaceSearchResult[] = data
      .map((item): PlaceSearchResult | null => {
        const lat = Number(item.lat);
        const lon = Number(item.lon);
        if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
        const primary = item.name?.trim() || item.display_name.split(',')[0].trim();
        const sub = item.display_name.split(',').slice(1, 4).join(', ').trim();
        return {
          id: `nom-${item.place_id}`,
          source: 'nominatim',
          kind: item.type === 'peak' ? 'peak' : 'place',
          name: primary,
          subtitle: sub || undefined,
          lat,
          lon,
        };
      })
      .filter((x): x is PlaceSearchResult => x !== null);

    // Deduplicate near-identical coordinates already present in local results
    const filteredRemote = remote.filter(
      (rem) =>
        !local.some(
          (loc) => Math.abs(loc.lat - rem.lat) < 0.004 && Math.abs(loc.lon - rem.lon) < 0.004,
        ),
    );
    return [...local, ...filteredRemote].slice(0, 16);
  } catch (err) {
    if (signal?.aborted) throw err;
    return local;
  }
}

/**
 * Load mountain POIs (peaks, alpine huts, trailheads, guideposts, mountain passes)
 * inside the current map viewport from OSM Overpass API.
 */
export async function fetchOverpassMountainPois(
  bounds: { south: number; west: number; north: number; east: number },
  signal?: AbortSignal,
): Promise<MountainPoi[]> {
  // Clamp bbox span to prevent oversized Overpass queries
  const maxSpan = 0.6;
  const centerLat = (bounds.south + bounds.north) / 2;
  const centerLon = (bounds.west + bounds.east) / 2;
  const halfLat = Math.min(maxSpan / 2, (bounds.north - bounds.south) / 2);
  const halfLon = Math.min(maxSpan / 2, (bounds.east - bounds.west) / 2);

  const s = (centerLat - halfLat).toFixed(3);
  const w = (centerLon - halfLon).toFixed(3);
  const n = (centerLat + halfLat).toFixed(3);
  const e = (centerLon + halfLon).toFixed(3);
  const cacheKey = `${s},${w},${n},${e}`;

  const cached = overpassCache.get(cacheKey);
  if (cached) return cached;

  const ql =
    `[out:json][timeout:18];` +
    `(` +
    `node["natural"="peak"](${s},${w},${n},${e});` +
    `node["tourism"="alpine_hut"](${s},${w},${n},${e});` +
    `node["highway"="trailhead"](${s},${w},${n},${e});` +
    `node["mountain_pass"="yes"](${s},${w},${n},${e});` +
    `node["information"="guidepost"]["name"](${s},${w},${n},${e});` +
    `);out 120;`;

  const res = await fetch('https://overpass-api.de/api/interpreter', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
    body: `data=${encodeURIComponent(ql)}`,
    signal,
  });
  if (!res.ok) {
    throw new Error(`Overpass HTTP ${res.status}`);
  }
  const json = (await res.json()) as { elements?: OverpassElement[] };
  const elements = json.elements ?? [];

  const pois: MountainPoi[] = [];
  for (const el of elements) {
    if (typeof el.lat !== 'number' || typeof el.lon !== 'number') continue;
    const tags = el.tags ?? {};
    const nameJa = tags['name:ja'] || tags.name;
    const nameZh = tags['name:zh-Hant'] || tags['name:zh'] || nameJa;
    const nameEn = tags['name:en'] || nameJa;
    if (!nameJa && !nameEn) continue;

    let kind: MountainPoiKind = 'peak';
    if (tags.tourism === 'alpine_hut') kind = 'hut';
    else if (tags.highway === 'trailhead' || tags.information === 'guidepost') kind = 'trailhead';
    else if (tags.mountain_pass === 'yes') kind = 'pass';

    const rawEle = tags.ele ? Number(tags.ele) : NaN;
    pois.push({
      id: `osm-${el.type}-${el.id}`,
      kind,
      lat: el.lat,
      lon: el.lon,
      elevation: Number.isFinite(rawEle) ? Math.round(rawEle) : undefined,
      name: {
        'zh-TW': nameZh || nameEn || 'POI',
        ja: nameJa || nameEn || 'POI',
        en: nameEn || nameJa || 'POI',
      },
    });
  }

  setOverpassCache(cacheKey, pois);
  return pois;
}
