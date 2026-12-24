import type { Expense, MonthSnapshot } from "./types";

/**
 * Everything kept for offline use belongs to one person. A phone can change hands —
 * he signs out, someone else signs in, a household is switched — and without an
 * owner on every key the next person opens the app on the last one's money. So each
 * key carries the owner's id, and changing owner wipes what the previous one left.
 */
const OWNER_KEY = "masroofi-owner";
const SNAPSHOT_PREFIX = "masroofi-snapshot-";
const RESULT_PREFIX = "masroofi-result-";
const QUEUE_PREFIX = "masroofi-queue-";
/** Keys written before owners existed. Cleaned out on the first run that knows who is here. */
const LEGACY_KEYS = ["masroofi-expense-queue"];

/** Whose offline data this phone is holding right now, or null when nobody is known. */
export function offlineOwner(): string | null {
  try {
    return window.localStorage.getItem(OWNER_KEY);
  } catch {
    return null;
  }
}

function scoped(prefix: string, rest: string): string | null {
  const owner = offlineOwner();
  return owner ? `${prefix}${owner}-${rest}` : null;
}

function offlineKeys(): string[] {
  const keys: string[] = [];
  try {
    for (let index = 0; index < window.localStorage.length; index += 1) {
      const key = window.localStorage.key(index);
      if (!key) continue;
      if (key.startsWith(SNAPSHOT_PREFIX) || key.startsWith(RESULT_PREFIX) || key.startsWith(QUEUE_PREFIX)) {
        keys.push(key);
      }
    }
  } catch {
    return keys;
  }
  return keys;
}

/**
 * Drops every offline copy except this owner's — the previous household's included.
 * A waiting expense is the one thing that survives: it is money he already entered,
 * it is stored under its owner's own key, and it is only ever read or sent by that
 * owner. Deleting it on a sign-out would lose it without a word.
 */
export function clearOfflineDataExcept(owner: string | null): void {
  try {
    for (const key of offlineKeys()) {
      if (key.startsWith(QUEUE_PREFIX)) continue;
      const mine =
        owner !== null &&
        (key.startsWith(`${SNAPSHOT_PREFIX}${owner}-`) || key.startsWith(`${RESULT_PREFIX}${owner}-`));
      if (!mine) window.localStorage.removeItem(key);
    }
    for (const legacy of LEGACY_KEYS) window.localStorage.removeItem(legacy);
  } catch {
    // Storage blocked: nothing was kept, so nothing can leak.
  }
}

/**
 * Signing out: the month copies go, and so does who was here — but a waiting
 * expense stays for its owner, unseen by anyone else, until they sign in again.
 */
export function clearOfflineData(): void {
  clearOfflineDataExcept(null);
  try {
    window.localStorage.removeItem(OWNER_KEY);
  } catch {
    // Nothing to clear.
  }
}

/** True when the person using the app changed, so in-memory copies must go too. */
export function adoptOfflineOwner(owner: string): boolean {
  const previous = offlineOwner();
  const changed = previous !== null && previous !== owner;
  try {
    window.localStorage.setItem(OWNER_KEY, owner);
  } catch {
    return changed;
  }
  clearOfflineDataExcept(owner);
  return changed;
}

type CachedSnapshot = { at: number; data: MonthSnapshot };

/** Keeps the month he is looking at on the phone, so a dead network still shows it. */
export function cacheSnapshot(year: number, month: number, data: MonthSnapshot): void {
  const key = scoped(SNAPSHOT_PREFIX, `${year}-${month}`);
  if (!key) return;
  try {
    window.localStorage.setItem(key, JSON.stringify({ at: Date.now(), data }));
  } catch {
    // A full or private storage only costs the offline view, never the app.
  }
}

export function readSnapshotCache(year: number, month: number): CachedSnapshot | null {
  const key = scoped(SNAPSHOT_PREFIX, `${year}-${month}`);
  if (!key) return null;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedSnapshot;
    return parsed?.data ? parsed : null;
  } catch {
    return null;
  }
}

/**
 * The last answer the server gave for a screen, kept on the phone. Not every
 * screen fits in the month snapshot — the analysis tab's six months, the budget's
 * recurring bills, a category's own list — and each of those used to go blank the
 * moment the network did.
 */
export function cacheResult(key: string, data: unknown): void {
  const full = scoped(RESULT_PREFIX, key);
  if (!full) return;
  try {
    window.localStorage.setItem(full, JSON.stringify({ at: Date.now(), data }));
  } catch {
    // Storage full or blocked: the screen still works, it just needs the network.
  }
}

export function readCachedResult<T>(key: string): { at: number; data: T } | null {
  const full = scoped(RESULT_PREFIX, key);
  if (!full) return null;
  try {
    const raw = window.localStorage.getItem(full);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { at?: number; data?: T };
    if (!parsed || parsed.data === undefined) return null;
    return { at: typeof parsed.at === "number" ? parsed.at : 0, data: parsed.data };
  } catch {
    return null;
  }
}

export type QueuedExpense = {
  /**
   * What this waiting item does to the book. An add carries its own row; an edit or a
   * delete points at the row the server already has, through `targetId`.
   */
  kind?: "add" | "update" | "delete";
  /** The server's row this item changes (edits and deletes only). */
  targetId?: string;
  /** Local id; the server's row gets its own when the queue drains. */
  id: string;
  /** Set when the server refused it: it stays on the phone and on screen until he deals with it. */
  failedAt?: number;
  failure?: string;
  /** The account that saved it. An item is only ever sent under the account that made it. */
  owner: string;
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
  const key = scoped(QUEUE_PREFIX, "expenses");
  if (!key) return [];
  const owner = offlineOwner();
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    // An item without our owner on it is not ours to send.
    return (parsed as QueuedExpense[]).filter((item) => item.owner === owner);
  } catch {
    return [];
  }
}

function writeQueue(items: QueuedExpense[]): void {
  const key = scoped(QUEUE_PREFIX, "expenses");
  if (!key) return;
  try {
    window.localStorage.setItem(key, JSON.stringify(items));
  } catch {
    // Nothing to do: the expense is already on screen, it just will not survive a reload.
  }
}

export function queuedExpenses(): QueuedExpense[] {
  return readQueue();
}

export function enqueueExpense(item: Omit<QueuedExpense, "id" | "queuedAt" | "owner">): QueuedExpense | null {
  const owner = offlineOwner();
  // No owner means we cannot say whose expense this is: better to fail the save than
  // to send it under whoever signs in next.
  if (!owner) return null;
  const queued: QueuedExpense = { ...item, kind: "add", owner, id: `pending-${crypto.randomUUID()}`, queuedAt: Date.now() };
  writeQueue([...readQueue(), queued]);
  return queued;
}

/**
 * An edit made with no network. The row it changes already exists on the server, so
 * the item points at that row and carries the new values.
 */
export function enqueueUpdate(item: {
  targetId: string;
  description: string;
  amount: number;
  categoryId: string;
  categoryName: string;
  categoryGroupName: string;
  occurredAt: string;
  accountingYear: number;
  accountingMonth: number;
}): QueuedExpense | null {
  const owner = offlineOwner();
  if (!owner) return null;
  const queued: QueuedExpense = {
    ...item,
    kind: "update",
    owner,
    id: `pending-${crypto.randomUUID()}`,
    queuedAt: Date.now(),
  };
  writeQueue([...readQueue(), queued]);
  return queued;
}

/** A delete made with no network: the row goes off the phone now and off the server later. */
export function enqueueDelete(target: {
  id: string;
  description: string;
  amount: number;
  categoryId: string;
  categoryName: string;
  categoryGroupName: string;
  occurredAt: string;
  accountingYear: number;
  accountingMonth: number;
}): QueuedExpense | null {
  const owner = offlineOwner();
  if (!owner) return null;
  const queued: QueuedExpense = {
    ...target,
    targetId: target.id,
    kind: "delete",
    owner,
    id: `pending-${crypto.randomUUID()}`,
    queuedAt: Date.now(),
  };
  writeQueue([...readQueue(), queued]);
  return queued;
}

export function dequeueExpense(id: string): void {
  writeQueue(readQueue().filter((item) => item.id !== id));
}

/** The server said no: keep it, with the reason, so it is never lost without a word. */
export function markQueuedFailed(id: string, message: string): void {
  writeQueue(
    readQueue().map((item) => (item.id === id ? { ...item, failedAt: Date.now(), failure: message } : item)),
  );
}

/** «جرّب تاني»: back in the queue as waiting, not as refused. */
export function retryQueued(id: string): void {
  writeQueue(readQueue().map((item) => (item.id === id ? { ...item, failedAt: undefined, failure: undefined } : item)));
}

/** Only what is still waiting to go out; a refused item waits for him, not for the timer. */
export function pendingExpenses(): QueuedExpense[] {
  return readQueue().filter((item) => !item.failedAt);
}

/** What the server refused: kept, out of the totals, and shown until he retries it. */
export function refusedExpenses(): QueuedExpense[] {
  return readQueue().filter((item) => Boolean(item.failedAt));
}

/** «امسح»: he looked at it and does not want it. Gone from the phone, never sent. */
export function deleteRefused(): number {
  const refused = refusedExpenses();
  for (const item of refused) dequeueExpense(item.id);
  return refused.length;
}

export function retryAllRefused(): number {
  const refused = refusedExpenses();
  for (const item of refused) retryQueued(item.id);
  return refused.length;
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
  // A refused item is not money in the book: it is not in this month's rows or
  // totals. It is shown, with a way to try again, by the strip above the tabs.
  const waiting = readQueue().filter(
    (item) => item.accountingYear === year && item.accountingMonth === month && !item.failedAt,
  );
  if (!waiting.length) return data;
  const memberId = data.me?.memberId ?? "";
  const memberName = data.me?.name ?? "";
  let expenses = [...data.expenses];
  let categories = data.categories.map((category) => ({ ...category }));
  for (const item of waiting) {
    if (item.kind === "update" && item.targetId) {
      const row = expenses.find((expense) => expense.id === item.targetId);
      if (!row) continue;
      const before = row;
      categories = categories.map((category) => {
        if (category.id === item.categoryId && category.id === before.categoryId) {
          return { ...category, spent: Math.max(0, category.spent - before.amount + item.amount) };
        }
        if (category.id === item.categoryId) return { ...category, spent: category.spent + item.amount };
        if (category.id === before.categoryId) return { ...category, spent: Math.max(0, category.spent - before.amount) };
        return category;
      });
      expenses = expenses.map((expense) =>
        expense.id === item.targetId
          ? {
              ...expense,
              description: item.description,
              amount: item.amount,
              categoryId: item.categoryId,
              categoryName: item.categoryName,
              categoryGroupName: item.categoryGroupName,
              pendingSync: true,
              queuedFailure: null,
            }
          : expense,
      );
    } else if (item.kind === "delete" && item.targetId) {
      const row = expenses.find((expense) => expense.id === item.targetId);
      if (row) {
        categories = categories.map((category) =>
          category.id === row.categoryId ? { ...category, spent: Math.max(0, category.spent - row.amount) } : category,
        );
      }
      expenses = expenses.filter((expense) => expense.id !== item.targetId);
    } else {
      expenses = [queuedAsExpense(item, memberId, memberName), ...expenses];
      categories = categories.map((category) =>
        category.id === item.categoryId ? { ...category, spent: category.spent + item.amount } : category,
      );
    }
  }
  return { ...data, expenses, categories };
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
    queuedFailure: item.failure ?? null,
  };
}
