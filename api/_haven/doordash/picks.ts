import type { DdPastOrder } from "./parse.js";

/**
 * What to suggest ordering now, from the order history alone (no AI, nothing sent anywhere): places ordered from before,
 * weighed by how often, how lately, and whether it was at this time of day and on this weekday. A place from the last
 * two days steps back, so it isn't the same dinner again. Each says why, and only what the history shows.
 */

export interface Pick extends DdPastOrder {
  why: string;
}

const DAY = 86_400_000;
const PARTS = ["breakfast", "lunch", "dinner", "late night"] as const;

/** The weekday and the part of the day in Denver. */
function whenOf(at: number): { weekday: string; part: (typeof PARTS)[number] } {
  const f = new Intl.DateTimeFormat("en-US", { timeZone: "America/Denver", weekday: "long", hour: "numeric", hourCycle: "h23" }).formatToParts(at);
  const hour = Number(f.find((p) => p.type === "hour")!.value);
  return { weekday: f.find((p) => p.type === "weekday")!.value, part: hour >= 5 && hour < 11 ? PARTS[0] : hour >= 11 && hour < 16 ? PARTS[1] : hour >= 16 && hour < 22 ? PARTS[2] : PARTS[3] };
}

export function picksOf(orders: readonly DdPastOrder[], now: number, max = 4): Pick[] {
  const here = whenOf(now);
  const by = new Map<string, (DdPastOrder & { at: number })[]>();
  for (const o of orders) {
    const at = Date.parse(o.when ?? "");
    if (!o.reorderable || o.grocery || !(at <= now)) continue;
    const key = o.storeId ?? o.store.toLowerCase();
    by.set(key, [...(by.get(key) ?? []), { ...o, at }]);
  }
  return [...by.values()]
    .map((all) => {
      const list = all.sort((a, b) => b.at - a.at);
      const last = list[0]!;
      const sameDay = list.filter((o) => whenOf(o.at).weekday === here.weekday).length;
      const samePart = list.filter((o) => whenOf(o.at).part === here.part);
      const worth = list.reduce((n, o) => n + 0.5 ** ((now - o.at) / (60 * DAY)), 0);
      const score = (worth + samePart.length * 0.6 + sameDay * 0.4) * (now - last.at < 2 * DAY ? 0.25 : 1);
      const why =
        sameDay > 1
          ? `Your ${here.weekday} place, ${sameDay} times`
          : samePart.length > 1
            ? `${samePart.length} times for ${here.part}`
            : list.length > 1
              ? `You've ordered it ${list.length} times`
              : now - last.at > 30 * DAY
                ? `Not since ${new Date(last.at).toLocaleDateString("en-US", { timeZone: "America/Denver", month: "long" })}`
                : "You had it lately";
      // The order worth repeating is the last one from this time of day.
      const { at: _, ...order } = samePart[0] ?? last;
      return { score, pick: { ...order, why } };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, max)
    .map((x) => x.pick);
}
