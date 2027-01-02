import { ensureSkiResortBridge, type BridgeLocation } from './androidBridge.ts';

/**
 * In the iPhone app, WebKit shows a website's "would like to use your current location" question
 * when the page asks for a position, although the app already has one and passes it on. There,
 * `navigator.geolocation` answers from the positions the app sends, and nothing is asked.
 *
 * Android asks with the app's own screen and only sends steady positions while recording, so it
 * keeps the browser's.
 */

const PERMISSION_DENIED = 1;
const TIMEOUT = 3;

function keyOf(loc: BridgeLocation): string {
  return JSON.stringify([loc.lat, loc.lon, loc.ele ?? null, loc.heading ?? null, loc.accuracy ?? null]);
}

function toPosition(loc: BridgeLocation): GeolocationPosition {
  return {
    coords: {
      latitude: loc.lat,
      longitude: loc.lon,
      altitude: loc.ele ?? null,
      heading: loc.heading ?? null,
      accuracy: loc.accuracy ?? 0,
      altitudeAccuracy: null,
      speed: null,
    },
    timestamp: Date.now(),
  } as GeolocationPosition;
}

function toError(code: number): GeolocationPositionError {
  return { code, message: '', PERMISSION_DENIED, POSITION_UNAVAILABLE: 2, TIMEOUT } as GeolocationPositionError;
}

export function createAppGeolocation(): Geolocation {
  const watches = new Map<number, () => void>();
  let nextId = 1;

  const clearWatch = (id: number) => {
    watches.get(id)?.();
    watches.delete(id);
  };

  const watch = (
    once: boolean,
    success: PositionCallback,
    error?: PositionErrorCallback | null,
    options?: PositionOptions,
  ): number => {
    const id = nextId++;
    let last = '';
    let started = false;
    let toldDenied = false;
    let timer: number | undefined;
    let unsubscribe = () => {};
    watches.set(id, () => {
      window.clearTimeout(timer);
      unsubscribe();
    });
    const fail = (code: number) => {
      if (once) clearWatch(id);
      error?.(toError(code));
    };
    const read = () => {
      if (!started || !watches.has(id)) return;
      const { userLocation, locationDenied } = ensureSkiResortBridge().getState();
      if (locationDenied) {
        window.clearTimeout(timer);
        if (!toldDenied) {
          toldDenied = true;
          fail(PERMISSION_DENIED);
        }
        return;
      }
      toldDenied = false;
      // Pages hand the position back to the bridge, which speaks up again: that is no news
      if (!userLocation || keyOf(userLocation) === last) return;
      last = keyOf(userLocation);
      window.clearTimeout(timer);
      if (once) clearWatch(id);
      success(toPosition(userLocation));
    };
    if (options?.timeout !== undefined && Number.isFinite(options.timeout)) {
      timer = window.setTimeout(() => fail(TIMEOUT), options.timeout);
    }
    unsubscribe = ensureSkiResortBridge().subscribe(read);
    // Like the browser's, the answer never comes before the call returns
    window.setTimeout(() => {
      started = true;
      read();
    }, 0);
    return id;
  };

  return {
    clearWatch,
    watchPosition: (success, error, options) => watch(false, success, error, options),
    getCurrentPosition: (success, error, options) => {
      watch(true, success, error, options);
    },
  };
}

export function answerWithAppPositions(): void {
  const host = (window as { webkit?: { messageHandlers?: { iosHost?: unknown } } }).webkit;
  if (!host?.messageHandlers?.iosHost) return;
  Object.defineProperty(navigator, 'geolocation', { value: createAppGeolocation(), configurable: true });
}
