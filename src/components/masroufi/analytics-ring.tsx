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

const RADIUS = 84;
const STROKE = 22;
const GAP = 3;
const BADGE = 26;
const LABEL_W = 58;
const LABEL_H = 46;
const LABEL_GAP = 5;
/** Extra room between a left-hand label block and its slice. */
const LEFT_CLEARANCE = 9;
/** The whole thing, badges and names included. */
const EXTENT = RADIUS + BADGE / 2 + 2;

type Slice = { id: string; name: string; amount: number; color: string; Icon: LucideIcon };

/**
 * The month as a ring, big enough to read and to touch: the three base groups,
 * each slice with its icon and its amount, and the month's total in the middle.
 * Tapping a slice opens that group's own categories in the same ring.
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
  const gapAngle = GAP / RADIUS;

  let from = 0;
  const arcs = slices.map((slice) => {
    const fraction = total > 0 ? slice.amount / total : 0;
    const sweep = fraction * Math.PI * 2;
    const arc = { ...slice, fraction, from, to: from + sweep };
    from += sweep;
    return arc;
  });

  // A slice with nothing in it has no width, so its badge would land on a
  // neighbour's: push it clear along the ring.
  const MIN_SEPARATION = 0.5;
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

  let minX = -EXTENT;
  let maxX = EXTENT;
  let minY = -EXTENT;
  let maxY = EXTENT;

  const marks = arcs.map((arc, index) => {
    const angle = badgeAngles[index];
    const dx = Math.sin(angle);
    const dy = -Math.cos(angle);
    const bx = dx * RADIUS;
    const by = dy * RADIUS;
    const side = dx > 0.35 ? "right" : dx < -0.35 ? "left" : dy > 0 ? "bottom" : "top";
    let lx: number;
    let ly: number;
    if (side === "right" || side === "left") {
      ly = by + dy * (BADGE / 2 + LABEL_GAP) - LABEL_H / 2;
      minY = Math.min(minY, ly);
      maxY = Math.max(maxY, ly + LABEL_H);
      if (side === "right") {
        lx = bx + BADGE / 2 + LABEL_GAP;
        maxX = Math.max(maxX, lx + LABEL_W);
      } else {
        // The name, the amount and the percentage are one right-aligned block, so the
        // percentage is the line nearest the ring. The left-hand block is pushed out by
        // a little more so that number clears its own slice instead of touching it.
        lx = bx - BADGE / 2 - LABEL_GAP - LABEL_W - LEFT_CLEARANCE;
        minX = Math.min(minX, lx);
      }
    } else {
      lx = bx - LABEL_W / 2;
      ly = by + (side === "bottom" ? BADGE / 2 + LABEL_GAP : -BADGE / 2 - LABEL_GAP - LABEL_H);
      minX = Math.min(minX, lx);
      maxX = Math.max(maxX, lx + LABEL_W);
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

  const paths = arcs.map((arc) => {
    if (arc.fraction <= 0) return null;
    const start = arc.from + gapAngle / 2;
    const end = arc.to - gapAngle / 2;
    const a = point(start, RADIUS);
    const b = point(end, RADIUS);
    const largeArc = end - start > Math.PI ? 1 : 0;
    return {
      id: arc.id,
      color: arc.color,
      d: `M ${a.x} ${a.y} A ${RADIUS} ${RADIUS} 0 ${largeArc} 1 ${b.x} ${b.y}`,
    };
  });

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
        <div key={openGroup?.id ?? "base"} className="ring-pop" style={{ width: W, height: H }}>
          <div className="relative" style={{ width: W, height: H }}>
            <svg
              width={W}
              height={H}
              viewBox={`${minX} ${minY} ${W} ${H}`}
              className="select-none"
              role="img"
              aria-label={openGroup ? `فئات ${openGroup.name}` : "توزيع مصروف الشهر على الأقسام التلاتة"}
            >
              {empty ? (
                <circle cx={0} cy={0} r={RADIUS} fill="none" stroke="currentColor" strokeWidth={STROKE} className="text-muted" opacity={0.4} />
              ) : paths.map((path) =>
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
              )}
            </svg>

            {empty ? null : marks.map((arc) => {
              // The badge and the name are part of the slice they sit on: tapping
              // either opens the group, exactly as tapping the arc does.
              const canDrill = !openGroup && arc.amount > 0;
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
                    // A finger needs more than a 26px dot: this widens the touch
                    // area without moving the badge itself.
                    canDrill && "cursor-pointer before:absolute before:-inset-2 before:content-['']",
                    arc.amount > 0 ? "" : "opacity-40",
                  )}
                  style={{
                    width: BADGE,
                    height: BADGE,
                    left: centerX + arc.bx - BADGE / 2,
                    top: centerY + arc.by - BADGE / 2,
                    backgroundColor: arc.color,
                    color: "#0f2f2b",
                    // A hairline of card colour so the badge reads as a button on the
                    // arc, not as a bump in it.
                    boxShadow: "0 0 0 2px var(--surface, #fff)",
                  }}
                >
                  <arc.Icon className="size-3.5" />
                </button>
              );
            })}

            {empty ? null : marks.map((arc) => {
              const canDrill = !openGroup && arc.amount > 0;
              return (
                <button
                  type="button"
                  key={`${arc.id}-label`}
                  disabled={!canDrill}
                  aria-hidden={canDrill ? undefined : true}
                  aria-label={canDrill ? `افتح فئات ${arc.name}` : undefined}
                  onClick={canDrill ? () => setOpenGroupId(arc.id) : undefined}
                  className={cn("absolute", canDrill && "cursor-pointer", arc.amount > 0 ? "" : "opacity-50")}
                  style={{
                    left: centerX + arc.lx,
                    top: centerY + arc.ly,
                    width: LABEL_W,
                    height: LABEL_H,
                    textAlign: arc.side === "right" ? "left" : arc.side === "left" ? "right" : "center",
                  }}
                >
                  <span className="block text-[10px] leading-[11px] text-muted">{arc.name}</span>
                  <span className="num mt-0.5 block text-[11px] font-semibold leading-[13px]">{formatMoney(arc.amount)}</span>
                  <span className="num mt-0.5 block text-[10px] leading-[11px] text-subtle">
                    {Math.round(arc.fraction * 100)}%
                  </span>
                </button>
              );
            })}

            <div
              className="pointer-events-none absolute flex flex-col items-center justify-center text-center"
              style={{ left: centerX - RADIUS, top: centerY - RADIUS, width: RADIUS * 2, height: RADIUS * 2 }}
            >
              <span className="text-[10px] leading-none text-muted">{openGroup ? openGroup.name : "المصروف"}</span>
              <span className="num mt-1.5 text-xl font-semibold leading-none">{formatMoney(total)}</span>
              <span className="mt-1.5 text-[9px] leading-none text-muted">
                {openGroup ? `من ${formatMoney(spent)}` : `من ${formatMoney(income)}`}
              </span>
            </div>
          </div>
        </div>
      </div>

      {empty ? null : (
        <p className="mt-1 text-center text-[11px] text-muted">
          {openGroup ? "اضغط «رجوع» ترجع للأقسام التلاتة" : "اضغط على أي قطعة تشوف فئاتها الفرعية"}
        </p>
      )}
    </section>
  );
}
