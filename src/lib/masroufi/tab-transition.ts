/**
 * Which way the next page comes from, remembered across a route change: the shell
 * is rebuilt when the route changes, so this cannot live in a ref.
 *
 * The same route change can ask twice (once in the instance that is going away,
 * once in the one that replaces it), so the answer is kept per tab and handed back
 * unchanged the second time.
 */

let lastIndex = -1;
let enterFrom: number | null = null;
let pending: { index: number; side: number } | null = null;

/** The swipe already knows which side the new page comes from. */
export function setEnterFrom(side: number) {
  enterFrom = side;
}

/** -1 the new page comes from the left, +1 from the right, 0 no tab change. */
export function takeTabSide(index: number): number {
  if (index < 0) {
    enterFrom = null;
    return 0;
  }
  if (pending && pending.index === index) return pending.side;
  const previous = lastIndex;
  lastIndex = index;
  const explicit = enterFrom;
  enterFrom = null;
  const side =
    explicit !== null
      ? Math.sign(explicit)
      : previous >= 0 && previous !== index
        ? // Tabs sit right to left in the bar, so a higher index comes from the left.
          -Math.sign(index - previous)
        : 0;
  pending = { index, side };
  return side;
}
