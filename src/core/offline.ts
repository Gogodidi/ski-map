const CACHE = 'ski3d-offline-v1';
const VERSION_KEY = 'ski3d.offline.version';
const PARALLEL = 6;

export interface OfflineIndex {
  version: string;
  bytes: number;
  files: string[];
}

export type OfflineState = 'unsupported' | 'missing' | 'outdated' | 'ready';

/** Resort id when this is a single-resort trip build (`npm run build:trip`), otherwise null. */
export const TRIP_RESORT_ID: string | null = import.meta.env.VITE_TRIP_RESORT || null;

export async function registerOfflineWorker(): Promise<void> {
  if (!TRIP_RESORT_ID || !import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  await navigator.serviceWorker.register('/sw.js');
}

async function fetchIndex(): Promise<OfflineIndex> {
  const res = await fetch('/offline.json', { cache: 'no-store' });
  if (!res.ok) throw new Error(`offline.json HTTP ${res.status}`);
  return (await res.json()) as OfflineIndex;
}

export async function readOfflineState(): Promise<OfflineState> {
  if (!TRIP_RESORT_ID || !('caches' in window) || !('serviceWorker' in navigator)) {
    return 'unsupported';
  }
  const saved = window.localStorage.getItem(VERSION_KEY);
  // The browser may evict the cache while keeping localStorage, so check the files themselves.
  const cache = await caches.open(CACHE);
  if (!saved || !(await cache.match('/index.html'))) return 'missing';
  try {
    return (await fetchIndex()).version === saved ? 'ready' : 'outdated';
  } catch {
    return 'ready'; // no signal: what we have is what we use
  }
}

export async function downloadForOffline(onProgress: (fraction: number) => void): Promise<void> {
  const index = await fetchIndex();
  void navigator.storage?.persist?.();
  const cache = await caches.open(CACHE);
  const queue = [...index.files];
  let done = 0;
  const work = async () => {
    for (let path = queue.shift(); path; path = queue.shift()) {
      const res = await fetch(path, { cache: 'reload' });
      if (!res.ok) throw new Error(`${path} HTTP ${res.status}`);
      await cache.put(path, res);
      done += 1;
      onProgress(done / index.files.length);
    }
  };
  await Promise.all(Array.from({ length: PARALLEL }, work));
  const keep = new Set(index.files);
  for (const request of await cache.keys()) {
    if (!keep.has(new URL(request.url).pathname)) await cache.delete(request);
  }
  window.localStorage.setItem(VERSION_KEY, index.version);
}
