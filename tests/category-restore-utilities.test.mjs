import { test } from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";

const all = readdirSync("migrations").filter((n) => /^\d{4}_.*\.sql$/.test(n)).sort();
const apply = async (db, names) => {
  for (const name of names) await db.exec(readFileSync("migrations/" + name, "utf8"));
};

// The household before 0011: the August seed plus the utilities as their own
// rows with their own limits, which is what 0011 folded into «فواتير».
const BEFORE = [
  ["بقالة وتموينات", "necessity", 2800],
  ["كهرباء", "necessity", 500],
  ["مياه", "necessity", 150],
  ["غاز", "necessity", 90],
  ["فواتير", "necessity", 400],
];

test("0012 restores كهرباء / مياه / غاز and renames علاج وصيدلية to صحة وعلاج", async () => {
  const db = new PGlite();
  await apply(db, all.filter((n) => /^000[1-6]_/.test(n)));

  await db.exec(`
    insert into households (id, join_code) values ('house', 'TEST01');
    insert into household_members (id, household_id, name) values ('member', 'house', 'Synthetic');
  `);

  let i = 0;
  for (const [name, kind, limit] of BEFORE) {
    await db.query(
      "insert into categories (id, household_id, name, kind, monthly_limit, sort_order) values ($1, 'house', $2, $3, $4, $5)",
      ["old" + i, name, kind, limit, i],
    );
    i += 1;
  }

  await db.exec(`
    insert into expenses (id, household_id, category_id, description, amount, created_by_member_id, updated_by_member_id)
    values
      ('e1','house','old1','فاتورة كهرباء', 220, 'member','member'),
      ('e2','house','old2','فاتورة مياه', 60, 'member','member');
  `);

  // 0007 adds the 25 reference names; 0008-0010 are the later schema steps.
  await apply(db, all.filter((n) => /^000[7-9]_|^0010_/.test(n)));
  await apply(db, ["0011_category_cleanup.sql"]);

  const merged = await db.query(
    "select name from categories where household_id = 'house' and archived = false and name in ('كهرباء','مياه','غاز')",
  );
  assert.equal(merged.rows.length, 0, "0011 must have folded the utilities away first");

  // 0011 leaves the health category under its old name; an expense sits on it.
  const healthBefore = await db.query(
    "select id from categories where household_id = 'house' and name = 'علاج وصيدلية' and archived = false",
  );
  assert.equal(healthBefore.rows.length, 1);
  await db.query(
    "insert into expenses (id, household_id, category_id, description, amount, created_by_member_id, updated_by_member_id) values ('e3','house',$1,'دواء',80,'member','member')",
    [healthBefore.rows[0].id],
  );

  await apply(db, ["0012_restore_utilities_and_rename_health.sql"]);

  const active = await db.query(
    "select id, name, kind, icon, monthly_limit::text as lim, sort_order from categories where household_id = 'house' and archived = false order by sort_order, name",
  );
  const byName = Object.fromEntries(active.rows.map((r) => [r.name, r]));

  for (const name of ["كهرباء", "مياه", "غاز"]) {
    assert.ok(byName[name], "restored category is missing: " + name);
    assert.equal(byName[name].kind, "necessity");
  }
  assert.equal(byName["كهرباء"].icon, "zap");
  assert.equal(byName["مياه"].icon, "droplet");
  assert.equal(byName["غاز"].icon, "flame");

  // The limits the person had set come back with the row.
  assert.equal(byName["كهرباء"].lim, "500.00");
  assert.equal(byName["مياه"].lim, "150.00");
  assert.equal(byName["غاز"].lim, "90.00");

  // «علاج وصيدلية» is now «صحة وعلاج», same row, so its expense follows it.
  assert.ok(byName["صحة وعلاج"], "the renamed health category is missing");
  assert.equal(byName["علاج وصيدلية"], undefined, "the old name must be gone");
  assert.equal(byName["صحة وعلاج"].id, healthBefore.rows[0].id, "the rename must keep the row id");
  assert.equal(byName["صحة وعلاج"].icon, "pill");

  // «فواتير» stays for every other bill. 0011 left it carrying the largest of the
  // limits it absorbed (كهرباء's 500 beat its own 400), and 0012 does not touch
  // that: the person can lower it now that the bills have their own rows again.
  assert.ok(byName["فواتير"], "فواتير must survive");
  assert.equal(byName["فواتير"].lim, "500.00");

  // They sit right after «فواتير» in the catalog order.
  assert.deepEqual(
    ["فواتير", "كهرباء", "مياه", "غاز", "إنترنت وموبايل"].map((n) => byName[n].sort_order),
    [1, 2, 3, 4, 5],
  );

  // One active row per name, and the catalog is now 28 names.
  const names = active.rows.map((r) => r.name);
  assert.equal(new Set(names).size, names.length, "duplicate active names: " + names.join(" | "));
  assert.equal(names.length, 28, "expected the 28-name catalog, got: " + names.join(" | "));

  // Nothing was re-filed: the two utility expenses are still where 0011 put them.
  const expenses = await db.query(
    "select e.id, c.name from expenses e join categories c on c.id = e.category_id order by e.id",
  );
  assert.deepEqual(
    expenses.rows.map((r) => [r.id, r.name]),
    [["e1", "فواتير"], ["e2", "فواتير"], ["e3", "صحة وعلاج"]],
  );

  // Second run: a no-op.
  const snap = async () =>
    (await db.query(
      "select id, name, kind, monthly_limit::text as lim, sort_order, icon, archived from categories where household_id = 'house' order by id",
    )).rows;
  const first = await snap();
  await apply(db, ["0012_restore_utilities_and_rename_health.sql"]);
  assert.deepEqual(await snap(), first, "re-running 0012 must not change anything");

  await db.close();
});

test("0012 inserts the three categories for a household that never had them", async () => {
  const db = new PGlite();
  await apply(db, all.filter((n) => /^000[1-6]_/.test(n)));
  await db.exec(`
    insert into households (id, join_code) values ('fresh', 'TEST02');
    insert into household_members (id, household_id, name) values ('m2', 'fresh', 'Synthetic');
  `);
  // A household created after 0011: only the 25 canonical names, no utility rows.
  await apply(db, all.filter((n) => /^000[7-9]_|^0010_/.test(n)));
  await apply(db, ["0011_category_cleanup.sql"]);
  await apply(db, ["0012_restore_utilities_and_rename_health.sql"]);

  const rows = await db.query(
    "select name, kind, icon, monthly_limit::text as lim, sort_order from categories where household_id = 'fresh' and archived = false order by sort_order",
  );
  const byName = Object.fromEntries(rows.rows.map((r) => [r.name, r]));
  assert.equal(rows.rows.length, 28);
  for (const name of ["كهرباء", "مياه", "غاز"]) {
    assert.ok(byName[name], "missing " + name);
    assert.equal(byName[name].kind, "necessity");
    assert.equal(byName[name].lim, "0.00");
  }
  assert.deepEqual(
    ["فواتير", "كهرباء", "مياه", "غاز"].map((n) => byName[n].sort_order),
    [1, 2, 3, 4],
  );

  // The deterministic id is a uuid, so a second insert would clash instead of
  // creating a duplicate row.
  const ids = await db.query(
    "select id from categories where household_id = 'fresh' and name = 'كهرباء'",
  );
  assert.equal(ids.rows.length, 1);
  assert.match(ids.rows[0].id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-a[0-9a-f]{3}-[0-9a-f]{12}$/);

  await db.close();
});
