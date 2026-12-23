import { create } from "zustand";
import { useEffect } from "react";
import { useDeskAuth } from "@ceo/engine/web/signin.ts";
import { addOn, clearDoneOn, clearListOn, deleteListOn, loadLists, NEW_LIST_NOTE, newList, removeOn, tickOn, undoClearOn, undoRemoveOn, type KitchenItem, type ListId, type ListView, type Posted } from "@ceo/desk/haven.ts";
import { onWrote, touchesLists } from "@ceo/desk/skippy/wrote.ts";
import { rowsOf, type Row } from "./amounts.ts";
import { say } from "./ui.ts";

/**
 * His lists on Home (Nikita, 2026-12-23: "the lists should probably be now in the dashboard"): Groceries, the Kitchen
 * list, Things to buy and any he made. They are the Haven's own (/api/haven, api/_haven/list.ts), so a tick here is a
 * tick there and in Skippy's; nothing is kept twice.
 */
interface Store {
  lists: ListView[] | null;
  read: () => Promise<void>;
}
export const useLists = create<Store>((set) => ({
  lists: null,
  read: async () => {
    if (useDeskAuth.getState().auth.status !== "in") return set({ lists: null });
    const l = await loadLists();
    if (l.state === "ready") set({ lists: l.view.lists });
    else if (l.state === "out") useDeskAuth.getState().lost();
  },
}));
const read = () => void useLists.getState().read();

export function useListsSync() {
  const auth = useDeskAuth((s) => s.auth.status);
  useEffect(() => {
    if (auth === "checking") return;
    read();
    const t = window.setInterval(() => document.visibilityState === "visible" && read(), 120_000);
    const off = onWrote((w) => touchesLists(w) && read());
    return () => {
      window.clearInterval(t);
      off();
    };
  }, [auth]);
}

/** What is still to get, each thing once. */
export const openOf = (l: ListView) => rowsOf(l.items.filter((i) => !i.done));
export type ListRowOf = Row<KitchenItem>;
const patch = (id: ListId, fn: (items: KitchenItem[]) => KitchenItem[]) => useLists.setState((s) => ({ lists: s.lists?.map((l) => (l.id === id ? { ...l, items: fn(l.items) } : l)) ?? null }));
/** What the server said, or null once the failure has been told and the lists read again. */
async function sent<T>(r: Promise<Posted<T>>): Promise<T | null> {
  const x = await r;
  if (x.ok) return x.data;
  if (x.status === 401) useDeskAuth.getState().lost();
  else say(NEW_LIST_NOTE[x.error] ?? "That didn’t go through. Try again.");
  read();
  return null;
}
const again = async (r: Promise<Posted<unknown>>) => {
  if (await sent(r)) read();
};

export async function tick(l: ListView, r: ListRowOf, done: boolean) {
  const ids = new Set(r.all.map((i) => i.id));
  patch(l.id, (xs) => xs.map((x) => (ids.has(x.id) ? { ...x, done } : x)));
  // One at a time: they are kept in one file. The first that fails has been told, and the lists read again.
  for (const id of ids) if (!(await sent(tickOn(l.id, id, done)))) return;
}
export async function addTo(l: ListView, words: string) {
  const r = await sent(addOn(l.id, words));
  if (!r) return;
  patch(l.id, () => r.items);
  if (r.already.length && !r.added.length) say(`Already on ${l.name}`);
}
export async function takeOut(l: ListView, r: ListRowOf) {
  const ids = r.all.map((i) => i.id);
  patch(l.id, (xs) => xs.filter((x) => !ids.includes(x.id)));
  for (const id of ids) if (!(await sent(removeOn(l.id, id)))) return;
  say(`${r.name} is off ${l.name}`, async () => {
    for (const id of ids) await sent(undoRemoveOn(l.id, id));
    read();
  });
}
export const clearTicked = (l: ListView) => {
  patch(l.id, (xs) => xs.filter((x) => !x.done));
  void sent(clearDoneOn(l.id));
};
export async function clearAll(l: ListView) {
  patch(l.id, () => []);
  const r = await sent(clearListOn(l.id));
  if (r) say(`Cleared ${l.name}`, r.cleared ? () => void again(undoClearOn(l.id, r.at)) : undefined);
}
export async function drop(l: ListView) {
  if (!(await sent(deleteListOn(l.id)))) return;
  useLists.setState((s) => ({ lists: s.lists?.filter((x) => x.id !== l.id) ?? null }));
  say(`Deleted ${l.name}`);
}
/** A new list, and its id once it exists. */
export async function make(name: string): Promise<string | null> {
  const r = await sent(newList(name));
  if (!r) return null;
  useLists.setState((s) => ({ lists: [...(s.lists ?? []), r.list] }));
  return r.list.id;
}
