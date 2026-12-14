/** A row the account already recorded, as the server sees it. */
export type RecordedBankRow = { key: string | null; amount: number; at: number };
/** One bank message the phone is asking about. */
export type BankMessageKey = { key: string; amount?: number; occurredAt?: string };

/**
 * Which of these messages are already recorded.
 *
 * The message key is the identity: it is built from the sender, the message's own
 * timestamp and its text, so the same message always produces the same key and two
 * different messages never share one.
 *
 * The amount-and-time fallback exists only for a phone whose key for the *same*
 * message came out different (a multi-part message joined another way). It needs the
 * same amount and the same millisecond, which two different transactions cannot
 * share — a two-minute window could, and would silently drop a real expense.
 */
export function matchRecordedKeys(entries: BankMessageKey[], rows: RecordedBankRow[]): string[] {
  const keys = new Set(rows.map((row) => row.key).filter((key): key is string => Boolean(key)));
  const matched: string[] = [];
  for (const entry of entries) {
    if (keys.has(entry.key)) {
      matched.push(entry.key);
      continue;
    }
    if (entry.amount == null || !entry.occurredAt) continue;
    const at = new Date(entry.occurredAt).getTime();
    if (!Number.isFinite(at)) continue;
    const same = rows.some((row) => Math.abs(row.amount - entry.amount!) < 0.005 && row.at === at);
    if (same) matched.push(entry.key);
  }
  return matched;
}
