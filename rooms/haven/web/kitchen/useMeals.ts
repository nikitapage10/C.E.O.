import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useDeskAuth } from "@ceo/engine/web/signin.ts";
import { onWrote, touchesList, touchesMeals } from "@ceo/desk/skippy/wrote.ts";
import { onListCleared, onOrdered } from "../groceries.ts";
import { loadMeals, mealsAction, MEALS_NOTE, preview, viewOf, type MealEdit, type MealsAnswer, type MealsFile } from "../meals.ts";
import { mondayOf } from "./week.ts";

/**
 * The plan behind the kitchen: read once, changed at once. Every change shows on the page the moment it's made
 * (`preview`, the server's own rules) and goes to the server in order. The server's file takes over when the last one
 * is through. Skippy's changes are read again as they land.
 */

export interface Said {
  id: number;
  text: string;
  undo: boolean;
}

/** These aren't about one week, so they never carry a week ahead's date. */
const WHOLE = new Set(["undo", "stock", "this-week", "next-week", "plan-ahead", "order-in", "order-store"]);

export interface Meals {
  load: "idle" | "off" | "failed" | "ready";
  /** The file as stored, and as seen from the week shown. */
  file: MealsFile | null;
  view: MealsFile | null;
  /** The Monday of a week ahead that's shown, or null for this one. */
  at: string | null;
  show: (start: string | null) => void;
  edit: (edits: MealEdit | MealEdit[], say?: string | null, undo?: boolean) => void;
  /** The week's shopping onto the Kitchen list, after whatever is still on its way. */
  send: () => Promise<boolean>;
  said: Said | null;
  say: (text: string, undo?: boolean) => void;
  undo: () => void;
  seeded: (f: MealsFile) => void;
}

export function useMeals(onList: () => void): Meals {
  const [load, setLoad] = useState<Meals["load"]>("idle");
  const [file, setFile] = useState<MealsFile | null>(null);
  const [start, setStart] = useState<string | null>(null);
  const [said, setSaid] = useState<Said | null>(null);
  const now = useRef<MealsFile | null>(null);
  const line = useRef<Promise<unknown>>(Promise.resolve());
  const waiting = useRef(0);
  const nth = useRef(0);
  const list = useRef(onList);
  useEffect(() => {
    list.current = onList;
  }, [onList]);

  const put = useCallback((f: MealsFile | null) => {
    now.current = f;
    setFile(f);
  }, []);
  const say = useCallback((text: string, undo = false) => setSaid({ id: ++nth.current, text, undo }), []);
  useEffect(() => {
    if (!said) return;
    const t = window.setTimeout(() => setSaid((s) => (s?.id === said.id ? null : s)), said.undo ? 6500 : 4200);
    return () => window.clearTimeout(t);
  }, [said]);

  const read = useCallback(async () => {
    const l = await loadMeals();
    if (l.state === "ready") {
      // A change still on its way is newer than what was just read.
      if (!waiting.current) put(l.file);
      setLoad("ready");
    } else if (l.state === "out") useDeskAuth.getState().lost();
    else setLoad((was) => (was === "ready" ? was : l.state === "off" ? "off" : "failed"));
  }, [put]);

  /** One after another, so two quick drags land in the order they were made. */
  const queue = useCallback(
    (go: () => Promise<MealsAnswer>): Promise<MealsAnswer> => {
      waiting.current++;
      const job = line.current.then(go).then((r) => {
        waiting.current--;
        if (r.status === 401) useDeskAuth.getState().lost();
        if (!r.ok) {
          if (r.error !== "empty") say(MEALS_NOTE[r.error ?? "failed"] ?? MEALS_NOTE.failed!);
          void read();
        } else if (r.file && !waiting.current) put(r.file);
        return r;
      });
      line.current = job.catch(() => undefined);
      return job;
    },
    [put, read, say],
  );

  const edit = useCallback<Meals["edit"]>(
    (edits, words = null, undo = true) => {
      for (const e of Array.isArray(edits) ? edits : [edits]) {
        const f = now.current;
        if (!f) return;
        const week = start && f.ahead.some((w) => w.start === start) && !WHOLE.has(e.op) ? start : null;
        const x: MealEdit = week ? { ...e, week } : e;
        put(preview(f, x));
        void queue(() => mealsAction({ action: "edit", edit: x }));
      }
      if (words) say(words, undo);
    },
    [put, queue, say, start],
  );

  useEffect(() => void read(), [read]);

  // A tablet on the counter stays open for days: it comes back to a fresh plan, and rolls on to the new week by itself.
  const [monday, setMonday] = useState(() => mondayOf(new Date()));
  useEffect(() => {
    const look = () => {
      setMonday(mondayOf(new Date()));
      if (document.visibilityState === "visible" && !waiting.current) void read();
    };
    const t = window.setInterval(look, 300_000);
    document.addEventListener("visibilitychange", look);
    return () => {
      window.clearInterval(t);
      document.removeEventListener("visibilitychange", look);
    };
  }, [read]);
  const rolled = useRef("");
  useEffect(() => {
    if (load !== "ready" || !file || (file.week && file.week.start >= monday) || rolled.current === monday) return;
    rolled.current = monday;
    edit({ op: "this-week", start: monday });
  }, [load, file, monday, edit]);

  useEffect(
    () =>
      onWrote((w) => {
        if (touchesList(w)) list.current();
        if (!touchesMeals(w)) return;
        void line.current.then(read);
        const did = w.did.join(" ").trim();
        say(did ? `Skippy: ${did}` : "Skippy changed the plan");
      }),
    [read, say],
  );

  const at = file && start && file.ahead.some((w) => w.start === start) ? start : null;
  // The King Soopers drawer's Clear list: the week's shopping isn't out there any more, so the week is a draft again.
  useEffect(
    () =>
      onListCleared(() => {
        list.current();
        void queue(() => mealsAction({ action: "reopen", ...(at && { week: at }) }));
      }),
    [at, queue],
  );
  useEffect(
    () =>
      onOrdered(() => {
        list.current();
        void line.current.then(read);
      }),
    [read],
  );

  const send = useCallback(async () => {
    const r = await queue(() => mealsAction({ action: "confirm", ...(at && { week: at }) }));
    list.current();
    return r.ok;
  }, [at, queue]);

  const view = useMemo(() => (file ? viewOf(file, at) : null), [file, at]);
  return {
    load,
    file,
    view,
    at,
    show: setStart,
    edit,
    send,
    said,
    say,
    undo: () => {
      setSaid(null);
      edit({ op: "undo" });
    },
    seeded: (f) => {
      put(f);
      setLoad("ready");
    },
  };
}
