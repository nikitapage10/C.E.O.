import * as THREE from "three";
import type { Pt } from "./vacuumPlace.ts";

/**
 * The robot vacuum on the house's floor (#1358): on its dock, or out where its own map last put it, driving on from
 * each reading to the next along the way it really went. Its place is only ever what it reported (every few seconds
 * while it is out, liveRun.ts), so it runs one reading behind. Behind it, the way it has come, fading.
 */

/** A reading's drive is spread over this long: a little over the time between two, so it never stands waiting. */
export const DRIVE_MS = 5200;
/** A jump longer than this (plan units) isn't driven: the first sight of a run, or a gap in the readings. */
const LEAP = 500;
/** The trail's points, and its half width in plan units. */
const TRAIL = 260, WIDE = 3.4;

const dist = (a: Pt, b: Pt) => Math.hypot(b[0] - a[0], b[1] - a[1]);

/** The way from where it stands to a new reading: the part of the run's path it hasn't driven yet, then the spot itself. */
export function wayTo(from: Pt, path: readonly Pt[], at: Pt): Pt[] {
  // Where on the path it stands now, looked for from the newest end.
  let k = path.length, best = 40;
  for (let i = path.length - 1; i >= Math.max(0, path.length - 120); i--) {
    const d = dist(path[i]!, from);
    if (d < best) [k, best] = [i, d];
  }
  return [from, ...path.slice(k + 1), at];
}

/** The point `share` of the way along a line of points, the way it faces there, and how many corners lie ahead. */
export function along(way: readonly Pt[], share: number): { at: Pt; dir: Pt | null; ahead: number } {
  const total = way.reduce((n, p, i) => (i ? n + dist(way[i - 1]!, p) : 0), 0);
  let left = total * Math.max(0, Math.min(1, share)), dir: Pt | null = null;
  for (let i = 1; i < way.length; i++) {
    const a = way[i - 1]!, b = way[i]!, d = dist(a, b);
    if (d < 1e-6) continue;
    dir = [(b[0] - a[0]) / d, (b[1] - a[1]) / d];
    if (left <= d) return { at: [a[0] + dir[0] * left, a[1] + dir[1] * left], dir, ahead: way.length - 1 - i };
    left -= d;
  }
  return { at: way[way.length - 1]!, dir, ahead: 0 };
}

export class LiveVacuum {
  readonly group = new THREE.Group();
  private way: Pt[] = [];
  private t0 = 0;
  private stand: Pt;
  private turn: number;
  private out = false;
  private line: Pt[] = [];
  private trail: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private soft: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private fade = 0;
  /** How many of the path's newest points it is drawn short of. */
  private ahead = 0;

  /** `dock` is where it sits docked and `facing` the turn it sits at; `world` carries plan units to the floor. */
  constructor(private robot: THREE.Object3D, private dock: Pt, private facing: number, private world: (p: Pt) => [number, number], private unit: number, private reduce: boolean) {
    this.stand = dock;
    this.turn = facing;
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(TRAIL * 6), 3));
    g.setAttribute("aUv", new THREE.BufferAttribute(new Float32Array(TRAIL * 4), 2));
    const idx: number[] = [];
    for (let i = 0; i < TRAIL - 1; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    g.setIndex(idx);
    g.setDrawRange(0, 0);
    this.trail = new THREE.Mesh(
      g,
      new THREE.ShaderMaterial({
        uniforms: { uA: { value: 0 } },
        vertexShader: "attribute vec2 aUv;varying vec2 v;void main(){v=aUv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
        fragmentShader: "uniform float uA;varying vec2 v;void main(){float e=1.-abs(v.x);gl_FragColor=vec4(vec3(0.45,1.,0.68),e*e*(0.12+0.5*v.y*v.y)*uA);}",
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.trail.frustumCulled = false;
    this.trail.renderOrder = 3;
    this.trail.visible = false;
    // Its own soft dark on the floor: the house's shadows are drawn once, and it moves.
    const soft = new THREE.Mesh(
      new THREE.PlaneGeometry(56 * unit, 56 * unit).rotateX(-Math.PI / 2),
      new THREE.ShaderMaterial({ vertexShader: "varying vec2 v;void main(){v=uv-0.5;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}", fragmentShader: "varying vec2 v;void main(){gl_FragColor=vec4(0.,0.,0.,0.6*smoothstep(0.5,0.24,length(v)));}", transparent: true, depthWrite: false }),
    );
    soft.position.y = 0.011;
    soft.renderOrder = 2;
    robot.add(soft);
    this.soft = soft;
    this.group.add(robot, this.trail);
    this.place(1);
  }

  /** Where it is now, on the plan. */
  get at(): Pt {
    return this.stand;
  }
  get away(): boolean {
    return this.out;
  }

  /** A new reading: out on the floor, or null for on its dock. `unknown`: it is out, and nothing says where. */
  set(run: { path: readonly Pt[]; at: Pt } | null, now: number, unknown = false) {
    this.robot.visible = !unknown || this.out;
    if (unknown) return;
    const was = this.out;
    if (!run && !was) return;
    this.out = run !== null;
    const to = run ? run.at : this.dock;
    const way = run ? wayTo(this.stand, run.path, to) : [this.stand, to];
    // Seen for the first time already out, or after a gap: it is simply there.
    const leap = this.reduce || (run !== null && way.reduce((n, p, i) => (i ? n + dist(way[i - 1]!, p) : 0), 0) > LEAP);
    this.way = leap ? [to, to] : way;
    this.t0 = now;
    if (run) this.line = [...run.path];
    if (leap) this.place(1);
  }

  /** Each frame; true while it moves. */
  step(now: number, dt: number): boolean {
    if (!this.out && !this.way.length && this.fade <= 0) return false;
    const want = this.out ? 1 : 0;
    this.fade = this.reduce ? want : this.fade + Math.sign(want - this.fade) * Math.min(Math.abs(want - this.fade), dt * 0.7);
    const share = this.reduce ? 1 : (now - this.t0) / DRIVE_MS;
    this.place(share, dt);
    if (share >= 1 && !this.out) this.way = [];
    return share < 1 || this.fade !== want;
  }

  private place(share: number, dt = 1) {
    let want = this.turn;
    if (this.way.length) {
      const { at, dir, ahead } = along(this.way, share);
      this.stand = at;
      this.ahead = this.out ? ahead : 0;
      // Its nose is -z. Home again, it backs onto the dock and faces out.
      if (dir && share < 1) want = Math.atan2(-dir[0], -dir[1]);
      else if (!this.out) want = this.facing;
    }
    const d = Math.atan2(Math.sin(want - this.turn), Math.cos(want - this.turn));
    this.turn += d * Math.min(1, dt * 7);
    const [x, z] = this.world(this.stand);
    this.robot.position.set(x, this.robot.position.y, z);
    this.robot.rotation.y = this.turn;
    this.draw();
  }

  /** The trail as one ribbon a little off the floor: the driven path, up to where the robot is drawn. */
  private draw() {
    this.trail.visible = this.fade > 0.01 && this.line.length > 1;
    if (!this.trail.visible) return;
    this.trail.material.uniforms.uA!.value = this.fade;
    // The path runs to the newest reading; what still lies ahead of the robot isn't drawn yet.
    const pts = [...this.line.slice(0, this.line.length - this.ahead), ...(this.out ? [this.stand] : [])].slice(-TRAIL);
    const pos = this.trail.geometry.getAttribute("position") as THREE.BufferAttribute, uv = this.trail.geometry.getAttribute("aUv") as THREE.BufferAttribute;
    const n = pts.length;
    for (let i = 0; i < n; i++) {
      const a = pts[Math.max(0, i - 1)]!, b = pts[Math.min(n - 1, i + 1)]!, l = dist(a, b) || 1;
      const nx = (-(b[1] - a[1]) / l) * WIDE, nz = ((b[0] - a[0]) / l) * WIDE;
      const [x, z] = this.world(pts[i]!);
      pos.setXYZ(i * 2, x + nx * this.unit, 0.012, z + nz * this.unit);
      pos.setXYZ(i * 2 + 1, x - nx * this.unit, 0.012, z - nz * this.unit);
      uv.setXY(i * 2, 1, i / n);
      uv.setXY(i * 2 + 1, -1, i / n);
    }
    pos.needsUpdate = uv.needsUpdate = true;
    this.trail.geometry.setDrawRange(0, Math.max(0, n - 1) * 6);
  }

  dispose() {
    this.trail.geometry.dispose();
    this.trail.material.dispose();
    this.soft.geometry.dispose();
    this.soft.material.dispose();
  }
}
