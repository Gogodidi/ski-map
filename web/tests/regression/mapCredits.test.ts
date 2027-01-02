import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CREDITS_MS, mapCreditsLine } from '../../src/scene/mapCredits.ts';
import { MESSAGES } from '../../src/ui/locales.ts';

describe('map data credit', () => {
  it('names OpenStreetMap and IGN when the Paradiski map opens, and skips public domain data', () => {
    const { attribution } = JSON.parse(readFileSync('public/packs/paradiski/manifest.json', 'utf8'));
    const { osm, ign, wikidata } = MESSAGES.en.resort3d.credits;
    const strings = { 'credit.osm': osm, 'credit.ign': ign, 'credit.wikidata': wikidata };
    expect(mapCreditsLine(attribution, strings)).toBe(`${osm} · ${ign}`);
  });

  it('credits OpenStreetMap even when a map lists no sources', () => {
    expect(mapCreditsLine(undefined, {})).toBe('© OpenStreetMap contributors');
  });

  it('stays for the five seconds OpenStreetMap asks for', () => {
    expect(CREDITS_MS).toBeGreaterThanOrEqual(5000);
  });
});
