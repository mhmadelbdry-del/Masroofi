import { CATEGORY_CATALOG } from "./reference-categories";
import type { CategoryKind } from "./types";

/**
 * The three main categories a brand-new household starts with. They are real
 * rows (see migration 0013), so the household can rename them, add more, or
 * remove one; the catalog below only says which of them each sub-category
 * starts under.
 */
export const DEFAULT_GROUPS: { kind: CategoryKind; name: string }[] = [
  { kind: "necessity", name: "ضروريات" },
  { kind: "extra", name: "كماليات" },
  { kind: "unexpected", name: "غير متوقع" },
];

/**
 * What a brand-new household starts with. The list itself lives in
 * `reference-categories.ts`; this is the shape the household-creation insert
 * consumes. Existing households are brought onto it by migrations 0011 and 0012.
 */
export const DEFAULT_CATEGORIES: {
  name: string;
  kind: CategoryKind;
  icon: string;
  monthlyLimit: number;
}[] = CATEGORY_CATALOG.map((category) => ({
  name: category.name,
  kind: category.kind,
  icon: category.icon,
  monthlyLimit: category.monthlyLimit,
}));
