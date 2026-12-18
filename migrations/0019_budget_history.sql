-- A limit and an income used to be one value each, so raising a limit today
-- rewrote what every past month looked like. From here on a change is recorded
-- from the month it was made in: a month with no row of its own reads the old
-- column, which is exactly what that month saw before this change.

create table if not exists category_limit_history (
  household_id text not null references households(id) on delete cascade,
  category_id text not null references categories(id) on delete cascade,
  effective_year int not null,
  effective_month int not null,
  monthly_limit numeric(12,2) not null,
  created_at timestamptz not null default now(),
  primary key (category_id, effective_year, effective_month)
);

create index if not exists category_limit_history_lookup
  on category_limit_history (category_id, effective_year, effective_month);

create table if not exists household_budget_history (
  household_id text not null references households(id) on delete cascade,
  effective_year int not null,
  effective_month int not null,
  monthly_income numeric(12,2) not null,
  savings_goal numeric(12,2) not null,
  created_at timestamptz not null default now(),
  primary key (household_id, effective_year, effective_month)
);

create index if not exists household_budget_history_lookup
  on household_budget_history (household_id, effective_year, effective_month);
