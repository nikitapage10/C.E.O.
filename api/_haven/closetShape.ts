/**
 * The Haven's closet (#1348): its shapes and its thinking, pure, so the browser and the endpoint share them and they are
 * tested on their own. Each piece of clothing is one photo (from the phone), redrawn as a clean flat-lay and tagged
 * (api/_haven/closet.ts); from those tags the closet suggests outfits for a day's weather and an occasion, packs for a
 * trip and points out what's missing. No model call here: outfits, packing and gaps are rules over the tags, so they
 * cost nothing and answer at once.
 *
 * Nothing of the closet is in the repo or on the public site: this file holds rules only.
 */

export const CATEGORIES = ["top", "bottom", "outer", "dress", "shoes", "accessory"] as const;
export type Category = (typeof CATEGORIES)[number];
export const CATEGORY_NAME: Record<Category, string> = { top: "Tops", bottom: "Bottoms", outer: "Layers", dress: "One-pieces", shoes: "Shoes", accessory: "Extras" };
export const SEASONS = ["spring", "summer", "fall", "winter"] as const;
export type Season = (typeof SEASONS)[number];
export const OCCASIONS = ["lounge", "casual", "smart", "dressy"] as const;
export type Occasion = (typeof OCCASIONS)[number];
/** The formality each occasion aims at (1 lounge to 5 formal). */
export const OCCASION_LEVEL: Record<Occasion, number> = { lounge: 1, casual: 2, smart: 3.3, dressy: 4.5 };
export const OCCASION_NAME: Record<Occasion, string> = { lounge: "Lounge", casual: "Casual", smart: "Smart", dressy: "Dressed up" };

/** Where a piece is in its making: photographed, being cleaned up, done, or why not. */
export type ItemStatus = "cleaning" | "ready" | "failed" | "budget";

export interface ClosetItem {
  id: string;
  name: string;
  category: Category;
  /** Plain colour words, main colour first ("navy", "white"). */
  colors: string[];
  /** 1 very light (a tank) to 5 heavy winter (a parka). */
  warmth: number;
  /** 1 lounge to 5 formal. */
  formality: number;
  seasons: Season[];
  status: ItemStatus;
  /** True once the clean flat-lay exists. */
  clean: boolean;
  /** True once the tags came from the photo or from Nikita (false: still the placeholders). */
  tagged: boolean;
  /** Days worn (YYYY-MM-DD), newest last, at most WORN_KEEP. */
  worn: string[];
  /** In the wash: kept off the outfits until it's clean. */
  wash?: boolean;
  /** The day it went in the wash. */
  washed?: string;
  added: string;
  updated: string;
  error?: string;
}

export interface Closet {
  v: 1;
  items: ClosetItem[];
}

export const ITEM_ID = /^[a-z0-9]{8,24}$/;
export const ITEMS_MAX = 600;
/** Over a year of wears, for the history. */
export const WORN_KEEP = 400;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

const o = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
/** Plain text: no control characters or angle brackets, trimmed, at most `max`. */
export const plainText = (v: unknown, max: number): string =>
  typeof v === "string"
    ? v
        // eslint-disable-next-line no-control-regex
        .replace(/[\u0000-\u001f\u007f<>]/g, " ")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, max)
    : "";
const level = (v: unknown, fallback: number) => (typeof v === "number" && Number.isFinite(v) ? Math.min(5, Math.max(1, Math.round(v))) : fallback);
export const isCategory = (v: unknown): v is Category => typeof v === "string" && (CATEGORIES as readonly string[]).includes(v);
const isSeason = (v: unknown): v is Season => typeof v === "string" && (SEASONS as readonly string[]).includes(v);
export const isOccasion = (v: unknown): v is Occasion => typeof v === "string" && (OCCASIONS as readonly string[]).includes(v);
const STATUSES: readonly ItemStatus[] = ["cleaning", "ready", "failed", "budget"];

export const colorsOf = (v: unknown): string[] =>
  [...new Set((Array.isArray(v) ? v : []).map((c) => plainText(c, 20).toLowerCase()).filter(Boolean))].slice(0, 4);
export const seasonsOf = (v: unknown): Season[] => [...new Set((Array.isArray(v) ? v : []).filter(isSeason))];

/** One item, checked; null when it isn't one. */
export function readItem(v: unknown): ClosetItem | null {
  const b = o(v);
  if (typeof b.id !== "string" || !ITEM_ID.test(b.id)) return null;
  const added = typeof b.added === "string" && Number.isFinite(Date.parse(b.added)) ? b.added : new Date(0).toISOString();
  return {
    id: b.id,
    name: plainText(b.name, 60) || "New piece",
    category: isCategory(b.category) ? b.category : "top",
    colors: colorsOf(b.colors),
    warmth: level(b.warmth, 2),
    formality: level(b.formality, 2),
    seasons: seasonsOf(b.seasons),
    status: STATUSES.includes(b.status as ItemStatus) ? (b.status as ItemStatus) : "ready",
    clean: b.clean === true,
    tagged: b.tagged === true,
    worn: (Array.isArray(b.worn) ? b.worn : []).filter((d): d is string => typeof d === "string" && DAY.test(d)).slice(-WORN_KEEP),
    ...(b.wash === true && { wash: true }),
    ...(b.wash === true && typeof b.washed === "string" && DAY.test(b.washed) && { washed: b.washed }),
    added,
    updated: typeof b.updated === "string" && Number.isFinite(Date.parse(b.updated)) ? b.updated : added,
    ...(typeof b.error === "string" && b.error && { error: plainText(b.error, 80) }),
  };
}

export function readCloset(v: unknown): Closet {
  const items = (Array.isArray(o(v).items) ? (o(v).items as unknown[]) : []).map(readItem).filter((i): i is ClosetItem => !!i);
  return { v: 1, items: items.slice(-ITEMS_MAX) };
}

/** A saved outfit (api/_haven/looks.ts): its pieces, by id. */
export interface Look {
  id: string;
  items: string[];
  added: string;
  /** Laid out for this day (YYYY-MM-DD), rather than kept to wear again. */
  day?: string;
}

export const readLooks = (v: unknown): Look[] =>
  (Array.isArray(v) ? v : []).map(o).flatMap((l) => {
    const items = (Array.isArray(l.items) ? l.items : []).filter((i): i is string => typeof i === "string" && ITEM_ID.test(i));
    return typeof l.id === "string" && /^[a-f0-9]{12}$/.test(l.id) && items.length > 1 ? [{ id: l.id, items, added: typeof l.added === "string" ? l.added : "", ...(typeof l.day === "string" && DAY.test(l.day) && { day: l.day }) }] : [];
  });

/** What Nikita may change on a piece by hand. */
export interface ItemPatch {
  name?: string;
  category?: Category;
  colors?: string[];
  warmth?: number;
  formality?: number;
  seasons?: Season[];
  wash?: boolean;
}

export function readPatch(v: unknown): ItemPatch | null {
  const b = o(v);
  const p: ItemPatch = {};
  if (b.name !== undefined) {
    const n = plainText(b.name, 60);
    if (!n) return null;
    p.name = n;
  }
  if (b.category !== undefined) {
    if (!isCategory(b.category)) return null;
    p.category = b.category;
  }
  if (b.colors !== undefined) p.colors = colorsOf(b.colors);
  if (b.warmth !== undefined) p.warmth = level(b.warmth, 2);
  if (b.formality !== undefined) p.formality = level(b.formality, 2);
  if (b.seasons !== undefined) p.seasons = seasonsOf(b.seasons);
  if (b.wash !== undefined) p.wash = b.wash === true;
  return Object.keys(p).length ? p : null;
}

/* ── colour ── */

/** Colour words that go with anything. */
const NEUTRAL = /\b(black|white|ivory|cream|off-white|grey|gray|charcoal|heather|navy|beige|tan|khaki|camel|stone|taupe|brown|chocolate|denim|indigo|olive|nude|sand|oatmeal|silver|gold)\b/;

/** The family a colour word belongs to, for matching two pieces. */
export function colorFamily(c: string): string {
  const s = c.toLowerCase();
  if (NEUTRAL.test(s)) return "neutral";
  if (/red|burgundy|maroon|wine|crimson|rust/.test(s)) return "red";
  if (/pink|rose|blush|magenta|fuchsia/.test(s)) return "pink";
  if (/orange|coral|peach|terracotta/.test(s)) return "orange";
  if (/yellow|mustard|lemon/.test(s)) return "yellow";
  if (/green|sage|mint|forest|emerald|teal|lime/.test(s)) return "green";
  if (/blue|cobalt|sky|azure|turquoise|aqua/.test(s)) return "blue";
  if (/purple|violet|lavender|lilac|plum/.test(s)) return "purple";
  return "other";
}

const mainFamily = (i: ClosetItem) => colorFamily(i.colors[0] ?? "grey");
const busy = (i: ClosetItem) => mainFamily(i) !== "neutral";

/** Colour families that sit well side by side (beyond neutrals, which go with everything). */
const FRIENDS: Record<string, string[]> = {
  blue: ["orange", "yellow", "red", "pink", "green"],
  green: ["blue", "pink", "purple"],
  red: ["blue"],
  pink: ["blue", "green"],
  orange: ["blue"],
  yellow: ["blue", "purple"],
  purple: ["green", "yellow"],
};

/** 0 when the pieces' colours sit well together, up to 3 when they clash. */
export function clash(pieces: ClosetItem[]): number {
  const loud = pieces.filter(busy).map(mainFamily);
  if (loud.length <= 1) return 0;
  let bad = 0;
  for (let i = 0; i < loud.length; i++)
    for (let j = i + 1; j < loud.length; j++) {
      const a = loud[i]!;
      const b = loud[j]!;
      if (a === b) bad += 0.5;
      else if (!(FRIENDS[a] ?? []).includes(b)) bad += 1.5;
    }
  return Math.min(3, bad + (loud.length > 2 ? 1 : 0));
}

/* ── the day ── */

export interface DayWeather {
  /** Degrees Fahrenheit. */
  high: number;
  low: number;
  /** Chance of rain or snow, percent. */
  rain: number;
  /** Snow in the forecast words. */
  snow?: boolean;
}

/** What warmth each part of an outfit wants on a day like this. */
export interface WarmthPlan {
  /** The day's feel, weighted to the daytime high. */
  feel: number;
  top: number;
  bottom: number;
  /** 0: no layer needed; otherwise its warmth. */
  outer: number;
  shoes: number;
  /** Shorts weather. */
  bare: boolean;
}

export function warmthFor(w: DayWeather): WarmthPlan {
  const feel = (w.high * 2 + w.low) / 3;
  const top = feel >= 80 ? 1 : feel >= 68 ? 1.5 : feel >= 58 ? 2.5 : feel >= 45 ? 3 : 3.5;
  const outer = feel >= 64 && w.low >= 52 ? 0 : feel >= 58 ? 2 : feel >= 48 ? 3 : feel >= 34 ? 4 : 5;
  const wet = w.rain >= 50 || w.snow === true;
  return { feel, top, bottom: feel >= 80 ? 1 : feel >= 50 ? 2.5 : 3.5, outer, shoes: wet || feel < 40 ? 4 : feel >= 78 ? 1.5 : 2.5, bare: feel >= 80 };
}

/** The season a day falls in (northern hemisphere, by month). */
export function seasonOf(day: Date): Season {
  const m = day.getMonth();
  return m >= 2 && m <= 4 ? "spring" : m >= 5 && m <= 7 ? "summer" : m >= 8 && m <= 10 ? "fall" : "winter";
}

/** Whole days between a worn date and today (Infinity when never worn). */
export function daysSince(item: ClosetItem, today: string): number {
  const last = item.worn[item.worn.length - 1];
  if (!last) return Infinity;
  return Math.round((Date.parse(today) - Date.parse(last)) / 86_400_000);
}

/** How well one piece fits a slot: higher is better. */
function fit(item: ClosetItem, want: number, occasion: number, season: Season, today: string): number {
  let s = 10 - Math.abs(item.warmth - want) * 2.2 - Math.abs(item.formality - occasion) * 1.6;
  if (item.seasons.length && !item.seasons.includes(season)) s -= 1.5;
  const since = daysSince(item, today);
  if (since <= 1) s -= 4;
  else if (since <= 4) s -= 1.5;
  else if (since === Infinity || since > 21) s += 0.5;
  return s;
}

export interface Outfit {
  /** The pieces, in dressing order: layer, top or one-piece, bottom, shoes, extras. */
  items: string[];
  score: number;
  /** One short reason, from the rules that chose it. */
  why: string;
}

export interface OutfitAsk {
  weather: DayWeather;
  occasion: Occasion;
  /** YYYY-MM-DD, Nikita's day. */
  today: string;
  /** How many outfits (default 3). */
  count?: number;
  /** Pieces to leave out (already shown, or in the wash). */
  skip?: string[];
}

const pool = (items: ClosetItem[], cat: Category) => items.filter((i) => i.category === cat);

/** The best few candidates for a slot. */
function best(items: ClosetItem[], want: number, occasion: number, season: Season, today: string, n: number): Array<{ item: ClosetItem; s: number }> {
  return items
    .map((item) => ({ item, s: fit(item, want, occasion, season, today) }))
    .sort((a, b) => b.s - a.s)
    .slice(0, n);
}

function reasonOf(plan: WarmthPlan, w: DayWeather, pieces: ClosetItem[]): string {
  const feel = Math.round(plan.feel);
  const sky = w.snow ? " with snow about" : w.rain >= 50 ? ` with a ${Math.round(w.rain)}% chance of rain` : "";
  const layer = plan.outer && pieces.some((p) => p.category === "outer") ? (plan.outer >= 4 ? ", so a proper coat" : ", so a light layer") : "";
  const fresh = pieces.filter((p) => p.worn.length === 0).length;
  const tail = fresh === pieces.length ? " You haven't worn any of it yet." : fresh ? ` ${fresh === 1 ? "One piece hasn't" : `${fresh} pieces haven't`} been worn yet.` : "";
  return `Feels about ${feel}°F${sky}${layer}.${tail}`;
}

/**
 * Outfits for a day: a top and a bottom (or a one-piece), shoes, and a layer when the day wants one, scored on warmth
 * for the weather, formality for the occasion, colours that sit together and what hasn't been worn lately. The best
 * few that don't share a top or one-piece.
 */
export function suggestOutfits(all: ClosetItem[], ask: OutfitAsk): Outfit[] {
  const skip = new Set(ask.skip ?? []);
  const items = all.filter((i) => i.status !== "failed" && !i.wash && !skip.has(i.id));
  const plan = warmthFor(ask.weather);
  const occ = OCCASION_LEVEL[ask.occasion];
  const season = seasonOf(new Date(`${ask.today}T12:00:00`));
  const n = ask.count ?? 3;
  const tops = best(pool(items, "top"), plan.top, occ, season, ask.today, 6);
  const bottoms = best(pool(items, "bottom"), plan.bottom, occ, season, ask.today, 5);
  const dresses = plan.feel >= 50 ? best(pool(items, "dress"), plan.top, occ, season, ask.today, 3) : [];
  const shoes = best(pool(items, "shoes"), plan.shoes, occ, season, ask.today, 3);
  const outers = plan.outer ? best(pool(items, "outer"), plan.outer, occ, season, ask.today, 3) : [];
  const shoeSlot = shoes.length ? shoes : [null];
  const outerSlot = outers.length ? outers : [null];

  type Combo = { pieces: ClosetItem[]; s: number; lead: string };
  const combos: Combo[] = [];
  const add = (lead: { item: ClosetItem; s: number }, rest: Array<{ item: ClosetItem; s: number } | null>) => {
    const parts = [lead, ...rest].filter((x): x is { item: ClosetItem; s: number } => !!x);
    const pieces = parts.map((p) => p.item);
    let s = parts.reduce((t, p) => t + p.s, 0) / parts.length - clash(pieces) * 2.5;
    // Short a slot the day wants: a layer when it's cold, shoes always.
    if (plan.outer >= 3 && !pieces.some((p) => p.category === "outer")) s -= 3;
    if (!pieces.some((p) => p.category === "shoes")) s -= 1;
    combos.push({ pieces, s, lead: lead.item.id });
  };
  for (const t of tops) for (const b of bottoms) for (const sh of shoeSlot) for (const ou of outerSlot) add(t, [b, sh, ou]);
  for (const d of dresses) for (const sh of shoeSlot) for (const ou of outerSlot) add(d, [sh, ou]);

  combos.sort((a, b) => b.s - a.s);
  const out: Outfit[] = [];
  const usedLead = new Set<string>();
  const usedBottom = new Map<string, number>();
  for (const c of combos) {
    if (out.length >= n) break;
    if (usedLead.has(c.lead)) continue;
    const bottom = c.pieces.find((p) => p.category === "bottom");
    // Vary the bottoms too, when there are enough to.
    if (bottom && (usedBottom.get(bottom.id) ?? 0) >= 1 && bottoms.length > out.length) continue;
    usedLead.add(c.lead);
    if (bottom) usedBottom.set(bottom.id, (usedBottom.get(bottom.id) ?? 0) + 1);
    const order: Category[] = ["outer", "top", "dress", "bottom", "shoes", "accessory"];
    // On a real cold day, one warm extra (a scarf, a hat), a different one each time when there is one.
    if (plan.outer >= 4) {
      const warm = best(pool(items, "accessory").filter((i) => i.warmth >= 3), 4, occ, season, ask.today, 4);
      if (warm.length) c.pieces = [...c.pieces, warm[out.length % warm.length]!.item];
    }
    const pieces = [...c.pieces].sort((a, b) => order.indexOf(a.category) - order.indexOf(b.category));
    out.push({ items: pieces.map((p) => p.id), score: Math.round(c.s * 10) / 10, why: reasonOf(plan, ask.weather, pieces) });
  }
  return out;
}

/* ── packing ── */

export interface TripAsk {
  days: number;
  /** The trip's warmest high and coldest low, °F. */
  high: number;
  low: number;
  /** The wettest day's chance of rain or snow. */
  rain: number;
  occasions: Occasion[];
  /** Laundry partway (packs for half the days, up to a week). */
  laundry?: boolean;
  today: string;
}

export interface PackLine {
  category: Category;
  /** How many to bring. */
  want: number;
  /** The pieces picked from the closet (may be fewer than `want`). */
  items: string[];
  note?: string;
}

export interface PackList {
  lines: PackLine[];
  /** Short tips: what the closet is short of for this trip. */
  short: string[];
}

/** How many of each to bring for a trip of `days` (counting a day of travel each way as worn). */
export function packCounts(t: Pick<TripAsk, "days" | "laundry" | "low" | "high">): Record<Category, number> {
  const days = Math.max(1, Math.min(30, Math.round(t.days)));
  const wear = t.laundry ? Math.min(days, Math.max(3, Math.ceil(days / 2))) : Math.min(days, 10);
  return {
    top: wear,
    bottom: Math.max(1, Math.ceil(wear / 3)),
    dress: 0,
    outer: t.low < 45 ? 2 : t.low < 62 ? 1 : 0,
    shoes: days >= 4 ? 2 : 1,
    accessory: t.low < 35 ? 1 : 0,
  };
}

/**
 * A packing list: counts per kind for the trip's length and weather, filled from the closet with pieces that suit the
 * trip's range and occasions and that go with the most other picks (fewer, more versatile pieces travel best).
 */
export function packFor(all: ClosetItem[], t: TripAsk): PackList {
  const items = all.filter((i) => i.status !== "failed");
  const counts = packCounts(t);
  const occs = t.occasions.length ? t.occasions : (["casual"] as Occasion[]);
  const season = seasonOf(new Date(`${t.today}T12:00:00`));
  const hot = warmthFor({ high: t.high, low: Math.max(t.low, t.high - 15), rain: t.rain });
  const cold = warmthFor({ high: Math.min(t.high, t.low + 15), low: t.low, rain: t.rain });
  const lines: PackLine[] = [];
  const short: string[] = [];
  const picked: ClosetItem[] = [];

  const pickSlot = (cat: Category, want: number, warmth: [number, number], needLevels: number[]) => {
    if (!want) return;
    const candidates = pool(items, cat);
    const chosen: ClosetItem[] = [];
    // One per occasion first (the dressiest need first), then the most versatile for the rest.
    for (const lvl of [...needLevels].sort((a, b) => b - a)) {
      if (chosen.length >= want) break;
      const top = candidates
        .filter((c) => !chosen.includes(c))
        .map((c) => ({ c, s: 10 - Math.abs(c.formality - lvl) * 2 - Math.max(0, warmth[0] - c.warmth, c.warmth - warmth[1]) * 2 + (c.seasons.includes(season) ? 0.5 : 0) }))
        .sort((a, b) => b.s - a.s)[0];
      if (top && top.s > 4) chosen.push(top.c);
    }
    const lvlAvg = needLevels.reduce((a, b) => a + b, 0) / needLevels.length;
    const rest = candidates
      .filter((c) => !chosen.includes(c))
      .map((c) => {
        const pals = [...picked, ...chosen].filter((p) => p.category !== c.category && clash([p, c]) === 0).length;
        return { c, s: 10 - Math.abs(c.formality - lvlAvg) * 1.2 - Math.max(0, warmth[0] - c.warmth, c.warmth - warmth[1]) * 2.2 + pals * 0.4 + (busy(c) ? -0.5 : 0.5) };
      })
      .sort((a, b) => b.s - a.s);
    for (const r of rest) {
      if (chosen.length >= want) break;
      if (r.s > 3) chosen.push(r.c);
    }
    picked.push(...chosen);
    lines.push({ category: cat, want, items: chosen.map((c) => c.id) });
    if (chosen.length < want) short.push(cat === "accessory" ? "A hat, scarf or gloves for the cold" : `${want - chosen.length} more ${CATEGORY_NAME[cat].toLowerCase()} for this range (${Math.round(t.low)}–${Math.round(t.high)}°F)`);
  };

  const levels = occs.map((o) => OCCASION_LEVEL[o]);
  pickSlot("bottom", counts.bottom, [Math.min(hot.bottom, cold.bottom) - 1, Math.max(hot.bottom, cold.bottom) + 1], levels);
  pickSlot("top", counts.top, [hot.top - 1, cold.top + 1], levels);
  if (counts.outer) pickSlot("outer", counts.outer, [Math.max(1, cold.outer - 1), cold.outer + 1], levels.slice(0, counts.outer));
  pickSlot("shoes", counts.shoes, [hot.shoes - 1.5, cold.shoes + 1], levels);
  if (counts.accessory) pickSlot("accessory", counts.accessory, [3, 5], [2]);
  if (t.rain >= 50 && !picked.some((p) => p.category === "outer")) short.push("Something for the rain: no layer is packed");
  return { lines, short };
}

/* ── gaps ── */

export interface Gap {
  title: string;
  detail: string;
  /** "need" is a hole the weather or a common occasion will find; "idea" is nice to have; "tidy" is about what's there. */
  kind: "need" | "idea" | "tidy";
  /** What the missing thing looks like, for the closet's thread drawing of it. */
  shape?: "tee" | "shirt" | "pants" | "jacket" | "coat" | "boots" | "loafers" | "hood" | "shorts";
  /** The piece it's about, when it's one that's there. */
  piece?: string;
}

const SHAPE: Partial<Record<Category, Gap["shape"]>> = { top: "shirt", bottom: "pants", outer: "jacket", shoes: "boots" };

/**
 * What the closet is short of, from its own tags: kinds with too few pieces, the cold and the dressy ends, colour
 * orphans (a loud piece with nothing it goes with), and pieces not worn in a long while. Denver-minded: real winter
 * and hot summer days both count.
 */
export function gapsOf(all: ClosetItem[], today: string): Gap[] {
  const items = all.filter((i) => i.status !== "failed");
  const gaps: Gap[] = [];
  if (items.length < 6) return [{ title: "Keep adding pieces", detail: "Gaps show up once a dozen or so pieces are in. Tops, bottoms, layers and shoes first.", kind: "idea", shape: "tee" }];
  const of = (c: Category) => pool(items, c);
  const want: Array<[Category, number, string]> = [
    ["top", 7, "a week of tops"],
    ["bottom", 3, "three bottoms to rotate"],
    ["shoes", 2, "an everyday pair and a smarter or tougher pair"],
    ["outer", 2, "a light layer and a warm coat"],
  ];
  for (const [cat, n, why] of want) {
    const have = of(cat).length;
    if (have < n) gaps.push({ title: `${CATEGORY_NAME[cat]}: ${have} of ${n}`, detail: `Enough for ${why}.`, kind: have === 0 ? "need" : "idea", shape: SHAPE[cat] });
  }
  if (!of("outer").some((i) => i.warmth >= 4)) gaps.push({ title: "No real winter coat", detail: "Nothing tagged warmth 4 or 5 in Layers, and Denver winters get well below freezing.", kind: "need", shape: "coat" });
  if (!of("shoes").some((i) => i.warmth >= 4)) gaps.push({ title: "No boots for snow", detail: "No shoes tagged for cold or wet days.", kind: "need", shape: "boots" });
  if (!of("top").some((i) => i.warmth <= 1) && !of("dress").some((i) => i.warmth <= 1)) gaps.push({ title: "Nothing for the hottest days", detail: "No tops tagged warmth 1 (a tee or tank) for 85°F+.", kind: "idea", shape: "tee" });
  const dressy = items.filter((i) => i.formality >= 4);
  if (!dressy.some((i) => i.category === "top" || i.category === "dress" || i.category === "outer")) gaps.push({ title: "Nothing dressy up top", detail: "No top, layer or one-piece tagged formality 4+, for a wedding, a dinner or an interview.", kind: "need", shape: "shirt" });
  else if (!dressy.some((i) => i.category === "shoes")) gaps.push({ title: "No dress shoes", detail: "The dressy pieces have no shoes at their level.", kind: "idea", shape: "loafers" });
  if (!items.some((i) => /\b(rain|shell|waterproof|gore)/i.test(i.name))) gaps.push({ title: "No rain jacket", detail: "Nothing named as a shell or raincoat, for the wet days a wool coat or a puffer won't like.", kind: "idea", shape: "hood" });
  const shirts = of("top").filter((i) => i.formality >= 4);
  if (shirts.length > 0 && shirts.length < 3) gaps.push({ title: shirts.length === 1 ? "Only one smart top" : "Two smart tops", detail: "A third gets you through a run of dinners or meetings without repeating.", kind: "idea", shape: "shirt" });
  const cool = of("bottom").filter((i) => i.warmth <= 1);
  if (cool.length === 1) gaps.push({ title: "One pair of shorts", detail: "Denver has weeks above 85°F in summer, and one pair won't cover them.", kind: "idea", shape: "shorts" });
  const neutralBottoms = of("bottom").filter((i) => !busy(i)).length;
  if (of("bottom").length >= 2 && neutralBottoms === 0) gaps.push({ title: "No neutral bottoms", detail: "Every bottom is a strong colour, so tops have little to pair with.", kind: "idea", shape: "pants" });

  // Colour orphans: a loud top or bottom with nothing on the other side it sits well with.
  for (const i of items.filter((x) => busy(x) && (x.category === "top" || x.category === "bottom"))) {
    const other = of(i.category === "top" ? "bottom" : "top");
    if (other.length && !other.some((p) => clash([i, p]) === 0)) gaps.push({ title: `${i.name} has no partner`, detail: `Nothing in ${CATEGORY_NAME[i.category === "top" ? "bottom" : "top"].toLowerCase()} sits well with its ${i.colors[0] ?? "colour"}.`, kind: "tidy", piece: i.id });
  }
  // Long unworn, once wearing is being logged at all.
  if (items.some((i) => i.worn.length)) {
    const stale = items.filter((i) => i.worn.length && daysSince(i, today) > 120);
    if (stale.length >= 3) gaps.push({ title: `${stale.length} pieces not worn in 4 months`, detail: "Worth a look: keep, give away or wear them this week.", kind: "tidy", piece: stale[0]!.id });
  }
  const order = { need: 0, idea: 1, tidy: 2 };
  return gaps.sort((a, b) => order[a.kind] - order[b.kind]).slice(0, 12);
}

/** The closet's counts, the only thing said about it outside a passkey session. */
export function closetCounts(c: Closet): { pieces: number; cleaning: number } {
  return { pieces: c.items.length, cleaning: c.items.filter((i) => i.status === "cleaning").length };
}

/** What sits well with one piece: other kinds, close in dressiness and warmth, colours that agree. Best first. */
export function goesWith(item: ClosetItem, all: ClosetItem[], n = 4): ClosetItem[] {
  const kinds = new Map<Category, number>();
  return all
    .filter((o) => o.id !== item.id && o.category !== item.category && !(item.category === "dress" && (o.category === "top" || o.category === "bottom")) && !(o.category === "dress" && (item.category === "top" || item.category === "bottom")))
    .map((o) => ({ o, s: Math.abs(o.formality - item.formality) + Math.abs(o.warmth - item.warmth) * 0.5 + clash([item, o]) * 1.5 }))
    .sort((a, b) => a.s - b.s)
    .filter(({ o }) => {
      const k = kinds.get(o.category) ?? 0;
      kinds.set(o.category, k + 1);
      return k < Math.ceil(n / 3);
    })
    .slice(0, n)
    .map(({ o }) => o);
}
