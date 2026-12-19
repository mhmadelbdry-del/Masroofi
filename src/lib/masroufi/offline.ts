import type { Expense, MonthSnapshot } from "./types";

const SNAPSHOT_PREFIX = "masroofi-snapshot-";
const QUEUE_KEY = "masroofi-expense-queue";

type CachedSnapshot = { at: number; data: MonthSnapshot };

/** Keeps the month he is looking at on the phone, so a dead network still shows it. */
export function cacheSnapshot(year: number, month: number, data: MonthSnapshot): void {
  try {
    window.localStorage.setItem(`${SNAPSHOT_PREFIX}${year}-${month}`, JSON.stringify({ at: Date.now(), data }));
  } catch {
    // A full or private storage only costs the offline view, never the app.
  }
}

export function readSnapshotCache(year: number, month: number): CachedSnapshot | null {
  try {
    const raw = window.localStorage.getItem(`${SNAPSHOT_PREFIX}${year}-${month}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedSnapshot;
    return parsed?.data ? parsed : null;
  } catch {
    return null;
  }
}

const RESULT_PREFIX = "masroofi-result-";

/**
 * The last answer the server gave for a screen, kept on the phone. Not every
 * screen fits in the month snapshot — the analysis tab's six months, the budget's
 * recurring bills, a category's own list — and each of those used to go blank the
 * moment the network did.
 */
export function cacheResult(key: string, data: unknown): void {
  try {
    window.localStorage.setItem(`${RESULT_PREFIX}${key}`, JSON.stringify({ at: Date.now(), data }));
  } catch {
    // Storage full or blocked: the screen still works, it just needs the network.
  }
}

export function readCachedResult<T>(key: string): { at: number; data: T } | null {
  try {
    const raw = window.localStorage.getItem(`${RESULT_PREFIX}${key}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { at?: number; data?: T };
    if (!parsed || parsed.data === undefined) return null;
    return { at: typeof parsed.at === "number" ? parsed.at : 0, data: parsed.data };
  } catch {
    return null;
  }
}

export type QueuedExpense = {
  /** Local id; the server's row gets its own when the queue drains. */
  id: string;
  description: string;
  amount: number;
  categoryId: string;
  categoryName: string;
  categoryGroupName: string;
  occurredAt: string;
  accountingYear: number;
  accountingMonth: number;
  queuedAt: number;
};

function readQueue(): QueuedExpense[] {
  try {
    const raw = window.localStorage.getItem(QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as QueuedExpense[]) : [];
  } catch {
    return [];
  }
}

function writeQueue(items: QueuedExpense[]): void {
  try {
    window.localStorage.setItem(QUEUE_KEY, JSON.stringify(items));
  } catch {
    // Nothing to do: the expense is already on screen, it just will not survive a reload.
  }
}

export function queuedExpenses(): QueuedExpense[] {
  return readQueue();
}

export function enqueueExpense(item: Omit<QueuedExpense, "id" | "queuedAt">): QueuedExpense {
  const queued: QueuedExpense = { ...item, id: `pending-${crypto.randomUUID()}`, queuedAt: Date.now() };
  writeQueue([...readQueue(), queued]);
  return queued;
}

export function dequeueExpense(id: string): void {
  writeQueue(readQueue().filter((item) => item.id !== id));
}

/** True when the request never reached the server, rather than being refused by it. */
export function isNetworkError(error: unknown): boolean {
  if (typeof navigator !== "undefined" && !navigator.onLine) return true;
  if (error instanceof TypeError) return true;
  const message = error instanceof Error ? error.message : String(error ?? "");
  return /failed to fetch|network|load failed|offline|fetch failed/i.test(message);
}

/** A cached month plus whatever is still waiting in the queue for it. */
export function withQueued(year: number, month: number, data: MonthSnapshot): MonthSnapshot {
  const waiting = readQueue().filter(
    (item) => item.accountingYear === year && item.accountingMonth === month,
  );
  if (!waiting.length) return data;
  const memberId = data.me?.memberId ?? "";
  const memberName = data.me?.name ?? "";
  const rows = waiting.map((item) => queuedAsExpense(item, memberId, memberName));
  return {
    ...data,
    expenses: [...rows, ...data.expenses.filter((expense) => !expense.id.startsWith("pending-"))],
    categories: data.categories.map((category) => {
      const extra = waiting
        .filter((item) => item.categoryId === category.id)
        .reduce((sum, item) => sum + item.amount, 0);
      return extra ? { ...category, spent: category.spent + extra } : category;
    }),
  };
}

/** A queued expense as the row the screens render, marked so it reads as waiting. */
export function queuedAsExpense(item: QueuedExpense, memberId: string, memberName: string): Expense {
  return {
    id: item.id,
    categoryId: item.categoryId,
    categoryName: item.categoryName,
    categoryGroupName: item.categoryGroupName,
    description: item.description,
    amount: item.amount,
    occurredAt: item.occurredAt,
    accountingYear: item.accountingYear,
    accountingMonth: item.accountingMonth,
    createdByMemberId: memberId,
    createdByName: memberName,
    updatedByMemberId: memberId,
    updatedByName: memberName,
    pendingSync: true,
  };
}
