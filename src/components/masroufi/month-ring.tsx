import { AlertTriangle, ShoppingBasket, Sparkles } from "lucide-react";
import { formatMoney } from "@/lib/masroufi/format";
import { useTheme } from "./theme";

const COLORS = ["#4FD1BE", "#F2B34B", "#F078A8"];
/** Marker pens for the sketch theme: coral, mustard, sky. */
const SKETCH_COLORS = ["#2b3f6b", "#a8342f", "#3f7d78"];
/** The same three inks, lightened for the dark sketch surface. */
const SKETCH_COLORS_DARK = ["#a9c2ea", "#e8908d", "#8fcbc4"];
const SKETCH_CENTER = "#FFFDF6";
/** One icon per base group, in the order the groups are stored. */
const ICONS = [ShoppingBasket, Sparkles, AlertTriangle];

const RADIUS = 56;
const STROKE = 12;
/** A hair of empty ring between slices, so two neighbours never read as one. */
const GAP = 2.5;
const BADGE = 18;
/** Room reserved for a group name written beside its badge. */
const LABEL_W = 32;
const LABEL_H = 12;
const LABEL_GAP = 4;

/**
 * The month at a glance: the three base groups (ضروريات، كماليات، غير متوقع) as a
 * ring, an icon badge on each slice with its name written beside it, and the
 * month's spending in the middle over the income it came out of. Small enough to
 * sit in the corner of the summary card instead of taking a row of its own.
 */
export function MonthRing({
  slices,
  total,
  income,
  onOpen,
}: {
  slices: { id: string; name: string; amount: number }[];
  total: number;
  income: number;
  onOpen?: () => void;
}) {
  const { theme, resolvedMode } = useTheme();
  const palette = theme === "sketch" ? (resolvedMode === "dark" ? SKETCH_COLORS_DARK : SKETCH_COLORS) : COLORS;
  const sum = slices.reduce((acc, slice) => acc + Math.max(0, slice.amount), 0);
  // A month with nothing spent yet has no slices to draw: one quiet ring says
  // that better than three faded badges stacked on each other.
  const empty = sum <= 0;
  const gapAngle = GAP / RADIUS;

  let from = 0;
  const arcs = slices.map((slice, index) => {
    const value = Math.max(0, slice.amount);
    const fraction = sum > 0 ? value / sum : 0;
    const sweep = fraction * Math.PI * 2;
    const arc = {
      ...slice,
      color: (palette)[index % palette.length],
      Icon: ICONS[index % ICONS.length],
      value,
      fraction,
      from,
      to: from + sweep,
    };
    from += sweep;
    return arc;
  });

  // A slice with nothing in it has no width, so its badge would land on a
  // neighbour's: push it clear along the ring.
  const MIN_SEPARATION = 0.46;
  const badgeAngles = arcs.map((arc) => (arc.from + arc.to) / 2);
  for (let i = 0; i < arcs.length; i++) {
    if (arcs[i].fraction > 0) continue;
    for (const other of arcs) {
      if (other.fraction === 0) continue;
      const otherAngle = (other.from + other.to) / 2;
      if (Math.abs(badgeAngles[i] - otherAngle) < MIN_SEPARATION) {
        badgeAngles[i] = otherAngle + MIN_SEPARATION;
      }
    }
  }

  const half = RADIUS + BADGE / 2 + 2;
  let minX = -half;
  let maxX = half;
  let minY = -half;
  let maxY = half;

  const marks = arcs.map((arc, index) => {
    const angle = badgeAngles[index];
    const dx = Math.sin(angle);
    const dy = -Math.cos(angle);
    const bx = dx * RADIUS;
    const by = dy * RADIUS;

    // The name goes on whichever side of the badge has room: outwards, so it
    // never sits over the ring or another badge.
    const side = dx > 0.35 ? "right" : dx < -0.35 ? "left" : dy > 0 ? "bottom" : "top";
    let lx: number;
    let ly: number;
    if (side === "right" || side === "left") {
      // Nudge the name away from the ring along the badge's own direction, so a
      // diagonal badge never pushes its name onto the arc.
      ly = by + dy * (BADGE / 2 + LABEL_GAP) - LABEL_H / 2;
      minY = Math.min(minY, ly);
      maxY = Math.max(maxY, ly + LABEL_H);
      if (side === "right") {
        lx = bx + BADGE / 2 + LABEL_GAP;
        maxX = Math.max(maxX, lx + LABEL_W);
      } else {
        lx = bx - BADGE / 2 - LABEL_GAP - LABEL_W;
        minX = Math.min(minX, lx);
      }
    } else {
      lx = bx - LABEL_W / 2;
      ly = by + (side === "bottom" ? BADGE / 2 + LABEL_GAP : -BADGE / 2 - LABEL_GAP - LABEL_H);
      minY = Math.min(minY, ly);
      maxY = Math.max(maxY, ly + LABEL_H);
    }

    return { ...arc, bx, by, lx, ly, side };
  });

  const W = Math.ceil(maxX - minX);
  const H = Math.ceil(maxY - minY);
  const centerX = -minX;
  const centerY = -minY;

  const point = (angle: number, radius: number) => ({
    x: Math.cos(angle - Math.PI / 2) * radius,
    y: Math.sin(angle - Math.PI / 2) * radius,
  });

  // The gap is there to keep two neighbouring slices apart. A month with one
  // slice has nothing to separate, so the ring closes: no notch at twelve.
  const drawn = arcs.filter((arc) => arc.fraction > 0).length;
  const gap = drawn > 1 ? gapAngle : 0;
  const only = arcs.find((arc) => arc.fraction > 0);

  const paths = arcs.map((arc) => {
    if (arc.fraction <= 0) return null;
    const start = arc.from + gap / 2;
    const end = arc.to - gap / 2;
    const a = point(start, RADIUS);
    const b = point(end, RADIUS);
    const largeArc = end - start > Math.PI ? 1 : 0;
    return { id: arc.id, color: arc.color, d: `M ${a.x} ${a.y} A ${RADIUS} ${RADIUS} 0 ${largeArc} 1 ${b.x} ${b.y}` };
  });

  return (
    <div
      className={`relative shrink-0 ${onOpen ? "cursor-pointer" : ""}`}
      style={{ width: W, height: H }}
      role={onOpen ? "button" : undefined}
      tabIndex={onOpen ? 0 : undefined}
      aria-label={onOpen ? "افتح شكل الشهر في تبويب التحليل" : undefined}
      onClick={onOpen}
      onKeyDown={
        onOpen
          ? (event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                onOpen();
              }
            }
          : undefined
      }
    >
      <svg width={W} height={H} viewBox={`${minX} ${minY} ${W} ${H}`} role="img" aria-label="توزيع مصروف الشهر على الفئات الأساسية">
        {empty ? (
          <circle cx={0} cy={0} r={RADIUS} fill="none" stroke="currentColor" strokeWidth={STROKE} className="text-hero-muted" opacity={0.35} />
        ) : drawn === 1 && only ? (
          <circle cx={0} cy={0} r={RADIUS} fill="none" stroke={only.color} strokeWidth={STROKE} />
        ) : (
          paths.map((path) =>
            path ? (
              <path key={path.id} d={path.d} fill="none" stroke={path.color} strokeWidth={STROKE} strokeLinecap="butt" />
            ) : null,
          )
        )}
      </svg>

      {empty ? null : marks.filter((arc) => arc.value > 0).map((arc) => (
        <span
          key={`${arc.id}-badge`}
          aria-hidden
          className={`absolute grid place-items-center rounded-full border border-hero-line/70 ${theme === "sketch" ? "bg-surface" : "bg-[#0b3f3a]"} ${arc.value > 0 ? "" : "opacity-40"}`}
          style={{
            width: BADGE,
            height: BADGE,
            left: centerX + arc.bx - BADGE / 2,
            top: centerY + arc.by - BADGE / 2,
            color: arc.color,
          }}
        >
          <arc.Icon className="size-2.5" />
        </span>
      ))}

      {empty ? null : marks.filter((arc) => arc.value > 0).map((arc) => (
        <span
          key={`${arc.id}-label`}
          aria-hidden
          className="absolute whitespace-nowrap text-[8px] leading-none text-hero-muted"
          style={{
            left: centerX + arc.lx,
            top: centerY + arc.ly,
            width: LABEL_W,
            height: LABEL_H,
            textAlign: arc.side === "right" ? "left" : arc.side === "left" ? "right" : "center",
          }}
        >
          {arc.name}
        </span>
      ))}

      <div
        className="pointer-events-none absolute flex flex-col items-center justify-center text-center"
        style={{ left: centerX - RADIUS, top: centerY - RADIUS, width: RADIUS * 2, height: RADIUS * 2 }}
      >
        <span className="text-[8px] leading-none text-hero-muted">المصروف</span>
        <span className="num mt-1 text-[15px] font-semibold leading-none">{formatMoney(total)}</span>
        <span className="mt-1 text-[8px] leading-none text-hero-muted">من {formatMoney(income)}</span>
      </div>
    </div>
  );
}
