import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { buildSummaryStats, computeMultiDaySchedule } from '../../src/planner/routeMath.ts';
import type { SavedRoute } from '../../src/types/route.ts';
import { I18nProvider } from '../../src/ui/i18n.tsx';
import { MESSAGES } from '../../src/ui/locales.ts';
import { ExploreRoutePlanPanel } from '../../src/ui/planner/ExploreRoutePlanPanel.tsx';
import { RouteWeatherPanel } from '../../src/ui/planner/RouteWeatherPanel.tsx';

function makeSampleRoute(withOvernight = false): SavedRoute {
  return {
    version: 1,
    id: 'test-route',
    title: 'Niseko Ridge Walk',
    notes: 'Carry extra layer',
    routePreference: 'default',
    activityType: 'hike',
    pacePct: 100,
    dayConfigs: [
      { date: '2026-12-30', startTime: '08:00' },
      { date: '2026-12-31', startTime: '07:00' },
    ],
    waypoints: [
      {
        id: 'wp1',
        lat: 42.8331,
        lon: 140.6785,
        ele: 220,
        name: 'Trailhead',
        isOvernight: false,
        restMinutes: 0,
        routingModeToHere: 'trail',
      },
      {
        id: 'wp2',
        lat: 42.8364,
        lon: 140.6798,
        ele: 242,
        name: 'Midpoint',
        isOvernight: withOvernight,
        restMinutes: 15,
        routingModeToHere: 'trail',
      },
      {
        id: 'wp3',
        lat: 42.8398,
        lon: 140.6909,
        ele: 230,
        name: 'Viewpoint',
        isOvernight: false,
        restMinutes: 0,
        routingModeToHere: 'trail',
      },
    ],
    legs: [
      {
        id: 'leg1',
        fromId: 'wp1',
        toId: 'wp2',
        mode: 'trail',
        points: [
          { lat: 42.8331, lon: 140.6785, ele: 220 },
          { lat: 42.8364, lon: 140.6798, ele: 242 },
        ],
        distance3dM: 420,
        ascentM: 22,
        descentM: 0,
        baseDurationSec: 600,
      },
      {
        id: 'leg2',
        fromId: 'wp2',
        toId: 'wp3',
        mode: 'trail',
        points: [
          { lat: 42.8364, lon: 140.6798, ele: 242 },
          { lat: 42.8398, lon: 140.6909, ele: 230 },
        ],
        distance3dM: 980,
        ascentM: 4,
        descentM: 16,
        baseDurationSec: 900,
      },
    ],
    createdAt: 1000,
    updatedAt: 2000,
  };
}

describe('ExploreRoutePlanPanel', () => {
  it('renders vertical timeline, splits days on overnight camp, updates pref/notes, and displays GPX size', () => {
    const msg = MESSAGES['zh-TW'].planner;
    const route = makeSampleRoute(true);
    const days = computeMultiDaySchedule(
      route.waypoints,
      route.legs,
      route.pacePct,
      route.dayConfigs,
    );
    const summary = buildSummaryStats(days);

    const onUpdateWaypoint = vi.fn();
    const onRouteNotesChange = vi.fn();
    const onRoutePreferenceChange = vi.fn();
    const onRoutingModeChange = vi.fn();

    render(
      <I18nProvider locale="zh-TW" messages={MESSAGES['zh-TW']}>
        <ExploreRoutePlanPanel
          locale="zh-TW"
          msg={msg}
          routeTitle={route.title}
          onRouteTitleChange={vi.fn()}
          routeNotes={route.notes ?? ''}
          onRouteNotesChange={onRouteNotesChange}
          routePreference="default"
          onRoutePreferenceChange={onRoutePreferenceChange}
          pacePct={100}
          onPacePctChange={vi.fn()}
          addOnClick={false}
          onToggleAddOnClick={vi.fn()}
          routingMode="trail"
          onRoutingModeChange={onRoutingModeChange}
          routingCount={0}
          hasFallbackLeg={false}
          canUndo={true}
          onUndo={vi.fn()}
          onUseMyLocation={vi.fn()}
          savedRoutesCount={2}
          onOpenSavedModal={vi.fn()}
          onClear={vi.fn()}
          onOutAndBack={vi.fn()}
          onLoop={vi.fn()}
          onImportGpx={vi.fn()}
          onExportGpx={vi.fn()}
          gpxSizeBytes={6656}
          gmapsUrl="https://www.google.com/maps/dir/?api=1&destination=42.833100,140.678500"
          waypoints={route.waypoints}
          days={days}
          summary={summary}
          onUpdateDayConfig={vi.fn()}
          onUpdateWaypoint={onUpdateWaypoint}
          onDeleteWaypoint={vi.fn()}
          onToggleLegMode={vi.fn()}
          onFocusWaypoint={vi.fn()}
          onHoverProfilePoint={vi.fn()}
        />
      </I18nProvider>,
    );

    // Multi-day split due to overnight camp
    expect(screen.getByText('第 1 天')).toBeInTheDocument();
    expect(screen.getByText('第 2 天')).toBeInTheDocument();

    // GPX filename + KB size displayed
    expect(screen.getByText('Niseko Ridge Walk.gpx · 6.5 KB')).toBeInTheDocument();

    // Toggle follow trails switch
    const trailSwitch = screen.getByRole('switch', { name: msg.snapToTrail });
    fireEvent.click(trailSwitch);
    expect(onRoutingModeChange).toHaveBeenCalledWith('straight');

    // Toggle overnight camp button
    const campBtn = screen.getByTitle(msg.waypoint.overnightActive);
    fireEvent.click(campBtn);
    expect(onUpdateWaypoint).toHaveBeenCalledWith('wp2', { isOvernight: false }, true);

    // Change route preference
    const prefSelect = screen.getByLabelText(msg.routePrefLabel);
    fireEvent.change(prefSelect, { target: { value: 'gentle' } });
    expect(onRoutePreferenceChange).toHaveBeenCalledWith('gentle');

    // Edit route notes
    const notesArea = screen.getByPlaceholderText(msg.notesPlaceholder);
    fireEvent.change(notesArea, { target: { value: 'Updated hike note' } });
    expect(onRouteNotesChange).toHaveBeenCalledWith('Updated hike note');
  });

  it('renders rest chip for intermediate non-camp waypoint and updates restMinutes', () => {
    const msg = MESSAGES['zh-TW'].planner;
    const route = makeSampleRoute(false);
    const days = computeMultiDaySchedule(
      route.waypoints,
      route.legs,
      route.pacePct,
      route.dayConfigs,
    );
    const summary = buildSummaryStats(days);
    const onUpdateWaypoint = vi.fn();

    render(
      <I18nProvider locale="zh-TW" messages={MESSAGES['zh-TW']}>
        <ExploreRoutePlanPanel
          locale="zh-TW"
          msg={msg}
          routeTitle={route.title}
          onRouteTitleChange={vi.fn()}
          routeNotes=""
          onRouteNotesChange={vi.fn()}
          routePreference="default"
          onRoutePreferenceChange={vi.fn()}
          pacePct={100}
          onPacePctChange={vi.fn()}
          addOnClick={false}
          onToggleAddOnClick={vi.fn()}
          routingMode="trail"
          onRoutingModeChange={vi.fn()}
          routingCount={0}
          hasFallbackLeg={false}
          canUndo={false}
          onUndo={vi.fn()}
          onUseMyLocation={vi.fn()}
          savedRoutesCount={0}
          onOpenSavedModal={vi.fn()}
          onClear={vi.fn()}
          onOutAndBack={vi.fn()}
          onLoop={vi.fn()}
          onImportGpx={vi.fn()}
          onExportGpx={vi.fn()}
          gpxSizeBytes={0}
          gmapsUrl={null}
          waypoints={route.waypoints}
          days={days}
          summary={summary}
          onUpdateDayConfig={vi.fn()}
          onUpdateWaypoint={onUpdateWaypoint}
          onDeleteWaypoint={vi.fn()}
          onToggleLegMode={vi.fn()}
          onFocusWaypoint={vi.fn()}
          onHoverProfilePoint={vi.fn()}
        />
      </I18nProvider>,
    );

    expect(screen.getByText('休息 +15分鐘')).toBeInTheDocument();
    const restSelect = screen.getByLabelText(msg.waypoint.rest);
    fireEvent.change(restSelect, { target: { value: '30' } });
    expect(onUpdateWaypoint).toHaveBeenCalledWith('wp2', { restMinutes: 30 });
  });
});

describe('RouteWeatherPanel horizontal matrix', () => {
  it('renders sticky row labels and color-coded weather columns', async () => {
    const route = makeSampleRoute(false);
    const days = computeMultiDaySchedule(
      route.waypoints,
      route.legs,
      route.pacePct,
      route.dayConfigs,
    );

    const fetchMock = vi.fn(async () =>
      new Response(
        JSON.stringify([
          {
            elevation: 220,
            hourly: {
              time: ['2026-12-30T08:00'],
              temperature_2m: [-10],
              precipitation: [0.2],
              snowfall: [0.2],
              snow_depth: [0.82],
              wind_speed_10m: [3],
              wind_gusts_10m: [14],
              wind_direction_10m: [315],
            },
          },
          {
            elevation: 230,
            hourly: {
              time: ['2026-12-30T08:00'],
              temperature_2m: [-11],
              precipitation: [0.1],
              snowfall: [0.1],
              snow_depth: [0.85],
              wind_speed_10m: [4],
              wind_gusts_10m: [17],
              wind_direction_10m: [300],
            },
          },
        ]),
        { status: 200 },
      ),
    );
    vi.stubGlobal('fetch', fetchMock);

    const { container } = render(
      <I18nProvider locale="zh-TW" messages={MESSAGES['zh-TW']}>
        <RouteWeatherPanel
          layout="horizontal"
          days={days}
          msg={MESSAGES['zh-TW'].planner.weather}
          dayMsgTitle={MESSAGES['zh-TW'].planner.day.title}
          locale="zh-TW"
        />
      </I18nProvider>,
    );

    const fetchBtn = screen.getByRole('button', {
      name: MESSAGES['zh-TW'].planner.weather.fetchBtn,
    });
    fireEvent.click(fetchBtn);

    await waitFor(() => {
      expect(container.querySelector('.rw-matrix-table')).toBeInTheDocument();
    });
    expect(screen.getByText('-10°')).toBeInTheDocument();
    expect(screen.getByText('82')).toBeInTheDocument();
    expect(screen.getByText('14')).toBeInTheDocument();
  });

  it('clears stale weather results when day schedule changes', async () => {
    const route = makeSampleRoute(false);
    const days = computeMultiDaySchedule(
      route.waypoints,
      route.legs,
      route.pacePct,
      route.dayConfigs,
    );

    const fetchMock = vi.fn(async () =>
      new Response(
        JSON.stringify([
          {
            elevation: 220,
            hourly: {
              time: ['2026-12-30T08:00'],
              temperature_2m: [-10],
              precipitation: [0],
              snowfall: [0],
              snow_depth: [0.5],
              wind_speed_10m: [2],
              wind_gusts_10m: [6],
              wind_direction_10m: [180],
            },
          },
          {
            elevation: 230,
            hourly: {
              time: ['2026-12-30T08:00'],
              temperature_2m: [-11],
              precipitation: [0],
              snowfall: [0],
              snow_depth: [0.6],
              wind_speed_10m: [3],
              wind_gusts_10m: [7],
              wind_direction_10m: [270],
            },
          },
        ]),
        { status: 200 },
      ),
    );
    vi.stubGlobal('fetch', fetchMock);

    const { container, rerender } = render(
      <I18nProvider locale="zh-TW" messages={MESSAGES['zh-TW']}>
        <RouteWeatherPanel
          layout="horizontal"
          days={days}
          msg={MESSAGES['zh-TW'].planner.weather}
          dayMsgTitle={MESSAGES['zh-TW'].planner.day.title}
          locale="zh-TW"
        />
      </I18nProvider>,
    );

    fireEvent.click(
      screen.getByRole('button', { name: MESSAGES['zh-TW'].planner.weather.fetchBtn }),
    );
    await waitFor(() => {
      expect(container.querySelector('.rw-matrix-table')).toBeInTheDocument();
    });

    const nextDays = computeMultiDaySchedule(route.waypoints, route.legs, route.pacePct, [
      { date: '2026-12-31', startTime: '08:00' },
      { date: '2027-01-01', startTime: '07:00' },
    ]);

    rerender(
      <I18nProvider locale="zh-TW" messages={MESSAGES['zh-TW']}>
        <RouteWeatherPanel
          layout="horizontal"
          days={nextDays}
          msg={MESSAGES['zh-TW'].planner.weather}
          dayMsgTitle={MESSAGES['zh-TW'].planner.day.title}
          locale="zh-TW"
        />
      </I18nProvider>,
    );

    await waitFor(() => {
      expect(container.querySelector('.rw-matrix-table')).not.toBeInTheDocument();
    });
    expect(
      screen.getByRole('button', { name: MESSAGES['zh-TW'].planner.weather.fetchBtn }),
    ).toBeInTheDocument();
  });

  it('formats day headers using the passed locale', async () => {
    const route = makeSampleRoute(false);
    const days = computeMultiDaySchedule(
      route.waypoints,
      route.legs,
      route.pacePct,
      route.dayConfigs,
    );

    const fetchMock = vi.fn(async () =>
      new Response(
        JSON.stringify([
          {
            elevation: 220,
            hourly: {
              time: ['2026-12-30T08:00'],
              temperature_2m: [-5],
              precipitation: [0],
              snowfall: [0],
              snow_depth: [0.4],
              wind_speed_10m: [2],
              wind_gusts_10m: [5],
              wind_direction_10m: [-45],
            },
          },
          {
            elevation: 230,
            hourly: {
              time: ['2026-12-30T08:00'],
              temperature_2m: [-6],
              precipitation: [0],
              snowfall: [0],
              snow_depth: [0.45],
              wind_speed_10m: [3],
              wind_gusts_10m: [6],
              wind_direction_10m: [0],
            },
          },
        ]),
        { status: 200 },
      ),
    );
    vi.stubGlobal('fetch', fetchMock);

    const { container } = render(
      <I18nProvider locale="en" messages={MESSAGES.en}>
        <RouteWeatherPanel
          layout="horizontal"
          days={days}
          msg={MESSAGES.en.planner.weather}
          dayMsgTitle={MESSAGES.en.planner.day.title}
          locale="en"
        />
      </I18nProvider>,
    );

    fireEvent.click(
      screen.getByRole('button', { name: MESSAGES.en.planner.weather.fetchBtn }),
    );
    await waitFor(() => {
      expect(container.querySelector('.rw-matrix-day-cell')).toBeInTheDocument();
    });
    expect(container.querySelector('.rw-matrix-day-cell')?.textContent).toMatch(/Wed/i);
    expect(screen.getAllByLabelText('NW').length).toBeGreaterThan(0);
  });

  it('retains error message and retry button when weather fetch fails', async () => {
    const route = makeSampleRoute(false);
    const days = computeMultiDaySchedule(
      route.waypoints,
      route.legs,
      route.pacePct,
      route.dayConfigs,
    );

    const fetchMock = vi.fn(async () => new Response('Server error', { status: 500 }));
    vi.stubGlobal('fetch', fetchMock);

    render(
      <I18nProvider locale="zh-TW" messages={MESSAGES['zh-TW']}>
        <RouteWeatherPanel
          layout="horizontal"
          days={days}
          msg={MESSAGES['zh-TW'].planner.weather}
          dayMsgTitle={MESSAGES['zh-TW'].planner.day.title}
          locale="zh-TW"
        />
      </I18nProvider>,
    );

    fireEvent.click(
      screen.getByRole('button', { name: MESSAGES['zh-TW'].planner.weather.fetchBtn }),
    );

    await waitFor(() => {
      expect(screen.getByText(MESSAGES['zh-TW'].planner.weather.error)).toBeInTheDocument();
    });
    expect(
      screen.getByRole('button', { name: MESSAGES['zh-TW'].planner.weather.retry }),
    ).toBeInTheDocument();
  });
});
