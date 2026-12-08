// DEB offline cache. After the first visit, every page and tool works without internet.
// The file list comes from /precache.json, written at build time by scripts/precache.mjs.

const PREFIX = 'deb-';

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const res = await fetch('/precache.json', { cache: 'no-store' });
    const { version, files } = await res.json();
    const cache = await caches.open(PREFIX + version);
    await cache.addAll(files);
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const res = await fetch('/precache.json', { cache: 'no-store' }).catch(() => null);
    const current = res ? PREFIX + (await res.json()).version : null;
    if (current) {
      for (const key of await caches.keys()) if (key.startsWith(PREFIX) && key !== current) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin || url.pathname === '/precache.json') return;

  if (req.mode === 'navigate') {
    // Pages: try the network (picks up rebuilds), fall back to the cached copy offline.
    event.respondWith((async () => {
      try {
        return await fetch(req);
      } catch {
        const cached = (await caches.match(req, { ignoreSearch: true })) || (await caches.match(url.pathname.endsWith('/') ? url.pathname : url.pathname + '/'));
        return cached || (await caches.match('/')) || Response.error();
      }
    })());
    return;
  }

  // Assets: cache first. Hashed file names mean a rebuild never serves stale code.
  event.respondWith((async () => {
    const cached = await caches.match(req, { ignoreSearch: true });
    if (cached) return cached;
    const res = await fetch(req);
    if (res.ok) {
      const keys = (await caches.keys()).filter((k) => k.startsWith(PREFIX));
      if (keys.length) (await caches.open(keys[keys.length - 1])).put(req, res.clone());
    }
    return res;
  })());
});
