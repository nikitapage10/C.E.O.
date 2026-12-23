import type { Bar, Ev } from "./calendar.ts";
import type { Task } from "./model.ts";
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
  | { k: "ev"; e: Ev; n: string; s: string; /** It is on now. */ on: boolean; /** The first thing ahead: drawn large. */ next: boolean }
  | { k: "all"; b: Bar; n: string }
  | { k: "todo"; t: Task; n: string; s: string }
  /** To-dos that didn't fit in the few it shows. */
  | { k: "more"; n: number };
export interface Stretch {
  day: string;
  stops: Stop[];
}

const DRIVE = /^drive (to|back from) (.+)$/i;
const key = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/** One day's events with each one's drive folded into it: "Leave by 3:45" in place of an entry of its own. */
function events(day: readonly Ev[]): Array<{ e: Ev; leave: number | null }> {
  const drives = day.flatMap((e) => {
    const m = DRIVE.exec(e.n);
    return m ? [{ e, to: m[1]!.toLowerCase() === "to", of: key(m[2]!) }] : [];
  });
  const main = day.filter((e) => !DRIVE.test(e.n));
  const names = new Set(main.map((e) => key(e.n)));
  return [
    ...main.map((e) => ({ e, leave: drives.find((d) => d.to && d.of === key(e.n) && d.e.a <= e.a)?.e.a ?? null })),
    ...drives.filter((d) => !names.has(d.of)).map((d) => ({ e: d.e, leave: null })),
  ].sort((x, y) => x.e.a - y.e.a);
}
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

export function threadOf({ today, hour, now, eve, later = 0, cal, due }: Said): Stretch[] {
  const bars = (d: string): Stop[] => cal.bars(d).slice(0, 2).map((b) => ({ k: "all", b, n: titleOf(b.n) }));
  const left = events(cal.day(today)).filter((x) => x.e.b > hour);
  const placed = new Set(left.flatMap((x) => (x.e.todo ? [x.e.todo] : [])));
  const all = [...now, ...eve].filter((t) => !placed.has(t.id));
  const wait = all.slice(0, TODOS), late = new Set(eve);
  const stops: Stop[] = bars(today);
  const first = left.find((x) => x.e.a > hour);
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
      stops.push({ k: "todo", t, n: titleOf(t.t), s: d ? `${d !== "today" && t.due! < momentOf(today, hour) ? "Was due" : "Due"} ${d.replace(/^today, /, "")}` : late.has(t) ? "This evening" : fits ? `${lengthLong(len)}, fits before ${clock(until)}` : "" });
    }
  };
  for (const x of left) {
    const on = x.e.a <= hour, next = x === first;
    if (!on) fill(x.leave ?? x.e.a, x.e.n);
    const away = x.e.a - hour, soon = next && !on ? `In ${lengthLong(away)}` : "";
    const leave = x.leave !== null && x.leave > hour ? `Leave by ${clock(x.leave)}` : "";
    stops.push({ k: "ev", e: x.e, n: titleOf(x.e.n, next ? LARGE : TITLE), on, next, s: on ? `Until ${clock(x.e.b)}` : [soon, leave || placeOf(x.e)].filter(Boolean).join(". ") });
    at = Math.max(at, x.e.b);
  }
  fill(24, null);
  const more = Math.max(0, all.length - TODOS) + later;
  if (more) stops.push({ k: "more", n: more });

  const out: Stretch[] = [{ day: today, stops }];
  let room = AHEAD;
  for (let i = 1; i < 7 && room > 0 && out.length < 3; i++) {
    const day = addDays(today, i);
    const evs = events(cal.day(day)).slice(0, room);
    const has = [...bars(day).filter((b) => b.k === "all" && b.b.from === day), ...evs.map((x): Stop => ({ k: "ev", e: x.e, n: titleOf(x.e.n), on: false, next: !first && out.length === 1 && x === evs[0], s: x.leave !== null ? `Leave by ${clock(x.leave)}` : placeOf(x.e) }))];
    if (!has.length) continue;
    room -= evs.length;
    out.push({ day, stops: has });
  }
  return out;
}
