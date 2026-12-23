import { useId, useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useTheme } from "./theme";
import { Check, ChevronDown, LayoutGrid } from "lucide-react";
import type { Category } from "@/lib/masroufi/types";
import { orderCategoriesByUsage } from "@/lib/masroufi/category-order";
import { resolveCategoryIcon } from "@/lib/masroufi/category-icons";
import { cn } from "@/lib/utils";

export function CategoryPicker({ categories, value, onChange, label = "الفئة", allowAll = false, allLabel = "كل الفئات" }: {
  categories: Category[]; value: string; onChange: (id: string) => void;
  /** The line above the grid, e.g. «الفئة» in the form or «تصفية حسب الفئة» in the log. */
  label?: string;
  /** Adds a «كل الفئات» cell that clears the choice, for a filter rather than a required pick. */
  allowAll?: boolean;
  allLabel?: string;
}) {
  const { theme } = useTheme();
  const id = useId();
  const [open, setOpen] = useState(false);
  const ordered = useMemo(() => orderCategoriesByUsage(categories), [categories]);
  // With «كل الفئات» in the first cell, three frequent categories keep the closed
  // grid at one row of four.
  const frequent = ordered.filter((category) => (category.usageCount ?? 0) > 0).slice(0, allowAll ? 3 : 4);
  const visible = open ? ordered : frequent;
  const selected = categories.find((category) => category.id === value);
  const headText = `${label}${selected ? `: ${selected.name}` : allowAll ? `: ${allLabel}` : ""}`;
  const SelectedIcon = selected ? resolveCategoryIcon(selected) : LayoutGrid;
  return (
    <section className="rounded-lg border border-border bg-surface px-3 py-1.5" aria-label={label}>
      <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}
        className="flex min-h-9 w-full items-center gap-2 rounded-md text-sm text-fg focus:outline-none focus:ring-2 focus:ring-primary/30">
        <SelectedIcon aria-hidden="true" className="size-5 shrink-0 text-primary" />
        {/* One line always: the title shrinks its own face when it is long and cuts
            with an ellipsis only if even that does not fit, so it can never push the
            row into a second line on a narrow phone. */}
        <span className="min-w-0 flex-1 truncate text-start font-medium" style={{ fontSize: `${headText.length > 26 ? 11.5 : headText.length > 20 ? 12.5 : 14}px` }}>{headText}</span>
        <span className="shrink-0 whitespace-nowrap text-xs text-muted">{open ? "عرض الأكثر استخدامًا" : "عرض كل الفئات"}</span>
        <ChevronDown aria-hidden="true" className={cn("size-4 shrink-0 transition-transform", open && "rotate-180")} />
      </button>
      <div id={id}>
        
        <div role="group" aria-label="اختيار الفئة" className="grid grid-cols-4 gap-1 py-1">
          {allowAll ? (
            <button type="button" aria-pressed={value === ""} onClick={() => onChange("")}
              className={cn("flex h-[90px] min-w-0 flex-col items-center justify-start gap-1 rounded-lg px-0.5 py-1.5 transition-colors", value === "" ? "text-primary" : "text-muted")}>
              <span className={cn("relative grid size-12 shrink-0 place-items-center rounded-full border", value === "" ? "border-primary bg-primary-soft" : "border-border bg-bg-warm")}>
                <LayoutGrid aria-hidden="true" className="size-6 shrink-0" />
                {value === "" ? <Check aria-hidden="true" className="absolute -end-1 -top-1 size-3.5 rounded-full bg-surface p-0.5" /> : null}
              </span>
              <span className="w-full whitespace-nowrap text-center leading-4"
                style={{ fontSize: `${allLabel.length > 13 ? 10 : allLabel.length > 10 ? 11 : 12}px` }}>{allLabel}</span>
            </button>
          ) : null}
          {visible.map((category) => {
            const Icon = resolveCategoryIcon(category);
            // One line per name and one height for every cell, so the icons line up in
            // both directions. A name that is longer than its cell gets a smaller face
            // instead of a second line or a row that is taller than its neighbours.
            // Two steps larger than before: the names under the circles were the
            // smallest text on the screen and hard to read at arm's length.
            const baseSize = category.name.length > 13 ? 10 : category.name.length > 10 ? 11 : 12;
            // Lemonada is wider than the default face at the same size, so the sketch
            // theme steps the name down one instead of letting it run past its cell.
            const nameSize = theme === "sketch" ? Math.max(9, baseSize - 1) : baseSize;
            const usage = Math.max(0, Number(category.usageCount ?? 0) || 0);
            return <button key={category.id} type="button" aria-pressed={category.id === value} onClick={() => onChange(category.id)}
              className={cn("flex h-[90px] min-w-0 flex-col items-center justify-start gap-1 rounded-lg px-0.5 py-1.5 transition-colors", category.id === value ? "text-primary" : "text-muted")}>
              <span className={cn("relative grid size-12 shrink-0 place-items-center rounded-full border", category.id === value ? "border-primary bg-primary-soft" : "border-border bg-bg-warm")}>
                <Icon aria-hidden="true" className="size-6 shrink-0" />
                {category.id === value ? <Check aria-hidden="true" className="absolute -end-1 -top-1 size-3.5 rounded-full bg-surface p-0.5" /> : null}
                <span aria-hidden="true" className="absolute -start-1 -top-1 grid min-w-[15px] place-items-center rounded-full border border-border bg-surface px-1 text-fg"
                  style={{ fontSize: "8.5px", lineHeight: "12px" }}>{usage}</span>
              </span>
              <span className="w-full whitespace-nowrap text-center leading-4" style={{ fontSize: `${nameSize}px` }}>{category.name}</span>
            </button>;
          })}
        </div>
        {!categories.length ? <p className="py-2 text-xs text-muted">أضف فئة من إدارة الفئات قبل تسجيل مصروف.</p> : !open && !frequent.length && !allowAll ? <p className="py-2 text-xs text-muted">لا توجد فئات مستخدمة بعد. افتح كل الفئات للاختيار.</p> : null}
        <div className="flex items-center justify-between gap-2 pt-0.5 text-[11px] text-muted"><span>{open ? "كل الفئات" : "الأكثر استخدامًا"}</span><Link to="/budget" className="inline-flex min-h-8 shrink-0 items-center font-medium text-primary hover:underline">إدارة الفئات</Link></div>
      </div>
    </section>
  );
}
