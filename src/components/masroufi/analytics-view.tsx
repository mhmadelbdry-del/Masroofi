import { useEffect, useState } from "react";
import { InlineSelect } from "@/components/ui/inline-select";
import { useGroupTrend } from "@/lib/masroufi/hooks";
import { formatMoney } from "@/lib/masroufi/format";
import { cn } from "@/lib/utils";
import { AnalyticsRing } from "./analytics-ring";

/** One colour per line, in legend order. */
const PALETTE = ["#0E8F7E", "#D28A1A", "#D24C7F", "#6B7FD7", "#7A5CC4", "#4C9A2A"];
/** The three biggest groups get their own line; everything else is added up. */
const NAMED_LINES = 3;
const OTHERS_KEY = "__others";

/** How far back the trend line looks. The ring is the current month only. */
const SPANS = [
  // Two months is the floor: one point cannot draw a line.
  { value: "2", label: "2", menuLabel: "آخر شهرين" },
  { value: "3", label: "3", menuLabel: "آخر 3 شهور" },
  { value: "6", label: "6", menuLabel: "آخر 6 شهور" },
  { value: "12", label: "12", menuLabel: "آخر 12 شهر" },
];
const MONTHS = 6;
/** The chart's own coordinates. The drawing scales with the card, the numbers do not. */
const W = 360;
const H = 172;
/* The numbers live inside the plot's own width: the axis takes a narrow column on the
   left and the drawing runs to the card's edge on both sides, so nothing is padded
   away and the chart never looks shifted off the card. */
const PAD = { top: 14, bottom: 22, left: 16, right: 16 };

/**
 * Spending month by month, one line per category kind. Time runs left to right:
 * the oldest month sits on the left edge, the newest on the right, and the
 * amounts run up the left-hand axis where reading starts.
 */
export function AnalyticsView() {
  // The dropdown belongs to the line chart alone: the ring stays on the current month.
  const [span, setSpan] = useState(MONTHS);
  const trend = useGroupTrend(span);
  const { isLoading, isFetching, refetch } = trend;
  // A range that fails to load must not wipe the screen: the last answer stays
  // drawn while the new range is tried, and the failure is reported on the chart.
  const [lastGood, setLastGood] = useState<typeof trend.data>(undefined);
  useEffect(() => {
    if (trend.data) setLastGood(trend.data);
  }, [trend.data]);
  const data = trend.data ?? lastGood;
  const rangeFailed = !trend.data && Boolean(lastGood);
  const spanLabel = SPANS.find((option) => option.value === String(span))?.menuLabel ?? `آخر ${span} شهور`;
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
      <div className="space-y-3">
        <div>
          <h1 className="text-lg font-semibold">تحليل الإنفاق</h1>
        </div>
        <AnalyticsRing />
        <div className="paper-card rounded-lg p-6 text-center">
          <p className="text-sm font-medium text-fg">أرقام الشهور محتاجة نت</p>
          <p className="mt-1 text-sm text-muted">
            الشبكة وصلت متأخرة، فالشهور ما نزلتش. جرّب تاني من هنا.
          </p>
          <button
            type="button"
            onClick={() => void refetch()}
            disabled={isFetching}
            className="mt-3 inline-flex items-center gap-2 rounded-md border border-primary bg-primary-soft px-4 py-2 text-sm font-medium text-primary disabled:opacity-60"
          >
            {isFetching ? "بيحاول…" : "إعادة المحاولة"}
          </button>
        </div>
      </div>
    );
  }

  if (!allGroups.length) {
    return (
      <div className="space-y-3">
        <div>
          <h1 className="text-lg font-semibold">تحليل الإنفاق</h1>
        </div>
        <AnalyticsRing />
        <p className="paper-card rounded-lg p-6 text-center text-sm text-muted">
          مفيش مصروفات في {spanLabel}، فمفيش رسم يعرضه.
        </p>
      </div>
    );
  }

  // A single non-numeric amount used to poison the whole scale: Math.max with a NaN
  // returns NaN, every label then printed as "0" and the gridlines stacked. Numbers
  // are coerced and guarded here, so the axis always has a real ceiling.
  const amounts = months.flatMap((month) =>
    series.map((line) => {
      const value = Number(amountOf(month, line.key));
      return Number.isFinite(value) ? value : 0;
    }),
  );
  const max = amounts.length ? Math.max(1, ...amounts) : 1;
  const axisLabel = (value: number) =>
    Number.isFinite(value) ? Math.round(value).toLocaleString("en-US") : "0";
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
    <div className="space-y-3">
      <div>
        <h1 className="text-lg font-semibold">تحليل الإنفاق</h1>
      </div>

      <AnalyticsRing />

      {rangeFailed ? (
        <div className="flex items-center justify-between gap-2 rounded-md border border-warn bg-warn-soft px-3 py-2 text-xs text-warn">
          <span>المدى الجديد ما نزلش، اللي معروض هو المدى القديم.</span>
          <button type="button" onClick={() => void refetch()} disabled={isFetching} className="font-medium underline">
            {isFetching ? "بيحاول…" : "إعادة المحاولة"}
          </button>
        </div>
      ) : null}

      <section className="paper-card rounded-lg p-3" aria-label="رسم بياني للإنفاق الشهري">
        <div className="mb-1.5 flex items-center justify-between gap-2">
          <span className="text-[11px] text-muted">مدى الرسم</span>
          <InlineSelect
            value={String(span)}
            onChange={(next) => setSpan(Number(next))}
            ariaLabel="مدى الرسم البياني"
            className="w-28 shrink-0"
            options={SPANS}
          />
        </div>
        <ul className="mb-1.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px]">
          {series.map((line) => (
            <li key={line.key} className="flex items-center gap-1.5">
              <span aria-hidden className="size-2.5 rounded-full" style={{ backgroundColor: line.color }} />
              <span className="text-muted">{line.label}</span>
            </li>
          ))}
        </ul>

        {point ? (
          <p className="mb-1.5 rounded-md bg-bg-warm/70 px-2 py-0.5 text-[11px]" aria-live="polite">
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
          <p className="mb-1.5 text-[11px] text-muted">المس أي شهر على الرسم لعرض أرقامه.</p>
        )}

        <svg
          viewBox={`0 0 ${W} ${H}`}
          dir="ltr"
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
