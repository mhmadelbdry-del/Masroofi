/**
 * Swiping the page sideways moves between the bottom tabs, in the direction the
 * tabs actually sit on the screen: in RTL, a swipe to the left lands on the tab
 * to the left, and a swipe to the right on the tab to the right.
 *
 * Built on pointer events plus `touch-action: pan-y` on the page, so it works on
 * the old Android WebView his phone runs and never takes the vertical scroll away.
 * Gestures that start inside a dialog, an open dropdown, an open action menu, a
 * form field or a horizontally scrolling strip are left alone.
 */

const COMMIT_PX = 64;
const INTENT_PX = 12;
const RESIST = 0.38;
const EDGE_RESIST = 0.12;

const OPEN_ANYWHERE = '[role="dialog"], [role="menu"], [data-inline-select-open="true"]';

const IGNORE = [
  '[role="dialog"]',
  '[role="menu"]',
  '[data-inline-select-open="true"]',
  '[aria-expanded="true"]',
  ".overflow-x-auto",
  "input",
  "textarea",
  "select",
].join(", ");

export function installTabSwipe({
  element,
  index,
  count,
  go,
}: {
  element: HTMLElement;
  /** Which tab is showing right now. */
  index: () => number;
  /** How many tabs there are. */
  count: number;
  go: (index: number) => void;
}) {
  let pointerId = -1;
  let startX = 0;
  let startY = 0;
  let dx = 0;
  let live = false;
  let horizontal = false;
  let timer = 0;

  const reset = () => {
    element.style.transition = "transform 140ms ease-out, opacity 140ms ease-out";
    element.style.transform = "";
    element.style.opacity = "";
  };

  const onDown = (event: PointerEvent) => {
    if (event.pointerType === "mouse" || pointerId !== -1) return;
    const target = event.target as Element | null;
    if (target?.closest(IGNORE)) return;
    // Nothing is swiped away while something inside the tab is open.
    if (document.querySelector(OPEN_ANYWHERE)) return;
    pointerId = event.pointerId;
    startX = event.clientX;
    startY = event.clientY;
    dx = 0;
    live = true;
    horizontal = false;
    element.style.transition = "none";
  };

  const onMove = (event: PointerEvent) => {
    if (!live || event.pointerId !== pointerId) return;
    dx = event.clientX - startX;
    const dy = event.clientY - startY;
    if (!horizontal) {
      // Let the page scroll if the finger is going mostly up or down.
      if (Math.abs(dy) > INTENT_PX && Math.abs(dy) >= Math.abs(dx)) {
        live = false;
        element.style.transition = "";
        return;
      }
      if (Math.abs(dx) < INTENT_PX || Math.abs(dx) < Math.abs(dy) * 1.4) return;
      horizontal = true;
    }
    const target = index() + (dx < 0 ? 1 : -1);
    const edge = target < 0 || target >= count;
    element.style.transform = `translateX(${(dx * (edge ? EDGE_RESIST : RESIST)).toFixed(1)}px)`;
  };

  const finish = (event: PointerEvent) => {
    if (!live || event.pointerId !== pointerId) return;
    live = false;
    pointerId = -1;
    if (!horizontal) {
      reset();
      return;
    }
    const from = index();
    const target = from + (dx < 0 ? 1 : -1);
    if (Math.abs(dx) < COMMIT_PX || target < 0 || target >= count) {
      reset();
      return;
    }
    const side = dx < 0 ? 1 : -1;
    element.style.transition = "transform 150ms ease-out, opacity 150ms ease-out";
    element.style.transform = `translateX(${-side * 26}px)`;
    element.style.opacity = "0.35";
    window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      go(target);
      element.style.transition = "none";
      element.style.transform = `translateX(${side * 26}px)`;
      element.style.opacity = "0.35";
      window.requestAnimationFrame(() => {
        element.style.transition = "transform 170ms ease-out, opacity 170ms ease-out";
        element.style.transform = "";
        element.style.opacity = "";
      });
    }, 150);
  };

  element.addEventListener("pointerdown", onDown);
  window.addEventListener("pointermove", onMove, { passive: true });
  window.addEventListener("pointerup", finish);
  window.addEventListener("pointercancel", finish);
  return () => {
    window.clearTimeout(timer);
    element.removeEventListener("pointerdown", onDown);
    window.removeEventListener("pointermove", onMove);
    window.removeEventListener("pointerup", finish);
    window.removeEventListener("pointercancel", finish);
    element.style.transform = "";
    element.style.opacity = "";
    element.style.transition = "";
  };
}
