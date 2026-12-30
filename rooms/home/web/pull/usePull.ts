import { useMemo, useState } from "react";
import type { Mark, Marks } from "../../../../api/_home/marks.ts";
import { useHome } from "../data.ts";
import { put } from "../homeStore.ts";
import type { Plan } from "../plans.ts";
import { say } from "../ui.ts";
import { gripsOf, type Grip } from "./pull.ts";

/** The check-in's state on Home's line (#1394): what can be pulled today, what is being pulled this moment, and keeping it. */
export interface Pull {
  grips: Grip[];
  /** Plans of today that began before the line does (a phone's starts just behind now): reached through the choice. */
  earlier: Grip[];
  /** Today's marks with the one under his hand as it stands. */
  marks: Marks;
  /** Nothing was ever marked in the last two weeks: the line says what it can do. */
  fresh: boolean;
  drag: (g: Grip, u: number) => void;
  /** Lets go of it without keeping it. */
  drop: () => void;
  /** Keeps a mark, or takes it off with 0. Answers with the key it stands under. */
  keep: (g: Grip, u: number, w?: string, quiet?: boolean) => void;
  /** Moves a mark to another moment. */
  move: (from: Grip, to: Grip) => void;
}
const DAYS_BACK = 14;

export function usePull(plans: readonly Plan[], from: number, on: boolean): Pull {
  const h = useHome(), [live, setLive] = useState<{ g: Grip; u: number } | null>(null);
  const kept = h.facts.marks, key = `day:${h.today}`;
  const all = useMemo(() => (on ? gripsOf(plans.filter((p) => !p.theirs).map((p) => p.e), kept, h.hour) : []), [on, plans, kept, h.hour]);
  const marks = useMemo(() => {
    if (!on) return {};
    if (!live) return kept;
    const { [live.g.k]: _, ...rest } = kept;
    return live.u ? { ...rest, [live.g.k]: { u: live.u, t: live.g.t } } : rest;
  }, [on, live, kept]);
  const fresh = useMemo(() => !Object.keys(h.items).filter((k) => k.startsWith("day:")).sort().slice(-DAYS_BACK).some((k) => Object.values((h.items[k]?.v?.m as object | undefined) ?? {}).some(Boolean)), [h.items]);
  const write = (m: Record<string, Mark | null>) => put(key, { m });
  const made = (g: Grip, u: number, w?: string): Mark | null => (u ? { u, t: Math.round(g.t * 100) / 100, ...(g.n && { n: g.n.slice(0, 80) }), ...(w && { w }) } : null);
  return {
    grips: all.filter((g) => g.t >= from),
    earlier: all.filter((g) => g.t < from && g.n).slice(-3),
    marks,
    fresh,
    drag: (g, u) => setLive({ g, u }),
    drop: () => setLive(null),
    keep: (g, u, w, quiet) => {
      setLive(null);
      const was = kept[g.k] ?? null, now = made(g, u, w);
      if (!was && !now) return;
      write({ [g.k]: now });
      if (!quiet) say(now ? (u > 0 ? "Gave you something" : "Took something out of you") : "Taken off", () => write({ [g.k]: was }));
    },
    move: (a, b) => {
      const m = kept[a.k];
      if (m) write({ [a.k]: null, [b.k]: made(b, m.u, m.w) });
    },
  };
}
