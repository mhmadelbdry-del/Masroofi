-- 0011: one clean, deduplicated category list per household, plus a stored icon
-- per category so renaming a category never changes or loses its icon.
--
-- Nothing is deleted. Duplicates and renamed leftovers are merged into the
-- surviving row through archive_expense_category() from 0008, which moves every
-- expense first and only then archives the source. The survivor keeps the
-- largest monthly limit of the merged set, and a bank-bridge device that pointed
-- at a merged row follows it to the survivor.
--
-- Idempotent: canonical rows use deterministic ids, every insert is guarded by
-- name, and every merge only touches rows that are still active, so a second run
-- changes nothing.

alter table categories add column if not exists icon text;

drop table if exists _cat_catalog;
create temporary table _cat_catalog (
  sort_order int not null,
  name text not null,
  kind text not null,
  icon text not null,
  monthly_limit numeric(12,2) not null
);

insert into _cat_catalog (sort_order, name, kind, icon, monthly_limit) values
  -- ضروريات
  (0,  'إيجار',            'necessity',  'building',   0),
  (1,  'فواتير',           'necessity',  'receipt',    2000),
  (2,  'إنترنت وموبايل',   'necessity',  'wifi',       0),
  (3,  'بقالة وتموينات',   'necessity',  'basket',     2800),
  (4,  'فاكهة وخضروات',    'necessity',  'carrot',     0),
  (5,  'لحوم ودواجن',      'necessity',  'beef',       1200),
  (6,  'مواصلات ووقود',    'necessity',  'car',        900),
  (7,  'علاج وصيدلية',     'necessity',  'pill',       800),
  (8,  'صيانات',           'necessity',  'wrench',     1000),
  (9,  'تعليم',            'necessity',  'graduation', 0),
  (10, 'جمعيات',           'necessity',  'handcoins',  0),
  (11, 'أطفال',            'necessity',  'baby',       0),
  (12, 'المنزل',           'necessity',  'house',      0),
  -- كماليات
  (13, 'مطاعم وطلبات',     'extra',      'utensils',   2000),
  (14, 'ترفيه',            'extra',      'gamepad',    0),
  (15, 'ملابس',            'extra',      'shirt',      0),
  (16, 'عناية شخصية',      'extra',      'user',       700),
  (17, 'هدايا',            'extra',      'gift',       0),
  (18, 'تسوق',             'extra',      'bag',        0),
  (19, 'اشتراكات',         'extra',      'repeat',     0),
  (20, 'سفر',              'extra',      'plane',      0),
  (21, 'صدقة وزكاة',       'extra',      'handheart',  0),
  (22, 'ادخار',            'extra',      'piggy',      0),
  -- غير متوقع
  (23, 'طوارئ',            'unexpected', 'siren',      0),
  (24, 'أخرى',             'unexpected', 'ellipsis',   0);

-- Icons for rows that predate the column, current names and old ones alike.
update categories c
set icon = m.icon
from (values
  ('إيجار','building'), ('فواتير','receipt'), ('إنترنت وموبايل','wifi'),
  ('بقالة وتموينات','basket'), ('فاكهة وخضروات','carrot'), ('لحوم ودواجن','beef'),
  ('مواصلات ووقود','car'), ('علاج وصيدلية','pill'), ('صيانات','wrench'),
  ('تعليم','graduation'), ('جمعيات','handcoins'), ('أطفال','baby'), ('المنزل','house'),
  ('مطاعم وطلبات','utensils'), ('ترفيه','gamepad'), ('ملابس','shirt'),
  ('عناية شخصية','user'), ('هدايا','gift'), ('تسوق','bag'), ('اشتراكات','repeat'),
  ('سفر','plane'), ('صدقة وزكاة','handheart'), ('ادخار','piggy'),
  ('طوارئ','siren'), ('أخرى','ellipsis'),
  ('بقالة','basket'), ('طعام','utensils'), ('علاج','pill'), ('صحة','pill'),
  ('مواصلات','car'), ('كهرباء','receipt'), ('غاز','receipt'), ('مياه','receipt'),
  ('إنترنت','wifi'), ('موبايل','wifi'), ('مطاعم','utensils'), ('كماليات ومطاعم','utensils'),
  ('شخصي','user'), ('صيانة','wrench'), ('طوارئ وتصليحات','wrench'),
  ('ثقافة وكتب','gamepad'), ('صدقة / زكاة','handheart')
) as m(name, icon)
where c.icon is null and c.name = m.name;

do $$
declare
  h record;
  canon record;
  pair record;
  src record;
  canon_id text;
  tgt_id text;
  tgt_limit numeric(12,2);
begin
  for h in select id from households loop
    -- 1. Make sure every canonical category exists, once, with a stable id.
    for canon in select * from _cat_catalog order by sort_order loop
      canon_id :=
        substr(md5(h.id || ':category:' || canon.name), 1, 8) || '-' ||
        substr(md5(h.id || ':category:' || canon.name), 9, 4) || '-4' ||
        substr(md5(h.id || ':category:' || canon.name), 14, 3) || '-a' ||
        substr(md5(h.id || ':category:' || canon.name), 18, 3) || '-' ||
        substr(md5(h.id || ':category:' || canon.name), 21, 12);

      if not exists (select 1 from categories where id = canon_id)
         and not exists (
           select 1 from categories c
           where c.household_id = h.id and c.name = canon.name and c.archived = false
         )
      then
        insert into categories (id, household_id, name, kind, monthly_limit, sort_order, icon)
        values (canon_id, h.id, canon.name, canon.kind, canon.monthly_limit, canon.sort_order, canon.icon);
      end if;
    end loop;

    -- 2. Fold every old or duplicated row into its canonical survivor.
    for pair in
      select * from (values
        -- a canonical name folds any extra row that carries the same name
        ('إيجار','إيجار'), ('فواتير','فواتير'), ('إنترنت وموبايل','إنترنت وموبايل'),
        ('بقالة وتموينات','بقالة وتموينات'), ('فاكهة وخضروات','فاكهة وخضروات'),
        ('لحوم ودواجن','لحوم ودواجن'), ('مواصلات ووقود','مواصلات ووقود'),
        ('علاج وصيدلية','علاج وصيدلية'), ('صيانات','صيانات'), ('تعليم','تعليم'),
        ('جمعيات','جمعيات'), ('أطفال','أطفال'), ('المنزل','المنزل'),
        ('مطاعم وطلبات','مطاعم وطلبات'), ('ترفيه','ترفيه'), ('ملابس','ملابس'),
        ('عناية شخصية','عناية شخصية'), ('هدايا','هدايا'), ('تسوق','تسوق'),
        ('اشتراكات','اشتراكات'), ('سفر','سفر'), ('صدقة وزكاة','صدقة وزكاة'),
        ('ادخار','ادخار'), ('طوارئ','طوارئ'), ('أخرى','أخرى'),
        -- old names from before the 2026-08-30 rename
        ('بقالة','بقالة وتموينات'), ('طعام','بقالة وتموينات'),
        ('علاج','علاج وصيدلية'), ('صحة','علاج وصيدلية'),
        ('مواصلات','مواصلات ووقود'),
        ('كهرباء','فواتير'), ('غاز','فواتير'), ('مياه','فواتير'),
        ('إنترنت','إنترنت وموبايل'), ('موبايل','إنترنت وموبايل'),
        ('مطاعم','مطاعم وطلبات'), ('كماليات ومطاعم','مطاعم وطلبات'),
        ('شخصي','عناية شخصية'),
        ('صيانة','صيانات'), ('طوارئ وتصليحات','صيانات'),
        ('ثقافة وكتب','ترفيه'),
        ('صدقة / زكاة','صدقة وزكاة')
      ) as t(source_name, target_name)
    loop
      select c.id, c.monthly_limit into tgt_id, tgt_limit
      from categories c
      where c.household_id = h.id and c.name = pair.target_name and c.archived = false
      order by c.sort_order, c.id
      limit 1;

      if tgt_id is null then
        continue;
      end if;

      for src in
        select c.id, c.monthly_limit
        from categories c
        where c.household_id = h.id
          and c.name = pair.source_name
          and c.archived = false
          and c.id <> tgt_id
        order by c.sort_order, c.id
      loop
        perform archive_expense_category(h.id, src.id, tgt_id);
        update bank_bridge_devices set category_id = tgt_id where category_id = src.id;

        if src.monthly_limit > tgt_limit then
          tgt_limit := src.monthly_limit;
          update categories set monthly_limit = tgt_limit where id = tgt_id;
        end if;
      end loop;
    end loop;

    -- 3. Give the canonical rows their catalog order; custom rows keep theirs.
    update categories c
    set sort_order = k.sort_order
    from _cat_catalog k
    where c.household_id = h.id and c.archived = false and c.name = k.name;
  end loop;
end $$;

-- A device whose category was archived (here or earlier) waits for the person
-- to pick again instead of pointing at a dead row.
update bank_bridge_devices d
set category_id = null
where d.category_id is not null
  and exists (select 1 from categories c where c.id = d.category_id and c.archived);

drop table _cat_catalog;
