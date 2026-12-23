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
  /** One thing to tap: a page of the Desk ("/connect") or a page on a host in LINK_HOSTS. */
  link?: { label: string; url: string };
}

/** The only places a card's link may lead: the Desk's own pages (a path) and these hosts, over https. */
export const LINK_HOSTS = ["ceo.nikita.page", "console.cloud.google.com", "calendar.google.com", "myaccount.google.com", "drive.google.com", "mail.google.com", "maps.google.com", "maps.apple.com"] as const;
/** A link a card may carry, or null. */
export function safeLink(url: unknown): string | null {
  if (typeof url !== "string" || url.length > 300 || /[\s<>"'`\\]/.test(url)) return null;
  if (/^\/[A-Za-z0-9][A-Za-z0-9/_-]{0,80}$/.test(url)) return url;
  try {
    const u = new URL(url);
    return u.protocol === "https:" && !u.username && !u.password && !u.port && (LINK_HOSTS as readonly string[]).includes(u.hostname) ? u.toString() : null;
  } catch {
    return null;
  }
}

export const SHOW_LIMITS = { title: 60, label: 80, value: 120, rows: 8, link: 40 } as const;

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
    link: { type: "object", properties: { label: { type: "string" }, url: { type: "string" } }, required: ["label", "url"], additionalProperties: false },
  },
  required: ["kind", "title", "rows", "link"],
  additionalProperties: false,
} as const;

/** How Skippy uses it, for his prompt. */
export const SHOW_RULES = `Your answer's "card" is what he sees beside your line; most answers need none: kind "none", title "", rows [], link { label: "", url: "" }. Fill it only when the answer has more than you should say aloud: "list" for three or more items (what's on a list, the steps, the events of a day), "compare" for options side by side (label the option, value what sets it apart), "status" for the state of several things (label the thing, value its state), "note" for a few facts worth keeping in view. Then "reply" stays one or two sentences that give the point ("Six things, mostly dairy.") and never reads the rows out. At most eight rows, each a few words, plain text, only what a tool or your notes gave you this turn. Never put on a card what you wouldn't say: nothing private, and no links in the rows. The card's "link" is the one thing he can tap: when he asks for a link, or the next step is a page he has to open, give it there with a short label ("Open the console") and a card of kind "note" saying what to do on it. Only a page of his Desk as a path ("/connect", "/boiler/cortex", "/haven/closet") or an https page a tool or your notes gave you this turn on Google's console, Calendar, Drive, Mail or Maps; any other is dropped. Never say you can't give a link: put it on the card.`;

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
  const l = (o as { link?: { label?: unknown; url?: unknown } }).link;
  const url = safeLink(l?.url);
  const label = plainLine(typeof l?.label === "string" ? l.label : "", SHOW_LIMITS.link) || "Open";
  return { kind: o.kind as ShowKind, title, rows, ...(url && !privateParts(label).length && { link: { label, url } }) };
}
