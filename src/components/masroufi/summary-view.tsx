import { useState } from "react";
import { ChevronDown, ChevronLeft, ChevronRight, Pencil, Plus } from "lucide-react";
import { Link, useRouter } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import {
  daysLeftInMonth,
  formatMoney,
  formatMonthTitle,
  formatExpenseWhen,
  formatMonthName,
  shiftMonth,
} from "@/lib/masroufi/format";
import { useMasroufiMutations, useSnapshot } from "@/lib/masroufi/hooks";
import { useMonth } from "@/lib/masroufi/month-store";
import { requestRingZoom } from "@/lib/masroufi/ring-zoom";
import { MonthRing } from "./month-ring";
import { RecurringCard } from "./recurring-card";
import { ExpenseForm } from "./expense-form";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { Expense } from "@/lib/masroufi/types";

export function SummaryView() {
  const { year, month, setMonth } = useMonth();
  const router = useRouter();
  const { data } = useSnapshot();
  const mut = useMasroufiMutations();
  const [note, setNote] = useState<string | null>(null);
  const [editing, setEditing] = useState<Expense | null>(null);
  const [recentOpen, setRecentOpen] = useState(false);
  // Income and the savings goal belong on this screen: they are the two numbers the
  // summary is made of, and changing them should not mean a trip to settings.
  const [planField, setPlanField] = useState<"income" | "goal" | null>(null);
  const [planDraft, setPlanDraft] = useState("");

  function openPlan(field: "income" | "goal") {
    setPlanDraft(String(field === "goal" ? (data?.household?.savingsGoal ?? 0) : (data?.household?.monthlyIncome ?? 0)));
    setPlanField(field);
  }

  if (!data?.household || !data.me) return null;

  const spent = data.expenses.reduce((s, e) => s + e.amount, 0);
  const remaining = data.household.monthlyIncome - spent - data.household.savingsGoal;
  // The remaining amount has to fit the column beside the ring, whatever its length.
  const remainingText = formatMoney(remaining);
  // Direction marks take no room; only the characters do.
  const remainingChars = remainingText.replace(/[\u200e\u200f]/g, "").length;
  const remainingSize =
    remainingChars <= 6
      ? "text-4xl"
      : remainingChars === 7
        ? "text-[33px]"
        : remainingChars === 8
          ? "text-[29px]"
          : remainingChars === 9
            ? "text-[26px]"
            : "text-[23px]";
  // Only the three base groups: the ring is about the shape of the month.
  const baseGroups = [...data.groups].sort((a, b) => a.sortOrder - b.sortOrder).slice(0, 3);
  const groupOfCategory = new Map(data.categories.map((category) => [category.id, category.groupId]));
  const ringSlices = baseGroups.map((group) => ({
    id: group.id,
    name: group.name,
    amount: data.expenses.reduce(
      (sum, expense) => (groupOfCategory.get(expense.categoryId) === group.id ? sum + expense.amount : sum),
      0,
    ),
  }));
  const left = daysLeftInMonth(year, month);
  const goalMet = remaining >= 0 && data.household.savingsGoal > 0;
  const reflection = note ?? data.reflection;

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold">ملخص {formatMonthTitle(year, month)}</h1>
        <div className="flex items-center gap-1">
          {/* RTL: the first child renders on the right. «السابق» points right and
              sits on the right; «التالي» points left and sits on the left. */}
          <button
            type="button"
            className="grid size-11 place-items-center rounded-full hover:bg-bg-warm"
            onClick={() => {
              const n = shiftMonth(year, month, -1);
              setMonth(n.year, n.month);
            }}
            aria-label="الشهر السابق"
          >
            <ChevronRight className="size-5" />
          </button>
          <button
            type="button"
            className="grid size-11 place-items-center rounded-full hover:bg-bg-warm"
            onClick={() => {
              const n = shiftMonth(year, month, 1);
              setMonth(n.year, n.month);
            }}
            aria-label="الشهر التالي"
          >
            <ChevronLeft className="size-5" />
          </button>
        </div>
      </div>

      <section className="hero-panel rounded-xl p-5">
        <div className="flex items-stretch justify-between gap-2">
          <div className="flex min-w-0 flex-col justify-center py-0.5">
            <p className="text-sm leading-snug text-hero-muted">المتبقي للإنفاق لتحقيق هدف الادخار</p>
            {/* A long or negative amount steps down instead of running into the ring. */}
            <p
              data-over={remaining < 0 ? "true" : undefined}
              className={`num mt-3 whitespace-nowrap font-semibold tracking-tight ${remainingSize}`}
            >
              {remainingText}
            </p>
            <div className="mt-3 space-y-2">
              <p className="text-xs text-hero-muted">
                {left > 0 ? `باقي ${left} يوم` : "انتهى الشهر"}
              </p>
              {remaining > 0 ? (
                <p className="text-xs text-hero-muted">
                  {/* A finished month has no days left to divide by. */}
                  {left > 0
                    ? `يعني حوالي ${formatMoney(Math.round(remaining / left))} في اليوم`
                    : `المتبقي منه ${formatMoney(remaining)}`}
                </p>
              ) : null}
            </div>
          </div>
          <div className="-ml-1 shrink-0 self-center">
            <MonthRing
              slices={ringSlices}
              total={spent}
              income={data.household.monthlyIncome}
              onOpen={() => {
                requestRingZoom();
                void router.navigate({ to: "/analytics" });
              }}
            />
          </div>
        </div>
        <div className="mt-4 grid grid-cols-3 gap-2">
          <HeroStat
            label="الدخل"
            value={formatMoney(data.household.monthlyIncome)}
            onEdit={() => openPlan("income")}
          />
          <HeroStat label="إجمالي المصروف" value={formatMoney(spent)} />
          <HeroStat
            label="هدف الادخار"
            value={formatMoney(data.household.savingsGoal)}
            hint={goalMet ? "مُتحقِق" : "غير متحقّق"}
            tone={goalMet ? "normal" : "danger"}
            onEdit={() => openPlan("goal")}
          />
        </div>
      </section>

      <RecurringCard />

      <Dialog open={planField !== null} onOpenChange={(open) => setPlanField(open ? planField : null)}>
        <DialogContent title={planField === "goal" ? "هدف الادخار" : "الدخل الشهري"}>
          <form
            className="space-y-3"
            onSubmit={(event) => {
              event.preventDefault();
              const entered = Number(planDraft);
              if (!Number.isFinite(entered) || entered < 0) return;
              mut.household.mutate({
                monthlyIncome: planField === "income" ? entered : (data?.household?.monthlyIncome ?? 0),
                savingsGoal: planField === "goal" ? entered : (data?.household?.savingsGoal ?? 0),
                members: data.members.map((member) => ({ id: member.id, name: member.name })),
                // The change takes effect from the month on screen, not from today.
                year,
                month,
              });
              setPlanField(null);
            }}
          >
            <div className="space-y-1">
              <Input
                id={planField === "goal" ? "plan-goal" : "plan-income"}
                aria-label={planField === "goal" ? "هدف الادخار" : "الدخل الشهري"}
                type="number"
                inputMode="decimal"
                min="0"
                value={planDraft}
                onChange={(event) => setPlanDraft(event.target.value)}
              />
            </div>
            <Button type="submit" className="w-full" disabled={mut.household.isPending}>
              {mut.household.isPending ? "بيحفظ…" : "احفظ"}
            </Button>
          </form>
        </DialogContent>
      </Dialog>

      <section className="paper-card rounded-lg p-4">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-semibold">تسجيل سريع</h2>
          <Plus className="size-4 text-subtle" />
        </div>
        <ExpenseForm
          categories={data.categories}
          me={data.me}
          pending={mut.add.isPending}
          month={{ year, month }}
          showDate={false}
          onSubmit={(payload) => mut.add.mutate({ ...payload, accountingYear: year, accountingMonth: month })}
        />
      </section>

      <section className="paper-card overflow-hidden rounded-lg">
        <div className="flex items-center gap-3 px-4 py-2">
          <button
            type="button"
            className="flex min-h-11 flex-1 items-center gap-2 text-right"
            onClick={() => setRecentOpen((open) => !open)}
            aria-expanded={recentOpen}
          >
            <ChevronDown className={`size-4 text-subtle transition-transform ${recentOpen ? "rotate-180" : ""}`} />
            <span className="font-semibold">آخر 5 مصروفات</span>
          </button>
          <Link to="/expenses" className="text-sm text-primary">
            كل المصروفات
          </Link>
        </div>
        {recentOpen ? (
          data.expenses.length === 0 ? (
            <p className="border-t border-border/70 p-6 text-center text-sm text-muted">لا مصروفات في هذا الشهر بعد.</p>
          ) : (
            <ul className="divide-y divide-border/60 border-t border-border/70">
              {data.expenses.slice(0, 5).map((expense) => {
                const when = formatExpenseWhen(expense.occurredAt);
                return (
                  <li key={expense.id}>
                    <button
                      type="button"
                      onClick={() => setEditing(expense)}
                      className="grid w-full grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-3 px-4 py-3 text-start active:bg-bg-warm/60"
                    >
                      <span className="line-clamp-2 text-sm leading-6 font-medium text-fg">
                        {expense.description}
                      </span>
                      <span className="num shrink-0 text-sm leading-6 font-semibold tabular-nums text-fg">
                        {formatMoney(expense.amount, { fixed: true })}
                      </span>
                      {/* The date and its clock stay one group; the category can
                          wrap away from it, never a bare «·» at the line start. */}
                      <span className="col-span-2 mt-0.5 truncate text-[11px] leading-5 text-subtle">
                        <span className="whitespace-nowrap">
                          <bdi className="inline-block">{`${when.day} ${formatMonthName(expense.accountingYear, expense.accountingMonth)}`}</bdi>
                          {" · "}
                          <bdi className="inline-block">{when.time}</bdi>
                        </span>
                        {" · "}
                        <span className="whitespace-nowrap">{expense.categoryName}</span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )
        ) : null}
      </section>

      <section className="paper-card rounded-lg p-4">
        <h2 className="font-semibold">تأمل وانعاش الشهر</h2>
        <p className="mt-1 mb-3 text-sm text-muted">
          مساحة هادئة لمراجعة ما كان ممتعاً وما يمكن ترشيده في الشهر القادم.
        </p>
        <Textarea
          value={reflection}
          onChange={(e) => setNote(e.target.value)}
          placeholder="مثال: أسعدنا رحلة نهاية الأسبوع. الشهر القادم سنقلل طلبات المطاعم."
        />
        <Button
          className="mt-3 w-full"
          variant="secondary"
          disabled={mut.reflection.isPending}
          onClick={() => mut.reflection.mutate({ year, month, note: reflection })}
        >
          حفظ التأمل الشهري
        </Button>
      </section>

      <Dialog open={Boolean(editing)} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent title="تعديل المصروف">
          {editing ? (
            <div className="space-y-3">
              <ExpenseForm
                categories={data.categories}
                me={data.me}
                month={{ year, month }}
                initial={{
                  description: editing.description,
                  amount: editing.amount,
                  categoryId: editing.categoryId,
                  occurredAt: editing.occurredAt,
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

function HeroStat({
  label,
  value,
  hint,
  tone = "normal",
  onEdit,
}: {
  label: string;
  value: string;
  hint?: string;
  tone?: "normal" | "danger";
  onEdit?: () => void;
}) {
  const Tag = onEdit ? "button" : "div";
  // 20px is the size he knows. Only an unusually long amount steps down, so it
  // never touches the card's edge.
  const digits = value.replace(/\D/g, "").length;
  const valueSize = digits >= 9 ? "text-base" : digits >= 7 ? "text-lg" : "text-xl";
  return (
    <Tag
      {...(onEdit ? { type: "button" as const, onClick: onEdit } : {})}
      className={`hero-stat flex flex-col justify-start rounded-md px-1.5 pt-2 pb-2 text-start ${onEdit ? "cursor-pointer" : ""} ${tone === "danger" ? "bg-[#b42318]/85 text-white" : "bg-surface/10"}`}
    >
      {/* One line for the label, one for the amount: the three cards then put
          «الدخل» and «هدف الادخار» on the same line and the numbers line up. */}
      <span className="flex items-center justify-center gap-1 whitespace-nowrap text-[11px] leading-none text-hero-muted">
        {label}
        {onEdit ? <Pencil className="size-3 shrink-0" aria-hidden /> : null}
      </span>
      <span className={`num mt-1.5 block whitespace-nowrap text-center font-semibold leading-none ${valueSize}`}>
        {value}
      </span>
      {/* The hint row is reserved in every card so the three amounts stay on one line. */}
      <span className="mt-1 flex h-4 items-center justify-center">
        {hint ? (
          <Badge tone={tone === "danger" ? "over" : "hero"} className="whitespace-nowrap px-1.5 text-[10px] leading-none">
            {hint}
          </Badge>
        ) : null}
      </span>
    </Tag>
  );
}
