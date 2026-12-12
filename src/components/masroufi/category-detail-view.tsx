import { Link } from "@tanstack/react-router";
import { ChevronRight } from "lucide-react";
import { formatExpenseWhen, formatMoney, usagePct, usageTone } from "@/lib/masroufi/format";
import { resolveCategoryIcon } from "@/lib/masroufi/category-icons";
import { useCategoryDetail } from "@/lib/masroufi/hooks";
import { MoveExpenseToCategory } from "./move-expense";
import { useMonth } from "@/lib/masroufi/month-store";
import { cn } from "@/lib/utils";

const TONE_LABEL = { ok: "ضمن الحد", warn: "قارب الحد", over: "تجاوز الحد" } as const;

export function CategoryDetailView({ categoryId }: { categoryId: string }) {
  const { data, isLoading, error } = useCategoryDetail(categoryId);
  const { year, month } = useMonth();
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
            style={{ width: `${pct}%` }}
          />
        </div>
        <p className="mt-2 text-xs text-subtle">استهلاك {pct}%</p>
      </section>

      <section className="space-y-2">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-semibold">مصروفات {monthLabel}</h2>
          <span className="num text-xs text-muted">{expenses.length}</span>
        </div>
        {expenses.length === 0 ? (
          <p className="paper-card rounded-lg p-6 text-center text-sm text-muted">
            مفيش مصروفات في الفئة دي الشهر ده.
          </p>
        ) : (
          <ul className="space-y-2">
            {expenses.map((expense) => {
              const when = formatExpenseWhen(expense.occurredAt);
              return (
                <li key={expense.id} className="paper-card rounded-lg p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium text-fg">{expense.description}</p>
                      <p className="mt-1 text-xs text-subtle">
                        {when.date} ({when.time})
                      </p>
                    </div>
                    <span className="num shrink-0 text-base font-semibold text-fg">
                      {formatMoney(expense.amount, { fixed: true })}
                    </span>
                  </div>
                  <MoveExpenseToCategory
                    className="mt-2"
                    expense={{ ...expense, categoryId: category.id }}
                  />
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}

function BackLink() {
  return (
    <Link
      to="/budget"
      className="inline-flex min-h-11 items-center gap-1 text-sm font-medium text-primary"
    >
      <ChevronRight aria-hidden="true" className="size-4" />
      رجوع للميزانية
    </Link>
  );
}
