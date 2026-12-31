import { describe, expect, it, vi } from 'vitest';
import {
  applyRtdbPatch,
  computeWatchState,
  DEFAULT_FIREBASE_RTDB_URL,
  parseWatchTokenFromSearch,
  readWatchTokenFromUrl,
  subscribeWatchSession,
  WATCH_STALE_THRESHOLD_MS,
  type WatchSessionData,
} from '../../src/data/watchSessionClient.ts';

const baseSession: WatchSessionData = {
  skierName: 'Che-An',
  resortId: 'niseko-united',
  resortName: '二世谷',
  status: 'active',
  startedAtMs: 1_000_000,
  expectedReturnAtMs: 10_000_000,
  bufferMinutes: 30,
  lastLocation: {
    lat: 42.862,
    lon: 140.687,
    ele: 1080,
    updatedAtMs: 1_500_000,
  },
};

describe('watchSessionClient', () => {
  it('computes live, offline_stale, overdue, sos, and safe_returned states', () => {
    expect(computeWatchState(null, 1_510_000)).toBe('not_found');
    expect(computeWatchState(baseSession, 1_510_000)).toBe('live');
    expect(computeWatchState(baseSession, 1_500_000 + WATCH_STALE_THRESHOLD_MS)).toBe('offline_stale');
    expect(computeWatchState(baseSession, 10_000_000 + 31 * 60_000)).toBe('overdue');
    expect(computeWatchState({ ...baseSession, status: 'sos' }, 1_510_000)).toBe('sos');
    expect(computeWatchState({ ...baseSession, status: 'safe_returned' }, 99_999_999)).toBe('safe_returned');
  });

  it('applies RTDB SSE put/patch events accurately', () => {
    const replaced = applyRtdbPatch(null, '/', baseSession);
    expect(replaced?.skierName).toBe('Che-An');

    const locUpdated = applyRtdbPatch(replaced, '/lastLocation', {
      lat: 42.865,
      lon: 140.691,
      updatedAtMs: 2_000_000,
    });
    expect(locUpdated?.lastLocation?.lat).toBe(42.865);
    expect(locUpdated?.skierName).toBe('Che-An');

    const statusUpdated = applyRtdbPatch(locUpdated, '/status', 'sos');
    expect(statusUpdated?.status).toBe('sos');

    const deleted = applyRtdbPatch(statusUpdated, '/', null);
    expect(deleted).toBeNull();
  });

  it('parses watch token from URL query string', () => {
    expect(readWatchTokenFromUrl('?resort=niseko-united&watch=abc_123')).toBe('abc_123');
    expect(parseWatchTokenFromSearch('?resort=niseko-united&watch=abc_123')).toBe('abc_123');
    expect(readWatchTokenFromUrl('?resort=niseko-united')).toBeNull();
    expect(readWatchTokenFromUrl('?watch=')).toBeNull();
  });

  it('defaults RTDB URL to empty and reports unconfigured error without network calls', () => {
    expect(DEFAULT_FIREBASE_RTDB_URL).toBe('');
    const onUpdate = vi.fn();
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const unsub = subscribeWatchSession('tok', onUpdate, { rtdbUrl: '' });
    expect(onUpdate).toHaveBeenCalledTimes(1);
    const [sessionArg, errArg] = onUpdate.mock.calls[0];
    expect(sessionArg).toBeNull();
    expect(errArg).toBeInstanceOf(Error);
    expect(fetchSpy).not.toHaveBeenCalled();
    unsub();
    fetchSpy.mockRestore();
  });
});
