import * as THREE from "three";
import { canvas, Ease, Kit, rand } from "@ceo/engine/web/kit3d.ts";
import type { Agendum, Floor, Gauge } from "../data/floors.ts";
import { STOP_Z } from "./places.ts";

/**
 * What is live on each of the Spire's floors (#1374): his own things, as glass and light standing in the pictures
 * (stage.ts). The board's agenda round the table under a small spire of nanites, an idea's pane of glass for each idea,
 * a sheet for each invoice, a ring for each limit. The show's posts are the page's own (Spire.tsx), on the screen.
 * Metres, z up, as in rooms/spire/art/scenes.py. Colours here are as they look on the screen: the pictures are finished.
 */

export interface Tip {
  name: string;
  says: string;
}
export interface SpireFacts {
  agenda: Pick<Agendum, "id" | "floor" | "title">[];
  needs: Partial<Record<Floor, boolean>>;
  ideas: { id: string; title: string; stage: "spark" | "test" | "run"; answered: number }[];
  piles: { drafts: number; open: number; overdue: number; paid: number } | null;
  gauges: Gauge[];
  /** The month's spending, in words. */
  spent: string;
  hide: boolean;
}
type Inside = Exclude<Floor, "tower">;

const GOLD = "#ffd591", IVORY = "#fff1dc", EMBER = "#ff8d64", MIST = "#a9c2ff";
/** A colour as written: no conversion on the way to the screen. */
const tint = (hex: string) => new THREE.Color().setRGB(...([1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number]));
const LIGHT = { transparent: true, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending } as const;

export abstract class LiveFloor {
  /** A nanite's size: device pixels at a metre. */
  static readonly px = { value: 20 };
  readonly group = new THREE.Group();
  readonly picks: THREE.Object3D[] = [];
  protected readonly kit = new Kit();
  private readonly rise: Ease;
  private readonly things: { id: string; o: THREE.Object3D; z: number; lit: Ease; on: boolean; shade: (k: number) => void }[] = [];

  constructor(grown: number) {
    this.rise = new Ease(grown, 2.2);
  }
  get grown() {
    return this.rise.x;
  }
  protected flat(tex: THREE.Texture, opacity = 1, light = false): THREE.MeshBasicMaterial {
    tex.colorSpace = THREE.NoColorSpace;
    return this.kit.keep(new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide, opacity, ...(light && { blending: THREE.AdditiveBlending }) }));
  }
  /** A flat thing standing up and facing the door. */
  protected plane(w: number, h: number, m: THREE.Material, x: number, y: number, z: number, into: THREE.Object3D = this.group): THREE.Mesh {
    const o = new THREE.Mesh(this.kit.keep(new THREE.PlaneGeometry(w, h).rotateX(Math.PI / 2)), m);
    o.position.set(x, y, z);
    into.add(o);
    return o;
  }
  /** A pool of light on the floor. */
  protected pool(r: number, color: string, x: number, y: number, z: number, strength: number, into: THREE.Object3D = this.group): THREE.Mesh {
    const o = new THREE.Mesh(this.kit.keep(new THREE.PlaneGeometry(r * 2, r * 2)), this.kit.keep(new THREE.MeshBasicMaterial({ ...LIGHT, depthTest: false, map: soft(this.kit), color: tint(color), opacity: strength })));
    o.position.set(x, y, z);
    o.renderOrder = -5;
    into.add(o);
    return o;
  }
  /** Something to point at and tap. */
  protected thing(id: string, o: THREE.Object3D, tip: Tip, face: THREE.Object3D, shade: (k: number) => void, go?: Floor) {
    Object.assign(face.userData, go ? { go, tip } : { pick: id, tip });
    this.picks.push(face);
    this.things.push({ id, o, z: o.position.z, lit: new Ease(0, 7), on: false, shade });
  }
  mark(id: string | null) {
    for (const t of this.things) t.on = t.id === id;
  }
  step(t: number, dt: number, here: boolean, still: boolean) {
    const g = this.rise.to(here ? 1 : this.rise.x, dt, still);
    this.things.forEach((q, i) => {
      const k = Math.max(0, Math.min(1, g * 1.7 - (i / Math.max(6, this.things.length)) * 0.7)), e = k * k * (3 - 2 * k), lit = q.lit.to(q.on ? 1 : 0, dt, still);
      q.o.position.z = q.z - (1 - e) * 0.35 + lit * 0.09 + (still ? 0 : Math.sin(t * 0.7 + i * 1.7) * 0.018);
      q.shade(e * (0.86 + 0.14 * lit) + lit * 0.12);
    });
    this.tick(t, dt, g, still);
  }
  protected tick(_t: number, _dt: number, _g: number, _still: boolean) {}
  dispose() {
    this.kit.dispose();
  }
}

/** Round and soft: the glow under and round things. */
function soft(kit: Kit): THREE.Texture {
  const [c, x] = canvas(128, 128), g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (const [at, a] of [[0, 1], [0.18, 0.62], [0.42, 0.2], [0.72, 0.045], [1, 0]] as const) g.addColorStop(at, `rgba(255,255,255,${a})`);
  x.fillStyle = g;
  x.fillRect(0, 0, 128, 128);
  const t = kit.tex(c);
  t.colorSpace = THREE.NoColorSpace;
  return t;
}
const sans = (weight: number, size: number) => `${weight} ${size}px "Jost Variable", "Jost", system-ui, sans-serif`;
/** Fits words into lines; the last one ends in an ellipsis when they don't all fit. */
export function lines(x: Pick<CanvasRenderingContext2D, "measureText">, text: string, wide: number, most: number): string[] {
  const out: string[] = [];
  let line = "";
  for (const w of text.trim().split(/\s+/)) {
    if (!line || x.measureText(`${line} ${w}`).width <= wide) line = line ? `${line} ${w}` : w;
    else {
      out.push(line);
      line = w;
    }
  }
  if (line) out.push(line);
  if (out.length <= most) return out;
  let end = out[most - 1]!;
  while (end && x.measureText(`${end}…`).width > wide) end = end.slice(0, -1);
  return [...out.slice(0, most - 1), `${end.trimEnd()}…`];
}

/** A pane of dark glass with light in its edges, `u` pixels to the metre. */
function pane(kit: Kit, w: number, h: number, u: number, edge: string, fill: number, draw: (x: CanvasRenderingContext2D, W: number, H: number) => void): THREE.Texture {
  const W = Math.round(w * u), H = Math.round(h * u), [c, x] = canvas(W, H), r = 0.045 * u, m = 3;
  const g = x.createLinearGradient(0, 0, W * 0.5, H);
  g.addColorStop(0, `rgba(26,34,62,${fill})`);
  g.addColorStop(0.5, `rgba(11,14,28,${fill * 1.12})`);
  g.addColorStop(1, `rgba(17,17,30,${fill * 0.94})`);
  x.beginPath();
  x.roundRect(m, m, W - 2 * m, H - 2 * m, r);
  x.fillStyle = g;
  x.fill();
  x.save();
  x.clip();
  // The sky on the glass, a slant of it.
  const s = x.createLinearGradient(0, H * 0.1, W, H * 0.62);
  s.addColorStop(0.18, "rgba(180,200,255,0)");
  s.addColorStop(0.34, "rgba(190,205,255,.10)");
  s.addColorStop(0.5, "rgba(190,205,255,.02)");
  s.addColorStop(0.62, "rgba(255,214,170,.06)");
  s.addColorStop(0.8, "rgba(255,214,170,0)");
  x.fillStyle = s;
  x.fillRect(0, 0, W, H);
  x.restore();
  const e = x.createLinearGradient(0, 0, 0, H);
  e.addColorStop(0, edge);
  e.addColorStop(0.5, `${edge}66`);
  e.addColorStop(1, `${edge}cc`);
  x.strokeStyle = e;
  x.lineWidth = Math.max(2, u * 0.0085);
  x.shadowColor = edge;
  x.shadowBlur = u * 0.035;
  x.stroke();
  x.shadowBlur = 0;
  draw(x, W, H);
  const t = kit.tex(c);
  t.colorSpace = THREE.NoColorSpace;
  return t;
}

/* ── the boardroom ── */

/** Where the agenda stands: two lines going away down the table's sides, each a little higher than the one before. */
const SEATS: readonly [number, number, number][] = [[-2.45, -4.3, 1.45], [2.3, -4.0, 1.5], [-2.7, -1.6, 2.32], [2.7, -1.3, 2.4], [-3.0, 1.7, 3.35], [3.05, 2.0, 3.45]];

class Boardroom extends LiveFloor {
  private readonly dust: { value: number } = { value: 0 };
  private readonly seen = { value: 0 };
  private readonly spire: THREE.Points;
  constructor(f: SpireFacts, grown: number, tall: boolean) {
    super(grown);
    this.spire = this.holo(f);
    f.agenda.slice(0, SEATS.length).forEach((a, i) => {
      const [sx, y, z] = SEATS[i]!, x = sx * (tall ? 0.84 : 1), w = 1.42, h = 0.74, o = new THREE.Group();
      o.position.set(x, y, z);
      o.rotation.z = x < 0 ? 0.2 : -0.24;
      const m = this.flat(
        pane(this.kit, w, h, 420, f.needs[a.floor] ? EMBER : GOLD, 0.86, (c, W, H) => {
          c.fillStyle = IVORY;
          c.font = sans(380, 62);
          const all = f.hide ? [] : lines(c, a.title, W - 84, 3), top = H / 2 - (all.length * 70) / 2 + 54;
          all.forEach((l, k) => c.fillText(l, 42, top + k * 70));
        }),
      );
      const face = this.plane(w, h, m, 0, 0, 0, o), glow = this.pool(1.1, f.needs[a.floor] ? EMBER : GOLD, x, y, 0.02, 0.5);
      this.group.add(o);
      this.thing(a.id, o, { name: f.hide ? "" : a.title, says: "Go to its floor" }, face, (k) => ((m.opacity = k), ((glow.material as THREE.MeshBasicMaterial).opacity = k * 0.2)), a.floor);
    });
  }
  /** The tower itself in nanites over the table, a band for each floor; the ones that need him burn red. */
  private holo(f: SpireFacts): THREE.Points {
    const n = 5200, r = rand(11), pos = new Float32Array(n * 3), col = new Float32Array(n * 3), of = new Float32Array(n * 2), c = new THREE.Color();
    const stops = (Object.entries(STOP_Z) as [Inside, number][]).map(([id, z]) => ({ h: (z + 190) / 560, c: tint(f.needs[id] ? EMBER : GOLD) })), plain = tint(MIST), edge = tint(IVORY);
    for (let i = 0; i < n; i++) {
      const kind = r(), band = kind < 0.2 ? stops[Math.floor(r() * 5)]! : null, line = !band && kind < 0.44, h = band ? band.h + (r() - 0.5) * 0.03 : 0.2 + 0.8 * r() ** 0.9;
      const a = line ? (r() < 0.5 ? 0 : Math.PI) : r() * Math.PI * 2, w = (1 - 0.5 * h ** 1.25) * 1.45, s = 4.0 / 560;
      const x = Math.sign(Math.cos(a)) * Math.abs(Math.cos(a)) ** 1.12 * 37 * w, y = Math.sin(a) * 18.5 * w, b = 0.62 + 4.12 * h;
      pos.set([(x * Math.cos(b) - y * Math.sin(b)) * s, (x * Math.sin(b) + y * Math.cos(b)) * s, (h - 0.2 + 0.085 * h ** 14 * (Math.cos(a) - 0.35)) * 560 * s], i * 3);
      c.copy(band ? band.c : line ? edge : plain).multiplyScalar(band ? 0.62 : line ? 0.55 : 0.3);
      c.toArray(col, i * 3);
      of.set([r(), band ? 1 : line ? 0.8 : 0.55], i * 2);
    }
    const g = this.kit.keep(new THREE.BufferGeometry());
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("color", new THREE.BufferAttribute(col, 3));
    g.setAttribute("aOf", new THREE.BufferAttribute(of, 2));
    const m = this.kit.keep(
      new THREE.ShaderMaterial({
        ...LIGHT,
        uniforms: { uT: this.dust, uSeen: this.seen, uPx: LiveFloor.px },
        vertexShader: `attribute vec3 color; attribute vec2 aOf; uniform float uT, uSeen, uPx; varying vec4 vC;
          void main() { vec3 p = position; float k = clamp(uSeen * 1.8 - position.z * 0.2 - aOf.x * 0.25, 0.0, 1.0);
          p.xy *= mix(5.0, 1.0, k * k * (3.0 - 2.0 * k)); p.z += (1.0 - k) * 0.5;
          vC = vec4(color, k * (0.62 + 0.38 * sin(uT * (0.6 + aOf.x * 2.2) + aOf.x * 40.0)));
          vec4 q = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * q;
          gl_PointSize = max(1.5, projectionMatrix[1][1] * aOf.y * uPx / -q.z); }`,
        fragmentShader: `varying vec4 vC; void main() { float d = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(vC.rgb * (exp(-d * d * 5.0) + 0.6 * smoothstep(0.35, 0.1, d)), vC.a); }`,
      }),
    );
    const o = new THREE.Points(g, m);
    o.position.set(0, 1.4, 0.86);
    o.frustumCulled = false;
    this.group.add(o);
    this.pool(1.5, GOLD, 0, 1.4, 0.77, 0.3);
    return o;
  }
  protected override tick(t: number, _dt: number, g: number, still: boolean) {
    this.dust.value = still ? 0 : t;
    this.seen.value = g;
    // It sways, and never turns far: from here it has the outline it has from outside.
    this.spire.rotation.z = still ? 0 : 0.32 * Math.sin(t * 0.22);
  }
}

/* ── ideas ── */

const LOOK = { run: { edge: GOLD, w: 2.05, h: 2.35, says: "Running" }, test: { edge: IVORY, w: 1.9, h: 2.1, says: "Trying it" }, spark: { edge: MIST, w: 1.75, h: 1.75, says: "Idea" } } as const;

/** Where the ideas stand: rows of up to four, then five, then six, on the arcs of light in the floor. */
export function stand(n: number): { x: number; y: number; turn: number }[] {
  const out: { x: number; y: number; turn: number }[] = [];
  for (const [r, most] of [[5.2, 3], [7.6, 4], [10, 6]] as const) {
    const here = Math.min(most, n - out.length);
    for (let i = 0; i < here; i++) {
      const a = Math.PI / 2 - (i - (here - 1) / 2) * (2.45 / r) * (r > 9 ? 0.95 : 1.06) - (r > 6 && r < 9 ? 0.02 : 0);
      out.push({ x: r * Math.cos(a), y: -4.2 + r * Math.sin(a), turn: (a - Math.PI / 2) * 0.55 });
    }
  }
  return out;
}

class Ideas extends LiveFloor {
  constructor(f: SpireFacts, grown: number) {
    super(grown);
    const spots = stand(f.ideas.length);
    spots.forEach((s, i) => {
      const it = f.ideas[i]!, k = LOOK[it.stage], o = new THREE.Group(), lift = i >= 7 ? 3.3 : i >= 3 ? 2.36 : 0.14;
      o.position.set(s.x, s.y, lift + k.h / 2);
      o.rotation.z = s.turn;
      const u = 330, tex = pane(this.kit, k.w, k.h, u, k.edge, 0.8, (c, W, H) => {
        c.fillStyle = IVORY;
        c.font = sans(320, 74);
        if (!f.hide) lines(c, it.title, W - 84, 4).forEach((l, j) => c.fillText(l, 42, 104 + j * 82));
        c.fillStyle = k.edge;
        c.font = sans(420, 44);
        c.fillText(k.says, 42, H - 84);
        // One dash for each of the three questions that has its answer.
        for (let j = 0; j < 3; j++) {
          c.globalAlpha = j < it.answered ? 1 : 0.22;
          c.fillRect(42 + j * 74, H - 50, 60, 6);
        }
        c.globalAlpha = 1;
      });
      const m = this.flat(tex), back = this.flat(tex, 0.2);
      const face = this.plane(k.w, k.h, m, 0, 0, 0, o);
      this.group.add(o);
      // In the black mirror of the floor.
      const twin = this.plane(k.w, k.h, back, s.x, s.y, -(lift + k.h / 2));
      twin.scale.z = -1;
      twin.rotation.z = s.turn;
      back.depthTest = false;
      const glow = this.pool(1.5, k.edge, s.x, s.y, 0.02, 0.3);
      this.thing(it.id, o, { name: f.hide ? "" : it.title, says: `${k.says}. ${it.answered} of 3 answers` }, face, (q) => ((m.opacity = q), (back.opacity = q * 0.17), ((glow.material as THREE.MeshBasicMaterial).opacity = q * 0.3)));
    });
  }
}

/* ── invoices ── */

const PILES = [["overdue", "Past due", EMBER], ["drafts", "To send", MIST], ["open", "Open", IVORY], ["paid", "Paid", GOLD]] as const;

class Invoices extends LiveFloor {
  constructor(f: SpireFacts, grown: number, tall: boolean) {
    super(grown);
    PILES.forEach(([id, name, color], at) => {
      // Open counts the late ones too, so they hang in one place only.
      const n = !f.piles ? 0 : id === "open" ? f.piles.open - f.piles.overdue : f.piles[id], many = Math.max(0, Math.min(10, n));
      const o = new THREE.Group(), w = 1.06, h = 1.4, X = tall ? 0.95 - at * 1.4 : 1.15 - at * 1.52, Y = -4.6 + at * 0.7, mats: THREE.MeshBasicMaterial[] = [];
      o.position.set(X, Y, 1.62);
      o.rotation.z = -0.16 + at * 0.13;
      const sheet = (first: boolean) =>
        this.flat(
          pane(this.kit, w, h, first ? 330 : 160, color, n ? (first ? 0.82 : 0.34) : 0.3, (c, W, H) => {
            const s = W / (w * 330);
            c.fillStyle = color;
            if (!first) return;
            c.globalAlpha = n ? 1 : 0.6;
            c.font = sans(200, 200 * s);
            c.fillText(f.piles && !f.hide ? String(n) : "–", 34 * s, 200 * s);
            c.fillStyle = IVORY;
            c.font = sans(400, 60 * s);
            c.fillText(name, 38 * s, H - 48 * s);
            c.globalAlpha = 0.28;
            c.fillStyle = color;
            for (let k = 0; k < 3; k++) c.fillRect(38 * s, H - (196 - k * 26) * s, (W - 76 * s) * [0.92, 0.7, 0.8][k]!, 3 * s);
            c.globalAlpha = 1;
          }),
        );
      const front = sheet(true), rest = many > 1 ? sheet(false) : null, face = this.plane(w, h, front, 0, 0, 0, o);
      for (let i = 1; i < many; i++) this.plane(w, h, rest!, i * 0.075, i * 0.3, i * 0.03, o);
      mats.push(front, ...(rest ? [rest] : []));
      this.group.add(o);
      const glow = this.pool(1.1, color, X, Y, 0.02, 0.4), base = n ? 1 : 0.62;
      this.thing(id, o, { name, says: f.piles ? `${n} ${n === 1 ? "invoice" : "invoices"}` : "" }, face, (k) => (mats.forEach((m) => (m.opacity = k * base)), ((glow.material as THREE.MeshBasicMaterial).opacity = k * base * 0.36)));
    });
  }
}

/* ── costs ── */

const RING = /* glsl */ `
precision highp float;
varying vec2 vP;
uniform vec3 uColor;
uniform float uR, uUsed, uHalf, uOn;
void main() {
  float d = length(vP), a = fract(atan(vP.x, vP.y) / 6.2831853 + 1.0), e = abs(d - uR), px = fwidth(d);
  float lit = uUsed <= 0.0 ? 0.0 : (uUsed >= 0.999 ? 1.0 : smoothstep(uUsed + 0.0015, uUsed - 0.0015, a));
  float line = smoothstep(0.02 + px, 0.02 - px, e), hair = smoothstep(0.006 + px, 0.006 - px, e) * 0.45;
  vec2 end = vec2(sin(uUsed * 6.2831853), cos(uUsed * 6.2831853)) * uR;
  float tip = uUsed > 0.0 && uUsed < 0.999 ? exp(-pow(length(vP - end) / 0.075, 2.0)) : 0.0;
  // The glow keeps to the arc: past either end it fades from that end.
  float off = lit > 0.5 ? e : min(length(vP - end), length(vP - vec2(0.0, uR)));
  float glow = uUsed > 0.0 ? exp(-off * 15.0) * smoothstep(uHalf, uHalf - 0.2, d) : 0.0;
  float k = lit * line * (0.5 + 0.5 * a / max(uUsed, 0.01)) + glow * 0.3 + (1.0 - lit) * hair + tip * 0.9;
  gl_FragColor = vec4(mix(uColor, vec3(1.0, 0.96, 0.9), tip * 0.7 + lit * line * 0.28), k * uOn);
}`;

class Costs extends LiveFloor {
  private readonly rings: { o: THREE.Object3D; twin: THREE.Object3D; used: { value: number }; want: number; i: number }[] = [];
  private readonly word: THREE.MeshBasicMaterial;
  constructor(f: SpireFacts, grown: number) {
    super(grown);
    const all = f.gauges.slice(0, 9), Z = 3.18, step = Math.min(0.27, 1.5 / Math.max(1, all.length)), r0 = 2.62 - step * (all.length - 1);
    // The dial hangs over the pool, the fullest limit outermost.
    [...all].sort((a, b) => a.used - b.used).forEach((g, i) => {
      const r = r0 + i * step, half = r + 0.3, used = { value: 0 }, on = { value: 1 }, dim = { value: 0.2 }, hot = g.used >= 0.9, color = { value: tint(hot ? EMBER : i % 2 ? GOLD : IVORY) };
      const mat = (o: { value: number }) => this.kit.keep(new THREE.ShaderMaterial({ ...LIGHT, side: THREE.DoubleSide, uniforms: { uColor: color, uR: { value: r }, uUsed: used, uHalf: { value: half }, uOn: o }, vertexShader: "varying vec2 vP; void main() { vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }", fragmentShader: RING }));
      const o = new THREE.Group();
      o.position.set(0, 0.2, Z);
      this.group.add(o);
      this.plane(half * 2, half * 2, mat(on), 0, 0, 0, o);
      const twin = this.plane(half * 2, half * 2, mat(dim), 0, 0.2, 0.2 - Z);
      (twin.material as THREE.ShaderMaterial).depthTest = false;
      const grip = new THREE.Mesh(this.kit.keep(new THREE.RingGeometry(r - step / 2, r + step / 2, 72).rotateX(Math.PI / 2)), this.kit.keep(new THREE.MeshBasicMaterial({ visible: false, side: THREE.DoubleSide })));
      o.add(grip);
      this.rings.push({ o, twin, used, want: Math.max(0, Math.min(1, g.used)), i });
      this.thing(g.id, o, { name: g.label, says: f.hide ? "" : g.says }, grip, (k) => ((on.value = k * 1.05), (dim.value = k * 0.16)));
    });
    const [c, x] = canvas(700, 300);
    // Not quite clear, or the letters' edges go dark when it is drawn small.
    x.fillStyle = "rgba(255,241,220,.012)";
    x.fillRect(0, 0, 700, 300);
    x.textAlign = "center";
    x.fillStyle = IVORY;
    x.font = sans(300, 190);
    if (!f.hide) x.fillText(f.spent, 350, 170);
    x.fillStyle = GOLD;
    x.font = sans(400, 46);
    if (f.spent) x.fillText("this month", 350, 246);
    this.word = this.flat(this.kit.tex(c), 0);
    const wide = Math.min(2.1, (r0 - 0.12) * 2 * 0.94);
    this.plane(wide, (wide * 300) / 700, this.word, 0, 0.15, Z);
  }
  protected override tick(t: number, _dt: number, g: number, still: boolean) {
    this.word.opacity = g;
    for (const r of this.rings) {
      r.used.value = r.want * (1 - (1 - g) ** 2);
      if (still) continue;
      const a = 0.05 + r.i * 0.008;
      r.o.rotation.set(Math.sin(t * 0.21 + r.i * 0.55) * a, 0, Math.cos(t * 0.17 + r.i * 0.55) * a * 1.6);
      r.twin.rotation.set(-r.o.rotation.x, 0, r.o.rotation.z);
      r.twin.scale.z = -1;
      r.o.position.z = 3.18;
    }
  }
}

class Quiet extends LiveFloor {}

/** `tall`: a phone's narrower picture, so what stands wide draws in. */
export function build(id: Inside, f: SpireFacts, grown: number, tall: boolean): LiveFloor {
  return id === "boardroom" ? new Boardroom(f, grown, tall) : id === "ideas" ? new Ideas(f, grown) : id === "invoices" ? new Invoices(f, grown, tall) : id === "costs" ? new Costs(f, grown) : new Quiet(grown);
}
