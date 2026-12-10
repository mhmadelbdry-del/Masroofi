import { CATEGORY_CATALOG } from "./reference-categories";
import type { CategoryKind } from "./types";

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
