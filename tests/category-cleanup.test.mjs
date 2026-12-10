import { test } from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";

const all = readdirSync("migrations").filter((n) => /^\d{4}_.*\.sql$/.test(n)).sort();
const apply = async (db, names) => {
  for (const name of names) await db.exec(readFileSync("migrations/" + name, "utf8"));
};

// The household as it stood before 0011: the seven categories the app seeded in
// August 2026, plus the 25 reference names that 0007 added by name in November.
const OLD = [
  ["بقالة وتموينات", "necessity", 2800],
  ["لحوم ودواجن", "necessity", 1200],
  ["علاج وصيدلية", "necessity", 800],
  ["مواصلات ووقود", "necessity", 900],
  ["كماليات ومطاعم", "extra", 2000],
  ["ثقافة وكتب", "extra", 600],
  ["طوارئ وتصليحات", "unexpected", 1000],
];

test("0011 merges duplicates, keeps every expense, and is safe to run twice", async () => {
  const db = new PGlite();
  await apply(db, all.filter((n) => /^000[1-6]_/.test(n)));

  await db.exec(`
    insert into households (id, join_code) values ('house', 'TEST01');
    insert into household_members (id, household_id, name) values ('member', 'house', 'Synthetic');
  `);

  let i = 0;
  for (const [name, kind, limit] of OLD) {
    await db.query(
      "insert into categories (id, household_id, name, kind, monthly_limit, sort_order) values ($1, 'house', $2, $3, $4, $5)",
      ["old" + i, name, kind, limit, i],
    );
    i += 1;
  }

  // Expenses on rows that are about to be merged away.
  await db.exec(`
    insert into expenses (id, household_id, category_id, description, amount, created_by_member_id, updated_by_member_id)
    values
      ('e1','house','old0','خضار', 120, 'member','member'),
      ('e2','house','old4','عشاء مطعم', 300, 'member','member'),
      ('e3','house','old6','إصلاح مكيف', 650, 'member','member');
  `);

  // 0007 adds the 25 reference names to the existing household, which is exactly
  // how «بقالة» ended up next to «بقالة وتموينات» and «صحة» next to «علاج وصيدلية».
  await apply(db, all.filter((n) => /^000[7-9]_|^0010_/.test(n)));

  await db.query(
    "insert into bank_bridge_devices (id, user_id, household_id, member_id, category_id, label, token_hash) values ('dev','user','house','member',(select id from categories where name = 'بقالة' and archived = false),'phone','hash')",
  );

  const before = await db.query("select count(*)::int as n from expenses");
  assert.equal(before.rows[0].n, 3);
  const rowsBefore = await db.query("select count(*)::int as n from categories");
  assert.ok(rowsBefore.rows[0].n >= 30, "the pre-0011 household is full of duplicates: " + rowsBefore.rows[0].n);

  await apply(db, ["0011_category_cleanup.sql"]);

  const active = await db.query(
    "select name, kind, monthly_limit, icon, sort_order from categories where household_id = 'house' and archived = false order by sort_order, name",
  );
  const names = active.rows.map((r) => r.name);
  assert.equal(active.rows.length, 25, "one active row per canonical category: " + names.join(" | "));
  assert.equal(new Set(names).size, 25, "no duplicate names");

  for (const wanted of [
    "إيجار", "فواتير", "إنترنت وموبايل", "بقالة وتموينات", "فاكهة وخضروات", "لحوم ودواجن",
    "مواصلات ووقود", "علاج وصيدلية", "صيانات", "تعليم", "جمعيات", "أطفال", "المنزل",
    "مطاعم وطلبات", "ترفيه", "ملابس", "عناية شخصية", "هدايا", "تسوق", "اشتراكات", "سفر",
    "صدقة وزكاة", "ادخار", "طوارئ", "أخرى",
  ]) {
    assert.ok(names.includes(wanted), "missing canonical category " + wanted);
  }

  const gone = await db.query(
    "select name from categories where household_id = 'house' and archived = false and name in ('بقالة','صحة','مطاعم','طعام','كماليات ومطاعم','ثقافة وكتب','طوارئ وتصليحات','كهرباء','مياه','علاج')",
  );
  assert.equal(gone.rows.length, 0, "legacy names must be archived: " + JSON.stringify(gone.rows));

  // Nothing is lost: same three expenses, moved onto the surviving rows.
  const expenses = await db.query(
    "select e.id, c.name from expenses e join categories c on c.id = e.category_id order by e.id",
  );
  assert.deepEqual(
    expenses.rows.map((r) => [r.id, r.name]),
    [["e1", "بقالة وتموينات"], ["e2", "مطاعم وطلبات"], ["e3", "صيانات"]],
  );

  // A merged row's budget follows it instead of disappearing.
  const limits = await db.query(
    "select name, monthly_limit::text as lim from categories where household_id = 'house' and archived = false and name in ('ترفيه','صيانات','مطاعم وطلبات','بقالة وتموينات') order by name",
  );
  const byName = Object.fromEntries(limits.rows.map((r) => [r.name, r.lim]));
  assert.equal(byName["ترفيه"], "600.00");
  assert.equal(byName["صيانات"], "1000.00");
  assert.equal(byName["مطاعم وطلبات"], "2000.00");
  assert.equal(byName["بقالة وتموينات"], "2800.00");

  // Every active row carries an icon, and the device no longer points at an archived row.
  const noIcon = await db.query(
    "select count(*)::int as n from categories where household_id = 'house' and archived = false and icon is null",
  );
  assert.equal(noIcon.rows[0].n, 0);
  const device = await db.query(
    "select c.name, c.archived from bank_bridge_devices d join categories c on c.id = d.category_id where d.id = 'dev'",
  );
  assert.equal(device.rows.length, 1);
  assert.equal(device.rows[0].archived, false, "device must point at a live category");
  assert.equal(device.rows[0].name, "بقالة وتموينات");

  // Second run: a no-op.
  const snap = async () =>
    (await db.query(
      "select id, name, kind, monthly_limit::text as lim, sort_order, icon, archived from categories where household_id = 'house' order by id",
    )).rows;
  const first = await snap();
  await apply(db, ["0011_category_cleanup.sql"]);
  assert.deepEqual(await snap(), first, "re-running 0011 must not change anything");
  assert.equal((await db.query("select count(*)::int as n from expenses")).rows[0].n, 3);

  await db.close();
});
