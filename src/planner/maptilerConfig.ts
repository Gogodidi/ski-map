export const MAPTILER_KEY_STORAGE_KEY = 'ski3d_maptiler_key_v1';

export const MAPTILER_ATTRIBUTION = '© MapTiler © OpenStreetMap contributors';

export const ESRI_WORLD_IMAGERY_SOURCE = {
  tiles: [
    'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
  ],
  tileSize: 256,
  maxzoom: 19,
  attribution: '© Esri',
} as const;

export const ANDROID_WEBVIEW_ORIGIN = 'https://appassets.androidplatform.net';

export interface MapTilerLocationLike {
  origin: string;
  hostname: string;
}

export function isBundledMapTilerOrigin(
  loc?: MapTilerLocationLike | null,
  embedMode?: boolean,
): boolean {
  if (embedMode === true) return true;
  const target =
    loc ?? (typeof window !== 'undefined' ? window.location : null);
  if (!target) return false;
  if (target.origin === ANDROID_WEBVIEW_ORIGIN) return true;
  const host = target.hostname;
  return host === 'localhost' || host === '127.0.0.1';
}

export function getUserMapTilerKey(): string {
  try {
    return (localStorage.getItem(MAPTILER_KEY_STORAGE_KEY) ?? '').trim();
  } catch {
    return '';
  }
}

export function setUserMapTilerKey(key: string): void {
  const trimmed = key.trim();
  try {
    if (trimmed) {
      localStorage.setItem(MAPTILER_KEY_STORAGE_KEY, trimmed);
    } else {
      localStorage.removeItem(MAPTILER_KEY_STORAGE_KEY);
    }
  } catch {
    // Ignore storage quota or private browsing errors
  }
}

export function resolveMapTilerKey(options?: {
  bundledKey?: string;
  loc?: MapTilerLocationLike | null;
  embedMode?: boolean;
}): { key: string; source: 'user' | 'bundled' | 'none' } {
  const userKey = getUserMapTilerKey();
  if (userKey) {
    return { key: userKey, source: 'user' };
  }

  if (isBundledMapTilerOrigin(options?.loc, options?.embedMode)) {
    const rawBundled =
      options?.bundledKey !== undefined
        ? options.bundledKey
        : ((import.meta.env.VITE_MAPTILER_KEY as string | undefined) ?? '');
    const bundled = rawBundled.trim();
    if (bundled) {
      return { key: bundled, source: 'bundled' };
    }
  }

  return { key: '', source: 'none' };
}

export function buildMapTilerSatelliteTiles(key: string): string[] {
  return [
    `https://api.maptiler.com/tiles/satellite-v2/{z}/{x}/{y}.jpg?key=${encodeURIComponent(key)}`,
  ];
}

export function buildMapTilerWinterTiles(key: string): string[] {
  return [
    `https://api.maptiler.com/maps/winter-v2/256/{z}/{x}/{y}@2x.png?key=${encodeURIComponent(key)}`,
  ];
}

export function isMapTilerFallbackError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as {
    status?: unknown;
    url?: unknown;
    message?: unknown;
  };
  const status = typeof e.status === 'number' ? e.status : undefined;
  const url = typeof e.url === 'string' ? e.url : '';
  const message = typeof e.message === 'string' ? e.message : '';
  const isMapTilerUrl =
    url.includes('api.maptiler.com') || message.includes('api.maptiler.com');

  if (status === 401 || status === 403 || status === 429) {
    return true;
  }

  if (isMapTilerUrl) {
    if (/\b(401|403|429)\b/.test(message)) return true;
    if (/failed to fetch|networkerror|load failed|err_/i.test(message)) {
      return true;
    }
  }

  return false;
}
