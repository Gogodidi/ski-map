import { expect, it, vi } from 'vitest';
import { ensureSkiResortBridge, registerBridgeHandlers } from '../../src/core/androidBridge.ts';

it("keeps the app's request until the map can show the route", () => {
  ensureSkiResortBridge();
  window.SkiResortBridge!.openDayRoute();
  const openDayRoute = vi.fn();
  const openDayPlanner = vi.fn();
  registerBridgeHandlers({ openDayRoute, openDayPlanner });
  expect(openDayRoute).toHaveBeenCalledTimes(1);
  registerBridgeHandlers({ openDayRoute, openDayPlanner });
  expect(openDayRoute).toHaveBeenCalledTimes(1);
  window.SkiResortBridge!.openDayPlanner();
  expect(openDayPlanner).toHaveBeenCalledTimes(1);
});
