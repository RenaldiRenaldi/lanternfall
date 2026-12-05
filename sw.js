const CACHE_NAME = "lanternfall-v2-depth";
const PRECACHE_URLS = [
  "./index.html",
  "./style.css",
  "./vendor/three.min.js",
  "./levels/bundle.js",
  "./game.js",
  "./manifest.json",
  "./icons/lantern-192.png",
  "./icons/lantern-512.png",
  "./icons/lantern-maskable-512.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE_URLS)),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((names) =>
      Promise.all(
        names
          .filter((name) => name.startsWith("lanternfall-") && name !== CACHE_NAME)
          .map((name) => caches.delete(name)),
      ),
    ),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (
    request.method !== "GET" ||
    url.origin !== self.location.origin ||
    !url.href.startsWith(self.registration.scope)
  ) {
    return;
  }

  if (request.mode === "navigate") {
    event.respondWith(
      caches.open(CACHE_NAME).then(async (cache) => {
        const page = await cache.match(new URL("./index.html", self.location.href));
        return page || fetch(request);
      }),
    );
    return;
  }

  event.respondWith(
    caches.open(CACHE_NAME).then(async (cache) => {
      const cached = await cache.match(request);
      return cached || fetch(request);
    }),
  );
});
