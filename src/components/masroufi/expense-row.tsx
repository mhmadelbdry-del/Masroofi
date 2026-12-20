import { useRef, useState } from "react";
import { ArrowLeft, ArrowLeftRight, ArrowRight, Pencil, Trash2 } from "lucide-react";
import { CategoryMoveList, MoveExpenseButton, MoveExpensePanel, useCurrentCategoryName } from "./move-expense";
import { formatExpenseWhen, formatMoney, formatMonthName } from "@/lib/masroufi/format";
import type { Expense } from "@/lib/masroufi/types";

export function ExpenseRow({
  expense,
  onClick,
  onMovePrevious,
  onMoveNext,
  onDelete,
  onMoveToCategory,
  busy = false,
}: {
  expense: Expense;
  onClick?: () => void;
  onMovePrevious?: () => void;
  onMoveNext?: () => void;
  onDelete?: () => void;
  /** Sends the expense to another category; the picker lives in this row's menu. */
  onMoveToCategory?: (categoryId: string) => void;
  busy?: boolean;
}) {
  const when = formatExpenseWhen(expense.occurredAt);
  const edited = expense.updatedByMemberId !== expense.createdByMemberId;
  const [menuOpen, setMenuOpen] = useState(false);
  const [moving, setMoving] = useState(false);
  const [moveOpen, setMoveOpen] = useState(false);
  const currentCategoryName = useCurrentCategoryName(expense.categoryId);
  const longPressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const suppressClick = useRef(false);

  const clearLongPress = () => {
    if (longPressTimer.current) clearTimeout(longPressTimer.current);
    longPressTimer.current = null;
  };

  const startLongPress = () => {
    clearLongPress();
    longPressTimer.current = setTimeout(() => {
      suppressClick.current = true;
      setMenuOpen(true);
    }, 550);
  };

  const handleClick = () => {
    if (suppressClick.current) {
      suppressClick.current = false;
      return;
    }
    onClick?.();
  };

  return (
    <div className="relative">
      <div className="paper-card relative rounded-lg p-4 transition-[transform] duration-150 active:scale-[0.99]">
        <button
          type="button"
          onClick={handleClick}
          onPointerDown={startLongPress}
          onPointerUp={clearLongPress}
          onPointerLeave={clearLongPress}
          onPointerCancel={clearLongPress}
          onContextMenu={(event) => event.preventDefault()}
          className="absolute inset-0 rounded-lg"
          aria-label={`${expense.description}. اضغط مطولاً لعرض الإجراءات`}
        />
        <div className="pointer-events-none relative grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1">
          <p className="flex min-w-0 items-center gap-1.5 font-medium text-fg">
            <span className="truncate">{expense.description}</span>
            {expense.pendingSync ? (
              <span className="shrink-0 rounded-full bg-warn/15 px-1.5 py-0.5 text-[10px] font-medium leading-none text-warn">
                {expense.queuedFailure ? "محتاج مراجعة" : "هيتزامن"}
              </span>
            ) : null}
          </p>
          <span className="flex items-center gap-1 justify-self-end">
            <span className="num text-base font-semibold text-fg">
              {formatMoney(expense.amount, { fixed: true })}
            </span>
            <button
              type="button"
              aria-label={`تعديل ${expense.description}`}
              disabled={busy || !onClick}
              onClick={() => {
                setMenuOpen(false);
                onClick?.();
              }}
              className="pointer-events-auto grid size-8 shrink-0 place-items-center rounded-full text-muted disabled:opacity-40"
            >
              <Pencil aria-hidden="true" className="size-4" />
            </button>
            <button
              type="button"
              aria-label={`حذف ${expense.description}`}
              disabled={busy || !onDelete}
              onClick={() => {
                setMenuOpen(false);
                onDelete?.();
              }}
              className="pointer-events-auto grid size-8 shrink-0 place-items-center rounded-full text-muted disabled:opacity-40"
            >
              <Trash2 aria-hidden="true" className="size-4" />
            </button>
          </span>
          {/* Two groups that wrap whole: the category with its group, and the date
              with its clock. The gap between them is spacing, not a «·» character,
              so a line can never begin or end with a dangling separator. Day first,
              then the month; the clock first, then ص/م; each piece isolated so the
              bidi order cannot swap them on screen. */}
          <p className="text-xs text-subtle">
            <span className="whitespace-nowrap">
              {expense.categoryName} · {expense.categoryGroupName}
            </span>{" "}
            <span className="ms-1 whitespace-nowrap">
              <bdi className="inline-block">{`${when.day} ${formatMonthName(expense.accountingYear, expense.accountingMonth)}`}</bdi>
              {" · "}
              <bdi className="inline-block">{when.time}</bdi>
            </span>
          </p>
          <MoveExpenseButton
            open={moveOpen}
            onToggle={() => {
              setMenuOpen(false);
              setMoveOpen((current) => !current);
            }}
            className="pointer-events-auto justify-self-end"
          />
          <p className="col-span-2 mt-1 text-xs text-muted">
            سجّله {expense.createdByName}
            {edited ? ` · آخر تعديل: ${expense.updatedByName}` : ""}
          </p>
        </div>
        {moveOpen ? <MoveExpensePanel expense={expense} onClose={() => setMoveOpen(false)} /> : null}

        {menuOpen ? (
        <div className="relative z-10 mt-2 rounded-lg border border-border bg-surface p-2 shadow-sm" role="menu" aria-label="إجراءات المصروف">
          {moving ? (
            <>
              <div className="flex items-center justify-between gap-2 px-1 pb-1">
                <span className="min-w-0 truncate text-xs text-muted">
                  انقل «{expense.description}»{currentCategoryName ? ` من «${currentCategoryName}»` : ""} إلى
                </span>
                <button type="button" onClick={() => setMoving(false)} className="shrink-0 text-xs text-subtle">
                  رجوع
                </button>
              </div>
              <CategoryMoveList
                expense={expense}
                onPicked={(categoryId) => {
                  setMoving(false);
                  setMenuOpen(false);
                  onMoveToCategory?.(categoryId);
                }}
              />
            </>
          ) : (
          <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={busy || !onMoveNext}
            onClick={() => {
              setMenuOpen(false);
              onMoveNext?.();
            }}
            className="flex items-center justify-center gap-1 rounded-md bg-primary-soft px-2 py-2 text-xs font-medium text-primary disabled:opacity-50"
            role="menuitem"
          >
            <ArrowLeft className="size-3.5" />
            الشهر التالي
          </button>
          <button
            type="button"
            disabled={busy || !onMovePrevious}
            onClick={() => {
              setMenuOpen(false);
              onMovePrevious?.();
            }}
            className="flex items-center justify-center gap-1 rounded-md bg-primary-soft px-2 py-2 text-xs font-medium text-primary disabled:opacity-50"
            role="menuitem"
          >
            <ArrowRight className="size-3.5" />
            الشهر السابق
          </button>
          <button
            type="button"
            disabled={busy || !onClick}
            onClick={() => {
              setMenuOpen(false);
              onClick?.();
            }}
            className="flex items-center justify-center gap-1 rounded-md border border-border px-2 py-2 text-xs text-fg disabled:opacity-50"
            role="menuitem"
          >
            <Pencil className="size-3.5" />
            تعديل
          </button>
          <button
            type="button"
            disabled={busy || !onDelete}
            onClick={() => {
              setMenuOpen(false);
              onDelete?.();
            }}
            className="flex items-center justify-center gap-1 rounded-md border border-danger/30 px-2 py-2 text-xs text-danger disabled:opacity-50"
            role="menuitem"
          >
            <Trash2 className="size-3.5" />
            حذف
          </button>
          <button
            type="button"
            disabled={busy || !onMoveToCategory}
            onClick={() => setMoving(true)}
            className="col-span-2 flex items-center justify-center gap-1 rounded-md border border-border px-2 py-2 text-xs font-medium text-fg disabled:opacity-50"
            role="menuitem"
          >
            <ArrowLeftRight className="size-3.5" />
            نقل إلى فئة
          </button>
          </div>
          )}
        </div>
      ) : null}
      </div>
    </div>
  );
}
