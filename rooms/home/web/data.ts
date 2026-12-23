import { createContext, useContext, useMemo } from "react";
import type { Items } from "../../../api/_home/shape.ts";
import type { Todo } from "../../../api/_today/todos.ts";
import { openTodos, useTodos } from "@ceo/desk/todos/todos.ts";
import type { PageProps } from "@ceo/desk/roomPages.ts";
import { calendarOf, ownOf, ownValue, freeOf, useGoogleCalendar, type Calendar, type Own } from "./calendar.ts";
import { newId, put, useHomeItems } from "./homeStore.ts";
import { arrangedOf, isOnHome, isPin, learnedOf, partOf, snoozed, snoozeEnds, used, woken, type Arranged, type DayPart, type Learned, type SnoozeFor } from "./layout.ts";
import { areaOf, colorOf, dayOf, goalsOf, habitsOf, isDone, nextRound, noted, papersOf, readGoal, readHabit, readTrip, taskOf, tasksOf, tripsOf, type DayFacts, type Goal, type Habit, type Paper, type Task, type TaskFacts, type Trip } from "./model.ts";
import { readLine } from "./nl.ts";
import { addDays, clock, dayKey, dayWord, hourOf, momentOf } from "./time.ts";
import { focusOn, say, useFocus } from "./ui.ts";
import { titleOf } from "./thread.ts";

/** Everything Home's pages read, worked out once, and everything they can do to it. */

export interface HomeData {
  now: number;
  today: string;
  hour: number;
  part: DayPart;
  items: Items;
  habits: Habit[];
  facts: DayFacts;
  goals: Goal[];
  trips: Trip[];
  papers: Paper[];
  tasks: Task[];
  /** Done since this morning, the newest first. */
  done: Array<{ id: string; t: string; c: string }>;
  cal: Calendar;
  arranged: Arranged;
  learned: Learned;
  desk: PageProps;
}
export const HomeContext = createContext<HomeData | null>(null);
export const useHome = (): HomeData => useContext(HomeContext)!;

export function useHomeData(desk: PageProps): HomeData {
  const now = desk.now;
  const items = useHomeItems((s) => s.items);
  const todos = useTodos((s) => s.state);
  const evs = useGoogleCalendar((s) => s.evs), bars = useGoogleCalendar((s) => s.bars);
  const today = dayKey(now);
  const kept = useMemo(() => {
    const trips = tripsOf(items, today);
    return { habits: habitsOf(items), facts: dayOf(items, today), goals: goalsOf(items), trips, papers: papersOf(items), cal: calendarOf(items, { evs, bars }, trips), arranged: arrangedOf(items), learned: learnedOf(items) };
  }, [items, today, evs, bars]);
  const list = useMemo(
    () => ({
      tasks: tasksOf(items, openTodos(todos, now), now),
      done: todos.todos.filter((t) => t.done && dayKey(Date.parse(t.done)) === today).sort((a, b) => Date.parse(b.done!) - Date.parse(a.done!)).map((t) => ({ id: t.id, t: t.text, c: colorOf(taskOf(items, t, now).a) })),
    }),
    [items, todos, now, today],
  );
  const hour = hourOf(now);
  return { now, today, hour, part: partOf(hour), items, desk, ...kept, ...list };
}

/** The items as they are this moment, not as last drawn. */
const live = () => useHomeItems.getState().items;
const val = (key: string): Record<string, unknown> => ({ ...(live()[key]?.v ?? {}) });

/* ── To-dos: the words, the date and done live in the Desk's own list (todos.ts); the rest is Home's ── */

type Did = NonNullable<ReturnType<typeof useTodos.getState>["did"]>;
/** One change to the list, and the way back. Its own line of words isn't shown here: Home says it. */
function change(target: string | null, intent: Parameters<ReturnType<typeof useTodos.getState>["apply"]>[1]): { back: () => void; id: string | null } {
  const s = useTodos.getState();
  void s.apply(target ? { type: "todo", id: target } : null, intent);
  const did = useTodos.getState().did;
  s.dismissDid();
  return { back: () => restore(did), id: did?.undo?.drop?.[0] ?? null };
}
function restore(did: Did | null) {
  if (!did?.undo) return;
  useTodos.setState({ did });
  void useTodos.getState().undo();
  useTodos.getState().dismissDid();
}
export const setTask = (id: string, p: Partial<TaskFacts>) => put(`task:${id}`, { ...val(`task:${id}`), ...p });
/** Its words, put right: many are spoken and badly heard. */
export function reword(id: string, said: string) {
  const had = useTodos.getState().state.todos.find((x) => x.id === id), text = said.replace(/\s+/g, " ").trim();
  if (!had || !text || text === had.text) return;
  const as = (words: string) => restore({ line: "", at: Date.now(), undo: { todos: [{ ...had, text: words, updated: new Date().toISOString() }] } });
  as(text);
  say("Changed", () => as(had.text));
}
export const setDue = (id: string, at: number) => {
  change(id, { kind: "remind", at });
  // The new date says where it belongs.
  const v = val(`task:${id}`);
  delete v.w;
  put(`task:${id}`, v);
};
/** Not today: it comes back tomorrow, and Undo leaves it as it was. */
export function putOff(t: Task, today: string) {
  const had = useTodos.getState().state.todos.find((x) => x.id === t.id), facts = val(`task:${t.id}`);
  setDue(t.id, momentOf(addDays(today, 1), 9));
  say("Moved to tomorrow", () => {
    if (had) restore({ line: "", at: Date.now(), undo: { todos: [{ ...had, updated: new Date().toISOString() }] } });
    put(`task:${t.id}`, facts);
  });
}
export function finish(t: Task) {
  const one = change(t.id, { kind: "done" });
  let two: ReturnType<typeof change> | null = null;
  if (t.rep) {
    const due = nextRound(t.rep, t.due && t.due > Date.now() ? t.due : Date.now());
    two = change(null, { kind: "add", text: t.t, due });
    if (two.id) put(`task:${two.id}`, { a: t.a, m: t.m, p: t.p, rep: t.rep, ...(t.g && { g: t.g }), st: t.st.map((s) => [s[0], 0]) });
  }
  if (useFocus.getState().on?.id === t.id) useFocus.setState({ on: null });
  say(two ? `Done. It comes round again ${dayWord(dayKey(nextRound(t.rep!, Date.now())), dayKey(Date.now())).toLowerCase()}` : "Done", () => {
    two?.back();
    one.back();
  });
}
/** Ticked off by mistake: back on the list as it was. */
export function putBack(id: string) {
  const had = useTodos.getState().state.todos.find((x) => x.id === id);
  if (!had?.done) return;
  const as = (t: Todo) => restore({ line: "", at: Date.now(), undo: { todos: [{ ...t, updated: new Date().toISOString() }] } });
  const { done: _done, ...open } = had;
  as(open);
  say("Back on the list", () => as(had));
}
export function removeTask(t: Task) {
  const todo = useTodos.getState().state.todos.find((x) => x.id === t.id);
  if (!todo) return;
  restore({ line: "", at: Date.now(), undo: { drop: [t.id] } });
  say("Deleted", () => restore({ line: "", at: Date.now(), undo: { todos: [todo] } }));
}
/** A typed line becomes a to-do, or an event when it names an hour and `events` allows it. Its id, when it is a to-do. */
export function addLine(h: HomeData, said: string, o: { events?: boolean; p?: Partial<TaskFacts> } = {}): string | null {
  const l = readLine(said, h.today);
  if (!l.n) return null;
  if (o.events && l.a !== null) {
    addEvent({ n: l.n, c: o.p?.a ?? l.c, d: l.d ?? h.today, a: l.a, b: Math.min(24, l.a + (l.len ?? 1)), skip: [] });
    return null;
  }
  const due = l.d || l.a !== null ? momentOf(l.d ?? h.today, l.a ?? 9) : undefined;
  const { id, back } = change(null, { kind: "add", text: l.n, ...(due && { due }) });
  if (id) put(`task:${id}`, { a: l.c, m: l.len ? Math.max(5, Math.round(l.len * 60)) : 15, p: l.p ?? 3, ...o.p });
  say("Added", back);
  return id;
}

/* ── Events ── */

export function addEvent(o: Omit<Own, "id">): string {
  const id = newId();
  put(`event:${id}`, ownValue({ ...o, id }));
  say(`${titleOf(o.n)}, ${dayWord(o.d, dayKey(Date.now()))} ${clock(o.a)}`, () => put(`event:${id}`, null));
  return id;
}
export const ownEvent = (id: string): Own | undefined => ownOf(live()).find((o) => o.id === id);
export function moveEvent(id: string, p: Partial<Own>) {
  const was = ownEvent(id);
  if (!was) return;
  const o = { ...was, ...p };
  const len = o.b - o.a;
  o.a = Math.max(0, Math.min(24 - len, o.a));
  o.b = o.a + len;
  put(`event:${id}`, ownValue(o));
}
export function dropEvent(id: string, day?: string) {
  const was = ownEvent(id);
  if (!was) return;
  put(`event:${id}`, day && was.weekly ? ownValue({ ...was, skip: [...was.skip, day] }) : null);
  say(day && was.weekly ? `${was.n} skipped that day` : `${was.n} removed`, () => put(`event:${id}`, ownValue(was)));
}
/** Whether a to-do already has a time ahead of it. */
export const isPlaced = (h: HomeData, id: string) => ownOf(h.items).some((o) => o.todo === id && o.d >= h.today);
/** The first open stretch it fits in, over the next week. */
export function firstFit(h: HomeData, len: number, after = h.hour + 0.25): [string, number] | null {
  for (let i = 0; i < 8; i++) {
    const d = addDays(h.today, i);
    const f = freeOf(h.cal.day(d), i ? 9 : after, len)[0];
    if (f) return [d, f[0]];
  }
  return null;
}
export const taskLength = (t: Pick<Task, "m">) => Math.max(0.5, t.m / 60);
export const place = (t: Task, d: string, a: number) => addEvent({ n: t.t, c: t.a, d, a, b: a + taskLength(t), todo: t.id, skip: [] });

/* ── Habits ── */

export function logHabit(h: Habit, day: string, n: number) {
  put(`day:${day}`, { h: { [h.id]: Math.max(0, Math.round(n * 100) / 100) } });
}
/** One tap: done or not, or one more of something counted, and round again once it's full. */
export function tapHabit(items: Items, h: Habit, day: string) {
  const has = dayOf(items, day).h[h.id] ?? 0;
  const step = h.m >= 100 ? 20 : h.m >= 20 ? 5 : 1;
  logHabit(h, day, isDone(items, h, day) ? 0 : Math.min(h.m, has + (h.m > 1 ? step : h.m)));
}
export const saveHabit = (h: Habit) => {
  const { id, ...v } = h;
  put(`habit:${id}`, v);
};
export function newHabit(v: Partial<Habit> & { n: string }): string {
  const id = newId();
  saveHabit(readHabit(id, { a: areaOf(v.n), o: Date.now(), ...v })!);
  return id;
}

/* ── Goals and trips ── */

export const saveGoal = (g: Goal, today: string) => {
  const { id, ...v } = noted(g, today);
  put(`goal:${id}`, { ...v });
};
export function newGoal(n: string, a: Goal["a"], today: string): string {
  const id = newId();
  saveGoal(readGoal(id, { n, a, start: today, o: Date.now() })!, today);
  return id;
}
export const saveTrip = (t: Trip) => {
  const { id, ...v } = t;
  put(`trip:${id}`, { ...v });
};
export function newTrip(n: string): string {
  const id = newId();
  saveTrip(readTrip(id, { n, o: Date.now() })!);
  return id;
}

/** Takes one item away, with a way back. */
export function removeItem(key: string, name: string) {
  const was = live()[key]?.v ?? null;
  put(key, null);
  say(`${name} removed`, () => put(key, was));
}

/* ── The page itself ── */

export const saveLayout = (a: Arranged) => put("ui:home", { ...val("ui:home"), pins: a.pins, lay: a.lay });
export const saveLearned = (l: Learned) => put("ui:panels", l as unknown as Record<string, unknown>);

const told = new Map<string, number>();
/** He did something in a panel: noted once every ten minutes, so a burst of taps is one visit. */
export function noteUse(k: string) {
  const now = Date.now();
  if (now - (told.get(k) ?? 0) < 600_000) return;
  told.set(k, now);
  saveLearned(used(learnedOf(live()), k, partOf(hourOf(now)), now));
}
export function snooze(k: string, name: string, f: SnoozeFor) {
  const now = Date.now(), was = learnedOf(live());
  saveLearned(snoozed(was, k, snoozeEnds(f, now, dayKey(now)), now));
  say(`${name} is back ${f === "later" ? "in three hours" : f === "tomorrow" ? "tomorrow morning" : "in a week"}`, () => saveLearned(was));
}
export const wake = (k: string) => saveLearned(woken(learnedOf(live()), k, Date.now()));

/** Puts a panel on Home, first in line, or takes it off. */
export function pin(k: string, name: string) {
  const a = arrangedOf(live()), on = isOnHome(a, k);
  const next: Arranged = on
    ? { pins: a.pins.filter((x) => x !== k), lay: a.lay?.filter((p) => p.k !== k) ?? null }
    : a.lay
      ? { ...a, lay: [{ k, w: k.startsWith("g:") ? 12 : 4 }, ...a.lay] }
      : { ...a, pins: [k, ...a.pins] };
  saveLayout(next);
  if (!on && isPin(k)) wake(k);
  say(on ? `${name} is off Home` : `${name} is on Home`, () => saveLayout(a));
}
export const startFocus = (t: Task) => {
  focusOn(t.id, t.m);
  say("Timer started");
};
