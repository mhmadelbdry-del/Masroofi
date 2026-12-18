import { useEffect, useRef, useState } from "react";

/** Time for the splash mark to finish drawing itself (ms). */
export const SPLASH_ANIM_MS = 1080;
/** Kept so any existing import of ARROW_ASCENT_MS keeps compiling. */
export const ARROW_ASCENT_MS = SPLASH_ANIM_MS;

/**
 * Masroofi splash mark: the receipt unrolls, then its lines print themselves,
 * then the total pops. Plays once, then holds. Pure inline SVG + CSS keyframes,
 * no images, no libraries.
 *
 * Same props contract as the previous arrow-reveal component.
 */
const splashCss = `
/* The mark is drawn complete from the first painted frame. It used to unroll itself
   with a clip-path start state, which meant an empty dark square until the animation
   ran — on a slow phone that is the first thing he sees. */
.masareef-splash-mark{display:block;width:100%;height:100%}
`;

export function AnimatedSplashIcon({
  onComplete,
  alreadyComplete = false,
}: {
  onComplete?: () => void;
  alreadyComplete?: boolean;
}) {
  const [done, setDone] = useState(alreadyComplete);
  const completed = useRef(false);
  const callback = useRef(onComplete);
  callback.current = onComplete;

  const finish = () => {
    if (completed.current) return;
    completed.current = true;
    setDone(true);
    callback.current?.();
  };

  useEffect(() => {
    if (alreadyComplete || completed.current) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      finish();
      return;
    }
    // Timeout is primary: the animation is CSS-driven and has no reliable end event.
    const timer = window.setTimeout(finish, SPLASH_ANIM_MS + 120);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [alreadyComplete]);

  return (
    <div
      className="masareef-splash-icon"
      role="img"
      aria-label="مصاريفي، جارٍ التحميل"
      data-arrow-phase={done ? "complete" : "ascending"}
    >
      <style>{splashCss}</style>
      <svg className="masareef-splash-mark" viewBox="0 0 1024 1024" aria-hidden="true">
        <rect width="1024" height="1024" fill="#0B3F3C" />
        <g className="mf-paper">
          <path
            d="M 292 252 A 52 52 0 0 1 344 200 L 680 200 A 52 52 0 0 1 732 252 L 732 762 L 677 816 L 622 762 L 567 816 L 512 762 L 457 816 L 402 762 L 347 816 L 292 762 Z"
            fill="#F7F2E4"
            stroke="#F7F2E4"
            strokeWidth={20}
            strokeLinejoin="round"
          />
        </g>
        <rect className="mf-b1" x="356" y="300" width="312" height="62" rx="31" fill="#E2582B" />
        <rect className="mf-b2" x="356" y="406" width="230" height="42" rx="21" fill="#C3B9A3" />
        <rect className="mf-b3" x="356" y="474" width="282" height="42" rx="21" fill="#C3B9A3" />
        <rect className="mf-b4" x="356" y="566" width="200" height="62" rx="31" fill="#0B3F3C" />
      </svg>
    </div>
  );
}
