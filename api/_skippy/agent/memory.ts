/**
 * Skippy's private memory of Nikita (#646): who Nikita is and what he has told him, so Desk Skippy knows him as well as
 * the project threads do. It lives only in the private blob store, behind the passkey, never in the repo, an issue,
 * a log or the public site.
 *
 *   Core card   a short card (at most CORE_MAX characters) that is always loaded, behind prompt caching.
 *   Pages       knowledge pages by topic, each with its source and date: a title and summary for the index, and a body.
 *   Facts       single facts Nikita confirmed ("remember that…" waits for his Yes tap), or mirrored from the project's
 *               memory (source "project"); looked up, never all loaded.
 *   Recent      a short summary of the last few days (at most RECENT_MAX), rewritten by the upkeep pass and loaded with
 *               the card, so he knows what they were just talking about without looking anything up.
 *   Journal     the Desk's and the phone's turns, trimmed, the last JOURNAL_DAYS days, read each night by the distiller
 *               (#1126, ./distill.ts), which keeps new facts, refreshes the core card and notes what to ask him next.
 *
 * What never goes in (`memoryRefusal`), checked on every write, whoever writes: anything the privacy check flags
 * (emails, phone numbers, addresses, card, bank and ID numbers, keys, people's names given away by a cue), money and
 * legal matters (the email filter's own rules and any amount), the skip-list's terms and the priority list. A journal
 * turn that trips it is left out whole.
 *
 * Underscore folder: Vercel never serves it as a function.
 */

import { randomBytes } from "node:crypto";
import type { BlobBackend } from "../../_blob.js";
import { preFilter } from "../../_email/filter.js";
import { readJson, updateJson } from "../../_haven/json.js";
import { privateParts } from "../../_privacy.js";
import { plainLine } from "../../foundry.js";

export const MEMORY_PATH = "desk/skippy/memory/memory.json";
export const JOURNAL_PATH = "desk/skippy/memory/journal.json";

export const CORE_MAX = 1_500;
export const TITLE_MAX = 80;
export const SUMMARY_MAX = 300;
export const BODY_MAX = 4_000;
export const FACT_MAX = 300;
export const TOPIC_MAX = 40;
export const PAGES_MAX = 200;
export const FACTS_MAX = 400;
export const JOURNAL_DAYS = 30;
export const JOURNAL_MAX = 600;
export const CURIOUS_MAX = 5;
export const CURIOUS_LEN = 200;
export const RECENT_MAX = 1_200;
/** The most of the notebook's index that rides along with the card. */
export const INDEX_MAX = 1_500;
/** The most of the goals pages that rides along with the card. */
export const GOALS_MAX = 700;
/** The topic whose pages are his goals: loaded with the card, so every answer can lean on them. */
export const GOALS_TOPIC = "goals";
const JOURNAL_Q = 240;
const JOURNAL_A = 360;

export type MemorySource = "desk" | "talk" | "phone" | "project" | "import" | "distiller";
const SOURCES: readonly MemorySource[] = ["desk", "talk", "phone", "project", "import", "distiller"];

export interface KbPage {
  id: string;
  topic: string;
  title: string;
  summary: string;
  body: string;
  source: MemorySource;
  at: string;
}

export interface Fact {
  id: string;
  text: string;
  topic: string;
  source: MemorySource;
  at: string;
  /** Nikita said it is right, on the Cortex page. A fact he told Skippy to remember is his own already. */
  sure?: true;
}

/** Whether a fact is his word (told, brought in or confirmed), or something Skippy worked out from their talks. */
export const isSure = (f: Pick<Fact, "source" | "sure">): boolean => f.sure === true || f.source !== "distiller";

export interface Memory {
  core: string;
  pages: KbPage[];
  facts: Fact[];
  /** What Skippy would like to learn about Nikita (#1126), from the nightly pass: he may ask one when it fits. */
  curious?: string[];
  /** When the upkeep pass last read the journal (#1126). */
  distilledAt?: string;
  /** The last few days in a few sentences, from the upkeep pass (./distill.ts). */
  recent?: string;
}

export interface JournalTurn {
  at: string;
  via: "desk" | "phone" | "room" | "talk";
  q: string;
  a: string;
}

export const EMPTY_MEMORY: Memory = { core: "", pages: [], facts: [] };

/* ── What never goes in ── */

export type Refusal = "private" | "money" | "legal" | "skip" | "lists";

/** An amount of money in any of the usual forms. */
const AMOUNT = /[$€£¥]\s?\d|\b\d[\d,.]*\s?(?:dollars?|bucks|usd|eur|euros?|gbp|cents)|\b(?:salary|income|net worth|debt|loan|mortgage|rent is|tax(?:es)? (?:owed|bill|return)|credit score|bank balance|savings|401k|brokerage|portfolio value)\b/i;
const LEGAL = /\b(?:lawyer|attorney|lawsuit|legal|court|custody|divorce|subpoena|settlement|sued|suing|contract|nda|immigration status|visa status|police|arrest(?:ed)?|criminal)\b/i;
const LISTS = /\b(?:skip[- ]?list|priority list|email[_ ]?skip|email[_ ]?priority)\b/i;

/** Why a piece of text can't be kept, or null when it can. `skipTerms` are the skip list's (EMAIL_SKIP_TERMS). */
export function memoryRefusal(text: string, skipTerms: readonly string[] = []): Refusal | null {
  if (privateParts(text).length) return "private";
  if (LISTS.test(text)) return "lists";
  if (AMOUNT.test(text) || preFilter({ fromAddress: "", fromDomain: "", subject: text.slice(0, 500) }).kind !== "pass") return LEGAL.test(text) ? "legal" : "money";
  if (LEGAL.test(text)) return "legal";
  const low = ` ${text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ")} `;
  if (skipTerms.some((t) => t.trim() && low.includes(` ${t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim()} `))) return "skip";
  return null;
}

/**
 * Why a whole conversation turn can't be kept in the chats, or null when it can (one mind, Nikita 2026-12-23). The
 * memory's rules but for one: a plain amount no longer drops the turn, so the price of oat milk or a cheaper swap is
 * remembered. Bills, debts, statements and bank matters (the email filter's own rules), legal matters, private details,
 * the skip list and the priority list still leave it out whole.
 */
/** Talk that is his money, not a price in a shop: accounts, bills, debts, pay, taxes, investments. */
const MONEY_TALK =
  /\b(?:bank(?:ing|s)?|checking|savings|account (?:balance|number)|bank balance|statement|invoice|bills?|billing|autopay|past due|overdue|amount due|owe[ds]?|debts?|collections?|loans?|mortgage|rent|credit (?:card|limit|score|report)|debit card|card number|payments?|paycheck|payroll|salary|income|net worth|tax(?:es)?|1099|w-?2|refund|deposits?|withdrawals?|wire transfers?|venmo|paypal|zelle|invest(?:ment|ments|ing)?|stocks?|portfolio|dividends?|brokerage|401k|ira|crypto|bitcoin|wallet|insurance premium)\b/i;
/** Talk that is a legal matter. */
const LEGAL_TALK = /\b(?:contract|lawsuit|legal notice|subpoena|summons|court|attorney|lawyer|settlement|sued?|suing|jury|lease agreement)\b/i;

export function chatRefusal(text: string, skipTerms: readonly string[] = []): Refusal | null {
  if (privateParts(text).length) return "private";
  if (LISTS.test(text)) return "lists";
  if (LEGAL.test(text) || LEGAL_TALK.test(text)) return "legal";
  if (MONEY_TALK.test(text)) return "money";
  const low = ` ${text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ")} `;
  if (skipTerms.some((t) => t.trim() && low.includes(` ${t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim()} `))) return "skip";
  return null;
}

/** How Skippy says no to keeping something, by reason. Safe to say aloud: it never repeats the words. */
export const REFUSAL_SAY: Record<Refusal, string> = {
  private: "That has private details in it (a number, an address, a name or a key), so I won't keep it.",
  money: "Money stays out of my memory, by your own rule.",
  legal: "Legal matters stay out of my memory, by your own rule.",
  skip: "That touches your skip list, so it stays out of my memory.",
  lists: "Your skip list and priority list never go in my memory.",
};

/* ── Clean shapes ── */

const newId = (kind: "p" | "f") => `${kind}${randomBytes(6).toString("hex")}`;
export const isMemoryId = (v: unknown): v is string => typeof v === "string" && /^[pf][0-9a-f]{12}$/.test(v);
const cleanTopic = (v: unknown) => (typeof v === "string" ? plainLine(v, TOPIC_MAX).toLowerCase() : "") || "general";
const cleanSource = (v: unknown): MemorySource => (SOURCES.includes(v as MemorySource) ? (v as MemorySource) : "import");
const iso = (v: unknown, fallback: string) => (typeof v === "string" && !Number.isNaN(Date.parse(v)) ? new Date(v).toISOString() : fallback);

/** The recent-days summary as kept: plain text, a few lines at most. */
const cleanRecent = (v: string) => v.replace(/\r\n?/g, "\n").replace(/[^\P{Cc}\n]/gu, "").replace(/\p{Cf}/gu, "").replace(/\n{2,}/g, "\n").trim().slice(0, RECENT_MAX);

function cleanMemory(raw: unknown): Memory {
  const r = (raw && typeof raw === "object" ? raw : {}) as Partial<Memory>;
  const now = new Date(0).toISOString();
  const pages = (Array.isArray(r.pages) ? r.pages : [])
    .filter((p): p is KbPage => !!p && typeof p === "object" && isMemoryId(p.id) && typeof p.title === "string")
    .map((p) => ({ id: p.id, topic: cleanTopic(p.topic), title: plainLine(p.title, TITLE_MAX), summary: plainLine(String(p.summary ?? ""), SUMMARY_MAX), body: String(p.body ?? "").slice(0, BODY_MAX), source: cleanSource(p.source), at: iso(p.at, now) }))
    .slice(-PAGES_MAX);
  const facts = (Array.isArray(r.facts) ? r.facts : [])
    .filter((f): f is Fact => !!f && typeof f === "object" && isMemoryId(f.id) && typeof f.text === "string")
    .map((f) => ({ id: f.id, text: plainLine(f.text, FACT_MAX), topic: cleanTopic(f.topic), source: cleanSource(f.source), at: iso(f.at, now), ...(f.sure === true && { sure: true as const }) }))
    .filter((f) => f.text)
    .slice(-FACTS_MAX);
  const curious = (Array.isArray(r.curious) ? r.curious : []).filter((c): c is string => typeof c === "string").map((c) => plainLine(c, CURIOUS_LEN)).filter(Boolean).slice(0, CURIOUS_MAX);
  return {
    core: typeof r.core === "string" ? r.core.slice(0, CORE_MAX) : "",
    pages,
    facts,
    ...(curious.length && { curious }),
    ...(typeof r.distilledAt === "string" && !Number.isNaN(Date.parse(r.distilledAt)) && { distilledAt: new Date(r.distilledAt).toISOString() }),
    ...(typeof r.recent === "string" && r.recent.trim() && { recent: cleanRecent(r.recent) }),
  };
}

/* ── Looking things up ── */

/** Where a fact came from, as the model reads it: something worked out from their talks says it isn't confirmed. */
const sourceWords = (f: Fact) => (isSure(f) ? (f.source === "distiller" ? "confirmed" : f.source) : "worked out from talks, not confirmed");

const STOP = new Set("a an and are as at be by did do does for from had has have he her his i in is it its me my of on or our she that the their them they this to was we what when where which who why will with you your about tell know like".split(" "));
/** The words a search goes by: lower-cased, no accents or marks, the small words left out. */
export const words = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter((w) => w.length > 1 && !STOP.has(w));

export interface Hit {
  id: string;
  kind: "page" | "fact";
  title: string;
  line: string;
  score: number;
}

/**
 * The best matches for a query: titles and topics weigh most, then summaries and facts; pages' bodies only break ties.
 * The index answers first (titles and summaries), and the agent reads a whole page by its id when it needs it.
 */
export function search(m: Memory, query: string, max = 6): Hit[] {
  const q = [...new Set(words(query))];
  if (!q.length) return [];
  const score = (fields: [string, number][]) => {
    let s = 0;
    for (const [text, weight] of fields) {
      const w = new Set(words(text));
      for (const term of q) if (w.has(term) || [...w].some((x) => x.length > 4 && (x.startsWith(term) || term.startsWith(x)))) s += weight;
    }
    return s;
  };
  const hits: Hit[] = [
    ...m.pages.map((p) => ({ id: p.id, kind: "page" as const, title: p.title, line: `${p.title} (${p.topic}, ${p.source}, ${p.at.slice(0, 10)}): ${p.summary}`, score: score([[p.title, 3], [p.topic, 2], [p.summary, 1.5], [p.body, 0.25]]) })),
    ...m.facts.map((f) => ({ id: f.id, kind: "fact" as const, title: f.topic, line: `${f.text} (${f.topic}, ${sourceWords(f)}, ${f.at.slice(0, 10)})`, score: score([[f.topic, 2], [f.text, 1.5]]) })),
  ];
  return hits
    .filter((h) => h.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, max);
}

/** One page or fact in full, as plain text for the model; null when there is no such id. */
export function readOne(m: Memory, id: string): string | null {
  const p = m.pages.find((x) => x.id === id);
  if (p) return `${p.title} (topic ${p.topic}; from ${p.source}, ${p.at.slice(0, 10)})\n${p.summary}\n\n${p.body}`;
  const f = m.facts.find((x) => x.id === id);
  return f ? `${f.text} (topic ${f.topic}; from ${sourceWords(f)}, ${f.at.slice(0, 10)})` : null;
}

/* ── The store ── */

export type Saved<T> = { ok: true; value: T } | { ok: false; why: Refusal | "empty" | "full" | "missing" };

export interface MemoryStore {
  load(): Promise<Memory>;
  /** Keeps a fact Nikita confirmed. */
  addFact(text: string, topic: string, source: MemorySource, now: number): Promise<Saved<Fact>>;
  /** Adds a page, or replaces the one with the same title and topic. */
  putPage(page: { title: string; topic: string; summary: string; body: string; source: MemorySource }, now: number): Promise<Saved<KbPage>>;
  forget(id: string): Promise<boolean>;
  /** Nikita's word on a fact: right as it stands, or in his own words. */
  settleFact(id: string, text?: string): Promise<Saved<Fact>>;
  setCore(text: string): Promise<Saved<string>>;
  /**
   * The upkeep pass's bookkeeping (#1126): what to ask about next, when it last ran, and the last few days in a few
   * sentences (kept as it was when left out or when it trips the rules). Each question through the rules.
   */
  setCurious(curious: string[], distilledAt: string, recent?: string): Promise<void>;
  journal(turn: JournalTurn, now: number): Promise<boolean>;
  readJournal(now: number): Promise<JournalTurn[]>;
}

/** The same checks, wherever the memory lives. */
abstract class Checked implements MemoryStore {
  constructor(protected readonly skipTerms: readonly string[] = []) {}
  protected abstract read(): Promise<unknown>;
  protected abstract change<R>(fn: (cur: Memory) => { next: Memory | null; result: R }): Promise<R>;
  protected abstract readTurns(): Promise<unknown>;
  protected abstract changeTurns(fn: (cur: JournalTurn[]) => JournalTurn[]): Promise<void>;

  async load(): Promise<Memory> {
    return cleanMemory(await this.read());
  }

  async addFact(text: string, topic: string, source: MemorySource, now: number): Promise<Saved<Fact>> {
    const t = plainLine(text, FACT_MAX);
    if (!t) return { ok: false, why: "empty" };
    const why = memoryRefusal(`${t}\n${topic}`, this.skipTerms);
    if (why) return { ok: false, why };
    const fact: Fact = { id: newId("f"), text: t, topic: cleanTopic(topic), source, at: new Date(now).toISOString() };
    return this.change<Saved<Fact>>((raw) => {
      const cur = cleanMemory(raw);
      const same = cur.facts.find((f) => f.text.toLowerCase() === t.toLowerCase());
      if (same) return { next: null, result: { ok: true as const, value: same } };
      return { next: { ...cur, facts: [...cur.facts, fact].slice(-FACTS_MAX) }, result: { ok: true as const, value: fact } };
    });
  }

  async putPage(page: { title: string; topic: string; summary: string; body: string; source: MemorySource }, now: number): Promise<Saved<KbPage>> {
    const title = plainLine(page.title, TITLE_MAX);
    if (!title) return { ok: false, why: "empty" };
    const summary = plainLine(page.summary, SUMMARY_MAX);
    const body = page.body.replace(/\p{Cf}/gu, "").slice(0, BODY_MAX);
    const why = memoryRefusal(`${title}\n${page.topic}\n${summary}\n${body}`, this.skipTerms);
    if (why) return { ok: false, why };
    const topic = cleanTopic(page.topic);
    return this.change<Saved<KbPage>>((raw) => {
      const cur = cleanMemory(raw);
      const old = cur.pages.find((p) => p.title.toLowerCase() === title.toLowerCase() && p.topic === topic);
      const next: KbPage = { id: old?.id ?? newId("p"), topic, title, summary, body, source: page.source, at: new Date(now).toISOString() };
      if (!old && cur.pages.length >= PAGES_MAX) return { next: null, result: { ok: false as const, why: "full" as const } };
      return { next: { ...cur, pages: old ? cur.pages.map((p) => (p === old ? next : p)) : [...cur.pages, next] }, result: { ok: true as const, value: next } };
    });
  }

  async forget(id: string): Promise<boolean> {
    if (!isMemoryId(id)) return false;
    return this.change((raw) => {
      const cur = cleanMemory(raw);
      const facts = cur.facts.filter((f) => f.id !== id);
      const pages = cur.pages.filter((p) => p.id !== id);
      if (facts.length === cur.facts.length && pages.length === cur.pages.length) return { next: null, result: false };
      return { next: { ...cur, facts, pages }, result: true };
    });
  }

  async settleFact(id: string, text?: string): Promise<Saved<Fact>> {
    const t = text === undefined ? undefined : plainLine(text, FACT_MAX);
    if (t === "") return { ok: false, why: "empty" };
    const why = t ? memoryRefusal(t, this.skipTerms) : null;
    if (why) return { ok: false, why };
    return this.change<Saved<Fact>>((raw) => {
      const cur = cleanMemory(raw);
      const old = cur.facts.find((f) => f.id === id);
      if (!old) return { next: null, result: { ok: false as const, why: "missing" as const } };
      const fact: Fact = { ...old, ...(t && { text: t }), sure: true };
      return { next: { ...cur, facts: cur.facts.map((f) => (f === old ? fact : f)) }, result: { ok: true as const, value: fact } };
    });
  }

  async setCore(text: string): Promise<Saved<string>> {
    const core = text.replace(/\r\n?/g, "\n").replace(/[^\P{Cc}\n]/gu, "").replace(/\p{Cf}/gu, "").trim().slice(0, CORE_MAX);
    const why = core ? memoryRefusal(core, this.skipTerms) : null;
    if (why) return { ok: false, why };
    return this.change<Saved<string>>((raw) => ({ next: { ...cleanMemory(raw), core }, result: { ok: true as const, value: core } }));
  }

  async setCurious(curious: string[], distilledAt: string, recent?: string): Promise<void> {
    const kept = curious.map((c) => plainLine(c, CURIOUS_LEN)).filter((c) => c && !memoryRefusal(c, this.skipTerms)).slice(0, CURIOUS_MAX);
    const lately = recent === undefined ? "" : cleanRecent(recent);
    const fresh = lately && !memoryRefusal(lately, this.skipTerms) ? lately : "";
    await this.change((raw) => {
      const cur = cleanMemory(raw);
      const { curious: _c, ...rest } = cur;
      return { next: { ...rest, ...(kept.length && { curious: kept }), distilledAt, ...(fresh && { recent: fresh }) }, result: null };
    });
  }

  /** One turn into the journal, trimmed; a turn that trips the rules is left out whole (false). */
  async journal(turn: JournalTurn, now: number): Promise<boolean> {
    const q = plainLine(turn.q, JOURNAL_Q);
    const a = plainLine(turn.a, JOURNAL_A);
    if (!q || !a || memoryRefusal(`${q}\n${a}`, this.skipTerms)) return false;
    const from = now - JOURNAL_DAYS * 24 * 60 * 60_000;
    await this.changeTurns((cur) => [...cur.filter((t) => Date.parse(t.at) >= from), { at: new Date(now).toISOString(), via: turn.via, q, a }].slice(-JOURNAL_MAX));
    return true;
  }

  async readJournal(now: number): Promise<JournalTurn[]> {
    const from = now - JOURNAL_DAYS * 24 * 60 * 60_000;
    const raw = await this.readTurns();
    return (Array.isArray(raw) ? raw : []).filter((t): t is JournalTurn => !!t && typeof t === "object" && typeof (t as JournalTurn).q === "string" && typeof (t as JournalTurn).a === "string" && Date.parse((t as JournalTurn).at) >= from);
  }
}

/** The memory in the private blob store; every write checks the ETag, so two at once both land. */
export class BlobMemory extends Checked {
  constructor(
    private readonly blob: BlobBackend,
    skipTerms: readonly string[] = [],
  ) {
    super(skipTerms);
  }
  protected read() {
    return readJson<unknown>(this.blob, MEMORY_PATH, EMPTY_MEMORY);
  }
  protected change<R>(fn: (cur: Memory) => { next: Memory | null; result: R }) {
    return updateJson<unknown, R>(this.blob, MEMORY_PATH, EMPTY_MEMORY, (cur) => fn(cur as Memory));
  }
  protected readTurns() {
    return readJson<unknown>(this.blob, JOURNAL_PATH, []);
  }
  protected async changeTurns(fn: (cur: JournalTurn[]) => JournalTurn[]) {
    await updateJson<unknown, null>(this.blob, JOURNAL_PATH, [], (cur) => ({ next: fn(Array.isArray(cur) ? (cur as JournalTurn[]) : []), result: null }));
  }
}

/** In memory, for tests. */
export class MemoryMemory extends Checked {
  doc: unknown = EMPTY_MEMORY;
  turns: JournalTurn[] = [];
  protected async read() {
    return structuredClone(this.doc);
  }
  protected async change<R>(fn: (cur: Memory) => { next: Memory | null; result: R }) {
    const { next, result } = fn(cleanMemory(structuredClone(this.doc)));
    if (next) this.doc = next;
    return result;
  }
  protected async readTurns() {
    return structuredClone(this.turns);
  }
  protected async changeTurns(fn: (cur: JournalTurn[]) => JournalTurn[]) {
    this.turns = fn(structuredClone(this.turns));
  }
}

/** The notebook's index as it rides with the card: every page's title and id under its subject, newest pages first. */
export function notebookIndex(m: Memory, max = INDEX_MAX): string {
  const by = new Map<string, string[]>();
  for (const p of [...m.pages].sort((a, b) => b.at.localeCompare(a.at))) by.set(p.topic, [...(by.get(p.topic) ?? []), `${p.title} [${p.id}]`]);
  let out = "";
  for (const [topic, titles] of by) {
    const line = `${topic}: ${titles.join("; ")}`;
    if (out.length + line.length + 1 > max) break;
    out += `${out ? "\n" : ""}${line}`;
  }
  return out;
}

/** His goals as the card carries them: the goals pages' own words, newest first, cut to fit. */
export function goalsBlock(m: Memory, max = GOALS_MAX): string {
  return m.pages
    .filter((p) => p.topic === GOALS_TOPIC)
    .sort((a, b) => b.at.localeCompare(a.at))
    .map((p) => `${p.title}: ${(p.body.trim() || p.summary).replace(/\s*\n\s*/g, " / ")}`)
    .join("\n")
    .slice(0, max);
}

/**
 * What the agent always has loaded: the core card, the rules he gave Skippy (./notes.ts rulesBlock), his goals, the
 * last few days, the notebook's index (so a page is one memory_read away) and what Skippy would like to learn.
 */
export function coreBlock(m: Memory, rules = ""): string {
  const card = m.core.trim() || "(No core card yet. Learn what Nikita tells you, and look things up in memory when it matters.)";
  const goals = goalsBlock(m);
  const index = notebookIndex(m);
  const parts = [
    card,
    rules,
    goals && `His goals (your notebook's goals pages):\n${goals}`,
    m.recent && `The last few days, from your notebook (a summary, not his exact words):\n${m.recent}`,
    index && `Your notebook's pages by subject (memory_read with the id in brackets for a whole page):\n${index}`,
    m.curious?.length && `Things you'd like to learn about him (ask one only when it fits: small talk or a relaxed chat, never mid-task, on a quick lookup or more than once a conversation): ${m.curious.join(" | ")}`,
  ];
  return parts.filter(Boolean).join("\n");
}
