-- Undo history should only show what the user removed himself. Categories that
-- the earlier migrations archived are housekeeping, not deletions, so they get
-- a source marker and drop out of the undo list.
alter table categories add column if not exists archived_by text;
alter table category_groups add column if not exists archived_by text;

update categories set archived_by = 'migration'
where archived = true and archived_by is null;

create index if not exists categories_archived_by_idx
  on categories (household_id, archived_at desc) where archived = true and archived_by = 'user';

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
  update categories set archived=true, archived_at=now(), archived_by='user'
  where id=p_source and household_id=p_household;
end;
$$;

create or replace function restore_expense_category(p_household text, p_category text)
returns void language plpgsql as $$
begin
  update categories set archived=false, archived_at=null, archived_by=null
  where id=p_category and household_id=p_household;
  update expenses
  set category_id=p_category, moved_from_category_id=null, deleted_at=null, deleted_by_member_id=null
  where household_id=p_household
    and (moved_from_category_id=p_category or (category_id=p_category and deleted_at is not null));
  update category_groups g set archived=false, archived_at=null, archived_by=null
  where g.household_id=p_household and g.archived=true
    and exists (select 1 from categories c where c.group_id=g.id and c.household_id=p_household);
end;
$$;
