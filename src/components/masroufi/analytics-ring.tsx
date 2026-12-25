import { useEffect, useMemo, useRef, useState } from "react";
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

/** A hair of empty ring between slices, so two neighbours never read as one. */
const GAP = 3;

/* The three main groups: a big ring, an icon badge on each slice with its name
   and its numbers written right beside it. No leader lines. */
const BASE_R = 84;
const BASE_STROKE = 22;
const BASE_BADGE = 26;
const BASE_LABEL_W = 58;
const BASE_LABEL_H = 46;
const BASE_LABEL_GAP = 5;
/** Extra room between a left-hand label block and its slice. */
const LEFT_CLEARANCE = 9;
/** The whole thing, badges and names included. */
const BASE_EXTENT = BASE_R + BASE_BADGE / 2 + 2;

/* A drilled group's categories: a smaller ring, and every category named in a
   column outside it, joined to its slice by a leader line. */
const STROKE = 18;
/** The ring takes every pixel the label columns leave, between these bounds. */
const RING_OUTER_MIN = 46;
const RING_OUTER_MAX = 96;
/** The drawing reaches into the card's own padding, so the ring gets the room the
    card already has instead of sitting inside a second margin. */
const BLEED = 8;
/** Air between a label box, its lanes and the ring itself. */
const LANE_CLEAR = 4;
/** The closest two lanes ever sit, so each line keeps its own corridor. */
const LANE_STEP = 3.4;
const BADGE = 26;
/** A label column is only as wide as the names it holds, measured below. */
const LABEL_H = 30;
/** Two callouts never sit closer than this, so their lines stay readable. */
const LABEL_GAP = 24;
/** How far the leader line runs straight out of the ring before it elbows. */
const LEAD_OUT = 13;
const PAD = 4;
/** Fallback width of the callout drawing, replaced by the card's real width. */
const DRILL_W = 328;
/** Below this share a slice is too thin to carry its own callout. */
const TINY = 0.02;

/** How wide a label column has to be for these names, measured in the app's own
    font so a long name is never cut short, plus the dot that colours it. */
function columnWidth(names: string[], tick = 0): number {
  void tick;
  if (!names.length) return 0;
  let widest = 0;
  if (typeof document !== "undefined") {
    const probe = document.createElement("span");
    probe.style.cssText = "position:absolute;left:-9999px;top:0;white-space:nowrap;font-size:9px;line-height:11px;";
    document.body.appendChild(probe);
    for (const name of names) {
      probe.textContent = name;
      widest = Math.max(widest, probe.getBoundingClientRect().width);
    }
    probe.remove();
  }
  if (!widest) widest = Math.max(...names.map((name) => name.length * 4.6));
  return Math.min(88, Math.max(40, Math.ceil(widest) + 12));
}

type Slice = { id: string; name: string; amount: number; color: string; Icon: LucideIcon };
type Arc = Slice & { fraction: number; from: number; to: number };

const point = (angle: number, radius: number) => ({
  x: Math.cos(angle - Math.PI / 2) * radius,
  y: Math.sin(angle - Math.PI / 2) * radius,
});

/* ------------------------------------------------------------------ */
/* The three main groups: badges and names beside the ring, no lines.  */
/* ------------------------------------------------------------------ */

function BaseRing({
  arcs,
  total,
  income,
  empty,
  onDrill,
}: {
  arcs: Arc[];
  total: number;
  income: number;
  empty: boolean;
  onDrill: (id: string) => void;
}) {
  const gapAngle = GAP / BASE_R;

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

  let minX = -BASE_EXTENT;
  let maxX = BASE_EXTENT;
  let minY = -BASE_EXTENT;
  let maxY = BASE_EXTENT;

  const marks = arcs.map((arc, index) => {
    const angle = badgeAngles[index];
    const dx = Math.sin(angle);
    const dy = -Math.cos(angle);
    const bx = dx * BASE_R;
    const by = dy * BASE_R;
    const side = dx > 0.35 ? "right" : dx < -0.35 ? "left" : dy > 0 ? "bottom" : "top";
    let lx: number;
    let ly: number;
    if (side === "right" || side === "left") {
      ly = by + dy * (BASE_BADGE / 2 + BASE_LABEL_GAP) - BASE_LABEL_H / 2;
      minY = Math.min(minY, ly);
      maxY = Math.max(maxY, ly + BASE_LABEL_H);
      if (side === "right") {
        lx = bx + BASE_BADGE / 2 + BASE_LABEL_GAP;
        maxX = Math.max(maxX, lx + BASE_LABEL_W);
      } else {
        // The name, the amount and the percentage are one right-aligned block, so the
        // percentage is the line nearest the ring. The left-hand block is pushed out by
        // a little more so that number clears its own slice instead of touching it.
        lx = bx - BASE_BADGE / 2 - BASE_LABEL_GAP - BASE_LABEL_W - LEFT_CLEARANCE;
        minX = Math.min(minX, lx);
      }
    } else {
      lx = bx - BASE_LABEL_W / 2;
      ly = by + (side === "bottom" ? BASE_BADGE / 2 + BASE_LABEL_GAP : -BASE_BADGE / 2 - BASE_LABEL_GAP - BASE_LABEL_H);
      minX = Math.min(minX, lx);
      maxX = Math.max(maxX, lx + BASE_LABEL_W);
      minY = Math.min(minY, ly);
      maxY = Math.max(maxY, ly + BASE_LABEL_H);
    }
    return { ...arc, bx, by, lx, ly, side };
  });

  // A name, its amount and its percentage are one block, and the block has to stay
  // off the ring: push it straight away from the centre until its nearest corner
  // clears the ring's outer edge by CLEAR.
  const RING_OUT = BASE_R + BASE_STROKE / 2;
  const CLEAR = 4;
  for (const mark of marks) {
    for (let guard = 0; guard < 6; guard++) {
      const nx = Math.max(mark.lx, Math.min(0, mark.lx + BASE_LABEL_W));
      const ny = Math.max(mark.ly, Math.min(0, mark.ly + BASE_LABEL_H));
      const distance = Math.hypot(nx, ny);
      if (distance >= RING_OUT + CLEAR) break;
      const need = RING_OUT + CLEAR - distance;
      const ux = distance > 0 ? nx / distance : mark.bx >= 0 ? 1 : -1;
      const uy = distance > 0 ? ny / distance : 0;
      mark.lx += ux * (need + 0.5);
      mark.ly += uy * (need + 0.5);
    }
  }
  for (const mark of marks) {
    minX = Math.min(minX, mark.lx);
    maxX = Math.max(maxX, mark.lx + BASE_LABEL_W);
    minY = Math.min(minY, mark.ly);
    maxY = Math.max(maxY, mark.ly + BASE_LABEL_H);
  }

  const W = Math.ceil(maxX - minX);
  const H = Math.ceil(maxY - minY);
  const centerX = -minX;
  const centerY = -minY;

  const paths = arcs.map((arc) => {
    if (arc.fraction <= 0) return null;
    const start = arc.from + gapAngle / 2;
    const end = arc.to - gapAngle / 2;
    const a = point(start, BASE_R);
    const b = point(end, BASE_R);
    const largeArc = end - start > Math.PI ? 1 : 0;
    return {
      id: arc.id,
      color: arc.color,
      d: `M ${a.x} ${a.y} A ${BASE_R} ${BASE_R} 0 ${largeArc} 1 ${b.x} ${b.y}`,
    };
  });

  return (
    <div className="relative" style={{ width: W, height: H }}>
      <svg
        width={W}
        height={H}
        viewBox={`${minX} ${minY} ${W} ${H}`}
        className="select-none"
        role="img"
        aria-label="توزيع مصروف الشهر على الأقسام التلاتة"
      >
        {empty ? (
          <circle cx={0} cy={0} r={BASE_R} fill="none" stroke="currentColor" strokeWidth={BASE_STROKE} className="text-muted" opacity={0.4} />
        ) : paths.map((path) =>
          path ? (
            <g key={path.id}>
              <path d={path.d} fill="none" stroke={path.color} strokeWidth={BASE_STROKE} strokeLinecap="butt" />
              {/* The arc itself is thin under a finger: this one answers the tap. */}
              <path
                d={path.d}
                fill="none"
                stroke="transparent"
                strokeWidth={BASE_STROKE + 22}
                className="cursor-pointer"
                onPointerDown={() => onDrill(path.id)}
                onClick={() => onDrill(path.id)}
              />
            </g>
          ) : null,
        )}
      </svg>

      {empty ? null : marks.filter((arc) => arc.amount > 0).map((arc) => {
        // The badge and the name are part of the slice they sit on: tapping
        // either opens the group, exactly as tapping the arc does.
        const canDrill = true;
        return (
          <button
            type="button"
            key={`${arc.id}-badge`}
            disabled={!canDrill}
            aria-hidden={canDrill ? undefined : true}
            aria-label={canDrill ? `افتح فئات ${arc.name}` : undefined}
            onClick={canDrill ? () => onDrill(arc.id) : undefined}
            className={cn(
              "absolute grid place-items-center rounded-full",
              // A finger needs more than a 26px dot: this widens the touch
              // area without moving the badge itself.
              canDrill && "cursor-pointer before:absolute before:-inset-2 before:content-['']",
              arc.amount > 0 ? "" : "opacity-40",
            )}
            style={{
              width: BASE_BADGE,
              height: BASE_BADGE,
              left: centerX + arc.bx - BASE_BADGE / 2,
              top: centerY + arc.by - BASE_BADGE / 2,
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

      {empty ? null : marks.filter((arc) => arc.amount > 0).map((arc) => {
        const canDrill = true;
        return (
          <button
            type="button"
            key={`${arc.id}-label`}
            disabled={!canDrill}
            aria-hidden={canDrill ? undefined : true}
            aria-label={canDrill ? `افتح فئات ${arc.name}` : undefined}
            onClick={canDrill ? () => onDrill(arc.id) : undefined}
            className={cn("absolute", canDrill && "cursor-pointer", arc.amount > 0 ? "" : "opacity-50")}
            style={{
              left: centerX + arc.lx,
              top: centerY + arc.ly,
              width: BASE_LABEL_W,
              height: BASE_LABEL_H,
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
        style={{ left: centerX - BASE_R, top: centerY - BASE_R, width: BASE_R * 2, height: BASE_R * 2 }}
      >
        <span className="text-[10px] leading-none text-muted">المصروف</span>
        <span className="num mt-1.5 text-xl font-semibold leading-none">{formatMoney(total)}</span>
        <span className="mt-1.5 text-[9px] leading-none text-muted">من {formatMoney(income)}</span>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* A drilled group: every category named outside, each joined to its   */
/* slice by a leader line that leaves the ring, turns once into its    */
/* own lane, then runs across into the name. No two lines cross.       */
/* ------------------------------------------------------------------ */

function DrillRing({
  arcs,
  name,
  total,
  spent,
  empty,
}: {
  arcs: Arc[];
  name: string;
  total: number;
  spent: number;
  empty: boolean;
}) {
  // The drawing is measured against the card it sits in, so no amount can ever
  // hang over the card's edge on a narrower phone.
  const [W, setW] = useState(DRILL_W);
  // The label columns are measured in the app's own font, so measure again once
  // that font has actually loaded; before that the probe reads a narrower fallback.
  const [fontTick, setFontTick] = useState(0);
  // The columns are finally sized from the names as they really render: a hidden
  // probe can read a fallback font, but the drawn span always knows its own width.
  const [nameW, setNameW] = useState({ left: 0, right: 0 });
  useEffect(() => {
    if (typeof document === "undefined" || !document.fonts) return;
    document.fonts.ready.then(() => setFontTick((tick) => tick + 1)).catch(() => {});
  }, []);
  const boxRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const apply = () => {
      const next = Math.floor(el.clientWidth);
      if (next > 200) setW(next);
    };
    apply();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(apply);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const widths = { left: 0, right: 0 };
    el.querySelectorAll<HTMLElement>("[data-callout-name]").forEach((span) => {
      const side = span.dataset.side === "right" ? "right" : "left";
      widths[side] = Math.max(widths[side], span.scrollWidth);
    });
    if (widths.left && (widths.left !== nameW.left || widths.right !== nameW.right)) setNameW(widths);
  });
  const tiny = arcs.filter((arc) => arc.fraction > 0 && arc.fraction < TINY);
  const loud = arcs.filter((arc) => arc.fraction >= TINY);

  // One callout per slice worth naming, on whichever side of the ring its middle
  // points at, in the order it appears around the ring.
  const seeds = loud.map((arc) => {
    const angle = (arc.from + arc.to) / 2;
    const dx = Math.sin(angle);
    const dy = -Math.cos(angle);
    return { arc, angle, dx, dy, side: (dx >= 0 ? "right" : "left") as "left" | "right" };
  });

  const perSide = {
    left: seeds.filter((seed) => seed.side === "left").length,
    right: seeds.filter((seed) => seed.side === "right").length,
  };
  const stack = Math.max(perSide.left, perSide.right);
  // Each column is only as wide as its own names, the lanes keep their spacing, and
  // the ring takes every pixel that is left over: as big as the drawing asks for,
  // sitting as far right as the right-hand column allows.
  const drawW = W + BLEED * 2;
  const labelL = nameW.left
    ? Math.min(88, Math.max(40, nameW.left + 12))
    : columnWidth(seeds.filter((seed) => seed.side === "left").map((seed) => seed.arc.name), fontTick);
  const labelR = nameW.right
    ? Math.min(88, Math.max(40, nameW.right + 12))
    : columnWidth(seeds.filter((seed) => seed.side === "right").map((seed) => seed.arc.name), fontTick);
  const corridorL = Math.max(12, perSide.left * LANE_STEP);
  const corridorR = Math.max(8, perSide.right * LANE_STEP);
  const fit = (drawW - 2 * PAD - labelL - labelR - 4 * LANE_CLEAR - corridorL - corridorR) / 2;
  const ringOuter = Math.max(RING_OUTER_MIN, Math.min(RING_OUTER_MAX, fit));
  const ringR = ringOuter - STROKE / 2;
  const gapAngle = GAP / ringR;
  const centerX = PAD + labelL + LANE_CLEAR + corridorL + LANE_CLEAR + ringOuter + Math.max(0, fit - ringOuter);
  const ringHeight = ringOuter * 2 + 12;
  const stackHeight = stack > 0 ? stack * LABEL_H + (stack - 1) * LABEL_GAP : 0;
  const H = Math.ceil(Math.max(ringHeight, stackHeight) + PAD * 2);
  const centerY = H / 2;
  const sized = seeds.map((seed) => ({ ...seed, idealY: seed.dy * ringOuter }));

  // Push the callouts apart until none of them touch: sort by where the slice
  // points, then walk down the column keeping the minimum gap, and finally pull
  // the stack back inside the card if it ran past the bottom.
  const placed = new Map<string, { x: number; y: number; points: string }>();
  for (const side of ["left", "right"] as const) {
    const column = sized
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

    // One lane per name, stepping inward as the names go down the column: the top
    // name turns nearest the names, the bottom name nearest the ring. A line only
    // ever crosses lanes that lie between it and its own row, and every lane is on
    // the far side of it, so no two lines can meet.
    const labelW = side === "right" ? labelR : labelL;
    const labelX = side === "right" ? drawW - PAD - labelW : PAD;
    const edgeX = side === "right" ? labelX : labelX + labelW;
    const laneFar = ringOuter + LANE_CLEAR;
    const laneNear = laneFar + (side === "right" ? corridorR : corridorL);
    const lanes = column.map((_, index) =>
      column.length > 1 ? laneNear - ((laneNear - laneFar) * index) / (column.length - 1) : laneNear,
    );

    column.forEach((seed, index) => {
      const labelY = tops[index];
      const sign = side === "right" ? 1 : -1;
      // Out of the slice, out to this name's own lane, down that lane, then out into
      // the name. Every run travels away from the ring, so no run doubles back over
      // another line's lane.
      const stubX = centerX + sign * (Math.abs(seed.dx) * (ringOuter + 2));
      const stubY = centerY + seed.dy * (ringOuter + 2);
      const laneX = centerX + sign * lanes[index];
      const labelMid = labelY + LABEL_H / 2;
      const points = `${stubX.toFixed(1)},${stubY.toFixed(1)} ${laneX.toFixed(1)},${stubY.toFixed(1)} ${laneX.toFixed(1)},${labelMid.toFixed(1)} ${edgeX.toFixed(1)},${labelMid.toFixed(1)}`;
      placed.set(seed.arc.id, { x: labelX, y: labelY, points });
    });
  }

  const callouts = seeds.map((seed) => {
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

  const paths = arcs.map((arc) => {
    if (arc.fraction <= 0) return null;
    const start = arc.from + gapAngle / 2;
    const end = arc.to - gapAngle / 2;
    const a = point(start, ringR);
    const b = point(end, ringR);
    const largeArc = end - start > Math.PI ? 1 : 0;
    return {
      id: arc.id,
      color: arc.color,
      d: `M ${centerX + a.x} ${centerY + a.y} A ${ringR} ${ringR} 0 ${largeArc} 1 ${centerX + b.x} ${centerY + b.y}`,
    };
  });

  // A badge only sits on a slice wide enough to hold it; the rest are named by
  // their callout alone.
  const badges = seeds.filter((seed) => seed.arc.fraction >= 0.06);

  return (
    <div ref={boxRef} className="w-full">
    <div className="relative mx-auto" style={{ width: drawW, height: H, marginLeft: -BLEED, marginRight: -BLEED }}>
      <svg
        width={drawW}
        height={H}
        viewBox={`0 0 ${drawW} ${H}`}
        className="select-none"
        role="img"
        aria-label="فئات المجموعة"
      >
        {empty ? (
          <circle
            cx={centerX}
            cy={centerY}
            r={ringR}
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
        const dx = Math.sin(angle);
        const dy = -Math.cos(angle);
        return (
          <span
            key={`${arc.id}-badge`}
            aria-hidden
            className="absolute grid place-items-center rounded-full"
            style={{
              width: BADGE,
              height: BADGE,
              left: centerX + dx * ringR - BADGE / 2,
              top: centerY + dy * ringR - BADGE / 2,
              backgroundColor: arc.color,
              color: "#0f2f2b",
              boxShadow: "0 0 0 2px var(--surface, #fff)",
            }}
          >
            <arc.Icon className="size-3" />
          </span>
        );
      })}

      {empty ? null : callouts.map((callout) => (
        <div
          key={`${callout.id}-label`}
          className="absolute"
          style={{
            left: callout.labelX,
            top: callout.labelY,
            width: callout.side === "right" ? labelR : labelL,
            height: LABEL_H,
            textAlign: callout.side === "right" ? "right" : "left",
          }}
        >
          <span
            className="flex items-center gap-0.5 text-[9px] leading-[11px]"
            style={{ color: callout.color, justifyContent: callout.side === "right" ? "flex-end" : "flex-start" }}
          >
            <span className="inline-block size-1.5 shrink-0 rounded-full" style={{ backgroundColor: callout.color }} />
            <span className="truncate" data-callout-name data-side={callout.side}>{callout.name}</span>
          </span>
          {/* The amount and the percentage wear the slice's own ink, so the
              whole callout reads as one block of that category. */}
          <span className="num mt-0.5 block text-[11px] font-semibold leading-[12px]" style={{ color: callout.color }}>{formatMoney(callout.amount)}</span>
          <span className="num block text-[9px] leading-[11px]" style={{ color: callout.color }}>{Math.round(callout.fraction * 100)}%</span>
        </div>
      ))}

      <div
        className="pointer-events-none absolute flex flex-col items-center justify-center text-center"
        style={{ left: centerX - ringR, top: centerY - ringR, width: ringR * 2, height: ringR * 2 }}
      >
        <span className="text-[10px] leading-none text-muted">{name}</span>
        <span className="num mt-1.5 text-xl font-semibold leading-none">{formatMoney(total)}</span>
        <span className="mt-1.5 text-[9px] leading-none text-muted">من {formatMoney(spent)}</span>
      </div>
    </div>
    </div>
  );
}

/**
 * The month as a ring, big enough to read and to touch: the three base groups
 * with their icons and their numbers beside the ring, and the month's total in
 * the middle. Tapping a group opens its own categories in the same ring, each
 * named outside the ring and joined to its slice by a leader line.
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

  let from = 0;
  const arcs: Arc[] = slices.map((slice) => {
    const fraction = total > 0 ? slice.amount / total : 0;
    const sweep = fraction * Math.PI * 2;
    const arc = { ...slice, fraction, from, to: from + sweep };
    from += sweep;
    return arc;
  });

  const tiny = openGroup ? arcs.filter((arc) => arc.fraction > 0 && arc.fraction < TINY) : [];
  const tinyTotal = tiny.reduce((sum, arc) => sum + arc.amount, 0);
  const tinyFraction = total > 0 ? tinyTotal / total : 0;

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
          {openGroup ? (
            <DrillRing arcs={arcs} name={openGroup.name} total={total} spent={spent} empty={empty} />
          ) : (
            <BaseRing arcs={arcs} total={total} income={income} empty={empty} onDrill={setOpenGroupId} />
          )}
        </div>
      </div>

      {empty || !openGroup ? null : tiny.length ? (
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
