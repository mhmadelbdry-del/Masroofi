import { useId, useState } from "react";
import { CalendarDays } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { Category, Member } from "@/lib/masroufi/types";
import { cairoDateInput, defaultExpenseDate, expenseDateToIso } from "@/lib/masroufi/format";
import { CategoryPicker } from "./category-picker";
import { MemberDot } from "./member-dot";

export function ExpenseForm({
  categories,
  me,
  pending,
  onSubmit,
  initial,
  month,
  showDate = true,
  submitLabel = "حفظ المصروف",
}: {
  categories: Category[];
  me: Member | { name: string; gender?: "male" | "female" | null };
  pending?: boolean;
  submitLabel?: string;
  initial?: { description: string; amount?: number; categoryId?: string; occurredAt?: string };
  /** The month he is standing in: the date field starts inside it. */
  month: { year: number; month: number };
  /** Quick entry files under today; only the edit dialog asks for a date. */
  showDate?: boolean;
  onSubmit: (data: {
    description: string;
    amount: number;
    categoryId: string;
    occurredAt: string;
  }) => void;
}) {
  // One form can sit on the page while the edit dialog opens another: unique ids
  // keep every label tied to its own field.
  const uid = useId();
  const amountId = `${uid}-amount`;
  const dateId = `${uid}-date`;
  const descriptionId = `${uid}-desc`;
  const [description, setDescription] = useState(initial?.description ?? "");
  const [amount, setAmount] = useState(initial?.amount ? String(initial.amount) : "");
  const [categoryId, setCategoryId] = useState(initial?.categoryId ?? "");
  const [error, setError] = useState<string | null>(null);
  const [date, setDate] = useState(
    initial?.occurredAt
      ? cairoDateInput(initial.occurredAt)
      : defaultExpenseDate(month.year, month.month),
  );

  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        // Arabic-Indic digits and an Arabic decimal comma arrive from the phone's
        // keyboard; the amount is read after both are turned into a plain number.
        const cleaned = normalizeDigits(amount).replace(/\s/g, "").replace(/,/g, ".");
        const value = Number(cleaned);
        if (!cleaned) {
          setError("اكتب المبلغ");
          return;
        }
        if (!Number.isFinite(value) || value <= 0) {
          setError("المبلغ لازم يكون أكبر من صفر");
          return;
        }
        if (!categories.some((category) => category.id === categoryId)) {
          setError("اختار الفئة");
          return;
        }
        if (!description.trim()) {
          setError("اكتب بيان المصروف");
          return;
        }
        setError(null);
        onSubmit({
          description: description.trim(),
          amount: value,
          categoryId,
          occurredAt: expenseDateToIso(date),
        });
        if (!initial) {
          setDescription("");
          setAmount("");
          setDate(defaultExpenseDate(month.year, month.month));
        }
      }}
    >
      <div className="grid gap-3">
        <div className="space-y-1.5">
          <Label htmlFor={amountId}>المبلغ</Label>
          <Input
            id={amountId}
            inputMode="decimal"
            type="text"
            autoComplete="off"
            value={amount}
            onChange={(e) => {
              setAmount(e.target.value);
              if (error) setError(null);
            }}
            placeholder="0.00"
            aria-invalid={error === "اكتب المبلغ" || error === "المبلغ لازم يكون أكبر من صفر"}
          />
        </div>
      </div>
      {showDate ? (
        <div className="space-y-1.5">
          <Label htmlFor={dateId}>تاريخ المصروف</Label>
          {/* The phone's own date field prints the month first. The value stays the
              native YYYY-MM-DD it needs, but what he reads is day/month/year, right
              aligned, in our own digits. */}
          {/* The phone's own calendar button sits at the far edge, away from the
              date. It still opens the picker but it is invisible and stretched over
              the whole field, so the field stays tappable anywhere; the icon he sees
              is ours, right beside the date, and the pair hugs the start edge. */}
          <div className="relative">
            <Input
              id={dateId}
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="date-field relative text-transparent caret-transparent"
            />
            <span
              aria-hidden="true"
              className="num pointer-events-none absolute inset-y-0 start-3 flex items-center gap-2 text-sm text-fg"
            >
              {date ? date.split("-").reverse().join("/") : ""}
              <CalendarDays className="size-4 text-muted" />
            </span>
          </div>
        </div>
      ) : null}
      <div className="space-y-1.5">
        <Label htmlFor={descriptionId}>بيان المصروف</Label>
        <Input
          id={descriptionId}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="مثال: تموينات، سوبرماركت، وقود"
        />
      </div>
      <CategoryPicker categories={categories} value={categoryId} onChange={setCategoryId} />
      <div className="flex items-center justify-between gap-3 rounded-md bg-primary-soft/60 px-3 py-2">
        <span className="text-xs text-muted">يُسجَّل تلقائياً باسم المستخدم الحالي</span>
        <span className="flex items-center gap-2 text-sm font-medium text-primary">
          {me.name}
          <MemberDot name={me.name} gender={me.gender} size="sm" active />
        </span>
      </div>
      {error ? (
        <p role="alert" className="rounded-md bg-danger/10 px-3 py-2 text-sm text-danger">
          {error}
        </p>
      ) : null}
      <Button type="submit" className="w-full" disabled={pending || categories.length === 0}>
        {pending ? "جارٍ الحفظ…" : submitLabel}
      </Button>
    </form>
  );
}

/** ٠-٩ (Arabic-Indic) and ۰-۹ (Persian) become plain digits, so Number() reads them. */
function normalizeDigits(value: string): string {
  return value
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06f0-\u06f9]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/\u066b/g, ".");
}
