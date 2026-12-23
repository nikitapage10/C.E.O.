import type { Category, ClosetItem, Gap, Season } from "./closet.ts";

/**
 * A made-up wardrobe for an empty closet (#1348; Nikita, 2026-12-23: "for now use fake clothes"). Generic pieces drawn
 * for this, public by design (apps/world/public/closet), always labelled as samples and never saved: wearing, editing
 * or packing one changes only this page. The first real piece puts them away.
 */

const YEAR: Season[] = ["spring", "summer", "fall", "winter"];
const COLD: Season[] = ["fall", "winter"];
const row = (key: string, name: string, category: Category, colors: string[], warmth: number, formality: number, seasons: Season[] = YEAR) => ({ key, name, category, colors, warmth, formality, seasons });

const ROWS = [
  row("overcoat-camel", "Camel overcoat", "outer", ["camel"], 4, 4, COLD),
  row("knit-oatmeal", "Cable-knit sweater", "top", ["oatmeal"], 4, 3, COLD),
  row("jeans-indigo", "Straight indigo jeans", "bottom", ["indigo"], 3, 2),
  row("boots-brown", "Brown lace-up boots", "shoes", ["brown"], 4, 3, COLD),
  row("tee-stripe", "Striped long-sleeve", "top", ["cream", "navy"], 2, 2),
  row("denim-jacket", "Denim jacket", "outer", ["denim"], 2, 2, ["spring", "fall"]),
  row("knit-forest", "Forest turtleneck", "top", ["forest green"], 3, 4, COLD),
  row("trousers-charcoal", "Charcoal trousers", "bottom", ["charcoal"], 3, 4),
  row("loafers-black", "Black penny loafers", "shoes", ["black"], 2, 4),
  row("blazer-navy", "Navy blazer", "outer", ["navy"], 3, 5),
  row("oxford-blue", "Blue oxford shirt", "top", ["light blue"], 2, 4),
  row("chinos-tan", "Tan chinos", "bottom", ["tan"], 2, 3),
  row("flannel-rust", "Rust plaid flannel", "top", ["rust", "charcoal"], 3, 2, COLD),
  row("puffer-black", "Black puffer", "outer", ["black"], 5, 2, ["winter"]),
  row("jeans-black", "Slim black jeans", "bottom", ["black"], 3, 2),
  row("sneakers-white", "White sneakers", "shoes", ["white"], 2, 2),
  row("tee-white", "Heavy white tee", "top", ["white"], 1, 2),
  row("shorts-olive", "Olive shorts", "bottom", ["olive"], 1, 2, ["summer"]),
  row("hoodie-grey", "Grey hoodie", "top", ["grey"], 3, 1),
  row("scarf-burgundy", "Burgundy scarf", "accessory", ["burgundy"], 4, 3, ["winter"]),
  row("tee-black", "Washed black tee", "top", ["black"], 1, 2),
  row("beanie-charcoal", "Ribbed beanie", "accessory", ["charcoal"], 4, 2, ["winter"]),
];

const idOf = (key: string) => `sample${key.replace(/[^a-z]/g, "")}`.slice(0, 24);
const FILE = new Map(ROWS.map((r) => [idOf(r.key), `/closet/${r.key}.webp?v=2`]));

/** The samples with a few made-up weeks behind them, so the wear history has something to show. */
export function samplesWorn(today: string): ClosetItem[] {
  const day = (back: number) => new Date(Date.parse(`${today}T12:00:00Z`) - back * 86_400_000).toISOString().slice(0, 10);
  const OUTFITS = ["overcoat-camel knit-oatmeal jeans-indigo boots-brown", "hoodie-grey jeans-black sneakers-white", "blazer-navy oxford-blue trousers-charcoal loafers-black", "puffer-black knit-forest jeans-indigo boots-brown beanie-charcoal", "flannel-rust jeans-black sneakers-white"].map((o) => o.split(" ").map(idOf));
  const days = [1, 2, 4, 5, 7, 8, 11, 12, 13, 15, 18, 19, 21, 24, 26, 29, 33, 36, 40];
  return SAMPLES.map((i) => ({ ...i, worn: days.filter((_, n) => OUTFITS[(n * 3 + (n >> 2)) % OUTFITS.length]!.includes(i.id)).map(day).sort() }));
}

export const isSample = (id: string) => FILE.has(id);
export const sampleUrl = (id: string) => FILE.get(id);

export const SAMPLES: ClosetItem[] = ROWS.map(({ key, ...r }) => ({ ...r, id: idOf(key), status: "ready", clean: true, tagged: true, worn: [], added: "2026-12-23T00:00:00Z", updated: "2026-12-23T00:00:00Z" }));

/** The picture a missing thing's thread drawing takes its outline from. */
export const SHAPES: Record<NonNullable<Gap["shape"]>, { src: string; category: Category }> = {
  tee: { src: "/closet/tee-white.webp?v=2", category: "top" },
  shirt: { src: "/closet/oxford-blue.webp?v=2", category: "top" },
  pants: { src: "/closet/chinos-tan.webp?v=2", category: "bottom" },
  jacket: { src: "/closet/denim-jacket.webp?v=2", category: "outer" },
  coat: { src: "/closet/overcoat-camel.webp?v=2", category: "outer" },
  hood: { src: "/closet/puffer-black.webp?v=2", category: "outer" },
  shorts: { src: "/closet/shorts-olive.webp?v=2", category: "bottom" },
  boots: { src: "/closet/boots-brown.webp?v=2", category: "shoes" },
  loafers: { src: "/closet/loafers-black.webp?v=2", category: "shoes" },
};
