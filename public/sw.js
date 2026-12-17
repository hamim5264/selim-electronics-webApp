// Lets a till that is reloaded without a connection open again (docs/phase-H §9.3). It keeps only the app's own files:
// the shop's data is in IndexedDB, and nothing under /api is ever kept here. Registered by src/api/offlineApp.ts.
const CACHE = "devengine-app-v1";
// "Vary: Origin" would make a script tag miss the copy that a plain fetch kept
const ANY = { ignoreVary: true };
const PAGE = new URL("./", self.registration.scope).href;

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith("devengine-app-") && k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", e => {
  const { request } = e;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin || url.pathname.includes("/api/")) return;
  if (request.mode === "navigate") {
    // always the newest page when there is a connection; every route is the same page
    e.respondWith((async () => {
      try {
        const res = await fetch(request);
        if (res.ok && (res.headers.get("content-type") || "").includes("text/html")) await (await caches.open(CACHE)).put(PAGE, res.clone());
        return res;
      } catch (err) {
        const kept = await caches.match(PAGE, ANY);
        if (kept) return kept;
        throw err;
      }
    })());
    return;
  }
  // built files have their content's hash in the name: the same name is always the same file
  if (url.pathname.includes("/assets/")) {
    e.respondWith((async () => {
      const kept = await caches.match(request, ANY);
      if (kept) return kept;
      const res = await fetch(request);
      if (res.ok) await (await caches.open(CACHE)).put(request, res.clone());
      return res;
    })());
  }
});
