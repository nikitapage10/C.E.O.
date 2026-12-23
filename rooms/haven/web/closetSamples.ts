import { colorFamily, type Category, type ClosetItem, type Gap, type Season } from "./closet.ts";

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

/** The wall behind each piece: a painted colour picked to set its own off, dark behind pale cloth and pale behind dark. */
const WALLS: Array<[RegExp, string]> = [
  [/oatmeal|cream|beige|sand|stone|ivory|taupe/, "#5a2f27"],
  [/white/, "#1f403b"],
  [/charcoal/, "#cdbb94"],
  [/black/, "#dba489"],
  [/grey|gray|silver|heather/, "#283a55"],
  [/camel|tan|khaki|mustard|gold|yellow/, "#22404a"],
  [/brown|chocolate/, "#b9c4ae"],
  [/navy/, "#e0b98f"],
  [/denim|indigo/, "#ead2ac"],
  [/olive/, "#ecd3c4"],
  [/burgundy|maroon|wine/, "#d6c3a6"],
  [/rust|terracotta|orange|coral/, "#1d3a42"],
];
const FAMILY_WALL: Record<string, string> = { red: "#d9c4ad", pink: "#38452f", green: "#e6c3b8", blue: "#6d3223", purple: "#d8cba0", orange: "#1d3a42", yellow: "#2b3a5a", neutral: "#3a332c", other: "#3a332c" };

export function wallFor(colors: string[]): string {
  const c = (colors[0] ?? "").toLowerCase();
  return WALLS.find(([re]) => re.test(c))?.[1] ?? FAMILY_WALL[colorFamily(c)] ?? "#3a332c";
}
