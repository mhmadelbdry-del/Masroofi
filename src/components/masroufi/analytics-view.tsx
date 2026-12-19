import { useState } from "react";
import { useGroupTrend } from "@/lib/masroufi/hooks";
import { formatMoney } from "@/lib/masroufi/format";
import { cn } from "@/lib/utils";
import { AnalyticsRing } from "./analytics-ring";

/** One colour per line, in legend order. */
const PALETTE = ["#0E8F7E", "#D28A1A", "#D24C7F", "#6B7FD7", "#7A5CC4", "#4C9A2A"];
/** The three biggest groups get their own line; everything else is added up. */
const NAMED_LINES = 3;
const OTHERS_KEY = "__others";

const MONTHS = 6;
/** The chart's own coordinates. The drawing scales with the card, the numbers do not. */
const W = 360;
const H = 220;
const PAD = { top: 14, bottom: 28, left: 68, right: 10 };

/**
 * Spending month by month, one line per category kind. Time runs left to right:
 * the oldest month sits on the left edge, the newest on the right, and the
 * amounts run up the left-hand axis where reading starts.
 */
export function AnalyticsView() {
  const { data, isLoading } = useGroupTrend(MONTHS);
  const [selected, setSelected] = useState<number | null>(null);
  const months = data?.months ?? [];
  const allGroups = data?.groups ?? [];
  const named = allGroups.slice(0, NAMED_LINES);
  const hasOthers = allGroups.length > NAMED_LINES;
  const series = [
    ...named.map((group, index) => ({
      key: group.id,
      label: group.name,
      color: PALETTE[index % PALETTE.length],
    })),
    ...(hasOthers ? [{ key: OTHERS_KEY, label: "فئات أخرى", color: "#8A8F98" }] : []),
  ];
  const namedIds = new Set(named.map((group) => group.id));
  const amountOf = (
    month: { totals: { groupId: string; amount: number }[] },
    key: string,
  ) =>
    key === OTHERS_KEY
      ? month.totals
          .filter((total) => !namedIds.has(total.groupId))
          .reduce((sum, total) => sum + total.amount, 0)
      : (month.totals.find((total) => total.groupId === key)?.amount ?? 0);

  if (isLoading) {
    return <p className="paper-card rounded-lg p-6 text-center text-sm text-muted">جارٍ التحميل…</p>;
  }

  // No answer and nothing saved on the phone. "Nothing spent" would be a lie: this
  // month was never read, not read and found empty.
  if (!data) {
    return (
      <div className="space-y-4">
        <div>
          <h1 className="text-xl font-semibold">تحليل الإنفاق</h1>
          <p className="mt-1 text-sm text-muted">آخر {MONTHS} شهور</p>
        </div>
        <div className="paper-card rounded-lg p-6 text-center">
          <p className="text-sm font-medium text-fg">التحليل محتاج نت أول مرة</p>
          <p className="mt-1 text-sm text-muted">
            افتح الشبكة مرة واحدة عشان أرقام الشهور تتحفظ على الجهاز، وبعدها هتلاقيها هنا أوفلاين.
          </p>
        </div>
      </div>
    );
  }

  if (!allGroups.length) {
    return (
      <div className="space-y-4">
        <div>
          <h1 className="text-xl font-semibold">تحليل الإنفاق</h1>
          <p className="mt-1 text-sm text-muted">آخر {MONTHS} شهور</p>
        </div>
        <p className="paper-card rounded-lg p-6 text-center text-sm text-muted">
          مفيش مصروفات في آخر {MONTHS} شهور، فمفيش رسم يعرضه.
        </p>
      </div>
    );
  }

  const max = Math.max(
    1,
    ...months.flatMap((month) => series.map((line) => amountOf(month, line.key))),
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

      <AnalyticsRing />

      <section className="paper-card rounded-lg p-4" aria-label="رسم بياني للإنفاق الشهري">
        <ul className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
          {series.map((line) => (
            <li key={line.key} className="flex items-center gap-1.5">
              <span aria-hidden className="size-2.5 rounded-full" style={{ backgroundColor: line.color }} />
              <span className="text-muted">{line.label}</span>
            </li>
          ))}
        </ul>

        {point ? (
          <p className="mb-2 rounded-md bg-bg-warm/70 px-2 py-1 text-xs" aria-live="polite">
            <span className="font-medium">{point.label}</span>
            {series.map((line) => (
              <span key={line.key} className="text-muted">
                {" · "}
                {line.label}{" "}
                <span className="num text-fg">{formatMoney(amountOf(point, line.key))}</span>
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
                x={PAD.left - 10}
                y={y(value) + 4}
                className="fill-current text-[11px] text-subtle"
                textAnchor="end"
              >
                {formatMoney(value)}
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

          {series.map((line) => (
            <g key={line.key}>
              <polyline
                fill="none"
                stroke={line.color}
                strokeWidth={2.2}
                strokeLinejoin="round"
                strokeLinecap="round"
                points={months.map((month, index) => `${x(index)},${y(amountOf(month, line.key))}`).join(" ")}
              />
              {months.map((month, index) => (
                <circle
                  key={`${line.key}-${index}`}
                  cx={x(index)}
                  cy={y(amountOf(month, line.key))}
                  r={selected === index ? 3.6 : 2.4}
                  fill={line.color}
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
