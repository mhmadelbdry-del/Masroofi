import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { Capacitor, registerPlugin } from "@capacitor/core";

/**
 * The phone's own light/dark setting. Inside an Android WebView prefers-color-scheme
 * follows the app theme rather than the phone, so the shell asks the device directly.
 */
const SystemTheme = registerPlugin<{ get(): Promise<{ mode: "light" | "dark" }> }>("SystemTheme");

export type MasroofiTheme = "teal" | "pink" | "turquoise" | "amber" | "sketch";
export type ResolvedMode = "light" | "dark";
const THEME_CLASSES = ["theme-pink", "theme-turquoise", "theme-amber", "theme-sketch"] as const;

const STORAGE_KEY = "masroofi-theme";
const MODE_KEY = "masroofi-color-mode-v3";
const LEGACY_KEYS = ["masroofi-color-mode", "masroofi-color-mode-v2"];

/**
 * There is no permanent choice: the app follows the phone. Tapping the header button
 * holds a manual mode only until the phone's own mode changes, then the app follows
 * the phone again. The stored record keeps the phone mode we last saw so that rule
 * survives a restart.
 */
type ModeRecord = { override: ResolvedMode | null; device: ResolvedMode };

type ThemeContextValue = {
  theme: MasroofiTheme;
  setTheme: (theme: MasroofiTheme) => void;
  resolvedMode: ResolvedMode;
  toggleColorMode: () => void;
  following: boolean;
};

const ThemeContext = createContext<ThemeContextValue | null>(null);

function readTheme(): MasroofiTheme | null {
  if (typeof window === "undefined") return null;
  try {
    const value = window.localStorage.getItem(STORAGE_KEY);
    return value === "pink" || value === "teal" || value === "turquoise" || value === "amber" || value === "sketch"
      ? value
      : null;
  } catch {
    return null;
  }
}

function readRecord(device: ResolvedMode): ModeRecord {
  if (typeof window === "undefined") return { override: null, device };
  try {
    for (const key of LEGACY_KEYS) window.localStorage.removeItem(key);
    const raw = window.localStorage.getItem(MODE_KEY);
    if (!raw) return { override: null, device };
    const parsed = JSON.parse(raw) as { override?: string; device?: string };
    const override = parsed.override === "light" || parsed.override === "dark" ? parsed.override : null;
    const seen: ResolvedMode = parsed.device === "dark" ? "dark" : "light";
    // Kept as stored; the effect below spends it only once the phone itself reports a new mode.
    return { override, device: seen };
  } catch {
    return { override: null, device };
  }
}

function systemPrefersDark(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
  try {
    return window.matchMedia("(prefers-color-scheme: dark)").matches;
  } catch {
    return false;
  }
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<MasroofiTheme>(() => readTheme() ?? "teal");
  const [deviceDark, setDeviceDark] = useState<boolean>(() => systemPrefersDark());
  // Until the shell answers, the media query is only a guess: it must not spend a manual mode.
  const [deviceReady, setDeviceReady] = useState<boolean>(() => !Capacitor.isNativePlatform());
  const [record, setRecord] = useState<ModeRecord>(() =>
    readRecord(systemPrefersDark() ? "dark" : "light"),
  );

  // Follow the phone's setting.
  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    let query: MediaQueryList;
    try {
      query = window.matchMedia("(prefers-color-scheme: dark)");
    } catch {
      return;
    }
    const onChange = (event: MediaQueryListEvent) => setDeviceDark(event.matches);
    setDeviceDark(query.matches);
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }, []);

  // The device itself is the authority when the app runs inside the shell.
  useEffect(() => {
    if (!Capacitor.isNativePlatform() || !Capacitor.isPluginAvailable("SystemTheme")) return;
    const bridge = window as unknown as { __masroofiSystemTheme?: (mode: string) => void };
    bridge.__masroofiSystemTheme = (mode: string) => {
      setDeviceDark(mode === "dark");
      setDeviceReady(true);
    };
    void SystemTheme.get()
      .then((value) => {
        setDeviceDark(value.mode === "dark");
        setDeviceReady(true);
      })
      .catch(() => {
        /* Fall back to the media query. */
        setDeviceReady(true);
      });
    return () => {
      delete bridge.__masroofiSystemTheme;
    };
  }, []);

  const deviceMode: ResolvedMode = deviceDark ? "dark" : "light";

  // A change of the phone's own mode spends any manual override.
  useEffect(() => {
    if (!deviceReady) return;
    setRecord((current) => (current.device === deviceMode ? current : { override: null, device: deviceMode }));
  }, [deviceMode, deviceReady]);

  const resolvedMode: ResolvedMode = record.override ?? deviceMode;

  useEffect(() => {
    const root = document.documentElement;
    for (const name of THEME_CLASSES) root.classList.toggle(name, name === `theme-${theme}`);
    root.classList.toggle("theme-dark", resolvedMode === "dark");
    root.style.colorScheme = resolvedMode;
    try {
      window.localStorage.setItem(STORAGE_KEY, theme);
      window.localStorage.setItem(MODE_KEY, JSON.stringify({ override: record.override, device: record.device }));
    } catch {
      // Storage may be unavailable; everything still applies for this session.
    }
  }, [theme, resolvedMode, record]);

  const toggleColorMode = useCallback(() => {
    setRecord((current) => ({
      override: (current.override ?? (current.device === "dark" ? "dark" : "light")) === "dark" ? "light" : "dark",
      device: current.device,
    }));
  }, []);

  const value = useMemo(
    () => ({
      theme,
      setTheme: (next: MasroofiTheme) => setThemeState(next),
      resolvedMode,
      toggleColorMode,
      following: record.override === null,
    }),
    [theme, resolvedMode, toggleColorMode, record.override],
  );
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const value = useContext(ThemeContext);
  if (!value) throw new Error("useTheme must be used inside ThemeProvider");
  return value;
}
