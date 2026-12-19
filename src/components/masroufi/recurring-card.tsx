import { CalendarClock, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cairoParts, formatMoney } from "@/lib/masroufi/format";
import { useMasroufiMutations, useRecurring } from "@/lib/masroufi/hooks";
import { useMonth } from "@/lib/masroufi/month-store";

/**
 * The bills that come back every month, offered once the day arrives and only
 * until they are recorded. Nothing runs on a schedule: he sees the offer in the
 * month he is looking at and records what actually happened.
 */
export function RecurringCard() {
  const { year, month } = useMonth();
  const { data } = useRecurring(year, month);
  const mut = useMasroufiMutations();
  const today = cairoParts();

  const stamp = year * 12 + month;
  const todayStamp = today.year * 12 + today.month;
  // A month still ahead is not due yet; a month gone by is due in full.
  const due = (data ?? []).filter((bill) => {
    if (bill.recordedThisMonth) return false;
    if (stamp < todayStamp) return true;
    if (stamp > todayStamp) return false;
    return bill.dayOfMonth <= today.day;
  });

  if (!due.length) return null;
  const total = due.reduce((sum, bill) => sum + bill.amount, 0);
  const pending = mut.recordBills.isPending;

  return (
    <section className="paper-card rounded-lg p-4" aria-label="مصاريف الشهر المتكررة">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-1.5 font-semibold">
            <CalendarClock aria-hidden className="size-4 text-primary" />
            مصاريف الشهر المتكررة
          </h2>
          <p className="mt-1 text-xs text-muted">
            <span className="num font-semibold text-fg">{due.length}</span> مستنية تتسجل بإجمالي{" "}
            <span className="num font-semibold text-fg">{formatMoney(total)}</span>
          </p>
        </div>
        <Button
          type="button"
          size="sm"
          className="shrink-0"
          disabled={pending}
          onClick={() => mut.recordBills.mutate(due.map((bill) => bill.id))}
        >
          سجّل الكل
        </Button>
      </div>

      <ul className="mt-3 space-y-2">
        {due.map((bill) => (
          <li key={bill.id} className="flex items-center justify-between gap-2 rounded-md bg-bg-warm/70 px-3 py-2">
            <div className="min-w-0">
              <p className="truncate text-sm font-medium">{bill.title}</p>
              <p className="mt-0.5 truncate text-xs text-muted">
                {bill.categoryName} · يوم <span className="num">{bill.dayOfMonth}</span>
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <span className="num text-sm font-semibold">{formatMoney(bill.amount)}</span>
              <button
                type="button"
                aria-label={`سجّل ${bill.title}`}
                disabled={pending}
                onClick={() => mut.recordBills.mutate([bill.id])}
                className="grid size-9 place-items-center rounded-full bg-primary/10 text-primary disabled:opacity-50"
              >
                <Check aria-hidden className="size-4" />
              </button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
