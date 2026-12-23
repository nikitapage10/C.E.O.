import { AREA_IDS, AREAS, areaOf, type Area } from "./model.ts";
import { addDays, DAYS, weekday } from "./time.ts";

/** One typed line, read: "Lunch with Alex Friday 1pm", "Water filter tomorrow 10 min !1 #home". */
export interface Line {
  /** What is left once the rest is read out of it. */
  n: string;
  d: string | null;
  /** The hour it starts. */
  a: number | null;
  /** Hours, when a length was said. */
  len: number | null;
  c: Area;
  p: 1 | 2 | 3 | null;
}

export function readLine(said: string, today: string): Line {
  let rest = ` ${said.trim()} `;
  const cut = (r: RegExp): RegExpMatchArray | null => {
    const m = rest.match(r);
    if (m) rest = rest.replace(m[0], " ");
    return m;
  };
  let d: string | null = null, a: number | null = null, len: number | null = null, c: Area = areaOf(said), m: RegExpMatchArray | null;
  if ((m = cut(/\s(today|tomorrow|tonight)\s/i))) {
    d = /tom/i.test(m[1]!) ? addDays(today, 1) : today;
    if (/tonight/i.test(m[1]!)) a = 19;
  } else if ((m = cut(/\s(?:on |next )?(mon(?:day)?|tue(?:s|sday)?|wed(?:s|nesday)?|thu(?:rs|rsday)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?)\s/i))) {
    const to = DAYS.findIndex((x) => x.toLowerCase() === m![1]!.slice(0, 3).toLowerCase());
    d = addDays(today, (to - weekday(today) + 7) % 7);
  }
  if ((m = cut(/\s(?:for )?(\d+(?:\.\d+)?)\s?(h|hr|hrs|hour|hours|m|min|mins|minutes)\s/i))) len = Math.min(24, /^h/i.test(m[2]!) ? Number(m[1]) : Number(m[1]) / 60);
  if ((m = cut(/\s(?:at |@)?(1[0-2]|0?[1-9])(?::([0-5]\d))?\s?(am|pm)\s/i))) a = (Number(m[1]) % 12) + (/p/i.test(m[3]!) ? 12 : 0) + Number(m[2] ?? 0) / 60;
  else if ((m = cut(/\s(?:at |@)(2[0-3]|1?\d)(?::([0-5]\d))?\s/i))) {
    a = Number(m[1]) + Number(m[2] ?? 0) / 60;
    // "at 3" is the afternoon.
    if (a < 8) a += 12;
  } else if (/\snoon\s/i.test(rest) && cut(/\s(?:at )?noon\s/i)) a = 12;
  m = cut(/\s!([1-3])\s/);
  const p = m ? (Number(m[1]) as 1 | 2 | 3) : null;
  if ((m = cut(/\s#(\w+)\s/))) {
    const w = m[1]!.toLowerCase();
    c = AREA_IDS.find((k) => k.startsWith(w) || AREAS[k].n.toLowerCase().startsWith(w)) ?? c;
  }
  rest = rest.replace(/\s+/g, " ").trim();
  return { n: rest && rest[0]!.toUpperCase() + rest.slice(1), d, a, len, c, p };
}
