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
.masareef-splash-mark{display:block;width:100%;height:100%}
.masareef-splash-mark .mf-paper{animation:mf-unroll 620ms cubic-bezier(.22,.9,.24,1) both}
.masareef-splash-mark .mf-b1{animation:mf-print 260ms cubic-bezier(.22,.9,.24,1) 360ms both}
.masareef-splash-mark .mf-b2{animation:mf-print 260ms cubic-bezier(.22,.9,.24,1) 430ms both}
.masareef-splash-mark .mf-b3{animation:mf-print 260ms cubic-bezier(.22,.9,.24,1) 500ms both}
.masareef-splash-mark .mf-b4{animation:mf-pop 280ms cubic-bezier(.34,1.56,.64,1) 700ms both}
.masareef-splash-mark .mf-b1,.masareef-splash-mark .mf-b2,.masareef-splash-mark .mf-b3{transform-box:fill-box;transform-origin:left center}
.masareef-splash-mark .mf-b4{transform-box:fill-box;transform-origin:center center}
@keyframes mf-unroll{from{clip-path:inset(0 0 100% 0);transform:translateY(-26px)}to{clip-path:inset(0 0 0 0);transform:translateY(0)}}
@keyframes mf-print{from{transform:scaleX(0);opacity:0}60%{transform:scaleX(1.05);opacity:1}to{transform:scaleX(1);opacity:1}}
@keyframes mf-pop{from{transform:scale(.55);opacity:0}60%{transform:scale(1.12);opacity:1}to{transform:scale(1);opacity:1}}
@media (prefers-reduced-motion: reduce){
  .masareef-splash-mark .mf-paper,.masareef-splash-mark .mf-b1,.masareef-splash-mark .mf-b2,
  .masareef-splash-mark .mf-b3,.masareef-splash-mark .mf-b4{animation:none!important}
}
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
