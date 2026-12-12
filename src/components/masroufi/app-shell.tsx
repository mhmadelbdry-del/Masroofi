import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { useEffect, useRef } from "react";
import { ClipboardList, LayoutGrid, Moon, Receipt, Scale, Settings, Sun } from "lucide-react";
import { cn } from "@/lib/utils";
import { useSnapshot } from "@/lib/masroufi/hooks";
import { syncBars } from "@/lib/masroufi/bars";
import { installAndroidBackHandler } from "@/lib/masroufi/android-back";
import { installTabSwipe } from "@/lib/masroufi/tab-swipe";
import { initializePushNotifications } from "@/lib/masroufi/push-client";
import { Logo } from "./logo";
import { PendingBankExpense } from "./pending-bank-expense";
import { PendingBankSms } from "./pending-bank-sms";
import { MemberDot } from "./member-dot";
import { useTheme } from "./theme";

const TABS = [
  { to: "/", label: "ملخص الشهر", icon: LayoutGrid },
  { to: "/expenses", label: "المصروفات", icon: Receipt },
  { to: "/budget", label: "حدود الميزانية", icon: Scale },
  { to: "/home-requests", label: "طلبات المنزل", icon: ClipboardList },
] as const;

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const { data } = useSnapshot();
  const me = data?.me;
  useEffect(() => installAndroidBackHandler(), []);

  // Swiping sideways moves between the four tabs, the way they sit on screen.
  const navigate = useNavigate();
  const pageRef = useRef<HTMLElement>(null);
  const tabIndex = TABS.findIndex((tab) => tab.to === pathname);
  const tabIndexRef = useRef(tabIndex);
  tabIndexRef.current = tabIndex;
  useEffect(() => {
    const element = pageRef.current;
    if (!element) return;
    return installTabSwipe({
      element,
      index: () => tabIndexRef.current,
      count: TABS.length,
      go: (next) => navigate({ to: TABS[next].to }),
    });
  }, [navigate]);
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
              <MemberDot name={me.name} size="sm" active />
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

      <main ref={pageRef} className="flex-1 px-4 pt-4 pb-32" style={{ touchAction: "pan-y" }}>
        {me ? <PendingBankSms /> : null}
        {me ? <PendingBankExpense /> : null}
        {children}
      </main>

      <nav className="app-nav pointer-events-none fixed inset-x-0 bottom-0 z-30 flex justify-center px-4">
        <div className="nav-float pointer-events-auto flex w-full max-w-md items-center justify-around rounded-xl px-2 py-2">
          {TABS.map((tab) => {
            const active = pathname === tab.to;
            const Icon = tab.icon;
            return (
              <Link
                key={tab.to}
                to={tab.to}
                preload="viewport"
                className={cn(
                  "flex min-h-11 min-w-20 flex-1 flex-col items-center justify-center gap-0.5 rounded-lg px-2 py-1 text-xs font-medium transition-colors duration-150",
                  active ? "bg-primary-soft text-primary" : "text-subtle hover:text-fg",
                )}
              >
                <Icon className="size-5" strokeWidth={active ? 2.2 : 1.8} />
                {tab.label}
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
