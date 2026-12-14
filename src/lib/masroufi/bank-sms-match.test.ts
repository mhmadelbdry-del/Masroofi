import { test } from "node:test";
import assert from "node:assert/strict";
import { matchRecordedKeys, type BankMessageKey, type RecordedBankRow } from "./bank-sms-match.ts";

const key = (seed: string) => seed.repeat(64).slice(0, 64);
const at = (iso: string) => new Date(iso).getTime();
const row = (k: string, amount: number, iso: string): RecordedBankRow => ({ key: k, amount, at: at(iso) });
const entry = (k: string, amount: number, iso: string): BankMessageKey => ({ key: k, amount, occurredAt: iso });

test("the same message twice is silent", () => {
  const recorded = [row(key("a"), 516.53, "2026-12-13T10:00:00.000Z")];
  const twice = [entry(key("a"), 516.53, "2026-12-13T10:00:00.000Z"), entry(key("a"), 516.53, "2026-12-13T10:00:00.000Z")];
  assert.deepEqual(matchRecordedKeys(twice, recorded), [key("a"), key("a")]);
});

test("two different transactions with the same amount two minutes apart both stay eligible", () => {
  // One of them was recorded; the other is a real, different expense.
  const recorded = [row(key("b"), 250, "2026-12-13T10:00:00.000Z")];
  const messages = [
    entry(key("b"), 250, "2026-12-13T10:00:00.000Z"), // the recorded one
    entry(key("c"), 250, "2026-12-13T10:02:00.000Z"), // a different expense, 2 minutes later
  ];
  assert.deepEqual(matchRecordedKeys(messages, recorded), [key("b")], "the second expense must not be swallowed");
});

test("same amount in the same minute but a different moment is still a different expense", () => {
  const recorded = [row(key("d"), 75, "2026-12-13T10:00:00.000Z")];
  assert.deepEqual(matchRecordedKeys([entry(key("e"), 75, "2026-12-13T10:00:30.000Z")], recorded), []);
});

test("the fallback still catches a key that came out different for the very same message", () => {
  // Same amount, same millisecond: a multi-part message joined another way.
  const recorded = [row(key("f"), 2000, "2026-12-13T10:00:00.000Z")];
  assert.deepEqual(matchRecordedKeys([entry(key("9"), 2000, "2026-12-13T10:00:00.000Z")], recorded), [key("9")]);
});

test("a different amount at the same moment is not the same transaction", () => {
  const recorded = [row(key("g"), 100, "2026-12-13T10:00:00.000Z")];
  assert.deepEqual(matchRecordedKeys([entry(key("h"), 250, "2026-12-13T10:00:00.000Z")], recorded), []);
});

test("a message with no readable amount relies on the key alone", () => {
  const recorded = [row(key("i"), 100, "2026-12-13T10:00:00.000Z")];
  assert.deepEqual(matchRecordedKeys([{ key: key("j") }], recorded), []);
  assert.deepEqual(matchRecordedKeys([{ key: key("i") }], recorded), [key("i")]);
});
