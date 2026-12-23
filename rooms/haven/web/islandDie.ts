import * as THREE from "three";

/**
 * The die on the island (#1367): one d20 that comes in over the table's edge, bounces, rolls out and stops on its number.
 * The number is drawn first, fairly, and the roll is worked backwards from it, so what lands is what was thrown. The
 * numbers are cut hard out of their picture in the shader: Safari speckles a canvas, and a hard edge hides it.
 */

const SIZE = 0.056, SECONDS = 1.9;
/** From its middle to a face, for a corner at 1. */
const FLAT = 0.7947;
/** When it touches the table, as parts of the roll; between them it is in the air. */
const TOUCH = [0.26, 0.47, 0.62, 0.72];

export interface Face {
  n: number;
  /** Out of the face, and toward the top of its number. */
  out: THREE.Vector3;
  top: THREE.Vector3;
}

/** The twenty faces, opposite ones adding to 21 as on a real die, with the shape itself and its numbers' places. */
export function d20(): { geometry: THREE.BufferGeometry; faces: Face[] } {
  const geometry = new THREE.IcosahedronGeometry(1, 0), p = geometry.attributes.position as THREE.BufferAttribute;
  const mids = Array.from({ length: 20 }, (_, i) => {
    const c = [0, 1, 2].map((k) => new THREE.Vector3().fromBufferAttribute(p, i * 3 + k));
    return { c, out: c[0]!.clone().add(c[1]!).add(c[2]!).normalize() };
  });
  const n = new Array<number>(20).fill(0);
  // A stride of seven keeps high and low numbers apart.
  let next = 0;
  const order = Array.from({ length: 10 }, (_, i) => ((i * 7) % 10) + 1);
  mids.forEach((m, i) => {
    if (n[i]) return;
    const low = order[next]!, other = mids.findIndex((q) => q.out.dot(m.out) < -0.99);
    n[i] = next % 2 ? 21 - low : low;
    n[other] = 21 - n[i]!;
    next++;
  });
  const uv = new Float32Array(120);
  const faces = mids.map((m, i) => {
    const top = m.c[0]!.clone().addScaledVector(m.out, -m.c[0]!.dot(m.out)).normalize(), side = top.clone().cross(m.out);
    m.c.forEach((v, k) => {
      const cell = n[i]! - 1;
      uv[(i * 3 + k) * 2] = ((cell % 5) + 0.5 + v.dot(side) * 0.62) / 5;
      uv[(i * 3 + k) * 2 + 1] = 1 - (Math.floor(cell / 5) + 0.5 - v.dot(top) * 0.62) / 4;
    });
    return { n: n[i]!, out: m.out, top };
  });
  geometry.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  return { geometry, faces };
}

/** How it lies with a number up, the number's top pointing along `away` (flat on the table). */
export function lying(face: Face, away: THREE.Vector3): THREE.Quaternion {
  const up = new THREE.Vector3(0, 1, 0), basis = (y: THREE.Vector3, z: THREE.Vector3) => new THREE.Matrix4().makeBasis(y.clone().cross(z), y, z);
  return new THREE.Quaternion().setFromRotationMatrix(basis(up, away).multiply(basis(face.out, face.top).transpose()));
}

/** One of twenty, each as likely. */
export function throwD20(): number {
  const a = new Uint32Array(1);
  // The few values past the last whole twenty are thrown again.
  do crypto.getRandomValues(a);
  while (a[0]! >= 4294967280);
  return (a[0]! % 20) + 1;
}

function numbers(): THREE.CanvasTexture {
  const c = document.createElement("canvas"), g = c.getContext("2d")!, cell = 128;
  c.width = cell * 5;
  c.height = cell * 4;
  g.fillStyle = "#000";
  g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = "#fff";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.font = `700 ${cell * 0.31}px "Geist Variable", Geist, system-ui, sans-serif`;
  for (let i = 0; i < 20; i++) {
    const x = ((i % 5) + 0.5) * cell, y = (Math.floor(i / 5) + 0.52) * cell;
    g.fillText(String(i + 1), x, y);
    // Which way up a 6 and a 9 are.
    if (i === 5 || i === 8) g.fillRect(x - cell * 0.12, y + cell * 0.15, cell * 0.24, cell * 0.04);
  }
  const t = new THREE.CanvasTexture(c);
  t.anisotropy = 8;
  return t;
}

export class Die {
  readonly group = new THREE.Group();
  /** Where it is on the table, in table depths from the lower left corner. */
  x = 0;
  y = 0;
  n = 0;
  private body: THREE.Mesh;
  private shade: THREE.Mesh;
  private ink: THREE.CanvasTexture;
  private faces: Face[];
  private from = new THREE.Vector2();
  private to = new THREE.Vector2();
  private end = new THREE.Quaternion();
  private spin = new THREE.Quaternion();
  private axis = new THREE.Vector3();
  private at = 1;
  private hits = 0;

  constructor(private long: number, soft: THREE.Material) {
    const { geometry, faces } = d20();
    this.faces = faces;
    this.ink = numbers();
    const mat = new THREE.MeshStandardMaterial({ color: 0x15171c, roughness: 0.22, metalness: 0.35, envMapIntensity: 2.4, flatShading: true });
    mat.onBeforeCompile = (s) => {
      s.uniforms.ink = { value: this.ink };
      s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec2 vInk;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvInk = uv;");
      s.fragmentShader = s.fragmentShader
        .replace("#include <common>", "#include <common>\nvarying vec2 vInk; uniform sampler2D ink;")
        .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\nfloat num = texture2D(ink, vInk).r, soft_ = max(fwidth(num) * .7, .06);\ntotalEmissiveRadiance += vec3(.92, .95, 1.) * smoothstep(.5 - soft_, .5 + soft_, num);");
    };
    this.body = new THREE.Mesh(geometry, mat);
    this.body.scale.setScalar(SIZE);
    this.shade = new THREE.Mesh(new THREE.PlaneGeometry(0.17, 0.17), soft);
    this.shade.rotation.x = -Math.PI / 2;
    this.shade.renderOrder = 2;
    this.group.add(this.shade, this.body);
    this.group.visible = false;
  }

  get rolling() {
    return this.at < 1;
  }

  /** Thrown: from the near edge to `to`, its number to be read from `away`'s far side. */
  roll(n: number, from: { x: number; y: number }, to: { x: number; y: number }, away: THREE.Vector3, still: boolean) {
    this.n = n;
    this.from.set(from.x, from.y);
    this.to.set(to.x, to.y);
    this.end.copy(lying(this.faces.find((f) => f.n === n)!, away));
    // It turns about the line across its way, as a thing that rolls does (the table's up is the room's -z).
    this.axis.set(-(to.y - from.y), 0, -(to.x - from.x)).normalize();
    this.at = still ? 1 : 0;
    this.hits = 0;
    this.group.visible = true;
    this.place();
  }

  clear() {
    this.at = 1;
    this.group.visible = false;
  }

  /** On by `dt`; `hit` is told of every touch on the table, and how hard. True when it has just stopped. */
  step(dt: number, hit: (x: number, y: number, force: number) => void): boolean {
    if (!this.rolling) return false;
    this.at = Math.min(1, this.at + dt / SECONDS);
    this.place();
    while (this.hits < TOUCH.length && this.at >= TOUCH[this.hits]!) hit(this.x, this.y, 1.3 / (1 + this.hits++ * 0.9));
    if (this.hits >= TOUCH.length && this.at < 0.94) hit(this.x, this.y, 0.07);
    return this.at >= 1;
  }

  private place() {
    const go = 1 - (1 - this.at) ** 2.2, left = this.from.distanceTo(this.to) * (1 - go);
    this.x = this.from.x + (this.to.x - this.from.x) * go;
    this.y = this.from.y + (this.to.y - this.from.y) * go;
    // In the air between touches: it falls in from a hand's height, then lower each time.
    let up = 0, a = -TOUCH[0]!;
    for (let i = 0; i < TOUCH.length; i++) {
      const b = TOUCH[i]!;
      if (this.at < b) {
        const k = (this.at - a) / (b - a);
        up = 4 * k * (1 - k) * [0.42, 0.13, 0.05, 0.016][i]!;
        break;
      }
      a = b;
    }
    // Off its flat it stands a little taller; that goes as it settles.
    const tip = left / SIZE, high = SIZE * (FLAT + (0.95 - FLAT) * Math.min(1, tip * 0.8));
    const X = this.x - this.long / 2, Z = 0.5 - this.y;
    this.body.position.set(X, high + up, Z);
    this.body.quaternion.copy(this.spin.setFromAxisAngle(this.axis, -tip)).multiply(this.end);
    this.shade.position.set(X, 0.0032, Z);
    // No shadow on the air past the table's edge.
    this.shade.visible = this.y > 0.03 && this.x > 0.03 && this.x < this.long - 0.03;
    this.shade.scale.setScalar(1 + up * 3);
  }

  get top(): THREE.Vector3 {
    return this.body.position;
  }

  dispose() {
    this.ink.dispose();
  }
}
