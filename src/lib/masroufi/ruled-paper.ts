import { useEffect } from "react";

/* The sketch theme draws ruled paper, and a ruled line has to be the line the
   letters sit on: the baseline (خط الارتكاز), with the descenders (ج ح خ ر ز س ش ص ض
   ط ظ ع غ ف ق ل م ن و ى) crossing below it. The paper's rhythm is 26px, which is also
   the line box of the reading text, so a line of text lands on a ruled line as long
   as its first line box starts on the grid. Margins, headings and boxes between two
   paragraphs do not respect that grid, so this pass slides each text block by less
   than half a line until its first line sits on the paper.

   The slide is a visual offset (position: relative), never a reflow: no text is
   resized, nothing after it moves, and the pass settles in a single measurement
   because the paper does not move when the text does. */

const STEP = 26; // --sketch-line in styles.css
const ALIGNED = 1.5; // within this many pixels the line is already on the paper
const RULED = ".paper-card, .hero-panel";
// Text inside a box with its own fill, a control, or a display number is not on the
// paper, so it must not be moved.
const SKIP = ".num, button, input, textarea, select, .hero-stat, [data-no-rule]";

function firstLineTop(el: HTMLElement): number | null {
  const range = document.createRange();
  range.selectNodeContents(el);
  const rects = Array.from(range.getClientRects()).filter((rect) => rect.height > 3);
  return rects.length ? rects[0].top : null;
}

function applyShift(el: HTMLElement, shift: number) {
  const applied = Number(el.dataset.ruleShift ?? "0");
  if (Math.abs(shift - applied) < 0.2) return;
  el.dataset.ruleShift = shift.toFixed(2);
  if (Math.abs(shift) < 0.2) {
    el.style.position = "";
    el.style.top = "";
    return;
  }
  el.style.position = "relative";
  el.style.top = `${shift.toFixed(2)}px`;
}

function clearShift(el: HTMLElement) {
  if (el.dataset.ruleShift === undefined) return;
  delete el.dataset.ruleShift;
  el.style.position = "";
  el.style.top = "";
}

function snapCard(card: HTMLElement) {
  const style = getComputedStyle(card);
  const box = card.getBoundingClientRect();
  const contentTop =
    box.top + parseFloat(style.borderTopWidth || "0") + parseFloat(style.paddingTop || "0");

  for (const el of card.querySelectorAll<HTMLElement>("p, li")) {
    if (el.closest(SKIP)) continue;
    const line = parseFloat(getComputedStyle(el).lineHeight);
    if (!Number.isFinite(line) || Math.abs(line - STEP) > 0.5) {
      clearShift(el);
      continue;
    }
    const top = firstLineTop(el);
    if (top == null) {
      clearShift(el);
      continue;
    }
    let off = (top - contentTop) % STEP;
    if (off < 0) off += STEP;
    if (off <= ALIGNED) {
      applyShift(el, 0);
      continue;
    }

    // Two ruled lines can take this block: the one below and the one above. Going
    // down is preferred, so a block never climbs into a number, an underline or a
    // heading above it; it only climbs when there is a clear gap up there and no
    // room below.
    const rect = el.getBoundingClientRect();
    const previous = el.previousElementSibling;
    const next = el.nextElementSibling;
    const roomAbove = previous
      ? rect.top - previous.getBoundingClientRect().bottom
      : rect.top - contentTop;
    const roomBelow = next ? next.getBoundingClientRect().top - rect.bottom : Number.POSITIVE_INFINITY;
    const up = -off;
    const down = STEP - off;
    const shift = roomBelow >= down + 4 ? down : roomAbove >= off + 4 ? up : 0;
    applyShift(el, shift);
  }
}

function snapPaper() {
  const onPaper = document.documentElement.classList.contains("theme-sketch");
  for (const card of document.querySelectorAll<HTMLElement>(RULED)) {
    if (!onPaper) {
      for (const el of card.querySelectorAll<HTMLElement>("p, li")) clearShift(el);
      continue;
    }
    snapCard(card);
  }
}

export function useRuledPaper() {
  useEffect(() => {
    let frame = 0;
    let stopped = false;

    const pass = () => {
      frame = 0;
      if (stopped) return;
      snapPaper();
    };
    const schedule = () => {
      if (frame || stopped) return;
      frame = requestAnimationFrame(pass);
    };

    schedule();
    // Cards settle late: data arrives, a webfont swaps, a bar grows. Measure again
    // once the screen has stopped moving.
    const settle = window.setTimeout(schedule, 600);
    void document.fonts?.ready.then(schedule).catch(() => {});

    // Content arriving, a card growing, or the theme being switched all move text
    // relative to the paper, so measure again. The offsets this pass sets are the
    // correction itself, so they do not trigger another pass.
    const observer = new MutationObserver((records) => {
      for (const record of records) {
        const target = record.target as HTMLElement;
        if (record.type === "attributes" && target.dataset?.ruleShift !== undefined) {
          if (record.attributeName === "style" || record.attributeName === "data-rule-shift") continue;
        }
        schedule();
        return;
      }
    });
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["class", "style"],
    });

    window.addEventListener("resize", schedule);
    window.addEventListener("orientationchange", schedule);
    document.addEventListener("visibilitychange", schedule);

    return () => {
      stopped = true;
      window.clearTimeout(settle);
      if (frame) cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener("resize", schedule);
      window.removeEventListener("orientationchange", schedule);
      document.removeEventListener("visibilitychange", schedule);
    };
  }, []);
}
