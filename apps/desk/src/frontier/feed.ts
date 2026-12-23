import { useMemo } from "react";
import { calendarOf, useCalendarSync, useGoogleCalendar, type Ev } from "../../../../rooms/home/web/calendar.ts";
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

/** Ticks one of his to-dos off, the Senate's own way, with its Undo. */
export const finishTodo = (id: string) => void useTodos.getState().apply({ type: "todo", id }, { kind: "done" });
export const undoTodo = () => void useTodos.getState().undo();
/** Goes to another page of the Desk without a reload. */
export { navigateTo } from "../../../world/src/route.ts";
