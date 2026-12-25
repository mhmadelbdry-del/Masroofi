import { cn } from "@/lib/utils";

/**
 * The trend line chart on its own, so it can be rendered and measured without the
 * page around it. It owns its scale: the ceiling comes from the data, and a value
 * that is not a number is treated as zero instead of poisoning the axis.
 */
export type TrendMonth = { year: number; month: number; label: string; totals: { groupId: string; name: string; amount: number }[] };
export type TrendSeries = { key: string; label: string; color: string; style?: "solid" | "halftone" };

/** The month's whole spend, added up from every group, drawn as its own dotted line. */
export const TOTAL_KEY = "__total";

const W = 360;
const H = 172;
/* The numbers live inside the plot's own width: the axis takes a narrow column on the
   left and the drawing runs to the card's edge on both sides, so nothing is padded
   away and the chart never looks shifted off the card. */
const PAD = { top: 14, bottom: 22, left: 16, right: 16 };

export function trendAmount(month: TrendMonth, key: string): number {
  if (key === TOTAL_KEY) {
    return month.totals.reduce((sum, total) => {
      const amount = Number(total.amount);
      return sum + (Number.isFinite(amount) ? amount : 0);
    }, 0);
  }
  const raw = Number(month.totals.find((total) => total.groupId === key)?.amount ?? 0);
  return Number.isFinite(raw) ? raw : 0;
}

export function TrendChart({
  months,
  series,
  selected,
  onSelect,
}: {
  months: TrendMonth[];
  series: TrendSeries[];
  selected: number | null;
  onSelect: (index: number) => void;
}) {
  const amounts = months.flatMap((month) => series.map((line) => trendAmount(month, line.key)));
  const max = amounts.length ? Math.max(1, ...amounts) : 1;
  // The vertical axis counts in tens of thousands: 0, 10,000, 20,000 …
  const step = 10000;
  const top = Math.max(step, Math.ceil(max / step) * step);
  const axisLabel = (value: number) =>
    Number.isFinite(value) ? Math.round(value).toLocaleString("en-US") : "0";
  const plotW = W - PAD.left - PAD.right;
  const plotH = H - PAD.top - PAD.bottom;
  // The first month sits one month's spacing in from the vertical axis, so no point
  // or label is pinned to the axis itself.
  const gap = plotW / Math.max(1, months.length);
  const x = (index: number) => PAD.left + gap * (index + 1);
  const y = (value: number) => PAD.top + plotH - (plotH * value) / top;
  const gridValues: number[] = [];
  for (let value = 0; value <= top; value += step) gridValues.push(value);

  return (
        <svg
          viewBox={`0 0 ${W} ${H}`}
          style={{ direction: "ltr" }}
          className="block w-full touch-pan-y select-none"
          role="img"
          aria-label="الإنفاق الشهري لكل مجموعة"
        >
          {gridValues.map((value) => (
            <g key={value}>
              <line
                x1={PAD.left}
                x2={W - PAD.right}
                y1={y(value)}
                y2={y(value)}
                className="stroke-border"
                strokeDasharray={value === 0 ? undefined : "3 4"}
                strokeWidth={1}
              />
              <text
                x={PAD.left + 3}
                y={y(value) - 3}
                className="fill-current text-[9px] text-subtle"
                textAnchor="start"
                style={{ direction: "ltr" }}
                paintOrder="stroke"
                stroke="var(--color-surface)"
                strokeWidth={2.5}
              >
                {axisLabel(value)}
              </text>
            </g>
          ))}

          {months.map((month, index) => (
            <g key={`${month.year}-${month.month}`}>
              {selected === index ? (
                <line
                  x1={x(index)}
                  x2={x(index)}
                  y1={PAD.top}
                  y2={PAD.top + plotH}
                  className="stroke-border-strong"
                  strokeWidth={1}
                />
              ) : null}
              <text
                x={Math.min(W - PAD.right + 6, Math.max(PAD.left - 6, x(index)))}
                y={H - 8}
                className={cn("fill-current text-[10px]", selected === index ? "text-fg" : "text-subtle")}
                textAnchor="middle"
              >
                {month.label}
              </text>
              {/* One tall tap target per month: the whole column answers the finger. */}
              <rect
                x={x(index) - gap / 2}
                y={PAD.top}
                width={gap}
                height={plotH}
                fill="transparent"
                onPointerDown={() => onSelect(index)}
                onClick={() => onSelect(index)}
              />
            </g>
          ))}

          {series.map((line) => {
            const points = months
              .map((month, index) => `${x(index)},${y(trendAmount(month, line.key))}`)
              .join(" ");
            // The month total is the same weight as the group lines but dashed, so it
            // reads as a different kind of line without disappearing.
            if (line.style === "halftone") {
              return (
                <g key={line.key}>
                  <polyline
                    fill="none"
                    stroke={line.color}
                    strokeWidth={2.4}
                    strokeLinejoin="round"
                    strokeLinecap="butt"
                    strokeDasharray="7 5"
                    points={points}
                  />
                  {months.map((month, index) => (
                    <circle
                      key={`${line.key}-${index}`}
                      cx={x(index)}
                      cy={y(trendAmount(month, line.key))}
                      r={selected === index ? 3.4 : 2.4}
                      fill={line.color}
                      stroke="var(--surface, #fff)"
                      strokeWidth={selected === index ? 1.4 : 0.8}
                    />
                  ))}
                </g>
              );
            }
            return (
              <g key={line.key}>
                <polyline
                  fill="none"
                  stroke={line.color}
                  strokeWidth={2.2}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                  points={points}
                />
                {months.map((month, index) => (
                  <circle
                    key={`${line.key}-${index}`}
                    cx={x(index)}
                    cy={y(trendAmount(month, line.key))}
                    r={selected === index ? 3.6 : 2.4}
                    fill={line.color}
                    stroke="var(--surface, #fff)"
                    strokeWidth={selected === index ? 1.4 : 0.8}
                  />
                ))}
              </g>
            );
          })}
        </svg>
  );
}
