import { describe, expect, it, vi } from 'vitest';
import { exportRouteToGpx, parseGpxToRoute } from '../../src/planner/gpx.ts';
import { computeMultiDaySchedule } from '../../src/planner/routeMath.ts';
import {
  clearDraftRoute,
  deleteRouteFromLibrary,
  listSavedRoutes,
  loadDraftRoute,
  loadOrsApiKey,
  sanitizeRouteLegs,
  saveDraftRoute,
  saveOrsApiKey,
  saveRouteToLibrary,
} from '../../src/planner/routeStorage.ts';
import type { SavedRoute } from '../../src/types/route.ts';

function sampleRoute(id = 'r1', title = 'Mt. Yotei <North> & "East"'): SavedRoute {
  return {
    version: 1,
    id,
    title,
    notes: 'Bring microspikes & headlamp',
    routePreference: 'mountain',
    activityType: 'hike',
    pacePct: 120,
    dayConfigs: [
      { date: '2026-07-10', startTime: '06:00' },
      { date: '2026-07-11', startTime: '05:30' },
    ],
    waypoints: [
      { id: 'w1', lat: 42.82, lon: 140.80, ele: 400, name: 'Trailhead', note: 'Water & map', isOvernight: false, restMinutes: 0, routingModeToHere: 'trail' },
      { id: 'w2', lat: 42.827, lon: 140.81, ele: 1250, name: 'Hut', isOvernight: true, restMinutes: 0, routingModeToHere: 'trail' },
      { id: 'w3', lat: 42.832, lon: 140.815, ele: 1898, name: 'Summit', isOvernight: false, restMinutes: 0, routingModeToHere: 'trail' },
    ],
    legs: [
      {
        id: 'l1',
        fromId: 'w1',
        toId: 'w2',
        mode: 'trail',
        points: [
          { lat: 42.82, lon: 140.8, ele: 400 },
          { lat: 42.827, lon: 140.81, ele: 1250 },
        ],
        distance3dM: 1400,
        ascentM: 850,
        descentM: 0,
        baseDurationSec: 5400,
      },
      {
        id: 'l2',
        fromId: 'w2',
        toId: 'w3',
        mode: 'trail',
        points: [
          { lat: 42.827, lon: 140.81, ele: 1250 },
          { lat: 42.832, lon: 140.815, ele: 1898 },
        ],
        distance3dM: 950,
        ascentM: 648,
        descentM: 0,
        baseDurationSec: 3600,
      },
    ],
    createdAt: 1000,
    updatedAt: 2000,
  };
}

describe('gpx export and parse', () => {
  it('round-trips escaped titles/notes, activityType, pacePct, overnight flag, and multi-day trksegs', () => {
    const route = sampleRoute();
    const days = computeMultiDaySchedule(route.waypoints, route.legs, route.pacePct, route.dayConfigs);
    const xml = exportRouteToGpx(route, days);
    expect(xml).toContain('&lt;North&gt;');
    expect(xml).toContain('&amp;');
    expect(xml).toContain('<sym>Campground</sym>');
    expect(xml.match(/<trkseg>/g)?.length).toBe(2);

    const parsed = parseGpxToRoute(xml);
    expect(parsed.title).toBe(route.title);
    expect(parsed.notes).toBe('Bring microspikes & headlamp');
    expect(parsed.routePreference).toBe('mountain');
    expect(parsed.activityType).toBe('hike');
    expect(parsed.pacePct).toBe(120);
    expect(parsed.waypoints).toHaveLength(3);
    expect(parsed.waypoints[0].note).toBe('Water & map');
    expect(parsed.waypoints[1].isOvernight).toBe(true);
    expect(parsed.legs).toHaveLength(2);
  });

  it('parses wpt-only, trkpt-only, and rtept-only GPX files and normalizes invalid pacePct', () => {
    const wptOnly = `<?xml version="1.0"?><gpx version="1.1">
      <metadata><extensions><pacePct>999</pacePct><activityType>ski</activityType></extensions></metadata>
      <wpt lat="42.86" lon="140.67"><ele>1000</ele><name>A</name></wpt>
      <wpt lat="42.85" lon="140.68"><ele>600</ele><name>B</name></wpt>
    </gpx>`;
    const p1 = parseGpxToRoute(wptOnly);
    expect(p1.activityType).toBe('ski');
    expect(p1.pacePct).toBe(100);
    expect(p1.waypoints).toHaveLength(2);
    expect(p1.legs).toHaveLength(1);

    const trkOnly = `<?xml version="1.0"?><gpx version="1.1"><trk><name>T</name><trkseg>
      <trkpt lat="42.86" lon="140.67"><ele>900</ele></trkpt>
      <trkpt lat="NaN" lon="140.67"><ele>900</ele></trkpt>
      <trkpt lat="95" lon="140.67"><ele>900</ele></trkpt>
      <trkpt lat="42.86" lon="200"><ele>900</ele></trkpt>
      <trkpt lat="42.85" lon="140.68"><ele>700</ele></trkpt>
    </trkseg></trk></gpx>`;
    const p2 = parseGpxToRoute(trkOnly);
    expect(p2.title).toBe('T');
    expect(p2.waypoints).toHaveLength(2);
    expect(p2.legs[0].points).toHaveLength(2);

    const rteOnly = `<?xml version="1.0"?><gpx version="1.1"><rte>
      <rtept lat="36.7" lon="137.8"><ele>1400</ele></rtept>
      <rtept lat="36.71" lon="137.81"><ele>1600</ele></rtept>
    </rte></gpx>`;
    const p3 = parseGpxToRoute(rteOnly);
    expect(p3.waypoints).toHaveLength(2);
    expect(p3.legs[0].points).toHaveLength(2);
  });

  it('throws on malformed XML or GPX without valid points', () => {
    expect(() => parseGpxToRoute('<gpx><unclosed')).toThrow(/Invalid GPX XML/);
    expect(() => parseGpxToRoute('<?xml version="1.0"?><gpx version="1.1"></gpx>')).toThrow(
      /GPX contains no points/,
    );
  });
});

describe('routeStorage', () => {
  it('sanitizes leg array length to match max(0, waypoints.length - 1)', () => {
    const r = sampleRoute();
    const missingLegs = sanitizeRouteLegs({ ...r, legs: [] });
    expect(missingLegs.legs).toHaveLength(2);
    expect(missingLegs.legs[0].points).toEqual([]);

    const extraLegs = sanitizeRouteLegs({
      ...r,
      waypoints: [r.waypoints[0]],
    });
    expect(extraLegs.legs).toHaveLength(0);
  });

  it('persists drafts, library entries (sorted, no dupes), and handles corrupt JSON', () => {
    expect(loadDraftRoute()).toBeNull();
    window.localStorage.setItem('ski3d.plannerDraft.v1', '{bad json');
    expect(loadDraftRoute()).toBeNull();

    const r1 = sampleRoute('id-1', 'Route 1');
    saveDraftRoute(r1);
    expect(loadDraftRoute()?.id).toBe('id-1');
    expect(loadDraftRoute()?.routePreference).toBe('mountain');
    expect(loadDraftRoute()?.notes).toBe('Bring microspikes & headlamp');
    clearDraftRoute();
    expect(loadDraftRoute()).toBeNull();

    const list1 = saveRouteToLibrary(r1);
    expect(list1).toHaveLength(1);
    const nowSpy = vi.spyOn(Date, 'now');
    nowSpy.mockReturnValue(5000);
    saveRouteToLibrary(sampleRoute('id-2', 'Route 2'));
    nowSpy.mockReturnValue(6000);
    const updated = saveRouteToLibrary({ ...r1, title: 'Route 1 Updated' });
    expect(updated).toHaveLength(2);
    expect(updated[0].id).toBe('id-1');
    expect(updated[0].title).toBe('Route 1 Updated');
    expect(listSavedRoutes()[0].id).toBe('id-1');
    expect(listSavedRoutes()[0].title).toBe('Route 1 Updated');
    nowSpy.mockRestore();

    deleteRouteFromLibrary('id-1');
    expect(listSavedRoutes().map((x) => x.id)).toEqual(['id-2']);
  });

  it('trims and clears ORS API key', () => {
    expect(loadOrsApiKey()).toBe('');
    saveOrsApiKey('  my-key-123  ');
    expect(loadOrsApiKey()).toBe('my-key-123');
    saveOrsApiKey('   ');
    expect(loadOrsApiKey()).toBe('');
  });
});
