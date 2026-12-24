import { useEffect } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { isUnauthorized } from "@/lib/utils";
import { useMonth } from "./month-store";
import { cacheResult, readCachedResult } from "./offline";
import {
  addExpense,
  addHomeRequest,
  archiveCategory,
  archiveCategoryGroup,
  createHousehold,
  deleteExpense,
  getMonthSnapshot,
  getJoinRequestDetail,
  listDeletions,
  restoreDeletion,
  redeleteDeletion,
  getCategoryDetail,
  getExpenseRange,
  getGroupTrend,
  leaveHousehold,
  moveExpense,
  lookupJoinCode,
  requestJoinHousehold,
  resolveJoinRequest,
  saveCategoryGroup,
  saveReflection,
  setActiveMember,
  toggleHomeRequest,
  deleteHomeRequest,
  dismissDeletions,
  updateExpense,
  updateHousehold,
  upsertCategory,
  listRecurring,
  saveRecurring,
  archiveRecurring,
  recordRecurring,
} from "./queries";
import type { CategoryDetail, DeletionKind } from "./queries";
import type { Expense, MonthSnapshot } from "./types";
import {
  cacheSnapshot,
  dequeueExpense,
  enqueueExpense,
  enqueueUpdate,
  enqueueDelete,
  isNetworkError,
  queuedAsExpense,
  pendingExpenses,
  markQueuedFailed,
  retryQueued,
  readSnapshotCache,
  withQueued,
} from "./offline";

function fail(error: unknown, fallback: string) {
  if (isUnauthorized(error)) {
    toast.error("انتهت الجلسة — سجّل الدخول مرة أخرى");
    return;
  }
  const message = error instanceof Error ? error.message : fallback;
  toast.error(message);
}

/**
 * A server answer that survives the network. The copy on the phone is passed as
 * initial data, not as a placeholder: React Query throws a placeholder away when
 * the refresh fails, which is the one moment the copy matters.
 */
function useCachedQuery<T>(key: string, queryFn: () => Promise<T>, options: { refetchOnWindowFocus?: boolean } = {}) {
  const cached = readCachedResult<T>(key);
  return useQuery({
    queryKey: [key],
    queryFn: async () => {
      const data = await queryFn();
      cacheResult(key, data);
      return data;
    },
    initialData: cached?.data,
    initialDataUpdatedAt: cached?.at ?? 0,
    // With no network there is nothing to wait for: fail at once so the screen can
    // say it needs the network instead of spinning through retries.
    retry: (count: number, error: unknown) =>
      typeof navigator === "undefined" || navigator.onLine !== false ? !isUnauthorized(error) && count < 2 : false,
    ...options,
  });
}

export function useSnapshot({ enabled = true }: { enabled?: boolean } = {}) {
  const { year, month } = useMonth();
  const cached = readSnapshotCache(year, month);
  return useQuery({
    enabled,
    queryKey: ["snapshot", year, month],
    queryFn: async () => {
      const data = await getMonthSnapshot({ data: { year, month } });
      // Keep the month on the phone, so a dead network still opens it. The stored copy
      // is the server's own answer; what he saved on the phone is added on the way out.
      cacheSnapshot(year, month, data);
      // Anything still waiting — or refused and waiting for him to look at it — keeps
      // its row on every load, not just on the first one.
      return withQueued(year, month, data);
    },
    // The copy on the phone is the starting point, not a placeholder: React Query
    // drops a placeholder as soon as a fetch fails, which is exactly the case this
    // exists for. As initial data it stays on screen with no network, marked with
    // its age by the offline strip.
    initialData: cached ? withQueued(year, month, cached.data) : undefined,
    initialDataUpdatedAt: cached?.at ?? 0,
    refetchInterval: 45000,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: true,
    retry: (count, error) => !isUnauthorized(error) && count < 2,
  });
}

/** The time the copy on this phone was last written, or null if there is none. */
export function cachedSnapshotAt(year: number, month: number): number | null {
  return readSnapshotCache(year, month)?.at ?? null;
}

/**
 * Sends what was saved while the network was gone, once, as soon as it is back.
 * Runs on the online event, when the app comes back to the front, and on load.
 */
export function useOfflineSync() {
  const qc = useQueryClient();
  useEffect(() => {
    let flushing = false;
    const flush = async () => {
      if (flushing || !navigator.onLine) return;
      const items = pendingExpenses();
      if (!items.length) return;
      flushing = true;
      let synced = 0;
      let refused = 0;
      for (const item of items) {
        try {
          if (item.kind === "update" && item.targetId) {
            await updateExpense({
              data: {
                id: item.targetId,
                description: item.description,
                amount: item.amount,
                categoryId: item.categoryId,
              },
            });
          } else if (item.kind === "delete" && item.targetId) {
            await deleteExpense({ data: { id: item.targetId } });
          } else {
            await addExpense({
              data: {
                description: item.description,
                amount: item.amount,
                categoryId: item.categoryId,
                occurredAt: item.occurredAt,
                accountingYear: item.accountingYear,
                accountingMonth: item.accountingMonth,
              },
            });
          }
          dequeueExpense(item.id);
          synced += 1;
        } catch (error) {
          // No network or an expired session: leave it waiting, the next try sends it.
          if (isNetworkError(error) || isUnauthorized(error)) break;
          // The server refused it. It stays on the phone, marked on its row, and he is
          // told — an expense he entered never disappears without a word.
          const reason = error instanceof Error ? error.message : "تعذر حفظ المصروف";
          markQueuedFailed(item.id, reason);
          refused += 1;
          toast.error(`مصروف «${item.description}» مش اتحفظ`, {
            description: "السيرفر رفضه. لسه محفوظ على الجهاز ومعلّم «محتاج مراجعة».",
            duration: 10000,
            action: { label: "جرّب تاني", onClick: () => retryQueued(item.id) },
          });
        }
      }
      flushing = false;
      // The rows carry the state they were built with, so a refusal has to redraw them.
      if (refused > 0) void qc.invalidateQueries({ queryKey: ["snapshot"] });
      if (synced > 0) {
        toast.success(synced === 1 ? "اتزامن المصروف" : `اتزامن ${synced} مصروفات`);
        void qc.invalidateQueries({ queryKey: ["snapshot"] });
      }
    };
    window.addEventListener("online", flush);
    document.addEventListener("visibilitychange", flush);
    void flush();
    return () => {
      window.removeEventListener("online", flush);
      document.removeEventListener("visibilitychange", flush);
    };
  }, [qc]);
}

/** The month's recurring bills and whether each one is already recorded. */
export function useRecurring(year: number, month: number, enabled = true) {
  const key = `recurring-${year}-${month}`;
  const cached = enabled ? readCachedResult<Awaited<ReturnType<typeof listRecurring>>>(key) : null;
  return useQuery({
    enabled,
    queryKey: ["recurring", year, month],
    queryFn: async () => {
      const data = await listRecurring({ data: { year, month } });
      cacheResult(key, data);
      return data;
    },
    initialData: cached?.data,
    initialDataUpdatedAt: cached?.at ?? 0,
    retry: (count, error) =>
      typeof navigator === "undefined" || navigator.onLine !== false ? !isUnauthorized(error) && count < 2 : false,
  });
}

/**
 * A phone with the radio off never gets a quick failure: the request simply hangs, so
 * a mutation that waits for an error before it queues would sit there forever. Asking
 * the browser first makes the offline path immediate and predictable.
 */
function refuseWhenOffline(): void {
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    throw new TypeError("Failed to fetch");
  }
}

export function useMasroufiMutations() {
  const qc = useQueryClient();
  const { year, month } = useMonth();
  const invalidate = () => {
    void qc.invalidateQueries({ queryKey: ["snapshot"] });
    // A category page keeps its own list and its own spend total. Without this a
    // delete made there left the row and the card exactly as they were until the
    // screen was opened again.
    void qc.invalidateQueries({ queryKey: ["category-detail"] });
    // The undo list is its own query. Without this it only refreshed on window
    // focus, which a phone app never fires, so a fresh deletion looked missing.
    void qc.invalidateQueries({ queryKey: ["deletions"] });
    // The analytics chart keeps its own answer for a minute. Without this, an
    // expense added now left the chart and the ring reading zero until that
    // minute ran out, which reads as a broken page.
    void qc.invalidateQueries({ predicate: (query) => String(query.queryKey[0]).startsWith("group-trend") });
  };

  /**
   * Takes an expense out of the caches the screens are reading right now, so the
   * row, the spend total, the bar and the over-limit badge all move on the same
   * frame instead of waiting for a reload. The previous copies come back if the
   * server refuses the delete.
   */
  const dropFromCaches = async (id: string) => {
    const snapshotKey = ["snapshot", year, month];
    await qc.cancelQueries({ queryKey: ["snapshot"] });
    await qc.cancelQueries({ queryKey: ["category-detail"] });
    const snapshot = qc.getQueryData<MonthSnapshot>(snapshotKey);
    const details = qc.getQueryCache().findAll({ queryKey: ["category-detail"] }).map((query) => ({
      key: query.queryKey,
      data: query.state.data as CategoryDetail | undefined,
    }));
    if (snapshot) {
      const gone = snapshot.expenses.find((expense) => expense.id === id);
      qc.setQueryData<MonthSnapshot>(snapshotKey, {
        ...snapshot,
        expenses: snapshot.expenses.filter((expense) => expense.id !== id),
        categories: gone
          ? snapshot.categories.map((category) =>
              category.id === gone.categoryId
                ? { ...category, spent: Math.max(0, category.spent - gone.amount) }
                : category,
            )
          : snapshot.categories,
      });
    }
    for (const detail of details) {
      if (!detail.data) continue;
      const gone = detail.data.expenses.find((expense) => expense.id === id);
      qc.setQueryData<CategoryDetail>(detail.key, {
        ...detail.data,
        expenses: detail.data.expenses.filter((expense) => expense.id !== id),
        spent: gone ? Math.max(0, detail.data.spent - gone.amount) : detail.data.spent,
      });
    }
    return { snapshotKey, snapshot, details };
  };

  const add = useMutation({
    networkMode: "always",
    mutationFn: (data: {
      description: string;
      amount: number;
      categoryId: string;
      accountingYear: number;
      accountingMonth: number;
    }) => {
      refuseWhenOffline();
      return addExpense({ data });
    },
    onSuccess: () => {
      toast.success("تم حفظ المصروف");
      void invalidate();
    },
    onError: (error, data) => {
      if (!isNetworkError(error)) {
        fail(error, "تعذر حفظ المصروف");
        return;
      }
      // The phone keeps it and sends it the moment the network is back.
      const snapshot = qc.getQueryData<MonthSnapshot>(["snapshot", year, month]);
      const category = snapshot?.categories.find((item) => item.id === data.categoryId);
      const queued = enqueueExpense({
        description: data.description,
        amount: data.amount,
        categoryId: data.categoryId,
        categoryName: category?.name ?? "",
        categoryGroupName: category?.groupName ?? "",
        occurredAt: new Date().toISOString(),
        accountingYear: data.accountingYear,
        accountingMonth: data.accountingMonth,
      });
      if (!queued) {
        fail(error, "تعذر حفظ المصروف");
        return;
      }
      if (snapshot) {
        const row = queuedAsExpense(queued, snapshot.me?.memberId ?? "", snapshot.me?.name ?? "");
        qc.setQueryData<MonthSnapshot>(["snapshot", year, month], {
          ...snapshot,
          expenses: [row, ...snapshot.expenses],
          categories: snapshot.categories.map((item) =>
            item.id === data.categoryId ? { ...item, spent: item.spent + data.amount } : item,
          ),
        });
      }
      toast.success("مفيش نت — المصروف محفوظ وهيتزامن أول ما النت يرجع");
    },
  });

  const move = useMutation({
    mutationFn: (data: { id: string; direction: "previous" | "next" }) => moveExpense({ data }),
    onSuccess: () => {
      toast.success("تم نقل المصروف مع الاحتفاظ بتاريخ تسجيله");
      void invalidate();
      // The date decides which month a row belongs to, so every range list is stale.
      void qc.invalidateQueries({ queryKey: ["expense-range"] });
    },
    onError: (e) => fail(e, "تعذر نقل المصروف"),
  });

  const update = useMutation({
    networkMode: "always",
    mutationFn: (data: {
      id: string;
      description: string;
      amount: number;
      categoryId: string;
    }) => {
      refuseWhenOffline();
      return updateExpense({ data });
    },
    /**
     * The edited row is written into every list that is on screen right now, on the
     * same frame as the tap, before the server answers. Waiting for the refetch left
     * the row reading its old amount until the screen was opened again.
     */
    onMutate: async (data) => {
      await qc.cancelQueries({ queryKey: ["snapshot"] });
      await qc.cancelQueries({ queryKey: ["expense-range"] });
      const snapshotKey = ["snapshot", year, month];
      const snapshot = qc.getQueryData<MonthSnapshot>(snapshotKey);
      const ranges = qc.getQueryCache().findAll({ queryKey: ["expense-range"] }).map((query) => ({
        key: query.queryKey,
        data: query.state.data as Expense[] | undefined,
      }));
      const previous = snapshot?.expenses.find((expense) => expense.id === data.id);
      const target = snapshot?.categories.find((category) => category.id === data.categoryId);
      if (snapshot) {
        const oldAmount = previous?.amount ?? data.amount;
        const sameCategory = previous?.categoryId === data.categoryId;
        qc.setQueryData<MonthSnapshot>(snapshotKey, {
          ...snapshot,
          expenses: snapshot.expenses.map((expense) =>
            expense.id === data.id
              ? {
                  ...expense,
                  description: data.description,
                  amount: data.amount,
                  categoryId: data.categoryId,
                  categoryName: target?.name ?? expense.categoryName,
                  categoryGroupName: target?.groupName ?? expense.categoryGroupName,
                }
              : expense,
          ),
          categories: snapshot.categories.map((category) => {
            if (sameCategory) {
              return category.id === data.categoryId
                ? { ...category, spent: Math.max(0, category.spent - oldAmount + data.amount) }
                : category;
            }
            if (category.id === data.categoryId) return { ...category, spent: category.spent + data.amount };
            if (previous && category.id === previous.categoryId)
              return { ...category, spent: Math.max(0, category.spent - oldAmount) };
            return category;
          }),
        });
      }
      for (const range of ranges) {
        if (!range.data) continue;
        qc.setQueryData<Expense[]>(
          range.key,
          range.data.map((expense) =>
            expense.id === data.id
              ? {
                  ...expense,
                  description: data.description,
                  amount: data.amount,
                  categoryId: data.categoryId,
                  categoryName: target?.name ?? expense.categoryName,
                  categoryGroupName: target?.groupName ?? expense.categoryGroupName,
                }
              : expense,
          ),
        );
      }
      return { snapshot, snapshotKey, ranges };
    },
    onSuccess: () => {
      toast.success("تم تعديل المصروف");
      void invalidate();
      // Every list that shows an expense keeps its own answer; an edit has to reach
      // all of them, not just the month snapshot.
      void qc.invalidateQueries({ queryKey: ["category-detail"] });
      void qc.invalidateQueries({ queryKey: ["expense-range"] });
    },
    onError: (e, data, context) => {
      if (isNetworkError(e)) {
        // No network: the edit stays on the phone, keeps the values already on screen,
        // and goes out with the rest of the queue when the connection returns.
        const snapshot = context?.snapshot;
        const category = snapshot?.categories.find((item) => item.id === data.categoryId);
        const previous = snapshot?.expenses.find((expense) => expense.id === data.id);
        const queued = enqueueUpdate({
          targetId: data.id,
          description: data.description,
          amount: data.amount,
          categoryId: data.categoryId,
          categoryName: category?.name ?? previous?.categoryName ?? "",
          categoryGroupName: category?.groupName ?? previous?.categoryGroupName ?? "",
          occurredAt: previous?.occurredAt ?? new Date().toISOString(),
          accountingYear: year,
          accountingMonth: month,
        });
        if (queued) {
          toast.success("مفيش نت — التعديل مستني يتزامن أول ما النت يرجع");
          return;
        }
      }
      if (context?.snapshot) qc.setQueryData(context.snapshotKey, context.snapshot);
      for (const range of context?.ranges ?? []) {
        if (range.data) qc.setQueryData(range.key, range.data);
      }
      fail(e, "تعذر التعديل");
    },
  });

  /**
   * «نقل إلى فئة»: the row changes category immediately, and the two categories'
   * spend totals move with it. If the server refuses, the previous snapshot comes
   * back untouched and he sees the error instead of a lie.
   */
  const moveToCategory = useMutation({
    mutationFn: (data: { id: string; description: string; amount: number; categoryId: string }) =>
      updateExpense({
        data: { id: data.id, description: data.description, amount: data.amount, categoryId: data.categoryId },
      }),
    onMutate: async (data) => {
      const key = ["snapshot", year, month];
      await qc.cancelQueries({ queryKey: key });
      await qc.cancelQueries({ queryKey: ["expense-range"] });
      const previous = qc.getQueryData<MonthSnapshot>(key);
      const target = previous?.categories.find((category) => category.id === data.categoryId);
      const source = previous?.expenses.find((expense) => expense.id === data.id);
      // The search screen reads its own range list, not the month snapshot. Without
      // this the row kept its old category there until he left the screen and came
      // back, which is exactly what he reported.
      const ranges = qc.getQueryCache().findAll({ queryKey: ["expense-range"] }).map((query) => ({
        key: query.queryKey,
        data: query.state.data as Expense[] | undefined,
      }));
      if (target) {
        for (const range of ranges) {
          if (!range.data) continue;
          qc.setQueryData<Expense[]>(
            range.key,
            range.data.map((expense) =>
              expense.id === data.id
                ? {
                    ...expense,
                    categoryId: target.id,
                    categoryName: target.name,
                    categoryGroupName: target.groupName,
                  }
                : expense,
            ),
          );
        }
      }
      if (previous && target) {
        qc.setQueryData<MonthSnapshot>(key, {
          ...previous,
          expenses: previous.expenses.map((expense) =>
            expense.id === data.id
              ? {
                  ...expense,
                  categoryId: target.id,
                  categoryName: target.name,
                  categoryGroupName: target.groupName,
                }
              : expense,
          ),
          categories: previous.categories.map((category) => {
            if (category.id === target.id) return { ...category, spent: category.spent + data.amount };
            if (source && category.id === source.categoryId)
              return { ...category, spent: Math.max(0, category.spent - data.amount) };
            return category;
          }),
        });
      }
      return { previous, key, ranges };
    },
    onError: (error, _data, context) => {
      if (context?.previous) qc.setQueryData(context.key, context.previous);
      for (const range of context?.ranges ?? []) {
        if (range.data) qc.setQueryData(range.key, range.data);
      }
      fail(error, "تعذر نقل المصروف");
    },
    onSuccess: (_result, data) => {
      const target = qc
        .getQueryData<MonthSnapshot>(["snapshot", year, month])
        ?.categories.find((category) => category.id === data.categoryId);
      toast.success(target ? `تم نقل المصروف إلى «${target.name}»` : "تم نقل المصروف");
    },
    onSettled: () => {
      void invalidate();
      void qc.invalidateQueries({ queryKey: ["category-detail"] });
      void qc.invalidateQueries({ queryKey: ["expense-range"] });
      void qc.invalidateQueries({ predicate: (query) => String(query.queryKey[0]).startsWith("group-trend") });
    },
  });

  const remove = useMutation({
    networkMode: "always",
    mutationFn: (id: string) => {
      refuseWhenOffline();
      return deleteExpense({ data: { id } });
    },
    onMutate: (id) => dropFromCaches(id),
    onSuccess: (_result, id) => {
      // Deleting an expense is ordinary work, so it goes straight through and the
      // way back is the toast itself, not a dialog in front of it.
      toast.success("حُذف المصروف", {
        duration: 6000,
        action: { label: "تراجع", onClick: () => restore.mutate([{ kind: "expense", id }]) },
      });
      void invalidate();
    },
    onError: (e, id, context) => {
      if (isNetworkError(e)) {
        // The row is already off the screen; it goes off the server with the queue.
        const snapshot = context?.snapshot;
        const row = snapshot?.expenses.find((expense) => expense.id === id);
        const queued = enqueueDelete({
          id,
          description: row?.description ?? "",
          amount: row?.amount ?? 0,
          categoryId: row?.categoryId ?? "",
          categoryName: row?.categoryName ?? "",
          categoryGroupName: row?.categoryGroupName ?? "",
          occurredAt: row?.occurredAt ?? new Date().toISOString(),
          accountingYear: year,
          accountingMonth: month,
        });
        if (queued) {
          toast.success("مفيش نت — الحذف مستني يتزامن أول ما النت يرجع");
          return;
        }
      }
      if (context?.snapshot) qc.setQueryData(context.snapshotKey, context.snapshot);
      for (const detail of context?.details ?? []) qc.setQueryData(detail.key, detail.data);
      fail(e, "تعذر الحذف");
    },
  });

  const saveCat = useMutation({
    mutationFn: (data: {
      id?: string;
      name: string;
      groupId: string;
      monthlyLimit: number;
      icon?: string | null;
      year?: number;
      month?: number;
    }) => upsertCategory({ data }),
    onSuccess: () => {
      toast.success("تم حفظ الفئة");
      void invalidate();
    },
    onError: (e) => fail(e, "تعذر حفظ الفئة"),
  });

  const saveGroup = useMutation({
    mutationFn: (data: { id?: string; name: string }) => saveCategoryGroup({ data }),
    onSuccess: () => {
      toast.success("تم حفظ الفئة الرئيسية");
      void invalidate();
    },
    onError: (e) => fail(e, "تعذر حفظ الفئة الرئيسية"),
  });

  const removeGroup = useMutation({
    mutationFn: (data: { id: string; moveToGroupId?: string }) => archiveCategoryGroup({ data }),
    onSuccess: (result) => {
      toast.success(result.moved > 0 ? "تم نقل الفئات الفرعية وحذف الفئة الرئيسية" : "تم حذف الفئة الرئيسية");
      void invalidate();
    },
    onError: (e) => fail(e, "تعذر حذف الفئة الرئيسية"),
  });

  const hideCat = useMutation({
    mutationFn: (data: { id: string; replacementId?: string }) => archiveCategory({ data }),
    onSuccess: () => {
      toast.success("أُزيلت الفئة من القائمة");
      void invalidate();
    },
    onError: (e) => fail(e, "تعذر حذف الفئة"),
  });

  const household = useMutation({
    mutationFn: (data: {
      monthlyIncome: number;
      savingsGoal: number;
      members: { id: string; name: string }[];
      year?: number;
      month?: number;
    }) => updateHousehold({ data }),
    onSuccess: () => {
      toast.success("تم حفظ إعدادات البيت");
      void invalidate();
    },
    onError: (e) => fail(e, "تعذر الحفظ"),
  });

  const member = useMutation({
    mutationFn: (memberId: string) => setActiveMember({ data: { memberId } }),
    onSuccess: () => {
      toast.success("تم تثبيت المستخدم الحالي");
      void invalidate();
    },
    onError: (e) => fail(e, "تعذر التبديل"),
  });

  const homeRequestAdd = useMutation({
    mutationFn: (data: { title: string; quantity: string }) => addHomeRequest({ data }),
    onSuccess: () => {
      toast.success("تمت إضافة الطلب");
      void invalidate();
    },
    onError: (e) => fail(e, "تعذر إضافة الطلب"),
  });

  const homeRequestToggle = useMutation({
    mutationFn: (data: { id: string; completed: boolean }) => toggleHomeRequest({ data }),
    onSuccess: () => {
      void invalidate();
    },
    onError: (e) => fail(e, "تعذر تحديث الطلب"),
  });

  const homeRequestRemove = useMutation({
    mutationFn: (id: string) => deleteHomeRequest({ data: { id } }),
    onSuccess: (_result, id) => {
      toast.success("تم حذف الطلب", {
        duration: 6000,
        action: { label: "تراجع", onClick: () => restore.mutate([{ kind: "request", id }]) },
      });
      void invalidate();
    },
    onError: (e) => fail(e, "تعذر حذف الطلب"),
  });

  const reflection = useMutation({
    mutationFn: (data: { year: number; month: number; note: string }) =>
      saveReflection({ data }),
    onSuccess: () => {
      toast.success("حُفظ التأمل الشهري");
      void invalidate();
    },
    onError: (e) => fail(e, "تعذر حفظ التأمل"),
  });

  const create = useMutation({
    mutationFn: (data: {
      selfName: string;
      partnerName: string;
      monthlyIncome: number;
      savingsGoal: number;
      selfGender?: "male" | "female" | null;
      partnerGender?: "male" | "female" | null;
    }) => createHousehold({ data }),
    onSuccess: () => {
      void invalidate();
    },
    onError: (e) => fail(e, "تعذر إنشاء البيت"),
  });

  const join = useMutation({
    mutationFn: (data: { code: string; memberId: string; requesterName: string }) => requestJoinHousehold({ data }),
    onSuccess: () => {
      toast.success("تم إرسال طلب الانضمام إلى صاحب البيت");
      void invalidate();
    },
    onError: (e) => fail(e, "تعذر إرسال طلب الانضمام"),
  });

  const leave = useMutation({
    mutationFn: () => leaveHousehold(),
    onSuccess: () => {
      toast.success("تمت مغادرة الأسرة");
      void invalidate();
    },
    onError: (e) => fail(e, "تعذر مغادرة الأسرة"),
  });

  const restore = useMutation({
    mutationFn: (items: { kind: "expense" | "category" | "group" | "request"; id: string }[]) =>
      restoreDeletion({ data: { items } }),
    onSuccess: (result) => {
      toast.success(result.restored === 1 ? "تم الاسترجاع" : `تم استرجاع ${result.restored} عناصر`);
      qc.invalidateQueries({ queryKey: ["deletions"] });
      void invalidate();
    },
    onError: (e) => fail(e, "تعذر الاسترجاع. جرّب تاني."),
  });

  const dismiss = useMutation({
    mutationFn: (items: { kind: DeletionKind; id: string }[]) => dismissDeletions({ data: { items } }),
    onSuccess: (_data, items) => {
      toast.success(items.length === 1 ? "اتشال من قائمة التراجع" : `اتشال ${items.length} عناصر من قائمة التراجع`);
      void invalidate();
    },
    onError: (e) => fail(e, "تعذر الحذف من قائمة التراجع"),
  });

  const redelete = useMutation({
    mutationFn: (items: { kind: "expense" | "category" | "group" | "request"; id: string }[]) =>
      redeleteDeletion({ data: { items } }),
    onSuccess: (result) => {
      toast.success(result.removed === 1 ? "تم الحذف تاني" : `تم حذف ${result.removed} عناصر`);
      qc.invalidateQueries({ queryKey: ["deletions"] });
      void invalidate();
    },
    onError: (e) => fail(e, "تعذر الحذف. جرّب تاني."),
  });

  const joinResolve = useMutation({
    mutationFn: (data: { id: string; decision: "erase" | "keep" | "reject" }) => resolveJoinRequest({ data }),
    onSuccess: (result) => {
      toast.success(result.status === "rejected" ? "تم رفض الطلب" : "تم قبول الطلب");
      void invalidate();
    },
    onError: (e) => fail(e, "تعذر معالجة طلب الانضمام"),
  });

  const saveBill = useMutation({
    mutationFn: (data: {
      id?: string;
      title: string;
      amount: number;
      categoryId: string;
      dayOfMonth: number;
    }) => saveRecurring({ data }),
    onSuccess: () => {
      toast.success("تم حفظ المصروف المتكرر");
      void qc.invalidateQueries({ queryKey: ["recurring"] });
    },
    onError: (e) => fail(e, "تعذر حفظ المصروف المتكرر"),
  });

  const removeBill = useMutation({
    mutationFn: (id: string) => archiveRecurring({ data: { id } }),
    onSuccess: () => {
      toast.success("أُزيل المصروف المتكرر");
      void qc.invalidateQueries({ queryKey: ["recurring"] });
    },
    onError: (e) => fail(e, "تعذر إزالة المصروف المتكرر"),
  });

  const recordBills = useMutation({
    mutationFn: (ids: string[]) => recordRecurring({ data: { ids, year, month } }),
    onSuccess: (result) => {
      toast.success(result.created === 1 ? "اتسجل المصروف" : `اتسجل ${result.created} مصروفات`);
      void qc.invalidateQueries({ queryKey: ["recurring"] });
      void invalidate();
    },
    onError: (e) => fail(e, "تعذر تسجيل المصروف"),
  });

  return {
    add,
    move,
    update,
    moveToCategory,
    remove,
    saveCat,
    hideCat,
    saveBill,
    removeBill,
    recordBills,
    saveGroup,
    removeGroup,
    household,
    member,
    reflection,
    homeRequestAdd,
    homeRequestToggle,
    homeRequestRemove,
    create,
    join,
    leave,
    joinResolve,
    restore,
    redelete,
    dismiss,
    invalidate,
  };
}

export function useCategoryDetail(id: string) {
  const { year, month } = useMonth();
  const key = `category-detail-${id}-${year}-${month}`;
  const cached = readCachedResult<Awaited<ReturnType<typeof getCategoryDetail>>>(key);
  return useQuery({
    queryKey: ["category-detail", id, year, month],
    queryFn: async () => {
      const data = await getCategoryDetail({ data: { id, year, month } });
      cacheResult(key, data);
      return data;
    },
    initialData: cached?.data,
    initialDataUpdatedAt: cached?.at ?? 0,
    refetchOnWindowFocus: true,
  });
}

/** The three lines of the analysis tab: one point per month, zero where nothing was spent. */
export function useGroupTrend(months = 6) {
  return useCachedQuery(`group-trend-${months}`, () => getGroupTrend({ data: { months } }), {
    refetchOnWindowFocus: true,
  });
}

/**
 * The expenses of the chosen month and the months before it, for the search
 * range. Only fetched while the search is open; the last answer stays on
 * screen while a wider range loads, so the list never blinks empty.
 */
export function useExpenseRange(year: number, month: number, months: number, enabled = true) {
  return useQuery({
    queryKey: ["expense-range", year, month, months],
    queryFn: () => getExpenseRange({ data: { year, month, months } }),
    enabled,
    placeholderData: (previous) => previous,
  });
}

export function useDeletions(enabled = true) {
  return useQuery({
    queryKey: ["deletions"],
    queryFn: () => listDeletions(),
    enabled,
    refetchOnWindowFocus: true,
  });
}

export function useJoinRequestDetail(id: string | null, enabled = true) {
  return useQuery({
    queryKey: ["join-request-detail", id],
    queryFn: () => getJoinRequestDetail({ data: { id: id! } }),
    enabled: Boolean(id) && enabled,
  });
}

export function useJoinLookup(code: string) {
  const trimmed = code.trim();
  return useQuery({
    queryKey: ["join", trimmed],
    queryFn: () => lookupJoinCode({ data: { code: trimmed } }),
    // The screen asks about the code on every keystroke; only a complete code is worth a request.
    enabled: trimmed.length === 6,
  });
}
