import * as THREE from "three";
import type { Element } from "./element.ts";
import { WORM } from "./own.ts";
import { REST, acted, type Pose } from "./acts.ts";
import { DRESS } from "./dress.ts";
import { paint, type Part } from "./paint.ts";
import { isLite } from "@ceo/engine/web/lite.ts";
import { isPhone } from "@ceo/engine/web/phone.ts";
import { PI, clamp, cos, ease, sin } from "./felt.ts";
import { KEPT, piece, printed, type FeltLight } from "./cutout.ts";
import { track, type Cut, type Dress, type Pace, type Scene, type Spot3, type Track, type Worn } from "./scene.ts";
import { heightAt } from "./world.ts";

/**
 * The monkeys in each little world (#1393; Nikita: "It'd be funny if the humans in the animation were monkeys too"), as felt puppets
 * like the ones in his show: flat pieces, each painted whole, laid over one another and turning at the shoulder, the elbow
 * and the neck, standing up off the page on a hinge (2026-12-30: "the characters and stuff maybe shouldn't be 3D"). The puppets are
 * our own, dressed for the kind of story. Never a likeness of anybody in a book.
 */

/** One puppet. */
class Figure {
  readonly group = new THREE.Group();
  private hip = new THREE.Group();
  private neck = new THREE.Group();
  private arm: { up: THREE.Group; low: THREE.Group }[] = [];
  private hand = new THREE.Group();
  private legs: THREE.Group[] = [];
  private cape: THREE.Mesh | null = null;
  private tie: THREE.Mesh | null = null;
  private lids: THREE.Mesh | null = null;
  readonly skins: THREE.MeshBasicMaterial[] = [];

  private wings: THREE.Object3D[] = [];
  constructor(readonly seed: number) {}
  /** Cut and sewn a piece at a time, so the page never waits for the whole of it. */
  async sew(d: Dress, light: FeltLight, pace: Pace): Promise<this> {
    const got = new Map((await paint({ kind: "dress", dress: d }, pace)).map((p) => [p.name, { cloth: p.cloth, map: printed(p.cloth) }]));
    const put = async (name: Part, at: number, to: THREE.Object3D) => { const c = got.get(name)!, m = piece(c.cloth, c.map, at, light, THICK); this.skins.push(m.material); to.add(m); await pace(); return m; };
    const pivot = (to: THREE.Object3D, x: number, y: number) => { const g = new THREE.Group(); g.position.set(x, y, 0); to.add(g); return g; };
    this.group.add(this.hip);
    await put("tail", 1, pivot(this.hip, 0.1, 0.18));
    if (got.has("wing")) for (const k of [1, -1]) { const g = pivot(this.hip, -k * 0.05, 0.52); g.scale.x = k; await put("wing", 1, g); this.wings.push(g); }
    if (got.has("cape")) this.cape = await put("cape", 2, pivot(this.hip, -0.02, 0.62));
    if (got.has("leg")) for (const k of [-1, 1]) { const l = pivot(this.hip, k * 0.085, 0.27); await put("leg", 3, l); this.legs.push(l); }
    // The far arm holds the thing and goes behind; the near one is over everything.
    for (const [i, k] of [1, -1].entries()) {
      const up = pivot(this.hip, k * 0.15, 0.585), low = pivot(up, 0, -0.19), at = i ? 12 : 4;
      await put("upper", at, up);
      if (!i) {
        this.hand = pivot(low, 0, -0.235);
        if (got.has("prop")) await put("prop", at + 1, this.hand);
      }
      await put("lower", at + 2, low);
      this.arm.push({ up, low });
    }
    await put("body", 8, this.hip);
    if (got.has("tie")) this.tie = await put("tie", 9, pivot(this.hip, 0, 0.62));
    this.neck.position.set(0, 0.65, 0);
    this.hip.add(this.neck);
    await put("head", 10, this.neck);
    if (got.has("lids")) this.lids = await put("lids", 11, this.neck);
    if (got.has("boat")) await put("boat", 16, this.hip);
    return this;
  }
  pose(t: number, p: Partial<Pose>) {
    const q = { ...REST, ...p }, [far, near] = this.arm;
    this.hip.rotation.z = q.lean;
    far!.up.rotation.z = q.b;
    far!.low.rotation.z = q.eb;
    near!.up.rotation.z = -q.a;
    near!.low.rotation.z = -q.ea;
    // What it holds keeps its own angle, however the arm turns.
    this.hand.rotation.z = -(q.b + q.eb + q.lean) + q.prop;
    this.neck.rotation.z = q.head + 0.03 * sin(t * 1.7 + this.seed);
    // Turned a little to either side as it acts, so its layers slide over each other.
    this.neck.rotation.y = 0.34 * sin(t * 0.83 + this.seed);
    this.neck.rotation.x = 0.1 * sin(t * 1.21 + this.seed);
    this.hip.rotation.y = 0.24 * sin(t * 0.61 + this.seed * 2);
    far!.up.rotation.y = -0.35;
    near!.up.rotation.y = 0.3;
    this.wings.forEach((w, i) => (w.rotation.y = (i ? -1 : 1) * (0.35 + 0.55 * sin(t * 5.2 + this.seed))));
    this.legs[0]?.rotation.set(0, 0, -q.la);
    this.legs[1]?.rotation.set(0, 0, q.lb);
    if (this.cape) { this.cape.rotation.z = q.cape + 0.12 * sin(t * 6.1 + this.seed) + 0.06 * sin(t * 13.7); this.cape.scale.set(1 + 0.05 * sin(t * 8.3), 1 + 0.12 * sin(t * 9.1 + 1), 1); }
    if (this.tie) this.tie.rotation.z = -q.lean * 1.3 + 0.16 * sin(t * 3.1);
    if (this.lids) this.lids.visible = (t * 0.31 + this.seed * 0.37) % 1 < 0.035;
  }
  dispose() {
    this.group.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
    for (const m of this.skins) { m.map?.dispose(); m.dispose(); }
  }
}

/** A felt cut-out that is no monkey: a cat, a ship, a sign (scene.ts, `Cut`). */
class Piece {
  readonly group = new THREE.Group();
  readonly skins: THREE.MeshBasicMaterial[] = [];
  private parts: { g: THREE.Group; x: number; y: number; layer: Cut["layers"][number]; skin: THREE.MeshBasicMaterial }[] = [];
  private px: number;
  constructor(readonly cut: Cut) {
    // As fine as it will be seen: a large one gets more dots.
    const size = typeof cut.size === "number" ? cut.size : Math.max(...(cut.size.k ?? []).map((k) => k[1]), cut.size.v ?? 0.1), [l, b, r, t] = cut.box;
    this.px = Math.min(1500 / Math.max(r - l, t - b), Math.max(260, size * (isPhone() || isLite() ? 2600 : 3400)));
  }
  async sew(light: FeltLight, pace: Pace): Promise<this> {
    const cloths = await paint({ kind: "cut", box: this.cut.box, px: this.px, layers: this.cut.layers.map((l) => l.pieces), ...(this.cut.melt && { melt: this.cut.melt }) }, pace);
    for (const [i, l] of this.cut.layers.entries()) {
      const g = new THREE.Group(), [x, y] = l.at ?? [0, 0], { cloth } = cloths[i]!;
      // A part turns about its own joint, wherever it was drawn.
      const m = piece(cloth, printed(cloth), i * 2 + 1, light, this.cut.thick ?? THICK, true);
      m.position.x = -x;
      m.position.y = -y;
      g.position.set(x, y, 0);
      g.add(m);
      this.group.add(g);
      this.skins.push(m.material);
      this.parts.push({ g, x, y, layer: l, skin: m.material });
      await pace();
    }
    return this;
  }
  act(t: number) {
    const all = this.cut.fade === undefined ? 1 : track(this.cut.fade, t);
    for (const { g, x, y, layer: l, skin } of this.parts) {
      if (l.swing !== undefined) g.rotation.z = track(l.swing, t);
      if (l.move) g.position.set(x + track(l.move[0], t), y + track(l.move[1], t), 0);
      skin.opacity = clamp(all * (l.fade === undefined ? 1 : track(l.fade, t)));
      g.visible = skin.opacity > 0.01;
    }
  }
  dispose() {
    this.group.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
    for (const m of this.skins) { m.map?.dispose(); m.dispose(); }
  }
}

const THICK = 0.03;
interface Troupe { players: Figure[]; pieces: Piece[]; scene: Scene | null; e: Element }

export class Monkey {
  readonly group = new THREE.Group();
  private made = new Map<string, Troupe>();
  private on: Troupe | null = null;
  private light: FeltLight = { uFrom: { value: new THREE.Vector3(-0.5, 0.7, 0.6) }, uGlow: { value: new THREE.Color() } };

  async make({ key, e, scene }: Worn, pace: Pace): Promise<void> {
    if (this.made.has(key)) return;
    // Dune's rider has two friends watching, and cheering.
    const wear = scene ? scene.cast.map((c) => c.dress) : Array.from({ length: e === "sand" ? 3 : 1 }, () => DRESS[e]), players: Figure[] = [], pieces: Piece[] = [];
    const [cast, cuts] = await Promise.all([Promise.all(wear.map((d, i) => new Figure(i * 2.3).sew(d, this.light, pace))), Promise.all((scene?.cuts ?? []).map((c) => new Piece(c).sew(this.light, pace)))]);
    players.push(...cast);
    pieces.push(...cuts);
    if (this.made.has(key)) for (const f of [...players, ...pieces]) f.dispose();
    else this.made.set(key, { players, pieces, scene, e });
  }
  /** The puppets and pieces made for a book, worn or not. */
  of(key: string): readonly THREE.Object3D[] {
    const t = this.made.get(key);
    return t ? [...t.players, ...t.pieces].map((f) => f.group) : [];
  }
  get skins(): THREE.Object3D[] {
    return this.on ? [...this.on.players, ...this.on.pieces].map((f) => f.group) : [];
  }
  wear(key: string, light: THREE.Color) {
    const next = this.made.get(key);
    if (!next) return;
    this.on = next;
    this.group.clear();
    this.light.uGlow.value.copy(light);
    const tint = new THREE.Color(1, 1, 1).lerp(light, 0.22);
    for (const f of [...next.players, ...next.pieces]) {
      for (const m of f.skins) m.color.copy(tint);
      this.group.add(f.group);
    }
    for (const [k, old] of this.made) if (this.made.size > KEPT && old !== next) { for (const f of [...old.players, ...old.pieces]) f.dispose(); this.made.delete(k); }
  }
  dispose() {
    for (const l of this.made.values()) for (const f of [...l.players, ...l.pieces]) f.dispose();
    this.made.clear();
  }
  /** Everybody in a book's own scene, where its tracks and its play say. */
  private perform({ players, pieces, scene }: Troupe, t: number, fold: number) {
    const s = scene!, put = (o: THREE.Object3D, at: readonly [Track, Track | null, Track], on: string | undefined, size: number, tilt: number, turn: number, lift: number) => {
      const home: Spot3 | undefined = on ? s.tracks?.[on] : undefined, [ox, oy, oz] = home ? home.map((k) => track(k, t)) as [number, number, number] : [0, 0, 0], x = ox + track(at[0], t), z = oz + track(at[2], t);
      const y = at[1] === null ? heightAt("sand", x, z, s.ground) + 0.0145 : oy + track(at[1], t) + 0.0175;
      o.position.set(x, y + lift * size, z);
      o.scale.setScalar(Math.max(size, 1e-4));
      o.rotation.set(fold - 0.12, turn, tilt);
    };
    s.cast.forEach((c, i) => {
      const f = players[i]!, p = acted(c.play, t, f.seed);
      put(f.group, c.at, c.on, c.size ?? 0.08, track(c.tilt, t), track(c.turn, t), p.up);
      f.pose(t, p);
    });
    for (const p of pieces) {
      put(p.group, p.cut.at, p.cut.on, track(p.cut.size, t), track(p.cut.tilt, t), track(p.cut.turn, t), 0);
      p.act(t);
    }
    // Far ones first, each whole before the next. What stands well behind goes behind the haze too.
    const all = [...players, ...pieces].sort((a, b) => a.group.position.z - b.group.position.z);
    all.forEach((f, i) => {
      const from = f.group.position.z < -0.13 ? 2.3 + (0.6 * i) / all.length : 4.6 + (3.2 * i) / all.length, room = (f.group.position.z < -0.13 ? 0.6 : 3.2) / all.length;
      f.group.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.renderOrder = from + room * Math.min(0.98, (o.userData.at as number) / 60); });
    });
  }

  /** `up`, 0 to 1: how far the world has come out. */
  step(t: number, up: number) {
    const main = this.on?.players[0], e = this.on?.e ?? "sand", at = (x: number, z: number) => heightAt(e, x, z) + 0.0175;
    this.group.visible = up > 0.35;
    if (!this.on || !this.group.visible) return;
    this.light.uFrom.value.set(-0.55 + 0.25 * sin(t * 0.5), 0.7, 0.6);
    // Each stands up off the page on its fold, a little too far, and settles.
    const rise = clamp((up - 0.4) / 0.5), fold = -(PI / 2) * (1 - rise) + 0.3 * sin(rise * PI * 2) * (1 - rise);
    if (this.on.scene) return this.perform(this.on, t, fold);
    if (!main) return;
    const stand = (f: Figure, x: number, y: number, z: number, size: number, turn = 0) => { f.group.position.set(x, y, z); f.group.scale.setScalar(size); f.group.rotation.set(fold - 0.12, turn, 0); };
    if (e === "sand") {
      // It beats the sand with its staff until something answers, leaps as that breaks out, and rides on its back.
      const out = Math.max(WORM.out(t), 0.2), k = clamp((t - WORM.at - 0.35) / 1.4), go = ease(k), seat = 0.62, [x, y, z] = WORM.spine(seat * out, t), [x1, y1] = WORM.spine(seat * out + 0.05, t);
      const X = 0.052, Z = 0.092, Y = at(X, Z) - 0.004, beat = Math.max(0, sin(t * 5.2)) ** 2, fear = ease((t - WORM.at + 1.5) / 0.7) * (1 - go), tilt = Math.atan2(y1 - y, x1 - x);
      stand(main, X + (x - X) * go, Y + (y + 0.0345 + 0.0175 - Y) * go + 0.07 * sin(PI * k), Z + (z + 0.012 - Z) * go, 0.074, 0.2 * sin(t * 0.7));
      if (k <= 0) main.pose(t, { b: 0.95 + 0.5 * beat * (1 - fear), eb: 0.9 + 0.3 * beat, prop: PI + 0.08, a: 0.5 + 1.9 * fear, ea: 0.7, head: -0.1 + 0.28 * fear, lean: 0.08 - 0.2 * fear - 0.05 * beat, cape: 0.1 });
      else if (k < 1) main.pose(t, { b: 2.2, eb: 0.4, prop: -0.5, a: 2.3, ea: 0.3, lean: 0.5 * sin(PI * k * 2), head: 0.15, cape: -0.6 });
      else main.pose(t, { b: 0.85 + 0.08 * sin(t * 3.1), eb: 0.75, prop: -0.35 + 0.05 * sin(t * 3.1), a: 2.25 + 0.4 * sin(t * 2.7), ea: 0.35 + 0.3 * sin(t * 2.7 + 0.6), lean: tilt * 0.35 + 0.1 * sin(t * 2.1), head: 0.1 * sin(t * 1.3), cape: 0.15 + 0.1 * sin(t * 1.9) });
      const cheer = ease((t - WORM.at - 1.9) / 0.8), duck = ease((t - WORM.at + 0.4) / 0.5) * (1 - cheer);
      ([[0.118, 0.082, 0.05], [0.142, 0.045, 0.044]] as const).forEach(([x2, z2, size], i) => {
        const f = this.on!.players[i + 1]!, hop = cheer * Math.abs(sin(t * 4.4 + i * 1.3));
        stand(f, x2, at(x2, z2) - 0.003 + 0.006 * hop - 0.008 * duck, z2, size, -0.25);
        f.pose(t, { a: 0.4 + cheer * (2.0 + 0.4 * sin(t * 7 + i)) + duck * 1.7, ea: 0.3 + duck, b: 0.6 + cheer * 1.5, eb: 0.5 + duck * 0.6, prop: 0.1 - 0.3 * cheer * sin(t * 4.4 + i), lean: 0.1 * sin(t * 2.2 + i) * cheer + 0.15 * duck, head: 0.16 });
      });
    } else if (e === "storm") {
      const a = -t * 1.3, r = 0.085 + 0.012 * sin(t * 0.7);
      stand(main, cos(a) * r, 0.085 + 0.022 * sin(t * 1.1), 0.02 + sin(a) * r * 0.72, 0.074);
      main.pose(t, { lean: 0.5 * sin(t * 1.3), a: 2.3 + 0.6 * sin(t * 9), ea: 0.5, b: 1.5, eb: 0.4, prop: -0.5, la: 0.5 * sin(t * 10), lb: -0.5 * sin(t * 10), head: 0.2, cape: 0.3 });
    } else if (e === "sea") {
      const a = -t * 0.62, r = 0.09, row = t * 5;
      stand(main, cos(a) * r, 0.012 + 0.004 * sin(t * 3), 0.012 + sin(a) * r * 0.74, 0.076);
      main.pose(t, { lean: 0.16 * sin(t * 2.2), b: 0.9 + 0.35 * sin(row), eb: 0.8 + 0.4 * cos(row), prop: 2.6 + 0.3 * sin(row), a: 0.6 + 0.4 * sin(row), ea: -0.9, head: 0.12 * sin(t * 1.4) });
    } else if (e === "stars") {
      stand(main, -0.085 + 0.012 * sin(t * 0.31), 0.075 + 0.012 * sin(t * 0.47), 0.085, 0.08);
      main.pose(t, { lean: 0.25 + 0.25 * sin(t * 0.36), a: 2.4 + 0.4 * sin(t * 2.6), ea: 0.3 + 0.4 * sin(t * 2.6), b: 0.9 + 0.2 * sin(t * 0.8), la: 0.3 + 0.2 * sin(t * 0.8), lb: 0.2 + 0.2 * cos(t * 0.7) });
    } else if (e === "fire") {
      const jump = Math.max(0, sin(t * 1.1) - 0.9) * 10;
      stand(main, -0.098, at(-0.098, 0.062) - 0.004 + 0.012 * Math.abs(sin(t * 9)) * jump, 0.066, 0.08);
      main.pose(t, { b: 0.95 + 0.06 * sin(t * 1.9), eb: 0.6, prop: -0.85, a: 0.4 + 1.9 * jump, ea: 0.4, head: -0.1 + 0.08 * sin(t * 1.4) });
    } else if (e === "frost") {
      const w = t * 3;
      stand(main, 0.035, at(0.035, 0.09) - 0.004, 0.094, 0.08);
      main.pose(t, { lean: -0.12 + 0.05 * sin(w), b: 0.9 + 0.06 * sin(w), eb: 0.7, prop: -0.12, a: 0.9 + 0.5 * sin(w), ea: 0.7, head: 0.08 });
    } else if (e === "wild") {
      const w = t * 0.2, x = 0.115 * sin(w), z = 0.104, step = t * 5;
      stand(main, x, at(x, z) - 0.004 + 0.002 * Math.abs(sin(step)), z, 0.078, 0.15 * sin(t));
      main.pose(t, { lean: 0.06 * sin(step), b: 0.8 + 0.1 * sin(step), eb: 0.8, prop: -0.08, a: 0.3 + 0.3 * sin(step), ea: 0.4, head: 0.2 * sin(t * 0.9) });
    } else if (e === "beast") {
      // Standing its ground, more or less: it hops back as the thing comes down, and swings.
      const k = (0.5 + 0.5 * sin(t * 0.95)) ** 5, x = -0.06 - 0.02 * k, z = 0.08 + 0.016 * k;
      stand(main, x, at(x, z) - 0.002 + 0.02 * sin(PI * k), z, 0.082, 0.25);
      main.pose(t, { lean: 0.05 + 0.28 * k, b: 1.0 + 1.3 * k + 0.1 * sin(t * 3), eb: 0.6 - 0.2 * k, prop: -0.75 + 0.9 * k, a: 0.6 + 1.3 * k, ea: 0.9, la: 0.22 + 0.3 * k, lb: 0.25, head: -0.12 - 0.1 * k });
    } else if (e === "fleet") {
      // On the back of our ship; own.ts moves it the same way.
      const kick = Math.max(0, sin(t * 2.2)) * Math.max(0, sin(t * 26));
      stand(main, -0.041 + 0.04 * sin(t * 0.3), 0.118 + 0.006 * sin(t * 0.8) + 0.0125 + 0.0175, 0.052, 0.074, 0.15);
      main.pose(t, { b: 1.35 + 0.1 * kick, eb: 0.75, prop: -0.75 - 0.15 * sin(t * 0.7), a: 0.9 + 0.3 * sin(t * 1.7), ea: 1.1, la: 0.2, lb: 0.22, lean: 0.05 * sin(t * 1.6) + 0.05 * kick, head: -0.1 });
    } else {
      stand(main, -0.092 + 0.006 * sin(t * 0.6), 0.072 + 0.01 * sin(t * 1.3), 0.075, 0.08);
      main.pose(t, { b: 1.7 + 0.2 * sin(t * 1.7), eb: 0.5, prop: -0.4, a: 1.7 + 0.35 * sin(t * 1.7 + 1), ea: 0.6, lean: 0.07 * sin(t * 0.9), head: 0.1 });
    }
  }
}
