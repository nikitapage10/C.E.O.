/** The little moments an answer may call for (Moment.tsx draws them; api/_skippy/show.ts names them). */
export const MOMENTS = ["birthday", "congrats", "cheers"] as const;
export type MomentKind = (typeof MOMENTS)[number];
export const isMoment = (v: unknown): v is MomentKind => (MOMENTS as readonly unknown[]).includes(v);

/** Until Skippy names the moment himself: the plain cases, read from what he said. */
export function momentIn(said: string): MomentKind | null {
  if (/\bhappy (?:\w+ )?birthday\b/i.test(said)) return "birthday";
  if (/\bcongrat(?:s|ulations)\b/i.test(said)) return "congrats";
  if (/\bcheers\b[!.]|\ba toast\b/i.test(said)) return "cheers";
  return null;
}
