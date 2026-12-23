import { COMPONENTS, DAYS, allComponents, dishOf, lunchDish, portionsOf, slotDish, type Course, type Custom, type Day, type Dish, type Ingredient, type Meal, type MealEdit, type MealsFile, type Slot, type SubEdit, type Unit } from "../../../../api/_haven/mealShape.ts";
import { BY, standIns, type Ing, type IngRole, type Plan, type Recipe, type StandIn } from "./cooking.js";

/**
 * Between the plan and the cooking. The plan (api/_haven/mealShape.ts) names food as a shop does ("Ground beef 85/15");
 * the acted-out recipes (recipes.js, method.js) name it as a cook does ("Ground beef"). This is the one place that knows
 * both, turns a night into what the cook view needs, and turns a change made while cooking back into plan edits.
 */

const SHOP: Record<string, string> = {
  "Ground beef": "Ground beef 85/15",
  Sirloin: "Sirloin steak",
  "Chicken thighs": "Chicken thighs, boneless",
  Pita: "Pita bread",
  Tomatoes: "Tomato",
  Cabbage: "Green cabbage",
  Ribeye: "Ribeye steak",
  "Strip steak": "NY strip steak",
  Picanha: "Picanha (sirloin cap)",
  Shrimp: "Raw shrimp 16/20",
  "Lobster tail": "Lobster tail, 5 oz",
};
const COOK: Record<string, string> = { ...Object.fromEntries(Object.entries(SHOP).map(([a, b]) => [b.toLowerCase(), a])), "shredded mexican cheese": "Shredded cheese" };
export const cookName = (item: string): string => COOK[item.toLowerCase()] ?? item;
export const shopName = (name: string): string => SHOP[name] ?? name;

/** Whether a cook's name and a shop's item are the same food ("Lobster meat" is bought as tails). */
export const sameFood = (name: string, item: string): boolean => cookName(item) === name || shopName(name).toLowerCase() === item.toLowerCase() || (name === "Lobster meat" && /^lobster/i.test(item));

export const SIZES = [
  [0.75, "Small"],
  [1, "Usual"],
  [1.25, "Big"],
] as const;
const HEAT = ["mild", "medium", "hot"] as const;

/** The ingredients as the plan writes them, for a dish as written, with what each is to it. */
function writtenIng(f: MealsFile, meal: Meal): Array<{ i: Ingredient; role: IngRole; part: number }> {
  const parts = meal.parts.flatMap((p, k) => (allComponents(f).find((c) => c.id === p.option)?.ingredients ?? []).map((i) => ({ i, role: p.role as IngRole, part: k })));
  return [...parts, ...meal.ingredients.map((i) => ({ i, role: "more" as IngRole, part: -1 }))];
}

/** A dish as the cook view reads it: acted out when the book knows it, else in the plan's own words. */
export function recipeOf(f: MealsFile, meal: Meal, dish?: Dish | null, own = false): Recipe {
  const heat = Math.max(0, HEAT.indexOf(meal.spice));
  const face = { id: meal.id, name: meal.name, from: meal.cuisine, min: meal.minutes, say: meal.blurb, p: meal.macros.protein, c: meal.macros.carbs, k: meal.macros.kcal };
  const book = BY[meal.id];
  if (book && !own && !leftOut(f, meal, book)) return { ...book, ...face };
  const roleOf = new Map(writtenIng(f, meal).map((x) => [x.i.item, x.role]));
  const ing = own && dish ? dish.ingredients.map((i): Ing => [cookName(i.item), i.qty, i.unit, roleOf.get(i.item) ?? "more"]) : writtenIng(f, meal).map(({ i, role }): Ing => [cookName(i.item), i.qty, i.unit, role]);
  const seen = new Set<string>();
  return { ...face, heat, ing: ing.filter((x) => !seen.has(x[0]) && seen.add(x[0])), written: (dish ?? dishOf(f, meal)).meal.steps };
}

/** The catalog's recipe has moved on from the book's: a main part isn't the same any more. */
const leftOut = (f: MealsFile, meal: Meal, book: Recipe): boolean => {
  const names = book.ing.map((x) => x[0]);
  return writtenIng(f, meal).some(({ i, role }) => (role === "protein" || role === "carb") && !names.some((n) => sameFood(n, i.item)));
};

export interface Served {
  recipe: Recipe;
  plan: Plan;
}

/** What a night (or a lunch) looks like in the cook view. Null when there's nothing of its own to cook. */
export function servedOf(f: MealsFile, s: Slot, course: Course): Served | null {
  const d = course === "dinner" ? slotDish(f, s) : lunchDish(f, s);
  if (!d || !f.week) return null;
  const c = (course === "dinner" ? s.custom : s.lunch.custom) ?? {};
  return serve(f, d, c, course === "dinner" ? (portionsOf(f.week)[DAYS.indexOf(s.day)] ?? 1) : (c.n ?? 1));
}

function serve(f: MealsFile, d: Dish, c: Custom, n: number): Served {
  const recipe = recipeOf(f, f.catalog.find((m) => m.id === d.meal.id)!, d, !!c.recipe);
  const sub: Plan["sub"] = {};
  if (!c.recipe) {
    const names = new Set(recipe.ing.map((x) => x[0]));
    const put = (was: string, now: Ingredient | null) => {
      if (!names.has(was)) return;
      if (!now) return void (sub[was] = "out");
      const role = recipe.ing.find((x) => x[0] === was)![3];
      const to = cookName(now.item);
      sub[was] = standIns(was, role).find((o) => o.to === to) ?? { to, qty: now.qty, unit: now.unit, note: "" };
    };
    for (const p of d.parts) if (p.base && p.now && p.base.id !== p.now.id) p.base.ingredients.forEach((i, k) => put(cookName(i.item), p.now!.ingredients[k] ?? null));
    for (const [was, now] of Object.entries(c.sub ?? {})) put(recipe.ing.map((x) => x[0]).find((x) => sameFood(x, was) || x.toLowerCase() === was) ?? "", now);
  }
  return { recipe, plan: { n: Math.min(6, n), size: d.portion, heat: Math.max(0, HEAT.indexOf(d.spice)), sub } };
}

/** A dish from the rack, on no day yet, in the version he keeps. */
export const looseOf = (f: MealsFile, meal: Meal): Served => serve(f, dishOf(f, meal, meal.mine), meal.mine ?? {}, 1);

const at = (day: Day, course: Course, cooking: boolean) => ({ op: "customize" as const, day, ...(course === "lunch" && { course }), ...(cooking && { cooking: true as const }) });

/** The plan edits for a change made in the cook view. */
export const portionsEdit = (day: Day, course: Course, n: number, cooking: boolean): MealEdit => ({ ...at(day, course, cooking), n });
export const sizeEdit = (day: Day, course: Course, size: number, cooking: boolean): MealEdit => ({ ...at(day, course, cooking), portion: size });
export const heatEdit = (day: Day, course: Course, heat: number, cooking: boolean): MealEdit => ({ ...at(day, course, cooking), spice: HEAT[heat]! });

/** One ingredient swapped (`to`), left out ("out") or back as written (null). */
export function subEdits(f: MealsFile, s: Slot, course: Course, name: string, to: StandIn | "out" | null, cooking: boolean): MealEdit[] {
  const meal = f.catalog.find((m) => m.id === (course === "dinner" ? s.meal : s.lunch.meal));
  if (!meal) return [];
  const c = (course === "dinner" ? s.custom : s.lunch.custom) ?? {};
  const was = writtenIng(f, meal).find((x) => sameFood(name, x.i.item));
  if (!was) return [];
  const key = was.i.item.toLowerCase();
  const go = at(s.day, course, cooking);
  const out: MealEdit[] = [];
  const part = was.part >= 0 ? meal.parts[was.part] : undefined;
  if (part && c.parts?.[String(was.part)]) out.push({ ...go, part: { index: was.part, option: part.option } });
  if (c.sub && key in c.sub) out.push({ ...go, sub: { item: key, undo: true } });
  if (to === null) return out;
  // A whole part for another whole part keeps its protein and carbs counted right.
  const alone = part && COMPONENTS.find((x) => x.id === part.option)?.ingredients.length === 1;
  const comp = to !== "out" && alone ? COMPONENTS.find((x) => x.role === part.role && x.ingredients.length === 1 && cookName(x.ingredients[0]!.item) === to.to) : undefined;
  if (comp) return [...out, { ...go, part: { index: was.part, option: comp.id } }];
  const sub: SubEdit = { item: key, to: to === "out" ? null : { item: shopName(to.to), qty: Math.round((to.qty ?? was.i.qty * (to.k ?? 1)) * 100) / 100, unit: (to.unit ?? was.i.unit) as Unit } };
  return [...out, { ...go, sub }];
}
