import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { InlineSelect } from "@/components/ui/inline-select";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Search, X } from "lucide-react";
import { resultsLabel, searchExpenses } from "@/lib/masroufi/search";
import { useExpenseRange, useMasroufiMutations, useSnapshot } from "@/lib/masroufi/hooks";
import { formatMoney, formatMonthTitle } from "@/lib/masroufi/format";
import { useMonth } from "@/lib/masroufi/month-store";
import type { Expense } from "@/lib/masroufi/types";
import { ExpenseForm } from "./expense-form";
import { ExpenseRow } from "./expense-row";
import { CategoryPicker } from "./category-picker";

/** The periods he can pick: a month at a time up to a year, then everything. */
const PERIODS = [
  // Western digits, like every other number in the app.
  ...[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((months) => ({
    value: String(months),
    label: String(months),
    // The list says what one month means; the closed button keeps the bare number.
    menuLabel: months === 1 ? "الشهر الحالي" : undefined,
  })),
  { value: "12", label: "سنة" },
  { value: "240", label: "كل الشهور" },
];

export function ExpensesView() {
  const { year, month } = useMonth();
  const { data } = useSnapshot();
  const mut = useMasroufiMutations();
  const [editing, setEditing] = useState<Expense | null>(null);
  const [filter, setFilter] = useState("all");

  const [query, setQuery] = useState("");
  const searching = query.trim().length > 0;
  const [range, setRange] = useState(1);

  // The chosen range outlives the tab: he comes back and it is still the same range.
  // 240 months is the whole history.
  useEffect(() => {
    const saved = Number(window.localStorage.getItem("masroofi-search-range"));
    if (saved === 2 || saved === 3 || saved === 240) setRange(saved);
  }, []);
  const chooseRange = (months: number) => {
    setRange(months);
    try {
      window.localStorage.setItem("masroofi-search-range", String(months));
    } catch {
      // Private mode: the range just resets next time.
    }
  };

  // A wider range is its own single query; a single month already sits in the
  // month snapshot, so it costs nothing. The range is a property of the list, not of
  // the search: it narrows what is on screen whether or not something is typed.
  const rangeQuery = useExpenseRange(year, month, range, range > 1);
  const rangeLoading = range > 1 && rangeQuery.isLoading;
  const source = useMemo(
    () => (range > 1 ? (rangeQuery.data ?? []) : (data?.expenses ?? [])),
    [range, rangeQuery.data, data?.expenses],
  );

  // The search runs inside whatever the month, the range and the category
  // filter already show — it narrows that list, it never widens it.
  const { results: list, total: searchTotal } = useMemo(() => {
    const scoped = filter === "all" ? source : source.filter((e) => e.categoryId === filter);
    return searchExpenses(scoped, query);
  }, [source, filter, query]);

  // The badge on each category and the «الأكثر استخدامًا» order are counted over
  // the months this view is showing, not over all time, so the number under a
  // category and the place it sits in always agree with each other.
  const scopedCategories = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const expense of source) counts[expense.categoryId] = (counts[expense.categoryId] ?? 0) + 1;
    return (data?.categories ?? []).map((category) => ({ ...category, usageCount: counts[category.id] ?? 0 }));
  }, [data?.categories, source]);

  if (!data?.household || !data.me) return null;

  return (
    <div className="space-y-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">المصروفات اليومية</h1>
          <p className="mt-1 text-sm text-muted">{formatMonthTitle(year, month)}</p>
        </div>

      </div>

      <section className="paper-card rounded-lg p-4">
        <h2 className="mb-3 font-semibold">إضافة مصروف</h2>
        <ExpenseForm
          categories={data.categories}
          me={data.me}
          pending={mut.add.isPending}
          month={{ year, month }}
          onSubmit={(payload) => mut.add.mutate({ ...payload, accountingYear: year, accountingMonth: month })}
        />
      </section>

      <section className="space-y-3">
        <h2 className="font-semibold">سجل العمليات</h2>
        <div className="space-y-1.5">
          <div className="relative">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-subtle"
            />
            <Input
              id="exp-search"
              type="text"
              inputMode="search"
              enterKeyHint="search"
              autoComplete="off"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="ابحث بالاسم أو الفئة أو المبلغ"
              aria-label="بحث في سجل المصروفات"
              className="h-10 pe-9 ps-9 text-sm"
            />
            {searching ? (
              <button
                type="button"
                onClick={() => setQuery("")}
                aria-label="مسح البحث"
                className="absolute end-2 top-1/2 grid size-7 -translate-y-1/2 place-items-center rounded-full text-subtle hover:bg-bg-warm"
              >
                <X aria-hidden="true" className="size-4" />
              </button>
            ) : null}
          </div>
          <div className="flex items-center justify-between gap-2">
            <InlineSelect
              value={String(range)}
              onChange={(next) => chooseRange(Number(next))}
              ariaLabel="مدى البحث"
              className="w-32 shrink-0"
              options={PERIODS}
            />
            {list.length > 0 ? (
              <p className="text-xs text-muted" aria-live="polite">
                {resultsLabel(list.length)} · الإجمالي {formatMoney(searchTotal)}
              </p>
            ) : null}
          </div>
        </div>
        {/* The log filters by the same grid the expense form uses, so picking a
            category looks and works the same in both places. «كل الفئات» clears it. */}
        <CategoryPicker
          categories={scopedCategories}
          value={filter === "all" ? "" : filter}
          onChange={(id) => setFilter(id || "all")}
          label="تصفية"
          allowAll
        />
        {list.length === 0 ? (
          <p className="paper-card rounded-lg p-8 text-center text-sm text-muted">
            {rangeLoading
              ? "بيدور…"
              : searching
                ? "مفيش نتائج"
                : "لا توجد عمليات في هذا العرض."}
          </p>
        ) : (
          list.map((e) => (
            <ExpenseRow
              key={e.id}
              expense={e}
              onClick={() => setEditing(e)}
              onMovePrevious={() => mut.move.mutate({ id: e.id, direction: "previous" })}
              onMoveNext={() => mut.move.mutate({ id: e.id, direction: "next" })}
              onDelete={() => {
                mut.remove.mutate(e.id);
              }}
              onMoveToCategory={(categoryId) =>
                mut.moveToCategory.mutate({
                  id: e.id,
                  description: e.description,
                  amount: e.amount,
                  categoryId,
                })
              }
              busy={mut.move.isPending || mut.remove.isPending || mut.moveToCategory.isPending}
            />
          ))
        )}
      </section>



      <Dialog open={Boolean(editing)} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent title="تعديل المصروف">
          {editing ? (
            <div className="space-y-3">
              <ExpenseForm
                categories={data.categories}
                me={data.me}
                month={{ year, month }}
                initial={{
                  description: editing.description,
                  amount: editing.amount,
                  categoryId: editing.categoryId,
                  occurredAt: editing.occurredAt,
                }}
                pending={mut.update.isPending}
                submitLabel="حفظ التعديل"
                onSubmit={(payload) => {
                  mut.update.mutate({ id: editing.id, ...payload });
                  setEditing(null);
                }}
              />
              <Button
                variant="outline"
                className="w-full text-danger"
                onClick={() => {
                  mut.remove.mutate(editing.id);
                  setEditing(null);
                }}
              >
                حذف المصروف
              </Button>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
