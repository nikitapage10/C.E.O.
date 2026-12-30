import * as THREE from "three";
import { piece, printed } from "./cutout.ts";
import { hire } from "./paint.ts";
import { Planes } from "./planes.ts";
import { LOOKS } from "./element.ts";
import { Monkey } from "./monkey.ts";
import { Air } from "./air.ts";
import { pacer, plain, track, type Worn } from "./scene.ts";
import { World, heightAt, noise } from "./world.ts";

/**
 * A book opened in his hands (#1393): the cover swings over, the pages run, light breaks out of the fold, and a storm, a
 * sea or a sky climbs out of the paper and throws its light on the shelves behind. All of it is drawn here, from noise and grains.
 * No pictures and nothing from the story itself. The group's own up is away from the page; x runs across it.
 */

const LAMP = new THREE.Vector3(), clamp = THREE.MathUtils.clamp, soft = (t: number) => { const k = clamp(t, 0, 1); return k * k * k * (k * (k * 6 - 15) + 10); };
const NOISE = `
  float h3(vec3 p) { p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float n3(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f);
    return mix(mix(mix(h3(i), h3(i + vec3(1, 0, 0)), f.x), mix(h3(i + vec3(0, 1, 0)), h3(i + vec3(1, 1, 0)), f.x), f.y), mix(mix(h3(i + vec3(0, 0, 1)), h3(i + vec3(1, 0, 1)), f.x), mix(h3(i + vec3(0, 1, 1)), h3(i + 1.), f.x), f.y), f.z); }
  float fbm(vec3 p) { float a = .5, s = 0.; for (int i = 0; i < 5; i++) { s += a * n3(p); p = p * 2.03 + 7.1; a *= .5; } return s; }`;
/** The seconds from the first touch: the book is open, the pages have run, and it is all out. */
const OPEN = 0.95, RUN = 0.5, BREAK = 1.3, SHEETS = 9;
const T = 0.017;
/** How far the front board lies over the back one while it is closed: both halves of the pages are between them. */
const SHUT = 0.034;
const PLAIN = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
PLAIN.needsUpdate = true;

const page = (u: number) => T * (1 - Math.exp(-u * 11)) * (1 - 0.28 * u * u);

export class Tale {
  readonly group = new THREE.Group();
  /** What comes out, standing straighter than the book does. */
  readonly out = new THREE.Group();
  /** Stands in the scene itself, never in `group`: a light that comes and goes makes the card build every lit thing in the room again, which held the page for seconds. */
  readonly light = new THREE.PointLight(0xffffff, 0, 1.6, 1.6);
  /** Seconds since it was opened; it runs back faster when it is closed. */
  t = 0;
  on = false;
  /** Draw every picture whole, for a test or a shot. */
  whole = false;
  /** How bright a flash is now, 0 to 1. */
  flash = 0;
  private left = new THREE.Group();
  private spine: THREE.Mesh;
  private u = {
    uT: { value: 0 }, uUp: { value: 0 }, uFlash: { value: 0 }, uPx: { value: 1 }, uBolt: { value: new THREE.Vector3(0, 0.2, 0) }, uGrain: { value: new THREE.Color() }, uLight: { value: new THREE.Color() },
    uWay: { value: 0 },
  };
  private sheets: THREE.Mesh<THREE.PlaneGeometry, THREE.Material>[] = [];
  private outer: THREE.MeshStandardMaterial;
  private boards: THREE.MeshStandardMaterial;
  private bolts: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private trees: THREE.InstancedMesh;
  private planes = new Planes();
  private scape: World;
  private monkey = new Monkey();
  /** The dark behind it. The scene stands this between the book and the shelves. */
  readonly veil: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private glow: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private nextBolt = 0;
  private boltAt = -9;
  private worn: Worn = plain("sand");
  private air: Air;
  /** What it opens into is ready to be drawn. Until then the pages keep running. */
  private ready = false;
  private asked = "";
  private spin = 0;
  private blank = new THREE.Color(1, 1, 1);

  constructor(grains: number, steps: number) {
    const W = 0.16, H = 0.24, g = this.group, paper = new THREE.MeshStandardMaterial({ color: 0xf1e7d2, roughness: 0.9, side: THREE.DoubleSide, map: print() });
    this.outer = new THREE.MeshStandardMaterial({ roughness: 0.5, side: THREE.DoubleSide, map: PLAIN });
    this.boards = new THREE.MeshStandardMaterial({ roughness: 0.55 });
    this.spine = new THREE.Mesh(new THREE.BoxGeometry(0.003, 1, H), this.boards);
    const edge = new THREE.MeshStandardMaterial({ color: 0xd8ccb2, roughness: 1, side: THREE.DoubleSide });
    const half = (s: 1 | -1) => {
      const q = new THREE.Group(), top = new THREE.PlaneGeometry(W, H * 0.97, 28, 1).rotateX(-Math.PI / 2), p = top.attributes.position as THREE.BufferAttribute, uv = top.attributes.uv as THREE.BufferAttribute;
      for (let i = 0; i < p.count; i++) {
        const k = (p.getX(i) + W / 2) / W;
        p.setXYZ(i, s * k * W * 0.97, page(k), p.getZ(i));
        uv.setX(i, s > 0 ? 0.5 + k / 2 : 0.5 - k / 2);
      }
      top.computeVertexNormals();
      if (s < 0) top.index!.array.reverse();
      top.computeVertexNormals();
      const sheet = new THREE.Mesh(top, paper);
      sheet.receiveShadow = true;
      q.add(sheet);
      // The block's three cut sides, following the curve of the page.
      const v: number[] = [], id: number[] = [], pt = (k: number, z: number) => { v.push(s * k * W * 0.97, page(k), z, s * k * W * 0.97, 0, z); };
      const line: [number, number][] = [...Array.from({ length: 15 }, (_, i) => [i / 14, H * 0.485] as [number, number]), ...Array.from({ length: 15 }, (_, i) => [1 - i / 14, -H * 0.485] as [number, number])];
      for (const [k, z] of line) pt(k, z);
      for (let i = 0; i < line.length - 1; i++) id.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
      const cut = new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(v, 3));
      cut.setIndex(id);
      cut.computeVertexNormals();
      q.add(new THREE.Mesh(cut, edge));
      const board = new THREE.Mesh(new THREE.BoxGeometry(W, 0.003, H), this.boards);
      board.position.set((s * W) / 2, -0.0018, 0);
      board.castShadow = true;
      q.add(board);
      return q;
    };
    g.add(half(1));
    this.left = half(-1);
    // The cover itself, on the outside of the half that swings.
    const front = new THREE.PlaneGeometry(W, H).rotateX(Math.PI / 2), uv = front.attributes.uv as THREE.BufferAttribute, p = front.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.5 - p.getX(i) / W, 0.5 - p.getZ(i) / H);
    const cover = new THREE.Mesh(front, this.outer);
    cover.position.set(-W / 2, -0.0035, 0);
    this.left.add(cover);
    g.add(this.left, this.spine);
    for (let i = 0; i < SHEETS; i++) {
      const s = new THREE.Mesh(new THREE.PlaneGeometry(W * 0.96, H * 0.965, 16, 1).rotateX(-Math.PI / 2), paper);
      this.sheets.push(s);
      g.add(s);
    }

    /* ── what comes out ── */
    g.add(this.out);
    const mat = (o: THREE.ShaderMaterialParameters) => new THREE.ShaderMaterial({ uniforms: this.u, transparent: true, depthWrite: false, forceSinglePass: true, ...o });
    const seeds = new THREE.BufferGeometry();
    seeds.setAttribute("position", new THREE.BufferAttribute(new Float32Array(grains * 3), 3));
    seeds.setAttribute("aSeed", new THREE.BufferAttribute(new Float32Array(grains * 4).map(() => Math.random()), 4));
    const dust = new THREE.Points(seeds, mat({
      blending: THREE.AdditiveBlending,
      vertexShader: `${NOISE} uniform float uT, uUp, uWay, uPx, uFlash; attribute vec4 aSeed; varying float vA; varying float vHot;
        void main() {
          float a = aSeed.x * 6.2832, s = aSeed.y, w = aSeed.z, z = aSeed.w; vec3 p; float l; float big = (.5 + w * w * 1.6) * (uWay < .5 ? .62 : .8);
          if (uWay > 4.5) { l = fract(s + uT * (.16 + .22 * w)); p = vec3(mix(-.19, .19, l), .012 + .25 * z * z * z + .012 * sin(l * 11. + s * 60.), (fract(s * 57.) - .5) * .23 + .02 * sin(l * 7. + s * 9.)); big *= .5; }
          else if (uWay < .5) { l = fract(s + uT * (.10 + .10 * w)); float r = (.018 + .20 * pow(l, 1.7) + .05 * z * l) * (1. + .22 * sin(uT * .9 + l * 5.)); a += uT * (3.4 - 2.3 * l) + l * 5.;
            p = vec3(cos(a) * r + .045 * sin(uT * .7 + l * 4.) * l, l * .50, sin(a) * r * .8 + .03 * cos(uT * .6 + l * 3.) * l);
            // A third of it runs low over the ground, on the wind.
            if (z > .8) { float g = fract(s + uT * (.22 + .2 * w)); p = vec3(mix(-.27, .27, g), .03 + .06 * w * w + .02 * sin(g * 9. + s * 40.), (fract(s * 57.) - .5) * .24); l = g; big *= .75; } }
          else if (uWay < 1.5) { l = fract(s + uT * (.35 + .25 * w)); p = vec3((fract(s * 91.) - .5) * .28 - l * .03, mix(.02, .19, 1. - l), (z - .5) * .26); big *= .6; }
          else if (uWay < 2.5) { l = pow(s, .6); float r = .012 + .165 * l, arm = floor(z * 2.) * 3.1416; a = arm + 2.6 * log(r + .008) + uT * .175 + (w - .5) * (z > .3 ? 1.5 : .5) + .3 * sin(s * 90.); float q = sin(a) * r, lift = (fract(s * 77.) - .5) * .03 * (1. - l);
            p = vec3(cos(a) * r, .168 - q * .57 + lift, q * .82); l = .5; big *= .30 + .9 * step(.985, w); }
          else if (uWay < 3.5) { l = fract(s + uT * (.10 + .14 * w)); float r = .15 * sqrt(z); p = vec3(cos(a) * r, l * .42, sin(a) * r * .75); vec3 q = p * 9. + vec3(0., -uT * .7, s * 3.); p += (vec3(n3(q), n3(q + 9.), n3(q + 19.)) - .5) * .16 * l; }
          else { l = fract(s + uT * (.30 + .12 * w)); vec2 at = vec2((fract(s * 91.) - .5) * .32, (z - .5) * .22); float th = .05 + .2 * pow(w, 5.); p = vec3(at.x + l * .05, .03 + th * 4. * l * (1. - l), at.y); big *= .7; }
          // They burst out of the fold, then find their places.
          float up = clamp(uUp * 1.7 - s * .7, 0., 1.); p = mix(vec3(0., .01, p.z * .35), p, up * up * (3. - 2. * up)); p.y += .10 * sin(up * 3.1416) * w;
          vec4 v = modelViewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * v;
          gl_PointSize = clamp(big * uPx * 3.4 / -v.z, 1.2, 30.);
          vA = up * smoothstep(0., .06, l) * smoothstep(1., .7, l) * (.08 + .92 * w * w) * (uWay > 1.5 && uWay < 2.5 || uWay > 4.5 ? 1. : .55); vHot = w + uFlash * .6;
        }`,
      fragmentShader: `uniform vec3 uGrain, uLight; varying float vA, vHot; void main() { float d = length(gl_PointCoord - .5) * 2.; float k = exp(-d * d * 4.) * vA; if (k < .01) discard;
        gl_FragColor = vec4(mix(uLight, uGrain, clamp(vHot, 0., 1.)) * (1. + vHot * .9) * k, k);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    }));
    dust.frustumCulled = false;
    dust.renderOrder = 6;
    this.scape = new World(steps, this.u);
    this.air = new Air(this.u);
    this.bolts = new THREE.Mesh(new THREE.BufferGeometry(), mat({
      blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      vertexShader: "attribute float aEdge; varying float vEdge; void main() { vEdge = aEdge; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }",
      fragmentShader: "uniform vec3 uLight; uniform float uFlash; varying float vEdge; void main() { float k = exp(-vEdge * vEdge * 5.); gl_FragColor = vec4(mix(uLight, vec3(1.), k) * 2.4 * k * uFlash, k * uFlash); }",
    }));
    this.bolts.frustumCulled = false;
    this.bolts.renderOrder = 5;
    // Firs of three ragged skirts, each corner of them its own green.
    const pine = new THREE.BufferGeometry(), v: number[] = [], tint: number[] = [], rnd = (n: number) => Math.abs(Math.sin(n * 91.7) * 4375.5) % 1;
    [[0, 0.0085, 0.017], [0.009, 0.0068, 0.024], [0.018, 0.0046, 0.034]].forEach(([y, r, top], tier) => {
      const ring = Array.from({ length: 13 }, (_, i) => { const q = i % 13, a = (q / 13) * Math.PI * 2, w = r! * (0.62 + 0.62 * rnd(q + tier * 20)); return [Math.cos(a) * w, y! - 0.0035 * rnd(q * 3 + tier), Math.sin(a) * w] as const; });
      ring.forEach((p, i) => {
        const n = ring[(i + 1) % 13]!, k = 0.35 + 0.75 * rnd(i * 7 + tier * 3);
        v.push(0, top!, 0, ...n, ...p);
        for (const [m, warm] of [[1.25, 0.35], [k * 0.55, 0], [k * 0.8, 0.12]] as const) tint.push(0.06 * m + warm * 0.13, 0.115 * m + warm * 0.13, 0.045 * m);
      });
    });
    pine.setAttribute("position", new THREE.Float32BufferAttribute(v, 3));
    pine.setAttribute("color", new THREE.Float32BufferAttribute(tint, 3));
    this.trees = new THREE.InstancedMesh(pine, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, transparent: true, forceSinglePass: true }), 260);
    this.trees.frustumCulled = false;
    this.trees.renderOrder = 4;
    // The light in the fold.
    this.glow = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.26), mat({
      blending: THREE.AdditiveBlending, uniforms: { uLight: this.u.uLight, uK: { value: 0 } },
      vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }",
      fragmentShader: "uniform vec3 uLight; uniform float uK; varying vec2 vUv; void main() { vec2 q = (vUv - .5) * 2.; float k = exp(-abs(q.x) * 5.5) * smoothstep(1., .4, abs(q.y)); gl_FragColor = vec4(uLight * k * uK * 2.2, k * uK); }",
    }));
    this.glow.rotation.x = -Math.PI / 2;
    this.glow.position.y = 0.019;
    this.glow.renderOrder = 3;
    // Everything goes dark behind him while it is open.
    this.veil = new THREE.Mesh(new THREE.PlaneGeometry(9, 9), new THREE.MeshBasicMaterial({ color: 0x030405, transparent: true, opacity: 0, depthWrite: false }));
    this.veil.renderOrder = 1;
    this.out.add(this.scape.mesh, this.monkey.group, this.air.group, dust, this.bolts);
    g.add(this.trees);
    g.add(this.planes.group);
    g.add(this.glow);
    // A speck of felt that is never seen: the one program all felt shares is built with the room, long before a book is opened.
    const dot = { dots: new Uint8ClampedArray(4), w: 1, h: 1, box: [0, 0, 1, 1], used: [0, 0, 1, 1], px: 1 } as const, speck = piece(dot, printed(dot), 0, { uFrom: { value: new THREE.Vector3() }, uGlow: { value: new THREE.Color() } }, 0);
    speck.visible = false;
    g.add(speck);
    g.visible = false;
  }

  /** Which book it is: its cover, the colour of its boards, and what is in it. */
  dress(cover: THREE.Texture | null, tone: THREE.Color, w: Worn) {
    this.wait(cover, tone);
    void this.become(w);
  }
  /** Opened, with its scene still on the way. */
  wait(cover: THREE.Texture | null, tone: THREE.Color) {
    // A book with no picture gets a plain one, so its board never needs a program of its own.
    this.outer.map = cover ?? PLAIN;
    this.outer.color.copy(cover ? this.blank : tone);
    this.boards.color.copy(tone);
    this.ready = false;
    this.asked = "";
  }
  /** Paints, cuts and compiles all of it ahead of time, in slices too short to be seen. */
  async make(w: Worn): Promise<void> {
    let on = this.making.get(w.key);
    if (!on) this.making.set(w.key, (on = this.build(w).finally(() => this.making.delete(w.key))));
    return on;
  }
  private making = new Map<string, Promise<void>>();
  private async build(w: Worn): Promise<void> {
    const pace = pacer(), { gl, camera } = this.stage;
    if (gl) this.air.warm(gl);
    await Promise.all([this.scape.make(w, pace, gl, camera), this.planes.make(w, pace), this.monkey.make(w, pace)]);
    // Every picture goes to the graphics card now, one at a time, or the first frame of the world would wait for all of them.
    if (gl) for (const o of [...this.planes.of(w.key), ...this.monkey.of(w.key)]) {
      const maps = new Set<THREE.Texture>();
      o.traverse((m) => { const t = ((m as THREE.Mesh).material as THREE.MeshBasicMaterial | undefined)?.map; if (t) maps.add(t); });
      for (const t of maps) {
        gl.initTexture(t);
        await pace();
      }
    }
  }
  /** Everything any book needs, made while nobody waits for it. */
  warm() {
    hire();
    if (this.stage.gl) this.air.warm(this.stage.gl);
    void noise(pacer());
  }
  /** What it is drawn with: set by whoever holds it. */
  stage: { gl: THREE.WebGLRenderer | null; camera: THREE.PerspectiveCamera } = { gl: null, camera: new THREE.PerspectiveCamera() };
  private async become(w: Worn): Promise<void> {
    const l = w.scene?.look ?? LOOKS[w.e], u = this.u;
    this.asked = w.key;
    this.worn = w;
    this.ready = false;
    await this.make(w);
    if (this.asked !== w.key) return;
    // Each world's story starts from its first moment.
    u.uT.value = 0;
    this.boltAt = -9;
    this.nextBolt = 0;
    u.uGrain.value.set(l.grain);
    u.uLight.value.set(l.light);
    this.light.color.set(l.light);
    u.uWay.value = l.way;
    this.scape.wear(w.key);
    this.monkey.wear(w.key, u.uLight.value);
    this.planes.wear(w.key, u.uLight.value);
    this.air.wear(w.scene, u.uLight.value, await noise(pacer()));
    this.trees.visible = !w.scene && w.e === "wild";
    this.ready = true;
  }
  /** For tests and pictures: settled once what it wears is ready. */
  async settled(): Promise<void> {
    while (!this.ready) await new Promise((r) => setTimeout(r, 10));
  }
  /** The world on its smaller canvas, and the light smeared from it. Before the scene itself, each time. */
  draw(w: number, h: number) {
    const { gl, camera } = this.stage;
    if (!gl || !this.ready || !this.group.visible || this.u.uUp.value < 0.005) return;
    this.scape.draw(gl, camera, w, h);
    this.air.draw(gl, camera, this.out, this.scape.small, w, h);
  }
  get shafts(): THREE.Mesh {
    return this.air.shafts;
  }
  /** How the world is drawn to begin with: its size against the page, the air's against that, and the frames one picture takes. */
  tune(scale: number, thin: number, slices: number) {
    Object.assign(this.scape, { scale, thin, slices });
  }
  /** Asks less of the machine; false when there is nothing left to give up. */
  slower(much: boolean): boolean {
    return this.scape.slower(much);
  }
  /** The world is already spread over as many frames as it may be. */
  get sliced(): boolean {
    return this.scape.slices >= 6;
  }
  /** Out, and nothing left to do but be watched. */
  get settledOpen(): boolean {
    return this.on && this.ready && this.t > BREAK + 1.8;
  }

  /** `at` seconds of its own; true while there is more to come. */
  step(dt: number, still: boolean): boolean {
    this.t = this.on ? (this.ready ? this.t + (still ? 9 : dt) : Math.min(this.t + dt, BREAK - 0.05)) : Math.max(0, Math.min(this.t, BREAK + 1.6) - dt * (still ? 99 : 2.3));
    this.group.visible = this.t > 0 || this.on;
    if (!this.group.visible) {
      this.light.intensity = 0;
      return false;
    }
    this.light.position.copy(this.out.localToWorld(LAMP.set(0, 0.2, 0.05)));
    const scene = this.worn.scene, l = scene?.look ?? LOOKS[this.worn.e], u = this.u, t = this.t;
    // Standing still, it is a picture of the best of it.
    u.uT.value = still ? scene?.best ?? 14 : u.uT.value + dt;
    u.uUp.value = soft((t - BREAK) / 1.7);
    // Lightning: a stroke, and a second one close behind it.
    if (l.bolts > 0 && u.uUp.value > 0.75 && u.uT.value > this.nextBolt && !still) {
      this.boltAt = u.uT.value;
      this.nextBolt = u.uT.value + (0.7 + Math.random() * 2.6) / l.bolts;
      this.strike(l.way === 1 ? 0.2 : 0.25);
    }
    const s = u.uT.value - this.boltAt;
    this.flash = s < 0.5 && s >= 0 ? Math.max(Math.exp(-s * 16), s > 0.13 ? 0.8 * Math.exp(-(s - 0.13) * 11) : 0) : 0;
    u.uFlash.value = this.flash;
    this.bolts.visible = this.flash > 0.02;
    const burst = Math.exp(-(((t - BREAK - 0.35) / 0.4) ** 2));
    (this.glow.material.uniforms.uK as { value: number }).value = clamp((t - 0.45) / 0.8, 0, 1) * (0.5 + 0.12 * Math.sin(u.uT.value * 5)) * (1 - 0.6 * u.uUp.value) + burst;
    this.light.intensity = (0.05 + 0.17 * u.uUp.value * (0.86 + 0.14 * Math.sin(u.uT.value * 6.1) * Math.sin(u.uT.value * 3.7))) * clamp((t - 0.45) / 0.8, 0, 1) + burst * 0.8 + this.flash * 1.5;
    this.veil.material.opacity = 0.86 * soft((t - 0.2) / 1.3);
    const shut = 1 - soft(t / OPEN);
    this.left.rotation.z = -Math.PI * shut;
    // Laid flat on the back board, the pages came straight through the cover.
    this.left.position.y = SHUT * shut;
    this.spine.scale.y = Math.max(1e-3, SHUT * shut);
    this.spine.position.y = (SHUT * shut) / 2;
    this.spine.visible = shut > 0.02;
    // The pages run over after the cover, each with its edge trailing.
    this.sheets.forEach((m, i) => {
      const wait = this.on && !this.ready && t > OPEN ? (this.spin += dt * 0.12) : 0, k = wait ? ((wait + i / SHEETS) % 1) * 1.25 : clamp((t - 0.32 - (i / SHEETS) * RUN) / 0.54, 0, 1);
      m.visible = k > 0 && k < 1;
      if (!m.visible) return;
      const p = m.geometry.attributes.position as THREE.BufferAttribute, n = 17;
      for (let r = 0; r < 2; r++) {
        let x = 0, y = 0.012;
        for (let c = 0; c < n; c++) {
          const a = Math.PI * soft(k * 1.35 - (c / n) * 0.35);
          if (c) { x += Math.cos(a) * (0.154 / 16); y += Math.sin(a) * (0.154 / 16); }
          p.setX(r * n + c, x);
          p.setY(r * n + c, y + 0.004);
        }
      }
      p.needsUpdate = true;
      m.geometry.computeVertexNormals();
    });
    // The puppets keep to the moment the picture of their world shows, so what one of them rides stays under it.
    // Gone before the covers fold: its last picture, left standing, showed as a slanted streak of haze across the closed book.
    this.scape.mesh.visible = this.ready && u.uUp.value >= 0.005;
    this.scape.whole = still || this.whole;
    this.monkey.step(this.scape.clock, u.uUp.value);
    this.planes.step(u.uT.value, u.uUp.value);
    this.air.step(u.uT.value, u.uUp.value);
    const at = scene?.tracks && this.scape.places;
    if (at) Object.values(scene.tracks!).forEach((s, i) => at[i]?.set(track(s[0], u.uT.value), track(s[1], u.uT.value), track(s[2], u.uT.value)));
    if (this.trees.visible) this.plant(u.uUp.value);
    return true;
  }
  private plant(up: number) {
    const m = new THREE.Matrix4(), v = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3(), r = (n: number) => Math.abs(Math.sin(n * 78.233) * 43758.5) % 1;
    for (let i = 0; i < this.trees.count; i++) {
      const a = r(i) * 6.283, d = Math.sqrt(r(i + 300)), k = soft(up * 1.6 - r(i + 600) * 0.6) * (0.6 + r(i + 900));
      m.compose(v.set(Math.cos(a) * d * 0.15, 0.018 + heightAt("wild", Math.cos(a) * d * 0.15, Math.sin(a) * d * 0.095 - 0.02) * up, Math.sin(a) * d * 0.095 - 0.02), q, s.setScalar(Math.max(0.001, k * 1.25)));
      this.trees.setMatrixAt(i, m);
    }
    this.trees.instanceMatrix.needsUpdate = true;
  }
  /** One forked stroke, as thin ribbons that wander the way real ones do: no part of it is straight, and each fork thins out. */
  private strike(high: number) {
    const v: number[] = [], e: number[] = [], id: number[] = [], R = () => Math.random() - 0.5;
    // Halved again and again, each half pushed aside a little.
    const wander = (a: number[], b: number[], n: number, off: number): number[][] => {
      if (!n) return [a];
      const m = a.map((q, i) => (q + b[i]!) / 2 + R() * off * (i === 1 ? 0.4 : 1));
      return [...wander(a, m, n - 1, off * 0.56), ...wander(m, b, n - 1, off * 0.56)];
    };
    const lay = (a: number[], b: number[], w: number, forks: number) => {
      const pts = [...wander(a, b, 6, 0.09 * (Math.abs(a[1]! - b[1]!) / 0.2)), b], from = v.length / 3;
      pts.forEach((p, i) => {
        const k = i / (pts.length - 1), r = w * (1 - 0.55 * k) * (0.75 + 0.5 * Math.random());
        v.push(p[0]! - r, p[1]!, p[2]!, ...p, p[0]! + r, p[1]!, p[2]!);
        e.push(-1, 0, 1);
        if (i) { const q = from + i * 3; id.push(q - 3, q, q - 2, q - 2, q, q + 1, q - 2, q + 1, q - 1, q - 1, q + 1, q + 2); }
      });
      for (let i = 0; i < forks; i++) {
        const p = pts[Math.floor(pts.length * (0.1 + 0.6 * Math.random()))]!, side = R() > 0 ? 1 : -1, drop = 0.04 + 0.07 * Math.random();
        lay(p, [p[0]! + side * drop * (0.5 + Math.random()), Math.max(0.03, p[1]! - drop), p[2]! + R() * 0.05], w * 0.5, forks > 2 ? 1 : 0);
      }
    };
    const x = R() * 0.2, z = R() * 0.1 - 0.02;
    this.u.uBolt.value.set(x, high * 0.8, z);
    lay([x, high, z], [x + R() * 0.08, 0.02, z + 0.02], 0.0034, 4);
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(v, 3));
    g.setAttribute("aEdge", new THREE.Float32BufferAttribute(e, 1));
    g.setIndex(id);
    this.bolts.geometry.dispose();
    this.bolts.geometry = g;
  }
  dispose() {
    this.scape.dispose();
    this.monkey.dispose();
    this.planes.dispose();
    this.air.dispose();
  }
  set px(v: number) {
    this.u.uPx.value = v;
  }
  /** How far it has opened, 0 to 1. */
  get wide(): number {
    return soft(this.t / OPEN);
  }
}

/** A spread of set type that can't be read: gray lines, a first letter, and the shade of the fold. */
function print(): THREE.Texture {
  const c = document.createElement("canvas"), W = (c.width = 1024), H = (c.height = 768), x = c.getContext("2d")!;
  x.fillStyle = "#fffaf0";
  x.fillRect(0, 0, W, H);
  x.fillStyle = "rgba(60,48,36,.55)";
  for (const from of [84, 580]) for (let i = 0; i < 27; i++) {
    let at = from + (i % 9 === 0 ? 26 : 0);
    const y = 92 + i * 22, end = from + (i % 9 === 8 ? 190 : 360);
    while (at < end) {
      const w = 9 + ((at * 7 + i * 13) % 34);
      x.fillRect(at, y, Math.min(w, end - at), 5);
      at += w + 7;
    }
  }
  const g = x.createLinearGradient(W / 2 - 80, 0, W / 2 + 80, 0);
  g.addColorStop(0, "rgba(60,40,20,0)");
  g.addColorStop(0.5, "rgba(60,40,20,.5)");
  g.addColorStop(1, "rgba(60,40,20,0)");
  x.fillStyle = g;
  x.fillRect(0, 0, W, H);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
