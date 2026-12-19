-- Rent, the internet bill and the rest come back every month and had to be typed
-- in again each time. A template holds them, and the summary offers the ones due
-- in the month being looked at.

create table if not exists recurring_expenses (
  id text primary key,
  household_id text not null references households(id) on delete cascade,
  title text not null,
  amount numeric(12,2) not null check (amount > 0),
  category_id text not null references categories(id),
  day_of_month int not null check (day_of_month between 1 and 28),
  active boolean not null default true,
  created_by_member_id text not null references household_members(id),
  created_at timestamptz not null default now()
);

-- The expense a template produced says which template it came from, so the
-- month it was recorded in never offers it again.
alter table expenses add column if not exists recurring_expense_id text;

create index if not exists recurring_expenses_household
  on recurring_expenses (household_id, active);

create index if not exists expenses_recurring
  on expenses (recurring_expense_id)
  where recurring_expense_id is not null;
