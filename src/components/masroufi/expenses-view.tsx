import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { InlineSelect } from "@/components/ui/inline-select";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Search, X } from "lucide-react";
import { resultsLabel, searchExpenses } from "@/lib/masroufi/search";
import { useMasroufiMutations, useSnapshot } from "@/lib/masroufi/hooks";
import { formatMoney, formatMonthTitle } from "@/lib/masroufi/format";
import { useMonth } from "@/lib/masroufi/month-store";
import type { Expense } from "@/lib/masroufi/types";
import { ExpenseForm } from "./expense-form";
import { ExpenseRow } from "./expense-row";

export function ExpensesView() {
  const { year, month } = useMonth();
  const { data } = useSnapshot();
  const mut = useMasroufiMutations();
  const [editing, setEditing] = useState<Expense | null>(null);
  const [filter, setFilter] = useState("all");

  const [query, setQuery] = useState("");
  const searching = query.trim().length > 0;

  // The search runs inside whatever the month and the category filter already
  // show — it narrows that list, it never widens it.
  const { results: list, total: searchTotal } = useMemo(() => {
    if (!data) return { results: [], total: 0 };
    const scoped =
      filter === "all" ? data.expenses : data.expenses.filter((e) => e.categoryId === filter);
    return searchExpenses(scoped, query);
  }, [data, filter, query]);

  const monthTotal = useMemo(
    () => (data?.expenses ?? []).reduce((sum, expense) => sum + expense.amount, 0),
    [data],
  );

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
        <h2 className="mb-3 font-semibold">إضافة سريعة لمصروف</h2>
        <ExpenseForm
          categories={data.categories}
          me={data.me}
          pending={mut.add.isPending}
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
          {searching && list.length > 0 ? (
            <p className="text-xs text-muted" aria-live="polite">
              {resultsLabel(list.length)} · الإجمالي {formatMoney(searchTotal)}
            </p>
          ) : null}
        </div>
        <InlineSelect
          value={filter}
          onChange={setFilter}
          ariaLabel="تصفية حسب الفئة"
          options={[
            { value: "all", label: "كل الفئات", hint: formatMoney(monthTotal) },
            ...data.categories.map((c) => ({
              value: c.id,
              label: c.name,
              hint: formatMoney(c.spent),
            })),
          ]}
        />
        {list.length === 0 ? (
          <p className="paper-card rounded-lg p-8 text-center text-sm text-muted">
            {searching ? "مفيش نتائج" : "لا توجد عمليات في هذا العرض."}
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
                if (window.confirm(`حذف مصروف «${e.description}»؟`)) mut.remove.mutate(e.id);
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
                initial={{
                  description: editing.description,
                  amount: editing.amount,
                  categoryId: editing.categoryId,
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
                  if (!window.confirm(`حذف مصروف «${editing.description}»؟`)) return;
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
