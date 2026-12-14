import type { Expense } from "./types";

/** Harakat, the dagger alef and tatweel: they change the drawing, not the word. */
const DIACRITICS = /[\u064B-\u0652\u0670\u0640]/g;
const ARABIC_DIGITS = "٠١٢٣٤٥٦٧٨٩";

/**
 * The same word written the way people actually type it: أ/إ/آ become ا, ة
 * becomes ه, ى becomes ي, the diacritics go, Arabic-Indic digits become
 * Latin, and Latin letters lose their case.
 */
export function normalizeArabic(value: string): string {
  return String(value ?? "")
    .replace(DIACRITICS, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/[٠-٩]/g, (digit) => String(ARABIC_DIGITS.indexOf(digit)))
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * The amount a query is looking for, or null when it is not a number. Accepts
 * Arabic-Indic digits and thousands separators ("٤٢٠٠", "4,200", "4200.50").
 */
export function parseAmountQuery(value: string): number | null {
  const cleaned = normalizeArabic(value).replace(/[,\s]/g, "");
  if (!/^\d+(?:\.\d+)?$/.test(cleaned)) return null;
  const amount = Number(cleaned);
  return Number.isFinite(amount) && amount > 0 ? amount : null;
}

/**
 * A typed amount means "this expense, or one close to it": within 5% (and at
 * least one pound), so 4200 finds 4200 and 4250, and a small number like 30
 * does not drag in everything.
 */
function amountIsClose(amount: number, target: number): boolean {
  return Math.abs(amount - target) <= Math.max(1, target * 0.05);
}

/**
 * One expense against one query: the description, the category (and its
 * group), or a close amount. An empty query matches everything.
 */
export function matchesExpense(expense: Expense, query: string): boolean {
  const needle = normalizeArabic(query);
  if (!needle) return true;
  const target = parseAmountQuery(query);
  if (target !== null && amountIsClose(expense.amount, target)) return true;
  const haystack = normalizeArabic(
    `${expense.description} ${expense.categoryName} ${expense.categoryGroupName}`,
  );
  return haystack.includes(needle);
}

/** "نتيجة واحدة", "نتيجتان", "5 نتائج", "12 نتيجة" — the count said the way Arabic says it. */
export function resultsLabel(count: number): string {
  if (count === 1) return "نتيجة واحدة";
  if (count === 2) return "نتيجتان";
  if (count >= 3 && count <= 10) return `${count} نتائج`;
  return `${count} نتيجة`;
}

/** The expenses a query keeps, and what they add up to. */
export function searchExpenses(expenses: Expense[], query: string): { results: Expense[]; total: number } {
  const results = expenses.filter((expense) => matchesExpense(expense, query));
  return { results, total: results.reduce((sum, expense) => sum + expense.amount, 0) };
}
