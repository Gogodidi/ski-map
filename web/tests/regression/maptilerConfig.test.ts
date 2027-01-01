import { beforeEach, describe, expect, it } from 'vitest';
import {
  ANDROID_WEBVIEW_ORIGIN,
  MAPTILER_KEY_STORAGE_KEY,
  buildMapTilerSatelliteTiles,
  getUserMapTilerKey,
  isBundledMapTilerOrigin,
  isMapTilerFallbackError,
  resolveMapTilerKey,
  setUserMapTilerKey,
} from '../../src/planner/maptilerConfig.ts';

describe('maptilerConfig', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  describe('isBundledMapTilerOrigin', () => {
    it('allows localhost and 127.0.0.1', () => {
      expect(
        isBundledMapTilerOrigin({ origin: 'http://localhost:5173', hostname: 'localhost' }),
      ).toBe(true);
      expect(
        isBundledMapTilerOrigin({ origin: 'http://127.0.0.1:4173', hostname: '127.0.0.1' }),
      ).toBe(true);
    });

    it('allows Android WebViewAssetLoader origin and embedMode', () => {
      expect(
        isBundledMapTilerOrigin({
          origin: ANDROID_WEBVIEW_ORIGIN,
          hostname: 'appassets.androidplatform.net',
        }),
      ).toBe(true);
      expect(
        isBundledMapTilerOrigin(
          { origin: 'https://ski.example.com', hostname: 'ski.example.com' },
          true,
        ),
      ).toBe(true);
    });

    it('rejects public web origins', () => {
      expect(
        isBundledMapTilerOrigin({
          origin: 'https://ski.example.com',
          hostname: 'ski.example.com',
        }),
      ).toBe(false);
    });
  });

  describe('resolveMapTilerKey', () => {
    it('prefers user key in localStorage over bundled key', () => {
      setUserMapTilerKey('  user-key-123  ');
      expect(getUserMapTilerKey()).toBe('user-key-123');
      expect(
        resolveMapTilerKey({
          bundledKey: 'bundled-key-456',
          loc: { origin: 'http://localhost:5173', hostname: 'localhost' },
        }),
      ).toEqual({ key: 'user-key-123', source: 'user' });
    });

    it('uses bundled key on localhost and Android WebView origin', () => {
      expect(
        resolveMapTilerKey({
          bundledKey: 'bundled-key-456',
          loc: {
            origin: ANDROID_WEBVIEW_ORIGIN,
            hostname: 'appassets.androidplatform.net',
          },
        }),
      ).toEqual({ key: 'bundled-key-456', source: 'bundled' });
    });

    it('ignores bundled key on public web origins', () => {
      expect(
        resolveMapTilerKey({
          bundledKey: 'bundled-key-456',
          loc: { origin: 'https://ski.example.com', hostname: 'ski.example.com' },
        }),
      ).toEqual({ key: '', source: 'none' });
    });

    it('returns none when neither user nor bundled key is available', () => {
      setUserMapTilerKey('   ');
      expect(
        resolveMapTilerKey({
          bundledKey: '',
          loc: { origin: 'http://localhost:5173', hostname: 'localhost' },
        }),
      ).toEqual({ key: '', source: 'none' });
    });
  });

  describe('buildMapTilerSatelliteTiles', () => {
    it('encodes API key into satellite-v2 URL template', () => {
      expect(buildMapTilerSatelliteTiles('abc+123/xyz')).toEqual([
        'https://api.maptiler.com/tiles/satellite-v2/{z}/{x}/{y}.jpg?key=abc%2B123%2Fxyz',
      ]);
      localStorage.setItem(MAPTILER_KEY_STORAGE_KEY, 'k1');
      expect(getUserMapTilerKey()).toBe('k1');
    });
  });

  describe('isMapTilerFallbackError', () => {
    it('matches HTTP 401, 403, and 429 errors', () => {
      expect(isMapTilerFallbackError({ status: 401 })).toBe(true);
      expect(isMapTilerFallbackError({ status: 403 })).toBe(true);
      expect(isMapTilerFallbackError({ status: 429 })).toBe(true);
    });

    it('matches MapTiler URL errors with quota/auth/network messages', () => {
      expect(
        isMapTilerFallbackError({
          url: 'https://api.maptiler.com/tiles/satellite-v2/12/3620/1580.jpg?key=test',
          message: 'AJAXError: 429 Too Many Requests',
        }),
      ).toBe(true);
      expect(
        isMapTilerFallbackError({
          url: 'https://api.maptiler.com/tiles/satellite-v2/12/3620/1580.jpg?key=test',
          message: 'Failed to fetch',
        }),
      ).toBe(true);
    });

    it('ignores unrelated errors', () => {
      expect(isMapTilerFallbackError(null)).toBe(false);
      expect(isMapTilerFallbackError({ status: 404, url: 'https://tile.openstreetmap.org/1/2/3.png' })).toBe(false);
      expect(isMapTilerFallbackError({ status: 500, message: 'Internal Server Error' })).toBe(false);
    });
  });
});
