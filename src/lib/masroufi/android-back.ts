// Android back button support.
//
// The WebView host (MainActivity) asks the page first, before it falls back to
// WebView history or exits. Overlays therefore close on the first press and
// never take a history entry, so history stays reserved for real screens.
const escape = () => {
  document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
};

type BackHost = Window & { __masroofiHandleBack?: () => boolean };

type BackOptions = {
  /** Show the month summary without taking a history entry of its own. */
  goHome?: () => void;
  /** The paths the bottom bar shows; a tab root is a level of its own. */
  tabPaths?: string[];
};

export function installAndroidBackHandler({ goHome, tabPaths = [] }: BackOptions = {}) {
  const host = window as BackHost;
  host.__masroofiHandleBack = () => {
    const openSelect = document.querySelector<HTMLElement>('[data-inline-select-open="true"]');
    if (openSelect) {
      // close only the list: an Escape here would also close the dialog around it
      openSelect.querySelector<HTMLButtonElement>('button[aria-expanded="true"]')?.click();
      return true;
    }
    if (document.querySelector('[role="dialog"]')) {
      escape();
      return true;
    }
    // A group opened inside the month ring is a level of its own: back goes out
    // of the group to the ring, and only the next press leaves the tab.
    const ringBack = document.querySelector<HTMLButtonElement>("[data-ring-back]");
    if (ringBack) {
      ringBack.click();
      return true;
    }
    const openGroup = document.querySelector<HTMLButtonElement>(
      'button[aria-controls][aria-expanded="true"]',
    );
    if (openGroup) {
      openGroup.click();
      return true;
    }
    // Nothing left to close. On a tab root other than the summary, one press takes him
    // to the month summary, replacing the entry he is on so back never stacks tabs. On
    // the summary itself, or on a screen the router pushed, the shell takes over: it
    // pops that screen, and at the root it arms the double press that exits.
    const path = window.location.pathname;
    const onTabRoot = path === "/" || tabPaths.includes(path);
    if (goHome && onTabRoot && path !== "/" && !path.startsWith("/login") && !path.startsWith("/onboarding")) {
      goHome();
      return true;
    }
    return false;
  };
  return () => {
    delete host.__masroofiHandleBack;
  };
}
