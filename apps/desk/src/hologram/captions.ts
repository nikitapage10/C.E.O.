/**
 * The conversation follows the speech on a call (#952, Nikita 2026-11-06: "call captions don't scroll with long lines,
 * they truncate"): a line longer than the list scrolls at the pace it is spoken, so the words being said are the ones in
 * view. No "…" ever. Pure: the chat (skippy/SkippyDialog.tsx) measures the list and counts the speaking time.
 */

/** How fast the voice speaks, in characters a second (ElevenLabs' pace for Skippy, a little ahead rather than behind). */
export const SPEECH_CPS = 15;
/** How much of a line of `chars` characters has been said after `spokenMs` of speaking, 0 to 1. */
export function spokenShare(
  spokenMs: number,
  chars: number,
  cps = SPEECH_CPS,
): number {
  if (chars <= 0) return 1;
  return Math.max(0, Math.min(1, ((spokenMs / 1000) * cps) / chars));
}
