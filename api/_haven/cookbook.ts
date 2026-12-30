import { groupsOf, lines, MORE, say, type Plan, type Recipe } from "../../rooms/haven/web/kitchen/cooking.js";
import { shopName } from "../../rooms/haven/web/kitchen/shop.js";
import { COMPONENTS, ROLES, type Ingredient, type Meal, type Part, type Role } from "./mealShape.js";

/**
 * The book's second half (rooms/haven/web/kitchen/more.js) in Nikita's own catalog. His planner file is private and only
 * the site writes it, so the server puts these dishes in as it reads the file: his own dishes stay first and untouched,
 * and one of these keeps what he made of it (times had, passed, his version, a photo) while its recipe follows the book.
 */

const USUAL: Plan = { n: 1, size: 1, heat: 1, sub: {} };
const SPICE = ["mild", "medium", "hot", "hot"] as const;

/** A part the plan can swap whole, when the book's amount is exactly that part's. */
const partOf = (i: Ingredient, role: Role): Part | null => {
  const c = COMPONENTS.find((x) => x.role === role && x.ingredients.length === 1 && x.ingredients[0]!.item === i.item && x.ingredients[0]!.qty === i.qty && x.ingredients[0]!.unit === i.unit);
  return c ? { role, option: c.id } : null;
};

function mealOf(r: Recipe): Meal {
  const plan = { ...USUAL, heat: Math.max(1, r.heat) };
  const by = new Map(lines(r, plan).map((l) => [l.name, l]));
  const words = (s: string) => s.replace(/\{([^}~]+)(~?)\}/g, (_, n: string, bare: string) => (by.has(n) ? (bare ? by.get(n)!.now.toLowerCase() : say(by.get(n)!)) : n));
  const parts: Part[] = [];
  const ingredients: Ingredient[] = [];
  for (const [name, qty, unit, role] of r.ing) {
    const i = { item: shopName(name), qty, unit } as Ingredient;
    const part = (ROLES as readonly string[]).includes(role) ? partOf(i, role as Role) : null;
    if (part) parts.push(part);
    else ingredients.push(i);
  }
  const cap = (s: string) => s[0]!.toUpperCase() + s.slice(1);
  return {
    id: r.id,
    name: r.name,
    cuisine: r.from,
    minutes: r.min,
    blurb: r.say,
    steps: groupsOf(r, plan).map((g) => g.lines.map((l) => cap(words(l.t)) + (l.timers[0] ? ` (${l.timers[0][1]} min)` : "")).join(" ").slice(0, 240)),
    ingredients,
    parts,
    macros: { protein: r.p, carbs: r.c, fat: r.f, kcal: r.k },
    spice: SPICE[r.heat] ?? "medium",
    photo: null,
    timesHad: 0,
    lastHad: null,
    passed: false,
    source: "desk",
    course: r.course ?? "dinner",
  };
}

export const BOOK: readonly Meal[] = MORE.map(mealOf);

type Raw = Record<string, unknown>;
const isObj = (v: unknown): v is Raw => typeof v === "object" && v !== null && !Array.isArray(v);
const plainName = (v: unknown) => String(v ?? "").toLowerCase().replace(/[^a-z]/g, "");

/** The planner file as stored, with the book's dishes in its catalog (and in the one Undo would bring back). */
export function withBook(raw: unknown): unknown {
  if (!isObj(raw) || !Array.isArray(raw.catalog) || !raw.catalog.length) return raw;
  const his = raw.catalog as unknown[];
  const at = new Map(his.filter(isObj).map((m) => [m.id, m]));
  const names = new Set(his.filter(isObj).map((m) => plainName(m.name)));
  const isBook = new Set(BOOK.map((m) => m.id));
  const catalog = [
    ...his.filter((m) => !(isObj(m) && isBook.has(String(m.id)))),
    ...BOOK.filter((m) => at.has(m.id) || !names.has(plainName(m.name))).map((m) => {
      const { photo, timesHad, lastHad, passed, mine } = at.get(m.id) ?? {};
      return at.has(m.id) ? { ...m, photo, timesHad, lastHad, passed, ...(mine !== undefined && { mine }) } : m;
    }),
  ];
  const undo = isObj(raw.undo) && isObj(raw.undo.state) ? { undo: { ...raw.undo, state: withBook(raw.undo.state) } } : {};
  return { ...raw, catalog, ...undo };
}
