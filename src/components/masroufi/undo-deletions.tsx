import { useState } from "react";
import { RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatMoney } from "@/lib/masroufi/format";
import { useDeletions, useMasroufiMutations } from "@/lib/masroufi/hooks";
import type { DeletionItem } from "@/lib/masroufi/queries";
import { cn } from "@/lib/utils";

const KIND_LABEL: Record<DeletionItem["kind"], string> = {
  expense: "مصروف",
  category: "فئة فرعية",
  group: "فئة رئيسية",
  request: "طلب منزلي",
};

const itemKey = (item: DeletionItem) => `${item.kind}:${item.id}`;

const formatWhen = (iso: string) =>
  new Intl.DateTimeFormat("ar-EG", {
    day: "numeric",
    month: "long",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso));

export function UndoDeletions() {
  const { data, isLoading } = useDeletions();
  const mut = useMasroufiMutations();
  const [picked, setPicked] = useState<string[]>([]);
  const items = data?.items ?? [];
  const selected = items.filter((item) => picked.includes(itemKey(item)));
  const allPicked = items.length > 0 && selected.length === items.length;

  const toggle = (key: string) =>
    setPicked((prev) => (prev.includes(key) ? prev.filter((value) => value !== key) : [...prev, key]));

  return (
    <section className="paper-card rounded-lg p-4">
      <h2 className="mb-1 font-semibold">تراجع عن الحذف</h2>
      <p className="mb-3 text-sm leading-6 text-muted">
        كل حاجة بتحذفها بتفضل محفوظة. اختار اللي عايز ترجعه، والمصروفات بترجع لفئتها.
      </p>

      {isLoading ? (
        <p className="text-sm text-muted">جارٍ تحميل المحذوف…</p>
      ) : items.length === 0 ? (
        <p className="text-sm text-muted">مفيش حاجة محذوفة ترجعها.</p>
      ) : (
        <>
          <ul className="space-y-1.5">
            {items.map((item) => {
              const key = itemKey(item);
              const isPicked = picked.includes(key);
              return (
                <li key={key}>
                  <label
                    className={cn(
                      "flex min-h-12 cursor-pointer items-center gap-3 rounded-md border px-3 py-2",
                      isPicked ? "border-primary bg-primary-soft/40" : "border-border",
                    )}
                  >
                    <input
                      type="checkbox"
                      className="size-4 shrink-0 accent-primary"
                      checked={isPicked}
                      onChange={() => toggle(key)}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{item.title}</span>
                      <span className="block truncate text-xs text-subtle">
                        {[KIND_LABEL[item.kind], item.detail, formatWhen(item.deletedAt)]
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                    </span>
                    {item.amount !== null ? (
                      <span className="num shrink-0 text-sm font-semibold">
                        {formatMoney(item.amount)}
                      </span>
                    ) : null}
                  </label>
                </li>
              );
            })}
          </ul>
          <div className="mt-3 flex items-center gap-2">
            <Button
              type="button"
              className="flex-1"
              disabled={selected.length === 0 || mut.restore.isPending}
              onClick={() =>
                mut.restore.mutate(
                  selected.map((item) => ({ kind: item.kind, id: item.id })),
                  { onSuccess: () => setPicked([]) },
                )
              }
            >
              <RotateCcw className="size-4" />
              {mut.restore.isPending
                ? "جارٍ الاسترجاع…"
                : selected.length === 0
                  ? "اختار حاجة ترجعها"
                  : `استرجاع ${selected.length === 1 ? "العنصر" : `${selected.length} عناصر`}`}
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => setPicked(allPicked ? [] : items.map(itemKey))}
            >
              {allPicked ? "إلغاء التحديد" : "تحديد الكل"}
            </Button>
          </div>
        </>
      )}
    </section>
  );
}
