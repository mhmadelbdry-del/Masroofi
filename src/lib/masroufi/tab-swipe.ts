/**
 * Swiping the page sideways moves between the bottom tabs, in the direction the
 * tabs actually sit on the screen: in RTL, a swipe to the left lands on the tab
 * to the left, and a swipe to the right on the tab to the right.
 *
 * The page follows the finger, so the tab that comes in is the one that was
 * waiting on that side of the screen: dragging left brings in the tab that sits
 * to the right of this one in the bottom bar, and dragging right brings in the
 * tab that sits to its left.
 *
 * Touch events, not pointer events: the WebView on his phone does not deliver a
 * usable pointer stream for a drag, and touch events are what every WebView has
 * supported for a decade. The first sideways move cancels the page's own scroll
 * for that gesture, so nothing fights the drag; a mostly up/down drag is never
 * touched and scrolls normally.
 *
 * Gestures that start inside a dialog, an open dropdown, an open action menu, a
 * form field or a horizontally scrolling strip are left alone, and no swipe runs
 * while any of those is open.
 */

const COMMIT_PX = 56;
const FLICK_PX = 22;
const FLICK_SPEED = 0.3;
const INTENT_PX = 10;
const RESIST = 0.38;
const EDGE_RESIST = 0.12;

const OPEN_ANYWHERE = '[role="dialog"], [role="menu"], [data-inline-select-open="true"]';

const IGNORE = [
  "header",
  "nav",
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
  /** `enterFrom` is the side the new page should come in from: 1 right, -1 left. */
  go: (index: number, enterFrom: 1 | -1) => void;
}) {
  let startX = 0;
  let startY = 0;
  let dx = 0;
  let live = false;
  let horizontal = false;
  let timer = 0;
  let lastX = 0;
  let lastT = 0;
  let startT = 0;

  const reset = () => {
    element.style.transition = "transform 140ms ease-out, opacity 140ms ease-out";
    element.style.transform = "";
    element.style.opacity = "";
  };

  const onStart = (event: TouchEvent) => {
    if (event.touches.length !== 1) {
      live = false;
      return;
    }
    const target = event.target as Element | null;
    if (!target || !target.closest("main")) return;
    if (target.closest(IGNORE)) return;
    if (document.querySelector(OPEN_ANYWHERE)) return;
    const touch = event.touches[0];
    startX = touch.clientX;
    startY = touch.clientY;
    lastX = startX;
    startT = event.timeStamp;
    lastT = startT;
    dx = 0;
    live = true;
    horizontal = false;
    element.style.transition = "none";
  };

  const onMove = (event: TouchEvent) => {
    if (!live) return;
    const touch = event.touches[0];
    if (!touch) return;
    dx = touch.clientX - startX;
    lastX = touch.clientX;
    lastT = event.timeStamp;
    const dy = touch.clientY - startY;
    if (!horizontal) {
      // Going mostly up or down: this is a scroll, hands off.
      if (Math.abs(dy) > INTENT_PX && Math.abs(dy) >= Math.abs(dx)) {
        live = false;
        element.style.transition = "";
        return;
      }
      if (Math.abs(dx) < INTENT_PX || Math.abs(dx) < Math.abs(dy) * 1.2) return;
      horizontal = true;
    }
    if (event.cancelable) event.preventDefault();
    const target = index() + (dx < 0 ? -1 : 1);
    const edge = target < 0 || target >= count;
    element.style.transform = `translateX(${(dx * (edge ? EDGE_RESIST : RESIST)).toFixed(1)}px)`;
  };

  const onEnd = () => {
    if (!live) return;
    live = false;
    if (!horizontal) {
      reset();
      return;
    }
    horizontal = false;
    const from = index();
    const target = from + (dx < 0 ? -1 : 1);
    // A short, quick flick counts too: that is how a thumb actually swipes.
    const speed = lastT > startT ? Math.abs(lastX - startX) / (lastT - startT) : 0;
    const flicked = Math.abs(dx) >= FLICK_PX && speed >= FLICK_SPEED;
    if ((Math.abs(dx) < COMMIT_PX && !flicked) || target < 0 || target >= count) {
      reset();
      return;
    }
    const side = dx < 0 ? 1 : -1;
    element.style.transition = "transform 150ms ease-out, opacity 150ms ease-out";
    element.style.transform = `translateX(${-side * 26}px)`;
    element.style.opacity = "0.35";
    window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      // The page that comes in enters from the side it was waiting on.
      go(target, side > 0 ? 1 : -1);
    }, 150);
  };

  // Captured on the document so nothing inside the page can swallow the gesture.
  document.addEventListener("touchstart", onStart, { passive: true, capture: true });
  document.addEventListener("touchmove", onMove, { passive: false, capture: true });
  document.addEventListener("touchend", onEnd, true);
  document.addEventListener("touchcancel", onEnd, true);
  return () => {
    window.clearTimeout(timer);
    document.removeEventListener("touchstart", onStart, true);
    document.removeEventListener("touchmove", onMove, true);
    document.removeEventListener("touchend", onEnd, true);
    document.removeEventListener("touchcancel", onEnd, true);
    element.style.transform = "";
    element.style.opacity = "";
    element.style.transition = "";
  };
}
