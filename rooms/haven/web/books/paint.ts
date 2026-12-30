import type { Element } from "./element.ts";
import { bodyOf, boatOf, capeOf, headOf, legOf, lidsOf, lowerOf, propOf, tailOf, tieOf, upperOf, wingOf } from "./dress.ts";
import { Sheet, roomy, type Cloth } from "./felt.ts";
import { layers } from "./ridges.ts";
import type { Dress, Pace, Patch, Set as Cuts } from "./scene.ts";

/**
 * Painting felt for a book's little world (#1393). Thousands of fibres go into every piece, a second or more for a whole scene, so it is done
 * beside the page, by a few workers (painter.ts), and the page only hangs up what comes back. A browser that can't do that paints a little
 * at a time between frames, and so does anything with words on it: only the page has the fonts.
 */

export type Part = "tail" | "wing" | "cape" | "leg" | "upper" | "lower" | "prop" | "body" | "tie" | "head" | "lids" | "boat";
export type Job =
  | { kind: "dress"; dress: Dress }
  | { kind: "cut"; box: readonly [number, number, number, number]; px: number; layers: readonly (readonly Patch[])[]; melt?: readonly [number, number, number] }
  | { kind: "set"; e: Element; set: Cuts };
export interface Painted { name: string; cloth: Cloth; at?: number; z?: number; thick?: number }

/** What a puppet in this dress is sewn from. Its two arms and its two legs are cut from the same cloth. */
export function patterns(d: Dress): [Part, () => Sheet][] {
  const metal = d.body === "armor", w = d.sewn, wide = !d.legs && !metal && d.body !== "bare" && d.body !== "sailor";
  const sewn = (s: Sheet, on?: readonly Patch[]) => { for (const p of on ?? []) s.lay(p); return s; }, held = w?.prop, all: [Part, (() => Sheet) | false | undefined][] = [
    ["tail", () => tailOf(d.fur)],
    ["wing", !!d.wings && (() => wingOf(d.wings!))],
    ["cape", !!d.cape && (() => capeOf(d.cape!))],
    ["leg", !!d.legs && (() => legOf(d))],
    ["upper", () => sewn(upperOf(d, metal), w?.arm)],
    ["prop", held ? () => sewn(new Sheet(roomy(held.box, held.pieces)), held.pieces) : !!d.prop && (() => propOf(d)!)],
    ["lower", () => sewn(lowerOf(d, wide), w?.cuff)],
    ["body", () => sewn(bodyOf(d), w?.body)],
    ["tie", !!d.tie && d.body !== "tux" && (() => tieOf(d.tie!))],
    ["head", () => sewn(headOf(d), w?.head)],
    ["lids", !d.face && d.hat !== "marine" && (() => lidsOf())],
    ["boat", !!d.boat && (() => boatOf(d.boat!))],
  ];
  return all.filter((p): p is [Part, () => Sheet] => !!p[1]);
}

/** Does one job here, resting between pieces. */
export async function work(j: Job, pace: Pace): Promise<Painted[]> {
  const out: Painted[] = [];
  if (j.kind === "dress")
    for (const [name, sheet] of patterns(j.dress)) {
      out.push({ name, cloth: sheet().done() });
      await pace();
    }
  else if (j.kind === "cut")
    for (const [i, pieces] of j.layers.entries()) {
      const s = new Sheet(j.melt ? j.box : roomy(j.box, pieces), j.px);
      for (const p of pieces) {
        s.lay(p);
        await pace();
      }
      if (j.melt) s.melt(...j.melt);
      out.push({ name: String(i), cloth: s.done() });
    }
  else for (const { s, ...how } of await layers(j.e, j.set, pace)) out.push({ name: "", cloth: s.done(), ...how });
  return out;
}

/** Words are set in the page's own fonts, which a worker doesn't have. */
export const wordy = (j: Job): boolean => JSON.stringify(j).includes('"say":');

type Asked = { done: (p: Painted[]) => void; no: (e: unknown) => void };
class Painter {
  busy = 0;
  private n = 0;
  private asked = new Map<number, Asked>();
  private worker = new Worker(new URL("./painter.ts", import.meta.url), { type: "module" });
  constructor() {
    this.worker.onmessage = (e: MessageEvent<{ id: number; got: Painted[] | null }>) => {
      const a = this.asked.get(e.data.id);
      this.asked.delete(e.data.id);
      this.busy--;
      if (e.data.got) a?.done(e.data.got);
      else a?.no(new Error("not painted"));
    };
    this.worker.onerror = () => {
      broken = true;
      for (const a of this.asked.values()) a.no(new Error("no painter"));
      this.asked.clear();
    };
  }
  ask(job: Job): Promise<Painted[]> {
    this.busy++;
    return new Promise((done, no) => {
      this.asked.set(++this.n, { done, no });
      this.worker.postMessage({ id: this.n, job });
    });
  }
}
let broken = typeof Worker === "undefined" || typeof OffscreenCanvas === "undefined", hall: Painter[] | null = null;

/** Has the painters ready before the first book is asked for. */
export function hire(): Painter[] {
  try {
    return (hall ??= broken ? [] : Array.from({ length: Math.min(4, Math.max(1, (navigator.hardwareConcurrency || 4) >> 1)) }, () => new Painter()));
  } catch {
    broken = true;
    return (hall = []);
  }
}
export async function paint(job: Job, pace: Pace): Promise<Painted[]> {
  const who = broken || wordy(job) ? null : hire().reduce<Painter | null>((a, b) => (a && a.busy <= b.busy ? a : b), null);
  if (who)
    try {
      return await who.ask(job);
    } catch {
      // Painted here instead.
    }
  return work(job, pace);
}
