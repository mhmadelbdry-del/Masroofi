import { useState } from "react";
import { useGroupTrend } from "@/lib/masroufi/hooks";
import { formatMoney } from "@/lib/masroufi/format";
import { cn } from "@/lib/utils";

/** The three lines, in the order they appear in the legend and the readout. */
const SERIES = [
  { key: "necessity", label: "الضروريات", color: "#0E8F7E" },
  { key: "extra", label: "الكماليات", color: "#D28A1A" },
  { key: "unexpected", label: "غير المتوقع", color: "#D24C7F" },
] as const;

const MONTHS = 6;
/** The chart's own coordinates. The drawing scales with the card, the numbers do not. */
const W = 360;
const H = 220;
const PAD = { top: 14, bottom: 28, left: 62, right: 10 };

/** A short amount for the axis: 1200 becomes ١٫٢ ألف, so the label never crowds the line. */
function axisMoney(value: number): string {
  if (value >= 1000) {
    const thousands = value / 1000;
    return `${Number(thousands.toFixed(thousands >= 10 ? 0 : 1)).toLocaleString("ar-EG", { maximumFractionDigits: 1 })} ألف`;
  }
  return Number(value.toFixed(0)).toLocaleString("ar-EG");
}

/**
 * Spending month by month, one line per category kind. Time runs left to right:
 * the oldest month sits on the left edge, the newest on the right, and the
 * amounts run up the left-hand axis where reading starts.
 */
export function AnalyticsView() {
  const { data, isLoading } = useGroupTrend(MONTHS);
  const [selected, setSelected] = useState<number | null>(null);
  const months = data?.months ?? [];

  if (isLoading) {
    return <p className="paper-card rounded-lg p-6 text-center text-sm text-muted">جارٍ التحميل…</p>;
  }

  const max = Math.max(
    1,
    ...months.flatMap((month) => [month.necessity, month.extra, month.unexpected]),
  );
  // A round ceiling keeps the gridlines readable.
  const step = max <= 500 ? 100 : max <= 2000 ? 500 : max <= 5000 ? 1000 : 5000;
  const top = Math.ceil(max / step) * step;

  const plotW = W - PAD.left - PAD.right;
  const plotH = H - PAD.top - PAD.bottom;
  // Time runs left to right: index 0 (oldest) sits on the left edge, the newest on the right.
  const x = (index: number) => PAD.left + (plotW * index) / Math.max(1, months.length - 1);
  const y = (value: number) => PAD.top + plotH - (plotH * value) / top;

  const gridValues = [0, top / 2, top];
  const point = selected === null ? null : months[selected];

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-semibold">تحليل الإنفاق</h1>
        <p className="mt-1 text-sm text-muted">آخر {MONTHS} شهور</p>
      </div>

      <section className="paper-card rounded-lg p-4" aria-label="رسم بياني للإنفاق الشهري">
        <ul className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
          {SERIES.map((series) => (
            <li key={series.key} className="flex items-center gap-1.5">
              <span aria-hidden className="size-2.5 rounded-full" style={{ backgroundColor: series.color }} />
              <span className="text-muted">{series.label}</span>
            </li>
          ))}
        </ul>

        {point ? (
          <p className="mb-2 rounded-md bg-bg-warm/70 px-2 py-1 text-xs" aria-live="polite">
            <span className="font-medium">{point.label}</span>
            {SERIES.map((series) => (
              <span key={series.key} className="text-muted">
                {" · "}
                {series.label} <span className="num text-fg">{formatMoney(point[series.key])}</span>
              </span>
            ))}
          </p>
        ) : (
          <p className="mb-2 text-xs text-muted">المس أي شهر على الرسم لعرض أرقامه.</p>
        )}

        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="w-full touch-pan-y select-none"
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
                x={PAD.left - 7}
                y={y(value) + 4}
                className="fill-current text-[11px] text-subtle"
                textAnchor="end"
              >
                {axisMoney(value)}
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
                x={x(index)}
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
                onPointerDown={() => setSelected(index)}
                onClick={() => setSelected(index)}
              />
            </g>
          ))}

          {SERIES.map((series) => (
            <g key={series.key}>
              <polyline
                fill="none"
                stroke={series.color}
                strokeWidth={2.2}
                strokeLinejoin="round"
                strokeLinecap="round"
                points={months.map((month, index) => `${x(index)},${y(month[series.key])}`).join(" ")}
              />
              {months.map((month, index) => (
                <circle
                  key={`${series.key}-${index}`}
                  cx={x(index)}
                  cy={y(month[series.key])}
                  r={selected === index ? 3.6 : 2.4}
                  fill={series.color}
                  stroke="var(--surface, #fff)"
                  strokeWidth={selected === index ? 1.4 : 0.8}
                />
              ))}
            </g>
          ))}
        </svg>
      </section>
    </div>
  );
}
