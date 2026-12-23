import type { ReactNode } from "react";
import type { Category } from "@/lib/masroufi/types";
import { resolveCategoryIcon } from "@/lib/masroufi/category-icons";
import { formatMoney, usagePct, usageTone } from "@/lib/masroufi/format";
import { Badge } from "@/components/ui/badge";
import { Pencil, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";

const TONE_LABEL = { ok: "ضمن الحد", warn: "قارب الحد", over: "تجاوز الحد" } as const;

export function CategoryBar({
  category,
  onEdit,
  onDelete,
  overlay,
  nested = false,
}: {
  category: Category;
  onEdit?: () => void;
  onDelete?: () => void;
  /** Stretched link that makes the whole card open its own page. */
  overlay?: ReactNode;
  /** Drawn inside its main category, so it drops the outer card shadow. */
  nested?: boolean;
}) {
  const tone = usageTone(category.spent, category.monthlyLimit);
  const pct = usagePct(category.spent, category.monthlyLimit);
  const Icon = resolveCategoryIcon(category);
  return (
    <article
      data-tone={tone}
      className={cn(
        "relative",
        nested ? "rounded-lg border border-border p-3" : "paper-card rounded-lg p-4",
      )}
    >
      {overlay}
      <div className="mb-3 flex items-start justify-between gap-3">
        <div>
          <h3 className="flex items-center gap-2 font-semibold text-fg">
            <Icon aria-hidden="true" className="size-4 shrink-0 text-primary" />
            {category.name}
          </h3>
          <p className="mt-0.5 text-xs text-subtle">{category.groupName}</p>
        </div>
        <Badge tone={tone}>{TONE_LABEL[tone]}</Badge>
      </div>
      <div className="mb-2 flex items-end justify-between text-sm">
        <span className="text-muted">
          السقف <span className="num font-medium text-fg">{formatMoney(category.monthlyLimit)}</span>
        </span>
        <span className="text-muted">
          تم صرف <span className="num font-semibold text-fg">{formatMoney(category.spent)}</span>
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
      <div className="relative z-10 mt-2 flex items-center justify-between gap-2 whitespace-nowrap">
        <span className="text-xs text-subtle">استهلاك {pct}%</span>
        <span className="flex shrink-0 items-center gap-1">
          {onEdit ? (
            <button
              type="button"
              onClick={onEdit}
              aria-label={`تعديل حد ${category.name}`}
              className="grid size-8 place-items-center rounded-full text-muted hover:bg-bg-warm"
            >
              <Pencil aria-hidden="true" className="size-4" />
            </button>
          ) : null}
          {onDelete ? (
            <button
              type="button"
              onClick={onDelete}
              aria-label={`حذف الفئة ${category.name}`}
              className="grid size-8 place-items-center rounded-full text-subtle hover:bg-danger/5 hover:text-danger"
            >
              <Trash2 aria-hidden="true" className="size-4" />
            </button>
          ) : null}
        </span>
      </div>
    </article>
  );
}
