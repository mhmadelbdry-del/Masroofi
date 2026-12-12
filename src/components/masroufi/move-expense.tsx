import { useState } from "react";
import { ArrowLeftRight } from "lucide-react";
import { useMasroufiMutations, useSnapshot } from "@/lib/masroufi/hooks";
import { resolveCategoryIcon } from "@/lib/masroufi/category-icons";
import { cn } from "@/lib/utils";

/** The few fields a move needs, so both expense lists can use the same picker. */
export type MovableExpense = {
  id: string;
  description: string;
  amount: number;
  categoryId: string;
};

/** The name of the category the expense sits in now, for the picker's header line. */
export function useCurrentCategoryName(categoryId: string) {
  const { data } = useSnapshot();
  return data?.categories.find((category) => category.id === categoryId)?.name ?? "";
}

/**
 * Every category an expense can move to, under its main category. The category it
 * is already in stays visible but cannot be picked.
 */
export function CategoryMoveList({
  expense,
  onPicked,
}: {
  expense: MovableExpense;
  onPicked: (categoryId: string) => void;
}) {
  const { data } = useSnapshot();
  const groups = data?.groups ?? [];
  const categories = data?.categories ?? [];
  const options = groups
    .map((group) => ({
      group,
      children: categories
        .filter((category) => category.groupId === group.id)
        .slice()
        .sort((a, b) => a.sortOrder - b.sortOrder),
    }))
    .filter((entry) => entry.children.length > 0);
  if (options.length === 0) {
    return <p className="px-1 py-2 text-xs text-muted">مفيش فئات تانية تنقلها.</p>;
  }
  return (
    <div className="max-h-64 overflow-y-auto overscroll-contain">
      {options.map(({ group, children }) => (
        <div key={group.id} className="py-1">
          <p className="px-1 text-[11px] font-semibold text-subtle">{group.name}</p>
          {children.map((category) => {
            const here = category.id === expense.categoryId;
            const Icon = resolveCategoryIcon(category);
            return (
              <button
                key={category.id}
                type="button"
                disabled={here}
                aria-label={here ? `${category.name} — الفئة الحالية` : `انقل إلى ${category.name}`}
                onClick={() => onPicked(category.id)}
                className={cn(
                  "flex min-h-11 w-full items-center gap-2 rounded-md px-1 text-right text-sm",
                  here ? "text-subtle" : "text-fg hover:bg-bg-warm",
                )}
              >
                <Icon aria-hidden="true" className="size-4 shrink-0 text-primary" />
                <span className="truncate">{category.name}</span>
                {here ? <span className="ms-auto shrink-0 text-[11px]">الفئة الحالية</span> : null}
              </button>
            );
          })}
        </div>
      ))}
    </div>
  );
}

/** The small trigger that sits under the amount, on the row's date line. */
export function MoveExpenseButton({
  open,
  onToggle,
  className,
}: {
  open: boolean;
  onToggle: () => void;
  className?: string;
}) {
  return (
    <button
      type="button"
      aria-expanded={open}
      onClick={onToggle}
      className={cn(
        "relative z-10 flex min-h-8 items-center gap-1 rounded-md border border-border px-2 text-[11px] font-medium text-fg",
        className,
      )}
    >
      <ArrowLeftRight aria-hidden="true" className="size-3.5" />
      نقل إلى فئة
    </button>
  );
}

/** The list itself, opened in place under the row: no full screen, one tap to move. */
export function MoveExpensePanel({
  expense,
  onClose,
  className,
}: {
  expense: MovableExpense;
  onClose: () => void;
  className?: string;
}) {
  const mut = useMasroufiMutations();
  const currentName = useCurrentCategoryName(expense.categoryId);
  return (
    <div className={cn("relative z-10 mt-2 rounded-lg border border-border bg-surface p-2", className)}>
      <div className="flex items-center justify-between gap-2 px-1 pb-1">
        <span className="min-w-0 truncate text-xs text-muted">
          انقل «{expense.description}»{currentName ? ` من «${currentName}»` : ""} إلى
        </span>
        <button type="button" onClick={onClose} className="shrink-0 text-xs text-subtle">
          إلغاء
        </button>
      </div>
      <CategoryMoveList
        expense={expense}
        onPicked={(categoryId) => {
          onClose();
          mut.moveToCategory.mutate({
            id: expense.id,
            description: expense.description,
            amount: expense.amount,
            categoryId,
          });
        }}
      />
    </div>
  );
}

/** Button plus panel for a row that has nothing else to lay out around them. */
export function MoveExpenseToCategory({
  expense,
  className,
}: {
  expense: MovableExpense;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className={className}>
      <MoveExpenseButton open={open} onToggle={() => setOpen((current) => !current)} />
      {open ? <MoveExpensePanel expense={expense} onClose={() => setOpen(false)} /> : null}
    </div>
  );
}
