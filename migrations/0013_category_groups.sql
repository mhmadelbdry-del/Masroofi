-- 0013: main categories become rows a household owns and can edit.
--
-- Until now the three main categories (ضروريات / كماليات / غير متوقع) were the
-- `categories.kind` enum, so they could not be renamed, added or removed. This
-- migration gives every household a category_groups row for each of the three,
-- points every existing category at its row, and leaves `kind` behind as an
-- unused column (new groups have no kind, so the column loses its check and its
-- NOT NULL).
--
-- Nothing is deleted and no expense moves: an expense follows its category, and
-- a category keeps its id when it is repointed.
--
-- Idempotent: group ids are deterministic, the insert is guarded, the repoint
-- only touches rows with no group yet, and a second run changes nothing.

create table if not exists category_groups (
  id text primary key,
  household_id text not null references households(id) on delete cascade,
  name text not null,
  sort_order integer not null default 0,
  archived boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists category_groups_household_idx
  on category_groups (household_id, archived, sort_order);

alter table categories add column if not exists group_id text references category_groups(id);
create index if not exists categories_group_idx on categories (group_id) where archived = false;

-- `kind` stops being the source of truth; a custom group has no kind at all.
alter table categories drop constraint if exists categories_kind_check;
alter table categories alter column kind drop not null;

do $$
declare
  h record;
  want record;
  hsh text;
  new_group_id text;
begin
  for h in select id from households loop
    for want in
      select * from (values
        (0, 'ضروريات', 'necessity'),
        (1, 'كماليات', 'extra'),
        (2, 'غير متوقع', 'unexpected')
      ) as t(sort_order, name, kind)
    loop
      hsh := md5(h.id || ':group:' || want.kind);
      new_group_id :=
        substr(hsh, 1, 8) || '-' ||
        substr(hsh, 9, 4) || '-4' ||
        substr(hsh, 14, 3) || '-a' ||
        substr(hsh, 18, 3) || '-' ||
        substr(hsh, 21, 12);

      insert into category_groups (id, household_id, name, sort_order)
      values (new_group_id, h.id, want.name, want.sort_order)
      on conflict (id) do nothing;

      update categories c
      set group_id = new_group_id
      where c.household_id = h.id
        and c.group_id is null
        and c.kind = want.kind;
    end loop;
  end loop;
end $$;

-- Safety net: a category that still has no group joins its household's first
-- group, so nothing is left orphaned by the new UI.
update categories c
set group_id = (
  select g.id from category_groups g
  where g.household_id = c.household_id and g.archived = false
  order by g.sort_order, g.name
  limit 1
)
where c.group_id is null;
