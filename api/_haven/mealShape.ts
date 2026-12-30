/**
 * The Haven Kitchen's meal planner (#678): the shapes, the reader that checks every file and body as untrusted data,
 * and the pure edits. No I/O and nothing Node-only, so the server (api/_haven/meals.ts) and the Desk
 * (rooms/haven/web/kitchen) run the very same `applyEdit`: the Desk shows an edit at once and the
 * server's answer replaces it.
 *
 * One file holds it all (`haven/meals.json` in the private store, passkey-only):
 *   - the taste profile: the protein goal, the budget (only ever in the store), the top-up, what to avoid (`avoid`, with an `unless`, so "no
 *     avocado unless it's guac with chips" is one rule), likes and plain rules;
 *   - the catalog: every meal, its own ingredients, its swappable parts (protein, carb, side: ids in the component
 *     library), its macros as built, a photo id, how often it was had, and whether Nikita passed on it;
 *   - the week: seven slots, each a meal with two backups, lunch, for two, HelloFresh, in the cart, and how it was
 *     customized (`custom`: a part swapped for another component, the portion, the spice);
 *   - lunches (#719): a catalog meal with `course: "lunch"` is a quick lunch (a salad, a cook-yourself lunch). A day's
 *     lunch is last night's leftovers (`leftoverOf`: that dinner is cooked one portion bigger) or one of those, with
 *     its own two backups. A file from before lunches (every meal a dinner, lunches as plain text) reads as it was;
 *   - one Undo.
 *
 * The swap model (Nikita, 07:57Z, "change out the grains or the carbs... really customizable"): a meal's protein, carb
 * and side are parts that point into the component library (COMPONENTS, plus any `components` the file adds). Swapping
 * a part takes the old component's ingredients out and the new one's in, and moves the macros by the difference, so
 * the protein ring and the shopping list follow at once. Talk to edit (PR2) drives the same `customize` edit. A
 * customized night shows "photo pending" until the week is confirmed; `confirm` queues those nights in
 * `week.photoQueue`, the hook the photo library (#687) reads to make each one's own picture (`slot.photo`).
 *
 * Underscore folder: Vercel never serves it as a function.
 */

import { completeSteps, orderSteps } from "./cookSteps.js";

export const DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;
export type Day = (typeof DAYS)[number];
export const DAY_NAME: Record<Day, string> = { mon: "Monday", tue: "Tuesday", wed: "Wednesday", thu: "Thursday", fri: "Friday", sat: "Saturday", sun: "Sunday" };
export const ROLES = ["protein", "carb", "side"] as const;
export type Role = (typeof ROLES)[number];
export const SPICES = ["mild", "medium", "hot"] as const;
export type Spice = (typeof SPICES)[number];
export const PORTIONS = [0.75, 1, 1.25, 1.5] as const;
export const UNITS = ["lb", "oz", "cup", "tbsp", "tsp", "each", "clove", "can", "jar", "pack", "bunch", "slice", "tub", "bag", "bottle"] as const;
export type Unit = (typeof UNITS)[number];

export interface Macros {
  protein: number;
  carbs: number;
  fat: number;
  kcal: number;
}

export interface Ingredient {
  item: string;
  /** For one portion. */
  qty: number;
  unit: Unit;
  /** A staple kept in the kitchen (salt, oil): shown in the recipe, never sent to the list. */
  pantry?: boolean;
}

/** A swappable piece of a meal: its ingredients and macros for one portion. */
export interface Component {
  id: string;
  role: Role;
  name: string;
  ingredients: Ingredient[];
  macros: Macros;
}

export interface Part {
  role: Role;
  /** A component id. */
  option: string;
}

export type MealSource = "seed" | "desk" | "skippy";
export const COURSES = ["dinner", "lunch"] as const;
export type Course = (typeof COURSES)[number];

export interface Meal {
  id: string;
  name: string;
  cuisine: string;
  minutes: number;
  blurb: string;
  steps: string[];
  /** Everything but the parts (sauce, aromatics, toppings), for one portion. */
  ingredients: Ingredient[];
  parts: Part[];
  /** The whole meal as built, parts included, for one portion. */
  macros: Macros;
  spice: Spice;
  /** The photo's id in the photo library (#687, api/_haven/photos.ts), or null. */
  photo: string | null;
  timesHad: number;
  lastHad: string | null;
  passed: boolean;
  source: MealSource;
  /** A dinner (the default, and every meal in a file from before #719) or a quick lunch. */
  course: Course;
  /** Nikita's own version ("Keep it that way"): what a night or a lunch starts from when this meal goes on the table. */
  mine?: Custom;
}

export interface Custom {
  /** Part index → component id. */
  parts?: Record<string, string>;
  portion?: number;
  spice?: Spice;
  /** The night's own recipe edits (#1027, Skippy's meals_recipe): steps, added and dropped ingredients. */
  recipe?: RecipeEdit;
  /** How many portions go in the pan, when it isn't what the table needs (one, two for two, one per leftover lunch). */
  n?: number;
  /** An ingredient swapped for another or left out (null), by its name as written, lower case. Amounts are for one portion. */
  sub?: Record<string, Ingredient | null>;
}

/** The most portions one night is cooked in. */
export const COOK_MAX = 6;

/**
 * One night's recipe as edited (#1027): what Nikita changed by voice in cook mode or the Kitchen ("add a homemade
 * pico", "no avocado"). Only this night changes; the catalog's recipe stays as written.
 */
export interface RecipeEdit {
  /** The night's steps, in place of the recipe's, once a step was added, changed or taken out. */
  steps?: string[];
  /** Ingredients added for the night, for one portion. */
  add?: Ingredient[];
  /** Ingredients taken out: any of the meal's or its parts' ingredients whose name has one of these words. */
  drop?: string[];
}

/** The most steps a night's edited recipe keeps, and the longest step. */
export const RECIPE_STEPS_MAX = 16;
export const STEP_MAX = 240;

/** Where a week is in the process (#1027): a draft (the shopping follows an edit) or finalized (only the recipe changes). */
export type WeekStage = "draft" | "finalized";
export const weekStage = (w: { confirmedAt: string | null } | null | undefined): WeekStage => (w?.confirmedAt ? "finalized" : "draft");

export interface Lunch {
  text: string;
  /** What it counts when nothing better is known (a plain-text lunch, leftovers from a HelloFresh night). */
  protein: number;
  /** The day index whose dinner it's left over from: that dinner is cooked one portion bigger. */
  leftoverOf: number | null;
  /** What it needs from the store beyond the leftovers, for the one lunch. */
  shop: Ingredient[];
  /** A quick lunch from the catalog (`course: "lunch"`), or null: leftovers or a plain-text lunch (#719). */
  meal: string | null;
  /** Two other quick lunches to swap in. */
  backups: string[];
  /** The lunch's own changes, like a dinner's. */
  custom?: Custom;
}

/**
 * Why a meal is skipped (#788): no reason given, eating out, leftovers from somewhere else, or ordered in from DoorDash
 * (#1195, phase 2: Cook offers Order now for it, and the weekends can default to it, `Profile.orderIn`).
 */
export const SKIP_REASONS = ["skip", "out", "leftovers", "order"] as const;
export type SkipReason = (typeof SKIP_REASONS)[number];
export const SKIP_NAME: Record<SkipReason, string> = { skip: "Skipped", out: "Eating out", leftovers: "Leftovers", order: "Order in" };
/** A day's skipped meals (#788): a course is skipped when it has a reason. Like a HelloFresh night, nothing to cook or buy. */
export type Skip = Partial<Record<Course, SkipReason>>;

export interface Slot {
  day: Day;
  meal: string;
  backups: string[];
  lunch: Lunch;
  forTwo: boolean;
  helloFresh: boolean;
  inCart: boolean;
  custom: Custom;
  /** This night's own photo from the photo library (#687) for a customized meal, else null. */
  photo: string | null;
  /** The day's skipped meals (#788); absent when nothing is skipped (and in every file from before skips). */
  skip?: Skip;
}

/** Whether a day's dinner is skipped (#788). */
export const dinnerSkipped = (s: Slot): boolean => !!s.skip?.dinner;
/** Whether a day's lunch is skipped (#788). */
export const lunchSkipped = (s: Slot): boolean => !!s.skip?.lunch;
/** Whether a night's dinner is cooked from the plan: not HelloFresh's and not skipped (#788). The cart is separate. */
export const cooksDinner = (s: Slot): boolean => !s.helloFresh && !dinnerSkipped(s);
/** Whether a day's meal is ordered in (#1195): skipped with the reason "order", so nothing is cooked or bought for it. */
export const ordersIn = (s: Slot, course: Course): boolean => s.skip?.[course] === "order";

/** The weekend, for order-in's default (#1195): Saturday and Sunday. */
export const WEEKEND: readonly Day[] = ["sat", "sun"];

/** A DoorDash store remembered for a day's meal (#1195): its numeric id (the CLI's `--store-id`) and its name. */
export interface OrderStore {
  id: string;
  name: string;
}

/** A day's meal as a key, "sat-dinner", for the store remembered for it. */
export type MealKey = `${Day}-${Course}`;
export const mealKey = (day: Day, course: Course): MealKey => `${day}-${course}`;

/**
 * Order-in (#1195, phase 2). `weekends`: a week planned from now on has Saturday's and Sunday's dinners ordered in,
 * and turning it on or off changes the draft weeks' weekend dinners too; on unless Nikita turns it off. `stores`: a
 * DoorDash store remembered per day and meal, which the Order tab opens on when Order now is tapped for that meal.
 */
export interface OrderIn {
  weekends: boolean;
  stores: Partial<Record<MealKey, OrderStore>>;
}

export interface Avoid {
  term: string;
  /** The rule doesn't apply to a meal that also has this ("avocado" unless "tortilla chips"). */
  unless?: string;
}

export interface Profile {
  proteinGoal: number;
  /** Dollars a week, set only in the private store (never a number in the repo); null when not set. */
  budget: { min: number; max: number } | null;
  topUp: { text: string; protein: number; shop: Ingredient[] };
  /** What a HelloFresh night counts for, protein-wise. */
  helloFreshProtein: number;
  /** Monday's lunch, and any lunch that isn't a leftover, when the catalog has no quick lunches. */
  salad: Lunch;
  /** The days that get a quick lunch when a week is planned (Monday always does: Sunday's leftovers are last week's). */
  lunchDays: Day[];
  /** The nights cooked for two by default when a week is planned. */
  forTwo: Day[];
  avoid: Avoid[];
  /** What Nikita said he likes ("spicy food", "salmon"): a meal that has one is planned first among equals. */
  likes: string[];
  rules: string[];
  /** The house heat: how hot every night is cooked unless the night says otherwise. Null: as each meal is written. */
  spice: Spice | null;
  /** Order-in (#1195): the weekend default and the stores remembered per meal. */
  orderIn: OrderIn;
}

export interface Week {
  /** The Monday, YYYY-MM-DD. */
  start: string;
  slots: Slot[];
  /** "Try something new?": meal ids not had yet. */
  picks: string[];
  confirmedAt: string | null;
  /** Days whose customized meal needs its own photo (the photo library's queue, #687). */
  photoQueue: Day[];
  sentAt: string | null;
}

export interface MealsState {
  profile: Profile;
  catalog: Meal[];
  /** Components beyond the library (Talk to edit may add one). */
  components: Component[];
  week: Week | null;
  /** Weeks planned ahead of `week` (#721), the next first, up to AHEAD_MAX. A file from before them has none. */
  ahead: Week[];
  /** What's in the house, by ingredient name, lower case. One not named here is as `stockOf` guesses. */
  stock?: Record<string, StockLevel>;
  /** What was eaten the week before this one, a dinner and a lunch a day, for "Repeat last week". */
  last?: LastDay[];
}

/** 0 out, 1 running low, 2 plenty. */
export type StockLevel = 0 | 1 | 2;
export interface LastDay {
  dinner: string | null;
  lunch: string | null;
}
const STOCK_MAX = 300;
const stockKey = (item: string) => item.toLowerCase();
/** How much of an ingredient is in the house: as told, else a pantry staple is there and anything else isn't. */
export const stockOf = (f: Pick<MealsState, "stock">, i: Pick<Ingredient, "item" | "pantry">): StockLevel => f.stock?.[stockKey(i.item)] ?? (i.pantry ? 2 : 0);
/** Food that doesn't keep: a new week starts without it. */
const FRESH = /chicken|beef|steak|ribeye|picanha|lamb|sausage|shrimp|lobster|pork|tofu|romaine|snow pea|cucumber|tomato(?!.*(?:paste|crushed))|cabbage|avocado|cilantro|parsley|basil|green onion|pico|guac|cream|lime|lemon|pear|ginger|chilies/i;

/** The most weeks planned past the current one: a month in all. */
export const AHEAD_MAX = 3;

export interface MealsFile extends MealsState {
  v: 1;
  undo: { label: string; at: string; state: MealsState } | null;
}

/* ── The component library: generic, one portion each, raw vegetables only (Nikita's rule) ── */

const m = (protein: number, carbs: number, fat: number, kcal: number): Macros => ({ protein, carbs, fat, kcal });
const ing = (item: string, qty: number, unit: Unit, pantry?: boolean): Ingredient => ({ item, qty, unit, ...(pantry && { pantry }) });
const c = (id: string, role: Role, name: string, ingredients: Ingredient[], macros: Macros): Component => ({ id, role, name, ingredients, macros });

export const COMPONENTS: readonly Component[] = [
  // Proteins: a generous portion, about 3/4 lb raw.
  c("chicken-thigh", "protein", "Chicken thighs", [ing("Chicken thighs, boneless", 0.75, "lb")], m(72, 0, 28, 560)),
  c("chicken-breast", "protein", "Chicken breast", [ing("Chicken breast", 0.75, "lb")], m(80, 0, 9, 420)),
  c("ground-beef", "protein", "Ground beef", [ing("Ground beef 85/15", 0.75, "lb")], m(68, 0, 51, 730)),
  c("skirt-steak", "protein", "Skirt steak", [ing("Skirt steak", 0.75, "lb")], m(74, 0, 36, 630)),
  c("sirloin", "protein", "Sirloin steak", [ing("Sirloin steak", 0.75, "lb")], m(78, 0, 24, 540)),
  c("ribeye", "protein", "Ribeye", [ing("Ribeye steak", 0.75, "lb")], m(66, 0, 60, 820)),
  c("strip", "protein", "NY strip", [ing("NY strip steak", 0.75, "lb")], m(72, 0, 40, 660)),
  c("picanha", "protein", "Picanha", [ing("Picanha (sirloin cap)", 0.75, "lb")], m(70, 0, 48, 720)),
  c("italian-sausage", "protein", "Italian sausage", [ing("Italian sausage", 0.5, "lb")], m(40, 2, 60, 720)),
  c("shrimp", "protein", "Shrimp", [ing("Raw shrimp 16/20", 0.75, "lb")], m(70, 0, 4, 340)),
  c("lobster", "protein", "Lobster tail", [ing("Lobster tail, 5 oz", 1, "each")], m(27, 0, 1, 120)),
  c("ground-lamb", "protein", "Lamb", [ing("Ground lamb", 0.6, "lb")], m(46, 0, 64, 770)),
  c("pork-tenderloin", "protein", "Pork tenderloin", [ing("Pork tenderloin", 0.75, "lb")], m(76, 0, 12, 420)),
  c("tofu", "protein", "Tofu", [ing("Extra-firm tofu", 1, "pack")], m(40, 8, 22, 380)),
  // Carbs and grains.
  c("jasmine-rice", "carb", "Jasmine rice", [ing("Jasmine rice", 0.5, "cup")], m(6, 74, 0, 340)),
  c("brown-rice", "carb", "Brown rice", [ing("Brown rice", 0.5, "cup")], m(7, 72, 3, 340)),
  c("quinoa", "carb", "Quinoa", [ing("Quinoa", 0.5, "cup")], m(12, 55, 5, 320)),
  c("potatoes", "carb", "Roast potatoes", [ing("Yukon gold potatoes", 0.6, "lb")], m(5, 45, 0, 200)),
  c("fries", "carb", "Fries", [ing("Frozen fries", 0.4, "bag")], m(4, 48, 14, 330)),
  c("spaghetti", "carb", "Spaghetti", [ing("Spaghetti", 4, "oz")], m(14, 84, 2, 420)),
  c("rigatoni", "carb", "Rigatoni", [ing("Rigatoni", 4, "oz")], m(14, 84, 2, 420)),
  c("linguine", "carb", "Linguine", [ing("Linguine", 4, "oz")], m(14, 84, 2, 420)),
  c("protein-pasta", "carb", "Protein pasta", [ing("Protein pasta", 4, "oz")], m(28, 64, 4, 420)),
  c("corn-tortillas", "carb", "Corn tortillas", [ing("Corn tortillas", 4, "each")], m(6, 44, 3, 220)),
  c("flour-tortillas", "carb", "Flour tortillas", [ing("Flour tortillas", 2, "each")], m(8, 50, 8, 300)),
  c("pita", "carb", "Pita", [ing("Pita bread", 1, "each")], m(6, 33, 1, 165)),
  c("no-carb", "carb", "No carb", [], m(0, 0, 0, 0)),
  // Sides: raw only.
  c("kimchi", "side", "Kimchi", [ing("Kimchi", 0.25, "jar")], m(1, 4, 0, 20)),
  c("cucumber-salad", "side", "Cucumber and tomato", [ing("Cucumber", 0.5, "each"), ing("Tomato", 1, "each")], m(2, 7, 0, 35)),
  c("snow-peas", "side", "Raw snow peas", [ing("Snow peas", 3, "oz")], m(2, 6, 0, 35)),
  c("cabbage", "side", "Shredded raw cabbage", [ing("Green cabbage", 0.25, "each")], m(2, 8, 0, 35)),
  c("romaine", "side", "Plain romaine", [ing("Romaine hearts", 0.5, "each")], m(1, 3, 0, 15)),
  c("pico", "side", "Pico de gallo", [ing("Pico de gallo", 0.25, "tub")], m(1, 4, 0, 20)),
  c("chips-guac", "side", "Chips and guac", [ing("Tortilla chips", 0.33, "bag"), ing("Avocado", 1, "each"), ing("Lime", 1, "each")], m(5, 40, 30, 450)),
  c("black-beans", "side", "Black beans", [ing("Black beans", 0.5, "can")], m(11, 30, 1, 170)),
  c("no-side", "side", "No side", [], m(0, 0, 0, 0)),
];

/* ── Reading untrusted data ── */

const o = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
/** One plain line: no control characters, no angle brackets, single spaces, capped. */
export const plain = (v: unknown, max: number): string => (typeof v === "string" ? v.replace(/[\p{Cc}<>]/gu, " ").replace(/\s+/g, " ").trim().slice(0, max) : "");
const num = (v: unknown, lo: number, hi: number, dflt: number) => (typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : dflt);
const int = (v: unknown, lo: number, hi: number, dflt: number) => Math.round(num(v, lo, hi, dflt));
const iso = (v: unknown): string | null => (typeof v === "string" && v.length <= 40 && Number.isFinite(Date.parse(v)) ? v : null);
const oneOf = <T extends string>(set: readonly T[], v: unknown, dflt: T): T => ((set as readonly unknown[]).includes(v) ? (v as T) : dflt);
export const ID = /^[a-z0-9][a-z0-9-]{1,47}$/;
const isId = (v: unknown): v is string => typeof v === "string" && ID.test(v);

export const CATALOG_MAX = 160;
export const COMPONENTS_MAX = 80;
const LIST_CAP = 40;

const macrosOf = (v: unknown): Macros => {
  const x = o(v);
  return { protein: int(x.protein, 0, 400, 0), carbs: int(x.carbs, 0, 600, 0), fat: int(x.fat, 0, 400, 0), kcal: int(x.kcal, 0, 6000, 0) };
};

function ingredientOf(v: unknown): Ingredient | null {
  const x = o(v);
  const item = plain(x.item, 60);
  if (!item) return null;
  return { item, qty: Math.round(num(x.qty, 0, 100, 1) * 100) / 100, unit: oneOf(UNITS, x.unit, "each"), ...(x.pantry === true && { pantry: true }) };
}
const ingredientsOf = (v: unknown) => arr(v).map(ingredientOf).filter((i): i is Ingredient => i !== null).slice(0, LIST_CAP);

function componentOf(v: unknown): Component | null {
  const x = o(v);
  if (!isId(x.id) || !(ROLES as readonly unknown[]).includes(x.role)) return null;
  const name = plain(x.name, 40);
  return name ? { id: x.id, role: x.role as Role, name, ingredients: ingredientsOf(x.ingredients), macros: macrosOf(x.macros) } : null;
}

function mealOf(v: unknown): Meal | null {
  const x = o(v);
  const name = plain(x.name, 80);
  if (!isId(x.id) || !name) return null;
  const mine = customOf(x.mine);
  return {
    id: x.id,
    name,
    cuisine: plain(x.cuisine, 30) || "Other",
    minutes: int(x.minutes, 5, 240, 30),
    blurb: plain(x.blurb, 240),
    steps: arr(x.steps).map((s) => plain(s, STEP_MAX)).filter(Boolean).slice(0, RECIPE_STEPS_MAX),
    ingredients: ingredientsOf(x.ingredients),
    parts: arr(x.parts)
      .map((p) => o(p))
      .filter((p) => (ROLES as readonly unknown[]).includes(p.role) && isId(p.option))
      .map((p) => ({ role: p.role as Role, option: p.option as string }))
      .slice(0, 6),
    macros: macrosOf(x.macros),
    spice: oneOf(SPICES, x.spice, "medium"),
    photo: isId(x.photo) ? x.photo : null,
    timesHad: int(x.timesHad, 0, 999, 0),
    lastHad: iso(x.lastHad),
    passed: x.passed === true,
    source: oneOf(["seed", "desk", "skippy"] as const, x.source, "desk"),
    course: oneOf(COURSES, x.course, "dinner"),
    ...(Object.keys(mine).length && { mine }),
  };
}

function lunchOf(v: unknown): Lunch {
  const x = o(v);
  const lo = x.leftoverOf;
  const leftoverOf = typeof lo === "number" && Number.isInteger(lo) && lo >= 0 && lo < 7 ? lo : null;
  const custom = customOf(x.custom);
  return {
    text: plain(x.text, 80) || "Lunch",
    protein: int(x.protein, 0, 200, 0),
    leftoverOf,
    shop: ingredientsOf(x.shop).slice(0, 8),
    // Leftovers or a quick lunch, never both.
    meal: leftoverOf === null && isId(x.meal) ? x.meal : null,
    backups: arr(x.backups).filter(isId).slice(0, 3),
    ...(leftoverOf === null && Object.keys(custom).length && { custom }),
  };
}

function customOf(v: unknown): Custom {
  const x = o(v);
  const parts: Record<string, string> = {};
  for (const [k, id] of Object.entries(o(x.parts))) if (/^[0-5]$/.test(k) && isId(id)) parts[k] = id;
  const portion = (PORTIONS as readonly unknown[]).includes(x.portion) ? (x.portion as number) : undefined;
  const spice = (SPICES as readonly unknown[]).includes(x.spice) ? (x.spice as Spice) : undefined;
  const recipe = recipeOf(x.recipe);
  const n = typeof x.n === "number" && Number.isInteger(x.n) && x.n >= 1 && x.n <= COOK_MAX ? x.n : undefined;
  const sub = subOf(x.sub);
  return { ...(Object.keys(parts).length && { parts }), ...(portion !== undefined && portion !== 1 && { portion }), ...(spice && { spice }), ...(recipe && { recipe }), ...(n !== undefined && { n }), ...(sub && { sub }) };
}

function subOf(v: unknown): Record<string, Ingredient | null> | undefined {
  const out: Record<string, Ingredient | null> = {};
  for (const [k, to] of Object.entries(o(v)).slice(0, 24)) {
    const name = plain(k, 60).toLowerCase();
    const now = to === null ? null : ingredientOf(to);
    if (name && (now || to === null)) out[name] = now;
  }
  return Object.keys(out).length ? out : undefined;
}

/** A night's recipe edits as read from the file (#1027), or undefined when there are none. */
function recipeOf(v: unknown): RecipeEdit | undefined {
  const x = o(v);
  const steps = Array.isArray(x.steps) ? arr(x.steps).map((s) => plain(s, STEP_MAX)).filter(Boolean).slice(0, RECIPE_STEPS_MAX) : undefined;
  const add = ingredientsOf(x.add).slice(0, 16);
  const drop = arr(x.drop)
    .map((t) => plain(t, 40).toLowerCase())
    .filter((t) => t.length >= 3)
    .slice(0, 20);
  const out: RecipeEdit = { ...(steps && steps.length && { steps }), ...(add.length && { add }), ...(drop.length && { drop }) };
  return Object.keys(out).length ? out : undefined;
}

function skipOf(v: unknown): Skip | undefined {
  const x = o(v);
  const out: Skip = {};
  for (const c of COURSES) if ((SKIP_REASONS as readonly unknown[]).includes(x[c])) out[c] = x[c] as SkipReason;
  return Object.keys(out).length ? out : undefined;
}

function slotOf(v: unknown, i: number): Slot | null {
  const x = o(v);
  if (!isId(x.meal)) return null;
  const skip = skipOf(x.skip);
  return {
    day: DAYS[i]!,
    meal: x.meal,
    backups: arr(x.backups).filter(isId).slice(0, 3),
    lunch: lunchOf(x.lunch),
    forTwo: x.forTwo === true,
    helloFresh: x.helloFresh === true,
    inCart: x.inCart !== false,
    custom: customOf(x.custom),
    photo: isId(x.photo) ? x.photo : null,
    ...(skip && { skip }),
  };
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;

function weekOf(v: unknown): Week | null {
  const x = o(v);
  if (typeof x.start !== "string" || !DATE.test(x.start) || !Number.isFinite(Date.parse(x.start))) return null;
  const slots = arr(x.slots).slice(0, 7).map(slotOf);
  if (slots.length !== 7 || slots.some((s) => s === null)) return null;
  return {
    start: x.start,
    slots: slots as Slot[],
    picks: arr(x.picks).filter(isId).slice(0, 6),
    confirmedAt: iso(x.confirmedAt),
    photoQueue: arr(x.photoQueue).filter((d): d is Day => (DAYS as readonly unknown[]).includes(d)),
    sentAt: iso(x.sentAt),
  };
}

const words = (v: unknown, max: number, cap = 20) => arr(v).map((s) => plain(s, max)).filter(Boolean).slice(0, cap);

export const DEFAULT_PROFILE: Profile = {
  proteinGoal: 200,
  budget: null,
  topUp: { text: "A protein shake", protein: 50, shop: [] },
  helloFreshProtein: 45,
  salad: { text: "A quick salad with chicken", protein: 50, leftoverOf: null, shop: [], meal: null, backups: [] },
  lunchDays: ["mon", "thu"],
  forTwo: [],
  avoid: [],
  likes: [],
  rules: [],
  spice: null,
  orderIn: { weekends: true, stores: {} },
};

const STORE_ID = /^\d{1,20}$/;

/** A remembered store as read from a file or a request, or null. */
export function orderStoreOf(v: unknown): OrderStore | null {
  const x = o(v);
  const name = plain(x.name, 80);
  return typeof x.id === "string" && STORE_ID.test(x.id) && name ? { id: x.id, name } : null;
}

function orderInOf(v: unknown): OrderIn {
  const x = o(v);
  const stores: Partial<Record<MealKey, OrderStore>> = {};
  for (const d of DAYS)
    for (const c of COURSES) {
      const st = orderStoreOf(o(x.stores)[mealKey(d, c)]);
      if (st) stores[mealKey(d, c)] = st;
    }
  return { weekends: typeof x.weekends === "boolean" ? x.weekends : DEFAULT_PROFILE.orderIn.weekends, stores };
}

function profileOf(v: unknown): Profile {
  const x = o(v);
  const b = o(x.budget);
  const t = o(x.topUp);
  const min = typeof b.min === "number" ? int(b.min, 0, 2000, 0) : null;
  const max = typeof b.max === "number" ? int(b.max, 0, 2000, 0) : null;
  return {
    proteinGoal: int(x.proteinGoal, 40, 400, DEFAULT_PROFILE.proteinGoal),
    budget: min !== null && max !== null ? { min, max: Math.max(min, max) } : null,
    topUp: { text: plain(t.text, 80) || DEFAULT_PROFILE.topUp.text, protein: int(t.protein, 0, 200, DEFAULT_PROFILE.topUp.protein), shop: ingredientsOf(t.shop).slice(0, 8) },
    helloFreshProtein: int(x.helloFreshProtein, 0, 200, DEFAULT_PROFILE.helloFreshProtein),
    salad: x.salad ? { ...lunchOf(x.salad), leftoverOf: null, meal: null, backups: [] } : DEFAULT_PROFILE.salad,
    lunchDays: Array.isArray(x.lunchDays) ? DAYS.filter((d) => (x.lunchDays as unknown[]).includes(d)) : DEFAULT_PROFILE.lunchDays,
    forTwo: arr(x.forTwo).filter((d): d is Day => (DAYS as readonly unknown[]).includes(d)),
    avoid: arr(x.avoid)
      .map((a) => o(a))
      .map((a) => ({ term: plain(a.term, 40).toLowerCase(), unless: plain(a.unless, 40).toLowerCase() }))
      .filter((a) => a.term.length >= 2)
      .map((a) => (a.unless ? a : { term: a.term }))
      .slice(0, 40),
    likes: words(x.likes, 80),
    rules: words(x.rules, 120),
    spice: (SPICES as readonly unknown[]).includes(x.spice) ? (x.spice as Spice) : null,
    orderIn: orderInOf(x.orderIn),
  };
}

function stateOf(x: Record<string, unknown>): MealsState {
  const seen = new Set<string>();
  const catalog = arr(x.catalog)
    .map(mealOf)
    .filter((meal): meal is Meal => meal !== null && !seen.has(meal.id) && Boolean(seen.add(meal.id)))
    .slice(0, CATALOG_MAX);
  const week = weekOf(x.week);
  // A week naming a meal the catalog doesn't have is dropped: the planner never shows a night it can't explain.
  const course = new Map(catalog.map((meal) => [meal.id, meal.course]));
  const lunchFix = (l: Lunch): Lunch => ({
    ...l,
    // A lunch naming a meal the catalog doesn't have falls back to its own text. Any dish can be a lunch.
    meal: l.meal && course.has(l.meal) ? l.meal : null,
    backups: l.backups.filter((b) => course.get(b) === "lunch" && b !== l.meal).slice(0, 2),
  });
  const fix = (w: Week | null): Week | null =>
    w && w.slots.every((s) => course.has(s.meal))
      ? { ...w, slots: w.slots.map((s) => ({ ...s, backups: s.backups.filter((b) => course.get(b) === "dinner" && b !== s.meal), lunch: lunchFix(s.lunch) })), picks: w.picks.filter((p) => course.get(p) === "dinner") }
      : null;
  const okWeek = fix(week);
  // The weeks ahead: each a whole week after the current one, in order, no start twice.
  const starts = new Set<string>();
  const ahead = okWeek
    ? arr(x.ahead)
        .slice(0, AHEAD_MAX + 2)
        .map((w) => fix(weekOf(w)))
        .filter((w): w is Week => w !== null && w.start > okWeek.start && !starts.has(w.start) && Boolean(starts.add(w.start)))
        .sort((a, b) => a.start.localeCompare(b.start))
        .slice(0, AHEAD_MAX)
    : [];
  return {
    profile: profileOf(x.profile),
    catalog,
    components: arr(x.components).map(componentOf).filter((cp): cp is Component => cp !== null).slice(0, COMPONENTS_MAX),
    week: okWeek,
    ahead,
    ...stockAndLast(x, course),
  };
}

function stockAndLast(x: Record<string, unknown>, course: ReadonlyMap<string, Course>): Pick<MealsState, "stock" | "last"> {
  const stock: Record<string, StockLevel> = {};
  for (const [k, l] of Object.entries(o(x.stock)).slice(0, STOCK_MAX)) {
    const name = plain(k, 60).toLowerCase();
    if (name && (l === 0 || l === 1 || l === 2)) stock[name] = l;
  }
  const known = (id: unknown) => (isId(id) && course.has(id) ? id : null);
  const last = arr(x.last).slice(0, 7).map((d) => ({ dinner: known(o(d).dinner), lunch: known(o(d).lunch) }));
  return { ...(Object.keys(stock).length && { stock }), ...(last.length === 7 && { last }) };
}

/** Every planned week, the current one first. */
export const allWeeks = (f: Pick<MealsState, "week" | "ahead">): Week[] => (f.week ? [f.week, ...f.ahead] : []);

/** The file as seen from one of its weeks (#721): that week as `week`, for showing it and for its shopping. */
export function viewOf<T extends MealsState>(f: T, start: string | null | undefined): T {
  const w = start ? f.ahead.find((x) => x.start === start) : undefined;
  return w ? { ...f, week: w } : f;
}

/** Runs `fn` once with each planned week as `f.week` (the edits that touch every week: an avoid, a pass, the heat). */
function forEachWeek(f: MealsState, fn: () => void): void {
  const cur = f.week;
  for (const w of allWeeks(f)) {
    f.week = w;
    fn();
  }
  f.week = cur;
}

/** A whole file (or a seed), checked. Null when it holds no catalog at all. */
export function readMeals(v: unknown): MealsFile | null {
  const x = o(v);
  const state = stateOf(x);
  if (!state.catalog.length) return null;
  const u = o(x.undo);
  const undoState = x.undo ? stateOf(o(u.state)) : null;
  return { v: 1, ...state, undo: undoState && undoState.catalog.length && iso(u.at) ? { label: plain(u.label, 80), at: iso(u.at)!, state: undoState } : null };
}

/* ── Reading the plan ── */

export const componentNamed = (f: Pick<MealsState, "components">, id: string): Component | undefined => f.components.find((x) => x.id === id) ?? COMPONENTS.find((x) => x.id === id);
export const allComponents = (f: Pick<MealsState, "components">): Component[] => [...COMPONENTS.filter((x) => !f.components.some((y) => y.id === x.id)), ...f.components];
export const mealNamed = (f: Pick<MealsState, "catalog">, id: string): Meal | undefined => f.catalog.find((x) => x.id === id);

/** One night's meal as it'll be cooked: its parts as customized, the ingredients and macros for one portion. */
export interface Dish {
  meal: Meal;
  parts: Array<{ index: number; role: Role; base: Component | undefined; now: Component | undefined }>;
  ingredients: Ingredient[];
  macros: Macros;
  portion: number;
  spice: Spice;
  /** "Quinoa for jasmine rice", "1.25 portions", "Hot". */
  changes: string[];
  customized: boolean;
}

const add = (a: Macros, b: Macros, k = 1): Macros => ({ protein: a.protein + b.protein * k, carbs: a.carbs + b.carbs * k, fat: a.fat + b.fat * k, kcal: a.kcal + b.kcal * k });
const round = (x: Macros, k = 1): Macros => ({ protein: Math.max(0, Math.round(x.protein * k)), carbs: Math.max(0, Math.round(x.carbs * k)), fat: Math.max(0, Math.round(x.fat * k)), kcal: Math.max(0, Math.round(x.kcal * k)) });

export function dishOf(f: Pick<MealsState, "components"> & { profile?: Pick<Profile, "spice"> }, base: Meal, custom: Custom = {}): Dish {
  const r = custom.recipe;
  // The night's own steps (#1027): the dish carries them, so cook mode, its step pictures and Skippy all read the same.
  let meal = r?.steps ? { ...base, steps: r.steps } : base;
  let macros = meal.macros;
  let ingredients: Ingredient[] = [...meal.ingredients];
  const changes: string[] = [];
  const parts = meal.parts.map((p, index) => {
    const base = componentNamed(f, p.option);
    const want = custom.parts?.[String(index)];
    const swapped = want && want !== p.option ? componentNamed(f, want) : undefined;
    const now = swapped && swapped.role === p.role ? swapped : base;
    if (now && base && now !== base) {
      macros = add(add(macros, base.macros, -1), now.macros);
      changes.push(now.ingredients.length ? `${now.name} for ${base.name.toLowerCase()}` : `No ${base.name.toLowerCase()}`);
    }
    if (now) ingredients.push(...now.ingredients);
    return { index, role: p.role, base, now };
  });
  // Every part the dish uses is cooked in some step (#1036): a recipe that never boils its pasta gets the step, written
  // for the part as the recipe names it (a swap renames it in cook mode, a part left out skips it). A part the night's
  // edits took out whole needs none. The stored recipe is untouched; every view reads the dish.
  const cooked = parts.map((p) => (p.base && !(r && p.base.ingredients.every((i) => droppedBy(r, i.item))) ? p.base : undefined));
  // And in cooking order (#1041): the pasta water and the oven go on first, the rice and the potatoes start early.
  const extra = [...meal.ingredients, ...(r?.add ?? [])].map((i) => i.item);
  const steps = orderSteps(completeSteps(meal.steps, cooked, extra, RECIPE_STEPS_MAX), cooked, extra, RECIPE_STEPS_MAX);
  if (steps !== meal.steps) meal = { ...meal, steps };
  if (r) {
    const gone = ingredients.filter((i) => droppedBy(r, i.item));
    if (gone.length) {
      ingredients = ingredients.filter((i) => !gone.includes(i));
      changes.push(`No ${[...new Set(gone.map((i) => i.item.toLowerCase()))].join(", ")}`);
    }
    if (r.add?.length) {
      ingredients.push(...r.add);
      changes.push(`With ${r.add.map((i) => i.item.toLowerCase()).join(", ")}`);
    }
    if (r.steps) changes.push("Steps edited");
  }
  // An ingredient swapped or left out at the counter: the dish, its shopping and its protein's part all follow.
  for (const [was, now] of Object.entries(custom.sub ?? {})) {
    const k = ingredients.findIndex((i) => i.item.toLowerCase() === was);
    if (k < 0) continue;
    if (now) ingredients[k] = now;
    else ingredients.splice(k, 1);
    changes.push(now ? `${now.item} for ${was}` : `No ${was}`);
  }
  const portion = custom.portion ?? 1;
  if (portion !== 1) changes.push(`${portion} portions`);
  // The house heat (the taste profile's) isn't a change to the night: only a night's own spice is.
  const spice = custom.spice ?? f.profile?.spice ?? meal.spice;
  if (custom.spice && custom.spice !== meal.spice) changes.push(spice === "mild" ? "Mild" : spice === "hot" ? "Hot" : "Medium heat");
  return { meal, parts, ingredients, macros: round(macros, portion), portion, spice, changes, customized: changes.length > 0 };
}

/**
 * How many of the catalog's recipes leave a part uncooked (#1036) or are out of cooking order (#1041), so the planner
 * completes and orders them as it shows them: the seed's answer says it, so whoever wrote the file knows to write those
 * steps out in full (RECIPE_RULES).
 */
export const recipesCompleted = (f: Pick<MealsState, "catalog" | "components">): number => f.catalog.filter((m) => dishOf(f, m).meal.steps !== m.steps).length;

/** Whether a night's recipe edits take an ingredient out (#1027): its name has one of the dropped words. */
export const droppedBy = (r: RecipeEdit, item: string): boolean => {
  const k = item.toLowerCase();
  return !!r.drop?.some((t) => k.includes(t));
};

export const slotDish = (f: MealsState, s: Slot): Dish | null => {
  const meal = mealNamed(f, s.meal);
  return meal ? dishOf(f, meal, s.custom) : null;
};

/** A day's quick lunch from the catalog, as written, or null (leftovers or a plain-text lunch). */
export const lunchDish = (f: MealsState, s: Slot): Dish | null => {
  const meal = s.lunch.meal ? mealNamed(f, s.lunch.meal) : undefined;
  return meal ? dishOf(f, meal, s.lunch.custom) : null;
};

/** The night a day's lunch is left over from, or null. */
export const leftoverSlot = (f: MealsState, s: Slot): Slot | null => (s.lunch.leftoverOf === null ? null : (f.week?.slots[s.lunch.leftoverOf] ?? null));

export interface LunchView {
  kind: "quick" | "leftovers" | "text";
  /** "Steak and snow pea salad", "Leftover chicken katsu", or the lunch's own text. */
  name: string;
  /** The night it's left over from. */
  from: Day | null;
  protein: number;
  dish: Dish | null;
}

/**
 * A day's lunch as the planner shows and counts it: a quick lunch's own macros, leftovers counted as one more
 * portion of that night's dinner as it'll be cooked (so a swap or a part changed follows at once), else the text.
 */
export function lunchView(f: MealsState, s: Slot): LunchView {
  const dish = lunchDish(f, s);
  if (dish) return { kind: "quick", name: dish.meal.name, from: null, protein: dish.macros.protein, dish };
  const from = leftoverSlot(f, s);
  if (from) {
    const d = cooksDinner(from) ? slotDish(f, from) : null;
    return { kind: "leftovers", name: d ? `Leftover ${d.meal.name}` : `Leftover ${DAY_NAME[from.day]} dinner`, from: from.day, protein: d ? d.macros.protein : s.lunch.protein, dish: null };
  }
  return { kind: "text", name: s.lunch.text, from: null, protein: s.lunch.protein, dish: null };
}

/** The day's protein: dinner (or HelloFresh's), lunch and the top-up. A skipped meal (#788) isn't counted. */
export function dayProtein(f: MealsState, s: Slot): { dinner: number; lunch: number; topUp: number; total: number } {
  const dinner = dinnerSkipped(s) ? 0 : s.helloFresh ? f.profile.helloFreshProtein : (slotDish(f, s)?.macros.protein ?? 0);
  const lunch = lunchSkipped(s) ? 0 : lunchView(f, s).protein;
  const topUp = f.profile.topUp.protein;
  return { dinner, lunch, topUp, total: dinner + lunch + topUp };
}

/** Whether a set of ingredient names breaks an avoid rule (a whole-word match, so "pea" isn't "peanut"). */
export function breaks(avoid: Avoid[], names: string[]): Avoid | null {
  const text = ` ${names.join(" | ").toLowerCase().replace(/[^\p{L}\p{N}|]+/gu, " ")} `;
  const has = (t: string) => new RegExp(`(?:^|[^\\p{L}])${t.replace(/[^\p{L}\p{N} ]/gu, "").replace(/\s+/g, " ")}(?:es|s)?(?=[^\\p{L}]|$)`, "u").test(text);
  return avoid.find((a) => has(a.term) && !(a.unless && has(a.unless))) ?? null;
}
const dishBreaks = (f: MealsState, meal: Meal, custom?: Custom) => breaks(f.profile.avoid, [meal.name, ...dishOf(f, meal, custom).ingredients.map((i) => i.item)]);

export type MealStatus = "week" | "backup" | "new" | "had" | "passed" | "avoid";

export function statusOf(f: MealsState, meal: Meal): MealStatus {
  if (meal.passed) return "passed";
  if (f.week?.slots.some((s) => s.meal === meal.id || s.lunch.meal === meal.id)) return "week";
  if (dishBreaks(f, meal)) return "avoid";
  if (f.week?.slots.some((s) => s.backups.includes(meal.id) || s.lunch.backups.includes(meal.id))) return "backup";
  return meal.timesHad > 0 ? "had" : "new";
}

/** Meals the planner may pick for a course: not passed, nothing avoided, not in `exclude`; least had and longest ago first, all-afternoon ones last. */
export function candidates(f: MealsState, exclude: Iterable<string> = [], course: Course = "dinner"): Meal[] {
  const no = new Set(exclude);
  const liked = (meal: Meal) => (likesOf(f, meal) ? 0 : 1);
  return f.catalog
    .filter((meal) => meal.course === course && !meal.passed && !no.has(meal.id) && !dishBreaks(f, meal))
    .sort((a, b) => Number(a.minutes > 90) - Number(b.minutes > 90) || a.timesHad - b.timesHad || liked(a) - liked(b) || (a.lastHad ?? "").localeCompare(b.lastHad ?? "") || b.macros.protein - a.macros.protein || a.id.localeCompare(b.id));
}

/** The first of Nikita's likes a meal has (by its name, cuisine or ingredients, whole words), or null. */
export function likesOf(f: Pick<MealsState, "profile" | "components">, meal: Meal): string | null {
  if (!f.profile.likes.length) return null;
  const names = [meal.name, meal.cuisine, ...dishOf(f, meal).ingredients.map((i) => i.item)];
  return f.profile.likes.find((like) => breaks([{ term: like.toLowerCase() }], names)) ?? null;
}

const inWeek = (w: Week) => new Set(w.slots.flatMap((s) => [s.meal, ...s.backups]));

/** Two backups for a night: the same cuisine first, then whatever's freshest, never a meal already in the week. */
function backupsFor(f: MealsState, main: Meal, keep: string[], used: Set<string>): string[] {
  const out = keep.filter((id) => id !== main.id && mealNamed(f, id) && candidates(f).some((x) => x.id === id)).slice(0, 2);
  const pool = candidates(f, [main.id, ...used, ...out]);
  for (const meal of [...pool.filter((x) => x.cuisine === main.cuisine), ...pool]) {
    if (out.length >= 2) break;
    if (!out.includes(meal.id)) out.push(meal.id);
  }
  return out;
}

/** Two backup lunches: whatever's freshest, never the day's own. Lunches may repeat across the week. */
function lunchBackupsFor(f: MealsState, main: string | null, keep: string[]): string[] {
  const ok = candidates(f, main ? [main] : [], "lunch");
  const out = keep.filter((id) => ok.some((x) => x.id === id)).slice(0, 2);
  for (const meal of ok) {
    if (out.length >= 2) break;
    if (!out.includes(meal.id)) out.push(meal.id);
  }
  return out;
}

const leftovers = (i: number): Lunch => ({ text: `Leftover ${DAY_NAME[DAYS[i - 1]!]} dinner`, protein: 0, leftoverOf: i - 1, shop: [], meal: null, backups: [] });

/**
 * The week's lunches (#719): last night's leftovers most days, a quick lunch from the catalog on the profile's lunch
 * days and on Monday (no leftovers yet), each with two backups. With no quick lunches in the catalog, those days
 * get the profile's plain-text salad, as before lunches were planned.
 */
export function planLunches(f: MealsState, slots: Slot[]): void {
  const used = new Set<string>();
  slots.forEach((s, i) => {
    if (i > 0 && !f.profile.lunchDays.includes(s.day)) {
      const l = leftovers(i);
      l.protein = slotDish(f, slots[i - 1]!)?.macros.protein ?? 0;
      s.lunch = { ...l, backups: lunchBackupsFor(f, null, []) };
      return;
    }
    const pool = candidates(f, [], "lunch");
    const pick = pool.find((x) => !used.has(x.id)) ?? pool[0];
    if (!pick) {
      s.lunch = { ...f.profile.salad, meal: null, backups: [] };
      return;
    }
    used.add(pick.id);
    s.lunch = { text: pick.name, protein: pick.macros.protein, leftoverOf: null, shop: [], meal: pick.id, backups: lunchBackupsFor(f, pick.id, []) };
  });
}

const addDays = (date: string, n: number) => new Date(Date.parse(`${date}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/** A fresh week from the catalog: seven mains (no cuisine twice running), backups, lunches, picks. */
export function planWeek(f: MealsState, start: string, prev: Week | null = null): Week | null {
  const used = new Set<string>();
  const mains: Meal[] = [];
  const lastWeek = new Set(prev?.slots.map((s) => s.meal) ?? []);
  for (let i = 0; i < 7; i++) {
    const pool = candidates(f, used);
    const fresh = pool.filter((x) => !lastWeek.has(x.id));
    const from = fresh.length ? fresh : pool;
    const pick = from.find((x) => x.cuisine !== mains[i - 1]?.cuisine) ?? from[0];
    if (!pick) return null;
    mains.push(pick);
    used.add(pick.id);
  }
  const slots: Slot[] = mains.map((meal, i) => ({
    day: DAYS[i]!,
    meal: meal.id,
    backups: [],
    lunch: { ...f.profile.salad },
    forTwo: f.profile.forTwo.includes(DAYS[i]!),
    helloFresh: false,
    inCart: true,
    custom: {},
    photo: null,
    // Order-in on the weekends (#1195): Saturday's and Sunday's dinners stay planned, ordered in instead of cooked.
    ...(f.profile.orderIn.weekends && WEEKEND.includes(DAYS[i]!) && { skip: { dinner: "order" as const } }),
  }));
  for (const s of slots) {
    s.backups = backupsFor(f, mealNamed(f, s.meal)!, [], used);
    s.backups.forEach((b) => used.add(b));
  }
  planLunches(f, slots);
  const picks = candidates(f, used)
    .filter((x) => x.timesHad === 0)
    .slice(0, 3)
    .map((x) => x.id);
  return { start, slots, picks, confirmedAt: null, photoQueue: [], sentAt: null };
}

/* ── The edits: one closed set, the same on the Desk, the server and Skippy's tools ── */

/** An edit, aimed at a week ahead by its Monday (`week`, #721); without one, the current week. */
export type MealEdit = BaseEdit & { week?: string };

type BaseEdit =
  | { op: "swap"; day: Day; meal: string }
  | { op: "nope"; day: Day }
  /** A night's switches; `skipDinner` / `skipLunch` skip that meal with a reason, or null to have it again (#788). */
  | { op: "night"; day: Day; helloFresh?: boolean; forTwo?: boolean; inCart?: boolean; skipDinner?: SkipReason | null; skipLunch?: SkipReason | null }
  /**
   * A night's own version. `n`: how many portions go in the pan; one more than the table needs is tomorrow's lunch.
   * `sub`: one ingredient swapped, left out (null) or put back (`undo`). `course: "lunch"` aims at the day's lunch.
   * `cooking`: said while it's being cooked, so a finalized week stays finalized and its shopping is left alone.
   */
  | { op: "customize"; day: Day; course?: Course; part?: { index: number; option: string }; portion?: number; spice?: Spice; reset?: boolean; n?: number; sub?: SubEdit; cooking?: true }
  /** The table: dishes put on days, over whatever was there. `only: "open"` leaves a meal that's already planned alone. */
  | { op: "table"; put: Array<{ day: Day; course: Course; meal: string }>; only?: "open"; label?: string }
  /** One plate moved to another place on the table; two plates trade places. */
  | { op: "move"; from: Place; to: Place }
  /** What's in the house: 0 out, 1 low, 2 plenty, by ingredient name. */
  | { op: "stock"; set: Record<string, StockLevel> }
  /** "Keep it that way": the meal's version from now on is this night's, or (`on: false`) as written again. */
  | { op: "keep"; day: Day; course: Course; on: boolean }
  /** Rolls the plan on to the week of `start` (a Monday): a week planned for it becomes this week, else the table is empty. */
  | { op: "this-week"; start: string }
  /**
   * A night's recipe (#1027): add a step (at a 1-based place, with what it needs), change or take out a step, take
   * ingredients out by name (`terms`), replace one (`terms` out, `add` in, the steps renamed), or add ingredients.
   * In a draft week the shopping list follows; in a finalized week only the recipe changes (`weekStage`).
   */
  | { op: "recipe"; day: Day; action: RecipeAction; step?: number; text?: string; add?: Ingredient[]; terms?: string[] }
  | { op: "avoid"; term: string; unless?: string }
  | { op: "unavoid"; term: string }
  /** A like for the taste profile ("salmon", "spicy food"), or taken back off. */
  | { op: "like"; term: string; liked: boolean }
  /** The house heat for every night (null: as each meal is written); a night's own spice still wins. */
  | { op: "heat"; spice: Spice | null }
  | { op: "goal"; protein: number }
  /** `eaten` is a place this week it was just eaten at: it stays there, off every other day. */
  | { op: "pass"; meal: string; passed: boolean; eaten?: Place }
  /** A day's lunch (#719): a quick lunch from the catalog (`meal`), or last night's leftovers (`leftovers`). */
  | { op: "lunch"; day: Day; meal?: string; leftovers?: true }
  | { op: "next-week" }
  /** Plans one more week after the last one planned, up to a month out (#721). */
  | { op: "plan-ahead"; empty?: true }
  | { op: "confirm" }
  | { op: "undo" }
  /** The photo library's id, written back by the Desk: a night's own photo (`day`) or a catalog meal's (`meal`). No Undo. */
  | { op: "photo"; day?: Day; meal?: string; photo: string }
  /** Order-in on the weekends (#1195): the setting, and the draft weeks' Saturday and Sunday dinners with it. */
  | { op: "order-in"; weekends: boolean }
  /** The DoorDash store remembered for a day's meal (#1195), or null to forget it. A preference: no Undo of its own. */
  | { op: "order-store"; day: Day; course: Course; store: OrderStore | null };

export interface Place {
  day: Day;
  course: Course;
}
export type SubEdit = { item: string; to: Ingredient | null } | { item: string; undo: true };

export const RECIPE_ACTIONS = ["add-step", "edit-step", "remove-step", "drop", "replace", "add"] as const;
export type RecipeAction = (typeof RECIPE_ACTIONS)[number];

const isDay = (v: unknown): v is Day => (DAYS as readonly unknown[]).includes(v);
const isCourse = (v: unknown): v is Course => (COURSES as readonly unknown[]).includes(v);
const placeOf = (v: unknown): Place | null => (isDay(o(v).day) && isCourse(o(v).course) ? { day: o(v).day as Day, course: o(v).course as Course } : null);
function subEditOf(v: unknown): SubEdit | undefined {
  const x = o(v);
  const item = plain(x.item, 60).toLowerCase();
  if (!item) return undefined;
  if (x.undo === true) return { item, undo: true };
  const to = x.to === null ? null : ingredientOf(x.to);
  return to || x.to === null ? { item, to } : undefined;
}
const bool = (v: unknown) => (typeof v === "boolean" ? v : undefined);
/** A skip's reason, null to take the skip back off, else undefined (not a skip edit). */
const skipWhy = (v: unknown): SkipReason | null | undefined => (v === null ? null : (SKIP_REASONS as readonly unknown[]).includes(v) ? (v as SkipReason) : undefined);

/**
 * New written steps for catalog recipes (#1041), by meal id: the feed key's step upgrade. Checked like a recipe edit's
 * step (plain text, at most STEP_MAX each), 1 to RECIPE_STEPS_MAX steps a recipe, at most CATALOG_MAX recipes. A step
 * that's too long or empty, or anything else in the body, makes the whole of it null: nothing half applied.
 */
export function readStepRewrite(v: unknown): Map<string, string[]> | null {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const entries = Object.entries(v as Record<string, unknown>);
  if (!entries.length || entries.length > CATALOG_MAX) return null;
  const out = new Map<string, string[]>();
  for (const [id, steps] of entries) {
    if (!isId(id) || !Array.isArray(steps) || !steps.length || steps.length > RECIPE_STEPS_MAX) return null;
    const clean = steps.map((s) => plain(s, STEP_MAX + 1));
    if (clean.some((s) => !s || s.length > STEP_MAX)) return null;
    out.set(id, clean);
  }
  return out;
}

/** An edit from a request or a tool call, checked; null when it isn't one. */
export function readEdit(v: unknown): MealEdit | null {
  const x = o(v);
  const e = readBase(x);
  if (!e) return null;
  const week = typeof x.week === "string" && DATE.test(x.week) && Number.isFinite(Date.parse(x.week)) ? x.week : null;
  return week && e.op !== "undo" && e.op !== "stock" && e.op !== "this-week" && e.op !== "next-week" && e.op !== "plan-ahead" && e.op !== "order-in" && e.op !== "order-store" ? { ...e, week } : e;
}

function readBase(x: Record<string, unknown>): BaseEdit | null {
  switch (x.op) {
    case "swap":
      return isDay(x.day) && isId(x.meal) ? { op: "swap", day: x.day, meal: x.meal } : null;
    case "nope":
      return isDay(x.day) ? { op: "nope", day: x.day } : null;
    case "night": {
      if (!isDay(x.day)) return null;
      const e = { op: "night" as const, day: x.day, helloFresh: bool(x.helloFresh), forTwo: bool(x.forTwo), inCart: bool(x.inCart), skipDinner: skipWhy(x.skipDinner), skipLunch: skipWhy(x.skipLunch) };
      return e.helloFresh === undefined && e.forTwo === undefined && e.inCart === undefined && e.skipDinner === undefined && e.skipLunch === undefined ? null : JSON.parse(JSON.stringify(e));
    }
    case "customize": {
      if (!isDay(x.day)) return null;
      const p = o(x.part);
      const part = typeof p.index === "number" && Number.isInteger(p.index) && p.index >= 0 && p.index < 6 && isId(p.option) ? { index: p.index, option: p.option } : undefined;
      const portion = (PORTIONS as readonly unknown[]).includes(x.portion) ? (x.portion as number) : undefined;
      const spice = (SPICES as readonly unknown[]).includes(x.spice) ? (x.spice as Spice) : undefined;
      const reset = x.reset === true || undefined;
      const n = typeof x.n === "number" && Number.isInteger(x.n) && x.n >= 1 && x.n <= COOK_MAX ? x.n : undefined;
      const sub = subEditOf(x.sub);
      if (!part && portion === undefined && !spice && !reset && n === undefined && !sub) return null;
      return { op: "customize", day: x.day, ...(x.course === "lunch" && { course: "lunch" as const }), ...(x.cooking === true && { cooking: true as const }), ...(n !== undefined && { n }), ...(sub && { sub }), ...(part && { part }), ...(portion !== undefined && { portion }), ...(spice && { spice }), ...(reset && { reset }) };
    }
    case "table": {
      const put = arr(x.put)
        .slice(0, 14)
        .flatMap((p) => {
          const at = placeOf(p);
          const meal = o(p).meal;
          return at && isId(meal) ? [{ ...at, meal }] : [];
        });
      const label = plain(x.label, 60);
      return put.length ? { op: "table", put, ...(x.only === "open" && { only: "open" as const }), ...(label && { label }) } : null;
    }
    case "move": {
      const from = placeOf(x.from);
      const to = placeOf(x.to);
      return from && to && (from.day !== to.day || from.course !== to.course) ? { op: "move", from, to } : null;
    }
    case "stock": {
      const set = stockAndLast({ stock: x.set }, new Map()).stock;
      return set ? { op: "stock", set } : null;
    }
    case "keep":
      return isDay(x.day) && isCourse(x.course) && typeof x.on === "boolean" ? { op: "keep", day: x.day, course: x.course, on: x.on } : null;
    case "this-week":
      return typeof x.start === "string" && DATE.test(x.start) && new Date(`${x.start}T12:00:00Z`).getUTCDay() === 1 ? { op: "this-week", start: x.start } : null;
    case "recipe": {
      if (!isDay(x.day) || !(RECIPE_ACTIONS as readonly unknown[]).includes(x.action)) return null;
      const action = x.action as RecipeAction;
      const step = typeof x.step === "number" && Number.isInteger(x.step) && x.step >= 1 && x.step <= RECIPE_STEPS_MAX + 1 ? x.step : undefined;
      const text = plain(x.text, STEP_MAX);
      const add = ingredientsOf(x.add).slice(0, 12);
      const terms = arr(x.terms)
        .map((t) => plain(t, 40).toLowerCase())
        .filter((t) => t.length >= 3)
        .slice(0, 8);
      if (action === "add-step" && !text) return null;
      if (action === "edit-step" && (!text || step === undefined)) return null;
      if (action === "remove-step" && step === undefined) return null;
      if (action === "drop" && !terms.length) return null;
      if (action === "replace" && (!terms.length || !add.length)) return null;
      if (action === "add" && !add.length) return null;
      return { op: "recipe", day: x.day, action, ...(step !== undefined && { step }), ...(text && { text }), ...(add.length && { add }), ...(terms.length && { terms }) };
    }
    case "avoid": {
      const term = plain(x.term, 40).toLowerCase();
      const unless = plain(x.unless, 40).toLowerCase();
      return term.length >= 2 ? { op: "avoid", term, ...(unless && { unless }) } : null;
    }
    case "unavoid": {
      const term = plain(x.term, 40).toLowerCase();
      return term ? { op: "unavoid", term } : null;
    }
    case "like": {
      const term = plain(x.term, 40).toLowerCase();
      return term.length >= 2 && typeof x.liked === "boolean" ? { op: "like", term, liked: x.liked } : null;
    }
    case "heat":
      return x.spice === null || (SPICES as readonly unknown[]).includes(x.spice) ? { op: "heat", spice: (x.spice as Spice | null) ?? null } : null;
    case "goal":
      return typeof x.protein === "number" && x.protein >= 40 && x.protein <= 400 ? { op: "goal", protein: Math.round(x.protein) } : null;
    case "pass": {
      if (!isId(x.meal) || typeof x.passed !== "boolean") return null;
      const at = x.eaten && typeof x.eaten === "object" ? (x.eaten as Record<string, unknown>) : null;
      return { op: "pass", meal: x.meal, passed: x.passed, ...(at && isDay(at.day) && isCourse(at.course) && { eaten: { day: at.day, course: at.course } }) };
    }
    case "lunch":
      if (!isDay(x.day) || (x.leftovers === true) === isId(x.meal)) return null;
      return x.leftovers === true ? { op: "lunch", day: x.day, leftovers: true } : { op: "lunch", day: x.day, meal: x.meal as string };
    case "plan-ahead":
      return { op: "plan-ahead", ...(x.empty === true && { empty: true as const }) };
    case "next-week":
    case "confirm":
    case "undo":
      return { op: x.op };
    case "order-in":
      return typeof x.weekends === "boolean" ? { op: "order-in", weekends: x.weekends } : null;
    case "order-store": {
      if (!isDay(x.day) || !(COURSES as readonly unknown[]).includes(x.course)) return null;
      const store = x.store === null ? null : orderStoreOf(x.store);
      return store || x.store === null ? { op: "order-store", day: x.day, course: x.course as Course, store } : null;
    }
    case "photo":
      if (!isId(x.photo) || isDay(x.day) === isId(x.meal)) return null;
      return isDay(x.day) ? { op: "photo", day: x.day, photo: x.photo } : { op: "photo", meal: x.meal as string, photo: x.photo };
    default:
      return null;
  }
}

export type EditResult = { ok: true; file: MealsFile; changes: string[] } | { ok: false; error: "no-week" | "not-found" | "no-backup" | "no-undo" | "bad-meal" | "short" | "full" };

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const nameOf = (f: MealsState, id: string) => mealNamed(f, id)?.name ?? id;

/** Puts `meal` on a night: a backup trades places with the main; anything else pushes the main into the backups. */
function putOn(f: MealsState, day: Day, meal: string): string | null {
  const w = f.week!;
  const s = w.slots[DAYS.indexOf(day)]!;
  if (s.meal === meal) return null;
  const old = s.meal;
  // Already another night's dinner this week (#1095: "swap tonight's for the rigatoni", which was Wednesday's): the two
  // nights trade, each meal with its own changes and photo, so neither night is lost and nothing is cooked twice.
  const other = w.slots.find((o) => o !== s && o.meal === meal);
  if (other) {
    [s.meal, other.meal] = [other.meal, s.meal];
    [s.custom, other.custom] = [other.custom, s.custom];
    [s.photo, other.photo] = [other.photo, s.photo];
    return `${DAY_NAME[day]}: ${nameOf(f, meal)} instead of ${nameOf(f, old)}, which moves to ${DAY_NAME[other.day]}.`;
  }
  w.slots.forEach((o2) => (o2.backups = o2.backups.filter((b) => b !== meal)));
  s.backups = [old, ...s.backups].filter((b) => b !== meal).slice(0, 2);
  s.meal = meal;
  s.custom = {};
  s.photo = null;
  w.picks = w.picks.filter((p) => p !== meal);
  return `${DAY_NAME[day]}: ${nameOf(f, meal)} instead of ${nameOf(f, old)}.`;
}

/** Replaces a night's main with its first usable backup (or the catalog's freshest), refilling the backups. */
function replaceMain(f: MealsState, day: Day): string | null {
  const w = f.week!;
  const s = w.slots[DAYS.indexOf(day)]!;
  const old = s.meal;
  const ok = new Set(candidates(f).map((x) => x.id));
  const used = inWeek(w);
  const next = s.backups.find((b) => ok.has(b)) ?? candidates(f, used).find((x) => x.cuisine === mealNamed(f, old)?.cuisine)?.id ?? candidates(f, used)[0]?.id;
  if (!next) return null;
  s.meal = next;
  s.custom = {};
  s.photo = null;
  const others = new Set(w.slots.filter((x) => x !== s).flatMap((x) => [x.meal, ...x.backups]));
  s.backups = backupsFor(f, mealNamed(f, next)!, s.backups.filter((b) => b !== next && b !== old), new Set([...others, old]));
  w.picks = w.picks.filter((p) => p !== next);
  return `${DAY_NAME[day]}: ${nameOf(f, next)} instead of ${nameOf(f, old)}.`;
}

/** Puts a quick lunch on a day (`meal`), or last night's leftovers (null); what was there becomes a backup. */
function putLunch(f: MealsState, day: Day, meal: string | null): string | null {
  const i = DAYS.indexOf(day);
  const s = f.week!.slots[i]!;
  const was = lunchView(f, s);
  if (meal === null) {
    if (i === 0 || s.lunch.leftoverOf !== null) return null;
    s.lunch = { ...leftovers(i), protein: slotDish(f, f.week!.slots[i - 1]!)?.macros.protein ?? 0, backups: lunchBackupsFor(f, null, [s.lunch.meal ?? "", ...s.lunch.backups]) };
  } else {
    if (s.lunch.meal === meal) return null;
    const m = mealNamed(f, meal)!;
    s.lunch = { text: m.name, protein: m.macros.protein, leftoverOf: null, shop: [], meal, backups: lunchBackupsFor(f, meal, [s.lunch.meal ?? "", ...s.lunch.backups]) };
  }
  return `${DAY_NAME[day]}'s lunch: ${lunchView(f, s).name} instead of ${was.name.toLowerCase()}.`;
}

/** A day's quick lunch that no longer fits (passed on, avoided): its first usable backup, else leftovers, else the salad. */
function replaceLunch(f: MealsState, s: Slot): string {
  const ok = candidates(f, [], "lunch");
  const next = s.lunch.backups.find((b) => ok.some((x) => x.id === b)) ?? ok.find((x) => x.id !== s.lunch.meal)?.id;
  const i = DAYS.indexOf(s.day);
  const said = next ? putLunch(f, s.day, next) : i > 0 ? putLunch(f, s.day, null) : null;
  if (said) return said;
  s.lunch = { ...f.profile.salad, meal: null, backups: [] };
  return `${DAY_NAME[s.day]}'s lunch: ${s.lunch.text}.`;
}

/** Whether a place on the table has nothing on it: skipped for no reason, or a lunch left over from a night that isn't cooked. */
export function isOpen(f: MealsState, s: Slot, course: Course): boolean {
  if (course === "dinner") return s.skip?.dinner === "skip";
  if (s.skip?.lunch) return s.skip.lunch === "skip";
  const from = leftoverSlot(f, s);
  return !!from && !cooksDinner(from);
}
const putBack = (s: Slot, course: Course, why: SkipReason | null) => {
  const skip: Skip = { ...s.skip };
  if (why) skip[course] = why;
  else delete skip[course];
  if (Object.keys(skip).length) s.skip = skip;
  else delete s.skip;
};
/** Puts a dish on the table, in the version Nikita keeps, over whatever was there. */
function setPlate(f: MealsState, s: Slot, course: Course, meal: Meal, custom: Custom = meal.mine ?? {}): void {
  const own = clone(custom);
  putBack(s, course, null);
  if (course === "lunch") {
    s.lunch = { text: meal.name, protein: meal.macros.protein, leftoverOf: null, shop: [], meal: meal.id, backups: s.lunch.backups.filter((b) => b !== meal.id), ...(Object.keys(own).length && { custom: own }) };
    return;
  }
  const was = mealNamed(f, s.meal);
  if (was && was.id !== meal.id && was.course === "dinner") s.backups = [was.id, ...s.backups].slice(0, 2);
  s.backups = s.backups.filter((b) => b !== meal.id);
  s.meal = meal.id;
  s.custom = own;
  s.photo = null;
  s.helloFresh = false;
  s.inCart = true;
}
/** What's on a plate that can be picked up: a dish and its changes. */
function plateAt(f: MealsState, s: Slot, course: Course): { meal: Meal; custom: Custom } | null {
  if (isOpen(f, s, course) || s.skip?.[course] || (course === "dinner" && s.helloFresh)) return null;
  const meal = course === "dinner" ? mealNamed(f, s.meal) : s.lunch.meal ? mealNamed(f, s.lunch.meal) : undefined;
  return meal ? { meal, custom: (course === "dinner" ? s.custom : s.lunch.custom) ?? {} } : null;
}
/** Counts a week that's over: each dinner cooked and each lunch made was had once more. */
function countEaten(f: MealsState, w: Week, stamp: string): void {
  const had = (meal: Meal | undefined) => {
    if (!meal) return;
    meal.timesHad += 1;
    meal.lastHad = stamp;
  };
  for (const s of w.slots) {
    if (s.lunch.meal && !lunchSkipped(s)) had(mealNamed(f, s.lunch.meal));
    if (cooksDinner(s) && s.inCart) had(mealNamed(f, s.meal));
  }
}
/** Last week's fresh food doesn't count as in the house any more. */
function clearFresh(f: MealsState): void {
  if (f.stock) f.stock = Object.fromEntries(Object.entries(f.stock).filter(([k]) => !FRESH.test(k)));
}
/** An empty table: every meal open, but the weekend dinners he orders in. */
function clearTable(w: Week): Week {
  for (const s of w.slots) s.skip = { dinner: s.skip?.dinner ?? "skip", lunch: "skip" };
  return w;
}
/** The night after: its lunch is the extra portion, when there is one and nothing else is planned for it. */
function leftoverFollows(f: MealsState, i: number): void {
  const w = f.week!;
  const s = w.slots[i]!;
  const next = w.slots[i + 1];
  if (!next) return;
  const extra = cooksDinner(s) && (s.custom.n ?? 0) > (s.forTwo ? 2 : 1);
  if (extra && isOpen(f, next, "lunch")) {
    putBack(next, "lunch", null);
    next.lunch = { ...leftovers(i + 1), protein: slotDish(f, s)?.macros.protein ?? 0 };
  } else if (!extra && s.custom.n !== undefined && next.lunch.leftoverOf === i && !next.skip?.lunch) putBack(next, "lunch", "skip");
}

/** Drops backups that no longer fit (passed on, or avoided) and tops each night back up to two. */
function refill(f: MealsState) {
  const w = f.week!;
  const ok = new Set(candidates(f).map((x) => x.id));
  for (const s of w.slots) s.lunch.backups = lunchBackupsFor(f, s.lunch.meal, s.lunch.backups);
  for (const s of w.slots) {
    s.backups = s.backups.filter((b) => ok.has(b));
    if (s.backups.length >= 2) continue;
    const others = new Set(w.slots.filter((x) => x !== s).flatMap((x) => [x.meal, ...x.backups]));
    s.backups = backupsFor(f, mealNamed(f, s.meal)!, s.backups, others);
  }
}

/** "Roma tomatoes (2)", "Cilantro (0.25 cup)": a change's lines, for its words. */
const lineWords = (list: Ingredient[]) => list.map((i) => shopLine(i)).join(", ");

const escRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * One recipe edit on a night (#1027), in place on `s.custom.recipe`: the words for it, or null when it changed nothing
 * (a step that isn't there, a word no ingredient has).
 */
function editRecipe(f: MealsState, s: Slot, meal: Meal, e: Extract<BaseEdit, { op: "recipe" }>): string | null {
  const r: RecipeEdit = { ...s.custom.recipe };
  const before = dishOf(f, meal, s.custom);
  const steps = [...before.meal.steps];
  const name = `${DAY_NAME[s.day]}'s ${meal.name}`;
  let said: string;
  switch (e.action) {
    case "add-step": {
      if (steps.length >= RECIPE_STEPS_MAX) return null;
      const at = Math.min(Math.max(1, e.step ?? steps.length + 1), steps.length + 1);
      steps.splice(at - 1, 0, e.text!);
      r.steps = steps;
      if (e.add?.length) r.add = [...(r.add ?? []), ...e.add].slice(0, 16);
      said = `${name}: new step ${at}, "${e.text!.slice(0, 80)}"${e.add?.length ? `, with ${lineWords(e.add)}` : ""}.`;
      break;
    }
    case "edit-step": {
      if (!steps[e.step! - 1]) return null;
      steps[e.step! - 1] = e.text!;
      r.steps = steps;
      said = `${name}: step ${e.step} now reads "${e.text!.slice(0, 80)}".`;
      break;
    }
    case "remove-step": {
      if (!steps[e.step! - 1] || steps.length <= 1) return null;
      const [gone] = steps.splice(e.step! - 1, 1);
      r.steps = steps;
      said = `${name}: took out step ${e.step} ("${gone!.slice(0, 60)}").`;
      break;
    }
    case "drop":
    case "replace": {
      const terms = e.terms!;
      const has = (i: Ingredient) => terms.some((t) => i.item.toLowerCase().includes(t));
      const hit = before.ingredients.filter(has);
      if (!hit.length) return null;
      // Something added for the night that's dropped now goes with it.
      r.add = (r.add ?? []).filter((i) => !has(i));
      r.drop = [...new Set([...(r.drop ?? []), ...terms])].slice(0, 20);
      const out = [...new Set(hit.map((i) => i.item.toLowerCase()))].join(", ");
      if (e.action === "replace") {
        r.add = [...r.add, ...e.add!].slice(0, 16);
        // The steps name the new one where they named the old (one ingredient in for one word out).
        if (e.add!.length === 1 && terms.length === 1) {
          const re = new RegExp(`(?<![\\p{L}])${escRe(terms[0]!)}(?![\\p{L}])`, "giu");
          const renamed = steps.map((t) => t.replace(re, e.add![0]!.item.toLowerCase()));
          if (renamed.some((t, k) => t !== steps[k])) r.steps = renamed;
        }
        said = `${name}: ${lineWords(e.add!)} in place of ${out}.`;
      } else said = `${name}: took out ${out}.`;
      break;
    }
    case "add": {
      r.add = [...(r.add ?? []), ...e.add!].slice(0, 16);
      said = `${name}: added ${lineWords(e.add!)}.`;
      break;
    }
  }
  if (!r.add?.length) delete r.add;
  if (!r.drop?.length) delete r.drop;
  s.custom = { ...s.custom, recipe: r };
  if (!Object.keys(r).length) delete s.custom.recipe;
  return said;
}

/** Applies one edit (pure). The file comes back new, with Undo set for anything that changed the plan. */
export function applyEdit(file: MealsFile, edit: MealEdit, now: number): EditResult {
  if (!edit.week || !file.week || edit.week === file.week.start) return applyNow(file, edit, now);
  // A week ahead (#721): it stands in as `week` for the edit, then goes back to its place, and so does its Undo.
  const k = file.ahead.findIndex((w) => w.start === edit.week);
  if (k < 0) return { ok: false, error: "no-week" };
  const swap = <T extends MealsState>(x: T): T => {
    const ahead = [...x.ahead];
    const w = ahead[k]!;
    ahead[k] = x.week!;
    return { ...x, week: w, ahead };
  };
  const swapped = swap(file);
  const got = applyNow(swapped, edit, now);
  if (!got.ok) return got;
  const out = swap(got.file);
  const undo = got.file.undo && got.file.undo !== swapped.undo ? { ...got.file.undo, state: swap(got.file.undo.state) } : got.file.undo;
  return { ...got, file: { ...out, undo } };
}

function applyNow(file: MealsFile, edit: MealEdit, now: number): EditResult {
  if (edit.op === "undo") {
    if (!file.undo) return { ok: false, error: "no-undo" };
    return { ok: true, file: { v: 1, ...clone(file.undo.state), undo: null }, changes: [`Undid: ${file.undo.label}`] };
  }
  const f: MealsState = clone({ profile: file.profile, catalog: file.catalog, components: file.components, week: file.week, ahead: file.ahead, ...(file.stock && { stock: file.stock }), ...(file.last && { last: file.last }) });
  const before: MealsState = clone(f);
  const stamp = new Date(now).toISOString();
  const changes: string[] = [];
  let label = "";
  const needWeek = (): Week | null => f.week;

  if (edit.op === "photo") {
    // Set when the photo library answers, never by a tap: it changes nothing about what's cooked, so the Undo stays as it was.
    if (edit.day) {
      if (!f.week) return { ok: false, error: "no-week" };
      f.week.slots[DAYS.indexOf(edit.day)]!.photo = edit.photo;
      f.week.photoQueue = f.week.photoQueue.filter((d) => d !== edit.day);
    } else {
      const meal = mealNamed(f, edit.meal ?? "");
      if (!meal) return { ok: false, error: "not-found" };
      meal.photo = edit.photo;
    }
    return { ok: true, file: { v: 1, ...f, undo: file.undo }, changes: ["Photo saved."] };
  }

  if (edit.op === "order-store") {
    // Which DoorDash store a meal orders from (#1195): a preference, not the plan, so the Undo stays as it was.
    const key = mealKey(edit.day, edit.course);
    if (edit.store) f.profile.orderIn.stores[key] = edit.store;
    else delete f.profile.orderIn.stores[key];
    const meal = `${DAY_NAME[edit.day]} ${edit.course}s`;
    return { ok: true, file: { v: 1, ...f, undo: file.undo }, changes: [edit.store ? `${edit.store.name} is remembered for ${meal}.` : `No store remembered for ${meal} now.`] };
  }

  switch (edit.op) {
    case "swap": {
      if (!needWeek()) return { ok: false, error: "no-week" };
      const meal = mealNamed(f, edit.meal);
      if (!meal || meal.passed || meal.course !== "dinner") return { ok: false, error: "bad-meal" };
      const said = putOn(f, edit.day, meal.id);
      if (said) changes.push(said);
      label = `${DAY_NAME[edit.day]} swapped`;
      break;
    }
    case "nope": {
      if (!needWeek()) return { ok: false, error: "no-week" };
      const s = f.week!.slots[DAYS.indexOf(edit.day)]!;
      const meal = mealNamed(f, s.meal)!;
      meal.passed = true;
      const said = replaceMain(f, edit.day);
      if (!said) return { ok: false, error: "no-backup" };
      changes.push(`Passed on ${meal.name}.`, said);
      label = `Not for me: ${meal.name}`;
      break;
    }
    case "lunch": {
      if (!needWeek()) return { ok: false, error: "no-week" };
      let meal: Meal | undefined;
      if (edit.meal) {
        meal = mealNamed(f, edit.meal);
        if (!meal || meal.passed || meal.course !== "lunch") return { ok: false, error: "bad-meal" };
      } else if (edit.day === "mon") return { ok: false, error: "bad-meal" };
      const said = putLunch(f, edit.day, meal?.id ?? null);
      if (said) changes.push(said);
      label = `${DAY_NAME[edit.day]}'s lunch`;
      break;
    }
    case "night": {
      if (!needWeek()) return { ok: false, error: "no-week" };
      const s = f.week!.slots[DAYS.indexOf(edit.day)]!;
      if (edit.helloFresh !== undefined) {
        s.helloFresh = edit.helloFresh;
        changes.push(`${DAY_NAME[edit.day]}: ${edit.helloFresh ? "HelloFresh, so nothing to cook or buy" : "back to cooking"}.`);
      }
      if (edit.forTwo !== undefined) {
        s.forTwo = edit.forTwo;
        changes.push(`${DAY_NAME[edit.day]}: ${edit.forTwo ? "for two" : "for one"}.`);
      }
      if (edit.inCart !== undefined) {
        s.inCart = edit.inCart;
        changes.push(`${DAY_NAME[edit.day]}: ${edit.inCart ? "in the cart" : "left out of the cart"}.`);
      }
      for (const [course, why] of [["dinner", edit.skipDinner], ["lunch", edit.skipLunch]] as const) {
        if (why === undefined || (s.skip?.[course] ?? null) === why) continue;
        const skip: Skip = { ...s.skip };
        if (why) skip[course] = why;
        else delete skip[course];
        if (Object.keys(skip).length) s.skip = skip;
        else delete s.skip;
        const said = why === "order" ? "ordered in" : why ? `skipped${why === "skip" ? "" : ` (${SKIP_NAME[why].toLowerCase()})`}` : "back on";
        changes.push(`${DAY_NAME[edit.day]}'s ${course}: ${said}${why ? ", so nothing to cook or buy for it" : ""}.`);
      }
      label = `${DAY_NAME[edit.day]} changed`;
      break;
    }
    case "customize": {
      if (!needWeek()) return { ok: false, error: "no-week" };
      const slot = f.week!.slots[DAYS.indexOf(edit.day)]!;
      const lunchMeal = slot.lunch.meal ? mealNamed(f, slot.lunch.meal) : undefined;
      if (edit.course === "lunch" && !lunchMeal) return { ok: false, error: "not-found" };
      // A lunch's version is changed the same way: it stands in for the night, then goes back to its own place.
      const s = edit.course === "lunch" ? { ...slot, custom: slot.lunch.custom ?? {} } : slot;
      const meal = edit.course === "lunch" ? lunchMeal! : mealNamed(f, s.meal)!;
      if (edit.reset) s.custom = {};
      if (edit.n !== undefined) s.custom = { ...s.custom, n: edit.n };
      if (edit.sub) {
        const sub = { ...s.custom.sub };
        if ("undo" in edit.sub) delete sub[edit.sub.item];
        else sub[edit.sub.item] = edit.sub.to;
        s.custom = { ...s.custom, sub };
        if (!Object.keys(sub).length) delete s.custom.sub;
      }
      if (edit.part) {
        const p = meal.parts[edit.part.index];
        const cp = componentNamed(f, edit.part.option);
        if (!p || !cp || cp.role !== p.role) return { ok: false, error: "bad-meal" };
        const parts = { ...(s.custom.parts ?? {}) };
        if (edit.part.option === p.option) delete parts[String(edit.part.index)];
        else parts[String(edit.part.index)] = edit.part.option;
        s.custom = { ...s.custom, parts };
        if (!Object.keys(parts).length) delete s.custom.parts;
      }
      if (edit.portion !== undefined) {
        s.custom = { ...s.custom, portion: edit.portion };
        if (edit.portion === 1) delete s.custom.portion;
      }
      if (edit.spice) {
        s.custom = { ...s.custom, spice: edit.spice };
        if (edit.spice === (f.profile.spice ?? meal.spice)) delete s.custom.spice;
      }
      s.photo = null;
      if (edit.course === "lunch") {
        if (Object.keys(s.custom).length) slot.lunch.custom = s.custom;
        else delete slot.lunch.custom;
      } else if (edit.n !== undefined) leftoverFollows(f, DAYS.indexOf(edit.day));
      const d = dishOf(f, meal, s.custom);
      if (edit.n !== undefined) changes.push(`${DAY_NAME[edit.day]}: ${meal.name}, ${edit.n} ${edit.n === 1 ? "portion" : "portions"}.`);
      else changes.push(d.customized ? `${DAY_NAME[edit.day]}: ${meal.name}, ${d.changes.join(", ").toLowerCase()}.` : `${DAY_NAME[edit.day]}: ${meal.name} as written.`);
      label = `${DAY_NAME[edit.day]} customized`;
      if (edit.cooking && weekStage(before.week) === "finalized") return { ok: true, file: { v: 1, ...f, undo: { label, at: stamp, state: before } }, changes };
      break;
    }
    case "table": {
      if (!needWeek()) return { ok: false, error: "no-week" };
      const put = edit.put.map((p) => ({ ...p, s: f.week!.slots[DAYS.indexOf(p.day)]!, dish: mealNamed(f, p.meal) }));
      if (put.some((p) => !p.dish || p.dish.passed)) return { ok: false, error: "bad-meal" };
      for (const p of put) {
        if (edit.only === "open" && !isOpen(f, p.s, p.course)) continue;
        setPlate(f, p.s, p.course, p.dish!);
        changes.push(`${DAY_NAME[p.day]} ${p.course}: ${p.dish!.name}.`);
      }
      label = edit.label ?? (put.length === 1 ? `${DAY_NAME[put[0]!.day]}'s ${put[0]!.course}` : `${changes.length} meals planned`);
      break;
    }
    case "move": {
      if (!needWeek()) return { ok: false, error: "no-week" };
      const a = f.week!.slots[DAYS.indexOf(edit.from.day)]!;
      const b = f.week!.slots[DAYS.indexOf(edit.to.day)]!;
      const from = plateAt(f, a, edit.from.course);
      if (!from) return { ok: false, error: "not-found" };
      const to = plateAt(f, b, edit.to.course);
      // Portions belong to the night, not the dish.
      const own = (c: Custom): Custom => {
        const rest = { ...c };
        delete rest.n;
        return rest;
      };
      setPlate(f, b, edit.to.course, from.meal, own(from.custom));
      if (to) setPlate(f, a, edit.from.course, to.meal, own(to.custom));
      else putBack(a, edit.from.course, "skip");
      changes.push(to ? `${from.meal.name} and ${to.meal.name} traded places.` : `${from.meal.name} moved to ${DAY_NAME[edit.to.day]} ${edit.to.course}.`);
      label = to ? "Swapped two meals" : `Moved ${from.meal.name}`;
      break;
    }
    case "stock": {
      f.stock = { ...f.stock, ...edit.set };
      const names = Object.keys(edit.set);
      changes.push(names.length === 1 ? `${names[0]![0]!.toUpperCase()}${names[0]!.slice(1)}: ${["out", "running low", "in the house"][edit.set[names[0]!]!]}.` : "Noted what's in the house.");
      label = "What's in the house";
      break;
    }
    case "keep": {
      if (!needWeek()) return { ok: false, error: "no-week" };
      const plate = plateAt(f, f.week!.slots[DAYS.indexOf(edit.day)]!, edit.course);
      if (!plate) return { ok: false, error: "not-found" };
      const mine = { ...plate.custom };
      delete mine.n;
      delete mine.recipe;
      if (edit.on && Object.keys(mine).length) plate.meal.mine = mine;
      else delete plate.meal.mine;
      changes.push(edit.on ? `Kept your version of ${plate.meal.name}.` : `${plate.meal.name} stays as written.`);
      label = `${plate.meal.name}, your version`;
      break;
    }
    case "this-week": {
      if (f.week && f.week.start >= edit.start) break;
      const gone = [f.week, ...f.ahead].filter((w): w is Week => !!w && w.start < edit.start);
      for (const w of gone) {
        f.week = w;
        countEaten(f, w, stamp);
        f.last = w.slots.map((s) => ({ dinner: plateAt(f, s, "dinner")?.meal.id ?? null, lunch: plateAt(f, s, "lunch")?.meal.id ?? null }));
      }
      const prev = f.week;
      const planned = f.ahead.find((w) => w.start === edit.start);
      f.ahead = f.ahead.filter((w) => w.start > edit.start);
      if (!planned) {
        const week = planWeek(f, edit.start, prev);
        if (!week) return { ok: false, error: "short" };
        f.week = clearTable(week);
      } else f.week = planned;
      clearFresh(f);
      changes.push(planned ? `On to the week of ${edit.start}, as planned.` : `A fresh table for the week of ${edit.start}.`);
      label = "On to this week";
      break;
    }
    case "recipe": {
      if (!needWeek()) return { ok: false, error: "no-week" };
      const s = f.week!.slots[DAYS.indexOf(edit.day)]!;
      const meal = mealNamed(f, s.meal);
      if (!meal || !cooksDinner(s)) return { ok: false, error: "not-found" };
      const said = editRecipe(f, s, meal, edit);
      if (!said) return { ok: false, error: "not-found" };
      changes.push(said);
      label = `${DAY_NAME[edit.day]}'s recipe`;
      // Finalized (#1027): the recipe changes and nothing else. The week stays finalized, so the Kitchen list, the cart
      // and any order are left exactly as they were.
      if (weekStage(before.week) === "finalized") return { ok: true, file: { v: 1, ...f, undo: { label, at: stamp, state: before } }, changes };
      break;
    }
    case "avoid": {
      const rule: Avoid = { term: edit.term, ...(edit.unless && { unless: edit.unless }) };
      f.profile.avoid = [...f.profile.avoid.filter((a) => a.term !== rule.term), rule].slice(-40);
      changes.push(`Noted: no ${rule.term}${rule.unless ? ` unless there's ${rule.unless}` : ""}.`);
      forEachWeek(f, () => {
        for (const s of f.week?.slots ?? []) {
          const meal = mealNamed(f, s.meal)!;
          if (!dishBreaks(f, meal, s.custom)) continue;
          const said = replaceMain(f, s.day);
          changes.push(said ?? `${DAY_NAME[s.day]}: ${meal.name} has ${rule.term}, and nothing else fits. Swap it by hand.`);
        }
        for (const s of f.week?.slots ?? []) {
          const lunch = s.lunch.meal ? mealNamed(f, s.lunch.meal) : undefined;
          if (lunch && dishBreaks(f, lunch)) changes.push(replaceLunch(f, s));
        }
        if (f.week) refill(f);
      });
      if (breaks([rule], [f.profile.topUp.text, ...f.profile.topUp.shop.map((i) => i.item)])) changes.push(`The daily top-up has ${rule.term} in it; change it in the taste profile.`);
      if (f.week?.slots.some((s) => !s.lunch.meal && breaks([rule], [s.lunch.text, ...s.lunch.shop.map((i) => i.item)]))) changes.push(`A lunch has ${rule.term} in it.`);
      label = `No ${rule.term}`;
      break;
    }
    case "unavoid": {
      const had = f.profile.avoid.length;
      f.profile.avoid = f.profile.avoid.filter((a) => a.term !== edit.term);
      if (f.profile.avoid.length === had) return { ok: false, error: "not-found" };
      changes.push(`${edit.term[0]!.toUpperCase()}${edit.term.slice(1)} is back on the table.`);
      label = `${edit.term} allowed`;
      break;
    }
    case "like": {
      const had = f.profile.likes.some((l) => l.toLowerCase() === edit.term);
      if (!edit.liked && !had) return { ok: false, error: "not-found" };
      f.profile.likes = edit.liked ? [...f.profile.likes.filter((l) => l.toLowerCase() !== edit.term), edit.term].slice(-20) : f.profile.likes.filter((l) => l.toLowerCase() !== edit.term);
      changes.push(edit.liked ? `Noted: you like ${edit.term}. Meals with it come first when a week is planned.` : `Took ${edit.term} off your likes.`);
      label = edit.liked ? `Likes ${edit.term}` : `${edit.term} off the likes`;
      break;
    }
    case "heat": {
      f.profile.spice = edit.spice;
      // A night set to what is now the house heat no longer needs its own.
      for (const s of allWeeks(f).flatMap((w) => w.slots)) if (s.custom.spice && s.custom.spice === edit.spice) delete s.custom.spice;
      changes.push(edit.spice ? `Every night is cooked ${edit.spice === "medium" ? "at medium heat" : edit.spice} now, unless a night says otherwise.` : "Every night is back to the heat its recipe says.");
      label = edit.spice ? `Heat: ${edit.spice}` : "Heat as written";
      break;
    }
    case "order-in": {
      f.profile.orderIn.weekends = edit.weekends;
      // The draft weeks follow (a finalized week's shopping is done, so it stays as it is): on, each weekend dinner
      // cooked from the plan is ordered in; off, each weekend dinner ordered in is back on.
      let n = 0;
      for (const w of allWeeks(f))
        for (const s of w.confirmedAt ? [] : w.slots.filter((x) => WEEKEND.includes(x.day))) {
          if (edit.weekends && cooksDinner(s)) {
            s.skip = { ...s.skip, dinner: "order" };
            n++;
          } else if (!edit.weekends && ordersIn(s, "dinner")) {
            const rest: Skip = { ...s.skip };
            delete rest.dinner;
            if (Object.keys(rest).length) s.skip = rest;
            else delete s.skip;
            n++;
          }
        }
      const nights = `${n} weekend dinner${n === 1 ? "" : "s"} in the draft weeks`;
      changes.push(edit.weekends ? `Weekends order in: Saturday's and Sunday's dinners come from DoorDash${n ? ` (${nights} now)` : ""}.` : `Weekends are cooked again${n ? ` (${nights} back on)` : ""}.`);
      label = edit.weekends ? "Weekends order in" : "Weekends cooked";
      break;
    }
    case "goal":
      f.profile.proteinGoal = edit.protein;
      changes.push(`Protein goal: ${edit.protein} g a day.`);
      label = "Protein goal";
      break;
    case "pass": {
      const meal = mealNamed(f, edit.meal);
      if (!meal) return { ok: false, error: "not-found" };
      meal.passed = edit.passed;
      changes.push(edit.passed ? `Passed on ${meal.name}.` : `${meal.name} is back in the catalog.`);
      const here = f.week?.start;
      const eaten = (day: Day, course: Course) => f.week?.start === here && edit.eaten?.day === day && edit.eaten.course === course;
      forEachWeek(f, () => {
        if (edit.passed) for (const s of f.week?.slots ?? []) if (s.meal === meal.id && !eaten(s.day, "dinner")) changes.push(replaceMain(f, s.day) ?? "");
        if (edit.passed) for (const s of f.week?.slots ?? []) if (s.lunch.meal === meal.id && !eaten(s.day, "lunch")) changes.push(replaceLunch(f, s));
        if (f.week) refill(f);
      });
      label = edit.passed ? `Passed on ${meal.name}` : `${meal.name} back`;
      break;
    }
    case "next-week": {
      const prev = f.week;
      if (prev) {
        countEaten(f, prev, stamp);
        f.last = prev.slots.map((s) => ({ dinner: plateAt(f, s, "dinner")?.meal.id ?? null, lunch: plateAt(f, s, "lunch")?.meal.id ?? null }));
        clearFresh(f);
      }
      // A week planned ahead (#721) becomes this week as it was planned; otherwise a fresh one.
      const [next, ...rest] = f.ahead;
      if (next) {
        f.week = next;
        f.ahead = rest;
        changes.push(`On to the week of ${next.start}, as planned.`);
        label = "On to next week";
        break;
      }
      const start = prev ? addDays(prev.start, 7) : stamp.slice(0, 10);
      const week = planWeek(f, start, prev);
      if (!week) return { ok: false, error: "short" };
      f.week = week;
      changes.push(`Planned the week of ${start}.`);
      label = "Planned next week";
      break;
    }
    case "plan-ahead": {
      if (!f.week) return { ok: false, error: "no-week" };
      if (f.ahead.length >= AHEAD_MAX) return { ok: false, error: "full" };
      const last = f.ahead[f.ahead.length - 1] ?? f.week;
      const start = addDays(last.start, 7);
      const week = planWeek(f, start, last);
      if (!week) return { ok: false, error: "short" };
      f.ahead = [...f.ahead, edit.empty ? clearTable(week) : week];
      changes.push(`Planned the week of ${start}.`);
      label = "Planned a week ahead";
      break;
    }
    case "confirm": {
      if (!needWeek()) return { ok: false, error: "no-week" };
      const w = f.week!;
      w.confirmedAt = stamp;
      // The photo library's queue (#687): every cooked night customized and still without its own photo.
      w.photoQueue = w.slots.filter((s) => cooksDinner(s) && !s.photo && slotDish(f, s)?.customized).map((s) => s.day);
      changes.push(`Confirmed the week.${w.photoQueue.length ? ` ${w.photoQueue.length} customized meal${w.photoQueue.length === 1 ? "" : "s"} will get ${w.photoQueue.length === 1 ? "its" : "their"} own photo.` : ""}`);
      // Confirming keeps the Undo that was there: it changes nothing about what's cooked.
      return { ok: true, file: { v: 1, ...f, undo: file.undo }, changes };
    }
  }
  if (!changes.length) changes.push("Nothing changed.");
  // Any change to the plan makes the week a draft again until it's confirmed.
  if (f.week && before.week?.start === f.week.start && JSON.stringify(f.week.slots) !== JSON.stringify(before.week.slots)) {
    f.week.confirmedAt = null;
    f.week.photoQueue = [];
  }
  return { ok: true, file: { v: 1, ...f, undo: { label, at: stamp, state: before } }, changes: changes.filter(Boolean) };
}

/* ── Adding lunches to a planner that's already there (#719) ── */

export interface LunchMerge {
  file: MealsFile;
  /** Quick lunches new to the catalog. */
  added: number;
  /** Days of the week whose lunch changed. */
  days: number;
}

/**
 * Lunches from a seed, added to the file that's in the store without touching anything else in it: the seed's quick
 * lunches (and any components they need) join the catalog when their id is new, the seed's lunch days come along,
 * and when the week has no quick lunch yet it gets the seed's lunch plan (the same week) or a planned one. Dinners,
 * the taste profile's rules and every edit since stay as they are. Undo puts it back; a second run changes nothing.
 */
export function addLunches(file: MealsFile, seed: MealsFile, now: number): LunchMerge {
  const before: MealsState = clone({ profile: file.profile, catalog: file.catalog, components: file.components, week: file.week, ahead: file.ahead });
  const f: MealsState = clone(before);
  const have = new Set(f.catalog.map((x) => x.id));
  const fresh = seed.catalog.filter((x) => x.course === "lunch" && !have.has(x.id)).slice(0, Math.max(0, CATALOG_MAX - f.catalog.length));
  f.catalog.push(...clone(fresh));
  const parts = new Set(fresh.flatMap((x) => x.parts.map((p) => p.option)));
  const comps = new Set(f.components.map((x) => x.id));
  f.components.push(...seed.components.filter((x) => parts.has(x.id) && !comps.has(x.id)).slice(0, Math.max(0, COMPONENTS_MAX - f.components.length)));
  f.profile.lunchDays = [...seed.profile.lunchDays];
  const w = f.week;
  if (w && !w.slots.some((s) => s.lunch.meal)) {
    const lunches = new Set(f.catalog.filter((x) => x.course === "lunch").map((x) => x.id));
    if (seed.week?.start === w.start && seed.week.slots.some((s) => s.lunch.meal && lunches.has(s.lunch.meal))) {
      w.slots.forEach((s, i) => {
        const l = clone(seed.week!.slots[i]!.lunch);
        s.lunch = { ...l, meal: l.meal && lunches.has(l.meal) ? l.meal : null, backups: l.backups.filter((b) => lunches.has(b)) };
      });
    } else planLunches(f, w.slots);
    // The lunches' backups only: the dinners' stay exactly as they were.
    for (const s of w.slots) s.lunch.backups = lunchBackupsFor(f, s.lunch.meal, s.lunch.backups);
  }
  const days = w ? w.slots.filter((s, i) => JSON.stringify(s.lunch) !== JSON.stringify(before.week!.slots[i]!.lunch)).length : 0;
  if (!fresh.length && !days) return { file, added: 0, days: 0 };
  if (w && days) {
    w.confirmedAt = null;
    w.photoQueue = [];
  }
  return { file: { v: 1, ...f, undo: { label: "Lunches added", at: new Date(now).toISOString(), state: before } }, added: fresh.length, days };
}

/* ── The shopping list ── */

const fmtQty = (q: number): string => {
  const whole = Math.floor(q + 1e-9);
  const frac = q - whole;
  const f = [
    [0.25, "¼"],
    [0.33, "⅓"],
    [0.5, "½"],
    [0.67, "⅔"],
    [0.75, "¾"],
  ].find(([v]) => Math.abs(frac - (v as number)) < 0.05)?.[1];
  if (frac < 0.05) return String(whole);
  if (f) return whole ? `${whole}${f}` : String(f);
  return String(Math.round(q * 10) / 10);
};
/** "Chicken thighs, boneless (2¼ lb)", "Lime (3)". */
export const shopLine = (i: Ingredient): string => {
  const q = i.unit === "lb" || i.unit === "oz" || i.unit === "cup" ? Math.round(i.qty * 4) / 4 : i.unit === "each" || i.unit === "clove" || i.unit === "slice" ? Math.ceil(i.qty - 0.05) : Math.ceil(i.qty * 4 - 0.05) / 4;
  const n = Math.max(q, 0.25);
  const many = n > 1 && !["lb", "oz", "tbsp", "tsp", "each"].includes(i.unit);
  const unit = i.unit === "each" ? "" : ` ${i.unit}${many ? (i.unit === "bunch" ? "es" : "s") : ""}`;
  return `${i.item} (${fmtQty(n)}${unit})`.slice(0, 60);
};

/** How many portions each night's dinner is cooked in: one, two for two, one more for each lunch left over from it (a skipped lunch, #788, takes none). */
export function portionsOf(w: Week): number[] {
  return w.slots.map((s, i) => s.custom.n ?? (s.forTwo ? 2 : 1) + w.slots.filter((o2) => o2.lunch.leftoverOf === i && !lunchSkipped(o2) && cooksDinner(w.slots[i]!)).length);
}

/** One thing the week needs from the store, and the dishes it's for (by meal id). */
export interface Need extends Ingredient {
  /** Some is left at home, but not much. */
  low: boolean;
  meals: string[];
}

/**
 * What the week still needs, summed by item and unit: what's in the house (`stockOf`) is left out, staples included.
 * HelloFresh, skipped (#788) and left-out nights add nothing. `from` (0 Monday to 6) leaves out the days gone by.
 */
export function needsOf(f: MealsState, from = 0): Need[] {
  const w = f.week;
  if (!w) return [];
  const sum = new Map<string, Need>();
  const put = (i: Ingredient, k: number, meal?: string) => {
    const level = stockOf(f, i);
    if (k <= 0 || level === 2) return;
    const key = `${i.item.toLowerCase()}|${i.unit}`;
    const had = sum.get(key) ?? { item: i.item, qty: 0, unit: i.unit, low: level === 1, meals: [] };
    sum.set(key, { ...had, qty: had.qty + i.qty * k, meals: meal && !had.meals.includes(meal) ? [...had.meals, meal] : had.meals });
  };
  const portions = portionsOf(w);
  w.slots.forEach((s, i) => {
    if (i < from) return;
    const d = cooksDinner(s) && s.inCart ? slotDish(f, s) : null;
    for (const x of d?.ingredients ?? []) put(x, portions[i]! * d!.portion, d!.meal.id);
    if (lunchSkipped(s)) return;
    // A quick lunch is bought for one (#719) unless it says otherwise; a lunch's own extras come along unless it's left over from a night that isn't cooked.
    const quick = lunchDish(f, s);
    if (quick) for (const x of quick.ingredients) put(x, (s.lunch.custom?.n ?? 1) * quick.portion, quick.meal.id);
    const night = s.lunch.leftoverOf === null ? null : w.slots[s.lunch.leftoverOf]!;
    if (!quick && (!night || (cooksDinner(night) && night.inCart))) for (const x of s.lunch.shop) put(x, 1);
  });
  for (const x of f.profile.topUp.shop) put(x, 1);
  return [...sum.values()];
}

/** The same, as plain ingredients. */
export const shoppingList = (f: MealsState, from = 0): Ingredient[] => needsOf(f, from).map(({ item, qty, unit }) => ({ item, qty, unit }));

/** Which days of a week are still to shop for: the index of `today` in it, 0 when the week hasn't begun or is long over. */
export function dayIn(start: string, today: string): number {
  const at = Math.round((Date.parse(`${today}T12:00:00Z`) - Date.parse(`${start}T12:00:00Z`)) / 86_400_000);
  return at >= 0 && at <= 6 ? at : 0;
}

/**
 * One customized night that needs its own photo once the week is confirmed. The Desk turns it into the photo
 * library's `MealToShoot` (api/_haven/photoShape.ts: name, description, the components as customized), and writes
 * the id the library answers back with the `photo` edit ({ op: "photo", day, photo }), which takes it off the queue.
 */
export interface PhotoJob {
  day: Day;
  meal: string;
  name: string;
  /** "Quinoa for jasmine rice", "Hot". */
  changes: string[];
  ingredients: string[];
  /** The meal's own photo, for the look to follow, or null. */
  basePhoto: string | null;
}

export function photoJobs(f: MealsState): PhotoJob[] {
  const w = f.week;
  if (!w) return [];
  return w.photoQueue.flatMap((day) => {
    const s = w.slots[DAYS.indexOf(day)]!;
    const d = slotDish(f, s);
    return d ? [{ day, meal: d.meal.id, name: d.meal.name, changes: d.changes, ingredients: d.ingredients.map((i) => i.item), basePhoto: d.meal.photo }] : [];
  });
}

/** The counts the public status view may show: never a meal, an ingredient or a taste. */
export interface MealCounts {
  planned: number;
  cooking: number;
  helloFresh: number;
  confirmed: boolean;
}

export function mealCounts(f: MealsState | null): MealCounts | null {
  if (!f?.week) return null;
  const s = f.week.slots;
  return { planned: s.length, cooking: s.filter((x) => cooksDinner(x) && x.inCart).length, helloFresh: s.filter((x) => x.helloFresh).length, confirmed: f.week.confirmedAt !== null };
}

/** The week in a few plain lines, for Skippy's tool (the whole thing, no photos). */
export function weekWords(f: MealsState): string {
  const w = f.week;
  if (!w) return "No meal plan yet.";
  const lines = w.slots.map((s) => {
    const d = slotDish(f, s);
    const p = dayProtein(f, s);
    const dish = `${d?.meal.name ?? s.meal}${d?.customized ? ` (${d.changes.join(", ").toLowerCase()})` : ""}`;
    const what = s.skip?.dinner === "skip" ? "no dinner planned" : s.skip?.dinner ? `dinner skipped (${SKIP_NAME[s.skip.dinner].toLowerCase()}; ${dish} stays planned)` : s.helloFresh ? "HelloFresh" : dish;
    const extra = [s.forTwo && "for two", !s.inCart && cooksDinner(s) && "left out of the cart"].filter(Boolean).join(", ");
    const l = lunchView(f, s);
    const lunch = isOpen(f, s, "lunch") ? "no lunch planned" : s.skip?.lunch ? `lunch skipped (${SKIP_NAME[s.skip.lunch].toLowerCase()})` : `lunch ${l.name}${l.kind === "quick" && s.lunch.backups.length ? ` (or ${s.lunch.backups.map((b) => nameOf(f, b)).join(" or ")})` : ""}`;
    return `${DAY_NAME[s.day]}: ${what}${extra ? `, ${extra}` : ""}; ${lunch}; ${p.total} g protein for the day; backups ${s.backups.map((b) => nameOf(f, b)).join(" or ") || "none"}.`;
  });
  const avoid = f.profile.avoid.map((a) => (a.unless ? `${a.term} (unless ${a.unless})` : a.term)).join(", ");
  const likes = f.profile.likes.join(", ");
  return [
    `Week of ${w.start}${w.confirmedAt ? ", confirmed" : ", a draft"}. Goal ${f.profile.proteinGoal} g protein a day.${f.profile.spice ? ` House heat: ${f.profile.spice}.` : ""}`,
    ...lines,
    avoid ? `Avoiding: ${avoid}.` : "",
    likes ? `Likes: ${likes}.` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

/** The words a unit goes by in an ingredient line ("2 cups rice", "1 tablespoon oil"). */
const UNIT_WORDS: Record<string, Unit> = {
  lb: "lb", lbs: "lb", pound: "lb", pounds: "lb", oz: "oz", ounce: "oz", ounces: "oz", cup: "cup", cups: "cup", tbsp: "tbsp", tablespoon: "tbsp", tablespoons: "tbsp", tsp: "tsp", teaspoon: "tsp", teaspoons: "tsp",
  each: "each", clove: "clove", cloves: "clove", can: "can", cans: "can", jar: "jar", jars: "jar", pack: "pack", packs: "pack", bunch: "bunch", bunches: "bunch", slice: "slice", slices: "slice", tub: "tub", tubs: "tub", bag: "bag", bags: "bag", bottle: "bottle", bottles: "bottle",
};
const FRACTIONS: Record<string, number> = { "½": 0.5, "¼": 0.25, "¾": 0.75, "⅓": 1 / 3, "⅔": 2 / 3 };

/**
 * An ingredient from a line as Skippy writes it (#1027): "2 roma tomatoes", "0.25 cup cilantro", "1/2 tsp cumin",
 * "salt (pantry)". The amount first (1 without one), then a unit when the next word is one, then the item. Null when
 * there's no item.
 */
export function ingredientLine(line: string): Ingredient | null {
  let rest = plain(line, 80);
  const pantry = /\(\s*pantry\s*\)|\bpantry\b/i.test(rest);
  rest = rest.replace(/\(\s*pantry\s*\)|\bpantry\b/gi, " ").replace(/\s+/g, " ").trim();
  let qty = 1;
  const m = /^(\d+(?:\.\d+)?)?(?:\s*(\d+)\/(\d+))?\s*([½¼¾⅓⅔])?\s*/.exec(rest);
  if (m && m[0].trim()) {
    const whole = m[1] ? Number(m[1]) : 0;
    const frac = m[2] && m[3] && Number(m[3]) > 0 ? Number(m[2]) / Number(m[3]) : 0;
    const sym = m[4] ? FRACTIONS[m[4]]! : 0;
    // "1/2" reads as half, not one and a half: a lone fraction's numerator is caught as the whole number.
    const lone = /^(\d+)\/(\d+)/.exec(rest);
    qty = lone ? Number(lone[1]) / Math.max(1, Number(lone[2])) : whole + frac + sym || 1;
    rest = rest.slice(lone ? lone[0].length : m[0].length).trim();
  }
  const [first, ...more] = rest.split(" ");
  const unit = first ? UNIT_WORDS[first.toLowerCase().replace(/\.$/, "")] : undefined;
  const item = plain((unit ? more.join(" ") : rest).replace(/^of\s+/i, ""), 60);
  if (!item) return null;
  return { item: item[0]!.toUpperCase() + item.slice(1), qty: Math.round(Math.min(100, Math.max(0.01, qty)) * 100) / 100, unit: unit ?? "each", ...(pantry && { pantry: true }) };
}

/** A night's recipe in words for Skippy (#1027): the steps numbered and the ingredients for one portion. */
export function recipeWords(f: MealsState, s: Slot): string {
  const d = slotDish(f, s);
  if (!d) return "There's no meal on that night.";
  const stage = weekStage(f.week);
  return [
    `${DAY_NAME[s.day]}'s ${d.meal.name} (the week is ${stage === "finalized" ? "finalized" : "a draft"})${d.changes.length ? `, ${d.changes.join(", ").toLowerCase()}` : ""}.`,
    ...d.meal.steps.map((t, k) => `${k + 1}. ${t}`),
    `Ingredients for one portion: ${d.ingredients.map((i) => `${shopLine(i)}${i.pantry ? " (pantry)" : ""}`).join(", ")}.`,
  ].join("\n");
}

/** A meal by its id or (loosely) its name, for Skippy's tools; `course` narrows it to dinners or lunches. */
export function findMeal(f: MealsState, said: string, course?: Course): Meal | undefined {
  const k = said.toLowerCase().trim();
  const all = course ? f.catalog.filter((x) => x.course === course) : f.catalog;
  const exact = all.find((x) => x.id === k) ?? all.find((x) => x.name.toLowerCase() === k) ?? all.find((x) => x.name.toLowerCase().includes(k) && k.length >= 3);
  if (exact) return exact;
  // Said loosely (#1095: "the rigatoni", "rigatoni from Wednesday"): every word that names a meal is in its name, the
  // week's own meals first, then the one with the fewest extra words.
  const words = norm(said)
    .split(" ")
    .filter((w) => w.length >= 3 && !MEAL_FILLER.has(w));
  if (!words.length) return undefined;
  const hits = all.filter((x) => !x.passed && words.every((w) => norm(x.name).split(" ").some((n) => sameWord(n, w))));
  if (!hits.length) return undefined;
  const planned = new Set(f.week?.slots.flatMap((s) => [s.meal, s.lunch.meal ?? ""]) ?? []);
  return hits.find((x) => planned.has(x.id)) ?? [...hits].sort((a, b) => a.name.length - b.name.length)[0];
}

/** One word, or the same with a plural "s"/"es" either way. */
const sameWord = (a: string, b: string) => a === b || a === `${b}s` || a === `${b}es` || b === `${a}s` || b === `${a}es`;

/** Words that don't name a meal: articles, nights, "tonight", "dinner". */
const MEAL_FILLER = new Set(["the", "that", "this", "and", "with", "from", "for", "one", "meal", "dinner", "lunch", "tonight", "tonights", "today", "tomorrow", "night", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday", "mon", "tue", "wed", "thu", "fri", "sat", "sun", "instead", "swap", "switch"]);

const norm = (v: string) => v.toLowerCase().replace(/[^\p{L}\p{N} ]+/gu, " ").replace(/\s+/g, " ").trim();

/**
 * A component by what Nikita said ("quinoa", "brown rice", "no rice", "chicken"), for Skippy's tools: the id or the
 * name exactly, then "no …" / "without …" as the role's no-part, then a loose match either way. `role` narrows it
 * (the part being changed); without it, "no rice" finds its role from what follows the "no".
 */
export function componentFor(f: Pick<MealsState, "components">, said: string, role?: Role): Component | undefined {
  const all = allComponents(f).filter((x) => !role || x.role === role);
  const k = norm(said);
  if (!k) return undefined;
  const exact = all.find((x) => x.id === k.replace(/ /g, "-") || norm(x.name) === k);
  if (exact) return exact;
  const none = /^(?:no|none|without|skip(?: the)?|hold(?: the)?)(?: (.+))?$/.exec(k);
  if (none) {
    const of = none[1] ? componentFor(f, none[1], role) : undefined;
    const r = role ?? of?.role;
    return r ? all.find((x) => x.role === r && x.ingredients.length === 0) ?? allComponents(f).find((x) => x.role === r && x.ingredients.length === 0) : undefined;
  }
  if (k.length < 3) return undefined;
  return all.find((x) => norm(x.name).startsWith(k)) ?? all.find((x) => norm(x.name).includes(k)) ?? all.find((x) => k.includes(norm(x.name)));
}
