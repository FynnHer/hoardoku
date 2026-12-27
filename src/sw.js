// Offline service worker. build.mjs fills in VERSION and FILES.
// A new version downloads in full next to the old one, then waits until the
// page asks for it: when the app starts or comes back, or when the player accepts. A half-finished download is dropped.
const VERSION = "__VERSION__";
const FILES = __FILES__; // Needed to play. All must be stored before this version is used.
const EXTRAS = __EXTRAS__; // Sound. Stored one by one afterwards, so it never holds up the game.

const scope = self.registration.scope;
// Every project on username.github.io shares one cache store, so the name carries the scope.
const PREFIX = `pwa:${scope}:`;
const CACHE = PREFIX + VERSION;
const LIST = new URL("__stored-files.json", scope).href; // Checksums of what a cache holds.
const INDEX = new URL("index.html", scope).href;

const request = ([path, integrity], cache) => new Request(new URL(path, scope), { cache, integrity });

// Unchanged files are copied from the version before, so an update only downloads what is new.
async function copyUnchanged(cache) {
  const copied = new Set();
  for (const name of await caches.keys()) {
    if (!name.startsWith(PREFIX) || name === CACHE) continue;
    const old = await caches.open(name);
    const checksums = await (await old.match(LIST))?.json();
    if (!checksums) continue;
    for (const [path, integrity] of [...FILES, ...EXTRAS]) {
      const hit = !copied.has(path) && checksums[path] === integrity && (await old.match(new URL(path, scope)));
      if (hit) {
        await cache.put(new URL(path, scope), hit);
        copied.add(path);
      }
    }
  }
  return copied;
}

let storing = null;
async function storeExtras() {
  const cache = await caches.open(CACHE);
  for (const file of EXTRAS) {
    if (await cache.match(new URL(file[0], scope))) continue;
    try {
      const response = await fetch(request(file, "default"));
      if (response.ok) await cache.put(new URL(file[0], scope), response);
    } catch {
      // Offline or just republished. The next start continues here.
    }
  }
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      try {
        // The integrity check stops a mix of two deployments from being stored.
        const copied = await copyUnchanged(cache);
        await cache.addAll(FILES.filter(([path]) => !copied.has(path)).map((file) => request(file, "reload")));
        await cache.put(LIST, Response.json(Object.fromEntries([...FILES, ...EXTRAS])));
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
  if (event.data?.type === "STORE_EXTRAS") event.waitUntil((storing ??= storeExtras().finally(() => (storing = null))));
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
