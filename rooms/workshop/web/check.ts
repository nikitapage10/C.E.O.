/**
 * The Workshop's model check (#1366): what a slicer would trip over, found in the browser before the file goes there.
 * Pure maths on a triangle soup: nine numbers a triangle, millimetres, Z up, as an STL holds it. The file never leaves
 * the machine.
 */

export type Vec3 = [number, number, number];
/** Three rows of a rotation. */
export type Mat3 = [number, number, number, number, number, number, number, number, number];

export const UPRIGHT: Mat3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];
/** A quarter turn about an axis, the right-hand way. */
export const QUARTER: Record<"x" | "y" | "z", Mat3> = {
  x: [1, 0, 0, 0, 0, -1, 0, 1, 0],
  y: [0, 0, 1, 0, 1, 0, -1, 0, 0],
  z: [0, -1, 0, 1, 0, 0, 0, 0, 1],
};
export function times(a: Mat3, b: Mat3): Mat3 {
  const o = [] as number[];
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) o.push(a[r * 3]! * b[c]! + a[r * 3 + 1]! * b[c + 3]! + a[r * 3 + 2]! * b[c + 6]!);
  return o as Mat3;
}

export interface Box {
  min: Vec3;
  max: Vec3;
  size: Vec3;
}
export function boxOf(t: Float32Array): Box {
  const min: Vec3 = [Infinity, Infinity, Infinity], max: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < t.length; i += 3)
    for (let k = 0; k < 3; k++) {
      const v = t[i + k]!;
      if (v < min[k]!) min[k] = v;
      if (v > max[k]!) max[k] = v;
    }
  return { min, max, size: [max[0] - min[0], max[1] - min[1], max[2] - min[2]] };
}

/** Turned and scaled, then set down in the middle of the plate. */
export function setDown(t: Float32Array, turn: Mat3, scale: number): Float32Array {
  const o = new Float32Array(t.length);
  for (let i = 0; i < t.length; i += 3) {
    const x = t[i]!, y = t[i + 1]!, z = t[i + 2]!;
    for (let r = 0; r < 3; r++) o[i + r] = (turn[r * 3]! * x + turn[r * 3 + 1]! * y + turn[r * 3 + 2]! * z) * scale;
  }
  const b = boxOf(o), cx = (b.min[0] + b.max[0]) / 2, cy = (b.min[1] + b.max[1]) / 2, lo = b.min[2];
  for (let i = 0; i < o.length; i += 3) {
    o[i]! -= cx;
    o[i + 1]! -= cy;
    o[i + 2]! -= lo;
  }
  return o;
}

/** A face needs holding up when it leans past this from upright, the usual slicer setting. */
export const LEAN = Math.cos(Math.PI / 4);
/** Within this of the plate, a face is on it. */
const TOUCH = 0.12;

export interface Measure {
  size: Vec3;
  /** mm³ and mm². */
  volume: number;
  area: number;
  /** On the plate, and hanging in the air. */
  contact: number;
  hanging: number;
  triangles: number;
}
/** What a triangle is to the printer: 0 fine, 1 on the plate, 2 hangs over nothing. */
export type FaceKind = 0 | 1 | 2;

/** The measures of a set-down model, and (asked for) what each triangle is. */
export function measure(t: Float32Array, kinds?: Uint8Array): Measure {
  let volume = 0, area = 0, contact = 0, hanging = 0;
  for (let i = 0, f = 0; i < t.length; i += 9, f++) {
    const ax = t[i]!, ay = t[i + 1]!, az = t[i + 2]!, bx = t[i + 3]!, by = t[i + 4]!, bz = t[i + 5]!, cx = t[i + 6]!, cy = t[i + 7]!, cz = t[i + 8]!;
    const ux = bx - ax, uy = by - ay, uz = bz - az, vx = cx - ax, vy = cy - ay, vz = cz - az;
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const n = Math.sqrt(nx * nx + ny * ny + nz * nz), a = n / 2;
    volume += (ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx)) / 6;
    area += a;
    let kind: FaceKind = 0;
    if (n > 0) {
      const down = -nz / n, top = Math.max(az, bz, cz);
      if (top < TOUCH && down > 0.98) {
        kind = 1;
        contact += a;
      } else if (down > LEAN + 1e-3 && top > TOUCH) {
        kind = 2;
        hanging += a;
      }
    }
    if (kinds) kinds[f] = kind;
  }
  return { size: boxOf(t).size, volume: Math.abs(volume), area, contact, hanging, triangles: t.length / 9 };
}

/** Edges that don't join exactly two faces: holes and doubled walls. Null when there are too many faces to ask in the page. */
export function looseEdges(t: Float32Array, most = 1_500_000): number | null {
  const corners = t.length / 3;
  if (corners / 3 > most) return null;
  // The same point in two triangles becomes one number: an open-addressed table over the points, rounded to a micron.
  let cap = 1;
  while (cap < corners * 2) cap <<= 1;
  const slot = new Int32Array(cap).fill(-1), id = new Uint32Array(corners), q = new Int32Array(corners * 3);
  let points = 0;
  for (let i = 0; i < corners; i++) {
    const x = (q[i * 3] = Math.round(t[i * 3]! * 1000)), y = (q[i * 3 + 1] = Math.round(t[i * 3 + 1]! * 1000)), z = (q[i * 3 + 2] = Math.round(t[i * 3 + 2]! * 1000));
    let h = (Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)) & (cap - 1);
    for (;;) {
      const j = slot[h]!;
      if (j < 0) {
        slot[h] = i;
        id[i] = points++;
        break;
      }
      if (q[j * 3] === x && q[j * 3 + 1] === y && q[j * 3 + 2] === z) {
        id[i] = id[j]!;
        break;
      }
      h = (h + 1) & (cap - 1);
    }
  }
  const edges = new Float64Array(corners);
  let n = 0;
  for (let i = 0; i < corners; i += 3) {
    const a = id[i]!, b = id[i + 1]!, c = id[i + 2]!;
    // A triangle rounded down to a line has no edges of its own.
    if (a === b || b === c || a === c) continue;
    for (const [u, v] of [[a, b], [b, c], [c, a]] as const) edges[n++] = Math.min(u, v) * points + Math.max(u, v);
  }
  const s = edges.subarray(0, n).sort();
  let loose = 0;
  for (let i = 0; i < n; ) {
    let j = i + 1;
    while (j < n && s[j] === s[i]) j++;
    // Four faces on one edge is two solids touching, which slices well.
    if ((j - i) % 2) loose++;
    i = j;
  }
  return loose;
}

/** The rotation that turns `n` to face straight down. */
export function downTo(n: Vec3): Mat3 {
  const [x, y, z] = n;
  // Rodrigues from n to (0, 0, -1).
  const c = -z;
  if (c > 0.999999) return UPRIGHT;
  if (c < -0.999999) return times(QUARTER.x, QUARTER.x);
  const vx = -y, vy = x, k = 1 / (1 + c);
  return [1 - vy * vy * k, vx * vy * k, vy, vx * vy * k, 1 - vx * vx * k, -vx, -vy, vx, 1 - (vx * vx + vy * vy) * k];
}

/** How badly a way up prints: what hangs, less what holds it to the plate, and a little for height. */
const cost = (m: Measure) => m.hanging - Math.min(m.contact, m.area * 0.2) * 1.5 + m.size[2] * Math.sqrt(m.area) * 0.02 + (m.contact < 20 ? m.area : 0);

/**
 * The best way up: the model's own flat sides are tried on the plate, largest first, with the six straight ways, and the
 * one with least hanging in the air wins. The way it stands now wins a tie.
 */
export function bestTurn(t: Float32Array, now: Mat3 = UPRIGHT): Mat3 {
  const sides = new Map<number, { n: Vec3; a: number }>();
  // A big mesh is sampled: the flat sides are what's wanted, not every facet.
  const step = Math.max(1, Math.floor(t.length / 9 / 60_000)) * 9;
  for (let i = 0; i < t.length; i += step) {
    const ux = t[i + 3]! - t[i]!, uy = t[i + 4]! - t[i + 1]!, uz = t[i + 5]! - t[i + 2]!, vx = t[i + 6]! - t[i]!, vy = t[i + 7]! - t[i + 1]!, vz = t[i + 8]! - t[i + 2]!;
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.sqrt(nx * nx + ny * ny + nz * nz);
    if (!l) continue;
    const key = (Math.round((nx / l) * 40) + 40) * 10_000 + (Math.round((ny / l) * 40) + 40) * 100 + Math.round((nz / l) * 40) + 40;
    const s = sides.get(key);
    if (s) s.a += l;
    else sides.set(key, { n: [nx / l, ny / l, nz / l], a: l });
  }
  const flat = [...sides.values()].sort((a, b) => b.a - a.a).slice(0, 14).map((s) => downTo(s.n));
  const straight = ([[0, 0, -1], [0, 0, 1], [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0]] as Vec3[]).map(downTo);
  // The tries run on a thinner copy of a heavy mesh.
  const thin = t.length / 9 > 80_000 ? thinned(t, 80_000) : t;
  let best = now, least = cost(measure(setDown(thin, now, 1)));
  for (const m of [...flat, ...straight]) {
    const c = cost(measure(setDown(thin, m, 1)));
    if (c < least - Math.abs(least) * 0.02 - 1) {
      least = c;
      best = m;
    }
  }
  return best;
}
function thinned(t: Float32Array, keep: number): Float32Array {
  const every = Math.ceil(t.length / 9 / keep), o = new Float32Array(Math.floor(t.length / 9 / every) * 9);
  for (let k = 0; k * 9 < o.length; k++) o.set(t.subarray(k * every * 9, k * every * 9 + 9), k * 9);
  return o;
}

/* ── filament ── */

/** g/cm³, the common figures. */
export const DENSITY: Record<string, number> = { PLA: 1.24, PETG: 1.27, ABS: 1.04, ASA: 1.07, TPU: 1.21, PC: 1.2, PA: 1.12, PVA: 1.23, HIPS: 1.03 };
export const densityOf = (type: string) => DENSITY[Object.keys(DENSITY).find((k) => type.toUpperCase().startsWith(k)) ?? "PLA"]!;
/** An everyday print: two walls (0.9 mm of skin all over) round 15% infill. */
export function gramsOf(m: Pick<Measure, "volume" | "area">, type = "PLA", infill = 0.15): number {
  const skin = Math.min(m.volume, m.area * 0.9);
  return ((skin + (m.volume - skin) * infill) / 1000) * densityOf(type);
}

/* ── the verdict ── */

export type FindingId = "fit" | "closed" | "base" | "hang" | "tall" | "size";
export interface Finding {
  id: FindingId;
  ok: boolean;
  /** Stops the print, or only worth knowing. */
  grave: boolean;
  title: string;
  text: string;
}

const mm = (n: number) => (n >= 100 ? Math.round(n) : Math.round(n * 10) / 10);
export const sizeText = (s: Vec3) => `${mm(s[0])} × ${mm(s[1])} × ${mm(s[2])} mm`;

/** What to say about it on this plate. */
export function findings(m: Measure, loose: number | null, plate: { x: number; y: number; z: number }, printer: string): Finding[] {
  const [w, d, h] = m.size;
  const out: Finding[] = [];
  const turned = !(w <= plate.x && d <= plate.y) && w <= plate.y && d <= plate.x;
  const fits = (w <= plate.x && d <= plate.y || turned) && h <= plate.z;
  const over = [w > plate.x && `${mm(w - plate.x)} mm too wide`, d > plate.y && `${mm(d - plate.y)} mm too deep`, h > plate.z && `${mm(h - plate.z)} mm too tall`].filter(Boolean).join(", ");
  out.push({ id: "fit", ok: fits, grave: !fits, title: fits ? `Fits the ${printer}` : "Too big for the plate", text: fits ? "" : `It is ${over}. Scale it down or cut it in the slicer.` });
  const biggest = Math.max(w, d, h);
  if (biggest < 5) out.push({ id: "size", ok: false, grave: true, title: "Tiny as drawn", text: `Its longest side is ${mm(biggest)} mm. The file was probably drawn in inches or metres.` });
  if (loose !== null) out.push({ id: "closed", ok: loose === 0, grave: false, title: loose === 0 ? "Closed all round" : "Has gaps in its surface", text: loose === 0 ? "" : `${loose.toLocaleString("en-US")} open edges. Bambu Studio offers to repair it when you open it.` });
  const small = m.contact < 40 || m.contact < h * 1.5;
  out.push({ id: "base", ok: !small, grave: m.contact < 4, title: small ? "Barely touches the plate" : "Sits flat", text: small ? `Only ${mm(m.contact / 100)} cm² is on the plate. Lay it on a flatter side, or add a brim.` : "" });
  const share = m.area ? m.hanging / m.area : 0;
  const hangs = m.hanging > 60 && share > 0.01;
  out.push({ id: "hang", ok: !hangs, grave: false, title: hangs ? "Needs supports" : "No supports needed", text: hangs ? `${mm(m.hanging / 100)} cm² leans out past 45 degrees, shown in red. Another way up may need less.` : "" });
  const foot = Math.min(w, d);
  if (h > foot * 5 && h > 40) out.push({ id: "tall", ok: false, grave: false, title: "Tall and thin", text: "It can wobble near the top. A brim and a slower speed help." });
  return out;
}

/** A binary STL of the model as it stands, for the slicer. */
export function stlOf(t: Float32Array): ArrayBuffer {
  const n = t.length / 9, buf = new ArrayBuffer(84 + n * 50), v = new DataView(buf);
  v.setUint32(80, n, true);
  for (let f = 0, o = 84; f < n; f++, o += 50) for (let k = 0; k < 9; k++) v.setFloat32(o + 12 + k * 4, t[f * 9 + k]!, true);
  return buf;
}
