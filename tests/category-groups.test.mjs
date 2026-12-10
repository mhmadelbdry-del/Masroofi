import { test } from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";

const all = readdirSync("migrations").filter((n) => /^\d{4}_.*\.sql$/.test(n)).sort();
const apply = async (db, names) => {
  for (const name of names) await db.exec(readFileSync("migrations/" + name, "utf8"));
};

test("0013 turns the three kinds into group rows and repoints every category", async () => {
  const db = new PGlite();
  await apply(db, all.filter((n) => /^000[1-6]_/.test(n)));
  await db.exec(`
    insert into households (id, join_code) values ('house', 'TEST01');
    insert into household_members (id, household_id, name) values ('member', 'house', 'Synthetic');
    insert into categories (id, household_id, name, kind, monthly_limit, sort_order)
    values ('c1','house','إيجار','necessity',0,0),
           ('c2','house','ملابس','extra',0,1),
           ('c3','house','طوارئ','unexpected',0,2);
    insert into expenses (id, household_id, category_id, description, amount, created_by_member_id, updated_by_member_id)
    values ('e1','house','c1','إيجار الشهر',5000,'member','member');
  `);

  await apply(db, all.filter((n) => !/^000[1-6]_/.test(n)));

  const groups = await db.query(
    "select id, name, sort_order from category_groups where household_id = 'house' and archived = false order by sort_order",
  );
  assert.deepEqual(
    groups.rows.map((g) => [g.name, g.sort_order]),
    [["ضروريات", 0], ["كماليات", 1], ["غير متوقع", 2]],
  );

  const placed = await db.query(
    "select c.id, g.name from categories c join category_groups g on g.id = c.group_id where c.household_id = 'house' and c.id in ('c1','c2','c3') order by c.id",
  );
  assert.deepEqual(
    placed.rows.map((r) => [r.id, r.name]),
    [["c1", "ضروريات"], ["c2", "كماليات"], ["c3", "غير متوقع"]],
  );

  const orphans = await db.query(
    "select count(*)::int as n from categories where household_id = 'house' and group_id is null",
  );
  assert.equal(orphans.rows[0].n, 0, "no category may be left without a main category");

  // The expense still points at its category, so it follows the category's group.
  const expense = await db.query(
    "select g.name from expenses e join categories c on c.id = e.category_id join category_groups g on g.id = c.group_id where e.id = 'e1'",
  );
  assert.equal(expense.rows[0].name, "ضروريات");

  // A category in a custom group has no kind at all.
  await db.query(
    "insert into categories (id, household_id, name, monthly_limit, sort_order, group_id) values ('c4','house','نادي',0,3,$1)",
    [groups.rows[0].id],
  );
  const custom = await db.query("select kind, group_id from categories where id = 'c4'");
  assert.equal(custom.rows[0].kind, null);

  // Second run changes nothing.
  const snap = async () =>
    (await db.query(
      "select id, household_id, name, sort_order, archived from category_groups order by id",
    )).rows;
  const before = await snap();
  await apply(db, ["0013_category_groups.sql"]);
  assert.deepEqual(await snap(), before);

  await db.close();
});

test("0013 leaves a household that already has groups alone", async () => {
  const db = new PGlite();
  await apply(db, all.filter((n) => /^000[1-6]_/.test(n)));
  await db.exec(`
    insert into households (id, join_code) values ('h2', 'TEST02');
    insert into household_members (id, household_id, name) values ('m2', 'h2', 'Synthetic');
    insert into categories (id, household_id, name, kind, monthly_limit, sort_order)
    values ('x1','h2','بقالة','necessity',0,0);
  `);
  await apply(db, all.filter((n) => !/^000[1-6]_/.test(n)));
  const first = (await db.query("select id, name from category_groups where household_id = 'h2' order by sort_order")).rows;
  await apply(db, ["0013_category_groups.sql"]);
  const second = (await db.query("select id, name from category_groups where household_id = 'h2' order by sort_order")).rows;
  assert.deepEqual(second, first);
  assert.equal(first.length, 3);
  await db.close();
});
