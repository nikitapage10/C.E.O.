import { useEffect } from "react";
import { create } from "zustand";
import { mergeItem, mergeItems, readItems, type Items } from "../../../api/_home/shape.ts";
import { useDeskAuth } from "@ceo/engine/web/signin.ts";

/**
 * Home's own items, browser side (#1360): read and saved behind the passkey (/api/home), so the phone and the PC agree.
 * A change shows at once and is saved a moment later, several quick taps in one go. Where the Desk has no sign-in at
 * all (a local preview) they stay in this browser. Signed out nothing is shown, and it is forgotten.
 */

const PATH = "/api/home";
const LOCAL = "ceo-home-items";
const SAVE_MS = 500;

export type HomeStatus = "idle" | "signed-out" | "live" | "local" | "failed";
type Value = Record<string, unknown> | null;

interface HomeStore {
  status: HomeStatus;
  items: Items;
  /** A save is owed, or didn't go through and will be tried again. */
  unsaved: boolean;
  refresh: () => Promise<void>;
  /** Changes some items; null takes one away. */
  put: (changes: Record<string, Value>) => void;
}

const isJson = (res: Response) => (res.headers.get("content-type") ?? "").includes("json");

export const useHomeItems = create<HomeStore>((set, get) => {
  let owed: Items = {};
  let timer = 0;
  let sending = false;
  const readLocal = (): Items => {
    try {
      return readItems(JSON.parse(localStorage.getItem(LOCAL) ?? "{}"), Date.now());
    } catch {
      return {};
    }
  };
  const lost = () => {
    owed = {};
    useDeskAuth.getState().lost();
    set({ status: "signed-out", items: {}, unsaved: false });
  };
  const soon = (ms: number) => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => void send(), ms);
  };
  /** Sends what is owed. What fails is owed again, and tried again. */
  const send = async (last = false) => {
    if (sending || !Object.keys(owed).length || get().status !== "live") return;
    const batch = owed;
    owed = {};
    sending = true;
    let ok = false;
    try {
      const res = await fetch(PATH, { method: "POST", credentials: "same-origin", cache: "no-store", keepalive: last, headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify({ items: batch }) });
      if (res.status === 401) return lost();
      const got = res.ok && isJson(res) ? ((await res.json().catch(() => null)) as { items?: unknown } | null) : null;
      if (got?.items) {
        ok = true;
        // Taps made while it was on its way are newer than the answer.
        set({ items: mergeItems(readItems(got.items, Date.now()), owed, Date.now()) ?? get().items });
      }
    } catch {
      /* tried again below */
    } finally {
      sending = false;
    }
    if (!ok) owed = mergeItems(batch, owed, Date.now()) ?? owed;
    const more = Object.keys(owed).length > 0;
    set({ unsaved: more });
    if (more) soon(ok ? SAVE_MS : 8000);
  };
  // Leaving, or closing the page: what is owed goes at once.
  if (typeof document !== "undefined") {
    document.addEventListener("visibilitychange", () => document.visibilityState === "hidden" && void send(true));
    window.addEventListener("pagehide", () => void send(true));
  }

  return {
    status: "idle",
    items: {},
    unsaved: false,
    refresh: async () => {
      const auth = useDeskAuth.getState().auth.status;
      if (auth === "checking") return;
      if (auth === "off") return set({ status: "local", items: readLocal() });
      if (auth !== "in") return set({ status: "signed-out", items: {} });
      try {
        const res = await fetch(PATH, { credentials: "same-origin", cache: "no-store", headers: { Accept: "application/json" } });
        if (res.status === 401) return lost();
        // No endpoint here (a preview): kept in this browser.
        if (res.status === 404 || res.status === 503 || (res.ok && !isJson(res))) return set({ status: "local", items: readLocal() });
        const got = res.ok ? ((await res.json().catch(() => null)) as { items?: unknown } | null) : null;
        if (!got?.items) return set((s) => ({ status: s.status === "live" ? "live" : "failed" }));
        const now = Date.now();
        set({ status: "live", items: mergeItems(readItems(got.items, now), owed, now) ?? {} });
      } catch {
        set((s) => ({ status: s.status === "live" ? "live" : "failed" }));
      }
    },
    put: (changes) => {
      const at = Date.now();
      const items = { ...get().items };
      for (const [k, v] of Object.entries(changes)) {
        // Always newer than the copy it changes, even when another device's clock is ahead.
        const next = { v, at: Math.max(at, (items[k]?.at ?? 0) + 1) };
        items[k] = mergeItem(k, items[k], next);
        owed[k] = mergeItem(k, owed[k], next);
      }
      set({ items });
      if (get().status === "live") {
        set({ unsaved: true });
        return soon(SAVE_MS);
      }
      owed = {};
      try {
        if (get().status === "local") localStorage.setItem(LOCAL, JSON.stringify(items));
      } catch {
        /* private window: kept for this visit only */
      }
    },
  };
});

export const put = (key: string, v: Value) => useHomeItems.getState().put({ [key]: v });
export const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/** Reads the items on opening, on signing in or out, and whenever the page comes back into view. */
export function useHomeSync() {
  const auth = useDeskAuth((s) => s.auth.status);
  useEffect(() => {
    const read = () => void useHomeItems.getState().refresh();
    read();
    const seen = () => document.visibilityState === "visible" && read();
    document.addEventListener("visibilitychange", seen);
    return () => document.removeEventListener("visibilitychange", seen);
  }, [auth]);
}
