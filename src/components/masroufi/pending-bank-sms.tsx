import { confirmAction } from "@/components/ui/confirm";
import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BellRing, ArrowDownLeft } from "lucide-react";
import { toast } from "sonner";
import { BankSms, bankSmsSupported, listPendingBankSms, type BankSmsEntry } from "@/lib/masroufi/bank-sms";
import { importBankExpense, importBankIncome } from "@/lib/masroufi/queries";
import { useSnapshot } from "@/lib/masroufi/hooks";
import { formatMoney } from "@/lib/masroufi/format";
import { useCurrentUser } from "@/lib/auth/use-current-user";
import { CategoryPicker } from "./category-picker";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const money = (v: number | string) => formatMoney(Number(v));
const when = (v: string) => new Date(v).toLocaleString("ar-EG", { dateStyle: "medium", timeStyle: "short" });

/**
 * Asks about each transaction the phone read from a bank message. Money going
 * out asks for a name and a category; money coming in is recorded as income and
 * never touches the expense totals. Nothing is recorded without his yes.
 */
export function PendingBankSms() {
  const qc = useQueryClient();
  const { data } = useSnapshot();
  const user = useCurrentUser();
  const ownerKey =
    user && data?.household && data.me
      ? JSON.stringify([user.id, data.household.id, data.me.memberId])
      : null;
  const pending = useQuery({
    queryKey: ["bank-sms-pending", ownerKey],
    queryFn: () => listPendingBankSms(ownerKey as string),
    enabled: Boolean(ownerKey) && bankSmsSupported(),
    refetchInterval: 30_000,
    refetchOnWindowFocus: true,
  });
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const items = pending.data ?? [];
  // The app can be opened from the notification's «سجّلها» button: that transaction
  // goes first and is scrolled to, so it is ready without hunting for it.
  const [focusId, setFocusId] = useState<string | null>(null);
  const sectionRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const onLaunch = (event: Event) => {
      const id = (event as CustomEvent<{ id?: string }>).detail?.id;
      if (id) setFocusId(id);
    };
    window.addEventListener("masroufi:bank-sms-launch", onLaunch);
    return () => window.removeEventListener("masroufi:bank-sms-launch", onLaunch);
  }, []);
  const ordered = useMemo(() => {
    if (!focusId) return items;
    const first = items.find((entry) => entry.id === focusId);
    return first ? [first, ...items.filter((entry) => entry.id !== focusId)] : items;
  }, [items, focusId]);
  const item: BankSmsEntry | undefined = ordered[0];
  useEffect(() => {
    if (!focusId || !item) return;
    sectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [focusId, item?.id]);
  const incoming = item?.kind === "credit";

  useEffect(() => {
    if (!item) return;
    setDescription(item.merchant ?? "");
    setAmount(item.amount ?? "");
    setCategoryId("");
  }, [item?.id]);

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ["bank-sms-pending"] });
    void qc.invalidateQueries({ queryKey: ["snapshot"] });
  };
  const save = useMutation({
    mutationFn: async (entry: BankSmsEntry) => {
      if (entry.kind === "credit") {
        // Money in: recorded as income, apart from the expenses.
        await importBankIncome({
          data: {
            key: entry.id,
            amount: Number(amount),
            occurredAt: entry.occurredAt,
            ownerKey: ownerKey as string,
            description: description.trim() || "وارد من رسالة بنك",
            sender: entry.sender?.trim() || undefined,
          },
        });
      } else {
        await importBankExpense({
          data: {
            key: entry.id,
            amount: Number(amount),
            categoryId,
            occurredAt: entry.occurredAt,
            ownerKey: ownerKey as string,
            description: description.trim(),
          },
        });
      }
      await BankSms.acknowledge({ ownerKey: ownerKey as string, id: entry.id });
    },
    onSuccess: (_result, entry) => {
      toast.success(entry.kind === "credit" ? "اتسجل كدخل، مش في المصروفات" : "تم تسجيل المصروف");
      setDescription("");
      setAmount("");
      refresh();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "تعذر التسجيل"),
  });
  const skip = useMutation({
    mutationFn: (entry: BankSmsEntry) => BankSms.acknowledge({ ownerKey: ownerKey as string, id: entry.id }),
    onSuccess: () => {
      toast.success("تم التجاهل");
      refresh();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "تعذر التجاهل"),
  });

  // «سجّلها» on the notification already said yes while the app was closed. Record those
  // without asking again, as soon as the app is open. An expense still needs its category;
  // money that came in needs nothing else.
  const autoDone = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (!ownerKey) return;
    const ready = items.filter(
      (entry) =>
        entry.accepted &&
        entry.amount &&
        (entry.kind === "credit" || entry.categoryId) &&
        !autoDone.current.has(entry.id),
    );
    if (ready.length === 0) return;
    void (async () => {
      for (const entry of ready) {
        autoDone.current.add(entry.id);
        try {
          if (entry.kind === "credit") {
            await importBankIncome({
              data: {
                key: entry.id,
                amount: Number(entry.amount),
                occurredAt: entry.occurredAt,
                ownerKey,
                description: "وارد من رسالة بنك",
                sender: entry.sender?.trim() || undefined,
              },
            });
          } else {
            await importBankExpense({
              data: {
                key: entry.id,
                amount: Number(entry.amount),
                categoryId: entry.categoryId,
                occurredAt: entry.occurredAt,
                ownerKey,
                description: entry.merchant?.trim() || "مصروف من رسالة بنك",
              },
            });
          }
          await BankSms.acknowledge({ ownerKey, id: entry.id });
          toast.success(entry.kind === "credit" ? "اتسجل الوارد اللي وافقت عليه" : "تم تسجيل العملية اللي وافقت عليها");
        } catch {
          autoDone.current.delete(entry.id);
        }
      }
      refresh();
    })();
  }, [items, ownerKey]);

  if (!item || !data?.categories) return null;
  const busy = save.isPending || skip.isPending;
  const parsedAmount = Number(amount);
  const validAmount = Number.isFinite(parsedAmount) && parsedAmount > 0 && parsedAmount <= 1_000_000;
  return (
    <section ref={sectionRef} role="alert" aria-label={incoming ? "وارد جديد من رسالة البنك" : "مصروف جديد من رسالة البنك"} className="paper-card mb-4 space-y-3 rounded-lg border-2 border-primary/40 p-4">
      <h2 className="flex items-center gap-2 font-semibold">
        {incoming ? <ArrowDownLeft className="size-4 text-primary" aria-hidden /> : <BellRing className="size-4 text-primary" aria-hidden />}
        {incoming ? "وارد جديد من رسالة البنك" : "مصروف جديد من رسالة البنك"}
        {items.length > 1 ? ` (${items.length - 1} بعده)` : ""}
      </h2>
      <p className="text-sm">
        {item.amount ? <span className="num text-lg font-semibold">{money(item.amount)}</span> : <span className="text-muted">مبلغ غير واضح</span>}
        {item.amount ? " جنيه" : ""}
        {incoming ? <span className="text-primary"> وارد</span> : null}
        {item.sender ? <> · <span dir="ltr">{item.sender}</span></> : null}
        {" · "}
        <span className="text-muted">{when(item.occurredAt)}</span>
      </p>
      <p className="text-sm font-medium">
        {incoming ? "تسجّله كدخل؟ مش هيتحسب في المصروفات ولا في إجمالي الشهر." : "تسجّلها؟ اكتب اسم المصروف واختار فئته."}
      </p>
      {/* The amount the message was parsed into is the default, not the verdict:
          a misread comma or an extra digit is his to fix before it is saved. */}
      <label className="block space-y-1">
        <span className="text-xs text-muted">اضغط للتعديل</span>
        <Input
          aria-label="مبلغ العملية بالجنيه"
          type="number"
          inputMode="decimal"
          min="0.01"
          max="1000000"
          step="0.01"
          placeholder="المبلغ بالجنيه"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
        />
      </label>
      <Input
        aria-label={incoming ? "وصف الوارد" : "اسم المصروف"}
        placeholder={incoming ? "وصف الوارد (اختياري)، مثال: تحويل من أحمد" : "اسم المصروف، مثال: تموينات"}
        maxLength={80}
        value={description}
        onChange={(e) => setDescription(e.target.value)}
      />
      {incoming ? null : <CategoryPicker categories={data.categories} value={categoryId} onChange={setCategoryId} />}
      <div className="flex gap-2">
        <Button
          type="button"
          className="flex-1"
          disabled={busy || !validAmount || (incoming ? false : !categoryId || description.trim().length === 0)}
          onClick={() => save.mutate(item)}
        >
          {incoming ? "سجّله كدخل" : "سجّل"}
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={busy}
          onClick={() => {
            void confirmAction({ title: "تجاهل العملية", message: "تجاهل هذه العملية؟ لن تُسجّل.", confirmLabel: "تجاهل", danger: true }).then((ok) => { if (ok) skip.mutate(item); });
          }}
        >
          تجاهل
        </Button>
      </div>
    </section>
  );
}
