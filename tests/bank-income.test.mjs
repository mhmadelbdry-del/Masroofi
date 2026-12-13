import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

test('bank income is its own table: one row per message, and nothing lands in expenses', async () => {
  const db = new PGlite();
  await db.exec(readFileSync('migrations/0002_masroufi.sql', 'utf8'));
  await db.exec("insert into households (id,join_code) values ('house','TEST01'); insert into household_members (id,household_id,name) values ('member','house','Synthetic'); insert into categories (id,household_id,name,kind,monthly_limit) values ('cat','house','فواتير','necessity',700);");

  // The migration has to be safe to run twice on a database that already has it.
  const migration = readFileSync('migrations/0017_bank_income.sql', 'utf8');
  await db.exec(migration);
  await db.exec(migration);

  const key = 'c'.repeat(64);
  const insert = "insert into bank_incomes (id,household_id,owner_user_id,created_by_member_id,amount,occurred_at,accounting_year,accounting_month,description,sender,bank_sms_key) values ($1,'house','user','member',2000,'2026-12-13T10:30:00Z',2026,12,'وارد من رسالة بنك','CA-Egypt',$2) on conflict (owner_user_id,bank_sms_key) do nothing returning id";
  const first = await db.query(insert, ['income1', key]);
  const second = await db.query(insert, ['income2', key]);
  assert.equal(first.rows.length, 1);
  assert.equal(second.rows.length, 0, 'the same message must not be recorded twice');

  const rows = await db.query('select amount, sender, accounting_month from bank_incomes');
  assert.equal(rows.rows.length, 1);
  assert.equal(rows.rows[0].amount, '2000.00');
  assert.equal(rows.rows[0].sender, 'CA-Egypt');
  assert.equal(rows.rows[0].accounting_month, 12);

  // Money in is not an expense: the spending total stays empty.
  const spent = await db.query('select coalesce(sum(amount),0) as spent from expenses where household_id=$1', ['house']);
  assert.equal(spent.rows[0].spent, '0');

  await db.close();
});
