import type { Book } from "@ceo/desk/library.ts";

/**
 * What comes out of a book when it is opened (#1393), and what is drawn on its spine: a storm, a sea, a sky. Weather and
 * land of our own making, chosen from the words on the book and the colour of its cover. Never a book's own people, places or art. Pure.
 */

export const ELEMENTS = ["sand", "storm", "sea", "stars", "fire", "frost", "wild", "arcane", "beast", "fleet"] as const;
export type Element = (typeof ELEMENTS)[number];

/** Worlds made for one book or its series, which no other book opens into. */
const OWN: [Element, RegExp][] = [["sand", /\bdune\b/i], ["beast", /\bhe who fights with monsters\b/i], ["fleet", /\bexpeditionary force\b/i]];
const WORDS: [Element, RegExp][] = [
  ["storm", /\b(storm\w*|thunder\w*|lightning|tempest|winds?|hurricane)\b/i],
  ["frost", /\b(winter\w*|ice|frost\w*|snow\w*|cold|frozen|arctic|north\w*)\b/i],
  ["sea", /\b(seas?|oceans?|tides?|ships?|islands?|deep|water|pirates?|sail\w*|whales?|sphere)\b/i],
  ["fire", /\b(fires?|flames?|ash(es)?|embers?|burn\w*|dragons?|war|hell\w*|blood|battle|inferno|empire|451)\b/i],
  ["stars", /\b(stars?|space\w*|galax\w*|planets?|moons?|mars|martian|fleets?|orbit\w*|systems?|universe|suns?|light bringer|expanse|foundation|robots?|legion)\b/i],
  ["wild", /\b(forests?|woods?|trees?|wild\w*|wolf|wolves|garden|green|jungle|dungeon|jurassic|earth|hobbit)\b/i],
  ["arcane", /\b(magic\w*|wizards?|witch\w*|spells?|kings?|gods?|dreams?|ghosts?|runes?|crown|throne|mist\w*)\b/i],
];

export function elementOf(b: Pick<Book, "title" | "subtitle" | "series">, tone: readonly number[] = [90, 90, 90]): Element {
  for (const said of [b.title, b.series?.name]) if (said) for (const [e, w] of OWN) if (w.test(said)) return e;
  for (const said of [b.title, b.series?.name, b.subtitle]) if (said) for (const [e, w] of WORDS) if (w.test(said)) return e;
  const [r = 0, g = 0, bl = 0] = tone, hi = Math.max(r, g, bl), lo = Math.min(r, g, bl);
  if (hi - lo < 22) return hi > 150 ? "frost" : hi > 80 ? "storm" : "stars";
  return r === hi ? (g > bl + 18 && g > r * 0.62 ? "arcane" : "fire") : g === hi ? "wild" : r > g ? "arcane" : "sea";
}

/** What the grains look like, and the light it throws; world.ts draws the rest. */
export interface Look {
  grain: string;
  light: string;
  /** How the grains go: 0 a whirlwind, 1 falling, 2 a wheel of stars, 3 rising, 4 thrown up and back down, 5 across on the wind. */
  way: 0 | 1 | 2 | 3 | 4 | 5;
  /** How often lightning comes. */
  bolts: number;
}
export const LOOKS: Record<Element, Look> = {
  sand: { grain: "#ffc47a", light: "#ffa04a", way: 5, bolts: 0.35 },
  storm: { grain: "#a9d6ff", light: "#7dbdff", way: 1, bolts: 1 },
  sea: { grain: "#d8fff7", light: "#58dcd0", way: 4, bolts: 0.15 },
  stars: { grain: "#dfe6ff", light: "#9fa6ff", way: 2, bolts: 0 },
  fire: { grain: "#ff9a3c", light: "#ff6a22", way: 3, bolts: 0.12 },
  frost: { grain: "#ffffff", light: "#c3e4ff", way: 1, bolts: 0 },
  wild: { grain: "#d9ff8a", light: "#b7f06a", way: 3, bolts: 0 },
  arcane: { grain: "#f0c0ff", light: "#c78bff", way: 0, bolts: 0.6 },
  beast: { grain: "#8fffe6", light: "#6fd9d0", way: 3, bolts: 0.3 },
  fleet: { grain: "#cfe0ff", light: "#8fb4ff", way: 5, bolts: 0 },
};

/** What each is called on the page. */
export const WORLD: Record<Element, string> = { sand: "Dune", storm: "Storm", sea: "Whirlpool", stars: "Galaxy", fire: "Volcano", frost: "Northern lights", wild: "Forest", arcane: "Magic", beast: "He Who Fights with Monsters", fleet: "Expeditionary Force" };
export const nextOf = (e: Element): Element => ELEMENTS[(ELEMENTS.indexOf(e) + 1) % ELEMENTS.length]!;
