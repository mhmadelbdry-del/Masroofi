-- 0012: give كهرباء / مياه / غاز their own categories back, rename
-- «علاج وصيدلية» to «صحة وعلاج», and move «ادخار» off the piggy-bank icon.
--
-- 0011 folded those three rows into «فواتير». This migration restores each of
-- them as its own ضروريات category and leaves «فواتير» in place for every other
-- bill.
--
-- Nothing is deleted and no expense is moved. An archived row cannot hold
-- expenses — archive_expense_category() moves them out before archiving, and the
-- expense_active_category_guard trigger refuses new ones — so un-archiving a row
-- only brings the category itself back. Expenses that 0011 merged into «فواتير»
-- stay there: that merge did not record which bill each expense came from, so
-- there is nothing here to sort them back by.
--
-- Per household and per name, in this order:
--   1. an active row already carries the name -> keep it, fill in a missing icon;
--   2. else un-archive the archived row with the largest monthly limit (the limit
--      the person had set for that bill), and give it the catalog icon and kind.
--      0011 stamped those rows with «فواتير»'s receipt icon, so a row still
--      carrying nothing but that icon takes the bill's own icon; an icon the
--      person picked is left alone;
--   3. else insert a fresh canonical row, using the same deterministic id scheme
--      as 0011 so a second run finds it instead of inserting again.
--
-- Idempotent: a second run hits branch 1 for every row and changes nothing.

alter table categories add column if not exists icon text;

-- Rename «علاج وصيدلية» (the name 0011 settled on) to «صحة وعلاج», keeping the
-- row's id, so its expenses, its limit and any bank-bridge device stay attached.
-- If a household already has an active «صحة وعلاج» of its own, the old row is
-- folded into it instead of creating a second one with the same name.
do $$
declare
  h record;
  old_row record;
  new_id text;
begin
  for h in select id from households loop
    select c.id into old_row
    from categories c
    where c.household_id = h.id and c.name = 'علاج وصيدلية' and c.archived = false
    order by c.sort_order, c.id
    limit 1;

    if old_row.id is null then
      continue;
    end if;

    select c.id into new_id
    from categories c
    where c.household_id = h.id and c.name = 'صحة وعلاج' and c.archived = false
    order by c.sort_order, c.id
    limit 1;

    if new_id is null then
      update categories set name = 'صحة وعلاج' where id = old_row.id;
    elsif new_id <> old_row.id then
      perform archive_expense_category(h.id, old_row.id, new_id);
      update bank_bridge_devices set category_id = new_id where category_id = old_row.id;
    end if;
  end loop;
end $$;

do $$
declare
  h record;
  want record;
  picked record;
  hsh text;
  canon_id text;
begin
  for h in select id from households loop
    for want in
      select * from (values
        ('كهرباء', 'zap',     0::numeric),
        ('مياه',   'droplet', 0::numeric),
        ('غاز',    'flame',   0::numeric)
      ) as t(name, icon, monthly_limit)
    loop
      -- 1. Already active.
      if exists (
        select 1 from categories
        where household_id = h.id and name = want.name and archived = false
      ) then
        update categories
        set icon = coalesce(icon, want.icon),
            kind = 'necessity'
        where household_id = h.id and name = want.name and archived = false;
        continue;
      end if;

      -- 2. Un-archive the best of the rows 0011 merged away.
      select c.id, c.monthly_limit into picked
      from categories c
      where c.household_id = h.id and c.name = want.name and c.archived = true
      order by c.monthly_limit desc, c.sort_order, c.id
      limit 1;

      if picked.id is not null then
        update categories
        set archived = false,
            kind = 'necessity',
            icon = case when icon is null or icon = 'receipt' then want.icon else icon end
        where id = picked.id;
        continue;
      end if;

      -- 3. No row to restore: insert the canonical one.
      hsh := md5(h.id || ':category:' || want.name);
      canon_id :=
        substr(hsh, 1, 8) || '-' ||
        substr(hsh, 9, 4) || '-4' ||
        substr(hsh, 14, 3) || '-a' ||
        substr(hsh, 18, 3) || '-' ||
        substr(hsh, 21, 12);

      insert into categories (id, household_id, name, kind, monthly_limit, sort_order, icon)
      values (canon_id, h.id, want.name, 'necessity', want.monthly_limit, 0, want.icon)
      on conflict (id) do nothing;
    end loop;
  end loop;
end $$;

-- «ادخار» carries a target instead of the piggy bank. The old key is replaced
-- wherever it is still stored; a row with no icon at all is filled from the
-- catalog below.
update categories set icon = 'target' where icon = 'piggy';
update categories set icon = 'target' where archived = false and name = 'ادخار' and icon is null;

-- Put the whole catalog in its new order, so the three restored rows sit right
-- after «فواتير» instead of colliding with the numbers 0011 handed out. Rows a
-- person added by hand keep their own order.
update categories c
set sort_order = k.sort_order
from (values
  (0, 'إيجار'), (1, 'فواتير'), (2, 'كهرباء'), (3, 'مياه'), (4, 'غاز'),
  (5, 'إنترنت وموبايل'), (6, 'بقالة وتموينات'), (7, 'فاكهة وخضروات'),
  (8, 'لحوم ودواجن'), (9, 'مواصلات ووقود'), (10, 'صحة وعلاج'),
  (11, 'صيانات'), (12, 'تعليم'), (13, 'جمعيات'), (14, 'أطفال'), (15, 'المنزل'),
  (16, 'مطاعم وطلبات'), (17, 'ترفيه'), (18, 'ملابس'), (19, 'عناية شخصية'),
  (20, 'هدايا'), (21, 'تسوق'), (22, 'اشتراكات'), (23, 'سفر'),
  (24, 'صدقة وزكاة'), (25, 'ادخار'), (26, 'طوارئ'), (27, 'أخرى')
) as k(sort_order, name)
where c.archived = false and c.name = k.name;
