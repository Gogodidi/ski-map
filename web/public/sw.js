// Offline support for the single-resort build. The page fills the cache (see src/core/offline.ts);
// this worker only answers from it.
const CACHE = 'ski3d-offline-v1';
const STATIC = /^\/(assets|packs|pistes|resorts|brand|help)\//;

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

async function navigate(request) {
  const cache = await caches.open(CACHE);
  const cached = await cache.match('/index.html');
  if (!cached) return fetch(request);
  // A weak mountain signal can hang for a long time, so give up on the network after 3 s.
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), 3000);
  try {
    const response = await fetch(request.url, { signal: abort.signal });
    return response.ok ? response : cached;
  } catch {
    return cached;
  } finally {
    clearTimeout(timer);
  }
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (request.mode === 'navigate') {
    event.respondWith(navigate(request));
  } else if (STATIC.test(url.pathname)) {
    event.respondWith(
      caches
        .open(CACHE)
        .then((cache) => cache.match(url.pathname))
        .then((hit) => hit || fetch(request)),
    );
  }
});
