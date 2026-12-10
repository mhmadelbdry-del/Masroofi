-- Soft delete: what the user removes stays in the table so it can be restored.
-- Expenses and home requests keep deleted_at; categories and groups keep
-- archived_at next to the archived flag they already had.
alter table expenses add column if not exists deleted_at timestamptz;
alter table expenses add column if not exists deleted_by_member_id text;
alter table expenses add column if not exists moved_from_category_id text;
alter table home_requests add column if not exists deleted_at timestamptz;
alter table categories add column if not exists archived_at timestamptz;
alter table category_groups add column if not exists archived_at timestamptz;

create index if not exists expenses_deleted_idx
  on expenses (household_id, deleted_at desc) where deleted_at is not null;
create index if not exists expenses_moved_from_idx
  on expenses (moved_from_category_id) where moved_from_category_id is not null;
create index if not exists home_requests_deleted_idx
  on home_requests (household_id, deleted_at desc) where deleted_at is not null;
create index if not exists categories_archived_at_idx
  on categories (household_id, archived_at desc) where archived = true;
create index if not exists category_groups_archived_at_idx
  on category_groups (household_id, archived_at desc) where archived = true;

-- Rows removed before this migration get a timestamp so they show up in undo.
update categories set archived_at = now() where archived = true and archived_at is null;
update category_groups set archived_at = now() where archived = true and archived_at is null;

create or replace function archive_expense_category(p_household text, p_source text, p_target text default null)
returns void language plpgsql as $$
declare
  used_count bigint;
begin
  lock table categories, expenses in share row exclusive mode;
  if not exists (select 1 from categories where id=p_source and household_id=p_household and archived=false) then
    raise exception 'الفئة غير موجودة أو تم حذفها بالفعل';
  end if;
  select count(*) into used_count from expenses
    where category_id=p_source and household_id=p_household and deleted_at is null;
  if p_target is not null and (p_target=p_source or not exists (select 1 from categories where id=p_target and household_id=p_household and archived=false)) then
    raise exception 'اختر فئة بديلة متاحة في نفس البيت';
  end if;
  if used_count > 0 and p_target is null then
    raise exception 'الفئة فيها مصروفات مسجلة. اختر فئة بديلة قبل الحذف';
  end if;
  if used_count > 0 then
    update expenses set category_id=p_target, moved_from_category_id=p_source
    where category_id=p_source and household_id=p_household and deleted_at is null;
  end if;
  update categories set archived=true, archived_at=now()
  where id=p_source and household_id=p_household;
end;
$$;

-- Undoing a category delete: the category comes back, the expenses it moved
-- away come back under it, its own deleted expenses return, and the main
-- category it lived in comes back too if that was deleted.
create or replace function restore_expense_category(p_household text, p_category text)
returns void language plpgsql as $$
begin
  update categories set archived=false, archived_at=null
  where id=p_category and household_id=p_household;
  update expenses
  set category_id=p_category, moved_from_category_id=null, deleted_at=null, deleted_by_member_id=null
  where household_id=p_household
    and (moved_from_category_id=p_category or (category_id=p_category and deleted_at is not null));
  update category_groups g set archived=false, archived_at=null
  where g.household_id=p_household and g.archived=true
    and exists (select 1 from categories c where c.group_id=g.id and c.household_id=p_household);
end;
$$;
