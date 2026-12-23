import { create } from "zustand";

/**
 * The Annex's record, browser side (#618): each pop-up's status and the races followed on Election night. Read from
 * GET /api/annex; written with POST in a Desk session, so archiving on one device archives everywhere. Signed out, a
 * change is kept on this device only (localStorage), and the server's record stands for everyone else.
 */

export type PopupId = "elections" | "jobs";
export type PopupStatus = "live" | "ended" | "archived" | "graduated";

export interface Popup {
  id: PopupId;
  name: string;
  line: string;
  /** Until when it is meant to run (a date), shown beside its status; empty for one that runs until it is shelved. */
  until: string;
  /** What shelving it pauses (#1079): its scheduled runs and the connections switched off, never deleted. */
  pauses: string;
}

/** The pop-ups, newest first. Each is a small module of its own: an api route, a page section and a feed. */
export const POPUPS: Popup[] = [
  { id: "jobs", name: "Job search", line: "Google Jobs through SerpApi, searched once a day and ranked against your profile; private to your passkey", until: "", pauses: "the daily SerpApi searches, the AI fit check and its 20-minute batch" },
  { id: "elections", name: "Election night", line: "Live 2026 midterm results: the Senate, governors, the House and ballot measures", until: "Nov 4, 2026", pauses: "civicAPI's results reads" },
];

/**
 * What a running pop-up has grown so far, from its own feed (#829): the Glasshouse draws one crystal per part in its
 * bed. Election night reports its called races by party; nothing here is made up, and a pop-up that reports nothing
 * shows as a sprout.
 */
export interface Growth {
  /** Each part's colour (hex) and how many: e.g. the races called for each party. */
  parts: { colour: string; n: number }[];
  /** How far along it is, 0 to 1 (races called of all races). */
  share: number;
  /** A few words for the bed's tag ("38 of 470 called"). */
  note: string;
}

/** An idea planted in the nursery bed (#1375): private, in the server's store only, until it is sent to the Foundry. */
export interface Idea {
  id: string;
  text: string;
  at: string;
  issue: number | null;
}
export const MAX_IDEAS = 7;
export const MAX_IDEA_CHARS = 280;

/** An idea's name for its jar: its first few words. */
export function ideaName(text: string, max = 34): string {
  const t = text.trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max);
  return `${cut.slice(0, cut.lastIndexOf(" ") > 12 ? cut.lastIndexOf(" ") : max).trimEnd()}…`;
}

const LOCAL = "ceo.annex.v1";

interface Local {
  status?: Partial<Record<PopupId, PopupStatus>>;
  follows?: Partial<Record<PopupId, number[]>>;
}

function readLocal(): Local {
  try {
    const raw = window.localStorage.getItem(LOCAL);
    const v = raw ? (JSON.parse(raw) as Local) : {};
    return v && typeof v === "object" ? v : {};
  } catch {
    return {};
  }
}

function writeLocal(patch: (l: Local) => Local): void {
  try {
    window.localStorage.setItem(LOCAL, JSON.stringify(patch(readLocal())));
  } catch {
    // Private mode or storage off: the change lasts for this visit.
  }
}

const STATUSES = new Set<PopupStatus>(["live", "ended", "archived", "graduated"]);
const ids = (v: unknown): number[] => (Array.isArray(v) ? v.filter((n): n is number => typeof n === "number" && Number.isInteger(n) && n > 0).slice(0, 200) : []);

interface AnnexStore {
  /** "idle" before the first answer; "ready" once the server answered; "local" when it couldn't (this device only). */
  load: "idle" | "ready" | "local";
  signedIn: boolean;
  status: Record<PopupId, PopupStatus>;
  follows: Record<PopupId, number[]>;
  /** The nursery's ideas, oldest first; empty while signed out. */
  ideas: Idea[];
  /** Plants, removes or marks an idea sent; null when it was kept, else what went wrong in words. */
  changeIdea: (idea: { add: string } | { remove: string } | { sent: string; issue: number }) => Promise<string | null>;
  /** Each running pop-up's growth, as its own section last reported it (this visit only). */
  growth: Partial<Record<PopupId, Growth>>;
  setGrowth: (id: PopupId, g: Growth) => void;
  refresh: () => Promise<void>;
  setStatus: (id: PopupId, status: PopupStatus) => Promise<void>;
  toggleFollow: (id: PopupId, race: number) => void;
}

async function post(body: unknown): Promise<{ popups?: Record<string, { status?: unknown }>; follows?: Record<string, unknown> } | null> {
  try {
    const res = await fetch("/api/annex", { method: "POST", headers: { "Content-Type": "application/json" }, credentials: "same-origin", body: JSON.stringify(body) });
    return res.ok && (res.headers.get("content-type") ?? "").includes("json") ? await res.json() : null;
  } catch {
    return null;
  }
}

const IDEA_ERROR: Record<string, string> = {
  "nursery-full": `The nursery holds ${MAX_IDEAS} ideas. Send one on or pull one first.`,
  "no-idea": "That idea is already gone.",
  "bad-idea": "Write a few words first.",
};

const readIdeas = (v: unknown): Idea[] =>
  Array.isArray(v)
    ? (v as Partial<Idea>[])
        .filter((i) => typeof i?.id === "string" && typeof i.text === "string" && !!i.text)
        .slice(0, MAX_IDEAS)
        .map((i) => ({ id: i.id!, text: i.text!, at: typeof i.at === "string" ? i.at : "", issue: typeof i.issue === "number" ? i.issue : null }))
    : [];

let followTimer: ReturnType<typeof setTimeout> | undefined;

export const useAnnex = create<AnnexStore>((set, get) => ({
  load: "idle",
  signedIn: false,
  status: { elections: "live", jobs: "live" },
  follows: { elections: [], jobs: [] },
  ideas: [],
  changeIdea: async (idea) => {
    try {
      const res = await fetch("/api/annex", { method: "POST", headers: { "Content-Type": "application/json" }, credentials: "same-origin", body: JSON.stringify({ idea }) });
      const body = (await res.json().catch(() => null)) as { ideas?: unknown; error?: string } | null;
      if (res.ok && body) {
        set({ ideas: readIdeas(body.ideas), signedIn: true });
        return null;
      }
      if (res.status === 401) {
        set({ signedIn: false, ideas: [] });
        return "Sign in with your passkey to keep ideas here.";
      }
      return IDEA_ERROR[body?.error ?? ""] ?? "That didn't save. Try again.";
    } catch {
      return "The server didn't answer. Try again.";
    }
  },
  growth: {},
  setGrowth: (id, g) => {
    const was = get().growth[id];
    if (was && JSON.stringify(was) === JSON.stringify(g)) return;
    set({ growth: { ...get().growth, [id]: g } });
  },
  refresh: async () => {
    const local = readLocal();
    let server: { popups?: Record<string, { status?: unknown }>; follows?: Record<string, unknown>; ideas?: unknown; signedIn?: boolean } | null = null;
    try {
      const res = await fetch("/api/annex", { headers: { Accept: "application/json" }, credentials: "same-origin" });
      if (res.ok && (res.headers.get("content-type") ?? "").includes("json")) server = await res.json();
    } catch {
      server = null;
    }
    const signedIn = server?.signedIn === true;
    const status = { ...get().status };
    for (const p of POPUPS) {
      const s = server?.popups?.[p.id]?.status;
      // Signed in, the shared record is the truth; signed out, this device's own choice wins over it.
      const mine = signedIn ? undefined : local.status?.[p.id];
      status[p.id] = mine && STATUSES.has(mine) ? mine : STATUSES.has(s as PopupStatus) ? (s as PopupStatus) : status[p.id];
    }
    const follows = { ...get().follows };
    for (const p of POPUPS) follows[p.id] = signedIn ? ids(server?.follows?.[p.id]) : ids(local.follows?.[p.id]);
    set({ load: server ? "ready" : "local", signedIn, status, follows, ideas: signedIn ? readIdeas(server?.ideas) : [] });
  },
  setStatus: async (id, status) => {
    set({ status: { ...get().status, [id]: status } });
    if (get().signedIn) {
      const back = await post({ popup: id, status });
      if (back) return;
    }
    writeLocal((l) => ({ ...l, status: { ...l.status, [id]: status } }));
  },
  toggleFollow: (id, race) => {
    const now = get().follows[id];
    const next = now.includes(race) ? now.filter((n) => n !== race) : [race, ...now].slice(0, 200);
    set({ follows: { ...get().follows, [id]: next } });
    writeLocal((l) => ({ ...l, follows: { ...l.follows, [id]: next } }));
    if (get().signedIn) {
      clearTimeout(followTimer);
      followTimer = setTimeout(() => void post({ popup: id, follows: get().follows[id] }), 600);
    }
  },
}));
