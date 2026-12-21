/* The app is a shell that loads from the site, so a phone with no network used to
   land on an error screen the moment a screen it had not opened yet asked for its
   chunk. Two things keep that from happening:

   1. On install the worker reads /sw-assets.json — every file the build produced,
      written at build time — and caches all of it. A chunk nobody has opened yet
      is already on the phone.
   2. Anything the app asks for that is not on that list is cached the first time
      it comes back from the network, so a file added later is kept too.

   Pages answer from the network first and fall back to the last copy. The API and
   the auth flow are never served from a cache. */

const VERSION = "v3";
const FILES = `masareefy-files-${VERSION}`;
const PAGES = `masareefy-pages-${VERSION}`;
const CORE = ["/", "/manifest.webmanifest", "/icon-192.png", "/icon-512.png"];
const PAGE_TIMEOUT = 6000;

const OFFLINE_HTML = `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>مصاريفي</title><style>
html,body{margin:0;height:100%}
body{display:flex;align-items:center;justify-content:center;background:#0b3f3c;color:#eaf5f2;
font-family:system-ui,-apple-system,"Segoe UI",sans-serif;text-align:center;padding:24px}
h1{font-size:18px;margin:0 0 8px}p{font-size:14px;margin:0;color:#a8c9c2}
</style></head><body><div><h1>مفيش نت</h1>
<p>افتح الشبكة وجرّب تاني — دفترك محفوظ على الجهاز.</p></div></body></html>`;

function offlinePage() {
  return new Response(OFFLINE_HTML, {
    status: 200,
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" },
  });
}

async function listFromBuild() {
  try {
    const response = await fetch("/sw-assets.json", { cache: "no-store" });
    if (!response.ok) return [];
    const list = await response.json();
    return Array.isArray(list) ? list.filter((url) => typeof url === "string") : [];
  } catch {
    return [];
  }
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(FILES);
      const urls = new Set([...CORE, ...(await listFromBuild())]);
      // One missing file must not fail the whole install: allSettled, then claim.
      await Promise.allSettled([...urls].map((url) => cache.add(url)));
      await self.skipWaiting();
    })().catch(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys.filter((key) => key !== FILES && key !== PAGES).map((key) => caches.delete(key)),
      );
      await self.clients.claim();
      // A new build is in charge: tell every open page so it reloads once onto the
      // new bundle instead of keeping the old one for the rest of the session.
      const windows = await self.clients.matchAll({ type: "window" });
      windows.forEach((client) => client.postMessage({ type: "masroofi-sw-updated" }));
    })(),
  );
});

function bypass(pathname) {
  return (
    pathname.startsWith("/api/") ||
    pathname.startsWith("/_server") ||
    pathname.startsWith("/auth/")
  );
}

function withTimeout(promise, ms) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("timeout")), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

async function page(request) {
  const cache = await caches.open(PAGES);
  try {
    const response = await withTimeout(fetch(new Request(request, { cache: "no-store" })), PAGE_TIMEOUT);
    if (response && response.ok) {
      cache.put(request, response.clone()).catch(() => {});
    }
    return response;
  } catch {
    const hit = await cache.match(request);
    if (hit) return hit;
    // Same shell, any route: the app reads the path itself once it is running.
    const shell = (await caches.match("/", { ignoreSearch: true })) || (await caches.match("/"));
    if (shell) return shell;
    return offlinePage();
  }
}

async function file(request) {
  const hit = await caches.match(request);
  if (hit) return hit;
  try {
    const response = await fetch(request);
    if (response && response.ok) {
      const cache = await caches.open(FILES);
      cache.put(request, response.clone()).catch(() => {});
    }
    return response;
  } catch (error) {
    const loose = await caches.match(request, { ignoreSearch: true });
    if (loose) return loose;
    throw error;
  }
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (bypass(url.pathname)) return;

  if (request.mode === "navigate") {
    event.respondWith(page(request));
    return;
  }
  event.respondWith(file(request));
});
