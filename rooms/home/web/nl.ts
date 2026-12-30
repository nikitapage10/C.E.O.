import { AREA_IDS, AREAS, areaOf, type Area } from "./model.ts";
import type { RepeatWord } from "./google.ts";
import { addDays, DAYS, dateOf, weekday } from "./time.ts";

/** One typed line, read: "Lunch with Alex Friday 1 to 2:30pm", "Water filter tomorrow 10 min !1 #home", "Yoga every Tuesday 6pm". */
export interface Line {
  /** What is left once the rest is read out of it. */
  n: string;
  d: string | null;
  /** The last day, when it is several whole ones. */
  to: string | null;
  /** The hour it starts. */
  a: number | null;
  /** Hours, when a length or an end was said. */
  len: number | null;
  /** The whole day. */
  all: boolean;
  /** How often it comes round, and how he said it. */
  rep: RepeatWord | null;
  repSaid: string;
  /** Where, when he named a place: "at Corner Table". */
  where: string;
  c: Area;
  p: 1 | 2 | 3 | null;
}

const WEEKDAY = "mon(?:day)?|tue(?:s|sday)?|wed(?:s|nesday)?|thu(?:rs|rsday)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?";
const MONTH = "jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?";
const NTH = "(3[01]|[12]?\\d)(?:st|nd|rd|th)?";
const monthOf = (w: string) => ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"].indexOf(w.slice(0, 3).toLowerCase()) + 1;

/** The next time that date comes, today included; null when there is no such date. */
function dated(month: number, day: number, year: number | null, today: string): string | null {
  const key = (y: number) => `${y}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  for (let y = year ?? Number(today.slice(0, 4)), n = 0; n < (year ? 1 : 8); y++, n++) {
    const k = key(y);
    if (month >= 1 && month <= 12 && day >= 1 && dateOf(k).getMonth() + 1 === month && (year || k >= today)) return k;
  }
  return null;
}

export function readLine(said: string, today: string): Line {
  let rest = ` ${said.trim()} `;
  const cut = (r: RegExp): RegExpMatchArray | null => {
    const m = rest.match(r);
    if (m) rest = rest.replace(m[0], " ");
    return m;
  };
  /** Cut only when it is really a date. */
  const cutDate = (r: RegExp, of: (m: RegExpMatchArray) => string | null): string | null => {
    const m = rest.match(r), got = m && of(m);
    if (got) rest = rest.replace(m[0], " ");
    return got || null;
  };
  const onDay = (w: string) => addDays(today, (DAYS.findIndex((x) => x.toLowerCase() === w.slice(0, 3).toLowerCase()) - weekday(today) + 7) % 7);
  let d: string | null = null, to: string | null = null, a: number | null = null, len: number | null = null, rep: RepeatWord | null = null, repSaid = "", where = "", m: RegExpMatchArray | null;
  const c0 = areaOf(said);

  if ((m = cut(new RegExp(`\\severy (${WEEKDAY})s?\\s`, "i")))) {
    rep = "week";
    d = onDay(m[1]!);
  } else if ((m = cut(/\s(every ?day|daily|every (?:weekday|workday)|every (?:other|second|two|2) weeks?|every (?:week|month|year)|weekly|monthly|yearly)\s/i))) {
    const w = m[1]!.toLowerCase();
    rep = /other|second|two|2/.test(w) ? "two" : /weekday|workday/.test(w) ? "workdays" : /day|daily/.test(w) ? "day" : /week/.test(w) ? "week" : /month/.test(w) ? "month" : "year";
  }
  if (rep) repSaid = m![0].trim();

  // Several days: "Jan 14 to 18", "Jan 30 to Feb 2".
  if ((m = rest.match(new RegExp(`\\s(?:from |on )?(${MONTH})\\.? ${NTH}\\s?(?:-|–|to|until|through)\\s?(?:(${MONTH})\\.? )?${NTH}(?!\\s?(?:am|pm)|:|\\d)\\s`, "i")))) {
    const from = dated(monthOf(m[1]!), Number(m[2]), null, today), last = from && dated(monthOf(m[3] ?? m[1]!), Number(m[4]), null, from);
    if (from && last && last > from) {
      rest = rest.replace(m[0], " ");
      d = from;
      to = last;
    }
  }
  if (!d && (m = cut(/\s(today|tomorrow|tonight)\s/i))) {
    d = /tom/i.test(m[1]!) ? addDays(today, 1) : today;
    if (/tonight/i.test(m[1]!)) a = 19;
  }
  d ??= cutDate(new RegExp(`\\s(?:on )?(${MONTH})\\.? ${NTH}(?:,? (20\\d\\d))?(?!\\s?(?:am|pm)|:|\\d),?\\s`, "i"), (x) => dated(monthOf(x[1]!), Number(x[2]), x[3] ? Number(x[3]) : null, today));
  d ??= cutDate(new RegExp(`\\s(?:on )?(?:the )?${NTH} (?:of )?(${MONTH}),?\\s`, "i"), (x) => dated(monthOf(x[2]!), Number(x[1]), null, today));
  d ??= cutDate(/\s(?:on )?(1[0-2]|0?[1-9])\/(3[01]|[12]\d|0?[1-9])(?:\/((?:20)?\d\d))?\s(?!(?:inch|in|cups?|tsp|tbsp|lbs?|oz|miles?|off|of|full|size)\b)/i, (x) => dated(Number(x[1]), Number(x[2]), x[3] ? 2000 + (Number(x[3]) % 100) : null, today));
  d ??= cutDate(/\son the (3[01]|[12]?\d)(?:st|nd|rd|th)\s/i, (x) => {
    const n = Number(x[1]), months = Array.from({ length: 12 }, (_, i) => ((Number(today.slice(5, 7)) - 1 + i) % 12) + 1);
    return months.map((k) => dated(k, n, null, today)).filter((k): k is string => !!k).sort()[0] ?? null;
  });
  d ??= cutDate(/\sin (\d{1,3}|a|one|two|three|four) (days?|weeks?)\s/i, (x) => addDays(today, (Number(x[1]) || { a: 1, one: 1, two: 2, three: 3, four: 4 }[x[1]!.toLowerCase()]!) * (/^w/i.test(x[2]!) ? 7 : 1)));
  if (!d && (m = cut(new RegExp(`\\s(?:on |next )?(${WEEKDAY})\\s`, "i")))) d = onDay(m[1]!);

  const all = !!cut(/\s(?:for )?(?:all|the whole|whole) day\s/i) || !!to;
  if ((m = cut(/\s(?:for )?(\d+(?:\.\d+)?)\s?(h|hr|hrs|hour|hours|m|min|mins|minutes)\s/i))) len = Math.min(24, /^h/i.test(m[2]!) ? Number(m[1]) : Number(m[1]) / 60);
  // From one time to another: "2 to 4pm", "10:30-11", "from 9 to 5".
  const range = rest.match(/\s(from |at )?(2[0-3]|1?\d)(?::([0-5]\d))?\s?(am|pm)?\s?(?:-|–|to|until|till)\s?(2[0-3]|1?\d)(?::([0-5]\d))?\s?(am|pm)?\s/i);
  if (range && (range[1] || range[3] || range[4] || range[6] || range[7]) && Number(range[2]) && Number(range[5])) {
    const hour = (h: string, min: string | undefined, half: string | undefined) => (half ? (Number(h) % 12) + (/p/i.test(half) ? 12 : 0) : Number(h)) + Number(min ?? 0) / 60;
    let from = hour(range[2]!, range[3], range[4] ?? range[7]), end = hour(range[5]!, range[6], range[7]);
    // "11 to 1pm" starts before noon; "9 to 5" ends after it; "2 to 4" is the afternoon.
    if (!range[4] && range[7] && from >= end) from -= 12;
    if (!range[4] && !range[7] && from < 8) from += 12;
    if (!range[7]) while (end <= from && end + 12 <= 24) end += 12;
    if (end <= from) end += 24;
    if (from >= 0 && from < 24 && end - from <= 16) {
      rest = rest.replace(range[0], " ");
      a = from;
      len = end - from;
    }
  }
  if (a === null || a === 19) {
    if ((m = cut(/\s(?:at |@ ?)?(1[0-2]|0?[1-9])(?::([0-5]\d))?\s?(am|pm)\s/i))) a = (Number(m[1]) % 12) + (/p/i.test(m[3]!) ? 12 : 0) + Number(m[2] ?? 0) / 60;
    else if ((m = cut(/\s(?:at |@ ?)(2[0-3]|1?\d)(?::([0-5]\d))?\s/i))) {
      a = Number(m[1]) + Number(m[2] ?? 0) / 60;
      // "at 3" is the afternoon.
      if (a < 8) a += 12;
    } else if (/\snoon\s/i.test(rest) && cut(/\s(?:at )?noon\s/i)) a = 12;
  }
  m = cut(/\s!([1-3])\s/);
  const p = m ? (Number(m[1]) as 1 | 2 | 3) : null;
  let c: Area = c0;
  if ((m = cut(/\s#(\w+)\s/))) {
    const w = m[1]!.toLowerCase();
    c = AREA_IDS.find((k) => k.startsWith(w) || AREAS[k].n.toLowerCase().startsWith(w)) ?? c;
  }
  // A place stays in the name too: it reads as he said it.
  if ((m = rest.match(/\S\s(?:at|@)\s?((?:the )?\p{Lu}[^,]*?)\s*$/u))) where = m[1]!.replace(/\s+/g, " ");
  rest = rest.replace(/\s+/g, " ").trim();
  return { n: rest && rest[0]!.toUpperCase() + rest.slice(1), d, to, a, len, all, rep, repSaid, where, c, p };
}
