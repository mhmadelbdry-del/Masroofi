const MONEY = new Intl.NumberFormat("ar-EG", {
  numberingSystem: "latn",
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

const MONEY_FIXED = new Intl.NumberFormat("ar-EG", {
  numberingSystem: "latn",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const CAIRO = "Africa/Cairo";

export function formatMoney(value: number, opts?: { fixed?: boolean }): string {
  if (!Number.isFinite(value)) return "0";
  return (opts?.fixed ? MONEY_FIXED : MONEY).format(value);
}

export function cairoParts(date = new Date()): { year: number; month: number; day: number } {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: CAIRO,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const pick = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? "0");
  return { year: pick("year"), month: pick("month"), day: pick("day") };
}

function tzOffsetMs(date: Date, timeZone: string): number {
  const dtf = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });
  const parts = Object.fromEntries(dtf.formatToParts(date).map((p) => [p.type, p.value]));
  const asUtc = Date.UTC(
    Number(parts.year),
    Number(parts.month) - 1,
    Number(parts.day),
    Number(parts.hour),
    Number(parts.minute),
    Number(parts.second),
  );
  return asUtc - date.getTime();
}

export function cairoLocalToDate(
  year: number,
  month: number,
  day: number,
  hour = 0,
  minute = 0,
): Date {
  const guess = Date.UTC(year, month - 1, day, hour, minute, 0);
  const date = new Date(guess);
  return new Date(guess - tzOffsetMs(date, CAIRO));
}

/**
 * The twelve month names, written out. A month name that comes back empty from a
 * locale lookup leaves a date with no month in it, which is exactly what happened
 * on the phone: «20» and nothing else. A fixed list cannot do that.
 */
const MONTH_NAMES = [
  "يناير",
  "فبراير",
  "مارس",
  "أبريل",
  "مايو",
  "يونيو",
  "يوليو",
  "أغسطس",
  "سبتمبر",
  "أكتوبر",
  "نوفمبر",
  "ديسمبر",
];

export function formatMonthName(year: number, month: number): string {
  return MONTH_NAMES[Math.min(11, Math.max(0, month - 1))];
}

export function formatMonthTitle(year: number, month: number): string {
  return `${formatMonthName(year, month)} ${year}`;
}

export function formatExpenseWhen(iso: string): {
  /** «18 ديسمبر» — the day and the month, Latin digits like the rest of the app. */
  date: string;
  /** «18» — just the day, for a screen whose title already says the month. */
  day: string;
  /** «7:40 م» */
  time: string;
  /** «18 ديسمبر، 7:40 م» */
  full: string;
} {
  const d = new Date(iso);
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: CAIRO,
    year: "numeric",
    month: "2-digit",
    day: "numeric",
  }).formatToParts(d);
  const pick = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  const day = pick("day");
  // The month name comes from the fixed list, never from a locale lookup: a lookup
  // that comes back empty leaves the date with no month in it at all.
  const date = `${day} ${formatMonthName(Number(pick("year")), Number(pick("month")))}`;
  const time = new Intl.DateTimeFormat("ar-EG", {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
    numberingSystem: "latn",
    timeZone: CAIRO,
  }).format(d);
  return { date, day, time, full: `${date}، ${time}` };
}

/** «20 ديسمبر · 8:44 م» — a stored instant, day and month from the fixed list. */
export function formatDayMonthTime(at: string | number): string {
  const when = formatExpenseWhen(typeof at === "number" ? new Date(at).toISOString() : at);
  return `${when.date} · ${when.time}`;
}

/** The calendar date (YYYY-MM-DD) an instant falls on in Cairo. */
export function cairoDateInput(iso: string): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: CAIRO,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date(iso));
  const pick = (type: string) => parts.find((p) => p.type === type)?.value ?? "01";
  return `${pick("year")}-${pick("month")}-${pick("day")}`;
}

/**
 * The date an expense should get when he is standing in a given month: today when
 * that month is the current one, otherwise today's day clamped to the month's last day.
 */
export function defaultExpenseDate(year: number, month: number): string {
  const today = cairoParts();
  const last = new Date(year, month, 0).getDate();
  const day =
    today.year === year && today.month === month ? today.day : Math.min(today.day, last);
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/** Cairo noon on that calendar date, as the instant the server stores. */
export function expenseDateToIso(date: string): string {
  const [y, m, d] = date.split("-").map(Number);
  if (!y || !m || !d) return new Date().toISOString();
  return cairoLocalToDate(y, m, d, 12, 0).toISOString();
}

export function daysLeftInMonth(year: number, month: number): number {
  const { year: cy, month: cm, day } = cairoParts();
  const last = new Date(year, month, 0).getDate();
  if (year === cy && month === cm) return Math.max(0, last - day);
  if (year > cy || (year === cy && month > cm)) return last;
  return 0;
}

export function monthBoundsIso(year: number, month: number): { start: string; end: string } {
  const start = cairoLocalToDate(year, month, 1, 0, 0);
  const endMonth = month === 12 ? 1 : month + 1;
  const endYear = month === 12 ? year + 1 : year;
  const end = cairoLocalToDate(endYear, endMonth, 1, 0, 0);
  return { start: start.toISOString(), end: end.toISOString() };
}

export function shiftMonth(
  year: number,
  month: number,
  delta: number,
): { year: number; month: number } {
  const d = new Date(year, month - 1 + delta, 1);
  return { year: d.getFullYear(), month: d.getMonth() + 1 };
}

export function usageTone(spent: number, limit: number): "ok" | "warn" | "over" {
  if (limit <= 0) return spent > 0 ? "over" : "ok";
  const ratio = spent / limit;
  if (ratio >= 1) return "over";
  if (ratio >= 0.85) return "warn";
  return "ok";
}

export function usagePct(spent: number, limit: number): number {
  if (limit <= 0) return spent > 0 ? 100 : 0;
  // The real figure: 4,205 spent of a 2,000 limit is 210%. The bar is what gets
  // clamped to a full width, never the number he reads.
  return Math.round((spent / limit) * 100);
}
