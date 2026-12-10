import type { CategoryKind } from "./types";

/**
 * The one list of categories the app ships with, in display order.
 *
 * A new household is seeded from this list once (see `DEFAULT_CATEGORIES`).
 * Existing households are brought onto it by `migrations/0011_category_cleanup.sql`
 * (the 25-name list) and `migrations/0012_restore_utilities_and_rename_health.sql`
 * (which gives كهرباء / مياه / غاز back their own rows, renames «علاج وصيدلية» to
 * «صحة وعلاج» and moves «ادخار» off the piggy bank), which keep the same names —
 * the lists are mirrors, so change them together.
 *
 * Renaming a category in the app changes that household's row only. It never
 * edits this list, and the stored icon travels with the row, so a rename cannot
 * change or lose an icon.
 */
export type CategorySeed = {
  name: string;
  kind: CategoryKind;
  /** Key into CATEGORY_ICONS in ./category-icons. */
  icon: string;
  /** Starting monthly limit for a brand-new household. */
  monthlyLimit: number;
};

export const CATEGORY_CATALOG: CategorySeed[] = [
  // ضروريات
  { name: "إيجار", kind: "necessity", icon: "building", monthlyLimit: 0 },
  { name: "فواتير", kind: "necessity", icon: "receipt", monthlyLimit: 2000 },
  { name: "كهرباء", kind: "necessity", icon: "zap", monthlyLimit: 0 },
  { name: "مياه", kind: "necessity", icon: "droplet", monthlyLimit: 0 },
  { name: "غاز", kind: "necessity", icon: "flame", monthlyLimit: 0 },
  { name: "إنترنت وموبايل", kind: "necessity", icon: "wifi", monthlyLimit: 0 },
  { name: "بقالة وتموينات", kind: "necessity", icon: "basket", monthlyLimit: 2800 },
  { name: "فاكهة وخضروات", kind: "necessity", icon: "carrot", monthlyLimit: 0 },
  { name: "لحوم ودواجن", kind: "necessity", icon: "beef", monthlyLimit: 1200 },
  { name: "مواصلات ووقود", kind: "necessity", icon: "car", monthlyLimit: 900 },
  { name: "صحة وعلاج", kind: "necessity", icon: "pill", monthlyLimit: 800 },
  { name: "صيانات", kind: "necessity", icon: "wrench", monthlyLimit: 1000 },
  { name: "تعليم", kind: "necessity", icon: "graduation", monthlyLimit: 0 },
  { name: "جمعيات", kind: "necessity", icon: "handcoins", monthlyLimit: 0 },
  { name: "أطفال", kind: "necessity", icon: "baby", monthlyLimit: 0 },
  { name: "المنزل", kind: "necessity", icon: "house", monthlyLimit: 0 },
  // كماليات
  { name: "مطاعم وطلبات", kind: "extra", icon: "utensils", monthlyLimit: 2000 },
  { name: "ترفيه", kind: "extra", icon: "gamepad", monthlyLimit: 0 },
  { name: "ملابس", kind: "extra", icon: "shirt", monthlyLimit: 0 },
  { name: "عناية شخصية", kind: "extra", icon: "user", monthlyLimit: 700 },
  { name: "هدايا", kind: "extra", icon: "gift", monthlyLimit: 0 },
  { name: "تسوق", kind: "extra", icon: "bag", monthlyLimit: 0 },
  { name: "اشتراكات", kind: "extra", icon: "repeat", monthlyLimit: 0 },
  { name: "سفر", kind: "extra", icon: "plane", monthlyLimit: 0 },
  { name: "صدقة وزكاة", kind: "extra", icon: "handheart", monthlyLimit: 0 },
  { name: "ادخار", kind: "extra", icon: "target", monthlyLimit: 0 },
  // غير متوقع
  { name: "طوارئ", kind: "unexpected", icon: "siren", monthlyLimit: 0 },
  { name: "أخرى", kind: "unexpected", icon: "ellipsis", monthlyLimit: 0 },
];

/**
 * Every old name that has to end up on a canonical row, including each canonical
 * name mapping to itself (that is what collapses two rows that share a name).
 *
 * Mirrors the pairs in `0011_category_cleanup.sql`, as amended by
 * `0012_restore_utilities_and_rename_health.sql`: 0011 folded كهرباء / مياه / غاز into
 * «فواتير», and 0012 gives each of them its own canonical row again and renames
 * «علاج وصيدلية» to «صحة وعلاج». The test in
 * `tests/category-cleanup.test.mjs` checks the 0011 end state; the 0012 test
 * checks the restored one.
 */
export const CATEGORY_MERGES: { from: string; to: string }[] = [
  ...CATEGORY_CATALOG.map((category) => ({ from: category.name, to: category.name })),
  { from: "بقالة", to: "بقالة وتموينات" },
  { from: "طعام", to: "بقالة وتموينات" },
  { from: "علاج", to: "صحة وعلاج" },
  { from: "صحة", to: "صحة وعلاج" },
  { from: "علاج وصيدلية", to: "صحة وعلاج" },
  { from: "مواصلات", to: "مواصلات ووقود" },
  { from: "إنترنت", to: "إنترنت وموبايل" },
  { from: "موبايل", to: "إنترنت وموبايل" },
  { from: "مطاعم", to: "مطاعم وطلبات" },
  { from: "كماليات ومطاعم", to: "مطاعم وطلبات" },
  { from: "شخصي", to: "عناية شخصية" },
  { from: "صيانة", to: "صيانات" },
  { from: "طوارئ وتصليحات", to: "صيانات" },
  { from: "ثقافة وكتب", to: "ترفيه" },
  { from: "صدقة / زكاة", to: "صدقة وزكاة" },
];
