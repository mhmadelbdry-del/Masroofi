import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";

const dir = join(process.cwd(), "migrations");
const files = readdirSync(dir)
  .filter((f) => f.endsWith(".sql"))
  .sort();

async function fresh() {
  const db = new PGlite();
  for (const f of files) await db.exec(readFileSync(join(dir, f), "utf8"));
  return db;
}

describe("undo dismissals migration", () => {
  it("applies twice without changing anything the second time", async () => {
    const db = await fresh();
    const before = await db.query<{ count: number }>(
      "select count(*)::int as count from undo_dismissals",
    );
    for (const f of files) await db.exec(readFileSync(join(dir, f), "utf8"));
    const after = await db.query<{ count: number }>(
      "select count(*)::int as count from undo_dismissals",
    );
    assert.equal(before.rows[0].count, 0);
    assert.equal(after.rows[0].count, 0);
    const cols = await db.query<{ column_name: string }>(
      "select column_name from information_schema.columns where table_name = 'undo_dismissals' order by column_name",
    );
    assert.deepEqual(
      cols.rows.map((r) => r.column_name),
      ["dismissed_at", "household_id", "item_id", "kind"],
    );
    await db.close();
  });

  it("hides a dismissed row from the undo query and keeps the soft-deleted row", async () => {
    const db = await fresh();
    await db.exec(`
      insert into households (id, join_code) values ('h1', 'CODE1');
      insert into household_members (id, household_id, name) values ('m1', 'h1', 'محمد');
      insert into category_groups (id, household_id, name) values ('g1', 'h1', 'بيت');
      insert into categories (id, household_id, group_id, name, kind)
        values ('c1', 'h1', 'g1', 'بقالة', 'necessity');
      insert into home_requests (id, household_id, title, deleted_at, created_by_member_id)
        values ('r1', 'h1', 'لبن', now(), 'm1');
    `);
    const listed = () =>
      db.query<{ id: string }>(
        `select id from home_requests
         where household_id = 'h1' and deleted_at is not null
           and not exists (select 1 from undo_dismissals d
             where d.household_id = 'h1' and d.kind = 'request' and d.item_id = home_requests.id)`,
      );

    assert.equal((await listed()).rows.length, 1);
    await db.exec(
      `insert into undo_dismissals (household_id, kind, item_id) values ('h1', 'request', 'r1')`,
    );
    assert.equal((await listed()).rows.length, 0);
    // the row itself is untouched, so a mistake is still recoverable in the database
    const row = await db.query<{ deleted_at: unknown }>(
      "select deleted_at from home_requests where id = 'r1'",
    );
    assert.equal(row.rows.length, 1);
    assert.notEqual(row.rows[0].deleted_at, null);
    // dismissing twice is a no-op rather than an error
    await db.exec(
      `insert into undo_dismissals (household_id, kind, item_id) values ('h1', 'request', 'r1')
       on conflict (household_id, kind, item_id) do nothing`,
    );
    await db.close();
  });

  it("only accepts the four deletion kinds", async () => {
    const db = await fresh();
    await db.exec(`insert into households (id, join_code) values ('h1', 'CODE1')`);
    await assert.rejects(
      db.exec(`insert into undo_dismissals (household_id, kind, item_id) values ('h1', 'nope', 'x')`),
    );
    await db.close();
  });
});
