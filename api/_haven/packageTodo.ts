/**
 * The waiting packages as one to-do on Today and Home (#1353), kept in step by itself: "Pick up 2 packages from the
 * lockers", due when the first of them starts to cost. It appears with the first package, follows how many wait, and ticks
 * itself off when they are gone. Ticked off by hand it means he has them, and the shelf clears the ones it stood for;
 * a reminder mail still brings back one that wasn't. Taken off the list, it stays off until another package comes.
 *
 * While vacation mode keeps the lockers free, its time is when that ends, or none when only he said that it is on.
 *
 * It says how many and by when, never a box, a carrier or a code. The shelf has pings of its own, so this one never pings.
 *
 * Underscore folder: Vercel never serves it as a function.
 */

import type { TodoStore } from "../_today/store.js";
import type { ShelfStore } from "./packages.js";
import { feeAt, waiting, type Package, type Shelf, type ShelfTodo } from "./packageShape.js";

const textOf = (n: number) => `Pick up ${n === 1 ? "a package" : `${n} packages`} from the lockers`;

interface Step {
  note: ShelfTodo | null;
  /** Packages he has, by his own tick. */
  got: string[];
}

/** One look at both sides. Two private-store reads while something waits, one when nothing does, and no write without a change. */
export async function syncTodo(store: ShelfStore, todos: TodoStore, now: number): Promise<void> {
  const shelf = await store.read();
  const had = shelf.todo ?? null;
  if (!had && !waiting(shelf).length) return;
  const stamp = new Date(now).toISOString();
  const { note, got } = await todos.change<Step>(now, (state) => {
    const mine = had ? state.todos.find((t) => t.id === had.id) : undefined;
    const got = had && mine?.done ? had.ids : [];
    const open = waiting(shelf).filter((p) => !got.includes(p.id));
    const ids = open.map((p) => p.id);
    // Done here: ticked by him just now, or nothing is left to pick up.
    if (!open.length) {
      const finish = mine && !mine.done;
      return { state: finish ? { ...state, todos: state.todos.map((t) => (t === mine ? { ...t, done: stamp, updated: stamp } : t)) } : null, out: { note: null, got } };
    }
    // Taken off the list by him: nothing until a package it never stood for.
    if (had && !mine && ids.every((id) => had.ids.includes(id))) return { state: null, out: { note: had, got } };
    const text = textOf(open.length);
    const first = Math.min(...open.filter((p) => p.hold?.by !== "hand").map(feeAt));
    const due = Number.isFinite(first) ? new Date(first).toISOString() : undefined;
    if (mine && !mine.done) {
      // While it stands for the same packages, a time or words he gave it himself stay.
      const same = ids.length === had!.ids.length && ids.every((id) => had!.ids.includes(id));
      const plain = new Date(Math.min(...open.map((p) => feeAt({ ...p, hold: undefined })))).toISOString();
      const moved = due !== mine.due && (mine.due ?? null) === (had!.due === undefined ? plain : had!.due);
      if (same && !moved) return { state: null, out: { note: had, got } };
      const { due: _, ...rest } = mine;
      const next = { ...rest, text: same ? mine.text : text, ...(due && { due }), updated: stamp, pinged: stamp };
      return { state: { ...state, todos: state.todos.map((t) => (t === mine ? next : t)) }, out: { note: { id: mine.id, ids, due: due ?? null }, got } };
    }
    const id = `packages-${now.toString(36)}`;
    return { state: { ...state, todos: [...state.todos, { id, text, at: stamp, updated: stamp, ...(due && { due }), pinged: stamp, from: "haven:packages" }] }, out: { note: { id, ids, due: due ?? null }, got } };
  });
  const same = JSON.stringify(note) === JSON.stringify(had);
  if (same && !got.length) return;
  await store.update((s): Shelf => {
    const { todo: _, ...rest } = s;
    const packages = s.packages.map((p): Package => (got.includes(p.id) && !p.cleared ? { ...p, cleared: { how: "tap", at: now } } : p));
    return { ...rest, packages, ...(note && { todo: note }) };
  });
}
