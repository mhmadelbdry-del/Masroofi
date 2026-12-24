import { useEffect, useMemo, useState } from "react";
import { useRouterState } from "@tanstack/react-router";
import { AlertTriangle, ShoppingBasket, Sparkles, Undo2, type LucideIcon } from "lucide-react";
import { resolveCategoryIcon } from "@/lib/masroufi/category-icons";
import { formatMoney } from "@/lib/masroufi/format";
import { useSnapshot } from "@/lib/masroufi/hooks";
import { consumeRingZoom } from "@/lib/masroufi/ring-zoom";
import { cn } from "@/lib/utils";

/** The three base groups keep the colours the summary card gave them. */
import { useTheme } from "./theme";

const BASE_COLORS = ["#4FD1BE", "#F2B34B", "#F078A8"];
/** Marker pens for the sketch theme. */
const SKETCH_BASE = ["#2b3f6b", "#a8342f", "#3f7d78"];
const SKETCH_BASE_DARK = ["#a9c2ea", "#e8908d", "#8fcbc4"];
const SKETCH_SUB = ["#2b3f6b", "#a8342f", "#3f7d78", "#5b7fb5", "#8a5f8f", "#6f8f4a", "#b5763f", "#4a7f96"];
const SKETCH_SUB_DARK = ["#a9c2ea", "#e8908d", "#8fcbc4", "#9db4e0", "#c3a6d9", "#b9d49a", "#e9b48a", "#8fbfd6"];
const BASE_ICONS: LucideIcon[] = [ShoppingBasket, Sparkles, AlertTriangle];
/** A sub-category's own colour, by position in the drilled ring. */
const SUB_COLORS = ["#4FD1BE", "#F2B34B", "#F078A8", "#7B9CF5", "#8E7BE0", "#5FBF6A", "#E2874B", "#4FA8D1"];

const RING_R = 56;
const STROKE = 16;
const GAP = 3;
const BADGE = 24;
/** The name, the amount and the percentage, one under the other. */
const LABEL_W = 80;
const LABEL_H = 30;
/** Two callouts never sit closer than this, so their lines stay readable. */
const LABEL_GAP = 24;
/** How far the leader line runs straight out of the ring before it elbows. */
const LEAD_OUT = 13;
const PAD = 5;
/** Below this share a slice is too thin to carry its own callout. */
const TINY = 0.02;


type Point = { x: number; y: number };
type Box = { id: string; x: number; y: number; w: number; h: number };

/** Does the line cross the ring itself? Sampled: the ring is a circle, not a box. */
function crossesRing(a: Point, b: Point, center: Point) {
  const steps = 24;
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const x = a.x + (b.x - a.x) * t;
    const y = a.y + (b.y - a.y) * t;
    const distance = Math.hypot(x - center.x, y - center.y);
    if (distance < RING_R + STROKE / 2 - 1) return true;
  }
  return false;
}

/** Does the line pass through a label block (a hair inside it)? */
function hitsBox(a: Point, b: Point, box: Box) {
  const pad = 3;
  const left = box.x - pad;
  const right = box.x + box.w + pad;
  const top = box.y - pad;
  const bottom = box.y + box.h + pad;
  const steps = 40;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const x = a.x + (b.x - a.x) * t;
    const y = a.y + (b.y - a.y) * t;
    if (x >= left && x <= right && y >= top && y <= bottom) return true;
  }
  return false;
}

type Slice = { id: string; name: string; amount: number; color: string; Icon: LucideIcon };

type Callout = {
  id: string;
  name: string;
  amount: number;
  color: string;
  fraction: number;
  side: "left" | "right";
  /** Angle of the slice's middle, measured the same way as the arcs. */
  angle: number;
  /** Straight out of the ring, then the elbow into the label. */
  points: string;
  labelX: number;
  labelY: number;
};

/**
 * The month as a ring, big enough to read and to touch: the three base groups,
 * each slice with its own callout outside the ring, and the month's total in the
 * middle. Tapping a slice opens that group's own categories in the same ring.
 */
export function AnalyticsRing() {
  const { theme, resolvedMode } = useTheme();
  const basePalette = theme === "sketch" ? (resolvedMode === "dark" ? SKETCH_BASE_DARK : SKETCH_BASE) : BASE_COLORS;
  const subPalette = theme === "sketch" ? (resolvedMode === "dark" ? SKETCH_SUB_DARK : SKETCH_SUB) : SUB_COLORS;
  const { data, isLoading } = useSnapshot();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const [openGroupId, setOpenGroupId] = useState<string | null>(null);
  const [zooming, setZooming] = useState(false);

  // Arriving from the summary's small ring: grow into place instead of just
  // appearing, so the eye follows the same circle it tapped.
  useEffect(() => {
    if (pathname !== "/analytics") return;
    if (!consumeRingZoom()) return;
    setZooming(true);
    const timer = window.setTimeout(() => setZooming(false), 420);
    return () => window.clearTimeout(timer);
  }, [pathname]);

  const groups = useMemo(
    () => [...(data?.groups ?? [])].sort((a, b) => a.sortOrder - b.sortOrder).slice(0, 3),
    [data?.groups],
  );
  const expenses = data?.expenses ?? [];
  const categories = data?.categories ?? [];
  const spent = expenses.reduce((sum, expense) => sum + expense.amount, 0);
  const income = data?.household?.monthlyIncome ?? 0;

  const groupTotals = groups.map((group) => {
    const ids = new Set(categories.filter((category) => category.groupId === group.id).map((category) => category.id));
    return {
      id: group.id,
      name: group.name,
      amount: expenses.reduce((sum, expense) => (ids.has(expense.categoryId) ? sum + expense.amount : sum), 0),
    };
  });

  const openGroup = groupTotals.find((group) => group.id === openGroupId) ?? null;

  const slices: Slice[] = openGroup
    ? categories
        .filter((category) => category.groupId === openGroup.id)
        .map((category) => {
          const amount = expenses.reduce(
            (sum, expense) => (expense.categoryId === category.id ? sum + expense.amount : sum),
            0,
          );
          return { id: category.id, name: category.name, amount, Icon: resolveCategoryIcon(category) };
        })
        .filter((slice) => slice.amount > 0)
        .sort((a, b) => b.amount - a.amount)
        .map((slice, index) => ({ ...slice, color: subPalette[index % subPalette.length] }))
    : groupTotals.map((group, index) => ({
        ...group,
        color: basePalette[index % basePalette.length],
        Icon: BASE_ICONS[index % BASE_ICONS.length],
      }));

  const total = slices.reduce((sum, slice) => sum + slice.amount, 0);
  // Nothing spent yet: one quiet ring rather than a pile of faded badges.
  const empty = total <= 0;
  const gapAngle = GAP / RING_R;

  let from = 0;
  const arcs = slices.map((slice) => {
    const fraction = total > 0 ? slice.amount / total : 0;
    const sweep = fraction * Math.PI * 2;
    const arc = { ...slice, fraction, from, to: from + sweep };
    from += sweep;
    return arc;
  });

  const ringOuter = RING_R + STROKE / 2;
  const tiny = arcs.filter((arc) => arc.fraction > 0 && arc.fraction < TINY);
  const loud = arcs.filter((arc) => arc.fraction >= TINY);

  // One callout per slice worth naming, on whichever side of the ring its middle
  // points at, in the order it appears around the ring.
  const seeds = loud.map((arc) => {
    const angle = (arc.from + arc.to) / 2;
    const dx = Math.sin(angle);
    const dy = -Math.cos(angle);
    return { arc, angle, dx, dy, side: (dx >= 0 ? "right" : "left") as "left" | "right", idealY: dy * ringOuter };
  });

  const perSide = {
    left: seeds.filter((seed) => seed.side === "left").length,
    right: seeds.filter((seed) => seed.side === "right").length,
  };
  const stack = Math.max(perSide.left, perSide.right);
  const ringHeight = ringOuter * 2 + 12;
  const stackHeight = stack > 0 ? stack * LABEL_H + (stack - 1) * LABEL_GAP : 0;
  const H = Math.ceil(Math.max(ringHeight, stackHeight) + PAD * 2);
  const W = Math.ceil(2 * (LABEL_W + LEAD_OUT + 10 + ringOuter) + PAD * 2);
  const centerX = W / 2;
  const centerY = H / 2;

  // Push the callouts apart until none of them touch: sort by where the slice
  // points, then walk down the column keeping the minimum gap, and finally pull
  // the stack back inside the card if it ran past the bottom.
  // Where each label sits: its own column, sorted by the angle it belongs to and
  // pushed apart until no two of them touch.
  const spots = new Map<string, { side: "left" | "right"; x: number; y: number; edgeX: number }>();
  for (const side of ["left", "right"] as const) {
    const column = seeds
      .filter((seed) => seed.side === side)
      .sort((a, b) => a.idealY - b.idealY);
    const tops = column.map((seed) => centerY + seed.idealY - LABEL_H / 2);
    const minTop = PAD;
    const maxTop = H - PAD - LABEL_H;
    for (let pass = 0; pass < 3; pass++) {
      for (let i = 1; i < tops.length; i++) {
        tops[i] = Math.max(tops[i], tops[i - 1] + LABEL_H + LABEL_GAP);
      }
      const overflow = tops.length ? tops[tops.length - 1] - maxTop : 0;
      if (overflow > 0) {
        tops[tops.length - 1] = maxTop;
        for (let i = tops.length - 2; i >= 0; i--) {
          tops[i] = Math.min(tops[i], tops[i + 1] - LABEL_H - LABEL_GAP);
        }
      }
      for (let i = 0; i < tops.length; i++) {
        tops[i] = Math.max(tops[i], minTop);
        if (i > 0) tops[i] = Math.max(tops[i], tops[i - 1] + LABEL_H + LABEL_GAP);
      }
    }
    column.forEach((seed, index) => {
      const labelX = side === "right" ? W - PAD - LABEL_W : PAD;
      spots.set(seed.arc.id, {
        side,
        x: labelX,
        y: tops[index],
        edgeX: side === "right" ? labelX : labelX + LABEL_W,
      });
    });
  }

  const boxes = [...spots.entries()].map(([id, spot]) => ({
    id,
    x: spot.x,
    y: spot.y,
    w: LABEL_W,
    h: LABEL_H,
  }));

  // A straight line from the slice to its label wherever that line is clear: it is
  // the shortest, calmest connection. Only a line that would run through another
  // label or across the ring gets one bend, out of the slice and then across.
  const segments = (id: string, from: { x: number; y: number }, to: { x: number; y: number }) => {
    const clear = (a: { x: number; y: number }, b: { x: number; y: number }) => {
      if (crossesRing(a, b, { x: centerX, y: centerY })) return false;
      return !boxes.some((box) => box.id !== id && hitsBox(a, b, box));
    };
    if (clear(from, to)) return `${from.x.toFixed(1)},${from.y.toFixed(1)} ${to.x.toFixed(1)},${to.y.toFixed(1)}`;
    // One bend, just outside the ring, on the label's own side.
    const side = to.x > centerX ? 1 : -1;
    const bend = { x: from.x + side * LEAD_OUT, y: from.y };
    if (clear(from, bend) && clear(bend, to)) {
      return `${from.x.toFixed(1)},${from.y.toFixed(1)} ${bend.x.toFixed(1)},${bend.y.toFixed(1)} ${to.x.toFixed(1)},${to.y.toFixed(1)}`;
    }
    const bend2 = { x: from.x, y: to.y };
    return `${from.x.toFixed(1)},${from.y.toFixed(1)} ${bend2.x.toFixed(1)},${bend2.y.toFixed(1)} ${to.x.toFixed(1)},${to.y.toFixed(1)}`;
  };

  const placed = new Map<string, { x: number; y: number; points: string }>();
  for (const seed of seeds) {
    const spot = spots.get(seed.arc.id)!;
    const from = { x: centerX + seed.dx * (ringOuter + 2), y: centerY + seed.dy * (ringOuter + 2) };
    const to = { x: spot.edgeX, y: spot.y + LABEL_H / 2 };
    placed.set(seed.arc.id, { x: spot.x, y: spot.y, points: segments(seed.arc.id, from, to) });
  }

  const callouts: Callout[] = seeds.map((seed) => {
    const spot = placed.get(seed.arc.id)!;
    return {
      id: seed.arc.id,
      name: seed.arc.name,
      amount: seed.arc.amount,
      color: seed.arc.color,
      fraction: seed.arc.fraction,
      side: seed.side,
      angle: seed.angle,
      points: spot.points,
      labelX: spot.x,
      labelY: spot.y,
    };
  });

  const tinyTotal = tiny.reduce((sum, arc) => sum + arc.amount, 0);
  const tinyFraction = total > 0 ? tinyTotal / total : 0;

  const point = (angle: number, radius: number) => ({
    x: Math.cos(angle - Math.PI / 2) * radius,
    y: Math.sin(angle - Math.PI / 2) * radius,
  });

  const paths = arcs.map((arc) => {
    if (arc.fraction <= 0) return null;
    const start = arc.from + gapAngle / 2;
    const end = arc.to - gapAngle / 2;
    const a = point(start, RING_R);
    const b = point(end, RING_R);
    const largeArc = end - start > Math.PI ? 1 : 0;
    return {
      id: arc.id,
      color: arc.color,
      d: `M ${centerX + a.x} ${centerY + a.y} A ${RING_R} ${RING_R} 0 ${largeArc} 1 ${centerX + b.x} ${centerY + b.y}`,
    };
  });

  // A badge only sits on a slice wide enough to hold it; the rest are named by
  // their callout alone.
  const badges = seeds.filter((seed) => seed.arc.fraction >= 0.06);

  if (isLoading) {
    return <p className="paper-card rounded-lg p-6 text-center text-sm text-muted">جارٍ التحميل…</p>;
  }

  return (
    <section className="paper-card rounded-lg p-3" aria-label="شكل مصروف الشهر">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold">{openGroup ? openGroup.name : "شكل الشهر"}</h2>
          <p className="mt-0.5 text-xs text-muted">
            {openGroup
              ? `${formatMoney(openGroup.amount)} من ${formatMoney(spent)} · ${Math.round((openGroup.amount / Math.max(1, spent)) * 100)}%`
              : "المصروف على الأقسام التلاتة الأساسية"}
          </p>
        </div>
        {openGroup ? (
          <button
            type="button"
            onClick={() => setOpenGroupId(null)}
            data-ring-back
            className="flex shrink-0 items-center gap-1 rounded-full bg-bg-warm px-2.5 py-1 text-xs text-fg"
          >
            <Undo2 className="size-3.5" aria-hidden />
            رجوع
          </button>
        ) : null}
      </div>

      <div className={cn("mt-2 flex justify-center", zooming && "ring-zoom")}>
        <div key={openGroup?.id ?? "base"} className="ring-pop">
          <div className="relative" style={{ width: W, height: H }}>
            <svg
              width={W}
              height={H}
              viewBox={`0 0 ${W} ${H}`}
              className="select-none"
              role="img"
              aria-label={openGroup ? `فئات ${openGroup.name}` : "توزيع مصروف الشهر على الأقسام التلاتة"}
            >
              {empty ? (
                <circle
                  cx={centerX}
                  cy={centerY}
                  r={RING_R}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={STROKE}
                  className="text-muted"
                  opacity={0.4}
                />
              ) : (
                paths.map((path) =>
                  path ? (
                    <g key={path.id}>
                      <path d={path.d} fill="none" stroke={path.color} strokeWidth={STROKE} strokeLinecap="butt" />
                      {/* The arc itself is thin under a finger: this one answers the tap. */}
                      <path
                        d={path.d}
                        fill="none"
                        stroke="transparent"
                        strokeWidth={STROKE + 22}
                        className="cursor-pointer"
                        onPointerDown={() => {
                          if (!openGroup) setOpenGroupId(path.id);
                        }}
                        onClick={() => {
                          if (!openGroup) setOpenGroupId(path.id);
                        }}
                      />
                    </g>
                  ) : null,
                )
              )}

              {/* The leader lines sit under the labels: out of the slice, then a
                  bend into the callout it belongs to. */}
              {empty
                ? null
                : callouts.map((callout) => (
                    <polyline
                      key={`${callout.id}-lead`}
                      points={callout.points}
                      fill="none"
                      stroke={callout.color}
                      strokeWidth={1.4}
                      strokeLinejoin="round"
                      opacity={0.85}
                    />
                  ))}
            </svg>

            {empty ? null : badges.map(({ arc, angle }) => {
              const canDrill = !openGroup && arc.amount > 0;
              const dx = Math.sin(angle);
              const dy = -Math.cos(angle);
              return (
                <button
                  type="button"
                  key={`${arc.id}-badge`}
                  disabled={!canDrill}
                  aria-hidden={canDrill ? undefined : true}
                  aria-label={canDrill ? `افتح فئات ${arc.name}` : undefined}
                  onClick={canDrill ? () => setOpenGroupId(arc.id) : undefined}
                  className={cn(
                    "absolute grid place-items-center rounded-full",
                    canDrill && "cursor-pointer before:absolute before:-inset-2 before:content-['']",
                  )}
                  style={{
                    width: BADGE,
                    height: BADGE,
                    left: centerX + dx * RING_R - BADGE / 2,
                    top: centerY + dy * RING_R - BADGE / 2,
                    backgroundColor: arc.color,
                    color: "#0f2f2b",
                    boxShadow: "0 0 0 2px var(--surface, #fff)",
                  }}
                >
                  <arc.Icon className="size-3" />
                </button>
              );
            })}

            {empty ? null : callouts.map((callout) => {
              const canDrill = !openGroup && callout.amount > 0;
              return (
                <button
                  type="button"
                  key={`${callout.id}-label`}
                  disabled={!canDrill}
                  aria-hidden={canDrill ? undefined : true}
                  aria-label={canDrill ? `افتح فئات ${callout.name}` : undefined}
                  onClick={canDrill ? () => setOpenGroupId(callout.id) : undefined}
                  className={cn("absolute", canDrill && "cursor-pointer")}
                  style={{
                    left: callout.labelX,
                    top: callout.labelY,
                    width: LABEL_W,
                    height: LABEL_H,
                    textAlign: callout.side === "right" ? "right" : "left",
                  }}
                >
                  <span className="flex items-center gap-1 text-[10px] leading-[11px]" style={{ color: callout.color, justifyContent: callout.side === "right" ? "flex-end" : "flex-start" }}>
                    <span className="inline-block size-1.5 shrink-0 rounded-full" style={{ backgroundColor: callout.color }} />
                    <span className="truncate">{callout.name}</span>
                  </span>
                  <span className="num mt-0.5 block text-[11px] font-semibold leading-[12px]">{formatMoney(callout.amount)}</span>
                  <span className="num block text-[9px] leading-[11px] text-subtle">{Math.round(callout.fraction * 100)}%</span>
                </button>
              );
            })}

            <div
              className="pointer-events-none absolute flex flex-col items-center justify-center text-center"
              style={{ left: centerX - RING_R, top: centerY - RING_R, width: RING_R * 2, height: RING_R * 2 }}
            >
              <span className="text-[10px] leading-none text-muted">{openGroup ? openGroup.name : "المصروف"}</span>
              <span className="num mt-1.5 text-lg font-semibold leading-none">{formatMoney(total)}</span>
              <span className="mt-1.5 text-[9px] leading-none text-muted">
                {openGroup ? `من ${formatMoney(spent)}` : `من ${formatMoney(income)}`}
              </span>
            </div>
          </div>
        </div>
      </div>

      {empty ? null : tiny.length ? (
        <div className="mt-1 flex items-center justify-center gap-1.5 text-[10px] text-muted">
          <span className="flex items-center gap-0.5">
            {tiny.slice(0, 4).map((arc) => (
              <span key={arc.id} className="inline-block size-1.5 rounded-full" style={{ backgroundColor: arc.color }} />
            ))}
          </span>
          <span>شرائح صغيرة ({tiny.length})</span>
          <span className="num font-semibold text-fg">{formatMoney(tinyTotal)}</span>
          <span className="num">{Math.round(tinyFraction * 100)}%</span>
        </div>
      ) : null}

      {empty ? null : (
        <p className="mt-1 text-center text-[11px] text-muted">
          {openGroup ? "اضغط «رجوع» ترجع للأقسام التلاتة" : "اضغط على أي قطعة تشوف فئاتها الفرعية"}
        </p>
      )}
    </section>
  );
}
