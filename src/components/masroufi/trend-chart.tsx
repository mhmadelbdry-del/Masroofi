import { cn } from "@/lib/utils";

/**
 * The trend line chart on its own, so it can be rendered and measured without the
 * page around it. It owns its scale: the ceiling comes from the data, and a value
 * that is not a number is treated as zero instead of poisoning the axis.
 */
export type TrendMonth = { year: number; month: number; label: string; totals: { groupId: string; name: string; amount: number }[] };
export type TrendSeries = { key: string; label: string; color: string };

const W = 360;
const H = 172;
/* The numbers live inside the plot's own width: the axis takes a narrow column on the
   left and the drawing runs to the card's edge on both sides, so nothing is padded
   away and the chart never looks shifted off the card. */
const PAD = { top: 14, bottom: 22, left: 16, right: 16 };

export function trendAmount(month: TrendMonth, key: string): number {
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
  const step = max <= 500 ? 100 : max <= 2000 ? 500 : max <= 5000 ? 1000 : 5000;
  const top = Math.ceil(max / step) * step;
  const axisLabel = (value: number) =>
    Number.isFinite(value) ? Math.round(value).toLocaleString("en-US") : "0";
  const plotW = W - PAD.left - PAD.right;
  const plotH = H - PAD.top - PAD.bottom;
  const x = (index: number) => PAD.left + (plotW * index) / Math.max(1, months.length - 1);
  const y = (value: number) => PAD.top + plotH - (plotH * value) / top;
  const gridValues = [0, top / 2, top];

  return (
        <svg
          viewBox={`0 0 ${W} ${H}`}
          dir="ltr"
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
                x={x(index) - plotW / (2 * Math.max(1, months.length - 1))}
                y={PAD.top}
                width={plotW / Math.max(1, months.length - 1)}
                height={plotH}
                fill="transparent"
                onPointerDown={() => onSelect(index)}
                onClick={() => onSelect(index)}
              />
            </g>
          ))}

          {series.map((line) => (
            <g key={line.key}>
              <polyline
                fill="none"
                stroke={line.color}
                strokeWidth={2.2}
                strokeLinejoin="round"
                strokeLinecap="round"
                points={months.map((month, index) => `${x(index)},${y(trendAmount(month, line.key))}`).join(" ")}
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
          ))}
        </svg>
  );
}
