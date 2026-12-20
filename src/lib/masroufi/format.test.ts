import assert from "node:assert/strict";
import test from "node:test";
import { formatExpenseWhen, formatMonthName, formatMonthTitle } from "./format.ts";

const NAMES = [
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

test("every one of the twelve months has its own name, and none is empty", () => {
  for (let month = 1; month <= 12; month++) {
    assert.equal(formatMonthName(2026, month), NAMES[month - 1], `month ${month}`);
    assert.ok(formatMonthName(2026, month).length > 0, `month ${month} is empty`);
    assert.equal(formatMonthTitle(2026, month), `${NAMES[month - 1]} 2026`, `title ${month}`);
  }
  assert.equal(new Set(NAMES).size, 12);
});

test("a date shown on a row keeps its month for all twelve months", () => {
  for (let month = 1; month <= 12; month++) {
    // 10:00 UTC is midday in Cairo, so the day cannot slip across a month edge.
    const iso = `2026-${String(month).padStart(2, "0")}-20T10:00:00.000Z`;
    const when = formatExpenseWhen(iso);
    assert.equal(when.date, `20 ${NAMES[month - 1]}`, `row date for month ${month}`);
    assert.ok(when.full.includes(NAMES[month - 1]), `full date for month ${month}`);
    assert.equal(when.day, "20");
  }
});

test("an out-of-range month number still gives a name, never an empty string", () => {
  assert.ok(formatMonthName(2026, 0).length > 0);
  assert.ok(formatMonthName(2026, 13).length > 0);
});
