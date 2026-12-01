import type { DocId, Pick, Scene, Script, Take, WriterDoc } from "../../../api/_studio/script.ts";

/**
 * The Writer's Desk's data on the page (#1297): each chapter's takes with Nikita's picks, locks, rewrite asks and
 * notes, and the Director's three files. Read with POST { action: "writers" } (a passkey session); each mark answers
 * with the script as kept, so the page shows exactly what the server holds. Pure but for the fetches.
 */

export type { DocId, Pick, Scene, Script, Take, WriterDoc };

export interface WritersView {
  scripts: Script[];
  docs: WriterDoc[];
}

export type WritersLoad = { state: "ready"; view: WritersView } | { state: "out" } | { state: "down" };

export type WriterMark =
  | { action: "script-pick"; episode: string; key: string; n: number | null }
  | { action: "script-lock"; episode: string; key: string; on: boolean }
  | { action: "script-revise"; episode: string; key: string; on: boolean; text?: string }
  | { action: "script-note"; episode: string; key: string; text: string }
  | { action: "script-off"; episode: string; off: number[] };

const post = (body: unknown) => fetch("/api/studio-desk", { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, credentials: "same-origin", cache: "no-store", body: JSON.stringify(body) });

export async function loadWriters(): Promise<WritersLoad> {
  try {
    const res = await post({ action: "writers" });
    if (res.status === 401 || res.status === 403) return { state: "out" };
    if (!res.ok) return { state: "down" };
    const got = (await res.json()) as Partial<WritersView>;
    return { state: "ready", view: { scripts: got.scripts ?? [], docs: got.docs ?? [] } };
  } catch {
    return { state: "down" };
  }
}

const WHY: Record<string, string> = {
  locked: "That line is locked. Unlock it to change the pick.",
  "not-there": "That didn't fit this round of takes. The page reloads it.",
  gone: "That chapter's takes aren't on the desk any more.",
};

/** One mark: the script as the server now keeps it, or a line on why not. */
export async function mark(body: WriterMark): Promise<{ script: Script } | { why: string }> {
  try {
    const res = await post(body);
    if (res.status === 401) return { why: "Sign in again to do that." };
    const got = (await res.json().catch(() => ({}))) as { script?: Script; error?: string };
    if (res.ok && got.script) return { script: got.script };
    return { why: (got.error && WHY[got.error]) || "The desk didn't take that. Try again in a moment." };
  } catch {
    return { why: "The desk is out of reach right now." };
  }
}

/** A scene's row key, as the server keeps it. */
export const sceneKey = (s: Scene) => `scene:${s.label}`;

/** A scene's choices: its A/B/C options, or its one staging. */
export const sceneOptions = (s: Scene) => s.options ?? [s.text];

/** A pick's tag on the page: "T2", "B", or an old page's "X1". */
export function pickTag(key: string, p: Pick): string {
  if (typeof p.n !== "number") return p.n;
  return key.startsWith("scene:") ? String.fromCharCode(64 + p.n) : `T${p.n}`;
}

/** Whether the pick's words differ from what that take says now (a newer round rewrote it, his words stay). */
export function pickDrifted(s: Script, key: string): boolean {
  const p = s.picks[key];
  if (!p || typeof p.n !== "number") return !!p;
  if (key.startsWith("scene:")) {
    const sc = s.scenes.find((x) => sceneKey(x) === key);
    return !sc || sceneOptions(sc)[p.n - 1] !== p.text;
  }
  const i = s.beats.indexOf(key);
  return s.takes.find((t) => t.n === p.n)?.lines[i] !== p.text;
}

/** The rows in reading order: each beat with the scenes that play before it, then the scenes after the last line. */
export type Row = { kind: "beat"; key: string; i: number } | { kind: "scene"; key: string; scene: Scene };
export function rowsOf(s: Script): Row[] {
  const out: Row[] = [];
  s.beats.forEach((b, i) => {
    for (const sc of s.scenes.filter((x) => x.before === i)) out.push({ kind: "scene", key: sceneKey(sc), scene: sc });
    out.push({ kind: "beat", key: b, i });
  });
  for (const sc of s.scenes.filter((x) => x.before >= s.beats.length)) out.push({ kind: "scene", key: sceneKey(sc), scene: sc });
  return out;
}

/** How many beats are picked, and how many there are. */
export const pickedOf = (s: Script) => ({ picked: s.beats.filter((b) => s.picks[b]).length, of: s.beats.length });

/** A line split into its parts: an "Option X." heading with on-screen business, or a radio loop, then the narration. */
export function lineParts(text: string): { head?: string; screen?: string; radio?: string; narr: string } {
  const opt = /^(Option [A-Z][^.]*\.)\s*\[([^\]]+)\]\s*([\s\S]*)$/.exec(text);
  if (opt) return { head: opt[1]!, screen: opt[2]!, narr: opt[3]! };
  const radio = /^Radio: ([\s\S]*?) Narrator: ([\s\S]*)$/.exec(text);
  if (radio) return { radio: radio[1]!, narr: radio[2]! };
  return { narr: text };
}

/** Words in the mix, and about how long Skippy takes to read them (the show's pace, about 150 a minute). */
export function mixLength(s: Script): { words: number; secs: number } {
  const words = s.beats
    .map((b) => s.picks[b]?.text ?? "")
    .map((t) => lineParts(t).narr)
    .join(" ")
    .split(/\s+/)
    .filter(Boolean).length;
  return { words, secs: Math.round((words / 150) * 60) };
}

/* ── The Director's files, as markdown ── */

export type Inline = { t: "text" | "b" | "i" | "code"; s: string } | { t: "a"; s: string; href: string };
export type Block =
  | { t: "h"; level: number; text: Inline[] }
  | { t: "p"; text: Inline[] }
  | { t: "ul" | "ol"; items: Inline[][] }
  | { t: "quote"; text: Inline[] }
  | { t: "table"; head: Inline[][]; rows: Inline[][][] }
  | { t: "code"; s: string }
  | { t: "hr" };
export interface DocSection {
  title: Inline[];
  level: number;
  blocks: Block[];
}

/** Inline markdown: **bold**, *italic*, `code`, and [links](https://…) (only http and https). */
export function inline(src: string): Inline[] {
  const out: Inline[] = [];
  const re = /(\*\*([^*]+)\*\*|\*([^*\s][^*]*)\*|`([^`]+)`|\[([^\]]+)\]\(([^)\s]+)\))/g;
  let at = 0;
  for (let m = re.exec(src); m; m = re.exec(src)) {
    if (m.index > at) out.push({ t: "text", s: src.slice(at, m.index) });
    if (m[2] !== undefined) out.push({ t: "b", s: m[2] });
    else if (m[3] !== undefined) out.push({ t: "i", s: m[3] });
    else if (m[4] !== undefined) out.push({ t: "code", s: m[4] });
    else if (/^https?:\/\//.test(m[6]!)) out.push({ t: "a", s: m[5]!, href: m[6]! });
    else out.push({ t: "text", s: m[5]! });
    at = m.index + m[0].length;
  }
  if (at < src.length) out.push({ t: "text", s: src.slice(at) });
  return out;
}

const cells = (line: string) =>
  line
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((c) => inline(c.trim()));

/** Markdown blocks: headings, paragraphs, lists, quotes, tables, fenced code and rules. Nothing is ever HTML. */
export function blocks(md: string): Block[] {
  const lines = md.replace(/\r\n?/g, "\n").split("\n");
  const out: Block[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i]!;
    if (!line.trim()) {
      i++;
      continue;
    }
    if (line.startsWith("```")) {
      const body: string[] = [];
      for (i++; i < lines.length && !lines[i]!.startsWith("```"); i++) body.push(lines[i]!);
      i++;
      out.push({ t: "code", s: body.join("\n") });
      continue;
    }
    const h = /^(#{1,6})\s+(.*)$/.exec(line);
    if (h) {
      out.push({ t: "h", level: h[1]!.length, text: inline(h[2]!.trim()) });
      i++;
      continue;
    }
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) {
      out.push({ t: "hr" });
      i++;
      continue;
    }
    if (line.trim().startsWith("|") && /^\s*\|?\s*:?-{2,}/.test(lines[i + 1] ?? "")) {
      const head = cells(line);
      const rows: Inline[][][] = [];
      for (i += 2; i < lines.length && lines[i]!.trim().startsWith("|"); i++) rows.push(cells(lines[i]!));
      out.push({ t: "table", head, rows });
      continue;
    }
    if (/^\s*>/.test(line)) {
      const body: string[] = [];
      for (; i < lines.length && /^\s*>/.test(lines[i]!); i++) body.push(lines[i]!.replace(/^\s*>\s?/, ""));
      out.push({ t: "quote", text: inline(body.join(" ")) });
      continue;
    }
    const li = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/.exec(line);
    if (li) {
      const ordered = /\d/.test(li[2]!);
      const items: string[] = [];
      while (i < lines.length) {
        const m = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/.exec(lines[i]!);
        if (m) {
          // A nested item reads as its own line, marked with a dash.
          items.push(m[1]!.length >= 2 ? `– ${m[3]!}` : m[3]!);
          i++;
        } else if (lines[i]!.trim() && /^\s{2,}/.test(lines[i]!) && items.length) {
          items[items.length - 1] += ` ${lines[i]!.trim()}`;
          i++;
        } else break;
      }
      out.push({ t: ordered ? "ol" : "ul", items: items.map(inline) });
      continue;
    }
    const para: string[] = [];
    for (; i < lines.length && lines[i]!.trim() && !/^(#{1,6}\s|```|\s*>|\s*([-*+]|\d+[.)])\s)/.test(lines[i]!) && !lines[i]!.trim().startsWith("|"); i++) para.push(lines[i]!.trim());
    if (!para.length) {
      para.push(line.trim());
      i++;
    }
    out.push({ t: "p", text: inline(para.join(" ")) });
  }
  return out;
}

/** A doc folded into sections at its second-level headings (the part before the first is the intro). */
export function sections(md: string): { title: Inline[] | null; intro: Block[]; parts: DocSection[] } {
  const all = blocks(md);
  const top = all[0]?.t === "h" && all[0].level === 1 ? all.shift() : undefined;
  const intro: Block[] = [];
  const parts: DocSection[] = [];
  for (const b of all) {
    if (b.t === "h" && b.level <= 2) parts.push({ title: b.text, level: b.level, blocks: [] });
    else if (parts.length) parts[parts.length - 1]!.blocks.push(b);
    else intro.push(b);
  }
  return { title: top && top.t === "h" ? top.text : null, intro, parts };
}

export const DOC_TABS: { id: DocId; t: string }[] = [
  { id: "rules", t: "Rulebook" },
  { id: "backlog", t: "Backlog" },
  { id: "schedule", t: "Schedule" },
];

/** A time as Mountain Time: "Mon 6:12 PM". */
export function when(at: number): string {
  return new Date(at).toLocaleString("en-US", { timeZone: "America/Denver", weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}
