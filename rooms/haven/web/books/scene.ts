import type { Element, Look } from "./element.ts";

/**
 * One book's own scene (#1393; Nikita, 2026-12-30: "make it for each unique series or books, and utilize this style"): a moment of its story
 * with a creature of our own design in it, in the look of Dune's. The scenes themselves are kept in the private store
 * (api/_haven/scenes.ts) and only one is ever fetched: the one whose book is opened. This says what one is made of; world.ts, monkey.ts,
 * planes.ts and air.ts draw it.
 */

/** A number that moves: where it rests, its swings [how much, how fast, from where], what it does when [second, value], and pulses [how much, how fast, from where, how sharp]. */
export type Track = number | { v?: number; s?: readonly (readonly [number, number, number?])[]; k?: readonly (readonly [number, number])[]; p?: readonly (readonly [number, number, number, number])[] };
export type Spot3 = readonly [Track, Track, Track];
type RGB = readonly [number, number, number];

export type Body = "wrap" | "armor" | "sailor" | "space" | "marine" | "shirt" | "robe" | "coat" | "tee" | "gown" | "tux" | "leather" | "bare";
export type Hat = "helm" | "marine" | "sailor" | "wizard" | "band" | "bubble" | "crown" | "cap" | "beanie" | "tophat" | "horns" | "phones" | "halo" | "bowler" | "bandana" | "mane" | "bun";
export type Prop = "crook" | "spear" | "banana" | "paddle" | "flag" | "lantern" | "staff" | "sword" | "blaster" | "book" | "wand" | "mic" | "brush" | "hammer" | "bow" | "torch" | "lute" | "shield" | "key" | "coin" | "flower" | "towel" | "quill" | "axe" | "dagger" | "orb" | "stick" | "bomb" | "controller" | "cup";
export interface Dress {
  body: Body;
  cloth: string;
  sleeve: string;
  /** A second colour: belts, badges, the pattern. */
  trim?: string;
  legs?: string;
  hood?: string;
  cape?: string;
  wings?: string;
  hat?: Hat;
  hatColor?: string;
  face?: "goggles" | "beard" | "glasses" | "mask" | "scar";
  fur?: string;
  prop?: Prop;
  propColor?: string;
  tie?: string;
  boat?: string;
  /** Its own two feet, without shoes. */
  barefoot?: boolean;
  /** What only this one wears, sewn over the rest: on its body, its head, both upper arms, both forearms, both legs, and a thing of its own in its hand. */
  sewn?: { body?: readonly Patch[]; head?: readonly Patch[]; arm?: readonly Patch[]; cuff?: readonly Patch[]; leg?: readonly Patch[]; prop?: { box: readonly [number, number, number, number]; pieces: readonly Patch[] } };
}
/** A piece of felt: its outline, rounded through `r` steps (0 leaves it sharp), and its colour. With `line` it is a drawn line, with `glow` a light that wide, with `flat` it lies without a shadow, and with `say` it is lettering `line` high, in the middle of its place. */
export interface Patch { p: readonly (readonly [number, number])[]; c: string; r?: number; fur?: number; shine?: number; stitch?: string; line?: number; glow?: number; flat?: boolean; say?: string }

export type Act = "stand" | "point" | "swing" | "cast" | "cheer" | "row" | "ride" | "run" | "duck" | "read" | "shoot" | "fly" | "sit" | "talk" | "drum" | "strum" | "leap" | "sneak" | "hold" | "dance" | "beat" | "paint" | "wave";
export interface Player {
  dress: Dress;
  /** Where it is, in metres; with `on`, from that place of the scene's. Without a height it stands on the ground. */
  at: readonly [Track, Track | null, Track];
  on?: string;
  size?: number;
  /** Which way it leans and turns. */
  tilt?: Track;
  turn?: Track;
  /** What it does from each second on. */
  play: readonly (readonly [number, Act])[];
}
/** A thing cut from felt that isn't a monkey: each piece an outline and a colour, on a unit of its own. */
export interface Cut {
  box: readonly [number, number, number, number];
  at: readonly [Track, Track | null, Track];
  on?: string;
  size: Track;
  tilt?: Track;
  turn?: Track;
  thick?: number;
  /** Each part turns about `at`, slides by `move`, and comes and goes with `fade`. */
  layers: readonly { pieces: readonly Patch[]; at?: readonly [number, number]; swing?: Track; move?: readonly [Track, Track]; fade?: Track }[];
  fade?: Track;
  /** How far its foot, its sides and its head melt into the dark. */
  melt?: readonly [number, number, number];
}

export type PlaneKind = "rock" | "bone" | "wave" | "orb" | "fir" | "trunk" | "shard" | "pillar" | "tower" | "leaf" | "shelf" | "curtain" | "gear" | "column" | "grass" | "web";
export interface Set {
  kind: PlaneKind;
  far: string;
  mid: string;
  near: string;
  trim: string;
  /** What the two far layers are cut like. */
  /** What is painted on the cloth behind everything, in metres: x from -.5 to .5, y from 0 to .36. */
  sky?: readonly Patch[];
  back?: "hills" | "peaks" | "city" | "trees" | "none" | "ruins" | "waves";
}

export interface Scene {
  v: 1;
  /** What the button calls it. */
  name: string;
  look: Look;
  sun: RGB;
  /** The shade side of the cloud, its lit side, the sun, and what lights the shadows. */
  tone: { sky: RGB; cloud: RGB; lit: RGB; dark: RGB };
  ground: { kind: "dunes" | "peaks" | "cone" | "flat" | "hills" | "globe" | "stones" | "steps"; high?: number; seed?: number; water?: boolean };
  /** Moving places and numbers the shader and the puppets share, by name. */
  tracks?: Record<string, Spot3>;
  /** The bodies of `float air(vec3 p, inout vec3 glow)`, `vec3 land(vec3 p, vec3 n, float h, float g)`, `float solid(vec3 p)`, `vec3 skin(vec3 p, vec3 n)`, and anything they need before them. */
  air: string;
  land: string;
  solid?: string;
  skin?: string;
  more?: string;
  set: Set;
  cast: readonly Player[];
  cuts?: readonly Cut[];
  /** How thick the haze between the layers is, and how strong the shafts of light: 1 is usual. */
  haze?: number;
  shafts?: number;
  /** Where the light comes from, for the shafts. */
  lamp?: Spot3;
  /** The second a still picture shows. */
  best?: number;
}

/** What a book wears when it is opened: one of the shared worlds, or its own. */
export interface Worn { key: string; e: Element; scene: Scene | null }
export const plain = (e: Element): Worn => ({ key: e, e, scene: null });

export function track(k: Track | null | undefined, t: number): number {
  if (typeof k === "number") return k;
  if (!k) return 0;
  let y = k.v ?? 0;
  for (const [a, f, p = 0] of k.s ?? []) y += a * Math.sin(t * f + p);
  for (const [a, f, p, w] of k.p ?? []) y += a * (0.5 + 0.5 * Math.sin(t * f + p)) ** w;
  const keys = k.k ?? [];
  if (keys.length) {
    let i = 0;
    while (i < keys.length - 1 && keys[i + 1]![0] <= t) i++;
    const a = keys[i]!, b = keys[i + 1];
    const q = b ? Math.min(1, Math.max(0, (t - a[0]) / (b[0] - a[0] || 1))) : 0;
    y += b ? a[1] + (b[1] - a[1]) * q * q * (3 - 2 * q) : a[1];
  }
  return y;
}

/** Fetched once a visit, when its book comes forward. */
const kept = new Map<string, Promise<Scene | null>>();
export function sceneFor(key: string): Promise<Scene | null> {
  let got = kept.get(key);
  if (!got) {
    got = fetch(`/api/haven-library?scene=${encodeURIComponent(key)}`).then(async (r) => (r.ok ? ((await r.json()) as Scene) : null)).then((s) => (s?.v === 1 ? s : null)).catch(() => null);
    kept.set(key, got);
    // A failed one may be asked for again.
    void got.then((s) => !s && kept.delete(key));
  }
  return got;
}

/** Lets the page draw between slices of heavy work, so nothing stutters while a scene is made. */
export function pacer(slice = 5): () => Promise<void> | void {
  let from = performance.now();
  return () => {
    if (performance.now() - from < slice) return;
    return new Promise<void>((done) => setTimeout(() => { from = performance.now(); done(); }, 0));
  };
}
export type Pace = ReturnType<typeof pacer>;
