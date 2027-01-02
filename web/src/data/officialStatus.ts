import { JAPAN_PAGES, LINK_ONLY_PAGES } from './japanStatusPages.ts';

export interface OfficialStatusPage {
  id: string;
  name: string;
  url: string;
}

const PARADISKI: OfficialStatusPage[] = [
  {
    id: 'les-arcs',
    name: 'Les Arcs',
    url: 'https://www.lesarcs.com/en/practical-guide-les-arcs/ski-resorts-and-ski-lifts',
  },
  { id: 'la-plagne', name: 'La Plagne', url: 'https://en.la-plagne.com/discover/ski-area/piste-map' },
];

/** Resorts whose websites our server reads. */
export const hasConditions = (resortId: string | undefined): boolean =>
  resortId === 'paradiski' || (resortId !== undefined && Object.hasOwn(JAPAN_PAGES, resortId));

/** Which website speaks for this place in Paradiski. The Ponturin valley lies between the two ski areas. */
export function sourceIdAt(lat: number, lon: number): string {
  return lat > 45.53 && lon > 6.75 ? 'les-arcs' : 'la-plagne';
}

/** The resorts' own pages on what is open today, or only the one that covers a place. They work even when our copy fails. */
export function officialStatusPages(
  resortId: string | undefined,
  at?: { lat: number; lon: number },
): OfficialStatusPage[] {
  if (resortId === undefined) return [];
  if (resortId === 'paradiski') return at ? PARADISKI.filter((page) => page.id === sourceIdAt(at.lat, at.lon)) : PARADISKI;
  if (Object.hasOwn(JAPAN_PAGES, resortId)) return JAPAN_PAGES[resortId];
  return Object.hasOwn(LINK_ONLY_PAGES, resortId) ? LINK_ONLY_PAGES[resortId] : [];
}
