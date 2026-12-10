import { test } from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";

const all = readdirSync("migrations").filter((n) => /^\d{4}_.*\.sql$/.test(n)).sort();
const apply = async (db, names) => {
  for (const name of names) await db.exec(readFileSync("migrations/" + name, "utf8"));
};

async function seed(db) {
  await db.exec(`
    insert into households (id, join_code) values ('house', 'TEST01');
    insert into household_members (id, household_id, name) values ('member', 'house', 'Synthetic');
    insert into category_groups (id, household_id, name, sort_order)
    values ('g1','house','ضروريات',0), ('g2','house','كماليات',1);
    insert into categories (id, household_id, name, monthly_limit, sort_order, group_id)
    values ('c1','house','كهرباء',500,0,'g1'), ('c2','house','مياه',300,1,'g1'), ('c3','house','ملابس',200,2,'g2');
    insert into expenses (id, household_id, category_id, description, amount, created_by_member_id, updated_by_member_id)
    values ('e1','house','c1','فاتورة الكهرباء',100,'member','member'),
           ('e2','house','c3','تيشيرت',250,'member','member');
    insert into home_requests (id, household_id, title, quantity, created_by_member_id)
    values ('r1','house','شامبو','2','member');
  `);
}

test("0014 can run twice without touching data", async () => {
  const db = new PGlite();
  await apply(db, all);
  await seed(db);
  await apply(db, ["0014_soft_delete.sql"]);
  const rows = await db.query("select count(*)::int as n from expenses where deleted_at is null");
  assert.equal(rows.rows[0].n, 2);
  const cols = await db.query(`
    select column_name from information_schema.columns
    where table_name = 'expenses' and column_name in ('deleted_at','moved_from_category_id')
    order by column_name
  `);
  assert.deepEqual(cols.rows.map((r) => r.column_name), ["deleted_at", "moved_from_category_id"]);
});

test("a deleted expense is only hidden, and comes back on restore", async () => {
  const db = new PGlite();
  await apply(db, all);
  await seed(db);
  await db.exec("update expenses set deleted_at = now(), deleted_by_member_id = 'member' where id = 'e1'");
  const live = await db.query("select id from expenses where deleted_at is null order by id");
  assert.deepEqual(live.rows.map((r) => r.id), ["e2"]);
  const kept = await db.query("select id, deleted_at is not null as deleted from expenses where id = 'e1'");
  assert.equal(kept.rows[0].deleted, true);
  await db.exec("update expenses set deleted_at = null where id = 'e1'");
  const back = await db.query("select id from expenses where deleted_at is null order by id");
  assert.deepEqual(back.rows.map((r) => r.id), ["e1", "e2"]);
});

test("restoring a category brings back its group and the expenses it moved away", async () => {
  const db = new PGlite();
  await apply(db, all);
  await seed(db);

  await db.exec("select archive_expense_category('house','c1','c2')");
  const moved = await db.query("select category_id, moved_from_category_id from expenses where id = 'e1'");
  assert.deepEqual(moved.rows[0], { category_id: "c2", moved_from_category_id: "c1" });
  const archived = await db.query("select archived, archived_at is not null as stamped from categories where id = 'c1'");
  assert.equal(archived.rows[0].archived, true);
  assert.equal(archived.rows[0].stamped, true);

  // the main category was deleted too, before the undo happens
  await db.exec("update category_groups set archived = true, archived_at = now() where id = 'g1'");

  await db.exec("select restore_expense_category('house','c1')");

  const restored = await db.query("select archived, archived_at from categories where id = 'c1'");
  assert.equal(restored.rows[0].archived, false);
  assert.equal(restored.rows[0].archived_at, null);
  const expense = await db.query("select category_id, moved_from_category_id, deleted_at from expenses where id = 'e1'");
  assert.deepEqual(expense.rows[0], { category_id: "c1", moved_from_category_id: null, deleted_at: null });
  const group = await db.query("select archived from category_groups where id = 'g1'");
  assert.equal(group.rows[0].archived, false);
});

test("restoring a category also brings back an expense that was deleted by hand", async () => {
  const db = new PGlite();
  await apply(db, all);
  await seed(db);
  await db.exec("update expenses set deleted_at = now() where id = 'e1'");
  await db.exec("update categories set archived = true, archived_at = now() where id = 'c1'");
  await db.exec("select restore_expense_category('house','c1')");
  const row = await db.query("select deleted_at, category_id from expenses where id = 'e1'");
  assert.equal(row.rows[0].deleted_at, null);
  assert.equal(row.rows[0].category_id, "c1");
});

test("0015 keeps migration-archived categories out of the undo history", async () => {
  const db = new PGlite();
  await apply(db, all.filter((n) => !/^0015_/.test(n)));
  await seed(db);
  // archived by a migration, not by the user
  await db.exec("update categories set archived = true, archived_at = now() where id = 'c3'");
  await apply(db, ["0015_undo_scope.sql"]);
  const marked = await db.query("select archived_by from categories where id = 'c3'");
  assert.equal(marked.rows[0].archived_by, "migration");

  // a real delete after the migration is marked as the user's
  await db.exec("select archive_expense_category('house','c1','c2')");
  const user = await db.query("select archived_by from categories where id = 'c1'");
  assert.equal(user.rows[0].archived_by, "user");

  // and a second run of 0015 changes nothing
  await apply(db, ["0015_undo_scope.sql"]);
  const again = await db.query("select id, archived_by from categories where id in ('c1','c3') order by id");
  assert.deepEqual(again.rows.map((r) => [r.id, r.archived_by]), [
    ["c1", "user"],
    ["c3", "migration"],
  ]);
});
