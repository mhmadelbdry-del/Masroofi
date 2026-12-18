/**
 * A one-shot flag: the month ring in the summary was tapped, so the ring in the
 * analysis tab should play its zoom when it comes on screen.
 */
let requestedAt = 0;

export function requestRingZoom() {
  requestedAt = Date.now();
}

/** True once, within a couple of seconds of the tap. */
export function consumeRingZoom(): boolean {
  if (Date.now() - requestedAt < 2000) {
    requestedAt = 0;
    return true;
  }
  return false;
}
