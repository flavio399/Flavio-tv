const CACHE = "flavio-tv-shell-v312";
const FILES = [
  "./", "./index.html", "./styles.css", "./app.js", "./tv-remote.js",
  "./platform.js", "./storage.js", "./lists.js", "./saimo-vod.js",
  "./logo-flavio-tv.svg", "./manifest.webmanifest",
  "./assets/radios-brasil.svg", "./assets/radios-mundo.svg"
];
self.addEventListener("install", event => {
  self.skipWaiting();
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(FILES)).catch(error => {
    console.warn("[FLÁVIO TV] Não foi possível armazenar todo o shell offline:", error);
  }));
});
self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(key => key.startsWith("flavio-tv-shell-") && key !== CACHE).map(key => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});
self.addEventListener("fetch", event => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;
  const isAppShell = ["index.html", "app.js", "styles.css", "manifest.webmanifest", "logo-flavio-tv.svg"].some(file => url.pathname.endsWith("/" + file));
  if (isAppShell || url.pathname.endsWith("/")) {
    event.respondWith(
      fetch(event.request)
        .then(response => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE).then(cache => cache.put(event.request, copy));
          }
          return response;
        })
        .catch(() => caches.match(event.request))
    );
    return;
  }
  event.respondWith(caches.match(event.request).then(cached => cached || fetch(event.request)));
});
self.addEventListener("message", event => {
  if (event.data && event.data.type === "SKIP_WAITING") self.skipWaiting();
});
