import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { densityHeatToHex, type ThreeHeatmapRenderPayload } from '../../src/engine/threeHeatmapOverlay.ts';
import {
  buildDemoSeasonActivitiesForResort,
  buildSeasonActivityRecord,
  clearSeasonActivities,
  computeHeatmapGrid,
  computeRunBagging,
  computeSeasonSummary,
  detectResortIdFromPoints,
  getSeasonKeyFromDate,
  parseTrackXmlFile,
  type ResortPisteGeometry,
} from '../../src/planner/seasonRecap.ts';
import { MESSAGES } from '../../src/ui/locales.ts';
import {
  SeasonHeatmapLegend,
  SeasonHeatmapPanel,
  useSeasonHeatmap,
  type SeasonHeatmapViewerLike,
} from '../../src/ui/resort/SeasonHeatmapPanel.tsx';

function makeDownhillGpx(name: string, dateIso: string, startLat: number, startLon: number, laps = 1): string {
  const trkpts: string[] = [];
  let t = Date.parse(`${dateIso}T01:00:00Z`);
  for (let lap = 0; lap < laps; lap++) {
    for (let i = 0; i < 20; i++) {
      const lat = startLat - i * 0.00045;
      const lon = startLon + i * 0.00025;
      const ele = 1600 - i * 32;
      trkpts.push(
        `<trkpt lat="${lat.toFixed(6)}" lon="${lon.toFixed(6)}"><ele>${ele}</ele><time>${new Date(t).toISOString()}</time></trkpt>`,
      );
      t += 6000;
    }
    if (lap < laps - 1) {
      // Lift ride back up
      for (let i = 19; i >= 0; i -= 4) {
        const lat = startLat - i * 0.00045;
        const lon = startLon + i * 0.00025;
        const ele = 1600 - i * 32;
        trkpts.push(
          `<trkpt lat="${lat.toFixed(6)}" lon="${lon.toFixed(6)}"><ele>${ele}</ele><time>${new Date(t).toISOString()}</time></trkpt>`,
        );
        t += 40000;
      }
    }
  }
  return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1"><trk><name>${name}</name><trkseg>${trkpts.join('')}</trkseg></trk></gpx>`;
}

const SAMPLE_TCX = `<?xml version="1.0" encoding="UTF-8"?>
<TrainingCenterDatabase>
  <Activities><Activity Sport="Other"><Notes>Niseko Powder Day</Notes>
    <Lap><Track>
      <Trackpoint><Time>2026-12-20T01:00:00Z</Time><Position><LatitudeDegrees>42.8670</LatitudeDegrees><LongitudeDegrees>140.6700</LongitudeDegrees></Position><AltitudeMeters>1100</AltitudeMeters></Trackpoint>
      <Trackpoint><Time>2026-12-20T01:01:00Z</Time><Position><LatitudeDegrees>42.8630</LatitudeDegrees><LongitudeDegrees>140.6720</LongitudeDegrees></Position><AltitudeMeters>920</AltitudeMeters></Trackpoint>
      <Trackpoint><Time>2026-12-20T01:02:00Z</Time><Position><LatitudeDegrees>42.8590</LatitudeDegrees><LongitudeDegrees>140.6740</LongitudeDegrees></Position><AltitudeMeters>750</AltitudeMeters></Trackpoint>
    </Track></Lap>
  </Activity></Activities>
</TrainingCenterDatabase>`;

describe('seasonRecap engine', () => {
  beforeEach(async () => {
    await clearSeasonActivities();
  });

  it('computes ski season keys correctly across October boundary', () => {
    expect(getSeasonKeyFromDate('2026-12-21')).toBe('2026/27');
    expect(getSeasonKeyFromDate('2027-02-14')).toBe('2026/27');
    expect(getSeasonKeyFromDate('2026-04-05')).toBe('2025/26');
    expect(getSeasonKeyFromDate('2026-10-01')).toBe('2026/27');
  });

  it('parses both GPX 1.1 and Garmin TCX files and auto-detects resort IDs', () => {
    const gpxXml = makeDownhillGpx('Happo Morning', '2026-12-21', 36.705, 137.815, 2);
    const parsedGpx = parseTrackXmlFile(gpxXml, 'fallback');
    expect(parsedGpx.title).toBe('Happo Morning');
    expect(parsedGpx.points.length).toBeGreaterThan(20);
    expect(detectResortIdFromPoints(parsedGpx.points)).toBe('hakuba-happo-one');

    const parsedTcx = parseTrackXmlFile(SAMPLE_TCX, 'fallback');
    expect(parsedTcx.title).toBe('Niseko Powder Day');
    expect(parsedTcx.points).toHaveLength(3);
    expect(detectResortIdFromPoints(parsedTcx.points)).toBe('niseko-united');
  });

  it('computes multi-day heatmap pass density higher on repeated runs and maps thermal colors', () => {
    const gpx1 = parseTrackXmlFile(makeDownhillGpx('Day 1', '2026-12-20', 36.705, 137.815, 2));
    const gpx2 = parseTrackXmlFile(makeDownhillGpx('Day 2', '2026-12-21', 36.705, 137.815, 2));
    const a1 = buildSeasonActivityRecord({ title: gpx1.title, points: gpx1.points });
    const a2 = buildSeasonActivityRecord({ title: gpx2.title, points: gpx2.points });

    const grid = computeHeatmapGrid([a1, a2], {
      originLat: 36.7,
      originLon: 137.818,
      includeLifts: false,
    });
    expect(grid.tracks).toHaveLength(2);
    expect(grid.maxPasses).toBeGreaterThanOrEqual(2);
    expect(grid.totalSamplePoints).toBeGreaterThan(20);
    // Multi-lap track with lifts excluded must mark a segment break so renderers never draw straight teleport lines
    expect(grid.tracks[0].points.some((p) => p.breakBefore)).toBe(true);

    expect(densityHeatToHex(0)).toBe('#38bdf8');
    expect(densityHeatToHex(1)).toBe('#ffe8d6');
  });

  it('parses prefixed/namespaced GPX XML from Strava/Garmin exports', () => {
    const namespacedGpx = `<?xml version="1.0" encoding="UTF-8"?>
<gpx:gpx xmlns:gpx="http://www.topografix.com/GPX/1/1" version="1.1">
  <gpx:trk><gpx:name>Prefixed Powder</gpx:name>
    <gpx:trkseg>
      <gpx:trkpt lat="36.7050" lon="137.8150"><gpx:ele>1600</gpx:ele><gpx:time>2026-12-21T01:00:00Z</gpx:time></gpx:trkpt>
      <gpx:trkpt lat="36.7010" lon="137.8180"><gpx:ele>1420</gpx:ele><gpx:time>2026-12-21T01:01:00Z</gpx:time></gpx:trkpt>
    </gpx:trkseg>
  </gpx:trk>
</gpx:gpx>`;
    const parsed = parseTrackXmlFile(namespacedGpx, 'fallback');
    expect(parsed.title).toBe('Prefixed Powder');
    expect(parsed.points).toHaveLength(2);
  });

  it('matches tracks to official pistes for Run Bagging and computes Season Wrapped summary', () => {
    const origin = { lat: 36.7, lon: 137.818 };
    const pistes: ResortPisteGeometry[] = [
      {
        id: 'piste-riesen',
        name: 'Riesen Slalom',
        level: 2,
        length: 1400,
        points: Array.from({ length: 15 }, (_, i) => [i * 40, i * 60]),
      },
      {
        id: 'piste-unused',
        name: 'Far Unridden Bowl',
        level: 3,
        length: 900,
        points: Array.from({ length: 10 }, (_, i) => [2200 + i * 30, 1800 + i * 50]),
      },
    ];

    const demos = buildDemoSeasonActivitiesForResort(
      'hakuba-happo-one',
      pistes,
      origin,
      (_x, z) => 1800 - z * 0.5,
    );
    expect(demos).toHaveLength(3);

    // Filter demos to only match first piste by building a single-piste track
    const onlyFirst = buildDemoSeasonActivitiesForResort(
      'hakuba-happo-one',
      [pistes[0]],
      origin,
      (_x, z) => 1800 - z * 0.5,
    );
    const bagging = computeRunBagging(pistes, onlyFirst, origin);
    expect(bagging.totalRuns).toBe(2);
    expect(bagging.completedRuns).toBe(1);
    expect(bagging.completionPct).toBe(50);
    expect(bagging.items[0].id).toBe('piste-riesen');
    expect(bagging.items[0].completed).toBe(true);
    expect(bagging.items[0].rideCount).toBeGreaterThanOrEqual(1);
    expect(bagging.items[1].completed).toBe(false);

    const recap = computeSeasonSummary(onlyFirst, 'all');
    expect(recap.activeDays).toBe(3);
    expect(recap.resortsUnlocked).toBe(1);
    expect(recap.totalDescentM).toBeGreaterThan(500);
    expect(recap.resortVisits[0].resortId).toBe('hakuba-happo-one');
  });
});

function HeatmapHarness({ viewer }: { viewer: SeasonHeatmapViewerLike }) {
  const ctrl = useSeasonHeatmap({
    resortId: 'hakuba-happo-one',
    resortName: '白馬八方尾根',
    viewer,
    ready: true,
  });
  const m = MESSAGES['zh-TW'].resort3d.seasonHeatmap;
  return (
    <div>
      <button type="button" onClick={ctrl.toggleOpen}>
        open-heatmap
      </button>
      <SeasonHeatmapPanel controller={ctrl} m={m} locale="zh-TW" />
      <SeasonHeatmapLegend
        enabled={ctrl.enabled}
        colorMode={ctrl.colorMode}
        activityCount={ctrl.resortActivities.length}
        m={m}
      />
    </div>
  );
}

describe('SeasonHeatmapPanel UI & i18n', () => {
  beforeEach(async () => {
    await clearSeasonActivities();
  });

  it('has complete seasonHeatmap and showSeasonHeatmap translations in zh-TW, ja, and en', () => {
    for (const loc of ['zh-TW', 'ja', 'en', 'fr'] as const) {
      expect(MESSAGES[loc].resort3d.tools.heatmap.length).toBeGreaterThan(0);
      expect(MESSAGES[loc].planner.controls.showSeasonHeatmap.length).toBeGreaterThan(0);
      for (const [k, v] of Object.entries(MESSAGES[loc].resort3d.seasonHeatmap)) {
        expect(typeof v, `${loc}.${k}`).toBe('string');
        expect(v.trim().length, `${loc}.${k}`).toBeGreaterThan(0);
      }
    }
  });

  it('loads 3-day demo trip, pushes 3D heatmap payload, shows Run Bagging & Season Wrapped tabs', async () => {
    const payloads: Array<ThreeHeatmapRenderPayload | null> = [];
    const selectMock = vi.fn();
    const pistes: ResortPisteGeometry[] = [
      {
        id: 'p1',
        name: 'Panorama Course',
        level: 1,
        length: 800,
        points: Array.from({ length: 12 }, (_, i) => [i * 35, i * 45]),
      },
      {
        id: 'p2',
        name: 'Skyline Steep',
        level: 3,
        length: 1100,
        points: Array.from({ length: 14 }, (_, i) => [300 + i * 30, 100 + i * 50]),
      },
    ];
    const viewer: SeasonHeatmapViewerLike = {
      setSeasonHeatmap: vi.fn((p) => payloads.push(p)),
      pisteGeometries: () => ({
        origin: { lat: 36.7, lon: 137.818 },
        pistes,
        surface: (_x, z) => 1700 - z * 0.45,
      }),
      select: selectMock,
    };

    render(<HeatmapHarness viewer={viewer} />);
    fireEvent.click(screen.getByText('open-heatmap'));

    const m = MESSAGES['zh-TW'].resort3d.seasonHeatmap;
    fireEvent.click(screen.getByRole('button', { name: m.loadDemo }));

    await waitFor(() => {
      expect(payloads.at(-1)?.enabled).toBe(true);
    });
    expect(payloads.at(-1)?.tracks.length).toBe(3);

    // Switch color mode to speed
    fireEvent.click(screen.getByRole('radio', { name: m.modeSpeed }));
    expect(payloads.at(-1)?.colorMode).toBe('speed');

    // Switch to Run Bagging tab and click a piste to focus
    fireEvent.click(screen.getByRole('tab', { name: m.tabBagging }));
    expect(screen.getByText(/Panorama Course/)).toBeInTheDocument();
    fireEvent.click(screen.getByText(/Panorama Course/));
    expect(selectMock).toHaveBeenCalledWith({ kind: 'piste', id: 'p1' });

    // Switch to Season Wrapped tab
    fireEvent.click(screen.getByRole('tab', { name: m.tabWrapped }));
    expect(screen.getByText(m.exportPoster)).toBeEnabled();
  });
});
