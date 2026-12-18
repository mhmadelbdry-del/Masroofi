-- Archiving a category with expenses in it used to be refused until a
-- replacement was picked, which forced a move nobody asked for. Now the move is
-- optional: without a target the expenses stay on the category and keep their
-- place in the months they were spent in.

create or replace function archive_expense_category(p_household text, p_source text, p_target text default null)
returns void language plpgsql as $$
begin
  lock table categories, expenses in share row exclusive mode;
  if not exists (select 1 from categories where id = p_source and household_id = p_household and archived = false) then
    raise exception 'الفئة غير موجودة أو تم حذفها بالفعل';
  end if;
  if p_target is not null and (p_target = p_source or not exists (
    select 1 from categories where id = p_target and household_id = p_household and archived = false
  )) then
    raise exception 'اختر فئة بديلة متاحة في نفس البيت';
  end if;

  if p_target is not null then
    update expenses set category_id = p_target, moved_from_category_id = p_source
    where category_id = p_source and household_id = p_household and deleted_at is null;
  end if;

  update categories set archived = true, archived_at = now(), archived_by = 'user'
  where id = p_source and household_id = p_household;
end;
$$;
