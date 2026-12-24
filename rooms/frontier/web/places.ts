import { errandOf, ROLES, type Role } from "./intake.ts";
import type { Ev, Items, Todo, Trip } from "@ceo/desk/frontier/feed.ts";

/**
 * What Frontier's items mean (#1381): the places, visits and memories read from his private store, and the quests made from
 * his own calendar, to-dos and trips. Pure, so it is tested on its own. Nothing here is ever made up: a quest is one of
 * his own entries. A place is somewhere he goes, and only he says so (intake.ts); where an email or his calendar says he
 * was or will be is a moment instead (Nikita, 2026-12-24: "these aren't like my places").
 */

export const CATS = {
  food: { n: "Food and drink", c: "#ec7a55" },
  shop: { n: "Errands", c: "#5fb8a0" },
  health: { n: "Health", c: "#7fd1c4" },
  pet: { n: "Pets", c: "#d9a7c7" },
  sport: { n: "Sport", c: "#9ccf6a" },
  fun: { n: "Going out", c: "#b39af0" },
  people: { n: "People", c: "#e8a87c" },
  travel: { n: "Travel", c: "#7fa8e8" },
  work: { n: "Work", c: "#d8c27a" },
  other: { n: "Somewhere", c: "#a9b8dc" },
} as const;
export type Cat = keyof typeof CATS;
export const CAT_IDS = Object.keys(CATS) as Cat[];
const isCat = (v: unknown): v is Cat => typeof v === "string" && Object.hasOwn(CATS, v);
export const HOME_COLOR = "#f2c879";
export const HOME_ID = "home";

export type Point = [lng: number, lat: number];
/** The real shape of his own building, his unit's corners and its floor and ceiling in metres, and the pool. */
export interface Own {
  r: Point[][];
  h: number;
  unit?: Point[];
  at?: [number, number];
  pool?: Point[];
}
export interface Place {
  id: string;
  n: string;
  lat: number;
  lng: number;
  c: Cat;
  /** His own note. */
  t: string;
  /** The days he checked in, oldest first. */
  been: string[];
  /** Other names for it: what his calendar calls it. */
  a: string[];
  /** The to-dos and entries he tied to it (Quest.key). */
  q: string[];
  /** The trip it is the end of. */
  trip?: string;
  /** What it is to him ("grocery", "folks"), as he answered: an errand of that kind belongs here. */
  k?: Role;
  /** Found in his email or calendar, and still kept as a place: settleOf() makes a moment of it. */
  from?: "email" | "calendar" | "skippy";
  /** A suggestion's own appointment: day, hour, and a plain title. */
  when?: { d: string; a?: number; n: string };
  /** A suggested trip that ends here: Keep makes it one of his trips. */
  offer?: { n: string; from: string; to: string };
  own?: Own;
}
/** Something that happened, or is about to, at a point in the world and on a day. */
export interface Memory {
  id: string;
  n: string;
  /** His story of it. */
  t: string;
  d: string;
  lat: number;
  lng: number;
  /** The place of his it was at. */
  p?: string;
  /** The hall, house or city it was at, in words. */
  at?: string;
  c?: Cat;
  /** Its hour, on the clocks there, and its last day when it is longer than one. */
  a?: number;
  e?: string;
  /** The trip it belongs to, when he said so. Otherwise its day and distance say it (storyOf). */
  trip?: string;
  /** His photos of it, by their names in the private store (api/_frontier/photos.ts). */
  ph: string[];
  /** Its own page, for a public event. */
  u?: string;
  /** Written down from his email or calendar, not by him. */
  found?: boolean;
}

type Loose = Record<string, unknown>;
const text = (v: unknown, max: number): string => (typeof v === "string" ? v.slice(0, max) : "");
const strings = (v: unknown, max: number, many: number): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && x !== "").slice(0, many).map((x) => x.slice(0, max)) : []);
const isRole = (v: unknown): v is Role => typeof v === "string" && Object.hasOwn(ROLES, v);
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const isDay = (v: unknown): v is string => typeof v === "string" && DAY.test(v);
const isPoint = (v: unknown): v is Point => Array.isArray(v) && v.length === 2 && v.every((x) => typeof x === "number" && Number.isFinite(x));
const spotOf = (v: Loose): { lat: number; lng: number } | null => (typeof v.la === "number" && typeof v.ln === "number" && Math.abs(v.la) <= 85 && Math.abs(v.ln) <= 180 ? { lat: v.la, lng: v.ln } : null);
const ring = (v: unknown): Point[] | null => (Array.isArray(v) && v.length > 2 && v.every(isPoint) ? v : null);

function readOwn(v: unknown): Own | undefined {
  const o = v && typeof v === "object" ? (v as Loose) : {};
  const r = Array.isArray(o.r) ? o.r.map(ring) : [];
  if (!r[0] || r.some((x) => !x) || typeof o.h !== "number") return undefined;
  const unit = ring(o.unit), pool = ring(o.pool), at = isPoint(o.at) ? o.at : null;
  return { r: r as Point[][], h: Math.min(400, Math.max(3, o.h)), ...(unit && at && { unit, at }), ...(pool && { pool }) };
}
export function readPlace(id: string, v: Loose): Place | null {
  const n = text(v.n, 80), at = spotOf(v);
  if (!n || !at) return null;
  const w = v.w && typeof v.w === "object" ? (v.w as Loose) : null;
  const o = v.tp && typeof v.tp === "object" ? (v.tp as Loose) : null;
  const own = id === HOME_ID ? readOwn(v.b) : undefined;
  return {
    id, n, ...at, c: isCat(v.c) ? v.c : "other", t: text(v.t, 1200),
    been: strings(v.been, 10, 400).filter(isDay).sort(), a: strings(v.a, 160, 20), q: strings(v.q, 80, 60),
    ...(text(v.tr, 48) && { trip: text(v.tr, 48) }), ...(isRole(v.k) && { k: v.k }),
    ...((v.s === "email" || v.s === "calendar" || v.s === "skippy") && { from: v.s }),
    ...(w && isDay(w.d) && text(w.n, 80) && { when: { d: w.d, n: text(w.n, 80), ...(typeof w.a === "number" && w.a >= 0 && w.a < 24 && { a: w.a }) } }),
    ...(o && text(o.n, 80) && isDay(o.from) && isDay(o.to) && o.to >= o.from && { offer: { n: text(o.n, 80), from: o.from, to: o.to } }),
    ...(own && { own }),
  };
}
const near6 = (x: number) => Math.round(x * 1e6) / 1e6;
export const placeValue = (p: Place): Loose => ({
  n: p.n, la: near6(p.lat), ln: near6(p.lng), c: p.c,
  ...(p.t && { t: p.t }), ...(p.been.length && { been: p.been.slice(-400) }), ...(p.a.length && { a: p.a.slice(0, 20) }), ...(p.q.length && { q: p.q.slice(-60) }),
  ...(p.trip && { tr: p.trip }), ...(p.k && { k: p.k }), ...(p.from && { s: p.from }), ...(p.when && { w: p.when }), ...(p.offer && { tp: p.offer }), ...(p.own && { b: p.own }),
});
const each = <T,>(items: Items, kind: string, read: (id: string, v: Loose) => T | null): T[] =>
  Object.entries(items).flatMap(([k, { v }]) => {
    const x = v && k.startsWith(`${kind}:`) ? read(k.slice(kind.length + 1), v) : null;
    return x ? [x] : [];
  });
/** His places, the ones he goes to most first; suggestions last. */
export const placesOf = (items: Items): Place[] => each(items, "place", readPlace).sort((a, b) => +(b.id === HOME_ID) - +(a.id === HOME_ID) || +!!a.from - +!!b.from || b.been.length - a.been.length || a.n.localeCompare(b.n));
/**
 * What was found in his email and calendar, once offered as his places, put where it belongs: an outing becomes a moment on
 * its own day, a trip one of his trips. The ids follow from the old ones, so two devices settling at once agree.
 */
export function settleOf(places: readonly Place[], today: string): Array<[key: string, v: Loose | null]> {
  return places.flatMap((p): Array<[string, Loose | null]> => {
    if (!p.from) return [];
    const { from: _f, offer, ...own } = p, id = `f-${p.id}`.slice(0, 48);
    if (offer) return [[`trip:${id}`, { n: offer.n, st: offer.to < today ? "Past" : "Booked", from: offer.from, to: offer.to, o: 0 }], [`place:${p.id}`, placeValue({ ...own, trip: id })]];
    if (!p.when) return [[`place:${p.id}`, null]];
    return [[`memory:${id}`, memoryValue({ id, n: p.when.n, d: p.when.d, t: p.t, at: p.n, c: p.c, lat: p.lat, lng: p.lng, ph: [], found: true, ...(p.when.a !== undefined && { a: p.when.a }) })], [`place:${p.id}`, null]];
  });
}
export const MEMORY_COLOR = "#dcb6f2";
export const TRIP_COLOR = "#9fb4e8";
const links = /^https:\/\/[^\s"'<>]{4,300}$/;
export const PHOTOS_MOST = 40;
/** His moments, the latest first. */
export const memoriesOf = (items: Items): Memory[] =>
  each(items, "memory", (id, v): Memory | null => {
    const n = text(v.n, 90), at = spotOf(v);
    if (!n || !at || !isDay(v.d)) return null;
    return {
      id, n, t: text(v.t, 3000), d: v.d, ...at, ph: strings(v.ph, 16, PHOTOS_MOST).filter((x) => /^[0-9a-f]{16}$/.test(x)),
      ...(text(v.p, 48) && { p: text(v.p, 48) }), ...(text(v.v, 90) && { at: text(v.v, 90) }), ...(isCat(v.c) ? { c: v.c } : {}), ...(typeof v.a === "number" && v.a >= 0 && v.a < 24 && { a: v.a }),
      ...(isDay(v.e) && v.e > v.d && { e: v.e }), ...(text(v.tr, 48) && { trip: text(v.tr, 48) }), ...(links.test(text(v.u, 320)) && { u: text(v.u, 320) }), ...(v.s ? { found: true } : {}),
    };
  }).sort((a, b) => b.d.localeCompare(a.d) || (b.a ?? 0) - (a.a ?? 0));
export const memoryValue = (m: Memory): Loose => ({
  n: m.n, d: m.d, la: near6(m.lat), ln: near6(m.lng), ...(m.t && { t: m.t }), ...(m.p && { p: m.p }), ...(m.at && { v: m.at }), ...(m.c && { c: m.c }), ...(m.a !== undefined && { a: m.a }),
  ...(m.e && { e: m.e }), ...(m.trip && { tr: m.trip }), ...(m.ph.length && { ph: m.ph.slice(0, PHOTOS_MOST) }), ...(m.u && { u: m.u }), ...(m.found && { s: 1 }),
});
const PIN = "m:";
export const pinOf = (m: Memory): string => PIN + m.id;
/** Which moment a pin on the map is, when it is one. */
export const momentIn = (id: string): string | null => (id.startsWith(PIN) ? id.slice(PIN.length) : null);
/** Whether it is still to come: today's counts until he has been, unless he wrote it down himself. */
export const isAhead = (m: Memory, today: string): boolean => (m.e ?? m.d) > today || (!!m.found && (m.e ?? m.d) === today);
/** A moment still ahead is somewhere to be, so the quests see it as they see a place. */
export const aheadOf = (moments: readonly Memory[], today: string): Place[] =>
  moments.filter((m) => isAhead(m, today) && !m.p).map((m) => ({ id: pinOf(m), n: m.at ?? m.n, lat: m.lat, lng: m.lng, c: m.c ?? "other", t: "", been: [], a: [], q: [], when: { d: m.d, n: m.n, ...(m.a !== undefined && { a: m.a }) } }));

const THERE_KM = 90;
/** What happened on a trip, in order: what he put in it, and what fell on its days near where it went. */
export function storyOf(t: { id: string; from?: string; to?: string }, at: { lat: number; lng: number } | null, moments: readonly Memory[]): Memory[] {
  const end = t.to ?? t.from;
  return moments
    .filter((m) => (m.trip ? m.trip === t.id : !!at && !!t.from && m.d >= t.from && m.d <= end! && kmBetween(m, at) < THERE_KM))
    .sort((a, b) => a.d.localeCompare(b.d) || (a.a ?? 24) - (b.a ?? 24));
}

/* ── Which place some words mean ── */

const FILLER = new Set("the a an at to in on of for and with my st street ave avenue rd road blvd dr drive suite unit apt denver colorado co usa united states inc llc".split(" "));
const words = (s: string): string[] => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f']/g, "").split(/[^a-z0-9]+/).filter((w) => w.length > 1 && !FILLER.has(w));
/** Words that say nothing about which place is meant. */
const COMMON = new Set("appointment appt visit call book pick up drop off go get buy return meet meeting new old north south east west city park center centre town market shop store house home first week next check".split(" "));
export interface Guess {
  place: Place;
  /** He tied it himself, or the entry's own address says so. Otherwise it is offered, not assumed. */
  sure: boolean;
}
/** The place some words most likely mean: his own tie first, then the address on the entry, then a name in the words. */
export function guessPlace(places: readonly Place[], q: { key: string; title: string; where?: string; no?: ReadonlySet<string> }): Guess | null {
  const tied = places.find((p) => p.q.includes(q.key));
  if (tied) return { place: tied, sure: true };
  // A trip's pin is a whole city, which is no answer to where in it.
  const open = places.filter((p) => !p.trip && !p.offer && !q.no?.has(`${q.key}|${p.id}`));
  const where = q.where?.trim().toLowerCase();
  if (where) {
    const same = open.find((p) => p.a.some((a) => a.toLowerCase() === where));
    if (same) return { place: same, sure: !same.from };
  }
  const said = new Set(words(`${q.title} ${q.where ?? ""}`));
  let best: Place | null = null, most = 0;
  for (const p of open) {
    if (p.id === HOME_ID) continue;
    for (const name of [p.n, ...p.a]) {
      const w = words(name);
      const hit = w.filter((x) => said.has(x)).length;
      // Most of its name, the word it is known by ("Apex"), or an entry that says nothing but the kind of place it is.
      const known = w[0] !== undefined && w[0].length > 3 && !COMMON.has(w[0]) && said.has(w[0]);
      const all = [...said].filter((x) => !COMMON.has(x));
      const like = hit >= Math.max(1, Math.ceil(w.length * 0.6)) || known || (all.length > 0 && all.every((x) => w.includes(x)));
      if (hit && like && hit + hit / w.length > most) [best, most] = [p, hit + hit / w.length];
    }
  }
  return best ? { place: best, sure: false } : null;
}

/* ── Quests ── */

export type QuestKind = "charter" | "errand" | "rumour";
/** The lore's names, with the plain ones beside them: his calendar, his to-dos, and places he hasn't been to yet. */
export const QUESTS: Record<QuestKind, { n: string; s: string }> = {
  charter: { n: "Charters", s: "From your calendar" },
  errand: { n: "Errands", s: "From your to-dos" },
  rumour: { n: "Rumours", s: "Places you want to try" },
};
export interface Quest {
  key: string;
  kind: QuestKind;
  n: string;
  /** Its day and hour, when it has one. */
  d?: string;
  a?: number;
  /** The hour is on the clocks at the place, which this device's are not. */
  there?: boolean;
  /** The hour he sets off, from the drive his own calendar has beside it. */
  leave?: number;
  where?: string;
  /** The to-do to tick when it's done. */
  todo?: string;
  /** The kind of place it needs, which he hasn't said yet (intake.ts). */
  need?: Role;
  /** Its words might mean going somewhere, or not: he is asked, once. */
  ask?: boolean;
  guess: Guess | null;
}
/** Someone else's flight is theirs to catch: his part is the pick-up, which has its own entry. */
const THEIRS = /^\S+(?: \S+)?['’]s flight\b/i;
/** The road to an outing and back, which calendars keep as entries of their own. */
const ROAD = /^(?:drive|driving|travel|ride|walk|uber|lyft)(?: back| home)?(?: to| from)\b/i;
/** Whether two entries on one day are the same thing said twice, once by his calendar and once by an email. */
const alike = (a: string, b: string): boolean => {
  const x = new Set(words(a)), y = new Set(words(b)), [few, many] = x.size < y.size ? [x, y] : [y, x];
  return few.size > 0 && ![...few].every((w) => COMMON.has(w)) && [...few].filter((w) => many.has(w)).length >= few.size * 0.6;
};
const ONLINE = /\b(zoom|meet\.google|teams|webex|https?:|phone call|online|virtual)\b/i;

/** A moment on this device's clock, as the clocks at another place say it. */
export function hourThere(d: string, h: number, zone: string): { d: string; a: number; there: boolean } {
  const when = new Date(`${d}T00:00:00`);
  when.setMinutes(Math.round(h * 60));
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: zone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).formatToParts(when).map((x) => [x.type, x.value]));
  const day = `${p.year}-${p.month}-${p.day}`, a = Number(p.hour) + Number(p.minute) / 60;
  return day === d && Math.abs(a - h) < 0.02 ? { d, a: h, there: false } : { d: day, a, there: true };
}
const dayNo = (d: string): number => Date.parse(d) / 86_400_000;
type ZoneOf = (lat: number, lng: number) => string;

export function questsOf(x: { zone?: ZoneOf | null;  places: readonly Place[]; events: readonly Ev[]; todos: readonly Todo[]; today: string; hour: number; no: ReadonlySet<string>; rules?: Readonly<Record<string, unknown>> }): Quest[] {
  const out: Quest[] = [], seen = new Set<string>(), start = new Map<string, number>();
  for (const e of x.events) {
    const title = e.n.trim();
    // Only what has somewhere to be: an address, or a place its words name. A bare "Busy" is not a quest.
    if (title === "Busy" || e.todo || (e.d === x.today && e.b < x.hour) || (e.where && ONLINE.test(e.where)) || THEIRS.test(title)) continue;
    // A weekly entry is one quest, at its next time.
    const key = `e:${e.own ?? title.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 60)}`;
    if (seen.has(key) || x.no.has(`done|${key}|${e.d}`)) continue;
    // An email said exactly where, and the hour on the clocks there.
    const told = x.places.find((p) => p.when?.d === e.d && !x.no.has(`${key}|${p.id}`) && alike(p.when.n, title));
    const guess = guessPlace(told ? [told, ...x.places.filter((p) => p.q.includes(key))] : x.places, { key, title, ...(e.where && { where: e.where }), no: x.no }) ?? (told ? { place: told, sure: !told.from } : null);
    // He kept the place for this very day: he isn't asked again.
    if (guess && !guess.place.from && guess.place.when?.d === e.d) guess.sure = true;
    if (!guess && !e.where) continue;
    seen.add(key);
    start.set(key, dayNo(e.d) * 24 + e.a);
    // An entry lasting the whole day has no hour to move.
    const at = guess && x.zone && e.b - e.a < 23 ? hourThere(e.d, e.a, x.zone(guess.place.lat, guess.place.lng)) : { d: e.d, a: e.a, there: false };
    out.push({ key, kind: "charter", n: title, d: at.d, a: x.zone && e.b - e.a < 23 ? at.a : (told?.when?.a ?? at.a), ...(at.there && { there: true }), ...(e.where && { where: e.where }), guess });
  }
  // The drive there and back belongs to what it is for: the one before it says when to leave.
  for (const q of out.filter((o) => ROAD.test(o.n))) {
    const goes = out.find((o) => !ROAD.test(o.n) && o.guess && o.guess.place.id === q.guess?.place.id && Math.abs(start.get(o.key)! - start.get(q.key)!) < 12);
    if (!goes) continue;
    if (start.get(q.key)! < start.get(goes.key)! && !/ (back|home)\b/i.test(q.n.slice(0, 14))) goes.leave = q.a!;
    out.splice(out.indexOf(q), 1);
  }
  // An appointment found in his email, until it has passed or his calendar has it at that place.
  for (const p of x.places)
    if (p.when && p.when.d >= x.today && !x.no.has(`done|w:${p.id}|${p.when.d}`) && !out.some((q) => q.guess?.place.id === p.id && q.d === p.when!.d)) out.push({ key: `w:${p.id}`, kind: "charter", n: p.when.n, d: p.when.d, ...(p.when.a !== undefined && { a: p.when.a, ...(x.zone && hourThere(p.when.d, p.when.a, x.zone(p.lat, p.lng)).there && { there: true }) }), guess: { place: p, sure: !p.from } });
  out.sort((a, b) => a.d!.localeCompare(b.d!) || (a.a ?? 0) - (b.a ?? 0));
  // A to-do is a quest only when it happens out in the world. The rest stay on Home.
  for (const t of x.todos) {
    const key = `t:${t.id}`, quest = { key, kind: "errand" as const, n: t.title ?? t.text, todo: t.id };
    const tied = x.places.find((p) => p.q.includes(key));
    if (tied) {
      out.push({ ...quest, guess: { place: tied, sure: true } });
      continue;
    }
    if (x.no.has(`in|${key}`)) continue;
    const kind = errandOf(t.text, x.rules ?? {});
    if (kind.in) continue;
    const guess = guessPlace(x.places, { key, title: t.text, no: x.no }), mine = kind.role && x.places.filter((p) => p.k === kind.role && !x.no.has(`${key}|${p.id}`)).sort((a, b) => b.been.length - a.been.length)[0];
    if (guess && (!mine || guess.place.id === mine.id)) out.push({ ...quest, guess: { ...guess, sure: guess.sure || guess.place.id === mine?.id } });
    else if (mine) out.push({ ...quest, guess: { place: mine, sure: true } });
    else if (kind.role) out.push({ ...quest, need: kind.role, guess: null });
    else if (kind.out) out.push({ ...quest, ask: true, guess: null });
  }
  for (const p of x.places) if (p.id !== HOME_ID && !p.been.length && !p.trip && !p.from && !p.k && !p.when && !momentIn(p.id) && !out.some((q) => q.guess?.place.id === p.id)) out.push({ key: `r:${p.id}`, kind: "rumour", n: p.n, guess: { place: p, sure: true } });
  return out;
}

/** Places whose kept day or hour his calendar has since moved, put right. Only what is still ahead, and only when the calendar has nothing there at the old time. */
export function movedOf(places: readonly Place[], quests: readonly Quest[], now: { d: string; h: number }, zone: ZoneOf): Place[] {
  return places.flatMap((p) => {
    const w = p.when, here = hourThere(now.d, now.h, zone(p.lat, p.lng));
    if (!w || w.d < here.d || (w.d === here.d && (w.a ?? 24) <= here.a)) return [];
    const at = quests.filter((q) => q.key.startsWith("e:") && !ROAD.test(q.n) && q.guess?.place.id === p.id);
    const same = (q: Quest) => q.d === w.d && (w.a === undefined || q.a === undefined || Math.abs(q.a - w.a) < 0.02);
    const far = (q: Quest) => Math.abs(dayNo(q.d!) - dayNo(w.d));
    const to = at.sort((a, b) => far(a) - far(b))[0];
    if (!to || at.some(same) || far(to) > 3) return [];
    return [{ ...p, when: { ...w, d: to.d!, ...(w.a !== undefined && to.a !== undefined && { a: to.a }) } }];
  });
}

export interface Stop {
  place: Place;
  quests: Quest[];
}
const ROUND_KM = 60, ROUND_MOST = 8;
/** One way through today: what has an hour keeps its order, and each errand goes where it adds the least road. Only places he has said yes to. */
export function roundOf(quests: readonly Quest[], from: { lat: number; lng: number }, today: string): Stop[] {
  const stops = new Map<string, Stop>();
  for (const q of quests) {
    const p = q.guess?.sure ? q.guess.place : null;
    if (!p || p.id === HOME_ID || q.kind === "rumour" || (q.kind === "charter" && q.d !== today) || kmBetween(from, p) > ROUND_KM) continue;
    const had = stops.get(p.id);
    if (had) had.quests.push(q);
    else if (stops.size < ROUND_MOST) stops.set(p.id, { place: p, quests: [q] });
  }
  // Quests come charters first and by the hour, so the ones with an hour are already in order.
  const all = [...stops.values()], timed = (s: Stop) => s.quests[0]!.kind === "charter", way = all.filter(timed);
  for (const s of all.filter((x) => !timed(x))) {
    const at = (i: number) => way[i]?.place ?? from;
    const adds = (i: number) => kmBetween(at(i - 1), s.place) + kmBetween(s.place, at(i)) - kmBetween(at(i - 1), at(i));
    let best = 0;
    for (let i = 1; i <= way.length; i++) if (adds(i) < adds(best)) best = i;
    way.splice(best, 0, s);
  }
  return way;
}

/* ── Trips ── */

export interface TripPin {
  trip: Trip;
  place: Place | null;
}
export const tripPins = (trips: readonly Trip[], places: readonly Place[]): TripPin[] => trips.map((trip) => ({ trip, place: places.find((p) => p.trip === trip.id) ?? null }));

/** Where the map opens when this device goes by other clocks than his home's: what is next there today, or the city of the trip he is on. Nothing asks where he is. */
export function awayAt(places: readonly Place[], pins: readonly TripPin[], quests: readonly Quest[], today: string, zone: ZoneOf): { place: Place; city: boolean } | null {
  const here = (p: Place) => !hourThere(today, 12, zone(p.lat, p.lng)).there;
  const home = places.find((p) => p.id === HOME_ID);
  if (!home || here(home)) return null;
  const next = quests.find((q) => q.kind === "charter" && q.d === today && q.guess && here(q.guess.place))?.guess?.place;
  if (next) return { place: next, city: false };
  const on = (t: { from?: string; to?: string } | undefined) => !!t?.from && t.from <= today && (t.to ?? t.from) >= today;
  const city = pins.find((p) => p.place && p.trip.st !== "Idea" && on(p.trip) && here(p.place))?.place;
  return city ? { place: city, city: true } : null;
}

/* ── Small sums ── */

/** The way to look at his own building so his windows face the camera, in degrees. */
export function facing(own: Own): number | undefined {
  if (!own.unit) return undefined;
  const mid = (r: readonly Point[]): Point => [r.reduce((s, p) => s + p[0], 0) / r.length, r.reduce((s, p) => s + p[1], 0) / r.length];
  const a = mid(own.unit), b = mid(own.r[0]!);
  return (Math.atan2((b[0] - a[0]) * Math.cos(a[1] * RAD), b[1] - a[1]) / RAD + 360) % 360;
}

const RAD = Math.PI / 180;
/** Kilometres between two points, round the world. */
export function kmBetween(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const h = Math.sin(((b.lat - a.lat) * RAD) / 2) ** 2 + Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.sin(((b.lng - a.lng) * RAD) / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(h)));
}
export const miles = (km: number): string => {
  const m = km * 0.621371;
  return m < 0.1 ? `${Math.max(50, Math.round((km * 3280.84) / 50) * 50)} ft` : m < 10 ? `${m.toFixed(1)} mi` : `${Math.round(m).toLocaleString("en-US")} mi`;
};
export const minutes = (m: number): string => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ""}`);
export const colorOf = (p: Place): string => (p.id === HOME_ID ? HOME_COLOR : CATS[p.c].c);
