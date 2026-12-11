-- The undo list is a history and it grows forever. Let the user clear an entry
-- from it without restoring it: a dismissal row hides the item from the list
-- while leaving the soft-deleted row untouched, so nothing is destroyed and the
-- undo stack keeps working.
create table if not exists undo_dismissals (
  household_id text not null references households(id) on delete cascade,
  kind text not null check (kind in ('expense', 'category', 'group', 'request')),
  item_id text not null,
  dismissed_at timestamptz not null default now(),
  primary key (household_id, kind, item_id)
);

create index if not exists undo_dismissals_household_idx
  on undo_dismissals (household_id, dismissed_at desc);
