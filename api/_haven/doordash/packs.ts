/**
 * From a Kitchen list line ("Ground beef 85/15 (1½ lb)") to what DoorDash is asked for ("Ground beef 85/15") and how
 * many of the item it matched cover it ("Ground Beef 85/15 (1 lb)": two). The item's size is read from its own name.
 * When it doesn't say, the answer is one, except for what a store sells by the piece.
 */

export interface Amount {
  qty: number;
  /** As the list writes it: "lb", "cup", "clove", "can"…; "each" for a bare number. */
  unit: string;
}

const PART: Record<string, number> = { "¼": 0.25, "⅓": 1 / 3, "½": 0.5, "⅔": 2 / 3, "¾": 0.75 };
/** The amount a planned line ends in. A long line is cut at 60 letters, so its bracket may be left open. */
const TAIL = /\s*\(((?:\d+(?:\.\d+)?)?[¼⅓½⅔¾]?)(?:\s+([a-z]+))?\s*(?:\)|$)\s*$/i;

/** What DoorDash is asked for: no amount (it reads as words to search) and no commas (it answers in a comma list). */
export const askName = (line: string): string => line.replace(TAIL, "").replace(/[\s,]+/g, " ").trim() || line.trim();

/** The amount written on a line, or null when there's none. */
export function amountOf(line: string): Amount | null {
  const m = TAIL.exec(line);
  if (!m?.[1]) return null;
  const last = m[1].at(-1)!;
  const qty = last in PART ? Number(m[1].slice(0, -1) || 0) + PART[last]! : Number(m[1]);
  const said = m[2]?.toLowerCase() ?? "each";
  const unit = said === "bunches" ? "bunch" : said.replace(/s$/, "");
  return qty > 0 ? { qty, unit } : null;
}

/** The amount as it's written on the line: "1½ lb", "3". */
export const amountText = (line: string): string | null => {
  const m = TAIL.exec(line);
  return m?.[1] ? [m[1], m[2]].filter(Boolean).join(" ") : null;
};

const GRAMS: Record<string, number> = { lb: 453.6, oz: 28.35, g: 1, kg: 1000 };
const OUNCES: Record<string, number> = { cup: 8, tbsp: 0.5, tsp: 1 / 6 };
const FLUID: Record<string, number> = { "fl oz": 1, ml: 1 / 29.57, l: 33.8, gal: 128, qt: 32, pt: 16 };
/** Sold loose, so three limes are three of them. */
const LOOSE = /\b(limes?|lemons?|oranges?|apples?|bananas?|pears?|mangos?|mangoes|peach(?:es)?|avocados?|onions?|shallots?|potato(?:es)?|tomato(?:es)?|peppers?|jalapeños?|jalapenos?|cucumbers?|zucchinis?|carrots?|eggplants?)\b/i;
/** Past this it's a misread size, not a shopping trip. */
const MOST = 6;

const sizeIn = (name: string, units: string): { n: number; unit: string } | null => {
  const m = new RegExp(`(\\d+(?:\\.\\d+)?)\\s*-?\\s*(${units})s?\\b`, "i").exec(name);
  return m && Number(m[1]) > 0 ? { n: Number(m[1]), unit: m[2]!.toLowerCase().replace(/[.\s]+/g, " ") } : null;
};
/** A tenth short is close enough. */
const packs = (need: number, size: number) => Math.min(MOST, Math.max(1, Math.ceil(need / size - 0.1)));

/** How many of a store's item cover the amount. */
export function packsFor(need: Amount | null, item: string): number {
  if (!need) return 1;
  const { qty, unit } = need;
  if (GRAMS[unit]) {
    const size = sizeIn(item.replace(/\d+(?:\.\d+)?\s*fl\.?\s*oz/gi, ""), "lb|oz|kg|g");
    return size ? packs(qty * GRAMS[unit]!, size.n * GRAMS[size.unit]!) : 1;
  }
  if (OUNCES[unit]) {
    const size = sizeIn(item, "fl\\.?\\s*oz|ml|gal|qt|pt|l");
    return size ? packs(qty * OUNCES[unit]!, size.n * FLUID[size.unit]!) : 1;
  }
  const count = sizeIn(item, "ct|count|pack|pk|each|ea");
  const many = count && !/^(each|ea)$/.test(count.unit) ? count.n : null;
  if (unit === "clove") return many || /peeled|minced|\d\s*oz/i.test(item) ? 1 : packs(qty, 10);
  if (unit === "slice") return 1;
  if (unit !== "each") return packs(qty, many ?? 1);
  if (many) return packs(qty, many);
  return LOOSE.test(item) && !sizeIn(item, "lb|oz|kg|g|ml") && !/\bbag\b/i.test(item) ? Math.min(12, Math.ceil(qty)) : 1;
}

/** A by-weight item: enough of it, in the steps DoorDash sells it by. Null when the two can't be compared. */
export function weightFor(need: Amount | null, step: number, unit: string): number | null {
  const by = GRAMS[unit.toLowerCase().replace(/s$/, "")];
  if (!need || !by || !GRAMS[need.unit] || step <= 0) return null;
  const n = Math.max(1, Math.ceil((need.qty * GRAMS[need.unit]!) / by / step - 0.1));
  return Math.min(99, Math.round(n * step * 100) / 100);
}
