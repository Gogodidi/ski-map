import type { ResortPoi } from '../ui/resort/view/resortViewTypes.ts';

/** One row of lodging.json, built by scripts/build_lodging.py from Overture Maps places. */
type LodgingRow = [id: string, type: string, lat: number, lon: number, name: string, website?: string];

/** Places to stay that the resort pack does not have. They ship with the app, so they work offline. */
export async function loadExtraLodging(resortId: string): Promise<ResortPoi[]> {
  try {
    const all = (await import('./lodging.json')).default as unknown as Record<string, LodgingRow[]>;
    return (all[resortId] ?? []).map(([id, type, lat, lon, name, website]) => ({
      id,
      kind: 'lodging' as const,
      type,
      lat,
      lon,
      name: { ja: name },
      website,
    }));
  } catch {
    return [];
  }
}
