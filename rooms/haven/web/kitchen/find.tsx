import type { Meal, MealsFile } from "../meals.ts";
import { BY, MORE } from "./cooking.js";
import { missingOf } from "./week.ts";

/** Finding one dish among eighty: a word he types, and a handful of kinds. The rack and the phone's sheet share both. */

const ADDED = new Set(MORE.map((r) => r.id));
const partOf = (m: Meal, role: string) => [m.parts.find((p) => p.role === role)?.option ?? "", BY[m.id]?.ing.find((i) => i[3] === role)?.[0] ?? ""].join(" ");
const meat = (m: Meal) => `${partOf(m, "protein")} ${m.name}`;
const ASIAN = /korean|japanese|chinese|thai|filipino|singapore|indonesian|vietnamese|indian/i;

export const FILTERS: Array<[string, (m: Meal, f: MealsFile) => boolean]> = [
  ["All", () => true],
  ["Just added", (m) => ADDED.has(m.id) && m.timesHad === 0],
  ["20 min", (m) => m.minutes <= 20],
  ["Beef", (m) => /beef|sirloin|steak|picanha|ribeye|chuck/i.test(meat(m))],
  ["Chicken", (m) => /chicken/i.test(meat(m))],
  ["Shellfish", (m) => /shrimp|lobster|scallop|crab|surf/i.test(meat(m))],
  ["Pasta", (m) => /pasta|spaghetti|rigatoni|linguine|ziti|mac\b|alfredo|stroganoff/i.test(`${partOf(m, "carb")} ${m.name}`)],
  ["Asian", (m) => ASIAN.test(m.cuisine)],
  ["Mexican", (m) => /mex/i.test(m.cuisine)],
  ["Most protein", (m) => m.macros.protein >= 90],
  ["Have it all", (m, f) => missingOf(f, m).length === 0],
];

/** Every word he typed starts a word of the dish's name, where it's from, or what's in it. */
const said = (m: Meal, find: string): boolean => {
  const all = ` ${[m.name, m.cuisine, partOf(m, "protein"), partOf(m, "carb"), ...m.ingredients.map((i) => i.item)].join(" ")}`.toLowerCase();
  return find.toLowerCase().split(/\s+/).filter(Boolean).every((w) => all.includes(` ${w}`));
};

export const pick = (f: MealsFile, dishes: Meal[], filter: string, find: string): Meal[] => {
  const ok = FILTERS.find((x) => x[0] === filter)![1];
  return dishes.filter((m) => (find.trim() ? said(m, find) : ok(m, f)));
};

export function Find({ value, onChange }: { value: string; onChange: (s: string) => void }) {
  return (
    <label className="find">
      <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
        <circle cx="10.5" cy="10.5" r="6" />
        <path d="m15 15 5 5" />
      </svg>
      <input type="search" enterKeyHint="search" autoComplete="off" placeholder="Find a dish" aria-label="Find a dish" value={value} onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}
