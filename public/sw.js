/* The app is a shell that loads from the site, so a phone with no network used to
   sit on a blank window. This keeps the shell itself: pages answer from the
   network first and fall back to the last copy, while the built files, fonts and
   icons come from the cache and are refreshed in the background. */

const CACHE = "masareefy-shell-v1";
const SHELL = ["/", "/manifest.webmanifest", "/icon-192.png", "/icon-512.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => Promise.allSettled(SHELL.map((url) => cache.add(url))))
      .then(() => self.skipWaiting())
      .catch(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

function isAsset(pathname) {
  return (
    pathname.startsWith("/_build/") ||
    pathname.startsWith("/fonts/") ||
    pathname.startsWith("/assets/") ||
    /^\/(icon|favicon|masareef-icon)/.test(pathname) ||
    /\.(js|css|woff2?|png|svg|webp|jpg|ico)$/.test(pathname)
  );
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  // The API and the auth flow are never served from a cache.
  if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/_server")) return;

  if (isAsset(url.pathname)) {
    // Cache first: a cached file is instant, and the copy is refreshed quietly.
    event.respondWith(
      caches.match(request).then((hit) => {
        const network = fetch(request)
          .then((response) => {
            if (response && response.ok) {
              const copy = response.clone();
              caches.open(CACHE).then((cache) => cache.put(request, copy)).catch(() => {});
            }
            return response;
          })
          .catch(() => hit);
        return hit || network;
      }),
    );
    return;
  }

  // Pages: the network decides, the last copy answers when it cannot.
  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response && response.ok) {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put(request, copy)).catch(() => {});
        }
        return response;
      })
      .catch(async () => {
        const hit = await caches.match(request);
        if (hit) return hit;
        const shell = await caches.match("/");
        if (shell) return shell;
        return new Response("", { status: 504, statusText: "offline" });
      }),
  );
});
