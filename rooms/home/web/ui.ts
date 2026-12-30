import { create } from "zustand";
import { navigateTo } from "../../../apps/world/src/route.ts";
import type { RepeatWord } from "./google.ts";
import type { Area, SortBy, TripState } from "./model.ts";

/** What is open or picked on Home's pages, kept while he moves between them; none of it is saved. */
export type CalView = "day" | "three" | "week" | "month" | "year" | "list";
/** A plan being made, not on the calendar yet: moments, or whole days by their keys. */
export interface Draft {
  key: string;
  n: string;
  c?: Area | "busy";
  s: number | string;
  f: number | string;
  where?: string;
  notes?: string;
  alert?: number | null;
  repeat?: RepeatWord;
}
interface Ui {
  draft: Draft | null;
  todo: string | null;
  habit: string | null;
  goal: string | null;
  trip: string | null;
  folder: string | null;
  list: string | null;
  event: string | null;
  area: Area | null;
  calView: CalView;
  /** The day the calendar is turned to; null is today. */
  calDay: string | null;
  todoView: "list" | "board" | "matrix";
  todoSort: SortBy;
  todoFilter: string;
  tripFilter: TripState | "";
  tripTab: "over" | "plan" | "book" | "pack" | "bud";
  edit: boolean;
  adding: boolean;
  /** The quick add box is open. */
  quick: boolean;
}
export const useUi = create<Ui>(() => ({ draft: null, todo: null, habit: null, goal: null, trip: null, folder: null, list: null, event: null, area: null, calView: "week", calDay: null, todoView: "list", todoSort: "smart", todoFilter: "", tripFilter: "", tripTab: "over", edit: false, adding: false, quick: false }));
export const pick = (p: Partial<Ui>) => useUi.setState(p);

export type PageId = "home" | "calendar" | "todos" | "lists" | "habits" | "goals" | "trips" | "papers";
export const pathOf = (p: PageId) => (p === "home" ? "/home" : `/home/${p}`);
/** To one of Home's pages, with something already picked there. */
export const open = (p: PageId, with_: Partial<Ui> = {}) => {
  pick(with_);
  navigateTo(pathOf(p));
};

/** The one line at the foot that says what was done, with an Undo when there is one. */
interface Said {
  text: string;
  undo?: () => void;
  /** The button's word, when it isn't Undo. */
  word?: string;
  id: number;
}
export const useSaid = create<{ said: Said | null }>(() => ({ said: null }));
let n = 0, timer = 0;
export function say(text: string, undo?: () => void, word?: string) {
  useSaid.setState({ said: { text, id: ++n, ...(undo && { undo }), ...(word && { word }) } });
  window.clearTimeout(timer);
  timer = window.setTimeout(() => useSaid.setState({ said: null }), undo ? 6000 : 2200);
}
export const hush = () => useSaid.setState({ said: null });

/** The to-do being timed: when it ends, or what was left when it was paused. */
interface Focus {
  id: string;
  total: number;
  ends: number | null;
  left: number;
}
export const useFocus = create<{ on: Focus | null }>(() => ({ on: null }));
export const focusOn = (id: string, minutes: number) => useFocus.setState({ on: { id, total: minutes * 60_000, ends: Date.now() + minutes * 60_000, left: minutes * 60_000 } });
