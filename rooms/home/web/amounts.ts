/**
 * One row for each thing on a list (#1360): two dishes that both need butter put it on the Groceries twice, "Butter (6
 * tbsp)" and "Butter (2 tbsp)". Shown together, with the amounts added up where they are in the same measure. Pure.
 */
const PARTS: Record<string, number> = { "¼": 0.25, "½": 0.5, "¾": 0.75, "⅓": 1 / 3, "⅔": 2 / 3, "⅛": 0.125, "⅜": 0.375, "⅝": 0.625, "⅞": 0.875 };
const NAMED = /^(.+?)\s*\(([^()]+)\)$/;
const AMOUNT = /^(\d+(?:\.\d+)?)?\s*([¼½¾⅓⅔⅛⅜⅝⅞])?\s*(.*)$/u;

function read(amount: string): { n: number; unit: string } | null {
  const m = AMOUNT.exec(amount.trim());
  if (!m || (!m[1] && !m[2])) return null;
  return { n: Number(m[1] ?? 0) + (m[2] ? PARTS[m[2]]! : 0), unit: m[3]!.trim() };
}
function write(n: number): string {
  const whole = Math.floor(n + 0.02), rest = n - whole;
  if (rest < 0.03) return String(whole);
  const part = Object.entries(PARTS).find(([, v]) => Math.abs(v - rest) < 0.03)?.[0];
  return part ? `${whole || ""}${part}` : String(+n.toFixed(1));
}
/** "head" and "heads" are one measure. */
const measure = (u: string) => u.toLowerCase().replace(/s$/, "");

/** The amounts as one: "8 tbsp", or "1 cup and 2 tbsp" when they can't be added. */
export function together(amounts: readonly string[]): string {
  const sums: Array<{ n: number; unit: string }> = [], said: string[] = [];
  for (const a of amounts) {
    const x = read(a);
    if (!x) {
      if (!said.includes(a)) said.push(a);
      continue;
    }
    const had = sums.find((s) => measure(s.unit) === measure(x.unit));
    if (!had) sums.push(x);
    else {
      had.n += x.n;
      if (x.unit.length > had.unit.length) had.unit = x.unit;
    }
  }
  return [...sums.map((s) => `${write(s.n)}${s.unit ? ` ${s.unit}` : ""}`), ...said].join(" and ");
}

export interface Row<T> {
  name: string;
  /** Everything this row stands for; a tick ticks them all. */
  all: T[];
}
export function rowsOf<T extends { name: string }>(items: readonly T[]): Array<Row<T>> {
  const by = new Map<string, { base: string; amounts: string[]; all: T[] }>();
  for (const i of items) {
    const m = NAMED.exec(i.name.trim()), base = m ? m[1]! : i.name.trim(), k = base.toLowerCase();
    const had = by.get(k) ?? { base, amounts: [], all: [] };
    had.all.push(i);
    if (m) had.amounts.push(m[2]!);
    by.set(k, had);
  }
  return [...by.values()].map((r) => ({ all: r.all, name: r.all.length === 1 ? r.all[0]!.name : r.amounts.length ? `${r.base} (${together(r.amounts)})` : r.base }));
}
