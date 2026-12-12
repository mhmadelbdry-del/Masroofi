/**
 * The tab change is a strip, the way Telegram's tabs do it: the page he leaves and
 * the page he is going to travel together, edge to edge, no fade, one short
 * ease-out, and the travel starts from wherever his finger left the page.
 *
 * The pages are found by their route rather than by component refs, because the
 * shell is rebuilt on a route change and refs do not survive that. The router keeps
 * the page he left in the document for a moment, so both are usually real pages; if
 * it does not, a still copy of the page he left is pinned over the page area and
 * used instead.
 */

/** How long the two pages take to trade places. */
export const STRIP_MS = 240;
const EASE = "cubic-bezier(0.22, 0.61, 0.36, 1)";

let snapshot: HTMLDivElement | null = null;
let running = false;

export function dropSnapshot() {
  snapshot?.remove();
  snapshot = null;
}

/** Copy the live page into a fixed still layer over it, ready to be slid away. */
export function takePageSnapshot(layer: HTMLElement) {
  dropSnapshot();
  const rect = layer.getBoundingClientRect();
  const copy = layer.cloneNode(true) as HTMLDivElement;
  // A clone carries the markup, not what he typed into it.
  const originals = layer.querySelectorAll("input, textarea, select");
  const copies = copy.querySelectorAll("input, textarea, select");
  originals.forEach((original, i) => {
    const target = copies[i] as HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement | undefined;
    if (!target) return;
    target.value = (original as HTMLInputElement).value;
    if (original instanceof HTMLInputElement && target instanceof HTMLInputElement) {
      target.checked = original.checked;
    }
  });
  copy.setAttribute("aria-hidden", "true");
  copy.dataset.pageSnapshot = "";
  copy.style.cssText = [
    "position:fixed",
    `top:${Math.round(rect.top)}px`,
    `left:${Math.round(rect.left)}px`,
    `width:${Math.round(rect.width)}px`,
    `height:${Math.round(rect.height)}px`,
    "overflow:hidden",
    "margin:0",
    "pointer-events:none",
    "z-index:20",
    "background:var(--color-bg)",
    "will-change:transform",
  ].join(";");
  document.body.appendChild(copy);
  snapshot = copy;
}

function layers() {
  return [...document.querySelectorAll<HTMLElement>("[data-page-layer]")].filter((node) => node.isConnected);
}

function currentOffset(element: HTMLElement): number {
  const match = /translateX\((-?[\d.]+)px\)/.exec(element.style.transform || "");
  return match ? Number(match[1]) : 0;
}

/**
 * Slide the page for `pathname` in from `side` (-1 left, +1 right) while the page
 * it replaces leaves the other way.
 */
export function runStripFor(pathname: string, side: number) {
  if (running || !side) return;
  // Let the router finish putting the new page in place before measuring it.
  window.requestAnimationFrame(() => window.requestAnimationFrame(() => attempt(pathname, side, 3)));
}

function attempt(pathname: string, side: number, tries: number) {
  if (running) return;
  const all = layers();
  const incoming = all.filter((node) => node.dataset.pageLayer === pathname).pop();
  const outgoing = all.find((node) => node !== incoming) ?? snapshot;
  if (!incoming || !outgoing || incoming === outgoing) {
    if (tries > 0) {
      window.requestAnimationFrame(() => attempt(pathname, side, tries - 1));
      return;
    }
    dropSnapshot();
    return;
  }
  const width = incoming.offsetWidth || window.innerWidth;
  const strip = incoming.parentElement;
  if (strip) strip.style.overflow = "hidden";
  // Where the page he left actually sits: a swipe leaves it nudged under his finger.
  const start = currentOffset(outgoing);
  running = true;
  incoming.style.transition = "none";
  incoming.style.transform = `translateX(${side * width + start}px)`;
  outgoing.style.transition = "none";
  outgoing.style.transform = `translateX(${start}px)`;
  // Take the starting position before switching the transition on.
  void incoming.offsetHeight;
  incoming.style.transition = `transform ${STRIP_MS}ms ${EASE}`;
  outgoing.style.transition = `transform ${STRIP_MS}ms ${EASE}`;
  incoming.style.transform = "translateX(0px)";
  outgoing.style.transform = `translateX(${-side * width}px)`;
  window.setTimeout(() => {
    running = false;
    // Only the still copy is ours to remove; a real page belongs to the router.
    if (outgoing.dataset.pageSnapshot !== undefined) outgoing.remove();
    dropSnapshot();
    incoming.style.transition = "";
    incoming.style.transform = "";
    if (strip) strip.style.overflow = "";
  }, STRIP_MS + 30);
}
