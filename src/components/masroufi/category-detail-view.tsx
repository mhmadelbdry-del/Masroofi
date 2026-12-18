import { useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { ChevronRight } from "lucide-react";
import { formatExpenseWhen, formatMoney, usagePct, usageTone } from "@/lib/masroufi/format";
import { resolveCategoryIcon } from "@/lib/masroufi/category-icons";
import { useCategoryDetail, useMasroufiMutations, useSnapshot } from "@/lib/masroufi/hooks";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { ExpenseForm } from "./expense-form";
import { MoveExpenseButton, MoveExpensePanel } from "./move-expense";
import { useMonth } from "@/lib/masroufi/month-store";
import { cn } from "@/lib/utils";

const TONE_LABEL = { ok: "ضمن الحد", warn: "قارب الحد", over: "تجاوز الحد" } as const;

export function CategoryDetailView({ categoryId }: { categoryId: string }) {
  const { data, isLoading, error } = useCategoryDetail(categoryId);
  const { year, month } = useMonth();
  // Adding from here saves straight onto this category: he should not have to walk
  // back to the expenses tab to record something he is already looking at.
  const [addOpen, setAddOpen] = useState(false);
  const { data: snap } = useSnapshot();
  const mut = useMasroufiMutations();
  const monthLabel = new Intl.DateTimeFormat("ar-EG", { month: "long", year: "numeric" }).format(
    new Date(year, month - 1, 1),
  );

  if (isLoading) {
    return <p className="paper-card rounded-lg p-6 text-center text-sm text-muted">جارٍ التحميل…</p>;
  }
  if (error || !data) {
    return (
      <div className="space-y-4">
        <BackLink />
        <p role="alert" className="paper-card rounded-lg p-6 text-center text-sm text-danger">
          {error instanceof Error ? error.message : "تعذر تحميل الفئة."}
        </p>
      </div>
    );
  }

  const { category, spent, expenses } = data;
  const tone = usageTone(spent, category.monthlyLimit);
  const pct = usagePct(spent, category.monthlyLimit);
  const Icon = resolveCategoryIcon({ name: category.name, icon: category.icon });

  return (
    <div className="space-y-4">
      <BackLink />

      <section className="paper-card rounded-lg p-4">
        <div className="mb-3 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="flex items-center gap-2 text-lg font-semibold text-fg">
              <Icon aria-hidden="true" className="size-5 shrink-0 text-primary" />
              <span className="truncate">{category.name}</span>
            </h1>
            <p className="mt-0.5 text-xs text-subtle">{category.groupName}</p>
          </div>
          <span
            className={cn(
              "shrink-0 rounded-full px-2.5 py-1 text-xs font-medium",
              tone === "ok" && "bg-primary-soft text-primary",
              tone === "warn" && "bg-warn/15 text-warn",
              tone === "over" && "bg-danger/10 text-danger",
            )}
          >
            {TONE_LABEL[tone]}
          </span>
        </div>
        <div className="mb-2 flex items-end justify-between text-sm">
          <span className="text-muted">
            السقف <span className="num font-medium text-fg">{formatMoney(category.monthlyLimit)}</span>
          </span>
          <span className="text-muted">
            تم صرف <span className="num font-semibold text-fg">{formatMoney(spent)}</span>
          </span>
        </div>
        <div className="h-2 overflow-hidden rounded-full bg-bg-warm">
          <div
            className={cn(
              "h-full rounded-full transition-[width] duration-300",
              tone === "ok" && "bg-primary",
              tone === "warn" && "bg-warn",
              tone === "over" && "bg-danger",
            )}
            style={{ width: `${Math.min(100, pct)}%` }}
          />
        </div>
        <p className="mt-2 text-xs text-subtle">استهلاك {pct}%</p>
      </section>

      <section className="space-y-2">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-semibold">مصروفات {monthLabel}</h2>
          <span className="num text-xs text-muted">{expenses.length}</span>
        </div>
        <Button type="button" className="w-full" onClick={() => setAddOpen(true)}>
          <Plus className="size-4" aria-hidden />
          أضف مصروف على {category.name}
        </Button>
        {expenses.length === 0 ? (
          <p className="paper-card rounded-lg p-6 text-center text-sm text-muted">
            مفيش مصروفات في الفئة دي الشهر ده.
          </p>
        ) : (
          <ul className="space-y-2">
            {expenses.map((expense) => (
              <CategoryExpenseRow key={expense.id} expense={expense} categoryId={category.id} />
            ))}
          </ul>
        )}
      </section>

      <Dialog open={addOpen} onOpenChange={setAddOpen}>
        <DialogContent title={`مصروف جديد على ${category.name}`}>
          {snap && snap.me ? (
            <ExpenseForm
              categories={snap.categories}
              me={snap.me}
              pending={mut.add.isPending}
              initial={{ description: "", categoryId: category.id }}
              month={{ year, month }}
              submitLabel="احفظ المصروف"
              onSubmit={(payload) => {
                mut.add.mutate({ ...payload, accountingYear: year, accountingMonth: month });
                setAddOpen(false);
              }}
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}

/**
 * One expense on the category page: name and date on the right, the amount with
 * «نقل إلى فئة» under it on the left, the button sitting on the date line.
 */
function CategoryExpenseRow({
  expense,
  categoryId,
}: {
  expense: { id: string; description: string; amount: number; occurredAt: string };
  categoryId: string;
}) {
  const [moveOpen, setMoveOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const { data } = useSnapshot();
  const mut = useMasroufiMutations();
  const { year, month } = useMonth();
  const when = formatExpenseWhen(expense.occurredAt);
  return (
    <li className="paper-card rounded-lg p-4">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1">
        <p className="min-w-0 truncate font-medium text-fg">{expense.description}</p>
        <span className="flex items-center gap-1 justify-self-end">
          <span className="num text-base font-semibold text-fg">
            {formatMoney(expense.amount, { fixed: true })}
          </span>
          <button
            type="button"
            aria-label={`تعديل ${expense.description}`}
            onClick={() => setEditing(true)}
            className="grid size-8 shrink-0 place-items-center rounded-full text-muted"
          >
            <Pencil aria-hidden="true" className="size-4" />
          </button>
          <button
            type="button"
            aria-label={`حذف ${expense.description}`}
            disabled={mut.remove.isPending}
            onClick={() => {
              if (window.confirm(`حذف مصروف «${expense.description}»؟`)) mut.remove.mutate(expense.id);
            }}
            className="grid size-8 shrink-0 place-items-center rounded-full text-muted disabled:opacity-40"
          >
            <Trash2 aria-hidden="true" className="size-4" />
          </button>
        </span>
        <p className="text-xs text-subtle">
          {when.day} · <bdi dir="ltr" className="inline-block">{when.time}</bdi>
        </p>
        <MoveExpenseButton
          open={moveOpen}
          onToggle={() => setMoveOpen((current) => !current)}
          className="justify-self-end"
        />
      </div>
      {moveOpen ? (
        <MoveExpensePanel
          expense={{ ...expense, categoryId }}
          onClose={() => setMoveOpen(false)}
        />
      ) : null}
      <Dialog open={editing} onOpenChange={(open) => !open && setEditing(false)}>
        <DialogContent title="تعديل المصروف">
          {data?.me ? (
            <ExpenseForm
              categories={data.categories}
              me={data.me}
              month={{ year, month }}
              initial={{
                description: expense.description,
                amount: expense.amount,
                categoryId,
                occurredAt: expense.occurredAt,
              }}
              pending={mut.update.isPending}
              submitLabel="حفظ التعديل"
              onSubmit={(payload) => {
                mut.update.mutate({ id: expense.id, ...payload });
                setEditing(false);
              }}
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </li>
  );
}

/**
 * One step back, the same step the Android back button takes: the browser's own
 * history when there is one (so the main category is still open where he left
 * it), and the budget tab when this screen was opened directly.
 */
function BackLink() {
  const router = useRouter();
  return (
    <button
      type="button"
      onClick={() => {
        if (router.history.canGoBack()) router.history.back();
        else void router.navigate({ to: "/budget" });
      }}
      className="inline-flex min-h-11 items-center gap-1 text-sm font-medium text-primary"
    >
      <ChevronRight aria-hidden="true" className="size-4" />
      رجوع للميزانية
    </button>
  );
}
