import type { Book } from "@ceo/desk/library.ts";
import type { Element } from "./element.ts";
import cinzelDecorative from "@fontsource/cinzel-decorative/files/cinzel-decorative-latin-700-normal.woff2?url";
import federo from "@fontsource/federo/files/federo-latin-400-normal.woff2?url";
import cinzel from "@fontsource/cinzel/files/cinzel-latin-700-normal.woff2?url";
import metamorphous from "@fontsource/metamorphous/files/metamorphous-latin-400-normal.woff2?url";
import imFellEnglishSc from "@fontsource/im-fell-english-sc/files/im-fell-english-sc-latin-400-normal.woff2?url";
import pirataOne from "@fontsource/pirata-one/files/pirata-one-latin-400-normal.woff2?url";
import michroma from "@fontsource/michroma/files/michroma-latin-400-normal.woff2?url";
import audiowide from "@fontsource/audiowide/files/audiowide-latin-400-normal.woff2?url";
import syncopate from "@fontsource/syncopate/files/syncopate-latin-700-normal.woff2?url";
import newRocker from "@fontsource/new-rocker/files/new-rocker-latin-400-normal.woff2?url";
import grenzeGotisch from "@fontsource/grenze-gotisch/files/grenze-gotisch-latin-600-normal.woff2?url";
import almendraSc from "@fontsource/almendra-sc/files/almendra-sc-latin-400-normal.woff2?url";
import forum from "@fontsource/forum/files/forum-latin-400-normal.woff2?url";
import amarante from "@fontsource/amarante/files/amarante-latin-400-normal.woff2?url";
import caudex from "@fontsource/caudex/files/caudex-latin-700-normal.woff2?url";
import uncialAntiqua from "@fontsource/uncial-antiqua/files/uncial-antiqua-latin-400-normal.woff2?url";
import macondoSwashCaps from "@fontsource/macondo-swash-caps/files/macondo-swash-caps-latin-400-normal.woff2?url";

/**
 * The lettering on the books (#1393): each series has a face of its own that suits what comes out of it, so no two worlds
 * read alike. Free faces, served from this site, and fetched only when this page opens.
 */

const FILES: Record<string, string> = {
  "Cinzel Decorative": cinzelDecorative,
  "Federo": federo,
  "Cinzel": cinzel,
  "Metamorphous": metamorphous,
  "IM Fell English SC": imFellEnglishSc,
  "Pirata One": pirataOne,
  "Michroma": michroma,
  "Audiowide": audiowide,
  "Syncopate": syncopate,
  "New Rocker": newRocker,
  "Grenze Gotisch": grenzeGotisch,
  "Almendra SC": almendraSc,
  "Forum": forum,
  "Amarante": amarante,
  "Caudex": caudex,
  "Uncial Antiqua": uncialAntiqua,
  "Macondo Swash Caps": macondoSwashCaps,
};
const FOR: Record<Element, readonly string[]> = {
  sand: ["Federo", "Cinzel Decorative", "Forum"],
  storm: ["Cinzel", "Metamorphous", "Caudex"],
  sea: ["IM Fell English SC", "Pirata One", "Federo"],
  stars: ["Michroma", "Audiowide", "Syncopate"],
  fire: ["New Rocker", "Grenze Gotisch", "Cinzel"],
  frost: ["Almendra SC", "Forum", "Caudex"],
  wild: ["Amarante", "Almendra SC", "Macondo Swash Caps"],
  arcane: ["Uncial Antiqua", "Cinzel Decorative", "Metamorphous"],
  beast: ["Metamorphous", "Metamorphous", "Metamorphous"],
  fleet: ["Michroma", "Michroma", "Michroma"],
};
const seed = (s: string) => {
  let h = 11;
  for (const c of s) h = (h * 33 + c.charCodeAt(0)) >>> 0;
  return h;
};
/** The face for a book: its set's own, the same on every one of its spines, or its writer's when it stands alone. */
export const faceOf = (b: Pick<Book, "series" | "set" | "authors" | "title">, e: Element): string => {
  const set = b.set?.name ?? b.series?.name, face = () => FOR[e][seed(set ?? b.authors[0] ?? b.title) % 3]!;
  if (!set) return face();
  const own = given.get(set) ?? face();
  given.set(set, own);
  return own;
};
const given = new Map<string, string>();

let coming: Promise<unknown> | null = null;
/** Resolves when every face is here, or was refused. */
export const facesReady = (): Promise<unknown> =>
  (coming ??= Promise.all(
    Object.entries(FILES).map(([name, url]) =>
      new FontFace(name, `url(${url})`).load().then((f) => document.fonts.add(f)).catch(() => null),
    ),
  ));
