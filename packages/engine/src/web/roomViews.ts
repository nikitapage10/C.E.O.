import { useEffect, useRef, type ReactNode } from "react";
import { create } from "zustand";
import { useIsPhone } from "./phone.ts";

/**
 * A room's own views, handed to the Desk's bar on a phone (Nikita, 2026-12-23: never two menu bars, at the bottom either).
 * On a phone the Desk's bar is the only one: the room's button in it opens its views as a small grid of icons
 * (desk/TabFan.tsx). A room whose views have addresses lists them in its `sections` and gets this for free; one whose
 * views are only a state on the page, or carry their own icons or counts, hands them in here while it is on screen.
 */
export interface RoomView {
  id: string;
  label: string;
  icon: ReactNode;
  /** A small count beside its name: things waiting there. */
  mark?: number;
}
interface Handed {
  room: string;
  views: readonly RoomView[];
  current: string;
  go: (id: string) => void;
}

export const useHandedViews = create<{ at: Handed | null }>(() => ({ at: null }));

/** Hands the room's views to the Desk's bar, on a phone only. True when it did: the room then draws no bar itself. */
export function useRoomViews(room: string, views: readonly RoomView[], current: string, go: (id: string) => void): boolean {
  const phone = useIsPhone();
  const now = useRef({ views, go });
  useEffect(() => {
    now.current = { views, go };
  });
  const key = views.map((v) => `${v.id}:${v.label}:${v.mark ?? 0}`).join();
  useEffect(() => {
    if (!phone) return;
    const mine: Handed = { room, views: now.current.views, current, go: (id) => now.current.go(id) };
    useHandedViews.setState({ at: mine });
    return () => useHandedViews.setState((s) => (s.at === mine ? { at: null } : s));
  }, [phone, room, key, current]);
  return phone;
}
