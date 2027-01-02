import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ensureSkiResortBridge } from '../../src/core/androidBridge.ts';
import { answerWithAppPositions, createAppGeolocation } from '../../src/core/appPosition.ts';

const bridge = ensureSkiResortBridge();
const HERE = { lat: 45.57, lon: 6.8, accuracy: 5 };

beforeEach(() => {
  vi.useFakeTimers();
  bridge.setUserLocation(null);
  bridge.setLocationDenied(false);
});
afterEach(() => {
  vi.useRealTimers();
  delete (window as { webkit?: unknown }).webkit;
  delete (navigator as { geolocation?: unknown }).geolocation;
});

it('takes the place of the browser only in the iPhone app', () => {
  const browser = navigator.geolocation;
  answerWithAppPositions();
  expect(navigator.geolocation).toBe(browser);
  (window as { webkit?: unknown }).webkit = { messageHandlers: { iosHost: {} } };
  answerWithAppPositions();
  expect(navigator.geolocation).not.toBe(browser);
  expect(navigator.geolocation.watchPosition).toBeTypeOf('function');
});

it('passes on each new position once, also when the page hands it back', () => {
  const seen = vi.fn(({ coords }: GeolocationPosition) =>
    bridge.setUserLocation({ lat: coords.latitude, lon: coords.longitude, accuracy: coords.accuracy }),
  );
  const geo = createAppGeolocation();
  const id = geo.watchPosition(seen);
  vi.runAllTimers();
  expect(seen).not.toHaveBeenCalled();
  bridge.setUserLocation(HERE);
  bridge.setTeammates([]);
  expect(seen).toHaveBeenCalledTimes(1);
  bridge.setUserLocation({ ...HERE, lat: 45.58 });
  expect(seen).toHaveBeenCalledTimes(2);
  geo.clearWatch(id);
  bridge.setUserLocation(HERE);
  expect(seen).toHaveBeenCalledTimes(2);
});

it('answers a single question once, after the call', () => {
  bridge.setUserLocation(HERE);
  const seen = vi.fn();
  createAppGeolocation().getCurrentPosition(seen);
  expect(seen).not.toHaveBeenCalled();
  vi.runAllTimers();
  bridge.setUserLocation({ ...HERE, lat: 45.58 });
  expect(seen).toHaveBeenCalledTimes(1);
});

it('says so when no position comes or the app may not know it', () => {
  const failed = vi.fn();
  const geo = createAppGeolocation();
  geo.getCurrentPosition(vi.fn(), failed, { timeout: 4000 });
  vi.advanceTimersByTime(4000);
  expect(failed.mock.lastCall![0].code).toBe(3);
  geo.watchPosition(vi.fn(), failed);
  vi.runAllTimers();
  bridge.setLocationDenied(true);
  bridge.setTeammates([]);
  expect(failed).toHaveBeenCalledTimes(2);
  expect(failed.mock.lastCall![0].code).toBe(1);
});
