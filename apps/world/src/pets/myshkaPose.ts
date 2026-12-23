import { AnimationMixer, Euler, LoopPingPong, LoopRepeat, Quaternion, Vector3, type AnimationAction, type AnimationClip, type Bone, type Object3D } from "three";
import type { PetMode } from "./types.ts";

/*
 * How Myshka moves. His body is a Meshy export with no clips of its own. Two clips baked onto it from another cat's
 * rig are played (Groom and a plain Sit, scripts/retarget-cat.mjs); everything else is worked out here on his own
 * skeleton:
 *
 * - Walk, trot and gallop: each paw is put where a cat's goes and the leg bent to reach it (MYSHKA_WALK). A paw that
 *   is down goes back under him at exactly the speed he goes forward, so he never skates across the floor.
 * - Idle: standing, breathing, looking about, weight shifting, ears swivelling, tail swishing.
 * - Sit: the baked sit, with his head free to look around.
 * - Nap: a loaf, built on his own skeleton, legs tucked, chin down, tail wrapped round, slow breathing.
 * - Stretch: getting up from a nap he does the long front stretch first, chest down and rump up.
 * - Groom: the baked clip, sitting and washing a paw and his face.
 * - On top of all of it a "life" layer: ear flicks, tail sway, looking at things, which runs through the clips too.
 *
 * Procedural turns are about the cat's own axes (+Y up, +Z forward, +X his left), applied after the mixer, so
 * they stack on whatever the clips are doing.
 */

/** His SmartRig bones by role. Sides are his own: L is his left, +X when he faces +Z. */
export const MYSHKA_BONES = {
  root: "Bone_000",
  hips: "Bone_001",
  spine1: "Bone_003",
  spine2: "Bone_002",
  chest: "Bone_026",
  chest2: "Bone_025",
  shoulders: "Bone_024",
  neck1: "Bone_028",
  neck2: "Bone_027",
  head: "Bone_036",
  face: "Bone_035",
  jaw: "Bone_069",
  /** The ruff under his chin. The export models it jutting forward; see MYSHKA_RUFF. */
  ruff: "Bone_034",
  /** The fur hanging off his chin down the front of his throat: from the side, it's what reads as his chest. */
  bib: "Bone_071",
  earL: "Bone_062",
  earR: "Bone_064",
  /** Shoulder, elbow, forearm, paw, toes, toe tips. */
  foreL: ["Bone_032", "Bone_031", "Bone_050", "Bone_049", "Bone_048", "Bone_047"],
  foreR: ["Bone_030", "Bone_029", "Bone_043", "Bone_042", "Bone_041", "Bone_040"],
  /** Thigh, shin, hock, foot, toes. */
  hindL: ["Bone_009", "Bone_008", "Bone_007", "Bone_006", "Bone_005"],
  hindR: ["Bone_015", "Bone_014", "Bone_013", "Bone_012", "Bone_011"],
  /** Base to tip. */
  tail: ["Bone_021", "Bone_020", "Bone_019", "Bone_018", "Bone_017", "Bone_016"],
} as const;

/** The ruff is pulled in: shrunk about its root and tipped back toward the chest, so it sits like fur, not a bib. */
export const MYSHKA_RUFF = { scale: 0.6, tuck: 0.45 };

/** The bib under his chin tucked in and the neck lifted a touch, whatever he is doing. */
export const MYSHKA_CARRIAGE = { neck1: -0.06, head: 0.06, bib: 0.15, ruff: 0.1 };

/** Clip names as baked. */
export const MYSHKA_CLIPS = { groom: "Groom", sit: "Sit" } as const;

/** Tuning. Speeds in model units a second (he's 1.7 tall and 2.7 long at rest). */
export const MYSHKA_GAIT = {
  /** Below this he's standing; above it the walk fades in. */
  still: 0.25,
  /** Walk fades out and the gallop in across this band. */
  runFrom: 3.4,
  runTo: 5.2,
  /** Seconds a stretch takes on getting up. */
  stretch: 2.6,
};

/**
 * His gaits, worked out rather than played: the walk and run baked from another cat's rig kept his forearms folded back
 * under his belly and his neck flat out, so his legs trailed him and his chest led. All in model units, measured from
 * the skeleton's own rest pose.
 *
 * A cat walks hind, fore, hind, fore up one side and then the other, each paw on the ground well over half the time.
 * Faster, the diagonal pairs close up into a trot, and flat out the hind legs drive together and the back bends and
 * opens with them. `lead` is where the middle of a paw's step lies along him.
 */
export const MYSHKA_WALK = {
  /** Travel in one full stride: at a standstill, and more for each unit a second. */
  stride: [0.72, 0.42] as const,
  strideMax: 1.75,
  gallop: [0.95, 0.33] as const,
  /** How much of a stride each paw is down: strolling, trotting, flat out. */
  duty: [0.66, 0.54, 0.3] as const,
  fore: { lead: 0.76, stand: 0.76, track: 0.085, lift: 0.13 },
  hind: { lead: -0.5, stand: -0.56, track: 0.085, lift: 0.08 },
  /** He goes a little lower than he stands. */
  sink: 0.035,
};
/** When each paw comes down, as a part of the stride. In the order left hind, left fore, right hind, right fore. */
const FALL = { walk: [0, 0.23, 0.5, 0.73], trot: [0, 0.5, 0.5, 1], gallop: [0, 0.48, 0.1, 0.6] } as const;
const mix = (a: number, b: number, k: number) => a + (b - a) * k;

const smooth = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
const bump = (x: number) => (x <= 0 || x >= 1 ? 0 : Math.sin(Math.PI * x));

type Turn = [number, number, number];
interface Pose {
  turns: Map<string, Turn>;
  lift: number;
}

function add(p: Pose, name: string | undefined, x = 0, y = 0, z = 0) {
  if (!name) return;
  const t = p.turns.get(name);
  if (t) {
    t[0] += x;
    t[1] += y;
    t[2] += z;
  } else p.turns.set(name, [x, y, z]);
}

interface Ear {
  /** When the next flick starts, and how far through the current one we are. */
  next: number;
  at: number;
  yaw: number;
  pitch: number;
}

export class MyshkaRig {
  readonly model: Object3D;
  private readonly order: Bone[];
  private readonly rest: Map<Bone, Quaternion>;
  private readonly root: Bone;
  private readonly rootRest: Vector3;
  private readonly mixer: AnimationMixer;
  private readonly actions: Partial<Record<keyof typeof MYSHKA_CLIPS, AnimationAction>> = {};
  /** Clip weights, eased. */
  private readonly w = { walk: 0, run: 0, groom: 0, sit: 0 };
  /** Procedural weights, eased. */
  private readonly pw = { idle: 1, nap: 0, stretch: 0 };
  private mode: PetMode = "idle";
  private stretchUntil = -1;
  private look = 0;
  private lookTarget = 0;
  private lookPitch = 0;
  private lookPitchTarget = 0;
  private nextLook = 0;
  private readonly ears: [Ear, Ear] = [
    { next: 1, at: 1, yaw: 0, pitch: 0 },
    { next: 2.5, at: 1, yaw: 0, pitch: 0 },
  ];
  private tailFlick = 0;
  private nextFlick = 3;
  private shift = 0;
  private shiftTarget = 0;
  private nextShift = 0;
  /** Where he is in his stride, 0 to 1, and his paws' own bones and lengths. */
  private stride = 0;
  private readonly legs: Leg[];
  /** His front paws up on something this high, in model units; and how far his right fore is his own to play with, 0 to 1. */
  step = 0;
  free = 0;
  /** Extra turns stacked on top, for tuning poses from the harness. */
  extra: Map<string, Turn> | null = null;

  constructor(model: Object3D, clips: AnimationClip[]) {
    this.model = model;
    const bones = new Map<string, Bone>();
    this.order = [];
    model.traverse((o) => {
      const b = o as Bone;
      if (b.isBone) {
        bones.set(b.name, b);
        this.order.push(b);
      }
    });
    this.rest = new Map(this.order.map((b) => [b, b.quaternion.clone()]));
    this.root = bones.get(MYSHKA_BONES.root)!;
    bones.get(MYSHKA_BONES.ruff)?.scale.setScalar(MYSHKA_RUFF.scale);
    this.rootRest = this.root.position.clone();
    model.updateMatrixWorld(true);
    this.legs = [MYSHKA_BONES.hindL, MYSHKA_BONES.foreL, MYSHKA_BONES.hindR, MYSHKA_BONES.foreR].map((names, i) => {
      const fore = i % 2 === 1, b = names.map((n) => bones.get(n)!), at = (o: Object3D) => model.worldToLocal(o.getWorldPosition(new Vector3()));
      // Hind: thigh, shin, hock, ball of the foot. Fore: shoulder, elbow, wrist, ball of the paw.
      const [top, mid, end, ball] = fore ? [b[0]!, b[2]!, b[3]!, b[4]!] : [b[0]!, b[1]!, b[2]!, b[3]!];
      const [T, M, E, B] = [at(top), at(mid), at(end), at(ball)];
      return { fore, side: i < 2 ? 1 : -1, top, mid, end, ball, a: T.distanceTo(M), b: M.distanceTo(E), c: E.distanceTo(B), ground: B.y, toeTilt: Math.atan2(E.z - B.z, E.y - B.y) };
    });
    this.mixer = new AnimationMixer(model);
    for (const [key, name] of Object.entries(MYSHKA_CLIPS) as [keyof typeof MYSHKA_CLIPS, string][]) {
      const clip = clips.find((c) => c.name === name);
      if (!clip) continue;
      const a = this.mixer.clipAction(clip);
      a.setLoop(key === "sit" ? LoopPingPong : LoopRepeat, Infinity);
      a.enabled = true;
      a.setEffectiveWeight(0);
      a.play();
      this.actions[key] = a;
    }
    // Slow the tiny sit loop right down: it's a breath, not a fidget.
    this.actions.sit?.setEffectiveTimeScale(0.35);
  }

  dispose() {
    this.mixer.stopAllAction();
  }

  /**
   * Pose him for `mode`. `t` is the render clock in seconds, `speed` how fast he's travelling in model units a
   * second.
   */
  update(mode: PetMode, t: number, dt: number, speed: number) {
    const g = MYSHKA_GAIT;
    if (mode !== this.mode) {
      // Up from a nap: stretch first, unless there's somewhere to be.
      if (this.mode === "nap" && (mode === "idle" || mode === "sit")) this.stretchUntil = t + g.stretch;
      this.mode = mode;
    }
    const stretching = t < this.stretchUntil && speed < g.still;
    const moving = speed > g.still;

    // --- what should be showing
    const run = smooth((speed - g.runFrom) / (g.runTo - g.runFrom));
    const gait = moving ? smooth((speed - g.still) / g.still) : 0;
    const want = {
      walk: gait * (1 - run),
      run: gait * run,
      groom: !moving && !stretching && mode === "groom" ? 1 : 0,
      sit: !moving && !stretching && mode === "sit" ? 1 : 0,
    };
    const wantP = {
      nap: !moving && !stretching && mode === "nap" ? 1 : 0,
      stretch: stretching ? 1 : 0,
      idle: 0,
    };
    wantP.idle = Math.max(0, 1 - want.walk - want.run - want.groom - want.sit - wantP.nap - wantP.stretch);

    // Gaits change quickly, poses settle.
    const easeGait = 1 - Math.exp(-dt * 8);
    const easePose = 1 - Math.exp(-dt * (mode === "nap" ? 1.6 : 3));
    for (const k of Object.keys(this.w) as (keyof typeof this.w)[]) {
      const fast = k === "walk" || k === "run";
      this.w[k] += (want[k] - this.w[k]) * (fast ? easeGait : easePose);
      if (this.w[k] < 1e-3 && want[k] === 0) this.w[k] = 0;
      if (k === "groom" || k === "sit") this.actions[k]?.setEffectiveWeight(this.w[k]);
    }
    for (const k of Object.keys(this.pw) as (keyof typeof this.pw)[]) this.pw[k] += (wantP[k] - this.pw[k]) * easePose;

    const W = MYSHKA_WALK, flat = this.w.run / Math.max(0.001, this.w.walk + this.w.run), long = mix(Math.min(W.strideMax, W.stride[0] + W.stride[1] * speed), W.gallop[0] + W.gallop[1] * speed, flat);
    if (moving) this.stride = (this.stride + (speed / long) * dt) % 1;

    // --- bones back to rest, clips on top
    for (const b of this.order) b.quaternion.copy(this.rest.get(b)!);
    this.root.position.copy(this.rootRest);
    this.mixer.update(dt);

    // --- procedural layers
    this.fidget(t, dt, mode);
    const p: Pose = { turns: new Map(), lift: 0 };
    add(p, MYSHKA_BONES.ruff, MYSHKA_RUFF.tuck);
    this.carriage(p);
    const clipW = this.w.walk + this.w.run + this.w.groom + this.w.sit;
    const life = 1 - this.w.run * 0.8 - this.w.groom;
    this.life(p, t, Math.max(0, life), mode);
    this.idlePose(p, t, this.pw.idle * (1 - clipW));
    this.napPose(p, t, this.pw.nap);
    this.stretchPose(p, t, this.pw.stretch);
    this.walkPose(p, this.w.walk);
    this.runPose(p, this.w.run);
    if (this.extra) for (const [name, turn] of this.extra) add(p, name, ...turn);

    for (const b of this.order) {
      const turn = p.turns.get(b.name);
      if (!turn) continue;
      // Turn the bone about the cat's own axes: local' = P⁻¹ · R · P · local.
      parentTurn(this.model, b, pq);
      rq.setFromEuler(e.set(turn[0], turn[1], turn[2]));
      q.copy(pq).invert().multiply(rq).multiply(pq);
      b.quaternion.premultiply(q);
    }
    this.root.position.y += p.lift;
    this.plant(speed, long, flat);
  }

  /** The body over a walk: the hips swing and roll with the hind legs, the shoulders answer, the head stays level. */
  private walkPose(p: Pose, w: number) {
    if (w < 1e-3) return;
    const B = MYSHKA_BONES, a = this.stride * Math.PI * 2, one = Math.sin(a + 0.6), two = Math.sin(a * 2 + 0.4);
    add(p, B.hips, 0, 0.06 * one * w, 0.045 * one * w);
    add(p, B.spine1, 0, -0.05 * one * w, -0.02 * one * w);
    add(p, B.chest, 0.012 * two * w, -0.035 * one * w, -0.03 * one * w);
    add(p, B.shoulders, 0, 0.035 * one * w, -0.02 * one * w);
    // Head a little forward and down of how he stands, carried still.
    add(p, B.neck1, (0.2 + 0.02 * two) * w, -0.01 * one * w, 0.02 * one * w);
    add(p, B.neck2, 0.06 * w);
    add(p, B.head, (-0.2 - 0.03 * two) * w);
    // Tail up off the floor, level at its root and curling up to the tip, swinging a beat behind his hips.
    const lift = [0.62, 0.16, 0.2, 0.22, 0.2, 0.16];
    for (const [i, bone] of B.tail.entries()) add(p, bone, lift[i]! * w, 0.07 * Math.sin(a - 0.5 - i * 0.5) * w);
    p.lift += (-MYSHKA_WALK.sink + 0.012 * two) * w;
  }

  /** Flat out: the back closes as the hind legs come through and opens as they drive, and he leaves the ground between. */
  private runPose(p: Pose, w: number) {
    if (w < 1e-3) return;
    const B = MYSHKA_BONES, a = this.stride * Math.PI * 2, shut = Math.cos(a + 0.35), rock = Math.sin(a + 0.35);
    add(p, B.hips, (-0.16 * shut + 0.05 * rock) * w);
    add(p, B.spine1, (0.2 * shut + 0.02) * w);
    add(p, B.chest, 0.12 * shut * w);
    add(p, B.shoulders, -0.08 * shut * w);
    // Head low and forward, held level whatever the back does.
    add(p, B.neck1, (0.34 - 0.06 * shut) * w);
    add(p, B.neck2, 0.12 * w);
    add(p, B.head, (-0.42 - 0.04 * shut) * w);
    const lift = [0.7, 0.08, -0.04, -0.06, -0.04, 0];
    for (const [i, bone] of B.tail.entries()) add(p, bone, (lift[i]! + 0.1 * Math.sin(a - 0.8 - i * 0.55)) * w);
    p.lift += (-0.07 + 0.045 * Math.cos(a * 2 + 0.9)) * w;
  }

  /** Puts each paw where it belongs, standing or in its step, and bends the leg to reach it. Lying down, he folds onto them and only then tucks them in. */
  private plant(speed: number, long: number, flat: number) {
    const W = MYSHKA_WALK, w = this.w, on = Math.max(0, 1 - w.groom - w.sit - smooth((this.pw.nap - 0.6) / 0.35) - this.pw.stretch);
    if (on < 1e-3) return;
    const go = w.walk + w.run, walk = Math.min(1, go / Math.max(0.001, go + this.pw.idle)), quick = Math.max(flat, smooth((speed - 2) / 1.4));
    // However long the stride, a paw is down only as far as the leg can carry it.
    const duty = Math.min(1 / long, mix(mix(W.duty[0], W.duty[1], quick), W.duty[2], flat));
    this.model.updateMatrixWorld(true);
    for (const [i, leg] of this.legs.entries()) {
      const o = leg.fore ? W.fore : W.hind, fall = mix(mix(FALL.walk[i]!, FALL.trot[i]!, quick), FALL.gallop[i]!, flat), u = (((this.stride - fall) % 1) + 1) % 1, half = (long * duty) / 2;
      let z: number, y = 0, tilt: number;
      if (u < duty) {
        // Down: carried straight back under him at just the speed he goes forward. The heel comes up as it leaves.
        const s = u / duty;
        z = half * (1 - 2 * s);
        tilt = -0.14 + 0.2 * s + (leg.fore ? 0.62 : 0.5) * Math.max(0, (s - 0.55) / 0.45) ** 2;
      } else {
        // Up: away gently, folded, through, and set down reaching.
        const s = (u - duty) / (1 - duty), e = s - Math.sin(s * Math.PI * 2) / (Math.PI * 2);
        z = half * (-1 + 2 * (e * 0.75 + smooth(s) * 0.25));
        y = o.lift * Math.sin(Math.PI * Math.min(1, s * 1.08)) ** 1.3 * (0.7 + 0.3 * quick + 0.9 * flat);
        tilt = (leg.fore ? 0.68 : 0.56) * (1 - smooth(s)) - 0.14 * smooth(s) + (leg.fore ? 1.05 : 0.5) * bump(s ** 0.8);
      }
      if (!leg.fore) z += 0.2 * flat;
      ball.set(leg.side * (o.track + (0.12 - o.track) * (1 - walk)), leg.ground + y * walk, o.stand + (o.lead + z - o.stand) * walk);
      if (leg.fore) ball.y += this.step * (1 - walk);
      // Up on his toes the paw stands on their tips, not through the floor.
      ball.y += 0.05 * Math.max(0, tilt - 0.15) * walk;
      const lean = leg.toeTilt + tilt * walk;
      end.set(ball.x, ball.y + Math.cos(lean) * leg.c, ball.z + Math.sin(lean) * leg.c);
      this.reach(leg, end, ball, i === 3 ? on * (1 - this.free) : on);
    }
  }

  /** Two bones to a point, the elbow bending back and the knee forward, then the foot turned to its ball. */
  private reach(leg: Leg, to: Vector3, foot: Vector3, w: number) {
    const top = this.place(leg.top, v0), d = v1.copy(to).sub(top), far = Math.min(d.length(), (leg.a + leg.b) * 0.997);
    d.normalize();
    const cos = (leg.a * leg.a + far * far - leg.b * leg.b) / (2 * leg.a * far), along = leg.a * cos, out = leg.a * Math.sqrt(Math.max(0, 1 - cos * cos));
    const pole = v2.set(0, 0, leg.fore ? -1 : 1);
    pole.addScaledVector(d, -pole.dot(d)).normalize();
    const knee = v3.copy(top).addScaledVector(d, along).addScaledVector(pole, out);
    this.aim(leg.top, leg.mid, knee, w);
    this.aim(leg.mid, leg.end, to, w);
    this.aim(leg.end, leg.ball, foot, w);
  }
  private place(o: Object3D, out: Vector3): Vector3 {
    return this.model.worldToLocal(out.setFromMatrixPosition(o.matrixWorld));
  }
  /** Turns `bone` so that `child` lies toward `to`. */
  private aim(bone: Bone, child: Bone, to: Vector3, w: number) {
    const from = this.place(bone, v4), now = this.place(child, v5).sub(from).normalize(), want = v6.copy(to).sub(from).normalize();
    parentTurn(this.model, bone, pq);
    rq.setFromUnitVectors(now, want);
    if (w < 1) rq.slerp(q.identity(), 1 - w);
    q.copy(pq).invert().multiply(rq).multiply(pq);
    bone.quaternion.premultiply(q);
    bone.updateMatrixWorld(true);
  }

  /** Neck up a touch and chest in. */
  private carriage(p: Pose) {
    for (const k of Object.keys(MYSHKA_CARRIAGE) as (keyof typeof MYSHKA_CARRIAGE)[]) add(p, MYSHKA_BONES[k], MYSHKA_CARRIAGE[k]);
  }

  /** The slow, wandering attention, ear flicks and tail flicks, timed. */
  private fidget(t: number, dt: number, mode: PetMode) {
    if (t > this.nextLook) {
      this.lookTarget = (Math.random() - 0.5) * (mode === "nap" ? 0.3 : 1.3);
      this.lookPitchTarget = (Math.random() - 0.4) * 0.35;
      this.nextLook = t + 1.5 + Math.random() * 4;
    }
    const k = 1 - Math.exp(-dt * 3.5);
    this.look += (this.lookTarget - this.look) * k;
    this.lookPitch += (this.lookPitchTarget - this.lookPitch) * k;
    for (const ear of this.ears) {
      if (t > ear.next) {
        ear.at = 0;
        ear.yaw = (Math.random() - 0.5) * 0.9;
        ear.pitch = -0.25 - Math.random() * 0.35;
        ear.next = t + 1.5 + Math.random() * 6;
      }
      ear.at = Math.min(1, ear.at + dt / 0.32);
    }
    if (t > this.nextFlick) {
      this.tailFlick = 0;
      this.nextFlick = t + 2 + Math.random() * 6;
    }
    this.tailFlick = Math.min(1, this.tailFlick + dt / 0.6);
    if (t > this.nextShift) {
      this.shiftTarget = (Math.random() - 0.5) * 0.06;
      this.nextShift = t + 3 + Math.random() * 6;
    }
    this.shift += (this.shiftTarget - this.shift) * (1 - Math.exp(-dt * 1.2));
  }

  /** Runs through everything: breathing, ears, tail, and where he's looking. */
  private life(p: Pose, t: number, w: number, mode: PetMode) {
    if (w < 1e-3) return;
    const B = MYSHKA_BONES;
    const napping = this.pw.nap;
    const breath = Math.sin(t * (2.6 - napping * 1.4));
    add(p, B.chest, 0.012 * breath * w);
    add(p, B.spine2, -0.008 * breath * w);
    // Attention: the neck turns most of the way, the head finishes it, the ears lead it.
    const look = this.look * (1 - napping * 0.7) * w;
    const pitch = this.lookPitch * (1 - napping) * w;
    add(p, B.neck1, pitch * 0.4, look * 0.35);
    add(p, B.neck2, pitch * 0.3, look * 0.25);
    add(p, B.head, pitch * 0.3, look * 0.4, -look * 0.08);
    for (const [i, ear] of this.ears.entries()) {
      const side = i === 0 ? 1 : -1;
      const flick = bump(ear.at);
      // Ears swivel toward what he's looking at, and flick on their own.
      add(p, i === 0 ? B.earL : B.earR, (ear.pitch * flick + 0.03 * breath) * w, (ear.yaw * flick + look * 0.5) * w, side * flick * 0.2 * w);
    }
    // Tail: a slow sway that travels down to the tip, with the odd flick of the end.
    const sway = 0.6 + 0.4 * Math.sin(t * 0.13);
    const tailW = w * (1 - this.w.walk * 0.6) * (1 - napping * 0.85);
    const flick = bump(this.tailFlick);
    for (const [i, bone] of B.tail.entries()) {
      const ph = t * 1.1 * sway - i * 0.55;
      add(p, bone, 0.025 * Math.sin(ph * 0.7) * tailW, (0.06 + 0.035 * i) * Math.sin(ph) * tailW + (i >= 3 ? flick * 0.35 * (i - 2) * 0.5 * tailW : 0));
    }
    // When he sits the tail is wrapped round his feet; curl it a little further and let the tip twitch.
    if (this.w.sit > 0.01 && mode === "sit") add(p, B.tail[5], 0, flick * 0.4 * this.w.sit * w);
  }

  /** Standing: weight shifting from paw to paw, head carried easy. */
  private idlePose(p: Pose, t: number, w: number) {
    if (w < 1e-3) return;
    const B = MYSHKA_BONES;
    add(p, B.hips, 0, 0, this.shift * 0.5 * w);
    add(p, B.shoulders, 0, 0, -this.shift * 0.8 * w);
    add(p, B.neck1, -0.08 * w, 0, this.shift * 0.3 * w);
    // Now and then the head cocks.
    add(p, B.head, 0, 0, 0.18 * Math.max(0, Math.sin(t * 0.29)) ** 8 * w);
  }

  /** The loaf: legs tucked under, chin down, tail wrapped round his side. */
  private napPose(p: Pose, t: number, w: number) {
    if (w < 1e-3) return;
    const B = MYSHKA_BONES;
    const breath = Math.sin(t * 1.2);
    // Forelegs: upper arm back so the elbow meets the floor, forearm and paw flat along it, pointing forward.
    for (const leg of [B.foreL, B.foreR]) {
      add(p, leg[0], 0.95 * w);
      add(p, leg[2], -2.4 * w);
      add(p, leg[3], 0.55 * w);
    }
    // Hind legs: thigh forward and down to a knee at his side, shin back along the floor, foot forward under him.
    for (const [i, leg] of [B.hindL, B.hindR].entries()) {
      const side = i === 0 ? 1 : -1;
      add(p, leg[0], -0.8 * w, side * 0.1 * w, side * 0.22 * w);
      add(p, leg[1], 1.0 * w);
      add(p, leg[2], -1.75 * w);
    }
    // Back level and a touch rounded, chin down over the paws.
    add(p, B.spine1, -0.06 * w);
    add(p, B.chest, 0.06 * w + 0.015 * breath * w);
    add(p, B.neck1, 0.38 * w);
    add(p, B.neck2, 0.22 * w);
    add(p, B.head, 0.12 * w, 0, 0.05 * w);
    // Ears back and relaxed.
    add(p, B.earL, 0.25 * w, 0.3 * w, 0.2 * w);
    add(p, B.earR, 0.25 * w, -0.3 * w, -0.2 * w);
    // Tail down to the floor and wrapped round his left side.
    add(p, B.tail[0], 0.3 * w, 0.75 * w);
    add(p, B.tail[1], 0.1 * w, 0.6 * w);
    add(p, B.tail[2], 0, 0.45 * w);
    add(p, B.tail[3], 0, 0.35 * w);
    add(p, B.tail[4], 0, 0.3 * w);
    add(p, B.tail[5], 0, 0.2 * w + 0.1 * Math.sin(t * 0.9) * w);
    p.lift -= (0.7 + 0.006 * breath) * w;
  }

  /** The long front stretch on getting up: paws reach forward, chest drops, rump stays high, then he shakes it off. */
  private stretchPose(p: Pose, t: number, w: number) {
    if (w < 1e-3) return;
    const B = MYSHKA_BONES;
    const g = MYSHKA_GAIT;
    const u = 1 - (this.stretchUntil - t) / g.stretch;
    // In over the first third, hold, out over the last quarter; a little tremble at full reach.
    const s = (smooth(u / 0.35) - smooth((u - 0.75) / 0.25)) * w;
    const tremble = 0.02 * Math.sin(t * 22) * bump((u - 0.3) / 0.45) * w;
    // The whole body tips forward about the hips: chest down between the forelegs, rump up on the hind legs.
    add(p, B.hips, 0.42 * s + tremble);
    add(p, B.spine1, 0.08 * s);
    add(p, B.spine2, 0.08 * s);
    for (const leg of [B.foreL, B.foreR]) {
      add(p, leg[0], -1.45 * s);
      add(p, leg[2], 0.15 * s);
      add(p, leg[3], 0.7 * s);
      add(p, leg[4], 0.25 * s);
    }
    // The hind legs stay planted under him as the pelvis tips.
    for (const leg of [B.hindL, B.hindR]) {
      add(p, leg[0], -0.48 * s);
      add(p, leg[1], 0.08 * s);
    }
    // Head comes up to look ahead, ears forward, tail up.
    add(p, B.neck1, -0.4 * s);
    add(p, B.neck2, -0.3 * s);
    add(p, B.head, -0.15 * s);
    add(p, B.earL, -0.2 * s, -0.15 * s);
    add(p, B.earR, -0.2 * s, 0.15 * s);
    add(p, B.tail[0], 0.5 * s);
    add(p, B.tail[2], 0.25 * s);
    p.lift -= 0.03 * s;
    // Then a shake, head first, down the spine.
    const shake = bump((u - 0.72) / 0.28) * w;
    const wob = Math.sin(t * 34);
    add(p, B.head, 0, 0.3 * wob * shake, 0.12 * wob * shake);
    add(p, B.neck1, 0, 0.12 * Math.sin(t * 34 - 0.6) * shake);
    add(p, B.chest, 0, 0.06 * Math.sin(t * 34 - 1.2) * shake, 0.05 * Math.sin(t * 34 - 1.2) * shake);
    add(p, B.earL, 0, 0.4 * wob * shake);
    add(p, B.earR, 0, 0.4 * wob * shake);
  }
}

interface Leg {
  fore: boolean;
  side: number;
  top: Bone;
  mid: Bone;
  end: Bone;
  ball: Bone;
  /** Upper, lower and foot, in model units. */
  a: number;
  b: number;
  c: number;
  /** How high the ball of the foot is with the paw on the floor, and how the foot leans at rest. */
  ground: number;
  toeTilt: number;
}
const [v0, v1, v2, v3, v4, v5, v6, ball, end] = Array.from({ length: 9 }, () => new Vector3()) as [Vector3, Vector3, Vector3, Vector3, Vector3, Vector3, Vector3, Vector3, Vector3];
const q = new Quaternion();
const pq = new Quaternion();
const rq = new Quaternion();
const e = new Euler(0, 0, 0, "YXZ");

/** The bone's parent's turn relative to the model, as posed so far. */
function parentTurn(model: Object3D, bone: Bone, out: Quaternion) {
  out.identity();
  for (let o = bone.parent; o && o !== model; o = o.parent) out.premultiply(o.quaternion);
  return out;
}

