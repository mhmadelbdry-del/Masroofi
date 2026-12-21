import { createRootRoute, HeadContent, Outlet, Scripts } from "@tanstack/react-router";
import { useEffect } from "react";
import { createServerFn } from "@tanstack/react-start";
import { AuthProvider } from "@/lib/auth/provider";
import { PreviewHostBridge } from "@/components/preview-host-bridge";
import { AppProviders } from "@/components/masroufi/providers";
import appCss from "../styles.css?url";

const APP_NAME = "مصاريفي";

const fetchSessionUser = createServerFn({ method: "GET" }).handler(async () => {
  const { getSessionUser } = await import("@/lib/auth/verify.server");
  const u = await getSessionUser();
  return u ? { id: u.id, email: u.email } : null;
});

export const Route = createRootRoute({
  // SSR keeps its session context. Client gates use the live auth client;
  // data functions still verify the session on the server independently.
  beforeLoad: async () => ({ sessionUser: typeof window === "undefined" ? await fetchSessionUser() : null }),
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      // The shell paints its own header behind the status bar (see .app-header and the
      // native insets), which only applies when the page is allowed under the cutout.
      { name: "viewport", content: "width=device-width, initial-scale=1, viewport-fit=cover" },
      { title: APP_NAME },
      { name: "theme-color", content: "#0B3F3C" },
      { name: "description", content: "دفتر مصروفات البيت — محمد وإسراء، متزامن على الجوالين." },
      // Share cards. We emit them ourselves now that the platform injector is gone.
      { property: "og:title", content: "مصاريفي — تتبع مصروفاتك" },
      {
        property: "og:description",
        content: "دفتر مصروفات البيت: سجّل مصروفك، شوف الباقي من ميزانيتك، واعرف فلوسك رايحة فين.",
      },
      { property: "og:type", content: "website" },
      { property: "og:locale", content: "ar_EG" },
      { property: "og:site_name", content: APP_NAME },
      { name: "twitter:card", content: "summary" },
      { name: "twitter:title", content: "مصاريفي — تتبع مصروفاتك" },
      {
        name: "twitter:description",
        content: "دفتر مصروفات البيت: سجّل مصروفك، شوف الباقي من ميزانيتك، واعرف فلوسك رايحة فين.",
      },
    ],
    links: [
      { rel: "icon", type: "image/svg+xml", href: "/favicon.svg" },
      { rel: "icon", type: "image/png", href: "/icon-192.png" },
      { rel: "icon", type: "image/x-icon", href: "/favicon.ico" },
      { rel: "stylesheet", href: appCss },
      { rel: "manifest", href: "/manifest.webmanifest" },
      { rel: "apple-touch-icon", href: "/masareef-icon.png" },
      { rel: "preload", as: "font", type: "font/woff2", crossOrigin: "anonymous", href: "/fonts/aref-ruqaa-verse.woff2" },
      { rel: "preload", as: "font", type: "font/woff2", crossOrigin: "anonymous", href: "/fonts/aref-ruqaa-author.woff2" },
      { rel: "preload", as: "font", type: "font/woff2", crossOrigin: "anonymous", href: "/fonts/naskh-mark.woff2" },
      { rel: "preload", as: "font", type: "font/woff2", crossOrigin: "anonymous", href: "/fonts/plex-arabic-splash.woff2" },
      { rel: "preload", as: "font", type: "font/woff2", crossOrigin: "anonymous", href: "/fonts/plex-arabic-400-arabic.woff2" },
      { rel: "preload", as: "font", type: "font/woff2", crossOrigin: "anonymous", href: "/fonts/plex-arabic-400-latin.woff2" },
      { rel: "preload", as: "font", type: "font/woff2", crossOrigin: "anonymous", href: "/fonts/plex-arabic-600-arabic.woff2" },
    ],
  }),
  component: RootDocument,
});

function RootDocument() {
  // The shell's launch cover waits for this: marked two frames after the first paint,
  // so it means "something of the page is really on the glass", not "the DOM parsed".
  // The shell itself is cached, so the app opens with no network at all. Only in a
  // production build: a cached dev bundle would hide every change he makes.
  useEffect(() => {
    if (!import.meta.env.PROD) return;
    if (!("serviceWorker" in navigator)) return;
    const register = () => {
      void navigator.serviceWorker.register("/sw.js").catch(() => {});
    };
    if (document.readyState === "complete") register();
    else window.addEventListener("load", register, { once: true });
  }, []);

  useEffect(() => {
    if (!import.meta.env.PROD) return;
    if (!("serviceWorker" in navigator)) return;
    // The worker posts this when a newer build takes over. Without it a phone that
    // stays open keeps the bundle it started with, and a deploy never reaches it.
    const onMessage = (event: MessageEvent) => {
      if (event.data?.type !== "masroofi-sw-updated") return;
      if (sessionStorage.getItem("masroofi-sw-reloaded") === "1") return;
      sessionStorage.setItem("masroofi-sw-reloaded", "1");
      window.location.reload();
    };
    navigator.serviceWorker.addEventListener("message", onMessage);
    return () => navigator.serviceWorker.removeEventListener("message", onMessage);
  }, []);

  useEffect(() => {
    let inner = 0;
    const outer = requestAnimationFrame(() => {
      inner = requestAnimationFrame(() => document.documentElement.setAttribute("data-masroofi-painted", "ready"));
    });
    return () => {
      cancelAnimationFrame(outer);
      cancelAnimationFrame(inner);
    };
  }, []);
  return (
    <html lang="ar" dir="rtl" className="antialiased" suppressHydrationWarning>
      <head>
        <HeadContent />
        {/* Applies the saved accent and the phone's light/dark setting before first paint. */}
        <script
          dangerouslySetInnerHTML={{
            __html:
              '(function(){try{var d=document.documentElement;var markPaint=function(){requestAnimationFrame(function(){requestAnimationFrame(function(){try{d.setAttribute("data-masroofi-painted","ready")}catch(e){}})})};if(document.readyState==="loading"){document.addEventListener("DOMContentLoaded",markPaint)}else{markPaint()}}catch(e){}try{var d2=document.documentElement;var t=localStorage.getItem("masroofi-theme");if(t==="pink"||t==="turquoise"||t==="amber")d.classList.add("theme-"+t);var dev=window.matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light";var dark=dev==="dark";try{var r=JSON.parse(localStorage.getItem("masroofi-color-mode-v3")||"null");if(r&&r.device===dev&&(r.override==="dark"||r.override==="light"))dark=r.override==="dark";}catch(e){}if(dark)d.classList.add("theme-dark");d2.style.colorScheme=dark?"dark":"light";}catch(e){}})();',
          }}
        />
      </head>
      <body className="min-h-dvh bg-bg text-fg">
        <PreviewHostBridge />
        <AuthProvider>
          <AppProviders>
            <Outlet />
          </AppProviders>
        </AuthProvider>
        <Scripts />
      </body>
    </html>
  );
}





