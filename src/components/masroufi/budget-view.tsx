import { Link } from "@tanstack/react-router";
import { getCategoryUsage } from "@/lib/masroufi/queries";
import { useRef, useState } from "react";
import { ChevronDown, Pencil, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { InlineSelect } from "@/components/ui/inline-select";
import { formatMoney, formatMonthTitle, usagePct, usageTone } from "@/lib/masroufi/format";
import { useMasroufiMutations, useSnapshot } from "@/lib/masroufi/hooks";
import { useMonth } from "@/lib/masroufi/month-store";
import type { Category, CategoryGroup } from "@/lib/masroufi/types";
import { CATEGORY_ICONS, guessCategoryIconKey, isCategoryIconKey, resolveCategoryIcon } from "@/lib/masroufi/category-icons";
import { CategoryBar } from "./category-bar";
import { cn } from "@/lib/utils";


const FILTER_ALL = "all";
const FILTER_OVER = "over";

/**
 * Which main categories are open. It outlives the tab: opening a subcategory's
 * expenses unmounts this view, and coming back has to land on the subcategories
 * he was looking at — not on a list of closed rows.
 */
let rememberedOpenGroups: Record<string, boolean> = {};

export function BudgetView() {
  const { data } = useSnapshot();
  const mut = useMasroufiMutations();
  // A limit he sets now holds from the month he is looking at onward.
  const { year, month } = useMonth();
  const [deleting, setDeleting] = useState<Category | null>(null);
  const [deleteError, setDeleteError] = useState("");
  const [replacementId, setReplacementId] = useState("");
  const [deleteUsage, setDeleteUsage] = useState<{ count: number; total: number } | null>(null);
  const [checkingDelete, setCheckingDelete] = useState(false);
  const deleteRequest = useRef(0);
  async function beginDelete(category: Category) {
    const request = ++deleteRequest.current;
    setDeleting(category); setReplacementId(""); setDeleteUsage(null); setDeleteError(""); setCheckingDelete(true);
    try { const usage = await getCategoryUsage({ data: { id: category.id } }); if (request === deleteRequest.current) setDeleteUsage(usage); }
    catch { if (request === deleteRequest.current) setDeleteError("تعذر التأكد من المصروفات المرتبطة بالفئة. اقفل النافذة وجرّب تاني."); }
    finally { if (request === deleteRequest.current) setCheckingDelete(false); }
  }
  const [filter, setFilter] = useState<string>(FILTER_ALL);
  const [openGroups, setOpenGroupsState] = useState<Record<string, boolean>>(rememberedOpenGroups);
  const setOpenGroups = (update: (previous: Record<string, boolean>) => Record<string, boolean>) => {
    setOpenGroupsState((previous) => {
      const next = update(previous);
      rememberedOpenGroups = next;
      return next;
    });
  };
  const [editing, setEditing] = useState<Partial<Category> | null>(null);
  const [groupForm, setGroupForm] = useState<CategoryGroup | "new" | null>(null);
  const [groupName, setGroupName] = useState("");
  const [groupDelete, setGroupDelete] = useState<CategoryGroup | null>(null);
  const [groupMoveTo, setGroupMoveTo] = useState("");
  const [groupDeleteError, setGroupDeleteError] = useState("");

  if (!data?.household) return null;

  const cap = data.categories.reduce((s, c) => s + c.monthlyLimit, 0);
  const spent = data.expenses.reduce((sum, expense) => sum + expense.amount, 0);
  const groupSummaries = data.groups.map((group) => {
    const categories = data.categories.filter((c) => c.groupId === group.id);
    const limit = categories.reduce((s, c) => s + c.monthlyLimit, 0);
    const actual = categories.reduce((s, c) => s + c.spent, 0);
    return {
      id: group.id,
      group,
      label: group.name,
      limit,
      actual,
      pct: usagePct(actual, limit),
      tone: usageTone(actual, limit),
    };
  });

  // The three groups are the parents; a category row is the child. Children are
  // always shown highest spend first, and «تجاوز الحد» narrows them to the ones
  // past their limit.
  const groups = groupSummaries.map((group) => {
    const children = data.categories
      .filter((c) => c.groupId === group.id)
      .filter((c) => filter !== FILTER_OVER || usageTone(c.spent, c.monthlyLimit) === "over")
      .slice()
      .sort((a, b) => b.spent - a.spent || a.sortOrder - b.sortOrder);
    const total = data.categories.filter((c) => c.groupId === group.id).length;
    const open = openGroups[group.id] ?? (filter === group.id || filter === FILTER_OVER);
    return { ...group, children, total, open };
  });
  const visibleGroups =
    filter === FILTER_ALL
      ? groups
      : filter === FILTER_OVER
        ? groups.filter((group) => group.children.length > 0)
        : groups.filter((group) => group.id === filter);

  return (
    <div className="space-y-5">
      <div className="flex items-start justify-between gap-3">
        <h1 className="text-xl font-semibold">حدود الميزانية</h1>
        <div className="flex shrink-0 flex-wrap justify-end gap-2">
          <Button size="sm" variant="outline" onClick={() => { setGroupName(""); setGroupForm("new"); }}>
            <Plus className="size-4" />
            فئة رئيسية
          </Button>
          <Button size="sm" onClick={() => setEditing({})}>
            <Plus className="size-4" />
            فئة جديدة
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="paper-card rounded-lg p-4">
          <p className="text-xs text-muted">إجمالي السقف الشهري</p>
          <p className="num mt-1 text-2xl font-semibold">{formatMoney(cap)}</p>
        </div>
        <div className="paper-card rounded-lg p-4">
          <p className="text-xs text-muted">إجمالي المصروف الفعلي</p>
          <p className="num mt-1 text-2xl font-semibold">{formatMoney(spent)}</p>
          <p className="mt-1 text-xs text-subtle">{data.categories.length} فئات</p>
        </div>
      </div>

      <div className="flex gap-2 overflow-x-auto pb-1" style={{ touchAction: "pan-x" }}>
        {[
          { id: FILTER_ALL, label: "الكل" },
          ...data.groups.map((group) => ({ id: group.id, label: group.name })),
          { id: FILTER_OVER, label: "تجاوز الحد" },
        ].map((f) => (
          <button
            key={f.id}
            type="button"
            onClick={() => setFilter(f.id)}
            className={cn(
              "h-9 shrink-0 rounded-full px-3 text-sm font-medium",
              filter === f.id ? "bg-primary text-primary-fg" : "bg-surface text-muted shadow-card",
            )}
          >
            {f.label}
          </button>
        ))}
      </div>

      <section className="space-y-3">
        <div>
          <h2 className="font-semibold">الفئات الرئيسية</h2>
          <p className="mt-1 text-sm text-muted">اضغط على أي فئة رئيسية لعرض فئاتها الفرعية، مرتبة من الأعلى مصروفًا.</p>
        </div>
        {visibleGroups.length === 0 ? (
          <p className="paper-card rounded-lg p-8 text-center text-sm text-muted">لا فئات في هذا التبويب.</p>
        ) : (
          <div className="space-y-3">
            {visibleGroups.map((group) => (
              <article key={group.id} data-tone={group.tone} className="paper-card rounded-lg p-4">
                <div className="flex items-start justify-between gap-2">
                  <button
                    type="button"
                    aria-expanded={group.open}
                    aria-controls={`group-${group.id}`}
                    onClick={() => setOpenGroups((previous) => ({ ...previous, [group.id]: !group.open }))}
                    className="flex flex-1 items-start gap-2 text-start"
                  >
                    <ChevronDown
                      aria-hidden="true"
                      className={cn("mt-0.5 size-4 shrink-0 text-muted transition-transform", group.open && "rotate-180")}
                    />
                    <span>
                      <span className="block font-semibold">{group.label}</span>
                      <span className="mt-0.5 block text-xs text-subtle">
                        <span className="num">{group.total}</span> فئة فرعية · <span className="num">{group.pct}%</span>
                      </span>
                    </span>
                  </button>
                  <span className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      aria-label={`تعديل اسم ${group.label}`}
                      onClick={() => { setGroupName(group.label); setGroupForm(group.group); }}
                      className="grid size-8 place-items-center rounded-full text-muted hover:bg-bg-warm"
                    >
                      <Pencil aria-hidden="true" className="size-4" />
                    </button>
                    <button
                      type="button"
                      aria-label={`حذف ${group.label}`}
                      onClick={() => { setGroupDelete(group.group); setGroupMoveTo(""); setGroupDeleteError(""); }}
                      className="grid size-8 place-items-center rounded-full text-danger hover:bg-danger/5"
                    >
                      <Trash2 aria-hidden="true" className="size-4" />
                    </button>
                  </span>
                </div>
                <p className="mt-2 text-xs text-muted">
                  المصروف <span className="num font-semibold text-fg">{formatMoney(group.actual)}</span>
                  <span className="mx-1">من</span>
                  <span className="num font-semibold text-fg">{formatMoney(group.limit)}</span>
                </p>
                <div className="mt-3 h-2 overflow-hidden rounded-full bg-bg-warm">
                  <div
                    className={cn(
                      "h-full rounded-full transition-[width] duration-300",
                      group.tone === "ok" && "bg-primary",
                      group.tone === "warn" && "bg-warn",
                      group.tone === "over" && "bg-danger",
                    )}
                    style={{ width: `${Math.min(100, group.pct)}%` }}
                  />
                </div>
                <div id={`group-${group.id}`} className={cn("mt-4 space-y-3", !group.open && "hidden")}>
                  {group.children.length === 0 ? (
                    <p className="text-sm text-muted">لا فئات في هذه المجموعة.</p>
                  ) : (
                    group.children.map((c) => (
                      <CategoryBar
                        key={c.id}
                        nested
                        category={c}
                        overlay={
                          <Link
                            to="/category/$categoryId"
                            params={{ categoryId: c.id }}
                            aria-label={`مصروفات ${c.name}`}
                            className="absolute inset-0 rounded-lg"
                          />
                        }
                        onEdit={() => setEditing(c)}
                        onDelete={() => void beginDelete(c)}
                      />
                    ))
                  )}
                  <button
                    type="button"
                    onClick={() => setEditing({ groupId: group.id })}
                    className="flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border border-dashed border-border text-sm font-medium text-primary"
                  >
                    <Plus aria-hidden="true" className="size-4" />
                    فئة فرعية في «{group.label}»
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      <section className="paper-card rounded-lg p-4">
        <h2 className="mb-3 font-semibold">تعديل سريع لحد فئة</h2>
        <QuickLimit
          categories={data.categories}
          monthLabel={formatMonthTitle(year, month)}
          onSave={(payload) => mut.saveCat.mutate({ ...payload, year, month })}
          pending={mut.saveCat.isPending || mut.hideCat.isPending}
        />
      </section>

      <Dialog open={Boolean(editing)} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent title={editing?.id ? "تعديل الفئة" : "فئة جديدة"}>
          {editing ? (
            <CategoryForm
              initial={editing.id ? (editing as Category) : undefined}
              initialGroupId={editing.groupId}
              groups={data.groups}
              pending={mut.saveCat.isPending || mut.hideCat.isPending}
              onSubmit={(payload) => {
                mut.saveCat.mutate({ ...payload, year, month });
                setEditing(null);
              }}
              onArchive={
                editing.id
                  ? () => {
                      void beginDelete(editing as Category);
                      setEditing(null);
                    }
                  : undefined
              }
            />
          ) : null}
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(groupForm)}
        onOpenChange={(open) => {
          if (!open && !mut.saveGroup.isPending) setGroupForm(null);
        }}
      >
        <DialogContent title={groupForm === "new" ? "فئة رئيسية جديدة" : "تعديل الفئة الرئيسية"}>
          <form
            className="space-y-3"
            onSubmit={async (event) => {
              event.preventDefault();
              const name = groupName.trim();
              if (!name) return;
              try {
                await mut.saveGroup.mutateAsync({ id: groupForm === "new" ? undefined : groupForm?.id, name });
                setGroupForm(null);
              } catch {
                /* toast from mutation */
              }
            }}
          >
            <div className="space-y-1.5">
              <Label htmlFor="group-name">اسم الفئة الرئيسية</Label>
              <Input id="group-name" value={groupName} onChange={(event) => setGroupName(event.target.value)} required />
            </div>
            <p className="text-xs leading-6 text-muted">
              الفئة الرئيسية بتجمع الفئات الفرعية اللي تحتها. تقدر تغيّر اسمها في أي وقت.
            </p>
            <Button type="submit" className="w-full" disabled={mut.saveGroup.isPending}>
              {mut.saveGroup.isPending ? "جارٍ الحفظ…" : "حفظ"}
            </Button>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(groupDelete)}
        onOpenChange={(open) => {
          if (!open && !mut.removeGroup.isPending) setGroupDelete(null);
        }}
      >
        <DialogContent title="حذف الفئة الرئيسية">
          <p className="text-sm leading-7">حذف «{groupDelete?.name}» من الفئات الرئيسية؟</p>
          {groupDelete && data.categories.some((c) => c.groupId === groupDelete.id) ? (
            <div className="mt-3 space-y-2">
              <p className="text-sm leading-7 text-muted">
                فيها <span className="num font-semibold text-fg">{data.categories.filter((c) => c.groupId === groupDelete.id).length}</span> فئة
                فرعية. اختر فئة رئيسية تنقلها إليها، والمصروفات تروح معاها. مفيش حاجة هتتمسح.
              </p>
              <Label htmlFor="group-move-to">انقل الفئات الفرعية إلى</Label>
              <InlineSelect
                id="group-move-to"
                value={groupMoveTo}
                onChange={setGroupMoveTo}
                disabled={mut.removeGroup.isPending}
                placeholder="اختر الفئة الرئيسية…"
                listClassName="max-h-40"
                options={data.groups
                  .filter((candidate) => candidate.id !== groupDelete.id)
                  .map((candidate) => ({ value: candidate.id, label: candidate.name }))}
              />
            </div>
          ) : (
            <p className="mt-2 text-sm leading-7 text-muted">مفيش فئات فرعية جواها.</p>
          )}
          {groupDeleteError ? (
            <p role="alert" className="mt-3 text-sm text-danger">
              {groupDeleteError}
            </p>
          ) : null}
          <div className="mt-5 grid grid-cols-2 gap-3">
            <Button type="button" variant="outline" disabled={mut.removeGroup.isPending} onClick={() => setGroupDelete(null)}>
              إلغاء
            </Button>
            <Button
              type="button"
              className="bg-danger text-bg"
              disabled={
                mut.removeGroup.isPending ||
                (Boolean(groupDelete) &&
                  data.categories.some((c) => c.groupId === groupDelete?.id) &&
                  !groupMoveTo)
              }
              onClick={async () => {
                if (!groupDelete) return;
                setGroupDeleteError("");
                try {
                  await mut.removeGroup.mutateAsync({ id: groupDelete.id, moveToGroupId: groupMoveTo || undefined });
                  if (filter === groupDelete.id) setFilter(FILTER_ALL);
                  setGroupDelete(null);
                } catch (error) {
                  setGroupDeleteError(error instanceof Error ? error.message : "تعذر حذف الفئة الرئيسية.");
                }
              }}
            >
              {mut.removeGroup.isPending ? "جارٍ الحذف…" : "حذف الفئة الرئيسية"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
      <Dialog open={Boolean(deleting)} onOpenChange={(open) => { if (!open && !mut.hideCat.isPending) setDeleting(null); }}>
        <DialogContent title="أرشفة الفئة؟">
          <p className="text-sm leading-7">أرشفة «{deleting?.name}» وإزالتها من اختيارات المصروفات الجديدة؟</p>
          <p className="mt-2 text-sm leading-7 text-muted">لن تُحذف أي مصروفات. الأرشفة تشمل فئات البيت المشترك، وتزيل سقف الفئة من الميزانية.</p>
          {checkingDelete ? <p role="status" className="mt-3 text-sm">جارٍ فحص المصروفات في كل الشهور…</p> : deleteUsage ? <p className="mt-3 text-sm leading-7">{deleteUsage.count > 0 ? `الفئة مرتبطة بـ ${deleteUsage.count} مصروف بإجمالي ${formatMoney(deleteUsage.total)} في كل الشهور. لو سيبتها من غير نقل، المصروفات تفضل في مكانها في الشهور زي ما هي.` : "مفيش مصروفات مسجلة في الفئة دي."}</p> : null}
          {deleteUsage && deleteUsage.count > 0 ? <div className="mt-4 space-y-2">
            <Label htmlFor="delete-replacement">انقل المصروفات إلى (اختياري)</Label>
            <InlineSelect
              id="delete-replacement"
              value={replacementId}
              onChange={setReplacementId}
              disabled={mut.hideCat.isPending}
              placeholder="سيبة من غير نقل…"
              listClassName="max-h-40"
              options={data.categories
                .filter(category => category.id !== deleting?.id)
                .map(category => ({ value: category.id, label: category.name, hint: category.groupName }))}
            />
            <p className="text-xs leading-6 text-muted">{replacementId ? "أسماء المصروفات ومبالغها وتواريخها هتفضل زي ما هي. هتتغير الفئة في كل الشهور، وتتحسب ضمن نوع الفئة البديلة. مش هننقل سقف الفئة المالي." : "من غير نقل: المصروفات تفضل مربوطة بالفئة المؤرشفة وتظهر في الشهور زي ما هي."}</p>
          </div> : null}
          {deleteError ? <p role="alert" className="mt-3 text-sm text-danger">{deleteError}</p> : null}
          <div className="mt-5 grid grid-cols-2 gap-3">
            <Button type="button" variant="outline" disabled={mut.hideCat.isPending} onClick={() => setDeleting(null)}>إلغاء</Button>
            <Button type="button" className="bg-danger text-bg" disabled={mut.hideCat.isPending || checkingDelete || !deleteUsage} onClick={async () => {
              if (!deleting) return;
              setDeleteError("");
              try { await mut.hideCat.mutateAsync({ id: deleting.id, replacementId: replacementId || undefined }); setDeleting(null); }
              catch (error) { setDeleteError(error instanceof Error ? error.message : "تعذر حذف الفئة. لم نحذف مصروفاتك، جرّب تاني.");
                try { setDeleteUsage(await getCategoryUsage({ data: { id: deleting.id } })); } catch { /* Keep existing error visible. */ }
              }
            }}>{mut.hideCat.isPending
              ? "جارٍ الأرشفة…"
              : deleteUsage?.count && replacementId
                ? "نقل المصروفات وأرشفة الفئة"
                : "أرشفة الفئة"}</Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function QuickLimit({
  categories,
  monthLabel,
  onSave,
  pending,
}: {
  categories: Category[];
  monthLabel: string;
  pending: boolean;
  onSave: (data: { id: string; name: string; groupId: string; monthlyLimit: number; icon?: string | null }) => void;
}) {
  const [id, setId] = useState("");
  const [limit, setLimit] = useState("");
  const selected = categories.find((c) => c.id === id);
  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (!selected) return;
        const monthlyLimit = Number(limit);
        if (!Number.isFinite(monthlyLimit) || monthlyLimit < 0) return;
        onSave({ id: selected.id, name: selected.name, groupId: selected.groupId, monthlyLimit, icon: selected.icon ?? null });
        setLimit("");
      }}
    >
      <div className="space-y-1.5">
        <Label htmlFor="ql-cat">اختر الفئة</Label>
        <InlineSelect
          id="ql-cat"
          value={id}
          onChange={(value) => {
            setId(value);
            const picked = categories.find((c) => c.id === value);
            setLimit(picked ? String(picked.monthlyLimit) : "");
          }}
          options={categories.map((c) => ({
            value: c.id,
            label: c.name,
            hint: formatMoney(c.monthlyLimit),
          }))}
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="ql-limit">الحد الشهري الجديد</Label>
        <Input id="ql-limit" inputMode="decimal" type="number" min="0" step="1" value={limit} onChange={(e) => setLimit(e.target.value)} placeholder="مثال: 3200" />
      </div>
      <Button type="submit" className="w-full" disabled={pending || !id}>
        {`حفظ السقف من ${monthLabel} وطالع`}
      </Button>
    </form>
  );
}

function CategoryForm({
  initial,
  initialGroupId,
  groups,
  pending,
  onSubmit,
  onArchive,
}: {
  initial?: Category;
  initialGroupId?: string;
  groups: CategoryGroup[];
  pending: boolean;
  onSubmit: (data: { id?: string; name: string; groupId: string; monthlyLimit: number; icon?: string | null }) => void;
  onArchive?: () => void;
}) {
  const [name, setName] = useState(initial?.name ?? "");
  const [groupId, setGroupId] = useState(initial?.groupId ?? initialGroupId ?? groups[0]?.id ?? "");
  const [limit, setLimit] = useState(initial ? String(initial.monthlyLimit) : "");
  const [icon, setIcon] = useState<string>(() =>
    initial ? (isCategoryIconKey(initial.icon) ? (initial.icon as string) : guessCategoryIconKey(initial.name)) : "basket",
  );
  const SelectedIcon = CATEGORY_ICONS.find((entry) => entry.key === icon)?.Icon ?? resolveCategoryIcon({ name, icon });
  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        const monthlyLimit = Number(limit);
        if (!name.trim() || !groupId || !Number.isFinite(monthlyLimit) || monthlyLimit < 0) return;
        onSubmit({ id: initial?.id, name: name.trim(), groupId, monthlyLimit, icon });
      }}
    >
      <div className="space-y-1.5">
        <Label htmlFor="cat-name">اسم الفئة</Label>
        <Input id="cat-name" value={name} onChange={(e) => setName(e.target.value)} required />
      </div>
      <div className="space-y-1.5">
        <Label>الأيقونة</Label>
        <div role="group" aria-label="أيقونة الفئة" className="grid grid-cols-6 gap-1">
          {CATEGORY_ICONS.map((entry) => (
            <button
              key={entry.key}
              type="button"
              title={entry.label}
              aria-label={entry.label}
              aria-pressed={entry.key === icon}
              onClick={() => setIcon(entry.key)}
              className={cn(
                "grid size-12 place-items-center justify-self-center rounded-full border",
                entry.key === icon ? "border-primary bg-primary-soft text-primary" : "border-border bg-bg-warm text-muted",
              )}
            >
              <entry.Icon aria-hidden="true" className="size-6" />
            </button>
          ))}
        </div>
        <p className="flex items-center gap-1.5 text-xs text-muted">
          <SelectedIcon aria-hidden="true" className="size-4 text-primary" />
          {CATEGORY_ICONS.find((entry) => entry.key === icon)?.label ?? "أيقونة"}
        </p>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="cat-group">الفئة الرئيسية</Label>
        <InlineSelect
          id="cat-group"
          value={groupId}
          onChange={setGroupId}
          listClassName="max-h-40"
          options={groups.map((group) => ({ value: group.id, label: group.name }))}
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="cat-limit">الحد المالي الشهري</Label>
        <Input id="cat-limit" type="number" min="0" step="1" value={limit} onChange={(e) => setLimit(e.target.value)} required />
      </div>
      <Button type="submit" className="w-full" disabled={pending}>
        حفظ الفئة
      </Button>
      {onArchive ? (
        <Button type="button" variant="outline" className="w-full text-danger" onClick={onArchive}>
          حذف الفئة الفرعية
        </Button>
      ) : null}
    </form>
  );
}
