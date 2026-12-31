import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildSkiDaySchedule,
  computeNavigationTick,
  computeSkiRouteMetrics,
  createInitialNavigationState,
  distanceToPolylineMeters,
  initialBearingDeg,
  relativeTurnAngleDeg,
  skiWaypointsToSavedRoute,
} from '../../src/planner/webNavigationEngine.ts';
import {
  ensureSkiResortBridge,
  isAndroidEmbedMode,
  notifyNativeSkiPlanChanged,
  registerBridgeHandlers,
} from '../../src/core/androidBridge.ts';

describe('webNavigationEngine', () => {
  it('computes cardinal bearings and wrapped relative turn angles', () => {
    expect(initialBearingDeg(42.0, 140.0, 42.1, 140.0)).toBeCloseTo(0, 0);
    expect(initialBearingDeg(42.0, 140.0, 42.0, 140.1)).toBeCloseTo(90, 0);
    expect(initialBearingDeg(42.1, 140.0, 42.0, 140.0)).toBeCloseTo(180, 0);
    expect(initialBearingDeg(42.0, 140.1, 42.0, 140.0)).toBeCloseTo(270, 0);

    expect(relativeTurnAngleDeg(350, 10)).toBeCloseTo(-20, 5);
    expect(relativeTurnAngleDeg(10, 350)).toBeCloseTo(20, 5);
    expect(relativeTurnAngleDeg(135, null)).toBe(135);
    expect(relativeTurnAngleDeg(135, Number.NaN)).toBe(135);
  });

  it('computes distance to polyline for empty, single, midpoint projection, and clamped endpoint', () => {
    expect(distanceToPolylineMeters(42.86, 140.67, [])).toBe(0);
    expect(
      distanceToPolylineMeters(42.86, 140.67, [{ id: '1', lat: 42.86, lon: 140.67, ele: 500 }]),
    ).toBeCloseTo(0, 3);

    const line = [
      { id: '1', lat: 42.86, lon: 140.67, ele: 1000 },
      { id: '2', lat: 42.87, lon: 140.67, ele: 800 },
    ];
    // Perpendicular ~81.6m east of midpoint
    const midOff = distanceToPolylineMeters(42.865, 140.671, line);
    expect(midOff).toBeGreaterThan(75);
    expect(midOff).toBeLessThan(90);

    // Beyond northern endpoint -> clamped to endpoint distance (~111m)
    const endOff = distanceToPolylineMeters(42.871, 140.67, line);
    expect(endOff).toBeGreaterThan(100);
    expect(endOff).toBeLessThan(120);
  });

  it('auto-advances waypoints, detects off-route and recovery, and reaches arrival', () => {
    const wps = [
      { id: 'w1', lat: 42.867, lon: 140.67, ele: 1200, name: 'Top' },
      { id: 'w2', lat: 42.8671, lon: 140.67, ele: 1190, name: 'Gate' }, // ~11m from w1 (double auto-advance!)
      { id: 'w3', lat: 42.865, lon: 140.67, ele: 1000, name: 'Mid' },
      { id: 'w4', lat: 42.863, lon: 140.67, ele: 800, name: 'Base' },
    ];
    const metrics = computeSkiRouteMetrics(wps);
    expect(metrics.verticalDescentM ?? metrics.verticalDropM).toBe(400);
    expect(metrics.estimatedDurationSec).toBeGreaterThan(0);

    let state = createInitialNavigationState('r1', 'Powder Run', wps);
    expect(state.targetIndex).toBe(0);

    // Land at w1 -> auto-advances past w2 (11m away < 20m radius) to w3
    state = computeNavigationTick(state, { lat: 42.867, lon: 140.67, ele: 1200 }, 180, 50);
    expect(state.targetIndex).toBe(2);
    expect(state.isOffRoute).toBe(false);

    // Move ~80m east -> off-route
    state = computeNavigationTick(state, { lat: 42.866, lon: 140.671, ele: 1100 }, 180, 50);
    expect(state.isOffRoute).toBe(true);
    expect(state.offRouteDistanceM).toBeGreaterThan(50);

    // Return onto line -> recovers
    state = computeNavigationTick(state, { lat: 42.866, lon: 140.67, ele: 1100 }, 180, 50);
    expect(state.isOffRoute).toBe(false);

    // Hit w3 -> advance to w4, then arrive at w4
    state = computeNavigationTick(state, { lat: 42.865, lon: 140.67, ele: 1000 }, 180, 50);
    expect(state.targetIndex).toBe(3);
    state = computeNavigationTick(state, { lat: 42.863, lon: 140.67, ele: 800 }, 180, 50);
    expect(state.isArrived).toBe(true);
    expect(state.remainingDistanceM).toBe(0);
    expect(state.remainingEtaSec).toBe(0);
  });

  it('builds smoothed ski day schedule and valid SavedRoute v1 conversion', () => {
    const wps = [
      { id: 'a', lat: 42.868, lon: 140.67, ele: 1200, name: 'Top' },
      { id: 'b', lat: 42.860, lon: 140.67, ele: 600, name: 'Base' }, // ~888m
    ];
    const sched = buildSkiDaySchedule(wps);
    expect(sched).toHaveLength(1);
    expect(sched[0].points.length).toBeGreaterThan(5);
    expect(sched[0].descentM).toBe(600);

    const saved = skiWaypointsToSavedRoute('ski-1', 'My Ski Line', wps, 12345);
    expect(saved.version).toBe(1);
    expect(saved.activityType).toBe('ski');
    expect(saved.legs).toHaveLength(1);
    expect(saved.createdAt).toBe(12345);
  });
});

describe('androidBridge', () => {
  afterEach(() => {
    window.history.replaceState(null, '', '/');
    delete window.AndroidHost;
  });

  it('exposes singleton bridge, isolates throwing subscribers, and returns immutable snapshots', () => {
    const b1 = ensureSkiResortBridge();
    const b2 = ensureSkiResortBridge();
    expect(b1).toBe(b2);

    const goodSpy = vi.fn();
    const unsubBad = b1.subscribe(() => {
      throw new Error('boom');
    });
    expect(typeof unsubBad).toBe('function');
    const unsubGood = b1.subscribe(goodSpy);

    expect(goodSpy).toHaveBeenCalledTimes(1);
    b1.setUserLocation({ lat: 42.86, lon: 140.67, ele: 1000 });
    expect(goodSpy).toHaveBeenCalledTimes(2);

    const snap = b1.getState();
    snap.userLocation!.lat = 0;
    snap.teammates.push({ id: 'mut', name: 'X', lat: 0, lon: 0 });
    expect(b1.getState().userLocation!.lat).toBe(42.86);
    expect(b1.getState().teammates).toEqual([]);

    unsubBad();
    unsubGood();
    b1.setUserLocation(null);
    expect(goodSpy).toHaveBeenCalledTimes(2);
  });

  it('tracks plan interaction modes independently without clobbering tap mode', () => {
    const bridge = ensureSkiResortBridge();
    const modeSpy = vi.fn();
    const unsub = registerBridgeHandlers({ onPlanInteractionMode: modeSpy });

    bridge.setPlanInteractionMode('tap');
    expect(bridge.getState().planInteractionMode).toBe('tap');
    expect(bridge.getState().drawMode).toBe(false);

    bridge.setDrawMode(true);
    expect(bridge.getState().planInteractionMode).toBe('draw');
    expect(bridge.getState().drawMode).toBe(true);

    bridge.setPlanInteractionMode('browse');
    expect(bridge.getState().planInteractionMode).toBe('browse');
    expect(bridge.getState().drawMode).toBe(false);

    expect(modeSpy).toHaveBeenNthCalledWith(1, 'tap');
    expect(modeSpy).toHaveBeenNthCalledWith(2, 'draw');
    expect(modeSpy).toHaveBeenNthCalledWith(3, 'browse');
    unsub();
  });

  it('dispatches state setters, replay/plan actions, route JSON validation, and non-clobbering handler cleanup', () => {
    const bridge = ensureSkiResortBridge();
    const oldReplay = vi.fn();
    const newReplay = vi.fn();
    const actionSpy = vi.fn();
    const loadSpy = vi.fn();

    const disposeOld = registerBridgeHandlers({
      onReplayCommand: oldReplay,
      onSkiPlanAction: actionSpy,
      loadRouteJson: loadSpy,
    });
    const disposeNew = registerBridgeHandlers({ onReplayCommand: newReplay });

    // Disposing old handler must NOT clear newReplay
    disposeOld();
    bridge.controlReplay({ action: 'play' });
    expect(oldReplay).not.toHaveBeenCalled();
    expect(newReplay).toHaveBeenCalledWith({ action: 'play' });
    disposeNew();

    const disposeActions = registerBridgeHandlers({
      onSkiPlanAction: actionSpy,
      loadRouteJson: loadSpy,
    });
    bridge.undoSkiPlan();
    bridge.reverseSkiPlan();
    bridge.clearSkiPlan();
    expect(actionSpy.mock.calls).toEqual([['undo'], ['reverse'], ['clear']]);

    bridge.loadRouteJson('not-json');
    bridge.loadRouteJson({ version: 2, waypoints: [] } as unknown as Parameters<typeof bridge.loadRouteJson>[0]);
    expect(loadSpy).not.toHaveBeenCalled();

    bridge.loadRouteJson(
      JSON.stringify({
        version: 1,
        id: 'r1',
        title: 'Valid',
        activityType: 'ski',
        pacePct: 100,
        dayConfigs: [],
        waypoints: [],
        legs: [],
        createdAt: 0,
        updatedAt: 0,
      }),
    );
    expect(loadSpy).toHaveBeenCalledTimes(1);

    bridge.setTeammates([{ id: 't1', name: 'Kenji', lat: 42.86, lon: 140.67 }]);
    bridge.setNavigationRoute({
      routeId: 'nr1',
      title: 'Nav',
      activityType: 'ski',
      waypoints: [{ id: 'w1', lat: 42.86, lon: 140.67, ele: 900 }],
      activeWaypointIndex: 0,
    });
    expect(bridge.getState().teammates).toHaveLength(1);
    expect(bridge.getState().navigationRoute?.routeId).toBe('nr1');
    bridge.setNavigationRoute(null);
    expect(bridge.getState().navigationRoute).toBeNull();
    disposeActions();
  });

  it('notifies AndroidHost on ski plan changes and detects embed mode query param', () => {
    const onChanged = vi.fn();
    window.AndroidHost = { onSkiPlanChanged: onChanged };
    notifyNativeSkiPlanChanged([{ id: 'p1', lat: 42.86, lon: 140.67, ele: 1000 }]);
    expect(onChanged).toHaveBeenCalledTimes(1);
    expect(JSON.parse(onChanged.mock.calls[0][0])).toHaveLength(1);

    window.history.replaceState(null, '', '/?embed=android&resort=niseko-united');
    expect(isAndroidEmbedMode()).toBe(true);
    window.history.replaceState(null, '', '/?resort=niseko-united');
    expect(isAndroidEmbedMode()).toBe(false);
  });
});
