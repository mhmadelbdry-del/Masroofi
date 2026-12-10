import {
  Baby,
  Beef,
  Building2,
  Car,
  Carrot,
  Droplets,
  Ellipsis,
  Flame,
  Gamepad2,
  Gift,
  GraduationCap,
  HandCoins,
  HandHeart,
  House,
  LayoutGrid,
  Pill,
  Plane,
  ReceiptText,
  Repeat,
  Shirt,
  ShoppingBag,
  ShoppingBasket,
  Siren,
  Target,
  User,
  UtensilsCrossed,
  Wifi,
  Wrench,
  Zap,
  type LucideIcon,
} from "lucide-react";
import type { Category } from "./types";

/**
 * Every icon a category can carry. The `key` is what is stored in
 * `categories.icon`, so a category keeps its icon when it is renamed.
 */
export const CATEGORY_ICONS: { key: string; label: string; Icon: LucideIcon }[] = [
  { key: "basket", label: "بقالة", Icon: ShoppingBasket },
  { key: "carrot", label: "فاكهة وخضروات", Icon: Carrot },
  { key: "beef", label: "لحوم", Icon: Beef },
  { key: "utensils", label: "مطاعم", Icon: UtensilsCrossed },
  { key: "receipt", label: "فواتير", Icon: ReceiptText },
  { key: "zap", label: "كهرباء", Icon: Zap },
  { key: "droplet", label: "مياه", Icon: Droplets },
  { key: "flame", label: "غاز", Icon: Flame },
  { key: "building", label: "إيجار وعقار", Icon: Building2 },
  { key: "wifi", label: "إنترنت وموبايل", Icon: Wifi },
  { key: "car", label: "مواصلات", Icon: Car },
  { key: "pill", label: "علاج", Icon: Pill },
  { key: "wrench", label: "صيانة", Icon: Wrench },
  { key: "graduation", label: "تعليم", Icon: GraduationCap },
  { key: "handcoins", label: "جمعيات", Icon: HandCoins },
  { key: "baby", label: "أطفال", Icon: Baby },
  { key: "house", label: "المنزل", Icon: House },
  { key: "gamepad", label: "ترفيه", Icon: Gamepad2 },
  { key: "shirt", label: "ملابس", Icon: Shirt },
  { key: "user", label: "عناية شخصية", Icon: User },
  { key: "gift", label: "هدايا", Icon: Gift },
  { key: "bag", label: "تسوق", Icon: ShoppingBag },
  { key: "repeat", label: "اشتراكات", Icon: Repeat },
  { key: "plane", label: "سفر", Icon: Plane },
  { key: "handheart", label: "صدقة وزكاة", Icon: HandHeart },
  { key: "target", label: "ادخار", Icon: Target },
  { key: "siren", label: "طوارئ", Icon: Siren },
  { key: "ellipsis", label: "أخرى", Icon: Ellipsis },
];

const BY_KEY = new Map(CATEGORY_ICONS.map((entry) => [entry.key, entry.Icon]));

/**
 * Fallback for rows saved before icons were stored, and for categories a person
 * typed in by hand. Renaming a category never reaches this: its icon is stored.
 */
const NAME_HINTS: [RegExp, string][] = [
  [/بقالة|تموين|سوبر/, "basket"],
  [/فاكهة|خضار/, "carrot"],
  [/لحوم|دواجن|فراخ/, "beef"],
  [/مطاعم|طلبات|طعام/, "utensils"],
  [/كهرباء/, "zap"],
  [/مياه|ماء/, "droplet"],
  [/غاز/, "flame"],
  [/فاتورة|فواتير/, "receipt"],
  [/إيجار|ايجار|عقار/, "building"],
  [/إنترنت|انترنت|موبايل|نت/, "wifi"],
  [/مواصلات|وقود|بنزين/, "car"],
  [/علاج|صحة|دواء|صيدلية/, "pill"],
  [/صيان|تصليح/, "wrench"],
  [/تعليم|مدرسة|دروس/, "graduation"],
  [/جمعي/, "handcoins"],
  [/أطفال|اطفال|بيبي/, "baby"],
  [/المنزل|بيت/, "house"],
  [/ترفيه|ثقافة|كتب|لعب/, "gamepad"],
  [/ملابس|هدوم/, "shirt"],
  [/شخصي|عناية/, "user"],
  [/هدايا|هدية/, "gift"],
  [/تسوق|شراء/, "bag"],
  [/اشتراك/, "repeat"],
  [/سفر|طيران/, "plane"],
  [/صدقة|زكاة/, "handheart"],
  [/ادخار|توفير/, "target"],
  [/طوارئ/, "siren"],
];

export function isCategoryIconKey(value: string | null | undefined): boolean {
  return Boolean(value && BY_KEY.has(value));
}

/** Best icon key for a name that has no stored icon yet (a hand-typed category). */
export function guessCategoryIconKey(name: string): string {
  const hint = NAME_HINTS.find(([pattern]) => pattern.test(name));
  return hint?.[1] ?? "ellipsis";
}

/** The icon for a category: its stored one, else a name guess, else the grid. */
export function resolveCategoryIcon(category: Pick<Category, "name" | "icon">): LucideIcon {
  if (category.icon) {
    const stored = BY_KEY.get(category.icon);
    if (stored) return stored;
  }
  const hint = NAME_HINTS.find(([pattern]) => pattern.test(category.name));
  return (hint && BY_KEY.get(hint[1])) ?? LayoutGrid;
}
