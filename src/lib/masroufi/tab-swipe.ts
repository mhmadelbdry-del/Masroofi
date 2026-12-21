/**
 * The four tabs live side by side in one strip and the strip follows his finger
 * from the first pixel, the way Telegram's tabs do: the page he is on moves under
 * his thumb and the next one is already there, touching it, with no gap and no fade.
 *
 * The pages sit right to left, in the order of the bottom bar, so the strip's
 * position for tab i is i * width, and dragging right (a positive dx) brings in the
 * tab that sits to the left.
 *
 * Touch events, not pointer events: the WebView on his phone does not deliver a
 * usable pointer stream for a drag. A mostly up/down drag is never touched and
 * scrolls the page normally.
 */

const COMMIT_RATIO = 0.22;
/** How long the strip takes to finish the move after he lets go. */
const COMMIT_MS = 260;
/**
 * The move eases out of rest and into it: the old curve spent two thirds of the
 * distance in the first ninety milliseconds, which read as a jump followed by a
 * crawl. This one keeps the same total time and spreads the travel evenly.
 */
const SLIDE_EASE = "cubic-bezier(0.4, 0, 0.2, 1)";
/** How long a tab move takes, so a tap can land its state change when the slide ends. */
export const TAB_SLIDE_MS = COMMIT_MS;
const FLICK_PX = 26;
const FLICK_SPEED = 0.3;
const INTENT_PX = 4;
const EDGE_GIVE = 34;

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

/**
 * The shell is rebuilt on every route change, so the strip's position at the moment
 * his finger lifts is handed to the next shell through here: the new strip paints
 * first exactly where he left it, then finishes the move from there.
 */
let stripFrom: number | null = null;


/**
 * Where the strip actually is, in pixels, right now. Read from the computed
 * transform so it is true mid-animation as well as at rest.
 */
function stripOffset(element: HTMLElement): number {
  const transform = getComputedStyle(element).transform;
  if (!transform || transform === "none") return 0;
  const matrix = transform.match(/matrix\(([^)]+)\)/);
  if (matrix) return Number.parseFloat(matrix[1].split(",")[4] ?? "0") || 0;
  const matrix3d = transform.match(/matrix3d\(([^)]+)\)/);
  if (matrix3d) return Number.parseFloat(matrix3d[1].split(",")[12] ?? "0") || 0;
  return 0;
}

export function setStripFrom(px: number | null) {
  stripFrom = px;
}

export function takeStripFrom() {
  const from = stripFrom;
  stripFrom = null;
  return from;
}

export function installTabPager({
  element,
  track,
  index,
  count,
  go,
  highlight,
}: {
  /** The strip container: the area his finger can drag. */
  element: HTMLElement;
  /** The row of pages that actually moves. */
  track: HTMLElement;
  index: () => number;
  count: number;
  go: (next: number) => void;
  /**
   * Marks the tab the strip is closest to while he drags, so the bar under his
   * thumb follows the pages instead of waiting for the move to finish. Touches the
   * DOM directly: nothing re-renders in the middle of a gesture.
   */
  highlight?: (next: number) => void;
}) {
  let startX = 0;
  let startY = 0;
  let dx = 0;
  let lastX = 0;
  let startT = 0;
  let lastT = 0;
  let live = false;
  let horizontal = false;
  let committing = false;
  let commitTimer = 0;
  let marked = -1;

  const width = () => element.clientWidth || window.innerWidth;
  // translate3d keeps the strip on the compositor: the pages are rasterised once
  // and the phone only moves them, it does not repaint them every frame.
  const place = (offset: number) => {
    track.style.transform = `translate3d(${offset.toFixed(1)}px, 0, 0)`;
  };

  const onStart = (event: TouchEvent) => {
    if (committing) return;
    if (event.touches.length !== 1) {
      live = false;
      return;
    }
    const target = event.target as Element | null;
    if (!target || !element.contains(target)) return;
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
    marked = index();
    track.style.transition = "none";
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
      if (Math.abs(dy) > INTENT_PX && Math.abs(dy) >= Math.abs(dx)) {
        live = false;
        return;
      }
      if (Math.abs(dx) < INTENT_PX || Math.abs(dx) < Math.abs(dy) * 1.2) return;
      horizontal = true;
    }
    if (event.cancelable) event.preventDefault();
    const base = index() * width();
    const w = width();
    // The bar under his thumb marks the tab whose page is closer than half a screen.
    const nearest = Math.max(0, Math.min(count - 1, Math.round((base + dx) / w)));
    if (nearest !== marked) {
      marked = nearest;
      highlight?.(nearest);
    }
    let offset = base + dx;
    const max = (count - 1) * width();
    // Past the first and the last page the strip only leans, it does not travel.
    if (offset > max) offset = max + (offset - max) * 0.25;
    if (offset < 0) offset = offset * 0.25;
    place(offset);
  };

  const onEnd = () => {
    if (!live) return;
    live = false;
    if (!horizontal) {
      settle();
      return;
    }
    horizontal = false;
    const from = index();
    const w = width();
    const speed = lastT > startT ? (lastX - startX) / (lastT - startT) : 0;
    const flicked = Math.abs(dx) >= FLICK_PX && Math.abs(speed) >= FLICK_SPEED;
    const far = Math.abs(dx) >= w * COMMIT_RATIO;
    const dir = dx > 0 ? 1 : -1;
    const target = from + dir;
    if ((far || flicked) && target >= 0 && target < count) {
      commit(target);
      return;
    }
    settle();
  };

  /**
   * Finish the move on the strip that is already on screen, and only change the
   * route once it has come to rest: the new route rebuilds the whole shell, and
   * doing that in the middle of the movement is what makes it stutter.
   */
  const commit = (target: number) => {
    const to = target * width();
    committing = true;
    track.style.transition = `transform ${COMMIT_MS}ms ${SLIDE_EASE}`;
    place(to);
    follow(target);
    commitTimer = window.setTimeout(() => {
      committing = false;
      // The next shell paints the strip already at rest, so nothing jumps.
      setStripFrom(to);
      go(target);
    }, COMMIT_MS + 16);
  };

  /**
   * The bar's mark follows the strip for the whole move and lands on the tab in the
   * same frame the strip does. Before this the mark only moved on his finger, so the
   * end of a swipe left it one step behind the page it was showing.
   */
  const follow = (target: number) => {
    const started = performance.now();
    const step = () => {
      const w = width();
      const nearest = Math.max(0, Math.min(count - 1, Math.round(stripOffset(track) / w)));
      if (nearest !== marked) {
        marked = nearest;
        highlight?.(nearest);
      }
      if (performance.now() - started < COMMIT_MS + 48) requestAnimationFrame(step);
      else if (marked !== target) {
        marked = target;
        highlight?.(target);
      }
    };
    requestAnimationFrame(step);
  };

  /** Back to the page he started on, with a short ease-out. */
  const settle = () => {
    track.style.transition = `transform ${COMMIT_MS}ms ${SLIDE_EASE}`;
    place(index() * width());
    follow(index());
  };

  document.addEventListener("touchstart", onStart, { passive: true, capture: true });
  document.addEventListener("touchmove", onMove, { passive: false, capture: true });
  document.addEventListener("touchend", onEnd, true);
  document.addEventListener("touchcancel", onEnd, true);
  return () => {
    window.clearTimeout(commitTimer);
    committing = false;
    document.removeEventListener("touchstart", onStart, true);
    document.removeEventListener("touchmove", onMove, true);
    document.removeEventListener("touchend", onEnd, true);
    document.removeEventListener("touchcancel", onEnd, true);
  };
}

/** Put the strip where tab `index` lives, optionally gliding there. */
export function placeStrip(track: HTMLElement | null, width: number, index: number, animate: boolean) {
  if (!track) return;
  // The same transition a swipe commits with, so a tap and a swipe look identical.
  track.style.transition = animate ? `transform ${COMMIT_MS}ms ${SLIDE_EASE}` : "none";
  track.style.transform = `translate3d(${(index * width).toFixed(1)}px, 0, 0)`;
}
