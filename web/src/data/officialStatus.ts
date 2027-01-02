import { hasConditions, sourceIdAt } from './resortConditions.ts';

export interface OfficialStatusPage {
  id: string;
  name: string;
  url: string;
}

const PAGES: OfficialStatusPage[] = [
  {
    id: 'les-arcs',
    name: 'Les Arcs',
    url: 'https://www.lesarcs.com/en/practical-guide-les-arcs/ski-resorts-and-ski-lifts',
  },
  { id: 'la-plagne', name: 'La Plagne', url: 'https://en.la-plagne.com/discover/ski-area/piste-map' },
];

/** The resorts' own pages on what is open today, or only the one that covers a place. They work even when our copy fails. */
export function officialStatusPages(
  resortId: string | undefined,
  at?: { lat: number; lon: number },
): OfficialStatusPage[] {
  if (!hasConditions(resortId)) return [];
  return at ? PAGES.filter((page) => page.id === sourceIdAt(at.lat, at.lon)) : PAGES;
}
