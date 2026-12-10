// Android back button support.
//
// The WebView host (MainActivity) asks the page first, before it falls back to
// WebView history or exits. Overlays therefore close on the first press and
// never take a history entry, so history stays reserved for real screens.
const escape = () => {
  document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
};

type BackHost = Window & { __masroofiHandleBack?: () => boolean };

export function installAndroidBackHandler() {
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
    const openGroup = document.querySelector<HTMLButtonElement>(
      'button[aria-controls][aria-expanded="true"]',
    );
    if (openGroup) {
      openGroup.click();
      return true;
    }
    return false;
  };
  return () => {
    delete host.__masroofiHandleBack;
  };
}
