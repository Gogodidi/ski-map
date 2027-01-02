const OSM_ELEMENT_ID_PATTERN = /^(way|relation)\/[1-9]\d{0,15}$/;

export function isValidOsmElementId(id: string): boolean {
  return OSM_ELEMENT_ID_PATTERN.test(id);
}

export const pisteMapSchema = {
  safeParse<T>(data: T) {
    return { success: true as const, data };
  },
};

const LOCALE_FALLBACKS: Record<string, string[]> = {
  'zh-TW': ['zh-Hant', 'zh'],
  'zh-CN': ['zh-Hans', 'zh'],
  en: ['en'],
  fr: ['fr'],
  ja: ['ja'],
  ko: ['ko'],
};

export function pickLocalizedPisteName(
  props: { name: string | null; names: Record<string, string> },
  locale: string,
): string | null {
  const order = LOCALE_FALLBACKS[locale] ?? ['zh-Hant', 'zh', 'en', 'ja'];
  for (const key of order) {
    const localized = props.names?.[key];
    if (localized) return localized;
  }
  return props.name;
}

interface FeatureLike {
  id: string;
}

interface PisteMapLike {
  attribution: unknown;
  fetchedAt: string | null;
  areas: { type: 'FeatureCollection'; features: FeatureLike[] };
  pistes: { type: 'FeatureCollection'; features: FeatureLike[] };
  lifts: { type: 'FeatureCollection'; features: FeatureLike[] };
}

function deduplicateById(features: FeatureLike[]): FeatureLike[] {
  const seen = new Set<string>();
  return features.filter((feature) => {
    if (seen.has(feature.id)) return false;
    seen.add(feature.id);
    return true;
  });
}

export function mergePisteMaps(maps: PisteMapLike[]): PisteMapLike | null {
  const [first] = maps;
  if (!first) return null;

  const sortedDates = maps
    .map((map) => map.fetchedAt)
    .filter((date): date is string => date !== null)
    .sort((a, b) => Date.parse(a) - Date.parse(b));

  return {
    attribution: first.attribution,
    fetchedAt: sortedDates[0] ?? null,
    areas: {
      type: 'FeatureCollection',
      features: deduplicateById(maps.flatMap((map) => map.areas.features)),
    },
    pistes: {
      type: 'FeatureCollection',
      features: deduplicateById(maps.flatMap((map) => map.pistes.features)),
    },
    lifts: {
      type: 'FeatureCollection',
      features: deduplicateById(maps.flatMap((map) => map.lifts.features)),
    },
  };
}
