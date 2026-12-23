import * as THREE from "three";
import { V, clamp, lerp } from "@ceo/engine/web/home/leaves.ts";
import type { Props, Toy } from "./plantProps.ts";
import { smooth } from "./plantProps.ts";
import { DARK, bolts, eyes, fireworks, flame, flood, shock, shower, sparkle, type Sky, type SparkOptions } from "./plantSpectacle.ts";
import type { StageId } from "./plantStage.ts";

/**
 * The showpiece of each tale (#1352, Nikita 2026-12-23: the first acts were "a little too safe and simple"): the sky
 * behind it, the big moment, and the light and the knocks that go with it. The players themselves are in plantActs.ts.
 */
export interface Spot { a?: number; r?: number; y?: number; k?: number; turn?: number }
export type Move = (o: THREE.Group, s: number, time: number) => void;
export type Key = [cue: string, value: number, after?: number];
export interface Tools {
  P: Props;
  /** When a cue comes, in seconds; never, if the recording doesn't have it. */
  C: (cue: string) => number;
  on: (from: string, till: string, spot: Spot, toy: Toy, move?: Move) => void;
  air: (from: string, till: string, toy: Toy, y?: number, after?: number) => void;
  /** A thing that happens once, `after` a cue, and is over in `long` seconds. */
  once: (cue: string, after: number, long: number, toy: Toy, y?: number) => void;
  /** A knock: the floor jumps, the noble squashes, the picture shakes a little. */
  hit: (cue: string, after?: number, k?: number) => void;
  /** The ring's floor, its middle and edge, and the plinth's radius. */
  D: number; mid: number; r1: number; rim: number;
  gold: THREE.Material;
}
export type SkyKey = [cue: string, sky: Partial<Sky>, after?: number, long?: number];
/** A coloured light on the set: where, how bright, and how much it flickers. */
export type LampKey = [cue: string, color: number, power: number, x: number, y: number, z: number, after?: number, flicker?: number];
/** `land` is the country every sky of the tale has along its foot, unless one says otherwise. */
export interface Show { land: Partial<Sky>; sky: SkyKey[]; lamp: LampKey[]; push: Key[]; flash: ((t: number) => number)[] }

/** Up at `a`, down at `b`. */
const win = (s: number, a: number, b: number, up = 0.3, out = 0.5) => smooth((s - a) / up) * (1 - smooth((s - b) / out));
const GOLDS: [number, number, number] = [0xfff6d0, 0xffcf5a, 0xff9a2a];
const COIN = new THREE.CylinderGeometry(0.0135, 0.0135, 0.0032, 18);

export function createShow(id: StageId, t: Tools): Show {
  const { P, C, on, air, once, hit, D, mid, r1, rim, gold } = t;
  const show: Show = { land: {}, sky: [["start", DARK]], lamp: [], push: [], flash: [] };
  const spot = (a: number, r = mid, y = D) => V(Math.sin(a) * r, y, Math.cos(a) * r);
  const burst = (cue: string, after: number, o: Partial<SparkOptions>) => once(cue, after, (o.over ?? 0.1) + (o.life ?? 1.5) * 1.4, sparkle({ n: 160, speed: 0.9, gravity: 0.9, drag: 1.2, life: 1.6, size: 0.03, colors: GOLDS, floor: D, ...o }));
  const wave = (cue: string, after: number, color: number, k = 1) => { once(cue, after, 1.6, shock(color, D + 0.004)); if (k) hit(cue, after, k); };
  const paper = (cue: string, after: number, x: number, dir: [number, number, number], y = D + 0.15, n = 150) => {
    [[0xff5d6c, 0xffd25a], [0x5ac8ff, 0xffffff], [0x7be07a, 0xffa0d0]].forEach(([a, b]) => once(cue, after, 6, sparkle({ n: Math.round(n / 3), at: V(x, y, 0.1), dir, spread: 0.45, speed: 2.1, drag: 1.5, gravity: 0.55, wander: 0.12, life: 4, over: 0.25, size: 0.026, colors: [a!, b!, a!], shape: "paper", floor: D })));
  };
  const storm = (cue: string, list: { t: number; to: THREE.Vector3 }[], long = 12) => {
    const b = bolts(list);
    once(cue, 0, long, b);
    show.flash.push((now) => b.flash(now - C(cue)));
    for (const { t: at, to } of list) { hit(cue, at, 0.8); burst(cue, at, { n: 90, at: to, speed: 0.8, size: 0.02, life: 0.9, colors: [0xffffff, 0x9fc0ff, 0x4b6cff] }); once(cue, at + 0.05, 3, sparkle({ n: 26, at: to, dir: [0, 1, 0], spread: 0.5, speed: 0.16, life: 2, over: 0.4, size: 0.1, swell: 1.4, colors: [0x5a5560, 0x34323c, 0x18181e], opacity: 0.45, shape: "smoke" })); }
  };
  const royal = (cue: string) => { wave(cue, 0.2, 0xffd87a, 0.35); air(cue, "end", sparkle({ n: 70, at: V(0, D + 0.4, 0), box: [1, 0.8, 0.8], dir: [0, 1, 0], spread: 0.6, speed: 0.05, life: 3, loop: true, size: 0.024, colors: GOLDS, shape: "star" }, (s) => win(s, 0, 8, 1, 2))); };

  /** Something heavy out of a clear sky: it lands beside the noble, and is dragged off `long` seconds later. */
  const drop = (cue: string, after: number, long: number, a: number, k: number, tilt: number, toy: Toy) => {
    const at = spot(a), g = new THREE.Group();
    g.add(toy.g); g.position.copy(at); toy.g.scale.setScalar(k);
    once(cue, after, long, { g, step: (s) => {
      const u = clamp(s / 0.45, 0, 1), b = s - 0.45, out = smooth((s - long + 0.9) / 0.9);
      toy.g.position.set(0, 1.35 * (1 - u * u) + (b > 0 ? 0.05 * Math.abs(Math.sin(b * 11)) * Math.exp(-b * 6) : 0) - 0.3 * out, 0);
      toy.g.rotation.set(0, -0.3 * a + (1 - u) * 0.8, tilt * u + (b > 0 ? 0.16 * Math.sin(b * 13) * Math.exp(-b * 5) : 0)); toy.g.scale.setScalar(k * (1 - out) + 0.001);
    } }, D);
    wave(cue, after + 0.45, 0xffe0b0, 0.9);
    once(cue, after + 0.45, 3, sparkle({ n: 34, at, box: [0.12, 0, 0.1], dir: [0, 0.5, 0], spread: 1, speed: 0.34, drag: 2, life: 1.5, over: 0.03, size: 0.12, swell: 1.5, colors: [0xb8a890, 0x756a5c, 0x2c2926], opacity: 0.5, shape: "smoke" }));
    burst(cue, after + 0.45, { n: 46, at, dir: [0, 1, 0], spread: 0.8, speed: 0.9, gravity: 2, life: 0.9, size: 0.014, colors: [0xfff0d0, 0xc8a070, 0x6a5038] });
  };
  /** People of the court along the ring's front edge; `act(o, s, i)` is what they do. */
  const folk = (from: string, till: string, places: number[], k: number, act: (o: THREE.Group, s: number, i: number) => void, hats: ("hood" | "coronet" | "helm")[] = ["hood", "coronet"]) =>
    places.forEach((a, i) => on(from, till, { a, r: r1 - 0.035 - 0.02 * (i % 2), k, turn: a * 0.5 + Math.PI * (Math.abs(a) < 1.6 ? 0.82 : 1) * (a < 0 ? -1 : 1) }, { g: P.figure([0x7a3b6e, 0x3b5f7a, 0x8a6a2c, 0x4a7a4a, 0x8a3a3a, 0x5a4a8a][i % 6]!, hats[i % hats.length]!) }, (o, s) => act(o, s, i)));

  if (id === "pothos") {
    // Loved to death: more cans, a flood, a boat, a storm. Then the gale at the gate, and hair to the floor.
    show.land = { land: 0.42, town: 0.9 };
    show.sky.push(
      ["start", { top: 0x070a24, low: 0x1c2c5a, stars: 0.9, cloud: 0.35, tone: 0x56689a, land: 0.5, wood: 1, town: 0 }, 0, 1.5], ["pour", { top: 0x0a1c40, low: 0x0c4478, cloud: 0.4, tone: 0x5a8ab0, water: 0.45, land: 0.5, wood: 1, town: 0 }], ["love", { top: 0x0a3c6a, low: 0x06507c, water: 1.15, land: 0.5, wood: 1, town: 0 }],
      ["cart", { top: 0x1e1648, low: 0x9a4a34, cloud: 0.5, tone: 0xffb890, disc: 0.9, rays: 0.5, x: -0.62, y: -0.12, r: 0.13, sun: 0xffb070, land: 0.3, town: 0, wood: 0.25 }], ["gate", { top: 0x4a78a8, low: 0xb08a68, cloud: 0.55, tone: 0xffe6d0, disc: 0.7, rays: 0.4, x: 0.5, y: 0.42, r: 0.09, land: 0.4, town: 0.3, wood: 0.5 }],
      ["sunny", { top: 0xa84a10, low: 0xff9030, disc: 1.6, rays: 1.6, x: 0.52, y: 0.4, r: 0.2, sun: 0xffc860, heat: 0.35, land: 0.3, town: 0 }], ["wind", { top: 0x2c3850, low: 0x5a687e, cloud: 1.2, tone: 0xb4c0d0, gale: 0.3, land: 0.4, town: 0, wood: 0.8 }, 0, 1.2],
      ["palace", { top: 0x0a0a34, low: 0x2c1a58, stars: 1, aurora: 0.7, glow: 0x8a6fff }], ["moon", { top: 0x0a0a34, low: 0x35206a, stars: 1, aurora: 0.35, glow: 0x8a6fff, disc: 1.1, rays: 0.35, x: 0.52, y: 0.42, r: 0.2, sun: 0xdcd0ff }], ["dukes", { top: 0x100a3a, low: 0x4a2470, stars: 1, aurora: 1.1, glow: 0xb06aff, disc: 1.1, rays: 0.5, x: 0.52, y: 0.42, r: 0.2, sun: 0xdcd0ff }],
    );
    show.lamp.push(["pour", 0x4fb4ff, 1.2, 0, 0.5, 0.6], ["love", 0x3fa8ff, 2.6, 0, 0.2, 0.7], ["cart", 0xffa868, 0.8, -0.6, 0.3, 0.6], ["sunny", 0xffa030, 3.2, 0.6, 0.6, 0.5], ["wind", 0xa8c0e0, 0.8, 0.4, 0.5, 0.6], ["moon", 0xb8a4ff, 2, 0.6, 0.6, 0.5]);
    // Those who love her: they come in through the snow and can't do enough.
    folk("start", "more", [-1.0, -0.62, 0.5, 0.9], 1.55, (o, s, i) => { const u = smooth((s - 2 - i * 0.4) / 1.2); o.position.set(0, 0.022 * Math.abs(Math.sin(s * 4.6 + i)) * u, -0.03 * u); o.rotation.x = 0.16 * u * Math.sin(s * 2.3 + i); });
    show.push.push(["love", 0.5], ["cart", 0], ["hair", 0.4], ["dukes", 0]);
    const love = C("love") - C("more"), sunk = C("cart") - C("more");
    air("more", "step", flood(rim, D, (s) => smooth((s - 1) / (love + 5)) * (1 - smooth((s - sunk - 0.6) / 3))));
    [[0.7, 0.32, 1.1, 0.5], [-0.75, 0.3, 1.12, 0.3], [0.15, 0.42, 1.2, 1.2]].forEach(([a, r, y, w]) => on("love", "drown", { a: a! * 1.4, r: r!, y: y! - D - 0.62, turn: 0, k: 1.45 }, P.can(a! > 0 ? 1 : -1, w! * 0.45)));
    const boat = P.boat();
    on("love", "cart", { a: 0 }, boat, (o, s) => { const a = -0.9 + s * 0.42; o.position.set(Math.sin(a) * (r1 - 0.03), 0.045, Math.cos(a) * (r1 - 0.03) - mid); o.rotation.y = a; o.scale.setScalar(1.35); });
    air("love", "cart", sparkle({ n: 150, at: V(0, D, 0), box: [0.7, 0, 0.7], dir: [0, 1, 0], spread: 0.15, speed: 0.28, swirl: 0.9, wander: 0.05, life: 3, loop: true, size: 0.022, colors: [0xbfe8ff, 0x7fd0ff, 0xffffff] }, (s) => win(s, 1, sunk - love - 1, 2, 2)));
    storm("drown", [{ t: 0.4, to: V(-0.42, D, 0.12) }, { t: 1.9, to: V(0.45, D, 0.05) }], 5);
    wave("cart", 0.9, 0xffc88a, 0.5);
    paper("step", 0.3, -0.45, [0.5, 1, 0.1]); paper("step", 0.3, 0.45, [-0.5, 1, 0.1]);
    air("sunny", "palace", sparkle({ n: 120, at: V(0, D, 0), box: [1.3, 0, 0.7], dir: [0, 1, 0], spread: 0.1, speed: 0.4, wander: 0.09, life: 2, loop: true, size: 0.016, colors: [0xffe0a0, 0xffa030, 0xff5a10] }, (s) => win(s, 0, C("wind") - C("sunny"), 1.2, 0.8)));
    // The whole wind of the world, and the doorman holding on.
    air("wind", "palace", sparkle({ n: 150, at: V(-0.9, 0.2, 0.1), box: [0.3, 1.3, 0.7], dir: [1, 0.06, 0], spread: 0.12, speed: 1.7, wander: 0.14, life: 1.3, loop: true, size: 0.045, colors: [0x7da54a, 0xb8c860, 0x9a7a3a], shape: "leaf" }, (s) => win(s, 0, C("palace") - C("wind") - 1.5, 0.5, 1)));
    air("wind", "palace", sparkle({ n: 90, at: V(-0.9, 0.2, 0.2), box: [0.3, 1.3, 0.5], dir: [1, 0, 0], spread: 0.03, speed: 2.4, life: 0.8, loop: true, size: 0.02, colors: [0xffffff, 0xdfeeff, 0xaac8f0] }, (s) => win(s, 0, C("palace") - C("wind") - 1.5, 0.5, 1)));
    on("wind", "palace", { a: -0.42 }, { g: P.figure(0x3a5a8a, "helm") }, (o, s) => { const k = smooth((s - 1.2) / 0.5); o.position.set(-0.02 * k, 0.17 * k, 0.03); o.rotation.set(0, 0.2, -1.45 * k + 0.16 * Math.sin(s * 19) * k); o.scale.setScalar(1.7); });
    for (const w of [0.2, 3.1, 6.2, 9.4]) hit("wind", w, 0.55);
    wave("palace", 0.4, 0xffd87a, 0.6);
    air("palace", "end", sparkle({ n: 220, at: V(0, -0.1, 0), box: [0.7, 0, 0.7], dir: [0, 1, 0], spread: 0.06, speed: 0.75, drag: 0.7, swirl: 1.1, life: 1.8, loop: true, size: 0.02, colors: GOLDS, shape: "star" }, (s) => win(s, 0, 3.5, 0.3, 1.2)));
    const curl = (from: number, w: number) => Array.from({ length: 34 }, (_, i) => { const u = i / 33, a = from + u * w, r = rim + 0.02 + 0.045 * Math.min(1, u * 5) + 0.03 * u; return V(Math.sin(a) * r, lerp(0.13, D + 0.02, u ** 1.15) + (u < 0.08 ? 0.02 : 0), Math.cos(a) * r); });
    const long = Math.max(6, C("dukes") - C("hair") - 2);
    air("hair", "end", P.ribbon(curl(-0.6, 9.5), (s) => smooth(s / long) * 0.5 + 0.5 * clamp(s / long, 0, 1), "marble", 58, 0.066));
    air("hair", "end", P.ribbon(curl(2.4, -8.5), (s) => clamp((s - 1.5) / long, 0, 1), "marble", 50, 0.06));
    burst("hair", 0.2, { n: 200, at: V(0, 0.15, 0), dir: [0, 1, 0], colors: [0xffffff, 0xff9ad0, 0xc04a90], shape: "star", life: 2 });
    air("hair", "end", sparkle({ n: 80, at: V(0, 0.9, 0), box: [1, 0.2, 0.7], dir: [0, -1, 0], spread: 0.3, speed: 0.16, wander: 0.14, life: 5, loop: true, size: 0.03, colors: [0xffc0dc, 0xff8ab8, 0xd05a90], shape: "leaf", floor: D }));
    air("dukes", "end", fireworks(4, [0xff6ab0, 0xb48aff, 0xffd26a]), 0, 2.5);
  } else if (id === "philodendron") {
    // Lightning takes the kings one by one while he finishes his tea; the books take wing; and a love-lit sky to climb.
    show.land = { land: 0.46, town: 1 };
    const DUSK: Partial<Sky> = { top: 0x2a1248, low: 0xb04a70, cloud: 0.55, tone: 0xffb0c8, disc: 1, rays: 0.8, x: 0.45, y: 0.3, r: 0.2, sun: 0xffa8c0 };
    show.sky.push(
      ["start", { top: 0x1a2c5c, low: 0xb07048, cloud: 0.5, tone: 0xffdcb0, disc: 0.7, rays: 0.5, x: -0.4, y: 0.0, r: 0.1 }, 0, 1.5], ["kings", { top: 0x080a18, low: 0x2a2c40, cloud: 1.25, tone: 0x6a7090, gale: 0.16 }, -1, 1.4], ["breakfast", { top: 0x3a64a0, low: 0xe0a060, cloud: 0.4, tone: 0xfff0d8, disc: 1, rays: 1, x: 0, y: 0.75, r: 0.09 }, 0, 0.8],
      ["squire", { top: 0x07081c, low: 0x2a1a24, stars: 0.8, cloud: 0.3, tone: 0x3a3a5a }], ["read", { top: 0x140a34, low: 0x5a3420, stars: 1, rays: 0.7, x: 0.35, y: -0.2, sun: 0xffc870 }], ["called", { top: 0x0c3a4a, low: 0x4a8a78, cloud: 0.6, tone: 0xd8fff0, rays: 1.1, disc: 0.5, x: 0, y: 0.8, r: 0.05, sun: 0xd8fff0 }],
      ["lady", DUSK], ["climb", { ...DUSK, stars: 0.6, top: 0x1c0f46 }], ["patrol", { ...DUSK, top: 0x120c3c, low: 0x6a3070, stars: 1, disc: 0.8, y: 0.15 }], ["knows", { ...DUSK, top: 0x1a0c3c, low: 0xa03a70, stars: 1, aurora: 0.9, glow: 0xff7ab0 }],
    );
    show.lamp.push(["kings", 0x7a90ff, 0.6, 0, 0.8, 0.5], ["breakfast", 0xffd8a0, 1.8, 0, 0.7, 0.6], ["squire", 0x5a6ab0, 0.4, -0.5, 0.4, 0.5], ["read", 0xffb860, 1.6, 0.5, 0, 0.6], ["called", 0xc8ffe8, 1.5, 0, 0.8, 0.5], ["lady", 0xff9ac0, 2.4, 0.5, 0.6, 0.6]);
    show.push.push(["withered", 0.35], ["squire", 0], ["lady", 0.4], ["climb", 0]);
    // Things happen all round him, and never to him.
    const clear = C("kings") - C("start") + 0.4;
    drop("start", 2.7, clear - 2.7, -0.8, 1.5, 0.12, P.boulder()); drop("start", 4.9, clear - 4.9, 0.62, 1.35, -0.1, P.anvil()); drop("start", 7.0, clear - 7.0, -0.15, 0.95, 0.2, P.sofa());
    const w = C("withered") - C("kings"), q = C("queens") - C("kings"), top = D + 0.24;
    storm("kings", [{ t: w, to: spot(1, mid, top) }, { t: q, to: spot(-1, mid, top) }, { t: w + 0.8, to: spot(1.75, mid, top) }], 9);
    on("read", "called", { a: 0 }, P.flock(11, rim + 0.2), (o) => { o.position.set(0, -D - 0.12, -mid); });
    burst("read", 0.4, { n: 180, at: spot(0.72, mid, D + 0.1), dir: [0, 1, 0], spread: 0.5, life: 2.2, gravity: 0.2, shape: "star" });
    air("read", "called", sparkle({ n: 90, at: V(0, D, 0), box: [0.6, 0.3, 0.6], dir: [0, 1, 0], spread: 0.3, speed: 0.18, swirl: 1.2, life: 2.6, loop: true, size: 0.022, colors: GOLDS, shape: "star" }));
    wave("called", 0.4, 0xc8ffe8, 0.5);
    air("called", "lady", sparkle({ n: 26, at: V(0, D + 0.1, 0), box: [1.5, 0.3, 0.8], dir: [1, 0, 0], spread: 0.3, speed: 0.08, life: 4, loop: true, size: 0.42, colors: [0xdff6f0, 0xb8dcd4, 0x7aa8a0], opacity: 0.13, shape: "smoke" }));
    const her = V(Math.sin(1.05) * 0.44, D + 0.62, Math.cos(1.05) * 0.44);
    burst("lady", 0.8, { n: 220, at: her, colors: [0xffffff, 0xff9ac8, 0xff4a8a], gravity: 0.1, speed: 0.7, shape: "star", life: 2.4 });
    wave("quest", 0.3, 0xff8ab8, 0.4);
    air("climb", "end", sparkle({ n: 110, at: V(0, 0.48, 0.06), box: [0.8, 0.06, 0.1], dir: [0, -1, 0], spread: 0.6, speed: 0.12, gravity: 0.12, life: 1.8, loop: true, size: 0.02, colors: GOLDS, shape: "star" }));
    // The rest of the patrol: they do not know why either.
    for (let i = 1; i < 6; i++) on("patrol", "end", { a: 0 }, { g: P.figure([0x2e5a41, 0x3a6a8a, 0x8a5a2a][i % 3]!, "helm") }, (o, s) => {
      const u = s - i * 0.42, a = -0.9 + 0.75 * (1 - Math.cos(u * 0.5)), way = Math.sin(u * 0.5) >= 0 ? 1 : -1, r = mid + 0.012;
      o.position.set(Math.sin(a) * r, 0.007 * Math.abs(Math.sin(s * 6)), Math.cos(a) * r - mid); o.rotation.set(0, a + (way * Math.PI) / 2, 0.08 * Math.sin(s * 6)); o.scale.setScalar(1.2);
    });
    air("knows", "end", fireworks(5, [0xff5a90, 0xffd26a, 0xff9ad0]), 0, 0.6);
    air("knows", "end", sparkle({ n: 90, at: her, dir: [0, 1, 0], spread: 0.5, speed: 0.4, drag: 0.8, life: 2.2, loop: true, size: 0.028, colors: [0xffffff, 0xff8ab8, 0xff3a7a] }));
  } else if (id === "fig") {
    // The guard goes down like dominoes; the Long Dark has eyes; and the leaf gets the sunrise it thinks it deserves.
    show.land = { land: 0.4, town: 0.8 };
    show.sky.push(
      ["start", { top: 0x34200e, low: 0x9a5a24, rays: 0.9, disc: 0.3, x: -0.5, y: 0.95, r: 0.05, sun: 0xffd9a0, land: 0.2, town: 1 }, 0, 1.5], ["prince", { top: 0x3c1650, low: 0xb07030, rays: 1.2, disc: 0.4, x: 0, y: 1, r: 0.05, sun: 0xffd070, stars: 0.4, land: 0.2, town: 1 }], ["sent", { top: 0x0a1030, low: 0x5a2c40, cloud: 0.8, tone: 0x5a5a80, disc: 0.7, x: 0.4, y: -0.3, r: 0.12, sun: 0xff7a50, gale: 0.05, land: 0.45, peak: 0.9, town: 0 }],
      ["dark", { top: 0x02020a, low: 0x0a0c26, cloud: 1.1, tone: 0x20244a, gale: 0.12, land: 0.75, wood: 1, town: 0, peak: 0.4 }], ["surgeons", { top: 0x0a0208, low: 0x3c0c14, cloud: 0.9, tone: 0x5a1c28, gale: 0.05, land: 0.75, wood: 1, town: 0, peak: 0.4 }], ["home", { top: 0x24386e, low: 0xc06a44, cloud: 0.5, tone: 0xffd0b0, disc: 0.9, rays: 0.6, x: 0, y: -0.12, r: 0.17, sun: 0xffb070 }], ["sprout", { top: 0x4a8a50, low: 0xe0b040, cloud: 0.35, tone: 0xffffe0, disc: 0.8, rays: 1.5, x: 0, y: 0.72, r: 0.13, sun: 0xf0e080 }],
    );
    show.lamp.push(["start", 0xffc070, 1, -0.5, 0.9, 0.5], ["sent", 0x6a70b0, 0.4, 0.4, 0.4, 0.5], ["lamp", 0xffc060, 2.4, -0.35, -0.05, 0.5, 0, 0.6], ["surgeons", 0xff5a50, 1.4, 0.3, 0.5, 0.6], ["home", 0xffb070, 1.6, 0, 0.2, 0.7], ["sprout", 0xe8ff80, 4, 0, 1.1, 0.4]);
    show.push.push(["leaves", 0.4], ["home", 0], ["sprout", 0.35, 1], ["chair", 0]);
    const march = 0.3 / mid, posts = [-1.95, -1.65, -1.05, -0.55, 0.4, 0.62, 1.05, 1.62, 1.9];
    posts.forEach((a, i) => on("start", "sent", { a, r: r1 - 0.028, k: 1.55 }, { g: P.figure(0x5a2a30, "helm") }, (o, s) => {
      // Each falls as the Prince goes by; those beyond him go over from the shame of it.
      const by = a < -0.3 ? 0.25 + (a + 2.6) / march : 0.25 + 2.3 / march + (i - 3) * 0.2, u = clamp((s - 0.5 - (C("prince") - C("start")) - by) / 0.45, 0, 1), f = u * u;
      o.rotation.set(0, 0, -1.5 * f + 0.12 * Math.sin(u * Math.PI)); o.position.y = 0.012 * f + (u ? 0 : 0.004 * Math.abs(Math.sin(s * 1.7 + i)));
    }));
    for (const x of [0.9, 1.8, 2.9, 3.4]) hit("prince", x, 0.22);
    // "Nothing," and every spear comes down; "shall pass," and down they come again.
    for (const x of [-5.1, -1.7]) wave("prince", x, 0xffc070, 0.55);
    const night = C("home") - C("dark");
    air("dark", "home", eyes(10, 0.66, (s) => Math.max(0, Math.sin(s * 0.62 - 0.8)) ** 3 * (s < night - 2 ? 1 : 0)));
    air("dark", "home", sparkle({ n: 46, at: V(0, D + 0.4, 0), box: [1.1, 1, 0.9], dir: [0, 1, 0], spread: 1, speed: 0.05, swirl: 0.75, life: 4, loop: true, size: 0.34, swell: 0.5, colors: [0x0c0c22, 0x080816, 0x030308], opacity: 0.4, shape: "smoke" }, (s) => win(s, 0.5, night - 1, 3, 1)));
    air("leaves", "home", sparkle({ n: 90, at: V(0, 0.3, 0), box: [0.5, 0.7, 0.5], dir: [0, -0.2, 0], spread: 0.6, speed: 0.12, swirl: 2, gravity: 0.1, life: 3, loop: true, size: 0.05, colors: [0xb8842c, 0x8a5a20, 0x4a3012], shape: "leaf", floor: D }));
    for (const x of [0.3, 2.8, 4.8]) hit("leaves", x, 0.6);
    on("surgeons", "home", { a: 0.1, r: 0.42, y: 0.62, k: 2.6 }, P.scissors(), (o, s) => { o.rotation.set(0, 0, 0.5 * Math.sin(s * 0.9)); o.position.x = 0.1 * Math.sin(s * 0.7); });
    for (const x of [0.6, 1.6, 2.7, 3.7, 6.4, 7.6, 9]) burst("surgeons", x, { n: 60, at: V(0.22 * Math.sin(x * 5), 0.25 + 0.3 * Math.abs(Math.sin(x * 3)), 0.2), speed: 0.7, life: 0.7, size: 0.018, colors: [0xffffff, 0xe0f0ff, 0x90b0ff], shape: "star" });
    wave("home", 0.6, 0xffc88a, 0.6);
    wave("sprout", 0.4, 0xe8ff80, 1);
    burst("sprout", 0.4, { n: 300, at: V(0, 0.9, 0), speed: 1.2, life: 2.4, gravity: 0.3, colors: [0xffffff, 0xe8ff90, 0x9adf3a], shape: "star" });
    paper("sprout", 1.4, -0.6, [0.35, 1, 0.1], D + 0.1, 240); paper("sprout", 1.6, 0.6, [-0.35, 1, 0.1], D + 0.1, 240);
    air("sprout", "chair", fireworks(4, [0xd8ff6a, 0xffd26a, 0x8affa0], 0.85), 0, 1);
    [-0.35, -0.62, 0.32].forEach((a, i) => on("chair", "end", { a, r: r1 - 0.04, k: 1.6, turn: a + Math.PI }, { g: P.figure([0x7a3b6e, 0x3b5f7a, 0x4a7a4a][i]!, "hood") }, (o, s) => { const n = smooth((s - 2 - i * 0.8) / 1.6); o.rotation.set(0.3 * n, 0, (i === 2 ? 1.45 : 0.12) * smooth((s - 3) / 0.8) * (i === 2 ? 1 : Math.sin(s * 1.3 + i))); }));
  } else if (id === "snake") {
    // Dragon fire, a green plague, a sneeze that clears the court, and a geyser of gold.
    show.land = { land: 0.62, peak: 1 };
    const EMBER: Partial<Sky> = { top: 0x100404, low: 0x3a0e04, heat: 0.75, cloud: 0.5, tone: 0x5a2412 };
    show.sky.push(
      ["start", EMBER, 0, 1.5], ["sofa", { ...EMBER, heat: 1.05 }], ["mirror", { ...EMBER, low: 0x2a1408, heat: 0.6 }], ["curse", { top: 0x060e08, low: 0x24441c, cloud: 1.2, tone: 0x7a9a58, aurora: 0.55, glow: 0x9adf5a, gale: 0.04 }], ["brave", { top: 0x1a2034, low: 0x7a5428, cloud: 0.6, tone: 0xe0c090, disc: 0.5, rays: 0.6, x: -0.5, y: 0.7, r: 0.06 }],
      ["prince", { top: 0x34145a, low: 0xb06a30, rays: 1.5, disc: 0.6, x: 0.1, y: 1.0, r: 0.06, sun: 0xffd070, stars: 0.5, land: 0.5, peak: 0.3, town: 0.9 }], ["shelf", { top: 0x060a26, low: 0x1c2450, stars: 1.1, disc: 0.8, x: -0.55, y: 0.6, r: 0.09, sun: 0xd8e4ff, land: 0.45, peak: 0, town: 1 }], ["cave", { top: 0x140c04, low: 0x6a4408, heat: 0.45, rays: 1, x: 0.45, y: -0.25, sun: 0xffc040 }], ["push", { ...EMBER, heat: 0.9 }], ["bigger", { top: 0x2a0c04, low: 0x9a3c08, heat: 1.2, rays: 1.5, disc: 0.4, x: -0.5, y: 0.2, r: 0.05, sun: 0xffc060 }],
    );
    show.lamp.push(["start", 0xff6a20, 1.4, 0, -0.1, 0.7, 0, 0.35], ["sofa", 0xff7a20, 3.6, -0.3, 0.3, 0.5, 1.6, 0.6], ["mirror", 0xff8a40, 1, 0.5, 0.2, 0.6, 0, 0.5], ["curse", 0x8aff50, 1.7, 0, 0, 0.7, 0, 0.2], ["brave", 0xffd090, 1, -0.5, 0.5, 0.5], ["prince", 0xff9a40, 1.6, 0.3, 0.5, 0.6], ["shelf", 0x8aa0ff, 0.9, -0.5, 0.5, 0.5], ["cave", 0xffc040, 2.8, 0.4, 0.1, 0.6, 0, 0.25], ["bigger", 0xff8a30, 4, -0.2, 0.5, 0.6, 0, 0.5]);
    show.push.push(["sofa", 0.35], ["mirror", 0], ["prince", 0.45, 3], ["shelf", 0], ["push", 0.5], ["bigger", 0]);
    once("start", 2.2, 5, flame(V(0.02, 0.2, 0.09), [0.35, 0.95, 0.25], (s) => win(s, 0.2, 2.2), 0.8)); hit("start", 2.4, 0.5);
    once("sofa", 1.8, 6, flame(V(-0.03, 0.22, 0.1), [-0.95, -0.3, 0.3], (s) => win(s, 0.2, 2.6), 0.85)); hit("sofa", 2, 0.7);
    air("sofa", "curse", sparkle({ n: 60, at: spot(-0.95, 0.46, D + 0.07), box: [0.2, 0.04, 0.1], dir: [0, 1, 0], spread: 0.2, speed: 0.2, life: 1.6, loop: true, size: 0.1, swell: 1.3, colors: [0x4a4244, 0x2a282c, 0x101014], opacity: 0.4, shape: "smoke" }, (s) => win(s, 3.6, 11, 1, 3)));
    const sick = C("brave") - C("curse");
    air("curse", "prince", sparkle({ n: 150, at: V(0, D, 0), box: [1, 0.05, 0.9], dir: [0, 1, 0], spread: 0.2, speed: 0.22, swirl: 0.5, wander: 0.1, life: 3, loop: true, size: 0.03, colors: [0xe0ffa0, 0x9adf5a, 0x3a7a2a] }, (s) => win(s, 0.5, sick, 2, 3)));
    air("curse", "prince", sparkle({ n: 34, at: V(0, D + 0.08, 0), box: [1.2, 0.1, 0.9], dir: [0, 1, 0], spread: 0.6, speed: 0.05, swirl: 0.3, life: 4, loop: true, size: 0.36, colors: [0x7a9a5a, 0x4a6a3a, 0x20301a], opacity: 0.26, shape: "smoke" }, (s) => win(s, 0.5, sick, 2, 3)));
    wave("curse", 0.3, 0x9adf5a, 0.4);
    // The spice does what spice does.
    const nose = 6;
    air("spice", "prince", sparkle({ n: 60, at: V(-0.1, 0.16, 0.12), box: [0.4, 0.1, 0.3], dir: [0, 1, 0], spread: 1, speed: 0.05, life: 2.4, loop: true, size: 0.13, colors: [0xd07a30, 0xa8521c, 0x5a2a10], opacity: 0.32, shape: "smoke" }, (s) => win(s, 0.6, nose, 1, 0.4)));
    once("spice", nose, 3.5, flame(V(0.02, 0.22, 0.12), [0.1, 0.05, 1], (s) => win(s, 0, 0.4, 0.1, 0.4), 0.55)); wave("spice", nose, 0xffa050, 1.2); burst("spice", nose, { n: 200, at: V(0, 0.18, 0.12), dir: [0, 0.3, 1], spread: 0.6, speed: 1.5, colors: [0xffe0a0, 0xe08a30, 0x8a4a1a] });
    once("prince", 4.6, 7, flame(V(0.04, 0.25, 0.1), [0.75, 0.42, 0.5], (s) => win(s, 0, 3.4), 1.05)); hit("prince", 4.7, 0.9);
    // A very small yawn, and out it goes.
    once("yawn", 1.2, 4, sparkle({ n: 40, at: V(0.05, 0.27, 0.12), dir: [0.3, 1, 0.3], spread: 0.35, speed: 0.22, life: 2.4, over: 0.7, size: 0.09, swell: 1.6, colors: [0x9a9aa4, 0x5a5a66, 0x202028], opacity: 0.5, shape: "smoke" }));
    const box = spot(0.95, 0.46, D + 0.2);
    air("cave", "end", shower({ geo: COIN, mat: gold, n: 150, from: box, up: 1.15, out: 0.5, over: 9, floor: D + 0.005, stay: 60 }), 0, 1.6);
    air("cave", "end", sparkle({ n: 170, at: box, dir: [-0.25, 1, 0.2], spread: 0.28, speed: 1.25, gravity: 1.7, life: 1.5, loop: true, size: 0.02, colors: GOLDS, shape: "star", floor: D }, (s) => win(s, 1.2, 12, 0.6, 2)));
    wave("cave", 1.6, 0xffcf5a, 0.7);
    wave("grown", 0.3, 0xffa050, 1); burst("grown", 0.3, { n: 160, at: V(0, 0.05, 0), dir: [0, 1, 0], speed: 1.1 });
    for (const x of [0.2, 1.5, 2.8, 4.1, 5.3, 6.3, 7.1, 7.8]) { hit("push", x, 0.35 + x * 0.1); once("push", x, 1.6, shock(0xff7a30, D + 0.004, 0.5 + x * 0.06)); burst("push", x, { n: 40, at: V(0, 0.02, 0), dir: [0, 1, 0], spread: 1, speed: 0.6, life: 0.9, size: 0.018 }); }
    once("bigger", 1, 9, flame(V(0.02, 0.42, 0.1), [0.35, 0.95, 0.2], (s) => win(s, 0, 4.5), 1.3)); wave("bigger", 1, 0xffb050, 1.1);
    air("bigger", "end", sparkle({ n: 140, at: spot(-0.9, 0.46, D + 0.2), box: [0.2, 0, 0.2], dir: [0, 1, 0], spread: 0.15, speed: 0.6, life: 1.6, loop: true, size: 0.022, colors: GOLDS, shape: "star" }));
  } else if (id === "zz") {
    // A geyser from the well, a flame she does not notice, a dazzling polish, and crowns coming down like rain.
    show.land = { land: 0.42, town: 0.7 };
    const JEWEL: Partial<Sky> = { top: 0x03302c, low: 0x0c8468, water: 0.8 };
    show.sky.push(
      ["start", { ...JEWEL, land: 0.7, peak: 1, town: 0 }, 0, 1.5], ["beside", { top: 0x0a0612, low: 0x3a1408, heat: 0.45, cloud: 0.5, tone: 0x4a2430 }], ["teeth", { top: 0x140406, low: 0x5a1c08, heat: 1, cloud: 0.5, tone: 0x6a3018 }, 0, 1], ["polish", { top: 0x0a5a44, low: 0x4ac896, rays: 1.8, disc: 0.9, x: 0.42, y: 0.1, r: 0.07, sun: 0xe0fff0 }, 1, 1], ["prince", { top: 0x34145a, low: 0xb06a30, rays: 1.4, disc: 0.5, x: 0, y: 0.85, r: 0.05, sun: 0xffd070, stars: 0.5, town: 1 }],
      ["study", { top: 0x050c2c, low: 0x1c4c9a, stars: 1, aurora: 0.6, glow: 0x5aa0ff, land: 0.35, town: 1 }], ["now", { top: 0x18241c, low: 0x8a6424, cloud: 0.4, tone: 0xe8d8a0, rays: 0.8, disc: 0.4, x: 0.3, y: 0.7, r: 0.05 }], ["fell", { top: 0x0a0a16, low: 0x3a2430, cloud: 1.25, tone: 0x7a6a86, gale: 0.18 }, 0, 1], ["stem", { top: 0x04281e, low: 0x149a62, stars: 1, aurora: 1.3, glow: 0x4fffa0, rays: 1.1, x: 0, y: 0.35, sun: 0xc8ffd8, land: 0.45, wood: 1, town: 0 }],
    );
    show.lamp.push(["start", 0x30ffc0, 2, -0.4, 0, 0.6], ["beside", 0xff7a40, 0.8, 0.5, 0, 0.6, 0, 0.3], ["teeth", 0xff7a20, 3.2, 0.3, 0.3, 0.6, 0.4, 0.6], ["polish", 0xd8ffe8, 4.2, 0.4, 0.1, 0.7, 1.6], ["prince", 0xffc070, 1.6, 0, 0.6, 0.6], ["study", 0x60a0ff, 1.8, -0.5, 0, 0.6], ["now", 0xffd090, 1.2, 0.4, 0.4, 0.6], ["fell", 0x9a90c0, 0.7, 0, 0.7, 0.5], ["stem", 0x50ffa0, 3.6, 0, 0.6, 0.6]);
    show.push.push(["teeth", 0.4], ["prince", 0], ["stem", 0.45], ["end", 0]);
    const well = spot(-0.85, 0.43, D + 0.08), gems = new THREE.MeshPhysicalMaterial({ color: 0x35d98a, emissive: 0x0f7a48, emissiveIntensity: 0.7, roughness: 0.05, clearcoat: 1, flatShading: true });
    air("start", "beside", sparkle({ n: 260, at: well, dir: [0.12, 1, 0.1], spread: 0.16, speed: 1.75, gravity: 1.9, life: 1.7, loop: true, size: 0.028, colors: [0xffffff, 0x6affd8, 0x1a9a80], floor: D }, (s) => win(s, 4, 15, 0.8, 1.4)), 0, 0);
    air("start", "beside", shower({ geo: new THREE.OctahedronGeometry(0.014, 0), mat: gems, n: 60, from: well, up: 1.5, out: 0.5, over: 9, floor: D + 0.01, stay: 9 }), 0, 4.4);
    wave("start", 4.4, 0x50ffd0, 0.7);
    const fang = spot(0.85, mid, D + 0.2);
    once("teeth", 0.9, 5, flame(fang, [-0.85, 0.62, 0.35], (s) => win(s, 0, 2.6), 0.9)); hit("teeth", 1, 0.8);
    wave("polish", 1.7, 0xd8ffe8, 0.5); burst("polish", 1.7, { n: 240, at: fang, speed: 1.1, gravity: 0.1, life: 1.8, size: 0.04, colors: [0xffffff, 0xd8ffe8, 0x6affb0], shape: "star" });
    air("polish", "prince", sparkle({ n: 60, at: fang, box: [0.12, 0.1, 0.06], dir: [0, 1, 0], spread: 1, speed: 0.06, life: 0.9, loop: true, size: 0.055, colors: [0xffffff, 0xe8fff4, 0x9affd0], shape: "star" }), 0, 1.8);
    royal("prince");
    air("study", "now", P.arrows(14, rim + 0.16), 0, 0.8);
    // The great ones, up and down on their columns.
    [-0.62, -0.25, 0.3, 0.68].forEach((a, i) => { const col = P.column(0.3), f = P.figure([0x8a2b48, 0x2f5a8a, 0x8a6a2c, 0x5a3a7a][i]!, "coronet"); f.position.y = 0.3; f.scale.setScalar(1.5); col.g.add(f); on("fell", "end", { a, r: r1 - 0.04, y: 0 }, col, (o, s) => { const u = s - i * 0.5; o.position.y = -0.3 + 0.3 * smooth(u / 1.3) * (1 - smooth((u - 2.2) / 1.6)) - 0.12 * smooth((u - 2.6) / 1.6); f.rotation.z = 1.5 * smooth((u - 1.9) / 0.5) * (i % 2 ? 1 : -1); f.position.set(0.05 * smooth((u - 1.9) / 0.5) * (i % 2 ? -1 : 1), 0.3 - 0.4 * clamp(u - 2.2, 0, 2) ** 2, 0); }); });
    const hoop = new THREE.LatheGeometry([[0.024, 0], [0.026, 0], [0.03, 0.02], [0.027, 0.02], [0.024, 0]].map(([x, y]) => new THREE.Vector2(x, y)), 7);
    air("fell", "end", shower({ geo: hoop, mat: gold, n: 46, from: V(0, 1.0, 0.1), out: 0.35, over: 4.4, floor: D + 0.008, fall: true, wide: 0.5, stay: 40 }), 0, 0.6);
    for (const x of [1.2, 2.1, 3.2, 4]) hit("fell", x, 0.35);
    wave("stem", 0.3, 0x60ffa8, 0.9); burst("stem", 0.3, { n: 320, at: V(0, 0.25, 0), speed: 1.2, gravity: 0.1, life: 2.6, size: 0.036, colors: [0xffffff, 0x9affc8, 0x20c070], shape: "star" });
    air("stem", "end", sparkle({ n: 200, at: V(0, 0, 0), box: [0.5, 0, 0.5], dir: [0, 1, 0], spread: 0.08, speed: 0.5, swirl: 1.4, life: 2, loop: true, size: 0.024, colors: [0xffffff, 0x8affc0, 0x20b068], shape: "star" }));
    air("stem", "end", fireworks(4, [0x6affa0, 0xffe08a, 0x9affff], 0.7), 0, 2);
  } else if (id === "strelitzia") {
    // He holds up the sunset; the Empire arrives with cannon and carpet; and a balloon takes him over the hills.
    show.land = { land: 0.75, peak: 1 };
    const ALPS: Partial<Sky> = { top: 0x24508e, low: 0xa8b8cc, cloud: 0.6, tone: 0xffffff, disc: 0.7, rays: 0.5, x: 0.35, y: 0.85, r: 0.08 };
    show.sky.push(
      ["start", ALPS, 0, 1.5], ["sunset", { top: 0x4a1c66, low: 0xff6a1c, cloud: 0.85, tone: 0xffa070, disc: 1.7, rays: 1.2, x: 0.05, y: 0.32, r: 0.27, sun: 0xffa040 }, 0, 5], ["queen", { top: 0x2c1658, low: 0xd0405a, cloud: 0.8, tone: 0xff90a0, disc: 1.4, rays: 0.7, x: 0.05, y: -0.34, r: 0.27, sun: 0xff7a50, stars: 0.4 }, 0, 9], ["trumpets", { top: 0x4a0c34, low: 0xd08a28, rays: 2, disc: 0.6, x: 0, y: 1.05, r: 0.06, sun: 0xffd070 }, 0, 1.4],
      ["books", { top: 0x140c34, low: 0x4a2c40, stars: 0.7, cloud: 0.6, tone: 0x5a4a70 }], ["bow", { top: 0x2c1048, low: 0xa06428, rays: 1.1, disc: 0.4, x: 0, y: 1.0, r: 0.05, sun: 0xffd070, stars: 0.6 }], ["glass", { top: 0x0a1424, low: 0x2a4454, cloud: 0.6, tone: 0x8098a8, town: 0.6, peak: 0.3, land: 0.4 }], ["fade", { top: 0x04060f, low: 0x2a1c10, cloud: 1.1, tone: 0x3a3440, gale: 0.1, town: 0.6, peak: 0.3, land: 0.4 }, 0, 4], ["lifted", { top: 0x2c6ab4, low: 0xf0b078, cloud: 1, tone: 0xffffff, disc: 0.9, rays: 0.6, x: -0.4, y: 0.6, r: 0.1, gale: 0.16 }], ["chamber", { top: 0x1c0c24, low: 0x8a401c, rays: 0.4, x: -0.4, y: -0.1, sun: 0xffc080, town: 0.8, peak: 0, land: 0.35 }], ["newleaf", { top: 0x1c4a30, low: 0xc8a040, rays: 1.8, disc: 0.6, x: 0, y: 0.75, r: 0.06, sun: 0xe8ffa0, town: 0.4, peak: 0.2, wood: 0.6, land: 0.4 }, 0, 1.4],
    );
    show.lamp.push(["start", 0xe8f0ff, 0.8, 0.5, 1.2, 0.6], ["sunset", 0xff8a30, 4, 0.1, 0.7, 0.6, 2], ["queen", 0xff6a60, 2, 0.2, 0.3, 0.7], ["trumpets", 0xffc860, 3, 0, 1.2, 0.7], ["books", 0x8a80c0, 0.6, -0.4, 0.4, 0.6], ["bow", 0xffc870, 1.8, 0, 0.9, 0.7], ["glass", 0x90b8d0, 0.6, 0, 0.8, 0.6], ["lifted", 0xffd8a8, 2.2, 0.4, 0.9, 0.7], ["chamber", 0xffa850, 2.4, -0.4, 0.2, 0.7, 0, 0.3], ["newleaf", 0xe0ff80, 4, 0, 1.1, 0.5]);
    show.push.push(["sunset", 0.35], ["trumpets", 0], ["bow", 0.3], ["glass", 0], ["newleaf", 0.35]);
    // His court: all the way down at his bow, and up on their toes for the sunset.
    const dusk = C("sunset") - C("start");
    folk("start", "trumpets", [-1.25, -0.85, -0.45, 0.35, 0.72, 1.2], 1.9, (o, s, i) => { const b = smooth((s - 11 - i * 0.14) / 0.7) * (1 - smooth((s - 14.5 - i * 0.1) / 0.8)), up = smooth((s - dusk - 2 - i * 0.2) / 1.5); o.rotation.x = 1.05 * b - 0.3 * up; o.position.y = 0.016 * up * Math.abs(Math.sin(s * 3.1 + i * 1.7)); });
    on("sunset", "trumpets", { a: 0 }, P.flock(13, 0, "birds"), (o) => { o.position.set(0, -D + 0.25, -mid); });
    air("start", "trumpets", sparkle({ n: 24, at: V(0, D + 0.25, -0.5), box: [2.2, 0.2, 0.2], dir: [1, 0, 0], spread: 0.1, speed: 0.06, life: 7, loop: true, size: 0.4, colors: [0xffffff, 0xf0e0e8, 0xd0b0c0], opacity: 0.12, shape: "smoke" }));
    for (const s of [-1, 1]) { paper("trumpets", 0.3, s * 0.62, [-s * 0.32, 1, 0.1], D + 0.1, 240); paper("trumpets", 1.9, s * 0.62, [-s * 0.25, 1, 0.2], D + 0.1, 200); }
    hit("trumpets", 0.3, 0.6); hit("trumpets", 1.9, 0.5);
    const carpet = P.carpet(mid - 0.055, mid + 0.055, 2.75, -0.35);
    on("trumpets", "glass", { a: 0 }, carpet, (o) => { o.position.set(0, 0.004, -mid); });
    // The whole court goes down as he does.
    [-1.35, -1.1, -0.62, -0.4, 0.38, 0.6, 1.0, 1.3].forEach((a, i) => on("trumpets", "glass", { a, r: r1 - 0.025, k: 1.75, turn: a > 0 ? a - 1 : a + 1 }, { g: P.figure([0x7a3b6e, 0x3b5f7a, 0x8a6a2c, 0x4a7a4a][i % 4]!, i % 2 ? "coronet" : "hood") }, (o, s) => { const b = smooth((s - 0.5 - (C("bow") - C("trumpets")) - i * 0.12) / 0.8); o.rotation.x = 1.0 * b; o.position.y = 0.012 * Math.max(0, Math.sin(s * 5 + i)) * (s < 6 ? 1 : 0); }));
    wave("glass", 0.5, 0xb8e0ff, 0.5);
    air("fade", "lifted", sparkle({ n: 130, at: V(0, 0.35, 0), box: [0.6, 1, 0.6], dir: [0, -0.3, 0], spread: 0.5, speed: 0.1, swirl: 1.5, gravity: 0.08, life: 3.4, loop: true, size: 0.055, colors: [0xffd860, 0xd09a28, 0x6a4412], shape: "leaf", floor: D }));
    const rider = P.sprout("split", { crown: true, tall: 0.13, pot: 0x585c62 });
    on("lifted", "chamber", { a: 0 }, P.balloon(rider.g), (o, s) => { const u = clamp((s - 0.8) / Math.max(4, C("chamber") - C("lifted") - 1.5), 0, 1), a = lerp(0.75, -0.95, smooth(u)); o.position.set(Math.sin(a) * 0.5, 0.02 + 0.62 * Math.sin(Math.PI * Math.min(1, u * 1.08)) ** 0.7, Math.cos(a) * 0.5 - mid + 0.02); o.scale.setScalar(1.35); });
    air("newleaf", "end", fireworks(4, [0xe0ff70, 0xffd26a, 0xffffff], 1.05), 0, 0.8); wave("newleaf", 0.4, 0xe0ff80, 0.8);
    burst("newleaf", 0.4, { n: 260, at: V(0, 0.95, 0), speed: 1.1, gravity: 0.2, life: 2.2, colors: [0xffffff, 0xe8ff90, 0x9adf3a], shape: "star" });
  } else if (id === "monstera") {
    // Giants that shake the floor, an arrow that is a swarm, and one small cloud with nobody else to rain on.
    show.land = { land: 0.55, wood: 1 };
    const WOOD: Partial<Sky> = { top: 0x0a3a28, low: 0x4a8a3c, cloud: 0.5, tone: 0xc8f0b0, rays: 1.2, disc: 0.4, x: 0.3, y: 0.95, r: 0.06, sun: 0xe8ffb0 };
    show.sky.push(
      ["start", { top: 0x0a1c30, low: 0x3c5a4a, cloud: 0.5, tone: 0xa0c0b0, stars: 0.4 }, 0, 1.5], ["giants", WOOD], ["post", { top: 0x050c30, low: 0x1c4c9a, stars: 0.8, rays: 0.6, x: -0.5, y: -0.1, sun: 0x90c0ff, land: 0.42, town: 1, wood: 0 }], ["arrow", { top: 0x080c40, low: 0x2a58b0, stars: 1, aurora: 1, glow: 0x5aa8ff, land: 0.42, town: 1, wood: 0 }], ["prince", { top: 0x34145a, low: 0xb06a30, rays: 1.4, disc: 0.5, x: 0, y: 1, r: 0.05, sun: 0xffd070, stars: 0.5, land: 0.45, town: 0.9, wood: 0 }],
      ["palace", { top: 0x1a3a50, low: 0x5a7a78, cloud: 0.6, tone: 0xd0e8e8 }], ["faded", { top: 0x0a1018, low: 0x3a3428, cloud: 0.9, tone: 0x6a6660 }], ["carried", { top: 0x080c18, low: 0x1c2638, cloud: 1.3, tone: 0x5a6a80, gale: 0.1 }], ["scarf", { top: 0x20101c, low: 0xa05424, rays: 0.6, x: -0.4, y: 0, sun: 0xffc080, land: 0.35, town: 0.8, wood: 0.2 }, 0, 1.4], ["giant", { ...WOOD, rays: 2, disc: 0.8, x: 0, y: 0.95 }], ["home", { ...WOOD, top: 0x0a3040, low: 0x7a9a3c, rays: 1.6, stars: 0.6, aurora: 0.5, glow: 0xa8ff7a }],
    );
    show.lamp.push(["giants", 0xc8ff90, 1.8, 0.3, 0.8, 0.6], ["post", 0x70a8ff, 2, -0.5, 0, 0.6], ["arrow", 0x80b8ff, 2.6, 0, 0.4, 0.7], ["prince", 0xffc070, 1.6, 0, 0.7, 0.6], ["faded", 0x90a0b0, 0.6, 0.4, 0.5, 0.6], ["scarf", 0xffa850, 2.6, -0.4, 0.1, 0.7, 0, 0.3], ["giant", 0xd8ff90, 3.2, 0, 1, 0.5]);
    show.push.push(["arrow", 0.3], ["prince", 0], ["yellow", 0.45], ["giant", 0]);
    // Measured, and found wanting. He tries it again on tiptoe.
    on("start", "giants", { a: 0.78, r: mid - 0.02, k: 1, turn: 0 }, P.rule(0.6));
    folk("start", "giants", [0.42, 1.12, -0.7], 1.6, (o, s, i) => { const u = smooth((s - 8.6 - i * 0.2) / 0.5) * (1 - smooth((s - 11.5) / 0.6)); o.rotation.z = 0.22 * u * Math.sin(s * 7 + i); o.position.y = 0; }, ["helm", "hood"]);
    for (const x of [0.5, 1.2, 1.9]) wave("giants", x, 0xa8e070, 0.8);
    air("giants", "post", sparkle({ n: 60, at: V(0, D + 0.4, 0), box: [1.4, 1, 0.8], dir: [0, 1, 0], spread: 1, speed: 0.05, wander: 0.1, life: 3, loop: true, size: 0.022, colors: [0xf0ffb0, 0xc8ff70, 0x5aa030] }));
    air("arrow", "prince", P.arrows(26, rim + 0.17), 0, 3.6);
    air("arrow", "prince", sparkle({ n: 130, at: V(0, 0.25, 0), box: [0.8, 0.6, 0.7], dir: [0, 1, 0], spread: 1, speed: 0.08, swirl: 1.4, life: 1.6, loop: true, size: 0.018, colors: [0xffffff, 0x9ad0ff, 0x3a70e0], shape: "star" }), 0, 3.6);
    wave("arrow", 3.6, 0x80b8ff, 0.5); royal("prince"); wave("palace", 0.5, 0xc8e8ff, 0.5);
    on("carried", "scarf", { a: 0, r: 0, y: 0.92 - D }, P.cloud());
    storm("yellow", [{ t: 5.5, to: V(0.1, 0.5, 0.1) }], 9);
    air("carried", "scarf", sparkle({ n: 80, at: V(0, D + 0.004, 0), box: [0.5, 0, 0.5], dir: [0, 1, 0], spread: 0.8, speed: 0.22, gravity: 1.2, life: 0.4, loop: true, size: 0.012, colors: [0xffffff, 0xa8d8ff, 0x5a90c0] }), 0, 1.5);
    burst("scarf", 0.3, { n: 160, at: V(0, 0.2, 0), gravity: 0.1, speed: 0.6, life: 2.2, colors: [0xffffff, 0xffc080, 0xff7a40], shape: "star" });
    wave("giant", 0.5, 0xc8ff80, 1.2); wave("giant", 1.6, 0xc8ff80, 0.8);
    air("giant", "end", sparkle({ n: 130, at: V(0, D + 0.4, 0), box: [1.6, 1.1, 0.9], dir: [0, 1, 0], spread: 1, speed: 0.06, wander: 0.14, life: 3.4, loop: true, size: 0.026, colors: [0xfaffc0, 0xd0ff70, 0x6ab030] }));
    on("giant", "end", { a: -2.45, r: 0.6, turn: 0 }, P.giant(0.95)); on("giant", "end", { a: -1.95, r: 0.66, turn: 0 }, P.giant(0.6)); on("giant", "end", { a: 1.95, r: 0.66, turn: 0 }, P.giant(0.62));
    paper("home", 0.6, -0.5, [0.4, 1, 0.1]); paper("home", 0.6, 0.5, [-0.4, 1, 0.1]);
  } else if (id === "palm") {
    // Written in the stars over a river; a ball; a crash; and at the end the doors, the snow, and a sky of lanterns.
    show.land = { land: 0.55, peak: 0.85, wood: 0.35 };
    const RIVER: Partial<Sky> = { top: 0x050c36, low: 0x0c4a68, stars: 1.2, aurora: 0.55, glow: 0x5ad8c8, disc: 0.9, rays: 0.3, x: -0.5, y: 0.75, r: 0.1, sun: 0xdce8ff };
    show.sky.push(
      ["start", { ...RIVER, land: 0.3, peak: 0.1, wood: 0.9 }, 0, 1.5], ["came", { top: 0x4a78b0, low: 0xe8b0a0, cloud: 0.6, tone: 0xffffff, disc: 0.7, rays: 0.6, x: 0.45, y: 0.2, r: 0.1, sun: 0xffe0b0 }], ["light", { top: 0x6a3a6a, low: 0xffa850, cloud: 0.4, tone: 0xffe0c0, disc: 1.4, rays: 2, x: 0.45, y: 0.72, r: 0.15, sun: 0xffd890 }], ["sent", { top: 0x2a3450, low: 0x8a6a60, cloud: 0.9, tone: 0xa8a0b0, gale: 0.05 }], ["alone", { top: 0x34145a, low: 0xb06a30, rays: 1.3, disc: 0.5, x: 0, y: 1, r: 0.05, sun: 0xffd070, stars: 0.5 }],
      ["bound", { top: 0x20140e, low: 0x7a5228, cloud: 0.7, tone: 0xb09060, heat: 0.15 }, 0, 4], ["doors", { top: 0x5a90d0, low: 0xb8cce4, cloud: 0.5, tone: 0xffffff, disc: 0.9, rays: 1.5, x: 0, y: 0.35, r: 0.2, sun: 0xffffff }, 1.6, 2.4], ["cold", { top: 0x18386a, low: 0x90b4d0, cloud: 0.9, tone: 0xe0f0ff, disc: 1, rays: 0.9, x: 0.3, y: 0.7, r: 0.12, sun: 0xf0f6ff, gale: 0.2 }], ["candle", { top: 0x050826, low: 0x2a2050, stars: 1.3, aurora: 0.9, glow: 0x7a9aff }],
    );
    show.lamp.push(["start", 0x5ac8ff, 1.6, 0, -0.1, 0.8], ["came", 0xffd8c0, 1.4, 0.5, 0.6, 0.6], ["light", 0xffc060, 4, 0.5, 0.9, 0.6], ["sent", 0xa0a8c0, 0.6, 0, 0.6, 0.6], ["alone", 0xffc070, 1.8, 0.2, 0.7, 0.7], ["bound", 0xd09050, 0.9, 0, 0.5, 0.7], ["doors", 0xffffff, 4.4, 0, 0.7, 0.4, 1.6], ["cold", 0xc0d8ff, 2, 0.3, 0.8, 0.6], ["candle", 0xffa040, 2.4, 0, 0.1, 0.8, 0, 0.3]);
    show.push.push(["light", 0.25], ["sent", 0], ["climb", 0.4, -1], ["bound", 0], ["candle", 0.3]);
    air("start", "light", flood(rim, D, (s) => 1 - smooth((s - (C("came") - C("start"))) / 3), false, 0x1a8ad0));
    on("start", "came", { a: 0 }, P.omen(), (o) => { o.position.set(0.12, 0.72 - D, -mid - 0.72); o.scale.setScalar(1.15); });
    air("start", "came", sparkle({ n: 110, at: V(0, D + 0.35, 0), box: [1.5, 0.9, 0.8], dir: [0, 1, 0], spread: 1, speed: 0.05, wander: 0.12, life: 3, loop: true, size: 0.024, colors: [0xf0ffd0, 0xa8ffc0, 0x40a0a0] }));
    burst("came", 0.6, { n: 200, at: V(0, 0.3, 0), gravity: 0.2, life: 2.2, colors: [0xffffff, 0xffc0d0, 0xff80a0], shape: "star" }); wave("came", 0.6, 0xffd0c0, 0.5);
    air("light", "sent", sparkle({ n: 150, at: V(0, 0.2, 0), box: [0.9, 0.9, 0.8], dir: [0, 0, 1], spread: 0.6, speed: 0.06, swirl: 1.3, wander: 0.08, life: 4, loop: true, size: 0.034, colors: [0xffd8e4, 0xff9ab8, 0xffd890], shape: "leaf", floor: D }));
    // A ball: four couples, waltzing round her.
    for (let i = 0; i < 4; i++) { const g = new THREE.Group(), his = P.figure([0x2f4a7a, 0x4a2f6a, 0x7a2f3f, 0x2f6a5a][i]!, "coronet"), hers = P.figure([0xf0b0c8, 0xf4d890, 0xb8e0f0, 0xd8b8f0][i]!, "coronet"); his.position.x = -0.022; his.rotation.y = Math.PI / 2; hers.position.x = 0.022; hers.rotation.y = -Math.PI / 2; g.add(his, hers); on("light", "sent", { a: 0 }, { g }, (o, s) => { const a = s * 0.32 + (i * Math.PI) / 2; o.position.set(Math.sin(a) * (r1 - 0.05), 0.01 * Math.abs(Math.sin(s * 2.6 + i)), Math.cos(a) * (r1 - 0.05) - mid); o.rotation.set(0, s * 2.2 + i, 0.06 * Math.sin(s * 2.6)); o.scale.setScalar(1.75); }); }
    for (const c of ["climb", "again"]) { const at = c === "climb" ? C("down") - C("climb") + 0.4 : 1.9; wave(c, at, 0xe0c090, 1.5); burst(c, at, { n: 170, at: V(0.1, 0.35, 0.1), speed: 1, gravity: 0.7, life: 2.4, wander: 0.15, size: 0.045, colors: [0x7ac04a, 0x4a9038, 0xb8b850], shape: "leaf" }); once(c, at, 3, sparkle({ n: 34, at: V(0, D, 0), box: [0.7, 0, 0.7], dir: [0, 1, 0], spread: 1, speed: 0.2, drag: 1.4, life: 1.9, size: 0.14, swell: 1.2, colors: [0xa89880, 0x6a5e50, 0x2a2622], opacity: 0.4, shape: "smoke" })); }
    const coil = Array.from({ length: 60 }, (_, i) => { const a = i * 0.62, r = 0.075 + 0.02 * Math.sin(i * 0.3); return V(Math.sin(a) * r, 0.24 + i * 0.0042, Math.cos(a) * r - 0.08); });
    const cord = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(coil), 300, 0.0032, 6), new THREE.MeshStandardMaterial({ color: 0xf0dcb0, roughness: 0.9, emissive: 0x5a4a28, emissiveIntensity: 0.4 }));
    const cg = new THREE.Group(); cg.add(cord); cord.castShadow = true;
    once("bound", 0, 6.4, { g: cg, step: (s) => { cord.geometry.setDrawRange(0, Math.floor(smooth(s / 2.8) * 300) * 36); cg.scale.setScalar(1 - 0.25 * smooth((s - 5.4) / 0.9)); } });
    air("bound", "doors", sparkle({ n: 60, at: V(0, 0.3, 0), box: [0.5, 0.5, 0.5], dir: [0, -1, 0], spread: 0.4, speed: 0.1, gravity: 0.12, wander: 0.12, life: 3, loop: true, size: 0.045, colors: [0xe0b850, 0xb08030, 0x6a4418], shape: "leaf", floor: D }), 0, 5);
    wave("doors", 2, 0xffffff, 1);
    air("doors", "candle", sparkle({ n: 240, at: V(0, 0.3, -0.5), box: [0.3, 0.7, 0.1], dir: [0, 0.05, 1], spread: 0.6, speed: 0.9, drag: 0.7, wander: 0.2, life: 2.4, loop: true, size: 0.026, colors: [0xffffff, 0xe8f2ff, 0xb8d0f0], floor: D }, (s) => smooth((s - 1.6) / 1.5)), 0, 0);
    air("cold", "end", sparkle({ n: 260, at: V(0, 0.35, 0), box: [1.5, 1.3, 1], dir: [0, -1, 0], spread: 0.3, speed: 0.14, swirl: 0.8, wander: 0.12, life: 4, loop: true, size: 0.022, colors: [0xffffff, 0xf0f6ff, 0xc8d8f0], floor: D }));
    air("candle", "end", P.lanterns(26, 0.52, D + 0.02), 0, 1);
    air("candle", "end", sparkle({ n: 90, at: V(0, D, 0), box: [1.3, 0, 0.8], dir: [0, 1, 0], spread: 0.15, speed: 0.22, wander: 0.08, life: 4, loop: true, size: 0.018, colors: [0xffe8b0, 0xffb050, 0xff7020] }), 0, 1);
  }
  return show;
}
