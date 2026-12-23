/**
 * The Spire's ideas (#1374), shared by the server (./ideas.ts) and the page (rooms/spire/web): each business idea, how
 * far it has come, and the three questions it has to answer before it is worth starting. Pure: everything sent in is
 * read here, field by field.
 *
 * Underscore folder: Vercel never serves it as a function.
 */

/** "spark" is only an idea; "test" is being tried; "run" is a real line of business; "shelf" is set aside. */
export const IDEA_STAGES = ["spark", "test", "run", "shelf"] as const;
export type IdeaStage = (typeof IDEA_STAGES)[number];

export interface Idea {
  id: string;
  title: string;
  /** What it is, and who would pay for it. */
  pitch: string;
  /** What it costs to find out, the first thing to do, and what would end it. */
  cost: string;
  first: string;
  kill: string;
  stage: IdeaStage;
  addedAt: number;
  /** When it last changed stage. */
  movedAt: number;
}
export type IdeaFields = Partial<Pick<Idea, "title" | "pitch" | "cost" | "first" | "kill" | "stage">>;

export const QUESTIONS = ["cost", "first", "kill"] as const;
/** How many of the three questions it has answers for. */
export const answered = (i: Pick<Idea, "cost" | "first" | "kill">): number => QUESTIONS.filter((q) => i[q]).length;

export const IDEAS_MAX = 60;
export const IDEA_ID = /^i[0-9a-z]{1,16}$/;

export interface Ideas {
  v: 1;
  ideas: Idea[];
}
/** The ideas the Spire's old shelf already listed, so the floor opens with them; nobody has worked any of them out yet. */
const OLD_SHELF: [string, string][] = [
  ["The print shop", "Selling what the Workshop prints"],
  ["Invoice chaser", "A polite nudge when one runs late"],
  ["Receipts and taxes", "Filed as they come in"],
  ["Landing-page tester", "Try an idea before building it"],
  ["Tide products", "Maps, minis and books from the campaign"],
  ["Fantasy tools", "For the Green's league"],
  ["The weekly one-pager", "The business on a single page"],
];
const SHELF_AT = Date.UTC(2026, 10, 6);
export const firstIdeas = (): Ideas => ({
  v: 1,
  ideas: OLD_SHELF.map(([title, pitch], i) => ({ id: `i${i + 1}`, title, pitch, cost: "", first: "", kill: "", stage: "spark", addedAt: SHELF_AT, movedAt: SHELF_AT })),
});

/** Plain words only: no control characters, no markup brackets, one line. */
// eslint-disable-next-line no-control-regex
const words = (v: string, max: number) => v.replace(/[\u0000-\u001f\u007f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
const LIMITS = { title: 80, pitch: 500, cost: 240, first: 240, kill: 240 } as const;

/** What a form or Skippy sent, cleaned: only the fields it had. Null when it isn't one, or a field isn't words. */
export function readIdea(raw: unknown): IdeaFields | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const o = raw as Record<string, unknown>, out: IdeaFields = {};
  for (const k of Object.keys(LIMITS) as (keyof typeof LIMITS)[]) {
    if (o[k] === undefined) continue;
    if (typeof o[k] !== "string") return null;
    out[k] = words(o[k], LIMITS[k]);
  }
  if (out.title === "") return null;
  if (o.stage !== undefined) {
    if (!IDEA_STAGES.includes(o.stage as IdeaStage)) return null;
    out.stage = o.stage as IdeaStage;
  }
  return out;
}
