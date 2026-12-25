const CACHE_VERSION = "price-checker-v20261225-debt-buttons-row-1";
const APP_SHELL = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./app.css?v=20261225-debt-buttons-row-1",
  "./bootstrap.js?v=20261225-debt-buttons-row-1",
  "./app.js?v=20261225-debt-buttons-row-1",
  "./core.js",
  "./vendor/qrcode.js",
  "./wasm/shop_core.js",
  "./wasm/shop_core_bg.wasm",
  "./icons/icon.svg",
  "./icons/icon-maskable.svg",
  "./icons/favicon.svg",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-maskable-192.png",
  "./icons/icon-maskable-512.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_VERSION);
      await Promise.allSettled(
        APP_SHELL.map((path) =>
          cache.add(new Request(path, { cache: "reload" })),
        ),
      );
      const oldCaches = await caches.keys();
      await Promise.all(
        oldCaches
          .filter(
            (name) =>
              name.startsWith("price-checker-") && name !== CACHE_VERSION,
          )
          .map((name) => caches.delete(name)),
      );
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  // External database, AI model and CDN calls must always go to the network.
  if (url.origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    event.respondWith(
      (async () => {
        try {
          const fresh = await fetch("./index.html", { cache: "reload" });
          const cache = await caches.open(CACHE_VERSION);
          await cache.put("./index.html", fresh.clone());
          return fresh;
        } catch {
          return (await caches.match("./index.html")) || Response.error();
        }
      })(),
    );
    return;
  }

  event.respondWith(
    (async () => {
      const cached = await caches.match(request);
      if (cached) return cached;
      const response = await fetch(request);
      if (response.ok) {
        const cache = await caches.open(CACHE_VERSION);
        await cache.put(request, response.clone());
      }
      return response;
    })(),
  );
});
