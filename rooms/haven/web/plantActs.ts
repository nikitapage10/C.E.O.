import * as THREE from "three";
import type { PetMode } from "../../../apps/world/src/pets/types.ts";
import { V, clamp, lerp, rnd } from "@ceo/engine/web/home/leaves.ts";
import { props, smooth, wither, type PropKit, type Toy } from "./plantProps.ts";
import { createShow, type Key, type Spot } from "./plantShows.ts";
import { DARK, skyline, sparks, type Sky } from "./plantSpectacle.ts";
import type { StageId } from "./plantStage.ts";
import { movers, weld } from "./plantWeld.ts";

/**
 * The tales acted out (#1352, Nikita 2026-12-23): while a tale is read the light goes down, a ring comes up round the
 * plinth, and the story goes by on it, each thing carried in from one side and off at the other. The camera stays put.
 * Everything here is a function of the recording's own time, so it can be paused, resumed or run back.
 *
 * What happens when is not here: a tale's `cues` (seconds by name) are filed with its recording, privately, next to the
 * words they belong to. A cue the recording doesn't have never comes, and what waits for it stays off.
 */

/** What the noble does: all 0 for as they are, `grow` and `show` 1. */
export interface Mood { dry: number; droop: number; grow: number; yaw: number; nod: number; lean: number; squash: number; show: number; night: number; warm: number }
export interface CatMark { x: number; y: number; z: number; heading: number; mode: PetMode; speed: number; up: number; paw: number }
export interface Act {
  /** For a page that keeps still: the moment to show for a time `t`, a picture held until the next one. */
  picture: (t: number) => number;
  group: THREE.Group;
  mood: (t: number) => Mood;
  /** Where the small prince is, once he has come in; null while he is off. */
  cat: (t: number) => CatMark | null;
  step: (t: number, time: number) => void;
  /** The coloured light on the set: its colour and place are written to `at`, and its power is the answer. */
  lamp: (t: number, time: number, at: THREE.PointLight) => number;
  /** How hard the picture is shaking, about -1 to 1, and how far the camera leans in, 0 to 1. */
  shake: (t: number) => number;
  push: (t: number) => number;
}
/** The ring: its height from the plinth's top, the floor's, its two edges, the plinth's own radius, and the frame the camera keeps. */
export interface Ring { y: number; floor: number; r0: number; r1: number; rim: number; eye: number; tall: number }

interface Step { at: string; after?: number; a: number; r?: number; y?: number; mode?: PetMode; face?: number; up?: number }

const COME = 1.7, GO = 1.5, SWEEP = 1.5, PACE = 0.3;
const TAU = Math.PI * 2;

export function createAct(id: StageId, kit: PropKit, ring: Ring, cues: Readonly<Record<string, number>>, secs: number): Act {
  const group = new THREE.Group(), P = props(kit), mid = (ring.r0 + ring.r1) / 2;
  const C = (name: string) => (name === "start" ? 0 : name === "end" ? secs + 99 : (cues[name] ?? Infinity));
  const track = (list: Key[], from: number, long = 2.2) => (t: number) => list.reduce((v, [cue, to, after = 0]) => lerp(v, to, smooth((t - C(cue) - after) / long)), from);
  const steps: ((t: number, time: number) => void)[] = [];

  /* ── knocks: each rings for a moment and dies away ── */
  const hits: { t: number; k: number }[] = [];
  const hit = (cue: string, after = 0, k = 1) => void hits.push({ t: C(cue) + after, k });
  const ringing = (t: number, rate: number, fade: number) => hits.reduce((v, h) => { const u = t - h.t; return u < 0 || u > 2 ? v : v + h.k * Math.exp(-u * fade) * Math.sin(u * rate + 1.2); }, 0);
  /** The breath drawn just before a knock, and the start it gives those standing by, 0 to about 1. */
  const before = (t: number) => hits.reduce((v, h) => { const u = (h.t - t) / 0.42; return u <= 0 || u >= 1 ? v : Math.max(v, Math.min(1, h.k) * Math.sin(Math.PI * u) ** 2); }, 0);
  const start = (t: number, late: number) => hits.reduce((v, h) => { const u = (t - h.t - late) / 0.38; return u <= 0 || u >= 1 ? v : Math.max(v, Math.min(1, h.k) * Math.sin(Math.PI * u)); }, 0);
  /** Who comes on, when and where, for the noble to look at; the last to come has the noble's eye for a while. */
  const comers: { t: number; a: number }[] = [];
  const glance = (t: number) => comers.reduce((v, c) => { const u = t - c.t; return u < 0 || u > 6 ? v : lerp(v, 0.34 * Math.sin(c.a), smooth(u / 0.9) * (1 - smooth((u - 3.6) / 1.6))); }, 0);

  /** Brings a toy on at one cue and takes it off at another; `a` is where on the ring, 0 at the front, + to the right. */
  const on = (from: string, till: string, { a, r = mid, y = 0, k = 1, turn }: Spot, toy: Toy, move?: (o: THREE.Group, s: number, time: number) => void) => {
    const hold = new THREE.Group();
    hold.add(toy.g);
    hold.visible = false;
    group.add(hold);
    // What comes in along the floor comes in a hop, lands with a thump and a puff of dust, and leaves with a skip.
    const heavy = a !== undefined && r > 0.05 && y < 0.05 && y > -0.05, dust = heavy ? sparks({ n: 16, dir: [0, 0.35, 0], spread: 1, speed: 0.22, drag: 2, life: 0.9, over: 0.02, size: 0.075, swell: 1.3, colors: [0x9a8f82, 0x6a6258, 0x2c2926], opacity: 0.4, shape: "smoke" }) : null;
    if (dust) hold.add(dust.m);
    // Whoever is alive can't stand quite still: they sway, gossip in little hops, and jump at a bang.
    const alive = (toy.g.userData.alive as number | undefined) ?? 0, own = rnd(0, 20), pace = rnd(0.8, 1.25);
    if (heavy && Number.isFinite(C(from)) && Math.abs(a!) < 2) comers.push({ t: C(from) + 0.5, a: a! });
    steps.push((t, time) => {
      const s = t - C(from) + 0.5, left = t - C(till), k1 = smooth(s / COME), k0 = smooth(left / GO), land = s - COME * 0.86;
      hold.visible = s > 0 && left < GO;
      if (!hold.visible) return;
      if (a === undefined) {
        hold.position.set(0, y, 0);
        hold.scale.setScalar(k);
      } else {
        const w = a - (1 - k1) * SWEEP + k0 * SWEEP;
        hold.position.set(Math.sin(w) * r, ring.y + y * k1 - (1 - k1) * 0.08 - k0 * 0.08, Math.cos(w) * r);
        hold.rotation.y = turn ?? w * 0.45;
        const hop = heavy ? 0.13 * Math.sin(Math.PI * clamp(s / (COME * 0.86), 0, 1)) + 0.1 * Math.sin(Math.PI * k0) : 0, thump = land > 0 ? Math.exp(-land * 5) * Math.cos(land * 15) * (heavy ? 0.2 : 0.09) : -0.12 * Math.sin(Math.PI * k1);
        hold.position.y += hop;
        hold.rotation.z = heavy ? 0.5 * k0 * k0 : 0;
        const grow = k * Math.max(0.001, k1 * (1 - k0));
        hold.scale.set(grow * (1 + 0.55 * thump), grow * (1 - thump), grow * (1 + 0.55 * thump));
        dust?.set(land);
        if (alive && land > 0.4) {
          const w = t * pace + own, talk = smooth((Math.sin(w * 0.9) + Math.sin(w * 0.37 + 2) - 0.55) * 1.6), live = alive === 1 ? 1 : 0.6;
          hold.position.y += live * (0.011 * talk * Math.abs(Math.sin(w * 5.2)) + 0.04 * start(t, 0.05 + 0.02 * (own % 5)));
          hold.rotation.z += live * (0.035 * Math.sin(w * 1.3) + 0.075 * talk * Math.sin(w * 5.2));
          hold.rotation.y += live * 0.3 * Math.sin(w * 0.55) * (1 - talk);
        }
      }
      toy.step?.(s, time);
      move?.(toy.g, s, time);
    });
  };
  /** Something in the air round the plant, from its cue to another. */
  const air = (from: string, till: string, toy: Toy, y = 0, after = 0) => {
    toy.g.position.y = y;
    toy.g.visible = false;
    group.add(toy.g);
    steps.push((t, time) => { const s = t - C(from) - after; toy.g.visible = s > 0 && t < C(till); if (toy.g.visible) toy.step?.(s, time); });
  };
  const once = (cue: string, after: number, long: number, toy: Toy, y = 0) => {
    toy.g.position.y = y;
    toy.g.visible = false;
    group.add(toy.g);
    steps.push((t, time) => { const s = t - C(cue) - after; toy.g.visible = s > 0 && s < long; if (toy.g.visible) toy.step?.(s, time); });
  };
  const since = (from: string, cue: string, long: number) => (s: number) => clamp((s - 0.5 + C(from) - C(cue)) / long, 0, 1);

  /* ── the small prince: walks the ring from mark to mark, and looks at what he came for ── */
  let marks: Step[] = [];
  const cat = (t: number): CatMark | null => {
    if (!marks.length || t < C(marks[0]!.at) + (marks[0]!.after ?? 0)) return null;
    const place = (when: number) => {
      let a = marks[0]!.a, r = marks[0]!.r ?? mid, y = marks[0]!.y ?? ring.y, m = marks[0]!, going = 0;
      for (const n of marks.slice(1)) {
        const t0 = C(n.at) + (n.after ?? 0);
        if (when < t0) break;
        const r1 = n.r ?? mid, y1 = n.y ?? ring.y, d = Math.max(0.05, Math.abs(n.a - a) * (r + r1) * 0.5 + Math.abs(r1 - r)), u = clamp((when - t0) / (d / PACE), 0, 1);
        const jump = Math.abs(y1 - y) > 0.01 ? smooth(u * 3 - 1.4) : u;
        a = lerp(a, n.a, u); r = lerp(r, r1, u); y = lerp(y, y1, jump) + (Math.abs(y1 - y) > 0.01 ? 0.06 * Math.sin(Math.PI * jump) : 0);
        m = n; going = u < 1 ? 1 : 0;
      }
      return { x: Math.sin(a) * r, z: Math.cos(a) * r, y, m, going, a };
    };
    const p = place(t), q = place(t + 0.12);
    // Off for good once his last mark is reached, if that is round the back.
    if (!p.going && p.m === marks.at(-1) && Math.abs(p.a) > 2) return null;
    const heading = p.going ? Math.atan2(q.x - p.x, q.z - p.z) : (p.m.face ?? p.a + Math.PI);
    return { x: p.x, y: p.y, z: p.z, heading, mode: p.going ? "walk" : (p.m.mode ?? "sit"), speed: p.going ? PACE : 0, up: p.going ? 0 : (p.m.up ?? 0.8), paw: 0 };
  };

  let mood: (t: number) => Partial<Mood> = () => ({});

  if (id === "pothos") {
    // The first lady, watered to death with love; then the second, who comes in a cart and would rather be asked.
    const water = track([["pour", 0.3], ["more", 0.75], ["love", 1.05], ["drown", 1.2]], 0, 3.4);
    const base = C("start");
    air("start", "cart", P.drowning((s) => water(s + base), (s) => smooth((s + base - C("drown")) / 3)), 0);
    air("start", "cart", P.fall({ n: 60, color: 0xeaf2ff, size: 0.05, r: 0.55, top: 1.1, speed: 0.12, kind: "flake" }), ring.y);
    on("pour", "drown", { a: 1.2, r: 0.2, y: 0.62, turn: 0, k: 1.2 }, P.can(1, 0.12));
    on("more", "drown", { a: -1.2, r: 0.2, y: 0.68, turn: 0 }, P.can(-1, 0.16));
    on("love", "drown", { a: 0.95, r: 0.225, y: 0.84, turn: 0 }, P.can(1, 0.3));
    const rider = P.sprout("marble", { crown: true, tall: 0.12 });
    on("cart", "gate", { a: 0.25, turn: 0 }, P.cart(rider.g), (_o, s) => rider.g.scale.setScalar(Math.max(0.001, 1 - smooth(since("cart", "step", 1.2)(s)))));
    const swing = (s: number) => { const u = s - 0.5 + C("gate") - C("wind"); return u < -0.5 ? 0 : 0.55 + 0.45 * Math.sin(u * 1.5); };
    on("gate", "palace", { a: -0.85, k: 1.15 }, P.gate(swing));
    air("wind", "palace", P.wind(0.7), ring.y);
    air("palace", "end", P.palace(0.33, 0.5), -0.12);
    [0x8e2f5c, 0x2f5a8e, 0x3f7a4a].forEach((c, i) => on("dukes", "end", { a: 0 }, { g: P.figure(c, "coronet") }, (o, s) => {
      // Up the plinth by her hair, one after another, and never quite there.
      const u = clamp((s - 0.8 - i * 1.3) / 15, 0, 1), a = -0.75 + i * 0.75, r = lerp(0.03, -mid + 0.125, smooth(u * 4)), h = smooth((u - 0.12) / 0.88);
      o.position.set(Math.sin(a) * (mid + r) * (u > 0 ? 1 : 0.8), h * (-ring.y - 0.07 - i * 0.03) + 0.008 * Math.abs(Math.sin(s * 5 + i)) * (u < 1 ? 1 : 0), Math.cos(a) * (mid + r) - mid);
      o.rotation.set(0, a + Math.PI * smooth(u * 5), 0.14 * Math.sin(s * 5 + i) * (u < 1 ? 1 : 0.2));
      o.scale.setScalar(1.35);
    }));
    mood = (t) => ({
      show: track([["step", 1, 0.2]], 0, 1.6)(t), grow: track([["gate", 0.8], ["palace", 1, 1], ["hair", 1.08]], 0.86)(t), droop: track([["wind", 0.6], ["palace", 0]], 0)(t),
      night: track([["cart", 0], ["moon", 0.35]], 0.35)(t), lean: t > C("wind") && t < C("palace") ? (0.09 * Math.sin(t * 5) - 0.24 - 0.1 * Math.sin(t * 1.3)) * smooth((t - C("wind")) * 1.5) : 0, warm: track([["cart", 0], ["sunny", 1], ["palace", 0]], 0)(t),
    });
  } else if (id === "philodendron") {
    // Everyone falls but him. Then a post by the books, a glimpse of a lady, and a very long ribbon.
    [["split", 1.0], ["frond", -1.0], ["marble", 1.75]].forEach(([skin, a], i) => {
      const p = P.sprout(skin as "split", { crown: true, tall: 0.15, pot: [0x585c62, 0xb98d55, 0x8c2f3b][i]! });
      on("kings", "squire", { a: a as number, k: 1.25 }, p, (o, s) => {
        const d = since("kings", i === 1 ? "queens" : "withered", 2.4)(s - i * 0.25);
        wither(p.mat, d, d * 0.95); o.rotation.z = smooth(d * 1.3 - 0.3) * (i % 2 ? 1.25 : -1.25);
        if (p.crown) { p.crown.position.y = lerp(0.22, 0.06, smooth(d * 1.4 - 0.4)); p.crown.position.x = 0.07 * smooth(d * 1.4 - 0.4); }
      });
    });
    on("breakfast", "squire", { a: 0.12, k: 1.15 }, P.teacup());
    on("squire", "called", { a: -0.95, k: 1.5 }, P.bookcase());
    on("read", "called", { a: 0.72, k: 1.35 }, P.tome());
    air("called", "end", P.palace(0.33, 0.5), -0.12);
    air("called", "end", P.mist(0.4, 0.3), ring.y);
    const high = 0.44, lady = P.sprout("marble", { crown: true, trail: 3, tall: 0.15 });
    on("lady", "end", { a: 1.05, r: 0.44 }, P.column(high));
    on("lady", "end", { a: 1.05, r: 0.44, y: high, k: 1.15 }, lady);
    on("quest", "climb", { a: 0.6, r: 0.4, y: 0.62 }, P.heart());
    on("knows", "end", { a: 1.05, r: 0.44, y: high + 0.33, k: 0.8 }, P.heart());
    const far = V(Math.sin(1.05) * 0.4, ring.y + high + 0.17, Math.cos(1.05) * 0.4), pts = [V(0.02, 0.13, 0.05), V(-0.1, 0.26, 0.08), V(-0.26, 0.4, 0.06)];
    for (let i = 0; i <= 14; i++) { const u = i / 14; pts.push(V(lerp(-0.26, 0.34, u), 0.45 - 0.075 * Math.abs(Math.sin(u * Math.PI * 3)), 0.08 + 0.04 * Math.sin(u * 6))); }
    pts.push(far.clone().add(V(-0.03, 0.07, 0.02)), far.clone().add(V(-0.035, 0.035, 0.03)));
    air("climb", "end", P.ribbon(pts, (s) => smooth(s / Math.max(6, C("knows") - C("climb")))), 0);
    on("patrol", "end", { a: 0 }, { g: P.figure(0x2e5a41, "helm") }, (o, s) => {
      const a = -0.9 + 0.75 * (1 - Math.cos(s * 0.5)), way = Math.sin(s * 0.5) >= 0 ? 1 : -1;
      o.position.set(Math.sin(a) * mid, 0.004 * Math.abs(Math.sin(s * 6)), Math.cos(a) * mid - mid); o.rotation.set(0, a + (way * Math.PI) / 2, 0.05 * Math.sin(s * 6)); o.scale.setScalar(1.6);
    });
    mood = (t) => ({
      lean: 0.03 * Math.sin(t * 1.1) + track([["withered", 0.08], ["squire", 0]], 0, 1)(t) * Math.sin(t * 2.4) + track([["lady", -0.1], ["climb", 0]], 0)(t), night: track([["squire", 0.55], ["called", 0]], 0.15)(t),
      droop: track([["squire", 0.22], ["called", 0]], 0)(t), grow: track([["squire", 0.92], ["called", 1.04]], 1)(t),
    });
  } else if (id === "fig") {
    // Proud in the hall, small in the dark, cut to the bone; and then one leaf.
    for (const a of [-1.25, 1.25]) on("start", "sent", { a, r: ring.r1 - 0.03 }, P.column(0.5));
    on("king", "sent", { a: -0.8, k: 1.35 }, P.sprout("split", { crown: true, tall: 0.17, pot: 0x585c62 }));
    on("queen", "sent", { a: 0.8, k: 1.35 }, P.sprout("frond", { crown: true, tall: 0.17, pot: 0xb98d55 }));
    marks = [{ at: "prince", a: -2.6 }, { at: "prince", a: -0.35, up: 0 }, { at: "looks", a: 0.3 }, { at: "sent", a: 2.8 }];
    on("lamp", "home", { a: -0.62, k: 1.25, turn: Math.PI }, P.lamp());
    air("dark", "home", P.dark(0.46, 0.95, (s) => smooth(s / 3)), ring.y);
    air("leaves", "sprout", P.fall({ n: 16, color: 0x8a6a2c, size: 0.1, r: 0.4, top: 0.95, speed: 0.1 }), ring.y);
    on("surgeons", "home", { a: 0.85, r: 0.36, y: 0.52, k: 1.5 }, P.scissors());
    on("surgeons", "home", { a: -0.9, r: 0.36, y: 0.7, k: 1.25 }, P.scissors());
    air("home", "end", P.palace(0.4, 0.74), ring.y + 0.02);
    air("home", "end", P.mist(0.42, 0.34), ring.y);
    air("sprout", "end", P.newLeaf(0.15), 0.865);
    on("chair", "end", { a: 0.72, k: 1.35 }, P.chair());
    mood = (t) => ({
      grow: track([["sent", 1], ["home", 0.94], ["sprout", 1]], 1.04)(t), droop: track([["sent", 0.15], ["dark", 0.5], ["cut", 0.8], ["home", 0.55], ["sprout", 0]], 0, 4)(t), dry: track([["leaves", 0.35], ["cut", 0.5], ["home", 0.3], ["sprout", 0]], 0, 5)(t),
      night: track([["sent", 0.35], ["dark", 0.68], ["home", 0.15], ["sprout", 0]], 0, 3)(t), lean: t > C("surgeons") && t < C("home") ? 0.008 * Math.sin(t * 19) : 0, warm: track([["sprout", 0.8]], 0)(t),
    });
  } else if (id === "snake") {
    // A dragon in a very small pot takes a sofa, meets a curse and a prince, and outgrows his cave.
    on("sofa", "curse", { a: -0.95, r: 0.46, k: 1.35 }, P.sofa(true));
    on("mirror", "curse", { a: 0.95, r: 0.46, k: 1.25 }, P.screen(true));
    air("curse", "prince", P.mould(0.12, 0.225, (s) => smooth(s / 5) * (1 - smooth((s + C("curse") - C("brave")) / 5))), 0.004);
    air("curse", "prince", P.mould(ring.r0 + 0.01, ring.r1 - 0.02, (s) => smooth((s - 1) / 6) * (1 - smooth((s + C("curse") - C("brave")) / 5))), ring.y + 0.004);
    [-1.15, -0.72, 0.75, 1.15].forEach((a, i) => on("court", "prince", { a, k: 1.3 }, { g: P.figure([0x7a3b6e, 0x3b5f7a, 0x8a6a2c, 0x4a7a4a][i]!, i % 2 ? "coronet" : "hood") }, (o, s) => { const u = smooth((s - 1.6) / 1.4) * (1 - smooth((s + C("court") - C("brave")) / 2)); o.position.set(0, 0, 0.045 * u); o.rotation.set(0.0, Math.PI, 0.05 * Math.sin(s * 14 + i) * u); const f = Math.max(0, s - 0.5 + C("court") - C("spice") - 6.05); if (f) { o.position.set((a > 0 ? 1 : -1) * 0.45 * f, 1.1 * f - 0.9 * f * f, 0.5 * f); o.rotation.set(f * 8, Math.PI, f * 6); o.visible = f < 1.6; } else o.visible = true; }));
    on("brave", "prince", { a: 0.42, r: 0.24, y: -ring.y, k: 1.2 }, P.brush());
    on("spice", "prince", { a: -0.5, r: 0.28, y: -ring.y + 0.02, k: 1.15 }, P.shaker());
    marks = [{ at: "prince", a: 2.7 }, { at: "prince", a: 0.5 }, { at: "yawn", a: 0.44, up: 1 }, { at: "shelf", a: -2.8 }];
    on("shelf", "cave", { a: -0.95, k: 1.4 }, P.bookcase());
    on("cave", "end", { a: 0.95, r: 0.46, k: 1.4 }, P.machine());
    on("bigger", "end", { a: -0.9, r: 0.46, k: 1.25 }, P.bigPot());
    mood = (t) => ({
      grow: track([["sofa", 0.62], ["curse", 0.66], ["shelf", 0.74], ["cave", 0.85], ["grown", 1.06, 0]], 0.5, 4)(t), yaw: track([["away", 1.15], ["shelf", 0]], 0, 1.4)(t), dry: 0, droop: track([["curse", 0.06], ["brave", 0]], 0)(t),
      night: track([["curse", 0.6], ["brave", 0.25], ["prince", 0], ["cave", 0.35]], 0.25)(t), lean: t > C("push") && t < C("push") + 9 ? 0.012 * Math.sin(t * 23) : 0, warm: track([["bigger", 0.8]], 0)(t),
    });
  } else if (id === "zz") {
    // A deep well, a dragon with poor teeth, a packed case, and a quiet life.
    on("start", "beside", { a: -0.85, r: 0.43, k: 1.3 }, P.well());
    [0.72, 1.2, 1.7].forEach((a, i) => { const p = P.sprout((["marble", "split", "frond"] as const)[i]!, { crown: true, tall: 0.13 }); on("asking", "beside", { a, k: 1.15 }, p, (o, s) => { wither(p.mat, 0.45, 0.6); o.rotation.z = 0.16 * Math.sin(s * 2.1 + i * 2); }); });
    on("beside", "prince", { a: -1.0, r: 0.47, k: 1.3 }, P.sofa());
    const dragon = P.sprout("sword", { tall: 0.17, pot: 0x2b3f66 });
    for (const s of [-1, 1]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.0062, 12, 8), new THREE.MeshBasicMaterial({ color: 0xffa01c, toneMapped: false })); e.position.set(s * 0.015, 0.13, 0.03); e.scale.set(1.5, 0.8, 0.4); dragon.g.add(e); }
    on("beside", "prince", { a: 0.85, k: 1.5 }, dragon, (o, s) => { const u = smooth(since("beside", "teeth", 1)(s)) * (1 - smooth(since("beside", "polish", 1.2)(s))); o.scale.setScalar(1 + 0.18 * u); o.rotation.z = 0.05 * u * Math.sin(s * 15); });
    on("polish", "prince", { a: 0.2, r: 0.26, y: -ring.y + 0.16, k: 0.9 }, P.brush());
    marks = [{ at: "prince", a: 2.7 }, { at: "prince", a: 0.62 }, { at: "study", a: -2.8 }];
    on("packed", "now", { a: 0.05, k: 1.3 }, P.suitcase());
    on("study", "now", { a: -0.9, r: 0.46, k: 1.3 }, P.screen());
    on("now", "end", { a: -1.0, r: 0.46, k: 1.35 }, P.bookcase());
    on("now", "end", { a: 1.0, r: 0.46, k: 1.35 }, P.machine());
    [0.5, -0.45, 0.05].forEach((a, i) => on("fell", "end", { a, r: mid + (i % 2) * 0.03 }, P.crown(), (o, s) => { const u = clamp((s - 0.5 - i * 1.4) / 0.9, 0, 1); o.position.y = 0.6 * (1 - u * u) + 0.03; o.rotation.set(1.25 * u + 0.2, s < 0.5 + i * 1.4 + 0.9 ? s * 2 : i * 2, 0.4); o.visible = u > 0; }));
    air("stem", "end", P.fall({ n: 26, color: 0xc8ffd8, size: 0.045, r: 0.34, top: 0.7, speed: 0.1, kind: "flake", up: true }), 0.05);
    mood = (t) => ({ grow: track([["beside", 0.9], ["now", 0.98], ["stem", 1.1]], 0.88, 4)(t), night: track([["beside", 0.35], ["prince", 0.05], ["study", 0.35], ["now", 0.1]], 0.55)(t), lean: 0.012 * Math.sin(t * 0.8), nod: track([["teeth", 0.09], ["polish", 0]], 0, 1.2)(t) });
  } else if (id === "strelitzia") {
    // The high country at sunset; a trumpet; a bow; a cupboard of glass; and a kind house, with one leaf rolled up in it.
    on("queen", "glass", { a: 0.95, r: 0.45, k: 1.75 }, P.sprout("frond", { crown: true, tall: 0.18, pot: 0xb98d55 }));
    on("queen", "trumpets", { a: 0.5, r: 0.42, y: 0.42 }, P.heart());
    on("trumpets", "books", { a: -1.0, r: 0.44, k: 1.45 }, P.trumpet(1));
    on("trumpets", "books", { a: 1.35, r: 0.5, k: 1.45 }, P.trumpet(-1));
    marks = [{ at: "prince", a: 2.7 }, { at: "prince", a: 0.05, up: 1 }, { at: "glass", a: -2.8 }];
    on("books", "glass", { a: -0.85, k: 1.4 }, P.tome());
    air("glass", "lifted", P.palace(0.47, 1.0), ring.y + 0.02);
    air("fade", "lifted", P.fall({ n: 12, color: 0xd9a92e, size: 0.16, r: 0.42, top: 1.2, speed: 0.11 }), ring.y);
    on("chamber", "end", { a: -0.72, k: 1.5, turn: Math.PI }, P.lamp(1.3));
    on("tonic", "end", { a: 0.75, k: 1.6 }, P.bottle());
    air("newleaf", "end", P.newLeaf(0.1), 0.93);
    mood = (t) => ({
      droop: track([["glass", 0.35], ["fade", 0.8], ["chamber", 0.5], ["newleaf", 0.1]], 0, 5)(t), dry: track([["fade", 0.4], ["chamber", 0.22], ["newleaf", 0.05]], 0, 5)(t), nod: track([["bow", 0.2], ["glass", 0]], 0)(t),
      night: track([["glass", 0.5], ["fade", 0.7], ["lifted", 0.3], ["chamber", 0.25]], 0.1, 3)(t), warm: track([["sunset", 1], ["trumpets", 0.3], ["glass", 0], ["chamber", 1]], 0.2, 3)(t), grow: track([["fade", 0.95], ["newleaf", 1]], 1)(t),
    });
  } else if (id === "monstera") {
    // Small, among giants; keeper of a very small arrow; the last to leave a king; and found.
    [[2.35, 0.66], [Math.PI, 0.82], [-2.35, 0.7]].forEach(([a, h]) => on("giants", "post", { a: a!, r: 0.52, turn: 0 }, P.giant(h)));
    on("post", "prince", { a: -0.85, r: 0.45, k: 1.5 }, P.screen());
    on("arrow", "prince", { a: 0, r: 0.0 }, P.arrow(), (o, s) => { const a = s * 0.9 + Math.sin(s * 0.7) * 0.8; o.position.set(Math.sin(a) * 0.33, 0.34 + 0.13 * Math.sin(s * 1.3), Math.cos(a) * 0.36 + 0.06); o.rotation.set(0, 0, 0.2 * Math.sin(s * 2)); o.scale.setScalar(2.1); });
    marks = [{ at: "prince", a: 2.7 }, { at: "prince", a: 0.1, up: 0.9 }, { at: "palace", a: -2.8 }];
    air("palace", "scarf", P.palace(0.42, 0.72), ring.y + 0.02);
    const king = P.sprout("split", { crown: true, tall: 0.2, pot: 0x585c62 });
    on("palace", "carried", { a: 0.85, r: 0.36, k: 1.55 }, king, (_o, s) => { const d = smooth(since("palace", "faded", 5)(s)); wither(king.mat, d * 0.7, d * 0.8); });
    const ill = P.sprout("split", { crown: true, tall: 0.14, pot: 0x585c62 });
    wither(ill.mat, 0.6, 0.7);
    on("carried", "yellow", { a: 0.55, turn: 0, k: 1.3 }, P.cart(ill.g));
    air("yellow", "scarf", P.fall({ n: 11, color: 0xd9b23a, skin: "split", size: 0.13, r: 0.36, top: 0.85, speed: 0.1 }), ring.y);
    on("scarf", "end", { a: -0.8, k: 1.4, turn: Math.PI }, P.lamp(1.3));
    on("tea", "end", { a: 0.72, k: 1.6 }, P.teacup());
    on("giant", "end", { a: Math.PI, r: 0.5, turn: 0 }, P.giant(1.0));
    on("giant", "end", { a: 2.5, r: 0.56, turn: 0 }, P.giant(0.75));
    mood = (t) => ({
      grow: track([["post", 0.82], ["palace", 0.88], ["giant", 0.86], ["home", 0.98]], 0.74, 4)(t), droop: track([["yellow", 0.85], ["scarf", 0.35], ["giant", 0.05]], 0, 4)(t), dry: track([["yellow", 0.4], ["scarf", 0.15], ["home", 0]], 0, 5)(t),
      squash: t < C("giants") ? -0.13 * Math.max(0, Math.sin((t - 5.2) * 1.5)) * smooth((t - 5) / 0.6) * (1 - smooth((t - 12.4) / 0.8)) : 0, night: track([["post", 0.3], ["prince", 0], ["faded", 0.3], ["carried", 0.65], ["scarf", 0.2]], 0.2, 3)(t), warm: track([["scarf", 1]], 0, 3)(t), nod: track([["prince", 0.12, 5], ["palace", 0]], 0)(t),
    });
  } else if (id === "palm") {
    // By a river, foretold; a dance; a small climber; string; and the doors opened on a cold bright day.
    const dry = track([["bound", 1]], 0, 7), bound = () => C("bound") + 2.2;
    const queen = P.palm((s) => dry(s));
    queen.g.position.z = -0.08;
    group.add(queen.g);
    steps.push((t, time) => { const gone = smooth((t - bound() - 5) / 2.5); queen.g.visible = gone < 1; queen.g.scale.setScalar(Math.max(0.001, (0.55 + 0.45 * smooth((t - C("came")) / 3)) * (1 - 0.25 * gone))); queen.step!(t, time); const fell = (cue: string, at: number) => { const u = t - C(cue), v = u - at; return v < 0 ? -0.3 * smooth(u / Math.max(0.3, at)) : (-0.3 - 0.35 * Math.exp(-v * 2)) * Math.exp(-v * 1.6) * Math.cos(v * 7); }; queen.g.rotation.set(0, 1.1 * Math.sin((t - C("light")) * 0.55) * smooth((t - C("light")) / 2) * (1 - smooth((t - C("sent")) / 2)), t > C("again") ? fell("again", 1.9) : t > C("climb") ? fell("climb", C("down") - C("climb") + 0.4) : 0.05 * Math.sin((t - C("light")) * 1.6) * smooth((t - C("light")) / 2) * (1 - smooth((t - C("sent")) / 2))); queen.g.children.at(-1)!.scale.setScalar(Math.max(0.001, 1 - gone)); });
    on("king", "sent", { a: -0.95, r: 0.46, k: 1.8 }, P.sprout("split", { crown: true, tall: 0.18, pot: 0x585c62 }));
    on("sent", "alone", { a: 0.4, turn: 0, k: 1.25 }, P.cart(P.sprout("split", { crown: true, tall: 0.13 }).g));
    marks = [{ at: "alone", a: 2.7 }, { at: "alone", a: 0.55, up: 1 }, { at: "climb", a: 0.55, r: 0.21, y: 0, up: 1 }, { at: "down", a: 0.5 }, { at: "again", a: 0.5, r: 0.21, y: 0, up: 1 }, { at: "bound", a: 0.6, up: 0.4 }, { at: "doors", a: -2.8 }];
    on("doors", "end", { a: Math.PI, r: 0.55, turn: 0 }, P.gate((s) => smooth((s - 1.5) / 3), 3.4, "plain"));
    air("cold", "end", P.wind(1.0), ring.y);
    on("candle", "end", { a: 0.0, k: 1.6 }, P.candle());
    mood = (t) => ({ show: smooth((t - bound() - 5) / 2.5), night: track([["came", 0], ["doors", 0.2], ["candle", 0.6]], 0.45, 3)(t), warm: track([["light", 1], ["sent", 0.2], ["doors", 0], ["candle", 0.7]], 0, 3)(t), lean: t > C("cold") ? 0.02 * Math.sin(t * 2.2) - 0.02 : 0 });
  }

  /* ── the showpieces, the sky and the light ── */
  const show = createShow(id, { P, C, on, air, once, hit, D: ring.y, mid, r1: ring.r1, rim: ring.rim, gold: new THREE.MeshStandardMaterial({ color: 0xf0bd5a, metalness: 1, roughness: 0.26, envMap: kit.env, envMapIntensity: 1, emissive: 0x6a4008, emissiveIntensity: 0.25 }) });
  const skies = show.sky.map(([cue, sky, after = 0, long = 2.6]) => ({ t: C(cue) + after, long, sky: { ...DARK, ...show.land, ...sky } as Sky })).filter((s) => Number.isFinite(s.t)).sort((a, b) => a.t - b.t);
  const lamps = show.lamp.map(([cue, color, power, x, y, z, after = 0, flicker = 0]) => ({ t: C(cue) + after, color: new THREE.Color(color), power, at: V(x, y, z), flicker })).filter((l) => Number.isFinite(l.t)).sort((a, b) => a.t - b.t);
  const back = skyline(ring.floor, ring.eye, ring.tall), flash = (t: number) => show.flash.reduce((v, f) => Math.max(v, f(t)), 0), push = track(show.push, 0, 3.5);
  group.add(back.m);
  steps.push((t) => {
    let i = 0;
    while (i < skies.length - 1 && t >= skies[i + 1]!.t) i++;
    const b = skies[i]!, a = skies[Math.max(0, i - 1)]!;
    back.set(a.sky, b.sky, smooth((t - b.t) / b.long), t, smooth(t / 1.5), flash(t));
  });

  /* ── the ring they come and go on ── */
  const lacquer = new THREE.MeshPhysicalMaterial({ color: 0x16141b, roughness: 0.28, clearcoat: 0.7, clearcoatRoughness: 0.2, envMap: kit.env, envMapIntensity: 0.25 }), gilt = new THREE.MeshStandardMaterial({ color: 0xf0bd5a, metalness: 1, roughness: 0.28, envMap: kit.env, envMapIntensity: 0.9 });
  const deck = new THREE.Group(), { r0, r1 } = ring;
  const disc = new THREE.Mesh(new THREE.LatheGeometry([[r0, -0.016], [r1 - 0.004, -0.016], [r1, -0.012], [r1, -0.003], [r1 - 0.003, 0], [r0, 0], [r0, -0.016]].map(([x, y]) => new THREE.Vector2(x, y)), 96), lacquer);
  disc.receiveShadow = true;
  deck.add(disc);
  for (const r of [r0 + 0.004, r1]) { const e = new THREE.Mesh(new THREE.TorusGeometry(r, 0.0032, 8, 120), gilt); e.rotation.x = Math.PI / 2; deck.add(e); }
  const studs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.0048, 10, 8), gilt, 48), m4 = new THREE.Matrix4();
  for (let i = 0; i < 48; i++) studs.setMatrixAt(i, m4.makeTranslation(Math.sin((i / 48) * TAU) * (r1 + 0.001), -0.0085, Math.cos((i / 48) * TAU) * (r1 + 0.001)));
  deck.add(studs);
  group.add(deck);
  steps.push((t) => { const k = smooth(t / 1.6); deck.scale.set(0.7 + 0.3 * k, 1, 0.7 + 0.3 * k); deck.position.y = ring.y - (1 - k) * 0.12; deck.rotation.y = t * 0.03; group.position.y += 0.012 * ringing(t, 30, 5); });

  // Played through once, unseen, to learn what moves; the rest is joined up, so a phone has far less to draw.
  const beats = [...Object.values(cues).flatMap((c) => [0.05, 0.3, 1].map((d) => c + d)), ...Array.from({ length: Math.ceil(secs / 0.6) }, (_, i) => i * 0.6)].filter(Number.isFinite).sort((a, b) => a - b);
  weld(group, movers(group, beats.map((t) => () => { for (const f of steps) f(t, t * 1.37); })));

  return {
    group, cat,
    picture: (t) => {
      let from = 0, to = secs;
      for (const c of Object.values(cues)) if (c <= t) from = Math.max(from, c); else to = Math.min(to, c);
      return Math.min(from + 3.4 + 8 * Math.floor((t - from) / 8), Math.max(from + 0.6, to - 0.7));
    },
    lamp: (t, time, at) => {
      let i = -1;
      while (i < lamps.length - 1 && t >= lamps[i + 1]!.t) i++;
      const b = lamps[i], f = flash(t);
      if (!b) return 0;
      const a = lamps[Math.max(0, i - 1)]!, k = smooth((t - b.t) / 1.6), fl = lerp(a.flicker, b.flicker, k);
      at.color.copy(a.color).lerp(b.color, k);
      at.position.copy(a.at).lerp(b.at, k);
      if (f > 0.3) at.color.set(0xc8d8ff);
      return lerp(i ? a.power : 0, b.power, k) * (1 + fl * 0.35 * (Math.sin(time * 17) * Math.sin(time * 7.3) + 0.5 * Math.sin(time * 29))) + 7 * f;
    },
    shake: (t) => clamp(ringing(t, 44, 4.5), -1.5, 1.5),
    push,
    mood: (t) => {
      const m: Mood = { dry: 0, droop: 0, grow: 1, yaw: 0, nod: 0, lean: 0, show: 1, night: 0, warm: 0, squash: 0, ...mood(t) }, busy = smooth(t / 2);
      // The noble breathes, turns to whoever comes, and draws in before anything big.
      m.yaw += glance(t) * (1 - clamp(Math.abs(m.yaw) * 3, 0, 1));
      m.lean += busy * (0.012 * Math.sin(t * 0.83) + 0.007 * Math.sin(t * 2.1 + 1)) * (1 - 0.7 * m.dry);
      m.squash = clamp(m.squash + ringing(t, 17, 4) * 0.09 + 0.09 * before(t) + busy * 0.008 * Math.sin(t * 1.7), -0.17, 0.17);
      return m;
    },
    step: (t, time) => { for (const f of steps) f(t, time); },
  };
}
