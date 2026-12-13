-- Money that came in from a bank message is kept in its own table, apart from
-- expenses: it is recorded as income, it never adds to spending or to the
-- month's totals, and one message can only ever be recorded once.
create table if not exists bank_incomes (
  id text primary key,
  household_id text not null references households(id) on delete cascade,
  owner_user_id text not null,
  created_by_member_id text not null references household_members(id),
  amount numeric(12,2) not null check (amount > 0),
  occurred_at timestamptz not null,
  accounting_year int not null,
  accounting_month int not null,
  description text,
  sender text,
  bank_sms_key text not null,
  created_at timestamptz not null default now()
);

create unique index if not exists bank_incomes_dedupe_idx
  on bank_incomes (owner_user_id, bank_sms_key);

create index if not exists bank_incomes_household_idx
  on bank_incomes (household_id, occurred_at desc);
