/** What an ingredient is to its dish. */
export type IngRole = "protein" | "carb" | "side" | "more";
/** [name, amount for one, unit, role] */
export type Ing = [string, number, string, IngRole];

export interface Recipe {
  id: string;
  name: string;
  /** Where it's from. */
  from: string;
  min: number;
  say: string;
  p: number;
  c: number;
  k: number;
  /** Grams of fat. */
  f: number;
  /** A quick lunch; every other dish is a dinner. */
  course?: "lunch";
  /** 0 mild to 3. */
  heat: number;
  ing: Ing[];
  /** Steps in someone's own words: shown as they are, with the dish beside them, in place of the acted-out ones. */
  written?: string[];
}

export interface StandIn {
  to: string;
  /** The amount for one, or null when it's a share (`k`) of what it replaces. */
  qty: number | null;
  k?: number | null;
  unit: string | null;
  note: string;
}

/** A dish as it's being cooked: how many, how big, how hot, and what stands in for what. */
export interface Plan {
  n: number;
  size: number;
  heat: number;
  sub: Record<string, StandIn | "out">;
}

export interface Line {
  name: string;
  now: string;
  role: IngRole;
  out: boolean;
  was: string | null;
  qty: number;
  unit: string;
  text: string;
}

/** What one line of a step looks like when it's acted out (acts3d.js). */
export interface Act {
  a: string;
  of: string[];
  [more: string]: unknown;
}

export interface StepLine {
  /** Its words, with {Name} where an ingredient is said with its amount and {Name~} without. */
  t: string;
  part: string;
  timers: [string, number][];
  cue: string;
  act: Act | null;
}

export interface Group {
  title: string;
  lines: StepLine[];
}

export interface Pic {
  /** Every line it stands for, in order. */
  on: number[];
  plays: { on: number[]; act: Act | null }[];
}

export interface BowlLook {
  base: string;
  prot: string | null;
  [more: string]: unknown;
}

export const RECIPES: Recipe[];
/** The fifty the server puts in his catalog (api/_haven/cookbook.ts). */
export const MORE: Recipe[];
/** What the heat setting turns up and down. */
export const HOTTEN: Set<string>;
export const BY: Record<string, Recipe | undefined>;
export function standIns(name: string, role: IngRole): StandIn[];
export function amount(qty: number, unit: string): string;
export function low(s: string): string;
export function say(l: Line): string;
export function lines(r: Recipe, plan: Plan): Line[];
export function macros(r: Recipe, plan: Plan): { p: number; c: number; k: number };
export function drawn(id: string): boolean;
export function bowlOf(r: Recipe, plan: Plan, show: string[], steam: boolean): BowlLook;
export function groupsOf(r: Recipe, plan: Plan): Group[];
export function picsOf(g: Group): Pic[];
