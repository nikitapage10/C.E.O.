import type { Book } from "@ceo/desk/library.ts";

/** The order the books stand in, and the few words said about one (#1393). Pure. */

export const SORTS = [
  { id: "series", name: "Series" },
  { id: "recent", name: "Newest" },
  { id: "color", name: "Color" },
  { id: "author", name: "Author" },
  { id: "going", name: "Listening" },
] as const;
export type Sort = (typeof SORTS)[number]["id"];

const by = new Intl.Collator("en", { numeric: true, sensitivity: "base" });
const bare = (s: string) => s.replace(/^(the|a|an) /i, "");
const shelfOf = (b: Book) => bare(b.set?.name ?? b.series?.name ?? b.title);
/** His favorites first, then by the alphabet. */
const inShelf = (a: Book, b: Book) => (a.set?.loved ?? 1e3) - (b.set?.loved ?? 1e3) || by.compare(shelfOf(a), shelfOf(b)) || by.compare(a.series?.name ?? "~", b.series?.name ?? "~") || by.compare(a.series?.at ?? "0", b.series?.at ?? "0") || by.compare(bare(a.title), bare(b.title)) || (a.part?.n ?? 0) - (b.part?.n ?? 0);
/** What a book stands together with: its set, its series, or nothing. */
export const setOf = (b: Book): string | null => b.set?.name ?? b.series?.name ?? null;
const going = (b: Book) => !b.finished && (b.percent ?? 0) > 0;

/** The books' numbers in the order asked for. `hues` is each cover's place in the rainbow, once it is known. */
export function orderOf(books: readonly Book[], sort: Sort, hues: readonly number[] = []): number[] {
  const all = books.map((_, i) => i), b = (i: number) => books[i]!;
  const plain = (x: number, y: number) => inShelf(b(x), b(y));
  if (sort === "recent") return all.sort((x, y) => (b(y).addedAt ?? 0) - (b(x).addedAt ?? 0) || plain(x, y));
  if (sort === "color") return all.sort((x, y) => (hues[x] ?? 9) - (hues[y] ?? 9) || plain(x, y));
  if (sort === "author") return all.sort((x, y) => by.compare(last(b(x)), last(b(y))) || plain(x, y));
  if (sort === "going") return all.sort((x, y) => rank(b(x)) - rank(b(y)) || (b(y).percent ?? 0) - (b(x).percent ?? 0) || plain(x, y));
  return all.sort(plain);
}
const last = (b: Book) => (b.authors[0] ?? "~").split(" ").at(-1)!;
/** What he is in the middle of, then what waits, then what is done. */
const rank = (b: Book) => (going(b) ? 0 : b.finished ? 2 : 1);

/** Where to open: the book he is furthest into, or the first. */
export const startAt = (books: readonly Book[], order: readonly number[]): number => {
  let best = 0, most = 0;
  order.forEach((id, slot) => {
    const b = books[id]!;
    if (going(b) && (b.percent ?? 0) > most) [best, most] = [slot, b.percent ?? 0];
  });
  return best;
};

/** A cover's place in the rainbow: colours by hue, then the grays from light to dark. */
export function hueOf(r: number, g: number, b: number): number {
  const hi = Math.max(r, g, b), lo = Math.min(r, g, b), d = hi - lo;
  if (d < 26 || d / (hi || 1) < 0.16) return 6 + (1 - hi / 255);
  const h = hi === r ? ((g - b) / d + 6) % 6 : hi === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return (h + 0.4) % 6;
}

export const hoursText = (min: number): string => (min < 60 ? `${min} min` : `${Math.floor(min / 60)} h${min % 60 ? ` ${min % 60} min` : ""}`);

export function stateText(b: Book): string {
  if (b.finished) return b.finishedAt ? `Finished ${new Date(b.finishedAt).toLocaleDateString("en-US", { month: "long", year: "numeric" })}` : "Finished";
  if (going(b)) return b.left ? `${hoursText(b.left)} left` : `${Math.round(b.percent!)}% in`;
  return b.minutes ? `Not started, ${hoursText(b.minutes)}` : b.left ? `${hoursText(b.left)} left` : "Not started";
}

export const seriesText = (b: Book): string | null => {
  const part = b.parts ? (b.parts.have < b.parts.of ? `${b.parts.have} of ${b.parts.of} parts` : `all ${b.parts.of} parts`) : b.part ? `part ${b.part.n} of ${b.part.of}` : null, series = b.series ? `${b.series.name}${b.series.at ? `, book ${b.series.at}` : ""}` : null;
  return [series, part].filter(Boolean).join(", ") || b.subtitle;
};

/** The shelf places whose book says all the words typed. */
export function findIn(books: readonly Book[], order: readonly number[], said: string): number[] {
  const words = said.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  return order.flatMap((id, slot) => {
    const b = books[id]!, all = [b.title, b.subtitle, b.series?.name, ...b.authors, ...b.narrators].join(" ").toLowerCase();
    return words.every((w) => all.includes(w)) ? slot : [];
  });
}

/** A smaller or larger copy of a cover on Amazon's picture host; any other address as it is. */
export const sized = (url: string, px: number): string => url.replace(/\._S[LXY]\d+_\./, `._SL${px}_.`);

/** Where Audible plays a title he owns. GraphicAudio has no address for one. */
export const listenAt = (b: Book): string | null => (b.source === "audible" ? `https://www.audible.com/webplayer?asin=${encodeURIComponent(b.id)}` : null);
