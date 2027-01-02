import { act, fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import {
  ECMWF_UPDATED_EVENT,
  getForecastFreezingLevelM,
  type EcmwfForecast,
  type EcmwfUpdatedDetail,
} from '../../src/data/ecmwfWeather.ts';
import {
  buildTerrainAnalysisShaderPayload,
  calculateSolarPosition,
  classifyFreezeZone,
  compass8FromAzimuth,
  estimateFreezingLevelM,
  gradientToSlopeAndAspect,
  OVERLAY_MODE_CODE,
  type TerrainAnalysisShaderPayload,
} from '../../src/engine/terrainAnalysis.ts';
import { MESSAGES, type SupportedLocale } from '../../src/ui/locales.ts';
import {
  TerrainAnalysisLegend,
  TerrainAnalysisPanel,
  useTerrainAnalysis,
  type TerrainAnalysisViewerLike,
} from '../../src/ui/resort/TerrainAnalysisPanel.tsx';

describe('terrainAnalysis math', () => {
  it('computes accurate NOAA solar altitude, azimuth, and 3D world direction for winter solstice in Niseko', () => {
    // Niseko United (42.867°N, 140.67°E), Winter Solstice near local solar noon (~11:37 JST)
    const noon = calculateSolarPosition(42.867, 140.67, '2026-12-21', 11 * 60 + 40);
    expect(noon.isDaylight).toBe(true);
    // Theoretical max altitude on Dec 21 at 42.87°N is 90 - 42.87 - 23.44 ≈ 23.7°
    expect(noon.altitudeDeg).toBeGreaterThan(22);
    expect(noon.altitudeDeg).toBeLessThan(25.5);
    expect(noon.azimuthDeg).toBeGreaterThan(172);
    expect(noon.azimuthDeg).toBeLessThan(188);
    expect(noon.compassLabel).toBe('S');

    // 3D world space: +X=East, +Y=Up, +Z=South
    const [dx, dy, dz] = noon.dirWorld;
    expect(Math.hypot(dx, dy, dz)).toBeCloseTo(1, 5);
    expect(dy).toBeGreaterThan(0.35);
    expect(dz).toBeGreaterThan(0.85); // Sun is to the South (+Z)

    // Morning sun is East (+X); afternoon sun is West (-X)
    const morning = calculateSolarPosition(42.867, 140.67, '2026-03-20', 8 * 60);
    expect(morning.isDaylight).toBe(true);
    expect(morning.dirWorld[0]).toBeGreaterThan(0.5);

    const afternoon = calculateSolarPosition(42.867, 140.67, '2026-03-20', 15 * 60 + 30);
    expect(afternoon.isDaylight).toBe(true);
    expect(afternoon.dirWorld[0]).toBeLessThan(-0.5);

    // Midnight is below horizon
    const midnight = calculateSolarPosition(42.867, 140.67, '2026-12-21', 60);
    expect(midnight.isDaylight).toBe(false);
    expect(midnight.altitudeDeg).toBeLessThan(-20);
  });

  it('maps terrain gradient (dh/dx East, dh/dz South) to slope degrees and 8-direction aspect matching cleanEngine', () => {
    // 45° slope facing North: height rises toward South (+Z => dhdz = +1, dhdx = 0)
    const north = gradientToSlopeAndAspect(0, 1);
    expect(north.slopeDeg).toBeCloseTo(45, 3);
    expect(north.aspectDeg).toBeCloseTo(0, 3);
    expect(compass8FromAzimuth(north.aspectDeg)).toBe('N');

    // Facing South: height rises toward North (-Z => dhdz = -1, dhdx = 0)
    const south = gradientToSlopeAndAspect(0, -1);
    expect(south.slopeDeg).toBeCloseTo(45, 3);
    expect(south.aspectDeg).toBeCloseTo(180, 3);
    expect(compass8FromAzimuth(south.aspectDeg)).toBe('S');

    // Facing East: height rises toward West (-X => dhdx = -1, dhdz = 0)
    const east = gradientToSlopeAndAspect(-1, 0);
    expect(east.aspectDeg).toBeCloseTo(90, 3);
    expect(compass8FromAzimuth(east.aspectDeg)).toBe('E');

    // Facing West: height rises toward East (+X => dhdx = +1, dhdz = 0)
    const west = gradientToSlopeAndAspect(1, 0);
    expect(west.aspectDeg).toBeCloseTo(270, 3);
    expect(compass8FromAzimuth(west.aspectDeg)).toBe('W');

    // Flat terrain
    const flat = gradientToSlopeAndAspect(0, 0);
    expect(flat.slopeDeg).toBe(0);
  });

  it('estimates 0°C freezing level altitude from lapse rate and classifies mountain zone', () => {
    // +3.25°C at 800m -> 800 + 3.25 / 0.0065 = 1300m
    expect(estimateFreezingLevelM(3.25, 800)).toBe(1300);
    // -6.5°C at 800m -> 800 - 1000 = -200 -> clamped to 0m
    expect(estimateFreezingLevelM(-6.5, 800)).toBe(0);
    expect(estimateFreezingLevelM(null, 800)).toBeNull();

    expect(classifyFreezeZone(300, 400, 1400)).toBe('all-frozen');
    expect(classifyFreezeZone(950, 400, 1400)).toBe('mid-mountain');
    expect(classifyFreezeZone(1600, 400, 1400)).toBe('all-above-zero');
  });

  it('extracts freezing level from ECMWF forecast for current or selected date', () => {
    const mockForecast: EcmwfForecast = {
      resortId: 'niseko-united',
      elevationKey: 'mid',
      elevationM: 800,
      fetchedAt: Date.now(),
      fromCache: false,
      totalSnow14dCm: 40,
      next24hSnowCm: 10,
      current: {
        time: '2026-12-21T09:00',
        hourLabel: '09:00',
        tempC: 1.3, // 800 + 200 = 1000m
        windMs: 4,
        gustMs: 8,
        windDirDeg: 270,
        snowfallCm: 1,
        freezingLevelM: 1000,
      },
      days: [
        {
          date: '2026-12-22',
          tempMinC: -4,
          tempMaxC: 2.6,
          windMaxMs: 6,
          gustMaxMs: 10,
          snowfallSumCm: 5,
          slots: [
            {
              time: '2026-12-22T12:00',
              hourLabel: '12:00',
              tempC: 2.6, // 800 + 400 = 1200m
              windMs: 5,
              gustMs: 9,
              windDirDeg: 270,
              snowfallCm: 0,
              freezingLevelM: 1200,
            },
          ],
        },
      ],
    };

    expect(getForecastFreezingLevelM(mockForecast)).toBe(1000);
    expect(getForecastFreezingLevelM(mockForecast, '2026-12-22')).toBe(1200);
  });

  it('builds consistent shader payload codes for all 5 overlay modes', () => {
    expect(OVERLAY_MODE_CODE).toEqual({
      none: 0,
      slope: 1,
      avalanche: 2,
      aspect: 3,
      flat: 4,
    });
    const payload = buildTerrainAnalysisShaderPayload(
      {
        overlayMode: 'avalanche',
        sunEnabled: true,
        sunDate: '2026-01-20',
        sunMinutes: 720,
        freezeEnabled: true,
        freezeElevationM: 1150,
        freezeSource: 'manual',
      },
      36.7,
      137.8,
    );
    expect(payload.overlayModeCode).toBe(2);
    expect(payload.sunEnabled).toBe(true);
    expect(payload.freezeEnabled).toBe(true);
    expect(payload.freezeElevationM).toBe(1150);
  });
});

function TestHarness({
  viewer,
  onSyncSlope,
  locale = 'zh-TW',
}: {
  viewer: TerrainAnalysisViewerLike;
  onSyncSlope: (on: boolean) => void;
  locale?: SupportedLocale;
}) {
  const controller = useTerrainAnalysis({
    resortId: 'niseko-united',
    viewer,
    slopeLayerOn: false,
    onSyncSlopeLayer: onSyncSlope,
  });
  const m = MESSAGES[locale].resort3d;
  return (
    <div>
      <button type="button" onClick={controller.toggleOpen}>
        toggle-panel
      </button>
      <TerrainAnalysisPanel controller={controller} m={m.terrainAnalysis} />
      <TerrainAnalysisLegend
        state={controller.state}
        m={m.terrainAnalysis}
        slopeTitle={m.terrainLegend.slopeTitle}
      />
    </div>
  );
}

describe('TerrainAnalysisPanel UI & i18n', () => {
  it('has complete terrainAnalysis translations across zh-TW, ja, and en', () => {
    for (const loc of ['zh-TW', 'ja', 'en', 'fr'] as const) {
      expect(MESSAGES[loc].resort3d.tools.analysis.length).toBeGreaterThan(0);
      const ta = MESSAGES[loc].resort3d.terrainAnalysis;
      for (const [k, v] of Object.entries(ta)) {
        expect(typeof v, `${loc}.${k}`).toBe('string');
        expect(v.trim().length, `${loc}.${k}`).toBeGreaterThan(0);
      }
    }
  });

  it('pushes overlay modes, sun slider, and ECMWF-synced freezing level to viewer and renders legends', () => {
    const payloads: TerrainAnalysisShaderPayload[] = [];
    const viewer: TerrainAnalysisViewerLike = {
      setTerrainAnalysis: vi.fn((cfg) => payloads.push(cfg)),
    };
    const onSyncSlope = vi.fn();

    render(<TestHarness viewer={viewer} onSyncSlope={onSyncSlope} />);
    fireEvent.click(screen.getByText('toggle-panel'));

    const m = MESSAGES['zh-TW'].resort3d.terrainAnalysis;

    // 1. Switch to Avalanche 30°+
    fireEvent.click(screen.getByRole('radio', { name: m.modeAvalanche }));
    expect(payloads.at(-1)?.overlayModeCode).toBe(2);
    expect(onSyncSlope).toHaveBeenLastCalledWith(false);
    expect(screen.getByRole('list', { name: m.legendAvalanche })).toBeInTheDocument();

    // 2. Switch to Aspect 8-dir
    fireEvent.click(screen.getByRole('radio', { name: m.modeAspect }));
    expect(payloads.at(-1)?.overlayModeCode).toBe(3);
    expect(screen.getByRole('list', { name: m.legendAspect })).toBeInTheDocument();

    // 3. Switch to Flat Spots (snowboarder mode)
    fireEvent.click(screen.getByRole('radio', { name: m.modeFlat }));
    expect(payloads.at(-1)?.overlayModeCode).toBe(4);
    expect(screen.getByRole('list', { name: m.legendFlat })).toBeInTheDocument();

    // 4. Switch to Slope -> syncs toolbar slope shortcut true
    fireEvent.click(screen.getByRole('radio', { name: m.modeSlope }));
    expect(payloads.at(-1)?.overlayModeCode).toBe(1);
    expect(onSyncSlope).toHaveBeenLastCalledWith(true);

    // 5. Enable live sun shadow via slider change
    const timeSlider = screen.getByLabelText(m.sunTimeAria);
    fireEvent.change(timeSlider, { target: { value: '540' } }); // 09:00
    expect(payloads.at(-1)?.sunEnabled).toBe(true);

    // 6. Broadcast ECMWF update -> syncs freezing elevation
    const detail: EcmwfUpdatedDetail = {
      resortId: 'niseko-united',
      elevationKey: 'mid',
      geo: { lat: 42.867, lon: 140.67, elevations: { bot: 300, mid: 800, top: 1300 } },
      forecast: {
        resortId: 'niseko-united',
        elevationKey: 'mid',
        elevationM: 800,
        fetchedAt: Date.now(),
        fromCache: false,
        totalSnow14dCm: 20,
        next24hSnowCm: 5,
        current: {
          time: '2026-12-21T12:00',
          hourLabel: '12:00',
          tempC: 1.95,
          windMs: 3,
          gustMs: 6,
          windDirDeg: 270,
          snowfallCm: 0,
          freezingLevelM: 1100,
        },
        days: [],
      },
    };
    act(() => {
      window.dispatchEvent(new CustomEvent(ECMWF_UPDATED_EVENT, { detail }));
    });

    // Enable 0°C freezing line checkbox
    const freezeCheckbox = screen.getByLabelText(m.freezeTitle);
    fireEvent.click(freezeCheckbox);
    expect(payloads.at(-1)?.freezeEnabled).toBe(true);
    expect(payloads.at(-1)?.freezeElevationM).toBe(1100);
    expect(screen.getByRole('status')).toHaveTextContent('1100m');

    // Manual override via slider -> shows "套用 ECMWF" button and allows re-sync
    const freezeSlider = screen.getByLabelText(m.freezeSliderAria);
    fireEvent.change(freezeSlider, { target: { value: '900' } });
    expect(payloads.at(-1)?.freezeElevationM).toBe(900);
    fireEvent.click(screen.getByRole('button', { name: m.applyEcmwf }));
    expect(payloads.at(-1)?.freezeElevationM).toBe(1100);

    // Reset clears all active layers
    fireEvent.click(screen.getByRole('button', { name: m.reset }));
    expect(payloads.at(-1)?.overlayModeCode).toBe(0);
    expect(payloads.at(-1)?.sunEnabled).toBe(false);
    expect(payloads.at(-1)?.freezeEnabled).toBe(false);
  });
});
