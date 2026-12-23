import { chapterNo, epLabel, isEpisode, isPosted, versionsOf, type DeskView, type Episode } from "./desk.ts";

/**
 * What waits on Nikita's eyes: chapters with a cut ready to watch that haven't posted or been approved for their slot, the next to go out first. Ads,
 * experiments and shelved chapters stay on the full desk.
 */
export const toReview = (episodes: readonly Episode[]): Episode[] => episodes.filter((e) => isEpisode(e) && !isPosted(e) && !e.bare && e.out?.state !== "approved" && !/^shelved\b/i.test(e.title) && e.stages.render?.status === "ready" && versionsOf(e.stages.render).length > 0).sort((a, b) => (a.out?.at ?? "9").localeCompare(b.out?.at ?? "9") || chapterNo(a) - chapterNo(b));

/** The render's notes that haven't gone to the Director yet. */
export const draftsOf = (view: Pick<DeskView, "notes">, episode: string) => view.notes.filter((n) => n.episode === episode && n.stage === "render" && n.state === "draft");

export { epLabel };
