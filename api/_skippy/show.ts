/**
 * An answer's card (2026-12-23, the one-Skippy plan: "answer in a nice UI"): what Skippy shows beside the line he
 * says, when the answer is more than a sentence can carry. A list, options side by side, the state of a few things,
 * or a note. He says the short version; the card holds the rest, so a spoken answer stays one or two sentences.
 *
 * The model fills it in its closed answer (SHOW_SCHEMA, kind "none" for most answers). Everything in it is plain text,
 * capped, with no links, and goes through the same privacy check as the reply; a card that trips it is dropped whole.
 *
 * Underscore folder: Vercel never serves it as a function.
 */

import { privateParts } from "../_privacy.js";
import { plainLine } from "../foundry.js";

export const SHOW_KINDS = ["none", "list", "compare", "status", "note"] as const;
export type ShowKind = Exclude<(typeof SHOW_KINDS)[number], "none">;

export interface Show {
  kind: ShowKind;
  title: string;
  /** One line each: what it is, and what there is to say about it (a quantity, a state, a reason); `value` may be "". */
  rows: { label: string; value: string }[];
}

export const SHOW_LIMITS = { title: 60, label: 80, value: 120, rows: 8 } as const;

/** The answer schema's `card` (strict: every key required, nothing optional). */
export const SHOW_SCHEMA = {
  type: "object",
  properties: {
    kind: { type: "string", enum: [...SHOW_KINDS] },
    title: { type: "string" },
    rows: {
      type: "array",
      items: { type: "object", properties: { label: { type: "string" }, value: { type: "string" } }, required: ["label", "value"], additionalProperties: false },
    },
  },
  required: ["kind", "title", "rows"],
  additionalProperties: false,
} as const;

/** How Skippy uses it, for his prompt. */
export const SHOW_RULES = `Your answer's "card" is what he sees beside your line; most answers need none: kind "none", title "", rows []. Fill it only when the answer has more than you should say aloud: "list" for three or more items (what's on a list, the steps, the events of a day), "compare" for options side by side (label the option, value what sets it apart), "status" for the state of several things (label the thing, value its state), "note" for a few facts worth keeping in view. Then "reply" stays one or two sentences that give the point ("Six things, mostly dairy.") and never reads the rows out. At most eight rows, each a few words, plain text, only what a tool or your notes gave you this turn. Never put on a card what you wouldn't say: nothing private, no links.`;

const NO_LINK = /\b(?:https?:\/\/|www\.)|[<>]/i;
const NO_LINK_RAW = /\b(?:https?:\/\/|www\.)/i;

/** The card as the page may show it, or null: none asked for, nothing in it, or something on it that doesn't belong. */
export function readShow(v: unknown): Show | null {
  if (!v || typeof v !== "object") return null;
  const o = v as { kind?: unknown; title?: unknown; rows?: unknown };
  if (typeof o.kind !== "string" || o.kind === "none" || !(SHOW_KINDS as readonly string[]).includes(o.kind) || !Array.isArray(o.rows)) return null;
  // A link is refused as written: plainLine would only blank it.
  if (JSON.stringify([o.title, o.rows]).match(NO_LINK_RAW)) return null;
  const rows = o.rows
    .slice(0, SHOW_LIMITS.rows)
    .map((r) => {
      const row = (r ?? {}) as { label?: unknown; value?: unknown };
      return { label: plainLine(typeof row.label === "string" ? row.label : "", SHOW_LIMITS.label), value: plainLine(typeof row.value === "string" ? row.value : "", SHOW_LIMITS.value) };
    })
    .filter((r) => r.label);
  if (!rows.length) return null;
  const title = plainLine(typeof o.title === "string" ? o.title : "", SHOW_LIMITS.title);
  const all = [title, ...rows.flatMap((r) => [r.label, r.value])];
  if (all.some((t) => NO_LINK.test(t) || privateParts(t).length)) return null;
  return { kind: o.kind as ShowKind, title, rows };
}
