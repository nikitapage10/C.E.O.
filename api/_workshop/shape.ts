/**
 * The Workshop's shapes (#1366), shared by the server (./workshop.ts) and the page (rooms/workshop/web): the one
 * printer, what it is doing, the filament, the things to print and the prints that were made. Pure: everything the
 * Bambu Lab account or the printer sends is read here, field by field, as untrusted data.
 *
 * Underscore folder: Vercel never serves it as a function.
 */

/* ── the printers ── */

export interface PrinterModel {
  id: string;
  name: string;
  /** What it can print, mm. */
  plate: { x: number; y: number; z: number };
  /** Drawn as a closed box, or as an open frame whose bed slides. */
  body: "closed" | "open";
}

/** Bambu Lab's printers and their print sizes (all3dp.com's comparison, December 2026; X1 and P1P from the maker). */
export const PRINTERS: readonly PrinterModel[] = [
  { id: "p2s", name: "P2S", plate: { x: 256, y: 256, z: 256 }, body: "closed" },
  { id: "p1s", name: "P1S", plate: { x: 256, y: 256, z: 256 }, body: "closed" },
  { id: "p1p", name: "P1P", plate: { x: 256, y: 256, z: 256 }, body: "closed" },
  { id: "x1c", name: "X1 Carbon", plate: { x: 256, y: 256, z: 256 }, body: "closed" },
  { id: "x1e", name: "X1E", plate: { x: 256, y: 256, z: 256 }, body: "closed" },
  { id: "x2d", name: "X2D", plate: { x: 256, y: 256, z: 260 }, body: "closed" },
  { id: "p3c", name: "P3C", plate: { x: 256, y: 256, z: 260 }, body: "closed" },
  { id: "h2s", name: "H2S", plate: { x: 340, y: 320, z: 340 }, body: "closed" },
  { id: "h2d", name: "H2D", plate: { x: 350, y: 320, z: 325 }, body: "closed" },
  { id: "h2c", name: "H2C", plate: { x: 330, y: 320, z: 325 }, body: "closed" },
  { id: "h3c", name: "H3C", plate: { x: 330, y: 320, z: 325 }, body: "closed" },
  { id: "a1", name: "A1", plate: { x: 256, y: 256, z: 256 }, body: "open" },
  { id: "a1mini", name: "A1 mini", plate: { x: 180, y: 180, z: 180 }, body: "open" },
  { id: "a2l", name: "A2L", plate: { x: 330, y: 320, z: 325 }, body: "open" },
];
export const printerNamed = (id: string | null | undefined): PrinterModel | null => PRINTERS.find((p) => p.id === id) ?? null;

const squash = (s: string) => s.toLowerCase().replace(/bambu\s*lab/g, "").replace(/[^a-z0-9]/g, "");
/** The printer an account's product name means ("Bambu Lab A1 mini", "X1 Carbon", "N1"), or null. */
export function printerFrom(product: string): PrinterModel | null {
  const s = squash(product);
  const alias: Record<string, string> = { x1: "x1c", x1carbon: "x1c", blp001: "x1c", blp002: "x1c", c11: "p1p", c12: "p1s", c13: "x1e", n1: "a1mini", n2s: "a1", h2dpro: "h2d" };
  return printerNamed(alias[s]) ?? PRINTERS.find((p) => squash(p.name) === s) ?? null;
}

/* ── what the printer is doing ── */

/** "on" means it is switched on and nothing more is known. */
export type LiveState = "offline" | "on" | "idle" | "preparing" | "printing" | "paused" | "finished" | "failed";
export const isBusy = (s: LiveState) => s === "preparing" || s === "printing" || s === "paused";

export interface Tray {
  /** "A1": the feeder and its slot; "Side" for the spool on the holder. */
  slot: string;
  type: string;
  color: string;
  /** Percent left, or null when the spool has no tag to say. */
  left: number | null;
  /** The one feeding the nozzle. */
  now: boolean;
}

export interface Live {
  name: string;
  model: string | null;
  product: string;
  state: LiveState;
  title: string;
  /** 0 to 100, as the printer says it; null when it hasn't. */
  percent: number | null;
  startedAt: number | null;
  /** When it should be done, from the printer's own time left. */
  endsAt: number | null;
  layer: number | null;
  layers: number | null;
  nozzle: number | null;
  bed: number | null;
  trays: Tray[];
  /** When the account last said any of this. */
  at: number;
  /** When the printer itself last answered with its layers, heat and spools. */
  deepAt: number | null;
}

/* ── prints, filament, jobs ── */

export type PrintResult = "done" | "failed" | "running" | "unknown";
export interface Print {
  id: string;
  title: string;
  result: PrintResult;
  startedAt: number;
  endedAt: number | null;
  /** The slicer's estimates. */
  grams: number | null;
  seconds: number | null;
  colors: string[];
  type: string;
  cover: boolean;
}

export interface Spool {
  id: string;
  /** From the Bambu Lab filament library, or typed here. */
  from: "account" | "hand";
  brand: string;
  type: string;
  name: string;
  color: string;
  /** Grams left and grams new. */
  left: number;
  full: number;
  /** In the printer's feeder now. */
  loaded: boolean;
}
export const spoolLow = (s: Pick<Spool, "left" | "full">) => s.left < Math.min(150, s.full * 0.2);

export const STAGES = ["idea", "model", "sliced", "printed"] as const;
export type JobStage = (typeof STAGES)[number];
export interface Job {
  id: string;
  title: string;
  stage: JobStage;
  link: string;
  note: string;
  grams: number | null;
  picture: boolean;
  addedAt: number;
  /** When it last changed stage. */
  movedAt: number;
}

export type AccountState = "none" | "ok" | "failing" | "expired";
export interface Bench {
  v: 1;
  /** The printer picked by hand, for before the account says. Nikita has a P2S (2026-12-23), so it starts there. */
  printer: string | null;
  account: { state: AccountState; checkedAt: number | null; okAt: number | null };
  live: Live | null;
  prints: Print[];
  /** The account's filament library, and his own additions. */
  library: Spool[];
  spools: Spool[];
  jobs: Job[];
  /** When the slower lists (prints and filament) were last read. */
  listsAt: number | null;
  /** What the phone still has to be told about the printer. */
  tell: "paused" | "finished" | "failed" | null;
}
export const emptyBench = (): Bench => ({ v: 1, printer: "p2s", account: { state: "none", checkedAt: null, okAt: null }, live: null, prints: [], library: [], spools: [], jobs: [], listsAt: null, tell: null });

/** What the page gets. */
export interface BenchView {
  printer: string | null;
  /** Who said which printer it is. */
  printerFrom: "account" | "hand" | null;
  account: Bench["account"];
  live: Live | null;
  prints: Print[];
  spools: Spool[];
  jobs: Job[];
  /** A read of the account is under way: look again in a few seconds. */
  reading: boolean;
}
export function viewOf(b: Bench, reading = false): BenchView {
  const said = b.live?.model ?? null;
  return { printer: said ?? b.printer, printerFrom: said ? "account" : b.printer ? "hand" : null, account: b.account, live: b.account.state === "none" ? null : b.live, prints: b.prints, spools: [...b.library, ...b.spools], jobs: b.jobs, reading };
}

/* ── reading what was sent ── */

type Raw = Record<string, unknown>;
const isObj = (v: unknown): v is Raw => !!v && typeof v === "object" && !Array.isArray(v);
export const listOf = (v: unknown): Raw[] => (Array.isArray(v) ? v.filter(isObj) : []);
/** Plain words only: no control characters, no markup brackets, one line. */
// eslint-disable-next-line no-control-regex
export const words = (v: unknown, max = 80): string => (typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, max) : "");
export function num(v: unknown, lo: number, hi: number): number | null {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() ? Number(v) : NaN;
  return Number.isFinite(n) && n >= lo && n <= hi ? n : null;
}
export function colorOf(v: unknown): string {
  const m = typeof v === "string" ? /^#?([0-9a-f]{6})(?:[0-9a-f]{2})?$/i.exec(v.trim()) : null;
  return m ? `#${m[1]!.toLowerCase()}` : "#8a8f98";
}
const when = (v: unknown): number | null => {
  const t = typeof v === "number" ? (v < 1e11 ? v * 1000 : v) : typeof v === "string" && v ? Date.parse(v) : NaN;
  return Number.isFinite(t) && t > Date.UTC(2020, 0) && t < Date.UTC(2100, 0) ? t : null;
};
const idOf = (v: unknown) => (typeof v === "string" || typeof v === "number" ? String(v).replace(/[^A-Za-z0-9_-]/g, "").slice(0, 40) : "");

const STATES: Record<string, LiveState> = { IDLE: "idle", INIT: "idle", PREPARE: "preparing", SLICING: "preparing", RUNNING: "printing", ACTIVE: "printing", PAUSE: "paused", PAUSED: "paused", FINISH: "finished", SUCCESS: "finished", FAILED: "failed", FAIL: "failed" };
export const stateOf = (v: unknown): LiveState => STATES[String(v ?? "").toUpperCase()] ?? "on";

/** A finished file's name without its endings. */
const titleOf = (v: unknown) => words(v, 90).replace(/(\.gcode)?\.(3mf|gcode|stl)$/i, "");

export interface Device {
  serial: string;
  name: string;
  product: string;
  online: boolean;
  status: string;
}
export const readDevices = (raw: unknown): Device[] =>
  listOf(isObj(raw) ? raw.devices : null)
    .map((d) => ({ serial: idOf(d.dev_id), name: words(d.name ?? d.dev_name, 40), product: words(d.dev_product_name ?? d.dev_model_name, 40), online: d.online === true || d.dev_online === true, status: words(d.print_status, 20) }))
    .filter((d) => d.serial)
    .slice(0, 8);

/** The account's own words on one printer, over what was known. A new job drops the last one's layers and times. */
export function liveFrom(d: Device, status: unknown, before: Live | null, now: number): Live {
  const s = listOf(isObj(status) ? status.devices : null).find((x) => idOf(x.dev_id) === d.serial) ?? {};
  const state: LiveState = !d.online ? "offline" : stateOf(d.status || s.task_status);
  const title = titleOf(s.task_name) || (before && isBusy(state) ? before.title : "");
  const same = before && before.title === title && isBusy(before.state) === isBusy(state) ? before : null;
  const startedAt = when(s.start_time) ?? same?.startedAt ?? null;
  const total = num(s.prediction, 1, 60 * 86_400);
  const percent = num(s.progress, 0, 100) ?? same?.percent ?? null;
  const live = isBusy(state);
  return {
    name: d.name || d.product || "The printer",
    model: printerFrom(d.product)?.id ?? null,
    product: d.product,
    state,
    title: live || state === "finished" || state === "failed" ? title : "",
    percent: live ? percent : state === "finished" ? 100 : null,
    startedAt: live ? startedAt : null,
    endsAt: live ? (same?.endsAt ?? (startedAt && total ? startedAt + total * 1000 : null)) : null,
    layer: live ? (same?.layer ?? null) : null,
    layers: live ? (same?.layers ?? null) : null,
    nozzle: d.online ? (before?.nozzle ?? null) : null,
    bed: d.online ? (before?.bed ?? null) : null,
    trays: before?.trays ?? [],
    at: now,
    deepAt: before?.deepAt ?? null,
  };
}

const feeder = (n: number) => (n >= 128 ? `HT${n - 127}` : String.fromCharCode(65 + Math.min(n, 25)));
/** The printer's full report over its message line: its own word wins. */
export function liveWith(live: Live, report: unknown, now: number): Live {
  const p = isObj(report) && isObj(report.print) ? report.print : null;
  if (!p) return live;
  const state = p.gcode_state ? stateOf(p.gcode_state) : live.state;
  const busy = isBusy(state);
  const left = num(p.mc_remaining_time, 0, 60 * 24 * 60);
  const ams = isObj(p.ams) ? p.ams : null;
  const at = ams ? String(ams.tray_now ?? "") : "";
  const trays: Tray[] = [];
  listOf(ams?.ams).slice(0, 12).forEach((a, i) => {
    const unit = num(a.id, 0, 255) ?? i;
    listOf(a.tray).slice(0, 9).forEach((t, j) => {
      const type = words(t.tray_type, 16);
      if (!type) return;
      const slot = num(t.id, 0, 255) ?? j, r = num(t.remain, 0, 100);
      const tagged = typeof t.tray_uuid === "string" && /[1-9a-f]/i.test(t.tray_uuid);
      trays.push({ slot: `${feeder(unit)}${unit >= 128 ? "" : slot + 1}`, type, color: colorOf(t.tray_color), left: tagged ? r : null, now: at === String(unit >= 128 ? unit : unit * 4 + slot) });
    });
  });
  const side = isObj(p.vt_tray) ? p.vt_tray : null;
  if (side && words(side.tray_type)) trays.push({ slot: "Side", type: words(side.tray_type, 16), color: colorOf(side.tray_color), left: null, now: at === "254" });
  const heat = (v: unknown) => { const n = num(v, 0, 400); return n === null ? null : Math.round(n); };
  const layers = num(p.total_layer_num, 1, 100_000);
  return {
    ...live,
    state,
    title: busy || state === "finished" || state === "failed" ? titleOf(p.subtask_name) || live.title : "",
    percent: busy ? (num(p.mc_percent, 0, 100) ?? live.percent) : state === "finished" ? 100 : null,
    startedAt: busy ? (when(num(p.gcode_start_time, 1, 1e11)) ?? live.startedAt) : null,
    endsAt: busy ? (left ? now + left * 60_000 : live.endsAt) : null,
    layer: busy && layers ? num(p.layer_num, 0, 100_000) : null,
    layers: busy ? layers : null,
    nozzle: heat(p.nozzle_temper) ?? live.nozzle,
    bed: heat(p.bed_temper) ?? live.bed,
    trays: ams || side ? trays : live.trays,
    at: now,
    deepAt: now,
  };
}

/** The account's print list, newest first. `status` 2 is finished and 3 stopped or failed; the rest isn't documented. */
export function readPrints(raw: unknown): (Print & { coverUrl: string })[] {
  const out: (Print & { coverUrl: string })[] = [];
  for (const t of listOf(isObj(raw) ? raw.hits : null).slice(0, 200)) {
    const id = idOf(t.id), startedAt = when(t.startTime);
    if (!id || !startedAt) continue;
    const parts = listOf(t.amsDetailMapping);
    const result: PrintResult = t.status === 2 ? "done" : t.status === 3 ? "failed" : "unknown";
    const ended = when(t.endTime);
    const coverUrl = typeof t.cover === "string" && coverOk(t.cover) ? t.cover : "";
    out.push({
      id,
      title: titleOf(t.designTitle) || titleOf(t.title) || "Untitled",
      result,
      startedAt,
      endedAt: result !== "unknown" && ended && ended >= startedAt ? ended : null,
      grams: num(t.weight, 0.01, 20_000),
      seconds: num(t.costTime, 1, 60 * 86_400),
      colors: [...new Set(parts.map((p) => colorOf(p.targetColor || p.sourceColor)))].slice(0, 6),
      type: words(parts[0]?.filamentType, 16),
      cover: Boolean(coverUrl),
      coverUrl,
    });
  }
  return out.sort((a, b) => b.startedAt - a.startedAt);
}

/** Pictures come only from where Bambu Lab keeps them. */
export function coverOk(url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === "https:" && !u.port && !u.username && /(^|\.)(bambulab\.com|bblmw\.com)$|^(bbl|or-cloud|public-cdn|makerworld)[a-z0-9.-]*\.(amazonaws|aliyuncs)\.com$/.test(u.hostname);
  } catch {
    return false;
  }
}

/** The newest print is the one on the plate while the printer is busy. */
export function withRunning(prints: readonly Print[], live: Live | null): Print[] {
  return prints.map((p, i) => (i === 0 && p.result === "unknown" && live && isBusy(live.state) ? { ...p, result: "running", endedAt: null } : p));
}

export const readLibrary = (raw: unknown): Spool[] =>
  listOf(isObj(raw) ? raw.hits : null)
    .slice(0, 200)
    .flatMap((s): Spool[] => {
      const id = idOf(s.id), full = num(s.totalNetWeight, 1, 20_000);
      if (!id || !full) return [];
      return [{ id: `a${id}`, from: "account", brand: words(s.filamentVendor, 30), type: words(s.filamentType, 16) || "Filament", name: words(s.filamentName, 40), color: colorOf(s.color), left: Math.min(full, num(s.netWeight, 0, 20_000) ?? 0), full, loaded: s.inPrinter === true }];
    });

/* ── his own edits ── */

export const JOBS_MAX = 200;
export const SPOOLS_MAX = 100;
export const ROW_ID = /^[jm][0-9a-f]{12}$/;

const link = (v: unknown): string => {
  if (typeof v !== "string" || !v.trim()) return "";
  try {
    const u = new URL(v.trim());
    return (u.protocol === "https:" || u.protocol === "http:") && !u.username && u.href.length <= 500 ? u.href : "";
  } catch {
    return "";
  }
};

/** The fields of a job that were sent and are good; null when one is no good. */
export function readJob(v: unknown): Partial<Pick<Job, "title" | "stage" | "link" | "note" | "grams">> | null {
  if (!isObj(v)) return null;
  const out: Partial<Job> = {};
  if ("title" in v) {
    out.title = words(v.title, 90);
    if (!out.title) return null;
  }
  if ("stage" in v) {
    if (!STAGES.includes(v.stage as JobStage)) return null;
    out.stage = v.stage as JobStage;
  }
  if ("link" in v) {
    out.link = link(v.link);
    if (!out.link && typeof v.link === "string" && v.link.trim()) return null;
  }
  if ("note" in v) out.note = words(v.note, 300);
  if ("grams" in v) out.grams = v.grams === null || v.grams === "" ? null : num(v.grams, 0.1, 20_000);
  return out;
}

export function readSpool(v: unknown): Omit<Spool, "id" | "from" | "loaded"> | null {
  if (!isObj(v)) return null;
  const full = num(v.full, 10, 20_000), left = num(v.left, 0, 20_000), type = words(v.type, 16);
  if (!full || left === null || !type) return null;
  return { brand: words(v.brand, 30), type, name: words(v.name, 40), color: colorOf(v.color), full: Math.round(full), left: Math.round(Math.min(full, left)) };
}

/* ── words ── */

export function lengthText(ms: number): string {
  const m = Math.max(1, Math.round(ms / 60_000));
  return m < 60 ? `${m} min` : m < 24 * 60 ? `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ""}` : `${Math.floor(m / 1440)} d ${Math.round((m % 1440) / 60)} h`;
}
