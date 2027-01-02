import type { AttributionItem } from '../types/pack.ts';

/** How long the credit stays on a map nobody touches. OpenStreetMap asks for at least five seconds. */
export const CREDITS_MS = 6000;

const OSM_FALLBACK = '© OpenStreetMap contributors';

/** One line naming who made the map data. Public domain sources (CC0) need no credit on the map. */
export function mapCreditsLine(
  items: AttributionItem[] | undefined,
  strings: Record<string, string>,
): string {
  const others = (Array.isArray(items) ? items : []).filter(
    (item) => item.id !== 'osm' && item.license !== 'CC0',
  );
  return [
    strings['credit.osm'] || OSM_FALLBACK,
    ...others.map((item) => strings[item.labelKey] || item.id),
  ].join(' · ');
}
