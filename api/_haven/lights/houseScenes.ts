/**
 * The Haven's own scenes (#1351), starting with movie night: one tap (or "movie night" to Skippy) sets the whole house, and
 * "movie over" puts the lights back as they were. A scene is data (HOUSE_SCENES): the lights that stay lit, in what
 * look, and whether the TV comes on; every other light the Haven shows goes off. A new scene is one more entry.
 *
 *   sceneSaid(words)          which scene, and which end of it, a plain order names ("start movie night", "movie's over")
 *   startScene(lights, s, …)  the kept lights first, so the room is never fully dark, then the rest off; if none of the
 *                             kept ones answers, nothing goes off
 *   endScene(lights, …)       puts back each light the scene changed; one that doesn't take it stays to be tried again
 *
 * What each light was before is kept in the private store (./live.ts, `haven/scene-before.json`) before anything
 * switches, so any device can end the scene. It counts for SCENE_MS; after that the scene is over by itself and the
 * lights are left alone. A light only does what it says it can: a plain switch takes on and off and keeps its colour.
 * No line logged holds a name or an id.
 *
 * Underscore folder: Vercel never serves it as a function.
 */

import { isShown } from "./hidden.js";
import type { LightsKeep, LightsResult, LightsView, LookChange } from "./lights.js";

export interface HouseScene {
  key: string;
  /** What its button and Skippy call it, and what ends it. */
  name: string;
  end: string;
  /** The lights that stay lit, each by its name in the app, with the look it takes when it can. */
  keep: { label: string; is: RegExp; look?: { rgb: number; brightness: number } }[];
  /** Turns the TV on, once the SwitchBot app has an infrared remote for it. The end leaves the TV alone. */
  tv: boolean;
  /** Whole orders that start and end it (smoothed words, no full stop). */
  startSaid: RegExp;
  endSaid: RegExp;
}

const NIGHT = String.raw`(?:movie|film)[ -]?(?:night|time|mode)`;

export const HOUSE_SCENES: readonly HouseScene[] = [
  {
    key: "movie",
    name: "Movie night",
    end: "Movie over",
    keep: [
      { label: "the kitchen light", is: /^kitchen(?: lights?)?$/i },
      // A deep, dim green, the Studio lamps' own, low enough not to tint the screen.
      { label: "the island glow", is: /\bisland\b.*\b(?:under|glow)/i, look: { rgb: 0x00c846, brightness: 20 } },
    ],
    tv: true,
    startSaid: new RegExp(String.raw`^(?:(?:please|can you|could you|let's|lets|it's|its)\s+)?(?:(?:start|run|begin|set|set up|do|have|time for|turn on|put on|switch to|go to)\s+)?(?:(?:a|the|my|our)\s+)?${NIGHT}(?:\s+(?:scene|mode|on|now|please))*$`, "i"),
    endSaid: new RegExp(
      String.raw`^(?:(?:please|can you|could you)\s+)?(?:` +
        String.raw`(?:the\s+)?(?:movie|film|${NIGHT})(?:'s|s| is| has)?\s+(?:over|done|finished|ended|off)` +
        String.raw`|(?:end|stop|finish|cancel|exit|turn off|switch off)\s+(?:the\s+)?${NIGHT}(?:\s+(?:scene|mode))?` +
        String.raw`)(?:\s+(?:now|please))*$`,
      "i",
    ),
  },
];

/** How long a scene counts as running: past it, "movie over" leaves the lights alone. */
export const SCENE_MS = 12 * 3_600_000;

export interface SceneAsk {
  scene: HouseScene;
  end: boolean;
  /** The name its button carries for this end of it. */
  name: string;
}

/** The scene a plain order names, or null. The whole order, never a mention of it in passing. */
export function sceneSaid(words: string): SceneAsk | null {
  const t = words.replace(/[\u2018\u2019]/g, "'").replace(/[,.!?]+/g, " ").replace(/\s+/g, " ").trim();
  if (!t || t.length > 60) return null;
  for (const scene of HOUSE_SCENES) {
    if (scene.endSaid.test(t)) return { scene, end: true, name: scene.end };
    if (scene.startSaid.test(t)) return { scene, end: false, name: scene.name };
  }
  return null;
}

/** What a light was before the scene: its look only where the scene changes it. */
export interface Was {
  on: boolean;
  rgb?: number;
  kelvin?: number;
  brightness?: number;
}

export interface Before {
  scene: string;
  at: number;
  lights: Record<string, Was>;
}

/** The kept file, checked: a stored file is read as untrusted data. Null when no scene is running. */
export function beforeOf(raw: unknown, now: number): Before | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  if (typeof o.scene !== "string" || !HOUSE_SCENES.some((s) => s.key === o.scene)) return null;
  if (typeof o.at !== "number" || !(now - o.at < SCENE_MS)) return null;
  const lights: Record<string, Was> = {};
  const num = (v: unknown, lo: number, hi: number) => (typeof v === "number" && v >= lo && v <= hi ? Math.round(v) : undefined);
  for (const [id, v] of Object.entries(o.lights && typeof o.lights === "object" ? o.lights : {}).slice(0, 100)) {
    const w = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
    if (!/^[0-9a-f]{12}$/.test(id) || typeof w.on !== "boolean") continue;
    const rgb = num(w.rgb, 0, 0xffffff), kelvin = num(w.kelvin, 1000, 10000), brightness = num(w.brightness, 1, 100);
    lights[id] = { on: w.on, ...(rgb !== undefined && { rgb }), ...(kelvin !== undefined && { kelvin }), ...(brightness !== undefined && { brightness }) };
  }
  return { scene: o.scene, at: o.at, lights };
}

/** What a scene needs of the lights (./lights.ts Lights). */
export interface SceneLights {
  view(): Promise<LightsView>;
  set(id: string, on: boolean): Promise<LightsResult>;
  look(id: string, change: LookChange): Promise<LightsResult>;
  /** A light's colour, white and brightness as its vendor last gave them. */
  rawLook(id: string): Omit<Was, "on">;
}

const list = (names: string[]) => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);
const upper = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** The one remote that is the TV: the only one, else the only one named for it. Never a guess between two. */
export function tvRemote(remotes: LightsView["remotes"]): string | null {
  const tvs = remotes.filter((r) => /\bTV\b/i.test(r.type));
  if (tvs.length === 1) return tvs[0]!.id;
  const lg = tvs.filter((r) => /\b(?:lg|c5|living)\b/i.test(r.name));
  return lg.length === 1 ? lg[0]!.id : null;
}

export async function startScene(l: SceneLights, scene: HouseScene, before: Before | null, keep: LightsKeep, now: number): Promise<LightsResult> {
  const view = await l.view();
  const shown = view.lights.filter((x) => isShown(x.name));
  const kept = scene.keep.map((k) => ({ ...k, light: shown.find((x) => k.is.test(x.name.trim())) }));
  const rest = shown.filter((x) => !kept.some((k) => k.light?.id === x.id) && x.on !== false);

  // As the lights were before the first scene of the evening: running it again never keeps the scene's own state.
  const was: Record<string, Was> = { ...before?.lights };
  for (const { light, look } of kept)
    if (light && light.on !== null && !was[light.id] && (light.on === false || (look && light.look))) was[light.id] = { on: light.on, ...(look && light.look && l.rawLook(light.id)) };
  for (const x of rest) if (x.on === true && !was[x.id]) was[x.id] = { on: true };
  await keep.write({ scene: scene.key, at: now, lights: was } satisfies Before);

  const set: Record<string, boolean> = {};
  const missed: string[] = [];
  const lit = await Promise.all(
    kept.map(async ({ light, look, label }) => {
      if (!light?.online || (light.on !== true && !(await l.set(light.id, true)).ok)) return null;
      set[light.id] = true;
      if (look && light.look?.color) await l.look(light.id, { rgb: look.rgb });
      if (look && light.look?.brightness) await l.look(light.id, { brightness: look.brightness });
      return label;
    }),
  );
  const on = lit.filter((x): x is string => !!x);
  missed.push(...kept.map((k) => k.label).filter((x) => !on.includes(x)));
  if (!on.length) {
    // Nothing to see by: leave the rest lit, and the scene isn't running.
    await keep.write(before);
    return { ok: false, code: "vendor", say: `${upper(list(missed))} didn't answer, so I left the lights alone.` };
  }
  await Promise.all(
    rest.map(async (x) => {
      if (x.online && (await l.set(x.id, false)).ok) set[x.id] = false;
      // One that's already unreachable and unknown isn't news unless it was last seen on.
      else if (x.online || x.on === true) missed.push(x.name || "one light");
    }),
  );
  // Only as the scene begins: an infrared remote can't say whether the TV is on, and a second press may turn it off.
  const tv = scene.tv && before?.scene !== scene.key ? tvRemote(view.remotes) : null;
  const tvOn = tv ? (await l.set(tv, true)).ok : false;
  if (tv && !tvOn) missed.push("the TV");
  return { ok: true, set, say: `${scene.name}: ${list([...on, ...(tvOn ? ["the TV"] : [])])} on, the rest off.${missed.length ? ` ${upper(list(missed))} didn't answer.` : ""}` };
}

export async function endScene(l: SceneLights, scene: HouseScene, before: Before | null, keep: LightsKeep): Promise<LightsResult> {
  if (before?.scene !== scene.key) return { ok: false, code: "unknown", say: `${scene.name} isn't running, so there's nothing to put back.` };
  const view = await l.view();
  const set: Record<string, boolean> = {};
  const left: Record<string, Was> = {};
  const missed: string[] = [];
  const back = (on: boolean) =>
    Promise.all(
      Object.entries(before.lights).map(async ([id, w]) => {
        const x = view.lights.find((y) => y.id === id);
        if (!x || w.on !== on) return;
        const steps: (() => Promise<LightsResult>)[] = [];
        // A look goes back while the light is on; a light that was off goes off last, its old look kept for next time.
        if (w.rgb !== undefined) steps.push(() => l.look(id, { rgb: w.rgb! }));
        else if (w.kelvin !== undefined) steps.push(() => l.look(id, { kelvin: w.kelvin! }));
        if (w.brightness !== undefined) steps.push(() => l.look(id, { brightness: w.brightness! }));
        if (on && x.on !== true) steps.unshift(() => l.set(id, true));
        if (!on) steps.push(() => l.set(id, false));
        for (const step of x.online ? steps : [async () => ({ ok: false }) as LightsResult]) {
          if ((await step()).ok) continue;
          left[id] = w;
          missed.push(x.name || "one light");
          return;
        }
        set[id] = on;
      }),
    );
  // Lights on before lights off, so the room is never dark on the way.
  await back(true);
  await back(false);
  await keep.write(missed.length ? { ...before, lights: left } : null);
  if (missed.length) return { ok: true, set, say: `${scene.end}: ${list(missed)} didn't answer. Try again in a moment; the rest is back as it was.` };
  return { ok: true, set, say: `${scene.end}: the lights are back as they were.` };
}
