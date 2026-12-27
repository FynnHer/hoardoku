// Offline service worker. build.mjs fills in VERSION and FILES.
// A new version downloads in full next to the old one, then waits until the
// player accepts it (or every tab is closed). A half-finished download is dropped.
const VERSION = "__VERSION__";
const FILES = __FILES__;

const scope = self.registration.scope;
// Every project on username.github.io shares one cache store, so the name carries the scope.
const PREFIX = `pwa:${scope}:`;
const CACHE = PREFIX + VERSION;
const INDEX = new URL("index.html", scope).href;

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      try {
        // The integrity check stops a mix of two deployments from being stored.
        await cache.addAll(
          FILES.map(([path, integrity]) => new Request(new URL(path, scope), { cache: "reload", integrity })),
        );
      } catch (error) {
        await caches.delete(CACHE);
        throw error;
      }
    })(),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys()) {
        if (name.startsWith(PREFIX) && name !== CACHE) await caches.delete(name);
      }
    })(),
  );
});

self.addEventListener("message", (event) => {
  if (event.data?.type === "SKIP_WAITING") self.skipWaiting();
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET" || !request.url.startsWith(scope)) return;
  event.respondWith(
    (async () => {
      const url = new URL(request.url);
      // Share links put the level in ?query or #hash. Both must open the same page.
      url.search = "";
      url.hash = "";
      const key = url.href === scope ? INDEX : url.href;
      const cache = await caches.open(CACHE);
      return (await cache.match(key)) ?? fetch(request);
    })(),
  );
});
