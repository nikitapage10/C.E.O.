import type { Bar, Ev } from "./calendar.ts";
import type { Task } from "./model.ts";
import { nextOf, placeOf as placeTo, plansOf } from "./plans.ts";
import { addDays, clock, lengthLong, momentOf } from "./time.ts";

/**
 * What the phone's Home puts on its line of light (#1360, phone.tsx): from now to what comes next, the to-dos where they
 * fit between, and the next days with something on them. Pure.
 *
 * What it is given is often spoken, long and badly heard, so every title is made short here; the full words are kept
 * beside it.
 */

const LEADS = [
  /^(?:hey|ok(?:ay)?|so|um+|uh+|well|and|alright)\b[\s,.]*/i,
  /^(?:hey\s+)?skippy\b[\s,.:]*/i,
  // How a phone mishears his name, only in front of an ask.
  /^(?:stupid|skip it|skippy's|skipping|keep it)\s*,?\s+(?=(?:can|could|would|will)\s+you\b|please\b)/i,
  /^(?:can|could|would|will)\s+you\b[\s,]*/i,
  /^please\b[\s,]*/i,
  /^(?:just\s+)?(?:remind me to|remember to|don['’]?t forget to|i (?:need|have|want|got) to|i['’]?ve got to|i['’]?m going to|make sure (?:to|i))\s+/i,
  /^(?:my\s+)?to[\s-]?do(?:s|\s+list)?\s*[:,-]\s*/i,
];
const TAIL = /[\s,;:.!-]+(?:and|or|but|so|to|the|a|an|of|for|with|when|if|i|i['’]m|in|on|at|my|it|that|then|one)?$/i;

/** The most letters a title keeps: two lines on a phone. */
export const TITLE = 46;
/** The large one has fewer. */
const LARGE = 34;
/** A short, clean title for what he typed or said. */
export function titleOf(said: string, most = TITLE): string {
  let t = said.replace(/\s+/g, " ").trim();
  for (let was = ""; was !== t; ) {
    was = t;
    for (const r of LEADS) {
      const cut = t.replace(r, "");
      if (cut.length > 2) t = cut;
    }
  }
  if (t.length > most) {
    // A whole first sentence if there is one, else as many words as fit.
    const stop = [...t.matchAll(/[.!?;]\s/g)].map((m) => m.index).filter((i) => i >= most * 0.4 && i <= most).at(-1);
    if (stop !== undefined) t = t.slice(0, stop);
    else {
      t = t.slice(0, most + 1);
      const word = t.lastIndexOf(" ");
      t = t.slice(0, word > most * 0.4 ? word : most);
      for (let was = ""; was !== t; ) {
        was = t;
        t = t.replace(TAIL, "");
      }
      t += "…";
    }
  }
  t = t.replace(/[\s,;:.]+$/, "");
  return t ? t[0]!.toUpperCase() + t.slice(1) : said.trim();
}

export type Stop =
  | { k: "ev"; e: Ev; n: string; s: string; /** It is on now. */ on: boolean; /** The first thing ahead: drawn large. */ next: boolean; /** Where he has to drive to for it. */ way?: string }
  | { k: "all"; b: Bar; n: string }
  | { k: "todo"; t: Task; n: string; s: string }
  /** To-dos that didn't fit in the few it shows. */
  | { k: "more"; n: number };
export interface Stretch {
  day: string;
  stops: Stop[];
}

/** Without the flight number or other small print in brackets at its end: a tap shows that. */
const bare = (n: string) => n.replace(/(\S)\s*\([^()]*\)\s*$/, "$1");
const placeOf = (e: Ev) => (e.where ? titleOf(e.where.split(",")[0]!) : "");

export interface Said {
  today: string;
  hour: number;
  /** Best first: for now, then for this evening. */
  now: readonly Task[];
  eve: readonly Task[];
  /** How many more wait for another day: counted at the end, so nothing is out of sight unsaid. */
  later?: number;
  cal: { day: (k: string) => Ev[]; bars: (k: string) => Bar[] };
  due: (t: Task) => string;
}
/** To-dos shown on the line, and events of days to come. */
export const TODOS = 5, AHEAD = 3;
/** Hours before he has to leave when that goes to the top. */
const SOON = 1.5;

export function threadOf({ today, hour, now, eve, later = 0, cal, due }: Said): Stretch[] {
  const bars = (d: string): Stop[] => cal.bars(d).slice(0, 2).map((b) => ({ k: "all", b, n: titleOf(b.n) }));
  const left = plansOf(cal.day(today)).filter((x) => x.e.b > hour);
  const placed = new Set(left.flatMap((x) => (x.e.todo ? [x.e.todo] : [])));
  const all = [...now, ...eve].filter((t) => !placed.has(t.id));
  const wait = all.slice(0, TODOS), late = new Set(eve);
  const stops: Stop[] = bars(today);
  const first = nextOf(left, hour);
  // To-dos stand before the first event they fit in front of, then the evening's, then what is left.
  let at = hour, told = false;
  const fill = (until: number, before: string | null) => {
    while (wait.length) {
      const t = wait[0]!, len = t.m / 60;
      if (before && (at + len + 0.15 > until || (late.has(t) && until <= 17))) return;
      wait.shift();
      at += len;
      const d = due(t);
      // Said once: on every row it is only noise.
      const fits = !told && before && until - hour < 3;
      if (fits) told = true;
      stops.push({ k: "todo", t, n: titleOf(t.t), s: d ? (d !== "today" && t.due! < momentOf(today, hour) ? "Late" : `Due ${d.replace(/^today, /, "")}`) : late.has(t) ? "Tonight" : fits ? `Before ${clock(until)}` : "" });
    }
  };
  for (const x of left) {
    const on = x.e.a <= hour, next = x === first;
    const go = x.leave !== null && x.leave > hour ? x.leave : null;
    // Nearly time to leave: that comes first, and the to-dos after it.
    if (!on && !(next && go !== null && go - hour <= SOON)) fill(x.leave ?? x.e.a, x.e.n);
    const leave = go !== null ? `Leave by ${clock(go)}` : "", soon = next && !on ? `${leave ? ", in" : "In"} ${lengthLong((go ?? x.e.a) - hour).replace(/ minutes?$/, " min")}` : "";
    const way = next && x.leave !== null ? placeTo(x.e, true) : "";
    stops.push({ k: "ev", e: x.e, n: titleOf(bare(x.e.n), next ? LARGE : TITLE), on, next, s: on ? `${/\bflight\b/i.test(x.e.n) ? "Lands" : "Until"} ${clock(x.e.b)}` : leave ? leave + soon : [soon, placeOf(x.e)].filter(Boolean).join(". "), ...(way && { way }) });
    // Someone else's flight takes none of his time.
    if (!x.theirs) at = Math.max(at, x.home ?? x.e.b);
  }
  fill(24, null);
  const more = Math.max(0, all.length - TODOS) + later;
  if (more) stops.push({ k: "more", n: more });

  const out: Stretch[] = [{ day: today, stops }];
  let room = AHEAD;
  for (let i = 1; i < 7 && room > 0 && out.length < 3; i++) {
    const day = addDays(today, i);
    const evs = plansOf(cal.day(day), cal.day(addDays(day, -1))).slice(0, room);
    const has = [...bars(day).filter((b) => b.k === "all" && b.b.from === day), ...evs.map((x): Stop => ({ k: "ev", e: x.e, n: titleOf(x.e.n), on: false, next: !first && out.length === 1 && x === evs[0], s: x.leave !== null ? `Leave by ${clock(x.leave)}` : placeOf(x.e) }))];
    if (!has.length) continue;
    room -= evs.length;
    out.push({ day, stops: has });
  }
  return out;
}
