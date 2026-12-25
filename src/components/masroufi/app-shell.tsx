import { ConfirmHost } from "@/components/ui/confirm";
import { UpdateOffer } from "./update-offer";
import { Link, useRouter, useRouterState } from "@tanstack/react-router";
import { memo, useEffect, useRef, useState } from "react";
import { ClipboardList, LayoutGrid, LineChart, Moon, Receipt, Scale, Settings, Sun } from "lucide-react";
import { cn } from "@/lib/utils";
import { useOfflineSync, useSnapshot } from "@/lib/masroufi/hooks";
import { syncBars } from "@/lib/masroufi/bars";
import { installAndroidBackHandler } from "@/lib/masroufi/android-back";
import { cairoParts } from "@/lib/masroufi/format";
import { useMonth } from "@/lib/masroufi/month-store";
import { installTabPager, placeStrip, TAB_SLIDE_MS, takeStripFrom } from "@/lib/masroufi/tab-swipe";
import { SummaryView } from "./summary-view";
import { ExpensesView } from "./expenses-view";
import { BudgetView } from "./budget-view";
import { HomeRequestsView } from "./home-requests-view";
import { AnalyticsView } from "./analytics-view";
import { OfflineBar } from "./offline-bar";
import { initializePushNotifications } from "@/lib/masroufi/push-client";
import { Logo } from "./logo";
import { PendingBankExpense } from "./pending-bank-expense";
import { PendingBankSms } from "./pending-bank-sms";
import { takeLaunchTarget } from "@/lib/masroufi/bank-sms";
import { MemberDot } from "./member-dot";
import { useTheme } from "./theme";

const TABS = [
  { to: "/", label: "ملخص الشهر", icon: LayoutGrid },
  { to: "/expenses", label: "المصروفات", icon: Receipt },
  { to: "/budget", label: "حدود الميزانية", icon: Scale },
  { to: "/home-requests", label: "طلبات المنزل", icon: ClipboardList },
  { to: "/analytics", label: "تحليل", icon: LineChart },
] as const;

/**
 * The four tabs, mounted together, in the order of the bottom bar. They are built
 * once when the app opens and never rebuilt again: changing tab only moves the
 * strip, and a page whose own data has not changed is not rendered again.
 */
const PAGES = [SummaryView, ExpensesView, BudgetView, HomeRequestsView, AnalyticsView].map((Page) => memo(Page));

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  // The app itself is on screen: the shell's launch cover must not wait for a splash
  // that this session never showed.
  useEffect(() => {
    let inner = 0;
    const outer = requestAnimationFrame(() => {
      inner = requestAnimationFrame(() => document.documentElement.setAttribute("data-masroofi-app", "ready"));
    });
    return () => {
      cancelAnimationFrame(outer);
      cancelAnimationFrame(inner);
      document.documentElement.removeAttribute("data-masroofi-app");
    };
  }, []);
  const { data } = useSnapshot();
  // Anything saved while the network was gone goes out the moment it is back.
  useOfflineSync();
  const me = data?.me;
  const backRouter = useRouter();
  useEffect(
    () =>
      installAndroidBackHandler({
        goHome: () => void backRouter.navigate({ to: "/", replace: true }),
        tabPaths: TABS.map((tab) => tab.to),
      }),
    [backRouter],
  );

  // The month was read once when the app loaded. A phone left open across a month
  // boundary kept showing the old month, and new expenses were filed into it.
  useEffect(() => {
    const sync = () => {
      if (document.visibilityState !== "visible") return;
      const state = useMonth.getState();
      const current = cairoParts();
      if (!state.pinned && (state.year !== current.year || state.month !== current.month)) {
        state.followCurrentMonth();
      }
    };
    document.addEventListener("visibilitychange", sync);
    window.addEventListener("focus", sync);
    return () => {
      document.removeEventListener("visibilitychange", sync);
      window.removeEventListener("focus", sync);
    };
  }, []);

  // The Android shell watches this to know the page really drew, so it never covers
  // a working screen and never leaves a blank one behind.
  useEffect(() => {
    document.documentElement.setAttribute("data-masroufi-painted", "ready");
  }, []);

  // The four tabs sit side by side in one strip that follows his finger.
  const pageRef = useRef<HTMLElement>(null);
  const stripRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  // Which tab is showing. It follows the route when the router moves (a link
  // inside a page, the back button, opening the app on a tab), and changes on its
  // own when he swipes or taps the bar: rebuilding the whole shell for a tab change
  // is what made the swipe stutter, and the four pages are already on screen.
  const routeTab = TABS.findIndex((tab) => tab.to === pathname);
  const [tabIndex, setTabIndex] = useState(routeTab);
  const tabIndexRef = useRef(tabIndex);
  tabIndexRef.current = tabIndex;
  const lastPath = useRef(pathname);

  const goTab = (next: number, options?: { slide?: boolean }) => {
    if (next < 0 || next >= TABS.length || next === tabIndexRef.current) return;
    tabIndexRef.current = next;
    const commit = () => {
      setTabIndex(next);
      try {
        // The address stays honest, without asking the router to render the page again.
        // A tab is a place, not a step: replacing the entry keeps back for leaving the
        // app instead of walking it through every tab he happened to visit.
        window.history.replaceState(window.history.state, "", TABS[next].to);
      } catch {
        /* the address is cosmetic; the tab has already changed */
      }
    };
    // The pages are already on screen, so the strip can move right here, on the next
    // frame, with its content travelling with it.
    // Both pages are the same scroller, so the move starts at the top of both: the
    // tab he leaves and the tab he lands on never share a scroll offset.
    window.scrollTo({ top: 0, behavior: "auto" });
    // The move starts on the frame after the new page has been laid out, so the first
    // thing he sees travelling is a drawn page, not one still being built.
    const track = trackRef.current;
    const width = widthRef.current || window.innerWidth;
    if (track) track.style.willChange = "transform";
    // A tap is a switch, not a journey. The target page is placed with no transition,
    // on this frame: the strip never travels, so there is no frame in which the page
    // he is landing on is half rasterised. A swipe still drags the strip with the
    // finger and keeps its own animated commit.
    placeStrip(track, width, next, false);
    // The bar lights up on the same frame as the movement, not when the page is
    // rebuilt: it is a CSS change on the button itself, so it costs nothing.
    highlightTab(next);
    placedRef.current = next;
    if (!options?.slide) {
      commit();
      return;
    }
    // (kept for a caller that explicitly asks for the slide)
    // A tap commits the same way a swipe does: the strip finishes its slide first and
    // the shell is rebuilt after it. Rebuilding the shell inside the tap held the main
    // thread for the whole slide, so the browser had no frame to animate and the move
    // arrived as one jump with the content after it.
    window.clearTimeout(slideTimer.current);
    slideTimer.current = window.setTimeout(() => {
      if (tabIndexRef.current === next) commit();
    }, TAB_SLIDE_MS + 16);
  };

  // «سجّلها» on the bank notification opens the app: land on the month tab with that
  // transaction first, whether the app was closed or only in the background.
  const goTabRef = useRef(goTab);
  goTabRef.current = goTab;
  const router = useRouter();
  useEffect(() => {
    let stopped = false;
    const check = async () => {
      const target = await takeLaunchTarget();
      if (stopped || !target) return;
      if (window.location.pathname !== "/") void router.navigate({ to: "/" });
      goTabRef.current(0);
      window.dispatchEvent(new CustomEvent("masroufi:bank-sms-launch", { detail: target }));
    };
    void check();
    const onVisible = () => {
      if (document.visibilityState === "visible") void check();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stopped = true;
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [router]);

  useEffect(() => {
    if (lastPath.current === pathname) return;
    lastPath.current = pathname;
    if (routeTab < 0) return;
    tabIndexRef.current = routeTab;
    setTabIndex(routeTab);
  }, [pathname, routeTab]);

  const [startFrom] = useState(() => takeStripFrom());
  // Which tab the strip was showing, so the very first placement does not animate
  // and a tap afterwards does.
  const previousTab = useRef(tabIndex);
  // The tab the strip has already been moved to, so the effect below does not move
  // it a second time.
  const placedRef = useRef<number | null>(null);
  const slideTimer = useRef(0);
  const pageRefs = useRef<(HTMLDivElement | null)[]>([]);
  // The strip's width and each page's height are watched once and remembered. A tap
  // on the bar used to read both while the styles were dirty, which forced the
  // browser to lay out all five pages inside the tap; that is the pause he felt.
  const widthRef = useRef(0);
  const heightsRef = useRef<number[]>([]);
  const navRef = useRef<HTMLDivElement>(null);

  /**
   * Moves the mark on the bottom bar to the tab the strip is closest to, while the
   * finger is still down. It writes the same classes React would write, so nothing
   * re-renders mid-gesture and the bar never lags behind the page.
   */
  const highlightTab = (next: number) => {
    const nav = navRef.current;
    if (!nav) return;
    nav.querySelectorAll<HTMLElement>("[data-tab]").forEach((item, i) => {
      const on = i === next;
      item.dataset.active = on ? "true" : "false";
      item.querySelector("svg")?.setAttribute("stroke-width", on ? "2.2" : "1.8");
    });
  };

  /**
   * Every tab name stays on one line: the name that does not fit its own button gets
   * a smaller face instead of a second line, so the bar keeps one height at every
   * width. Measured once on mount, on a width change and when the font arrives, never
   * inside a tap.
   */
  useEffect(() => {
    const nav = navRef.current;
    if (!nav) return;
    const fit = () => {
      nav.querySelectorAll<HTMLElement>("[data-tab]").forEach((item) => {
        const label = item.querySelector<HTMLElement>("[data-label]");
        if (!label) return;
        const available = item.clientWidth - 6;
        let size = 11;
        label.style.fontSize = `${size}px`;
        // The span is inline-block, so its width is the words themselves and not the
        // button: that is what makes this a measurement of the text.
        while (size > 7 && label.getBoundingClientRect().width > available) {
          size -= 0.5;
          label.style.fontSize = `${size}px`;
        }
      });
    };
    fit();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(fit);
    observer.observe(nav);
    void document.fonts?.ready.then(fit).catch(() => {});
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const element = stripRef.current;
    const track = trackRef.current;
    if (!element || !track) return;
    return installTabPager({
      element,
      track,
      index: () => tabIndexRef.current,
      count: TABS.length,
      go: (next) => goTab(next),
      highlight: (next) => highlightTab(next),
    });
    // goTab is recreated each render but reads the live tab from a ref, so the
    // pager is installed once and never re-attached mid-gesture.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // A swipe hands over the strip where his finger left it, and it finishes the move
  // from there. A tap on the bar is a straight switch, the way the tabs behave in
  // Telegram: no page slides through another one just because he tapped.
  useEffect(() => {
    const track = trackRef.current;
    if (tabIndex < 0 || !track) return;
    if (placedRef.current === tabIndex) {
      placedRef.current = null;
      previousTab.current = tabIndex;
      return;
    }
    const width = widthRef.current || window.innerWidth;
    // Where his finger let go of the strip, read once per tab change.
    const from = takeStripFrom() ?? startFrom;
    // The strip comes back already at rest where the move ended, so it is placed
    // in position with no work and no jump.
    if (from === null || Math.abs(from - tabIndex * width) < 1) {
      // A tap slides the strip to the tab instead of jumping to it. Jumping asked the
      // browser to draw a whole page in a single frame, and that one frame was the
      // pause he felt on the bar; sliding draws it as it moves, exactly like a swipe
      // that he says is smooth. The first placement of a fresh shell never animates.
      const first = previousTab.current === tabIndex;
      previousTab.current = tabIndex;
      placeStrip(track, width, tabIndex, !first);
      return;
    }
    previousTab.current = tabIndex;
    track.style.transition = "none";
    track.style.transform = `translate3d(${from.toFixed(1)}px, 0, 0)`;
    let second = 0;
    const first = requestAnimationFrame(() => {
      second = requestAnimationFrame(() => placeStrip(track, width, tabIndex, true));
    });
    return () => {
      cancelAnimationFrame(first);
      cancelAnimationFrame(second);
    };
  }, [tabIndex, startFrom]);

  // Only the tab he is on sets the height, so a short page does not leave empty
  // space below it just because a longer one is mounted beside it. Every page is
  // watched from the moment the shell is built, so a tap writes the height it
  // already knows instead of measuring the page it is about to show.
  useEffect(() => {
    const track = trackRef.current;
    if (!track) return;
    const applyKnown = () => {
      const height = heightsRef.current[tabIndexRef.current];
      if (height != null) track.style.height = `${height}px`;
    };
    applyKnown();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const index = pageRefs.current.indexOf(entry.target as HTMLDivElement);
        if (index < 0) continue;
        const height = entry.contentRect.height;
        heightsRef.current[index] = height;
        if (index === tabIndexRef.current) track.style.height = `${height}px`;
      }
    });
    for (const page of pageRefs.current) if (page) observer.observe(page);
    return () => observer.disconnect();
  }, []);

  // One watch on the strip keeps its width at hand for taps, the resize handler and
  // the first paint, so none of them has to ask the browser mid-gesture.
  useEffect(() => {
    const strip = stripRef.current;
    if (!strip) return;
    const read = () => {
      widthRef.current = strip.clientWidth || window.innerWidth;
      if (tabIndexRef.current < 0) return;
      placeStrip(trackRef.current, widthRef.current, tabIndexRef.current, false);
    };
    read();
    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", read);
      return () => window.removeEventListener("resize", read);
    }
    const observer = new ResizeObserver(read);
    observer.observe(strip);
    return () => observer.disconnect();
  }, []);

  // The tab he moved to sets the strip's height from the size already watched, so a
  // tap never measures the page it is about to show.
  useEffect(() => {
    const track = trackRef.current;
    const height = heightsRef.current[tabIndex];
    if (!track || height == null) return;
    track.style.height = `${height}px`;
  }, [tabIndex]);

  const { setTheme, resolvedMode, toggleColorMode, theme } = useTheme();

  // Keep the phone's own bars in the colour of the surface that touches them.
  useEffect(() => {
    void syncBars(resolvedMode === "dark");
    const onVisible = () => {
      if (document.visibilityState === "visible") void syncBars(resolvedMode === "dark");
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [theme, resolvedMode]);

  useEffect(() => {
    if (!me || !data?.members.length) return;
    try {
      if (!window.localStorage.getItem("masroofi-theme")) {
        setTheme(me.memberId === data.members[0]?.id ? "teal" : "pink");
      }
    } catch {
      setTheme(me.memberId === data.members[0]?.id ? "teal" : "pink");
    }
  }, [data?.members, me, setTheme]);

  useEffect(() => {
    void initializePushNotifications().catch(() => {
      /* Push service is optional; SMS settings remain usable. */
    });
  }, []);

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-lg flex-col bg-bg">
      <header className="app-header sticky top-0 z-30 flex items-center justify-between gap-3 border-b border-border/70 bg-bg px-4 py-3">
        <Logo withWord size="sm" />
        <div className="flex items-center gap-1.5">
          {me ? (
            <span className="flex items-center gap-2 rounded-full bg-surface py-1 pr-1 pl-3 shadow-card">
              <span className="text-xs font-medium text-muted">{me.name}</span>
              <MemberDot name={me.name} gender={me.gender} size="sm" active />
            </span>
          ) : null}
          <button
            type="button"
            onClick={toggleColorMode}
            aria-label={resolvedMode === "dark" ? "الوضع النهاري" : "الوضع الليلي"}
            title={resolvedMode === "dark" ? "الوضع النهاري" : "الوضع الليلي"}
            aria-pressed={resolvedMode === "dark"}
            className="grid size-11 place-items-center rounded-full text-muted hover:bg-bg-warm"
          >
            {resolvedMode === "dark" ? <Sun className="size-5" /> : <Moon className="size-5" />}
          </button>
          <Link
            to="/settings"
            preload="viewport"
            className={cn(
              "grid size-11 place-items-center rounded-full text-muted hover:bg-bg-warm",
              pathname === "/settings" && "bg-primary-soft text-primary",
            )}
            aria-label="الإعدادات"
          >
            <Settings className="size-5" />
          </Link>
        </div>
      </header>

      <OfflineBar />
      <main ref={pageRef} className="flex-1 pt-4 pb-32" style={{ touchAction: "pan-y" }}>
        <div className="px-4">
          {me ? <PendingBankSms /> : null}
          {me ? <PendingBankExpense /> : null}
        </div>
        {tabIndex >= 0 ? (
          <div ref={stripRef} className="overflow-hidden">
            <div
              ref={trackRef}
              className="flex items-start"
              style={{
                willChange: "transform",
                ...(startFrom === null
                  ? null
                  : { transform: `translate3d(${startFrom.toFixed(1)}px, 0, 0)`, transition: "none" }),
              }}
            >
              {PAGES.map((Page, i) => (
                <div
                  key={TABS[i].to}
                  ref={(node) => {
                    pageRefs.current[i] = node;
                  }}
                  data-page-layer={TABS[i].to}
                  className="w-full shrink-0 px-4"
                  style={{ willChange: "transform", transform: "translateZ(0)" }}
                  aria-hidden={i !== tabIndex}
                >
                  <Page />
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div className="px-4">{children}</div>
        )}
      </main>

      {/* The tab icons take their colour from these, so each one carries a gradient
          top to bottom and reads as raised rather than flat. */}
      <svg aria-hidden="true" focusable="false" width="0" height="0" className="absolute">
        <defs>
          <linearGradient id="nav-icon-idle" gradientUnits="userSpaceOnUse" x1="0" y1="2" x2="0" y2="22">
            <stop offset="0%" stopColor="#96a09b" />
            <stop offset="45%" stopColor="#8a938f" />
            <stop offset="100%" stopColor="#7b8580" />
          </linearGradient>
          <linearGradient id="nav-icon-active" gradientUnits="userSpaceOnUse" x1="0" y1="2" x2="0" y2="22">
            <stop offset="0%" stopColor="#1a7c75" />
            <stop offset="45%" stopColor="#0e6b66" />
            <stop offset="100%" stopColor="#0a5b57" />
          </linearGradient>
          <linearGradient id="nav-icon-idle-dark" gradientUnits="userSpaceOnUse" x1="0" y1="2" x2="0" y2="22">
            <stop offset="0%" stopColor="#79847f" />
            <stop offset="45%" stopColor="#6f7a76" />
            <stop offset="100%" stopColor="#616c68" />
          </linearGradient>
          <linearGradient id="nav-icon-active-dark" gradientUnits="userSpaceOnUse" x1="0" y1="2" x2="0" y2="22">
            <stop offset="0%" stopColor="#5fd8ce" />
            <stop offset="45%" stopColor="#33b3a9" />
            <stop offset="100%" stopColor="#1d837b" />
          </linearGradient>
        </defs>
      </svg>

      <nav className="app-nav pointer-events-none fixed inset-x-0 bottom-0 z-30 flex justify-center px-2">
        <div
          ref={navRef}
          className="nav-float pointer-events-auto flex w-full max-w-md items-stretch justify-between gap-1 rounded-xl px-1.5 py-2"
        >
          {TABS.map((tab, i) => {
            const active = tabIndex === i;
            const Icon = tab.icon;
            return (
              <Link
                key={tab.to}
                to={tab.to}
                data-tab={tab.to}
                onClick={(event) => {
                  if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey) return;
                  event.preventDefault();
                  goTab(i, { slide: true });
                }}
                preload="viewport"
                data-active={active ? "true" : "false"}
                className="nav-item flex h-11 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 overflow-hidden rounded-[10px] px-0 py-1 text-center text-[11px] font-medium leading-tight transition-[color,box-shadow,transform] duration-150"
              >
                <span className="nav-icon grid shrink-0 place-items-center">
                  <Icon className="size-5 shrink-0" strokeWidth={active ? 2.2 : 1.8} />
                </span>
                <span data-label className="inline-block whitespace-nowrap text-center">{tab.label}</span>
              </Link>
            );
          })}
        </div>
      </nav>
      <ConfirmHost />
      <UpdateOffer />
    </div>
  );
}
