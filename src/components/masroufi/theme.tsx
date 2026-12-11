import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { Capacitor, registerPlugin } from "@capacitor/core";

/**
 * The phone's own light/dark setting. Inside an Android WebView prefers-color-scheme
 * follows the app theme rather than the phone, so the shell asks the device directly.
 */
const SystemTheme = registerPlugin<{ get(): Promise<{ mode: "light" | "dark" }> }>("SystemTheme");

export type MasroofiTheme = "teal" | "pink" | "blue" | "amber";
const THEME_CLASSES = ["theme-pink", "theme-blue", "theme-amber"] as const;
export type ColorMode = "system" | "light" | "dark";
export type ResolvedMode = "light" | "dark";

const STORAGE_KEY = "masroofi-theme";
const MODE_KEY = "masroofi-color-mode";

type ThemeContextValue = {
  theme: MasroofiTheme;
  setTheme: (theme: MasroofiTheme) => void;
  colorMode: ColorMode;
  resolvedMode: ResolvedMode;
  setColorMode: (mode: ColorMode) => void;
  toggleColorMode: () => void;
};

const ThemeContext = createContext<ThemeContextValue | null>(null);

function readTheme(): MasroofiTheme | null {
  if (typeof window === "undefined") return null;
  try {
    const value = window.localStorage.getItem(STORAGE_KEY);
    return value === "pink" || value === "teal" || value === "blue" || value === "amber" ? value : null;
  } catch {
    return null;
  }
}

function readColorMode(): ColorMode {
  if (typeof window === "undefined") return "system";
  try {
    const value = window.localStorage.getItem(MODE_KEY);
    return value === "light" || value === "dark" ? value : "system";
  } catch {
    return "system";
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
  const [colorMode, setColorModeState] = useState<ColorMode>(() => readColorMode());
  const [systemDark, setSystemDark] = useState<boolean>(() => systemPrefersDark());

  // Follow the phone's setting while the user has not chosen a mode.
  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    let query: MediaQueryList;
    try {
      query = window.matchMedia("(prefers-color-scheme: dark)");
    } catch {
      return;
    }
    const onChange = (event: MediaQueryListEvent) => setSystemDark(event.matches);
    setSystemDark(query.matches);
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }, []);

  // Ask the device once, and let the shell push changes while the app stays open.
  useEffect(() => {
    
    if (!Capacitor.isNativePlatform() || !Capacitor.isPluginAvailable("SystemTheme")) return;
    const bridge = window as unknown as { __masroofiSystemTheme?: (mode: string) => void };
    bridge.__masroofiSystemTheme = (mode: string) => setSystemDark(mode === "dark");
    void SystemTheme.get()
      .then((value) => setSystemDark(value.mode === "dark"))
      .catch(() => {
        /* Fall back to the media query. */
      });
    return () => {
      delete bridge.__masroofiSystemTheme;
    };
  }, []);

  const resolvedMode: ResolvedMode = colorMode === "system" ? (systemDark ? "dark" : "light") : colorMode;

  useEffect(() => {
    const root = document.documentElement;
    for (const name of THEME_CLASSES) root.classList.toggle(name, name === `theme-${theme}`);
    root.classList.toggle("theme-dark", resolvedMode === "dark");
    root.style.colorScheme = resolvedMode;
    try {
      window.localStorage.setItem(STORAGE_KEY, theme);
    } catch {
      // Storage may be unavailable; the theme still applies for this session.
    }
  }, [theme, resolvedMode]);

  const setColorMode = useCallback((next: ColorMode) => {
    setColorModeState(next);
    try {
      if (next === "system") window.localStorage.removeItem(MODE_KEY);
      else window.localStorage.setItem(MODE_KEY, next);
    } catch {
      // Storage may be unavailable; the choice still applies for this session.
    }
  }, []);

  const toggleColorMode = useCallback(() => {
    setColorMode(resolvedMode === "dark" ? "light" : "dark");
  }, [resolvedMode, setColorMode]);

  const value = useMemo(
    () => ({
      theme,
      setTheme: (next: MasroofiTheme) => setThemeState(next),
      colorMode,
      resolvedMode,
      setColorMode,
      toggleColorMode,
    }),
    [theme, colorMode, resolvedMode, setColorMode, toggleColorMode],
  );
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const value = useContext(ThemeContext);
  if (!value) throw new Error("useTheme must be used inside ThemeProvider");
  return value;
}
