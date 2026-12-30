import { useMemo } from "react";
import { calendarOf, momentIn, useCalendarSync, useGoogleCalendar, type Ev } from "../../../../rooms/home/web/calendar.ts";
import { newId, put, useHomeItems, useHomeSync } from "../../../../rooms/home/web/homeStore.ts";
import { tripsOf, type Trip } from "../../../../rooms/home/web/model.ts";
import { titleOf } from "../../../../rooms/home/web/thread.ts";
import { addDays, dayKey } from "../../../../rooms/home/web/time.ts";
import type { Todo as Said } from "../../../../api/_today/todos.ts";
import type { Items } from "../../../../api/_home/shape.ts";
import { useTodoSync } from "../todos/TodoBits.tsx";
import { openTodos, useTodos } from "../todos/todos.ts";

/**
 * What Frontier (rooms/frontier) knows about Nikita's days (#1381). A room never imports another room, so the Desk hands
 * it Home's own store, which also keeps his places and memories, his calendar, his open to-dos and his trips.
 */
export type { Ev, Items, Trip };
/** A to-do with the short name Home gives it: many are said out loud, and long. */
export type Todo = Said & { title?: string };
export { addDays, dayKey, newId, put };
export { clockAp, dayWord, daysTo, shortDate } from "../../../../rooms/home/web/time.ts";
export const itemNow = (key: string): Record<string, unknown> | null => useHomeItems.getState().items[key]?.v ?? null;
export const itemsNow = (): Items => useHomeItems.getState().items;

/** How far ahead a calendar entry is worth a pin. */
const AHEAD_DAYS = 21;

export interface Feed {
  /** The store has answered, or there is no sign-in on this copy. */
  ready: boolean;
  signedOut: boolean;
  unsaved: boolean;
  items: Items;
  events: Ev[];
  todos: Todo[];
  trips: Trip[];
}

export function useFrontierFeed(now: number): Feed {
  useHomeSync();
  useCalendarSync();
  useTodoSync();
  const { status, items, unsaved } = useHomeItems();
  const evs = useGoogleCalendar((s) => s.evs), bars = useGoogleCalendar((s) => s.bars);
  const state = useTodos((s) => s.state);
  const today = dayKey(now), minute = Math.floor(now / 60_000);
  const trips = useMemo(() => tripsOf(items, today), [items, today]);
  const events = useMemo(() => {
    const cal = calendarOf(items, { evs, bars }, trips);
    return Array.from({ length: AHEAD_DAYS }, (_, i) => cal.day(addDays(today, i))).flat();
  }, [items, evs, bars, trips, today]);
  const todos = useMemo(() => openTodos(state, minute * 60_000).map((t): Todo => ({ ...t, title: titleOf(t.text) })), [state, minute]);
  return { ready: status !== "idle", signedOut: status === "signed-out", unsaved, items, events, todos, trips };
}

/** The timed entries his calendar had between two moments, to name what his photos show. Null when it doesn't answer. */
export async function pastEvents(from: number, to: number): Promise<Array<{ id?: string; n: string; s: number; f: number; where?: string }> | null> {
  // The last three years: further back his calendar says little, and each part is a call to Google.
  const step = 60 * 86_400_000, first = Math.max(from, to - 3 * 365 * 86_400_000) - 86_400_000;
  const starts = Array.from({ length: Math.ceil((to - first) / step) }, (_, i) => first + i * step);
  const parts = await Promise.all(starts.map(async (t) => {
    try {
      const res = await fetch(`/api/haven/calendar?days=62&from=${new Date(t).toISOString().slice(0, 10)}`, { credentials: "same-origin", headers: { Accept: "application/json" } });
      return res.ok ? ((await res.json()) as { zone?: string; events?: Array<{ id?: string; title?: string; start?: string; end?: string; allDay?: boolean; where?: string }> }) : null;
    } catch {
      return null;
    }
  }));
  if (!parts.some(Boolean)) return null;
  const seen = new Map<string, { id?: string; n: string; s: number; f: number; where?: string }>();
  for (const p of parts) for (const e of Array.isArray(p?.events) ? p!.events! : []) {
    if (e.allDay || typeof e.title !== "string" || typeof e.start !== "string" || typeof e.end !== "string") continue;
    const s = momentIn(p!.zone ?? null, e.start), f = momentIn(p!.zone ?? null, e.end);
    if (Number.isFinite(s) && f > s) seen.set(`${e.id}|${e.start}`, { ...(typeof e.id === "string" && { id: e.id }), n: e.title, s, f, ...(typeof e.where === "string" && e.where && { where: e.where }) });
  }
  return [...seen.values()];
}

/** Ticks one of his to-dos off, the Senate's own way, with its Undo. */
export const finishTodo = (id: string) => void useTodos.getState().apply({ type: "todo", id }, { kind: "done" });
export const undoTodo = () => void useTodos.getState().undo();
/** Goes to another page of the Desk without a reload. */
export { navigateTo } from "../../../world/src/route.ts";
