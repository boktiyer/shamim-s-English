/* Shamim's English service worker.
 * - Static assets (/_next/static, /images, icons): cache-first (they are versioned/rarely change).
 * - Optimized images (/_next/image): stale-while-revalidate.
 * - Pages: always network first. Only the homepage is kept for offline use;
 *   private pages (dashboard, admin, login...) are never cached.
 * - No network + no cached page: /offline.html.
 * Bump VERSION to drop old caches after big changes.
 */
const VERSION = "v1";
const STATIC_CACHE = `se-static-${VERSION}`;
const PAGE_CACHE = `se-pages-${VERSION}`;
const PRECACHE = ["/offline.html", "/icon-192.png", "/icon-512.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(STATIC_CACHE).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => ![STATIC_CACHE, PAGE_CACHE].includes(k)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

async function cacheFirst(request) {
  const cached = await caches.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response.ok) (await caches.open(STATIC_CACHE)).put(request, response.clone());
  return response;
}

async function staleWhileRevalidate(request) {
  const cache = await caches.open(STATIC_CACHE);
  const cached = await cache.match(request);
  const network = fetch(request)
    .then((response) => {
      if (response.ok) cache.put(request, response.clone());
      return response;
    })
    .catch(() => cached);
  return cached || network;
}

async function page(request, url) {
  try {
    const response = await fetch(request);
    if (url.pathname === "/" && response.ok) (await caches.open(PAGE_CACHE)).put("/", response.clone());
    return response;
  } catch {
    if (url.pathname === "/") {
      const home = await caches.match("/");
      if (home) return home;
    }
    return (await caches.match("/offline.html")) || Response.error();
  }
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    event.respondWith(page(request, url));
    return;
  }
  if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/images/") || /^\/icon-.*\.png$/.test(url.pathname)) {
    event.respondWith(cacheFirst(request));
    return;
  }
  if (url.pathname.startsWith("/_next/image")) {
    event.respondWith(staleWhileRevalidate(request));
  }
  // Everything else (RSC data, APIs, auth): straight to the network.
});
