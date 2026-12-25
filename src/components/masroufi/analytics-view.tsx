import { useEffect, useState } from "react";
import { InlineSelect } from "@/components/ui/inline-select";
import { useGroupTrend } from "@/lib/masroufi/hooks";
import { formatMoney } from "@/lib/masroufi/format";
import { cn } from "@/lib/utils";
import { AnalyticsRing } from "./analytics-ring";
import { TOTAL_KEY, TrendChart, trendAmount } from "./trend-chart";

/** One colour per line, in legend order. */
const PALETTE = ["#0E8F7E", "#D28A1A", "#D24C7F", "#6B7FD7", "#7A5CC4", "#4C9A2A"];
/** The three biggest groups get their own line; everything else is added up. */
const NAMED_LINES = 3;
const OTHERS_KEY = "__others";

/** How far back the trend line looks. The ring is the current month only. */
const SPANS = [
  // Two months is the floor: one point cannot draw a line.
  // The phrase is the whole label: the row and the closed box read the same, and
  // nothing is written twice.
  { value: "2", label: "آخر شهرين" },
  { value: "3", label: "آخر 3 أشهر" },
  { value: "6", label: "آخر 6 أشهر" },
  { value: "12", label: "آخر 12 شهر" },
];
const MONTHS = 6;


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
  const spanLabel = SPANS.find((option) => option.value === String(span))?.label ?? `آخر ${span} أشهر`;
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
    // The month's total rides above the groups as a halftone line.
    { key: TOTAL_KEY, label: "الإجمالي", color: "var(--color-fg)", style: "halftone" as const },
  ];
  const namedIds = new Set(named.map((group) => group.id));
  const amountOf = (
    month: { totals: { groupId: string; name?: string; amount: number }[] },
    key: string,
  ) =>
    key === TOTAL_KEY
      ? trendAmount(month as never, TOTAL_KEY)
      : key === OTHERS_KEY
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

        <TrendChart months={months} series={series} selected={selected} onSelect={setSelected} />
      </section>
    </div>
  );
}
