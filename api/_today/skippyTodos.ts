/**
 * Nikita's to-dos, for Skippy (2026-12-23). He listed things to do tomorrow and Skippy put them on the calendar and said
 * a to-do list was "beyond my wiring": "these are definitely to-do items". The list was there all along (./todos.ts,
 * the one Today and the Haven show); this gives Skippy's one mind the way in: read what is open, add, and tick off.
 *
 * A time named in the words ("tomorrow", "Friday at 3") is read with Today's own rules (./parse.ts), so a to-do added
 * here is due and reminds exactly like one typed on the Desk. Ticking one off keeps it a week, like the Desk's own Done,
 * so it can be brought back there.
 *
 * Underscore folder: never served as a function.
 */

import { readCapture, whenLabel } from "./parse.js";
import type { TodoStore } from "./store.js";
import { isOpen, type Todo } from "./todos.js";

/** The most added in one go, and shown in one read. */
export const ADD_MAX = 12;
export const READ_MAX = 40;

const squash = (t: string) => t.replace(/\s+/g, " ").trim();
const key = (t: string) => squash(t).toLowerCase().replace(/[^\p{L}\p{N} ]+/gu, "");

function said(text: string, now: number): { text: string; due?: number } {
  const got = readCapture(text, now);
  if (got && got.kind === "add") return { text: got.text, ...(got.due !== undefined && { due: got.due }) };
  return { text: squash(text) };
}

const line = (t: Todo, now: number) => `${t.text}${t.due ? ` (due ${whenLabel(Date.parse(t.due), now)})` : ""}`;

/** What is open, soonest due first, then the newest. */
export async function readTodos(store: TodoStore, now: number): Promise<string> {
  const open = (await store.load(now)).todos.filter((t) => isOpen(t, now));
  if (!open.length) return "Nothing open on his to-do list.";
  const sorted = open.sort((a, b) => (a.due ? Date.parse(a.due) : Infinity) - (b.due ? Date.parse(b.due) : Infinity) || Date.parse(b.at) - Date.parse(a.at));
  const more = sorted.length - READ_MAX;
  return `His open to-dos (${sorted.length}):\n${sorted.slice(0, READ_MAX).map((t) => `- ${line(t, now)}`).join("\n")}${more > 0 ? `\n…and ${more} more.` : ""}`;
}

export interface AddedTodos {
  added: string[];
  already: string[];
}

/** Adds each line as its own to-do. One already open in the same words is left alone and named. */
export async function addTodos(store: TodoStore, items: string[], now: number): Promise<AddedTodos> {
  const lines = items.map(squash).filter(Boolean).slice(0, ADD_MAX);
  if (!lines.length) return { added: [], already: [] };
  return store.change(now, (state) => {
    const have = new Set(state.todos.filter((t) => isOpen(t, now)).map((t) => key(t.text)));
    const out: AddedTodos = { added: [], already: [] };
    const fresh: Todo[] = [];
    lines.forEach((raw, i) => {
      const got = said(raw, now);
      if (!got.text) return;
      if (have.has(key(got.text))) return void out.already.push(got.text);
      have.add(key(got.text));
      const at = new Date(now + i).toISOString();
      const todo: Todo = { id: `skippy-${(now + i).toString(36)}-${Math.random().toString(36).slice(2, 7)}`, text: got.text, at, updated: at, ...(got.due !== undefined && { due: new Date(got.due).toISOString() }) };
      fresh.push(todo);
      out.added.push(line(todo, now));
    });
    return { state: fresh.length ? { ...state, todos: [...state.todos, ...fresh] } : null, out };
  });
}

export interface DoneTodos {
  done: string[];
  missing: string[];
  ambiguous: { said: string; could: string[] }[];
}

/** Ticks off the open to-dos these words name: the same words, or the only one that holds them. */
export async function doneTodos(store: TodoStore, names: string[], now: number): Promise<DoneTodos> {
  const asked = names.map(squash).filter(Boolean).slice(0, ADD_MAX);
  return store.change(now, (state) => {
    const out: DoneTodos = { done: [], missing: [], ambiguous: [] };
    const hit = new Set<string>();
    const open = state.todos.filter((t) => isOpen(t, now));
    for (const name of asked) {
      const k = key(name);
      if (!k) continue;
      const left = open.filter((t) => !hit.has(t.id));
      const exact = left.filter((t) => key(t.text) === k);
      const found = exact.length ? exact : left.filter((t) => key(t.text).includes(k) || k.includes(key(t.text)));
      if (!found.length) out.missing.push(name);
      else if (found.length > 1 && !exact.length) out.ambiguous.push({ said: name, could: found.slice(0, 4).map((t) => t.text) });
      else {
        hit.add(found[0]!.id);
        out.done.push(found[0]!.text);
      }
    }
    if (!hit.size) return { state: null, out };
    const at = new Date(now).toISOString();
    return { state: { ...state, todos: state.todos.map((t) => (hit.has(t.id) ? { ...t, done: at, updated: at } : t)) }, out };
  });
}
