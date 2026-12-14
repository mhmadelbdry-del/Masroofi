import { test } from "node:test";
import assert from "node:assert/strict";
import { matchesExpense, normalizeArabic, parseAmountQuery, searchExpenses } from "./search.ts";
import type { Expense } from "./types.ts";

const expense = (over: Partial<Expense>): Expense => ({
  id: over.id ?? "id",
  categoryId: over.categoryId ?? "cat",
  categoryName: over.categoryName ?? "بقالة وتموينات",
  categoryGroupName: over.categoryGroupName ?? "ضروريات",
  description: over.description ?? "سوبرماركت",
  amount: over.amount ?? 250,
  occurredAt: over.occurredAt ?? "2026-12-01T10:00:00.000Z",
  accountingYear: over.accountingYear ?? 2026,
  accountingMonth: over.accountingMonth ?? 12,
  createdByMemberId: "m",
  createdByName: "محمد",
  updatedByMemberId: "m",
  updatedByName: "محمد",
});

test("alef, taa marbuta, yaa and diacritics all fold to the same letters", () => {
  assert.equal(normalizeArabic("أحمد"), normalizeArabic("احمد"));
  assert.equal(normalizeArabic("إيجار"), normalizeArabic("ايجار"));
  assert.equal(normalizeArabic("فاكهة"), normalizeArabic("فاكهه"));
  assert.equal(normalizeArabic("مصطفى"), normalizeArabic("مصطفي"));
  assert.equal(normalizeArabic("مُصروفٌ"), normalizeArabic("مصروف"));
  assert.equal(normalizeArabic("Coffee"), normalizeArabic("coffee"));
});

test("Arabic-Indic digits read as numbers", () => {
  assert.equal(parseAmountQuery("٤٢٠٠"), 4200);
  assert.equal(parseAmountQuery("4,200"), 4200);
  assert.equal(parseAmountQuery("4200.50"), 4200.5);
  assert.equal(parseAmountQuery("إيجار"), null);
  assert.equal(parseAmountQuery(""), null);
});

test("an empty query keeps every expense", () => {
  const list = [expense({ id: "a" }), expense({ id: "b", description: "بنزين" })];
  const { results, total } = searchExpenses(list, "   ");
  assert.equal(results.length, 2);
  assert.equal(total, 500);
});

test("the description and the category both match, however the letters are typed", () => {
  const list = [
    expense({ id: "a", description: "فاكهة وخضار", categoryName: "بقالة وتموينات" }),
    expense({ id: "b", description: "بنزين", categoryName: "مواصلات ووقود" }),
  ];
  assert.deepEqual(searchExpenses(list, "فاكهه").results.map((e) => e.id), ["a"]);
  assert.deepEqual(searchExpenses(list, "وقود").results.map((e) => e.id), ["b"]);
  assert.deepEqual(searchExpenses(list, "ضروريات").results.map((e) => e.id), ["a", "b"]);
});

test("a typed amount finds that amount and the ones close to it", () => {
  const list = [
    expense({ id: "a", amount: 4200 }),
    expense({ id: "b", amount: 4250 }),
    expense({ id: "c", amount: 900 }),
  ];
  assert.deepEqual(searchExpenses(list, "4200").results.map((e) => e.id), ["a", "b"]);
  assert.deepEqual(searchExpenses(list, "٤٢٠٠").results.map((e) => e.id), ["a", "b"]);
  assert.deepEqual(searchExpenses(list, "900").results.map((e) => e.id), ["c"]);
});

test("the total is the sum of what the query kept", () => {
  const list = [expense({ id: "a", amount: 4200 }), expense({ id: "b", amount: 4250 }), expense({ id: "c", amount: 900 })];
  assert.equal(searchExpenses(list, "4200").total, 8450);
  assert.equal(searchExpenses(list, "مفيش حاجة زي كده").total, 0);
  assert.equal(matchesExpense(list[2], "بنزين"), false);
});
