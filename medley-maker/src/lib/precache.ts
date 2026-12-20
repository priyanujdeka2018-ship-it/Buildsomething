/**
 * Offline support. At build time (see vite.config.ts) every file the app needs is listed and written
 * into sw.js, so once the app has loaded once it opens and works with no network. Audio never goes
 * through the service worker: it stays in IndexedDB on the device.
 */

/** Built files -> URLs to cache. Source maps, the worker itself, index.html (as ./) and host config files are left out. */
export function precacheList(files: string[]): string[] {
  const skip = /(\.map$|^sw\.js$|^_headers$|^_redirects$|^robots\.txt$)/;
  // index.html is cached as './' only: Cloudflare Pages redirects /index.html to /, and a cached
  // redirect can't be used to answer a page load.
  const urls = files.filter((f) => !skip.test(f) && f !== 'index.html').map((f) => `./${f}`);
  return ['./', ...urls.sort()];
}

/** The service worker, with the file list and a version that changes whenever any file does. */
export function serviceWorkerSource(urls: string[], version: string): string {
  return `// Generated at build time by vite.config.ts. Do not edit.
const CACHE = 'medley-maker-${version}';
const FILES = ${JSON.stringify(urls)};

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)));
});

// A new version waits until the page says it's fine to switch (the "Update ready" prompt).
self.addEventListener('message', (event) => {
  if (event.data === 'skip-waiting') self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) if (key.startsWith('medley-maker-') && key !== CACHE) await caches.delete(key);
    await self.clients.claim();
  })());
});

// Cache first: the app shell is versioned, so cached files are always a matching set.
self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(req, { ignoreSearch: req.mode === 'navigate' });
    if (hit) return hit;
    if (req.mode === 'navigate') {
      const shell = await cache.match('./');
      if (shell) return shell;
    }
    return fetch(req);
  })());
});
`;
}
