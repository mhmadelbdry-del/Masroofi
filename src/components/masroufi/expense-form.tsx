import { useState } from "react";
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
  me: Member | { name: string };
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
  const [description, setDescription] = useState(initial?.description ?? "");
  const [amount, setAmount] = useState(initial?.amount ? String(initial.amount) : "");
  const [categoryId, setCategoryId] = useState(initial?.categoryId ?? "");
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
        const value = Number(amount);
        if (!description.trim() || !categories.some((category) => category.id === categoryId) || !Number.isFinite(value) || value <= 0) return;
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
          <Label htmlFor="exp-amount">المبلغ</Label>
          <Input
            id="exp-amount"
            inputMode="decimal"
            type="number"
            min="0.01"
            step="0.01"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="0.00"
            required
          />
        </div>
      </div>
      {showDate ? (
        <div className="space-y-1.5">
          <Label htmlFor="exp-date">تاريخ المصروف</Label>
          <Input
            id="exp-date"
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            required
          />
        </div>
      ) : null}
      <div className="space-y-1.5">
        <Label htmlFor="exp-desc">بيان المصروف</Label>
        <Input
          id="exp-desc"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="مثال: تموينات، سوبرماركت، وقود"
          required
        />
      </div>
      <CategoryPicker categories={categories} value={categoryId} onChange={setCategoryId} />
      <div className="flex items-center justify-between gap-3 rounded-md bg-primary-soft/60 px-3 py-2">
        <span className="text-xs text-muted">يُسجَّل تلقائياً باسم المستخدم الحالي</span>
        <span className="flex items-center gap-2 text-sm font-medium text-primary">
          {me.name}
          <MemberDot name={me.name} size="sm" active />
        </span>
      </div>
      <Button type="submit" className="w-full" disabled={pending || categories.length === 0}>
        {pending ? "جارٍ الحفظ…" : submitLabel}
      </Button>
    </form>
  );
}
