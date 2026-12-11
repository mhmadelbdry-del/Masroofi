import { useState } from "react";
import { ChevronDown, Redo2, RotateCcw, Undo2 } from "lucide-react";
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

type PickedItem = { kind: DeletionItem["kind"]; id: string };

const itemKey = (item: PickedItem) => `${item.kind}:${item.id}`;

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
  const [expanded, setExpanded] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [lastRestored, setLastRestored] = useState<PickedItem[]>([]);
  const items = data?.items ?? [];
  const selected = items.filter((item) => picked.includes(itemKey(item)));
  const allPicked = items.length > 0 && selected.length === items.length;
  const latest = items[0];

  const toggle = (key: string) =>
    setPicked((prev) => (prev.includes(key) ? prev.filter((value) => value !== key) : [...prev, key]));

  async function restore(entries: PickedItem[]) {
    if (entries.length === 0) return;
    try {
      await mut.restore.mutateAsync(entries);
      setLastRestored(entries);
      setPicked([]);
    } catch {
      // the mutation already reported the failure
    }
  }

  async function redo() {
    if (lastRestored.length === 0) return;
    try {
      await mut.redelete.mutateAsync(lastRestored);
      setLastRestored([]);
    } catch {
      // the mutation already reported the failure
    }
  }

  return (
    <section className="paper-card rounded-lg p-4">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded((current) => !current)}
          className="flex min-h-11 min-w-0 flex-1 items-center gap-2 text-right"
        >
          <ChevronDown
            aria-hidden="true"
            className={cn("size-4 shrink-0 text-subtle transition-transform", expanded && "rotate-180")}
          />
          <span className="min-w-0">
            <span className="block font-semibold">تراجع عن الحذف</span>
            <span className="block text-xs text-subtle">
              {isLoading
                ? "جارٍ التحميل…"
                : items.length === 0
                  ? "مفيش حاجة محذوفة ترجعها."
                  : `${items.length} عنصر محذوف تقدر ترجعه`}
            </span>
          </span>
        </button>
        <span className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            aria-label="تراجع عن آخر حذف"
            title="تراجع"
            disabled={!latest || mut.restore.isPending}
            onClick={() => {
              if (!latest) return;
              void restore([{ kind: latest.kind, id: latest.id }]);
            }}
            className="grid size-9 place-items-center rounded-full border border-border text-primary disabled:opacity-40"
          >
            {/* Mirrored for Arabic: undo points the way the eye reads, to the right.
                A plain transform, not the CSS scale property, so old WebViews flip it too. */}
            <Undo2 aria-hidden="true" className="size-4" style={{ transform: "scaleX(-1)" }} />
          </button>
          <button
            type="button"
            aria-label="إعادة آخر استرجاع"
            title="إعادة"
            disabled={lastRestored.length === 0 || mut.redelete.isPending}
            onClick={() => void redo()}
            className="grid size-9 place-items-center rounded-full border border-border text-muted disabled:opacity-40"
          >
            <Redo2 aria-hidden="true" className="size-4" style={{ transform: "scaleX(-1)" }} />
          </button>
        </span>
      </div>

      {expanded ? (
        items.length === 0 ? (
          <p className="mt-3 text-sm text-muted">مفيش حاجة محذوفة ترجعها.</p>
        ) : (
          <>
            <ul className="mt-3 space-y-1.5">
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
                onClick={() => void restore(selected.map((item) => ({ kind: item.kind, id: item.id })))}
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
        )
      ) : null}
    </section>
  );
}
