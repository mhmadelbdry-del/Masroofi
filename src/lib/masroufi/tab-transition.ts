/**
 * The tab-change animation needs one number to survive a route change: which tab
 * was showing a moment ago. The shell is rebuilt when the route changes, so the
 * memory lives here, outside the component, rather than in a ref that would be
 * thrown away with it.
 *
 * The same route change can ask twice (once in the instance that is going away,
 * once in the one that replaces it), so the answer is remembered per tab and
 * handed back unchanged the second time.
 */

const OFFSET_PX = 22;

let lastIndex = -1;
let enterFrom: number | null = null;
let pending: { index: number; offset: number } | null = null;

/** The swipe already knows which side the new page comes from. */
export function setEnterFrom(offset: number) {
  enterFrom = offset;
}

/**
 * How far to start the incoming page from, in px. Zero means this was not a tab
 * change and nothing should animate.
 */
export function takeTabOffset(index: number): number {
  if (index < 0) {
    enterFrom = null;
    return 0;
  }
  if (pending && pending.index === index) return pending.offset;
  const previous = lastIndex;
  lastIndex = index;
  const explicit = enterFrom;
  enterFrom = null;
  const offset =
    explicit !== null
      ? explicit
      : previous >= 0 && previous !== index
        ? // Tabs sit right to left in the bar, so a higher index comes from the left.
          -Math.sign(index - previous) * OFFSET_PX
        : 0;
  pending = { index, offset };
  return offset;
}
