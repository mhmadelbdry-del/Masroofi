-- Restoring a deleted category must bring back what it took with it, and nothing else.
-- The old version also un-deleted every expense that had ever been deleted inside that
-- category, so an expense he deleted on purpose came back with the category.

create or replace function restore_expense_category(p_household text, p_category text)
returns void language plpgsql as $$
begin
  update categories set archived = false, archived_at = null, archived_by = null
  where id = p_category and household_id = p_household;

  -- Only the expenses this deletion moved out of the category come back.
  update expenses
  set category_id = p_category,
      moved_from_category_id = null,
      deleted_at = null,
      deleted_by_member_id = null
  where household_id = p_household
    and moved_from_category_id = p_category;

  -- The group the category belongs to was archived along with it; bring that one back,
  -- not every archived group in the household.
  update category_groups g
  set archived = false, archived_at = null, archived_by = null
  where g.household_id = p_household
    and g.archived = true
    and g.id = (
      select c.group_id from categories c
      where c.id = p_category and c.household_id = p_household
    );
end;
$$;
