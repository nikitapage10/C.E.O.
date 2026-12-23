/**
 * The growth film's shape (#1352, plantCam.ts): the days there is a picture of and what was seen on each. Pure, so the
 * page reads it with the same code.
 *
 * Underscore folder: Vercel never serves it as a function.
 */

import { isPlantId, type PlantId } from "./plantShape.js";

export const CAM_SIGNS = ["droop", "yellow", "brown", "fallen"] as const;
export type CamSign = (typeof CAM_SIGNS)[number];
export const SIGN_WORDS: Record<CamSign, string> = { droop: "it looks droopy", yellow: "it has yellow leaves", brown: "it has new brown patches", fallen: "it dropped leaves" };

export interface FilmDay {
  day: string;
  /** Only the plants with something new to see; none is a day like the others. */
  seen: Partial<Record<PlantId, { sign: CamSign; note: string }>>;
  /** The plants a to-do was made for that day. */
  raised?: PlantId[];
}
export type Film = FilmDay[];

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

/** `{ days: [...] }` from anywhere, checked and in order; anything odd in it is dropped. */
export function readFilm(v: unknown): Film {
  const days = obj(v).days;
  return (Array.isArray(days) ? days : [])
    .map(obj)
    .filter((d): d is Record<string, unknown> & { day: string } => typeof d.day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d.day))
    .map((d): FilmDay => {
      const seen = Object.entries(obj(d.seen)).flatMap(([id, s]) => {
        const { sign, note } = obj(s);
        return isPlantId(id) && CAM_SIGNS.includes(sign as CamSign) ? [[id, { sign: sign as CamSign, note: typeof note === "string" ? note.replace(/[<>\s]+/g, " ").trim().slice(0, 120) : "" }] as const] : [];
      });
      const raised = Array.isArray(d.raised) ? d.raised.filter(isPlantId) : [];
      return { day: d.day, seen: Object.fromEntries(seen), ...(raised.length && { raised }) };
    })
    .sort((a, b) => (a.day < b.day ? -1 : 1));
}
