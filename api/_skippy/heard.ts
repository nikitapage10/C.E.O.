/**
 * What Nikita said, written properly (2026-12-23: "when I finish speaking, it cleans up my message with proper grammar
 * and punctuation", "it uses its memory... so it knows how to properly spell it"). The model that answers also hands
 * back his words set right, in the same call: it already holds his core card, the page and the conversation, so a
 * misheard name is matched by what it knows, with no second call and no wait.
 *
 * The model's version is only taken when it is still his message: most of his words are in it and it is about as long.
 * Anything else (an answer, a summary, an instruction slipped in) is dropped and his words stand as heard.
 *
 * Underscore folder: Vercel never serves it as a function.
 */

const words = (s: string) => s.toLowerCase().replace(/[’']/g, "").split(/[^\p{L}\p{N}]+/u).filter(Boolean);

/** Whether `clean` is `said` set right, not something else: three in four of his words kept, and no long additions. */
export function sameSaying(said: string, clean: string): boolean {
  const a = words(said);
  const b = words(clean);
  if (!a.length || !b.length) return false;
  if (b.length > a.length * 1.25 + 3 || b.length < a.length * 0.6) return false;
  const have = new Map<string, number>();
  for (const w of b) have.set(w, (have.get(w) ?? 0) + 1);
  let kept = 0;
  for (const w of a) {
    const n = have.get(w) ?? 0;
    if (n > 0) {
      kept++;
      have.set(w, n - 1);
    }
  }
  return kept >= a.length * 0.75;
}

/** The answer's `heard`, when it is his own message set right and differs from what was heard; else undefined. */
export function readHeard(answer: unknown, said: string): string | undefined {
  const raw = (answer && typeof answer === "object" ? (answer as { heard?: unknown }).heard : undefined) ?? "";
  if (typeof raw !== "string") return undefined;
  const clean = raw.replace(/\s+/g, " ").trim();
  if (!clean || clean === said.trim() || clean.length > 1_800 || /[<>]|https?:\/\//i.test(clean)) return undefined;
  return sameSaying(said, clean) ? clean : undefined;
}
