import { useState } from "react";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { InlineSelect } from "@/components/ui/inline-select";
import { formatMoney } from "@/lib/masroufi/format";
import { useMasroufiMutations, useRecurring, useSnapshot } from "@/lib/masroufi/hooks";
import { useMonth } from "@/lib/masroufi/month-store";

/** The templates behind the monthly offers: what repeats, how much, and when. */
export function RecurringSettings() {
  const { year, month } = useMonth();
  const { data: bills } = useRecurring(year, month);
  const { data } = useSnapshot();
  const mut = useMasroufiMutations();
  const [title, setTitle] = useState("");
  const [amount, setAmount] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [day, setDay] = useState("1");

  const categories = data?.categories ?? [];
  const pending = mut.saveBill.isPending || mut.removeBill.isPending;

  return (
    <section className="paper-card space-y-3 rounded-lg p-4">
      <div>
        <h2 className="font-semibold">المصاريف المتكررة</h2>
        <p className="mt-1 text-xs leading-6 text-muted">
          الإيجار والإنترنت والفواتير اللي بتيجي كل شهر. بتظهر في تبويب الملخص أول ما يومها يجي، وتتسجل بضغطة.
        </p>
      </div>

      {bills?.length ? (
        <ul className="space-y-2">
          {bills.map((bill) => (
            <li key={bill.id} className="flex items-center justify-between gap-2 rounded-md bg-bg-warm/70 px-3 py-2">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">{bill.title}</p>
                <p className="mt-0.5 truncate text-xs text-muted">
                  {bill.categoryName} · يوم <span className="num">{bill.dayOfMonth}</span> ·{" "}
                  <span className="num">{formatMoney(bill.amount)}</span>
                </p>
              </div>
              <button
                type="button"
                aria-label={`حذف ${bill.title}`}
                disabled={pending}
                onClick={() => mut.removeBill.mutate(bill.id)}
                className="grid size-8 shrink-0 place-items-center rounded-full text-subtle hover:bg-danger/5 hover:text-danger disabled:opacity-50"
              >
                <Trash2 aria-hidden className="size-4" />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted">مفيش مصاريف متكررة لسه.</p>
      )}

      <form
        className="space-y-3 border-t border-border pt-3"
        onSubmit={(event) => {
          event.preventDefault();
          const value = Number(amount);
          if (!title.trim() || !categoryId || !Number.isFinite(value) || value <= 0) return;
          mut.saveBill.mutate(
            {
              title: title.trim(),
              amount: value,
              categoryId,
              dayOfMonth: Math.min(28, Math.max(1, Number(day) || 1)),
            },
            {
              onSuccess: () => {
                setTitle("");
                setAmount("");
                setCategoryId("");
                setDay("1");
              },
            },
          );
        }}
      >
        <div className="space-y-1.5">
          <Label htmlFor="bill-title">اسم المصروف</Label>
          <Input id="bill-title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="مثال: الإنترنت" />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Label htmlFor="bill-amount">المبلغ</Label>
            <Input
              id="bill-amount"
              inputMode="decimal"
              type="number"
              min="1"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="500"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="bill-day">يوم الشهر</Label>
            <Input
              id="bill-day"
              inputMode="numeric"
              type="number"
              min="1"
              max="28"
              value={day}
              onChange={(e) => setDay(e.target.value)}
            />
          </div>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="bill-cat">الفئة</Label>
          <InlineSelect
            id="bill-cat"
            value={categoryId}
            onChange={setCategoryId}
            placeholder="اختر الفئة…"
            listClassName="max-h-40"
            options={categories.map((category) => ({
              value: category.id,
              label: category.name,
              hint: category.groupName,
            }))}
          />
        </div>
        <Button type="submit" className="w-full" disabled={pending || !title.trim() || !categoryId}>
          أضف مصروف متكرر
        </Button>
      </form>
    </section>
  );
}
