/**
 * The closet as Skippy talks about it (#1348, 2026-12-23): an outfit for the day in words, and pieces logged as worn, in
 * the wash or clean by the names Nikita uses. The same rules and store as the page.
 *
 * Underscore folder: Vercel never serves it as a function.
 */

import type { BlobBackend } from "../_blob.js";
import { ClosetStore, dayWeather, homeDay, liveClosetDeps, readPlan, readTidy } from "./closet.js";
import { isOccasion, suggestOutfits, type Closet, type ClosetItem, type DayWeather, type Look } from "./closetShape.js";

export function outfitText(items: ClosetItem[], looks: Look[], w: (DayWeather & { place: string; sky: string }) | null, day: string, tomorrow: boolean, occasion: string): string {
  if (!items.length) return "The closet has none of his own clothes yet, only samples. He can add some with photos or a video on the Haven's Closet page.";
  const name = new Map(items.map((i) => [i.id, i.name]));
  const say = (ids: string[]) => ids.map((id) => name.get(id)).filter(Boolean).join(", ");
  const sky = w ? `${Math.round(w.high)}°F and ${w.sky.toLowerCase() || "clear"}, down to ${Math.round(w.low)}°F at night` : "the forecast didn't answer, so this is for a cool, dry day";
  const laid = looks.find((l) => l.day === day && l.items.every((id) => name.has(id)));
  const picks = suggestOutfits(items, { weather: w ?? { high: 55, low: 35, rain: 0 }, occasion: isOccasion(occasion) ? occasion : "casual", today: day, count: 2 });
  const wash = items.filter((i) => i.wash).length;
  return [
    `${tomorrow ? "Tomorrow" : "Today"}: ${sky}.`,
    laid ? `He already laid out: ${say(laid.items)}.` : "",
    picks[0] ? `${laid ? "Otherwise" : "Wear"}: ${say(picks[0].items)}. ${picks[0].why}` : laid ? "" : "The closet doesn't have a full outfit for that yet: it takes a top and a bottom.",
    picks[1] ? `Or: ${say(picks[1].items)}.` : "",
    wash ? `${wash} ${wash === 1 ? "piece is" : "pieces are"} in the wash and left out.` : "",
  ]
    .filter(Boolean)
    .join(" ");
}

export async function outfitWords(env: Record<string, string | undefined>, tomorrow: boolean, occasion: string, now: number): Promise<string> {
  const deps = liveClosetDeps(env);
  if (!deps.store) return "The closet isn't set up on this copy.";
  const [{ closet, looks }, w, plan] = await Promise.all([readTidy(deps.store, now), deps.homeWeather().catch(() => null), isOccasion(occasion) ? null : readPlan(deps, now)]);
  // Nothing said about the occasion: his calendar decides.
  const on = plan?.[tomorrow ? "tomorrow" : "today"];
  const day = homeDay(now + (tomorrow ? 86_400_000 : 0));
  const text = outfitText(closet.items, looks, w && dayWeather(w, tomorrow, now), day, tomorrow, on?.occasion ?? occasion);
  return on && closet.items.length ? `${text} Picked for "${on.what}" on his calendar.` : text;
}

const words = (s: string) => s.toLowerCase().match(/[a-z0-9]+/g)?.filter((w) => !["the", "my", "a", "an", "pair", "of", "and"].includes(w)).map((w) => w.replace(/s$/, "")) ?? [];

/** The one piece his words name: every word of his in its name or colours, exact names first. Null when none or several do. */
export function pieceNamed(items: ClosetItem[], said: string): ClosetItem | null {
  const want = words(said);
  if (!want.length) return null;
  const hits = items.filter((i) => {
    const have = new Set(words(`${i.name} ${i.colors.join(" ")}`));
    return want.every((w) => have.has(w));
  });
  const exact = hits.filter((i) => words(i.name).join(" ") === want.join(" "));
  return exact.length === 1 ? exact[0]! : hits.length === 1 ? hits[0]! : null;
}

export async function logPieces(blob: BlobBackend, action: string, pieces: string[], now: number): Promise<{ done: string[]; unsure: string[] }> {
  const day = homeDay(now);
  return new ClosetStore(blob).change((c: Closet) => {
    const all = action === "clean" && pieces.some((p) => /^(everything|all( of (it|them))?|the laundry|laundry)$/i.test(p.trim()));
    const named = all ? [] : pieces.map((said) => ({ said, item: pieceNamed(c.items, said) }));
    const ids = new Set(all ? c.items.filter((i) => i.wash).map((i) => i.id) : named.flatMap((n) => n.item?.id ?? []));
    const items = c.items.map((i): ClosetItem => {
      if (!ids.has(i.id)) return i;
      const updated = new Date(now).toISOString();
      return action === "wore" ? { ...i, worn: [...new Set([...i.worn, day])].sort(), updated } : { ...i, wash: action === "washing", ...(action === "washing" && !i.wash && { washed: day }), updated };
    });
    const result = { done: items.filter((i) => ids.has(i.id)).map((i) => i.name), unsure: named.filter((n) => !n.item).map((n) => n.said) };
    return { next: ids.size ? { ...c, items } : null, result };
  });
}
