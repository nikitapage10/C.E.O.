import { DAYS, breaks, cooksDinner, dayProtein, dishOf, isOpen, leftoverSlot, lunchDish, mealNamed, needsOf, slotDish, statusOf, stockOf, type Course, type Day, type Ingredient, type LastDay, type Meal, type MealsFile, type Slot, type SkipReason, type StockLevel } from "../../../../api/_haven/mealShape.ts";
import { cookName, shopName } from "./book.ts";

/** The week as plates on a table: what the page draws from the plan, and the two buttons that fill it. All pure. */

export const ROUND = 2 * Math.PI * 49;

export type Plate =
  | { kind: "open" }
  | { kind: "dish"; meal: Meal; name: string; protein: number }
  /** A lunch left over from the night before. */
  | { kind: "left"; meal: Meal; name: string; from: Day; protein: number }
  | { kind: "away"; why: SkipReason | "hellofresh" }
  /** A lunch written in words, with no dish behind it. */
  | { kind: "note"; text: string };

export function plateOf(f: MealsFile, s: Slot, course: Course): Plate {
  if (isOpen(f, s, course)) return { kind: "open" };
  const why = s.skip?.[course];
  if (why) return { kind: "away", why };
  if (course === "dinner") {
    if (s.helloFresh) return { kind: "away", why: "hellofresh" };
    const d = slotDish(f, s);
    return d ? { kind: "dish", meal: d.meal, name: d.meal.name, protein: d.macros.protein } : { kind: "open" };
  }
  const from = leftoverSlot(f, s);
  if (from) {
    const d = slotDish(f, from);
    return d ? { kind: "left", meal: d.meal, name: d.meal.name, from: from.day, protein: d.macros.protein } : { kind: "open" };
  }
  const d = lunchDish(f, s);
  return d ? { kind: "dish", meal: d.meal, name: d.meal.name, protein: d.macros.protein } : { kind: "note", text: s.lunch.text };
}

export const AWAY: Record<SkipReason | "hellofresh", string> = { order: "DoorDash", out: "Eating out", leftovers: "Leftovers", skip: "Nothing", hellofresh: "HelloFresh" };

const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
/** The Monday of the week `now` is in, by the local date. */
export function mondayOf(now: Date): string {
  return ymd(new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7)));
}
/** Which day of the week `now` is: 0 Monday to 6, -1 before the week begins, 7 after it's over. */
export function todayIn(start: string, now: Date): number {
  const at = Math.round((Date.parse(`${ymd(now)}T12:00:00Z`) - Date.parse(`${start}T12:00:00Z`)) / 86_400_000);
  return Math.max(-1, Math.min(7, at));
}
export const dateOf = (start: string, i: number): Date => new Date(Date.parse(`${start}T12:00:00Z`) + i * 86_400_000);

/** How many eat a night's dinner. */
export const eaters = (s: Slot): number => (s.forTwo ? 2 : 1);

/** "4 dinners to cook, 182 g protein a day", from today on. */
export function sumOf(f: MealsFile, from: number): { cook: number; protein: number } {
  const days = (f.week?.slots ?? []).slice(Math.max(0, from)).filter((s) => cooksDinner(s) && slotDish(f, s));
  return { cook: days.length, protein: days.length ? Math.round(days.reduce((n, s) => n + dayProtein(f, s).total, 0) / days.length) : 0 };
}

/* ── What's in the house ── */

export interface House {
  /** By the cook's name for it: 0 out, 1 low, 2 plenty. */
  level: (name: string) => StockLevel;
  /** Everything worth a place on the shelf: the staples, and whatever has been noted. */
  shelf: Array<{ item: string; level: StockLevel }>;
}

const everything = (f: MealsFile): Map<string, Ingredient> => {
  const all = new Map<string, Ingredient>();
  for (const m of f.catalog) if (!m.passed) for (const i of dishOf(f, m).ingredients) if (!all.has(i.item.toLowerCase())) all.set(i.item.toLowerCase(), i);
  return all;
};

export function houseOf(f: MealsFile): House {
  const all = everything(f);
  const by = new Map<string, StockLevel>();
  for (const i of all.values()) by.set(cookName(i.item).toLowerCase(), stockOf(f, i));
  const shelf = [...all.values()].filter((i) => i.pantry || f.stock?.[i.item.toLowerCase()] !== undefined).map((i) => ({ item: i.item, level: stockOf(f, i) }));
  const named = new Set(shelf.map((x) => x.item.toLowerCase()));
  for (const [k, level] of Object.entries(f.stock ?? {})) if (!named.has(k)) shelf.push({ item: k[0]!.toUpperCase() + k.slice(1), level });
  shelf.sort((a, b) => a.item.localeCompare(b.item));
  return { level: (name) => f.stock?.[shopName(name).toLowerCase()] ?? by.get(name.toLowerCase()) ?? 0, shelf };
}

/** What a dish still needs from the store. */
export const missingOf = (f: MealsFile, meal: Meal): Ingredient[] => dishOf(f, meal, meal.mine).ingredients.filter((i) => stockOf(f, i) === 0);

const ROOMS: Array<[string, RegExp]> = [
  ["Pantry", /sauce|paste|crushed|flakes|powder|cumin|beans|oil|vinegar|rice|pasta|panko|seasoning|dried|broth|chips|coconut milk|honey|mustard|capers|olives|peanut|couscous/i],
  ["Freezer", /shrimp|lobster|scallops|frozen|noodle/i],
  ["Fridge", /beef|sirloin|kimchi|onion|egg|butter|romaine|chicken|lemon|parmesan|yogurt|pear|pea|basil|chil|cabbage|lime|cilantro|parsley|pico|cheese|steak|ribeye|picanha|lamb|cream|cucumber|tomato|tzatziki|guac|avocado|sausage|milk|mozz/i],
];
export const roomFor = (item: string): string => ROOMS.find((r) => r[1].test(item))?.[0] ?? "Pantry";
const AISLES: Array<[string, RegExp]> = [
  ["Pantry", /sauce|paste|crushed|flakes|powder|broth|canned|coconut milk|vinegar|mustard|sun-dried|seasoning|old bay|mayo|ketchup|pickle|olives|capers|dried|rice|panko|chips/i],
  ["Freezer", /frozen/i],
  ["Bakery", /\bbuns?\b|\brolls?\b|naan|baguette|pita|tortillas/i],
  ["Meat and seafood", /beef|sirloin|chicken|shrimp|steak|ribeye|picanha|lamb|lobster|scallops|crab|caviar|chorizo|ham\b|chuck|ribs|sausage|pork|turkey|bacon|fish|salmon|tuna/i],
  ["Produce", /garlic|onion|shallot|pear|lemon|lime|romaine|pea|basil|chil|cabbage|cilantro|parsley|cucumber|tomato|avocado|ginger|potato|pepper(?!corn)|spinach|carrot|broccoli|asparagus|apple|banana|lettuce|mushroom|scallion|chives|orange|mint/i],
  ["Dairy and eggs", /egg|butter|parmesan|pecorino|yogurt|cheese|cream|creme|provolone|ricotta|pesto|milk|mozz|tzatziki|kimchi|pico|guac/i],
];
export const AISLE_ORDER = ["Meat and seafood", "Produce", "Dairy and eggs", "Bakery", "Freezer", "Pantry"];
export const aisleOf = (item: string): string => (/^black pepper|^peanut butter/i.test(item) ? "Pantry" : (AISLES.find((a) => a[1].test(item))?.[0] ?? "Pantry"));

/* ── Fill my week, repeat last week ── */

export interface Put {
  day: Day;
  course: Course;
  meal: string;
}

const openFrom = (f: MealsFile, from: number): Array<{ s: Slot; course: Course; i: number }> =>
  (f.week?.slots ?? []).flatMap((s, i) => (i < from ? [] : (["lunch", "dinner"] as const).filter((c) => isOpen(f, s, c)).map((course) => ({ s, course, i }))));

/**
 * A dish for every open place from today on. It leans on what's in the house and what the week already buys, then on
 * what hasn't been had lately, and never puts the same meat on two nights running. Lunches come from the quick ones.
 */
export function fillOf(f: MealsFile, from: number): Put[] {
  const used = new Set((f.week?.slots ?? []).flatMap((s) => (["dinner", "lunch"] as const).flatMap((c) => { const p = plateOf(f, s, c); return p.kind === "dish" ? [p.meal.id] : []; })));
  const last = new Set((f.last ?? []).flatMap((d) => [d.dinner, d.lunch]));
  const bought = new Set(needsOf(f, Math.max(0, from)).map((n) => n.item.toLowerCase()));
  const meat = (m: Meal | undefined) => m?.parts.find((p) => p.role === "protein")?.option ?? null;
  const nights = (f.week?.slots ?? []).map((s) => { const p = plateOf(f, s, "dinner"); return p.kind === "dish" ? meat(p.meal) : null; });
  const out: Put[] = [];
  for (const { s, course, i } of openFrom(f, from)) {
    const fits = f.catalog.filter((m) => m.course === course && !m.passed && !used.has(m.id) && statusOf(f, m) !== "avoid" && !breaks(f.profile.avoid, [m.name]));
    const cost = (m: Meal) => {
      const buy = missingOf(f, m).filter((x) => !bought.has(x.item.toLowerCase())).length;
      const again = course === "dinner" && meat(m) && (nights[i - 1] === meat(m) || nights[i + 1] === meat(m)) ? 4 : 0;
      return buy + again + (m.minutes > 90 ? (i > 4 ? 2 : 50) : 0) + (last.has(m.id) ? 3 : 0) + Math.min(3, m.timesHad) * 0.5 - m.macros.protein / 100;
    };
    const best = fits.sort((a, b) => cost(a) - cost(b) || a.id.localeCompare(b.id))[0];
    if (!best) continue;
    used.add(best.id);
    for (const x of missingOf(f, best)) bought.add(x.item.toLowerCase());
    if (course === "dinner") nights[i] = meat(best);
    out.push({ day: s.day, course, meal: best.id });
  }
  return out;
}

/** Last week's dishes, on the places still open. */
export function repeatOf(f: MealsFile, from: number, last: LastDay[] | undefined = f.last): Put[] {
  return openFrom(f, from).flatMap(({ s, course, i }) => {
    const id = last?.[i]?.[course];
    const m = id ? mealNamed(f, id) : undefined;
    return m && !m.passed ? [{ day: s.day, course, meal: m.id }] : [];
  });
}

/** What cooking this one used up: its fresh food, unless a later meal this week still wants it. */
export function usedUp(f: MealsFile, day: Day, course: Course): Record<string, StockLevel> {
  const w = f.week;
  if (!w) return {};
  const i = DAYS.indexOf(day);
  const d = course === "dinner" ? slotDish(f, w.slots[i]!) : lunchDish(f, w.slots[i]!);
  const later = new Set<string>();
  w.slots.forEach((s, k) => {
    for (const c of ["lunch", "dinner"] as const) {
      if (k < i || (k === i && (c === course || c === "lunch"))) continue;
      const x = plateOf(f, s, c).kind === "dish" ? (c === "dinner" ? slotDish(f, s) : lunchDish(f, s)) : null;
      for (const g of x?.ingredients ?? []) later.add(g.item.toLowerCase());
    }
  });
  return Object.fromEntries((d?.ingredients ?? []).filter((x) => !x.pantry && !later.has(x.item.toLowerCase()) && stockOf(f, x) > 0).map((x) => [x.item, 0 as const]));
}

/** "6:35" for a start `minutes` before seven, with five to spare. */
export function startAt(minutes: number, eat = 19 * 60): string {
  const t = eat - minutes - 5;
  return `${((Math.floor(t / 60) + 11) % 12) + 1}:${String(t % 60).padStart(2, "0")}`;
}
