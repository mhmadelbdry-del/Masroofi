import { Capacitor, registerPlugin } from "@capacitor/core";

type BarsResult = { insetTop: number; insetBottom: number };

const Bars = registerPlugin<{
  apply(options: { statusBar: string; navBar: string; darkIcons: boolean }): Promise<BarsResult>;
}>("Bars");

function cssColour(name: string, fallback: string): string {
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  // The bar APIs want #rrggbb; the theme tokens are already hex.
  return /^#[0-9a-f]{6}$/i.test(value) ? value : fallback;
}

/**
 * Keeps the phone's status and navigation bars in the colour of the app surface
 * that touches them. Native does the colouring; the insets it returns let the
 * page pad its own header when Android 15+ draws the page under the bars.
 */
export async function syncBars(dark: boolean): Promise<void> {
  const root = document.documentElement;
  if (!Capacitor.isNativePlatform()) {
    root.style.setProperty("--masroofi-inset-top", "0px");
    root.style.setProperty("--masroofi-inset-bottom", "0px");
    return;
  }
  const bg = cssColour("--color-bg", dark ? "#14120f" : "#f3efe6");
  try {
    const result = await Bars.apply({ statusBar: bg, navBar: bg, darkIcons: !dark });
    const top = Number(result?.insetTop ?? 0);
    const bottom = Number(result?.insetBottom ?? 0);
    root.style.setProperty("--masroofi-inset-top", `${top > 0 ? Math.round(top) : 0}px`);
    root.style.setProperty("--masroofi-inset-bottom", `${bottom > 0 ? Math.round(bottom) : 0}px`);
  } catch {
    // Bars are cosmetic: a missing plugin on an older install must not break the page.
  }
}
