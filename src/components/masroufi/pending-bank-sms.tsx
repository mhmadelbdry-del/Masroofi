import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BellRing } from "lucide-react";
import { toast } from "sonner";
import { BankSms, bankSmsSupported, listPendingBankSms, type BankSmsEntry } from "@/lib/masroufi/bank-sms";
import { importBankExpense } from "@/lib/masroufi/queries";
import { useSnapshot } from "@/lib/masroufi/hooks";
import { useCurrentUser } from "@/lib/auth/use-current-user";
import { CategoryPicker } from "./category-picker";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const money = (v: number | string) =>
  Number(v).toLocaleString("ar-EG", { minimumFractionDigits: 0, maximumFractionDigits: 2 });
const when = (v: string) => new Date(v).toLocaleString("ar-EG", { dateStyle: "medium", timeStyle: "short" });

/**
 * Asks about each transaction the phone read from a bank message: the amount and the bank,
 * then he types the expense name and picks the category. Nothing is recorded without his yes.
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
  const item: BankSmsEntry | undefined = items[0];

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
      await BankSms.acknowledge({ ownerKey: ownerKey as string, id: entry.id });
    },
    onSuccess: () => {
      toast.success("تم تسجيل المصروف");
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
  // without asking again, as soon as the app is open, when the entry knows its category.
  const autoDone = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (!ownerKey) return;
    const ready = items.filter(
      (entry) => entry.accepted && entry.categoryId && entry.amount && !autoDone.current.has(entry.id),
    );
    if (ready.length === 0) return;
    void (async () => {
      for (const entry of ready) {
        autoDone.current.add(entry.id);
        try {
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
          await BankSms.acknowledge({ ownerKey, id: entry.id });
          toast.success("تم تسجيل العملية اللي وافقت عليها");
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
    <section role="alert" aria-label="مصروف جديد من رسالة البنك" className="paper-card mb-4 space-y-3 rounded-lg border-2 border-primary/40 p-4">
      <h2 className="flex items-center gap-2 font-semibold">
        <BellRing className="size-4 text-primary" aria-hidden />
        مصروف جديد من رسالة البنك{items.length > 1 ? ` (${items.length - 1} بعده)` : ""}
      </h2>
      <p className="text-sm">
        {item.amount ? <span className="num text-lg font-semibold">{money(item.amount)}</span> : <span className="text-muted">مبلغ غير واضح</span>}
        {item.amount ? " جنيه" : ""}
        {item.sender ? <> · <span dir="ltr">{item.sender}</span></> : null}
        {" · "}
        <span className="text-muted">{when(item.occurredAt)}</span>
      </p>
      <p className="text-sm font-medium">تسجّلها؟ اكتب اسم المصروف واختار فئته.</p>
      {item.review ? (
        <Input
          aria-label="مبلغ العملية بالجنيه"
          type="number"
          min="0.01"
          max="1000000"
          step="0.01"
          placeholder="المبلغ بالجنيه"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
        />
      ) : null}
      <Input
        aria-label="اسم المصروف"
        placeholder="اسم المصروف، مثال: تموينات"
        maxLength={80}
        value={description}
        onChange={(e) => setDescription(e.target.value)}
      />
      <CategoryPicker categories={data.categories} value={categoryId} onChange={setCategoryId} />
      <div className="flex gap-2">
        <Button
          type="button"
          className="flex-1"
          disabled={busy || !categoryId || !validAmount || description.trim().length === 0}
          onClick={() => save.mutate(item)}
        >
          سجّل
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={busy}
          onClick={() => {
            if (window.confirm("تجاهل هذه العملية؟ لن تُسجّل.")) skip.mutate(item);
          }}
        >
          تجاهل
        </Button>
      </div>
    </section>
  );
}
