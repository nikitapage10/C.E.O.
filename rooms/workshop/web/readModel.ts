import type { Vec3 } from "./check.ts";

/**
 * Reads a dropped 3D file into one triangle soup, millimetres and Z up (#1366): STL, OBJ, 3MF (Bambu Studio's own
 * projects too, whose parts sit in files of their own) and GLB, which is what Meshy hands over. Everything happens in
 * the browser; a file that can't be read throws `ModelError` with words for the page.
 */

export class ModelError extends Error {}
export const MODEL_FILES = ".stl,.obj,.3mf,.glb";
export const FILE_MAX = 200 * 1024 * 1024;
/** Unpacked, a 3MF may not grow past this. */
const UNPACKED_MAX = 900 * 1024 * 1024;
const TRIANGLES_MAX = 5_000_000;

const soup = (n: number[] | Float32Array): Float32Array => {
  const t = n instanceof Float32Array ? n : Float32Array.from(n);
  if (t.length < 9) throw new ModelError("There's no shape in that file.");
  if (t.length / 9 > TRIANGLES_MAX) throw new ModelError("That model has over 5 million triangles. Simplify it first.");
  for (let i = 0; i < t.length; i++) if (!Number.isFinite(t[i]!)) throw new ModelError("That file is damaged.");
  return t;
};

export function readStl(buf: ArrayBuffer): Float32Array {
  const v = new DataView(buf);
  const n = buf.byteLength >= 84 ? v.getUint32(80, true) : 0;
  if (n && 84 + n * 50 <= buf.byteLength) {
    const head = new TextDecoder().decode(new Uint8Array(buf, 0, 5));
    // A text STL can fool the count only by chance; its length settles it.
    if (head !== "solid" || 84 + n * 50 === buf.byteLength) {
      if (n > TRIANGLES_MAX) throw new ModelError("That model has over 5 million triangles. Simplify it first.");
      const t = new Float32Array(n * 9);
      for (let f = 0; f < n; f++) for (let k = 0; k < 9; k++) t[f * 9 + k] = v.getFloat32(84 + f * 50 + 12 + k * 4, true);
      return soup(t);
    }
  }
  const out: number[] = [], re = /vertex\s+(\S+)\s+(\S+)\s+(\S+)/g, text = new TextDecoder().decode(buf);
  for (let m; (m = re.exec(text)); ) out.push(Number(m[1]), Number(m[2]), Number(m[3]));
  if (out.length % 9) out.length -= out.length % 9;
  return soup(out);
}

/** An OBJ, whose up is Y by custom. */
export function readObj(text: string): Float32Array {
  const p: number[] = [], out: number[] = [];
  for (const line of text.split("\n")) {
    const c = line.trim().split(/\s+/);
    if (c[0] === "v") p.push(Number(c[1]), Number(c[2]), Number(c[3]));
    else if (c[0] === "f") {
      const at = c.slice(1).map((s) => { const i = parseInt(s, 10); return i < 0 ? p.length / 3 + i : i - 1; });
      for (let k = 2; k < at.length; k++) for (const i of [at[0]!, at[k - 1]!, at[k]!]) out.push(p[i * 3]!, -p[i * 3 + 2]!, p[i * 3 + 1]!);
    }
  }
  return soup(out);
}

/** 3MF's twelve numbers: three rows of a linear map as columns of each axis, then the shift. */
type M = number[];
const ONE: M = [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0];
const matrix = (s: string | undefined): M => {
  const m = (s ?? "").trim().split(/\s+/).map(Number);
  return m.length === 12 && m.every(Number.isFinite) ? m : ONE;
};
const at = (m: M, [x, y, z]: Vec3): Vec3 => [m[0]! * x + m[3]! * y + m[6]! * z + m[9]!, m[1]! * x + m[4]! * y + m[7]! * z + m[10]!, m[2]! * x + m[5]! * y + m[8]! * z + m[11]!];
/** First a, then b. */
function then(a: M, b: M): M {
  const row = (i: number): Vec3 => [a[i]!, a[i + 1]!, a[i + 2]!];
  const lin = { ...b, 9: 0, 10: 0, 11: 0 } as unknown as M;
  return [...at(lin, row(0)), ...at(lin, row(3)), ...at(lin, row(6)), ...at(b, row(9))];
}
const attrs = (s: string) => Object.fromEntries([...s.matchAll(/([\w:]+)\s*=\s*"([^"]*)"/g)].map((m) => [m[1]!, m[2]!]));
const UNIT: Record<string, number> = { micron: 0.001, millimeter: 1, centimeter: 10, inch: 25.4, foot: 304.8, meter: 1000 };

interface Part {
  points: number[];
  faces: number[];
  uses: { path: string; id: string; m: M }[];
}

/** The model files of a 3MF, by path, into one soup: the build's items, through their components. */
export function read3mf(files: Record<string, string>): Float32Array {
  const parts = new Map<string, Part>();
  const clean = (p: string) => p.replace(/^\//, "");
  let root = "", unit = 1;
  const items: { path: string; id: string; m: M }[] = [];
  for (const [name, xml] of Object.entries(files)) {
    const path = clean(name);
    for (const o of xml.matchAll(/<object\b([^>]*)>([\s\S]*?)<\/object>/g)) {
      const a = attrs(o[1]!), body = o[2]!;
      // Bambu Studio's blockers and modifiers aren't printed.
      if (a.type && a.type !== "model" && a.type !== "solidsupport") continue;
      const part: Part = { points: [], faces: [], uses: [] };
      for (const v of body.matchAll(/<vertex\b([^>]*)>/g)) { const p = attrs(v[1]!); part.points.push(Number(p.x), Number(p.y), Number(p.z)); }
      for (const t of body.matchAll(/<triangle\b([^>]*)>/g)) { const p = attrs(t[1]!); part.faces.push(Number(p.v1), Number(p.v2), Number(p.v3)); }
      for (const c of body.matchAll(/<component\b([^>]*)>/g)) { const p = attrs(c[1]!); part.uses.push({ path: clean(p["p:path"] ?? path), id: p.objectid ?? "", m: matrix(p.transform) }); }
      parts.set(`${path}#${a.id}`, part);
    }
    const build = /<build\b[^>]*>([\s\S]*?)<\/build>/.exec(xml);
    const list = [...(build?.[1] ?? "").matchAll(/<item\b([^>]*)>/g)].map((i) => attrs(i[1]!)).filter((p) => p.printable !== "0");
    if (list.length && !root) {
      root = path;
      unit = UNIT[/<model\b[^>]*\bunit="(\w+)"/.exec(xml)?.[1] ?? "millimeter"] ?? 1;
      for (const p of list) items.push({ path: clean(p["p:path"] ?? path), id: p.objectid ?? "", m: matrix(p.transform) });
    }
  }
  const out: number[] = [];
  const put = (path: string, id: string, m: M, deep: number) => {
    const part = parts.get(`${path}#${id}`);
    if (!part || deep > 8) return;
    const { points: p, faces: f } = part;
    for (const i of f) for (const n of at(m, [p[i * 3]!, p[i * 3 + 1]!, p[i * 3 + 2]!])) out.push(n * unit);
    if (out.length / 9 > TRIANGLES_MAX) throw new ModelError("That model has over 5 million triangles. Simplify it first.");
    for (const u of part.uses) put(u.path, u.id, then(u.m, m), deep + 1);
  };
  for (const i of items) put(i.path, i.id, i.m, 0);
  if (!out.length) throw new ModelError(parts.size ? "There's no shape on that project's plate." : "That 3MF holds only sliced print code, with no model to check. Use the project file.");
  return soup(out);
}

async function unpack(buf: ArrayBuffer): Promise<Record<string, string>> {
  const { unzipSync, strFromU8 } = await import("three/examples/jsm/libs/fflate.module.js");
  let size = 0;
  let got: Record<string, Uint8Array>;
  try {
    got = unzipSync(new Uint8Array(buf), { filter: (f) => { if (!/\.model$/i.test(f.name)) return false; size += f.originalSize; if (size > UNPACKED_MAX) throw new ModelError("That project is too big to open here."); return true; } });
  } catch (e) {
    if (e instanceof ModelError) throw e;
    throw new ModelError("That 3MF is damaged.");
  }
  return Object.fromEntries(Object.entries(got).map(([k, v]) => [k, strFromU8(v)]));
}

/** GLB: metres and Y up, by its standard. */
async function readGlb(buf: ArrayBuffer): Promise<Float32Array> {
  const [{ GLTFLoader }, THREE] = await Promise.all([import("three/examples/jsm/loaders/GLTFLoader.js"), import("three")]);
  const got = await new GLTFLoader().parseAsync(buf, "").catch(() => { throw new ModelError("That GLB couldn't be read. Export it as STL or 3MF instead."); });
  got.scene.updateMatrixWorld(true);
  const out: number[] = [], v = new THREE.Vector3();
  got.scene.traverse((o) => {
    const mesh = o as InstanceType<typeof THREE.Mesh>;
    if (!mesh.isMesh) return;
    const pos = mesh.geometry.getAttribute("position"), ix = mesh.geometry.getIndex();
    for (let i = 0, n = ix ? ix.count : pos.count; i < n; i++) {
      mesh.getVertexPosition(ix ? ix.getX(i) : i, v).applyMatrix4(mesh.matrixWorld);
      out.push(v.x * 1000, -v.z * 1000, v.y * 1000);
    }
    mesh.geometry.dispose();
  });
  return soup(out);
}

export async function readModel(file: File): Promise<{ name: string; soup: Float32Array }> {
  if (file.size > FILE_MAX) throw new ModelError("That file is over 200 MB.");
  const kind = file.name.toLowerCase().split(".").pop();
  const name = file.name.replace(/(\.gcode)?\.\w+$/i, "").replace(/[_]+/g, " ").trim() || "Model";
  if (kind === "stl") return { name, soup: readStl(await file.arrayBuffer()) };
  if (kind === "obj") return { name, soup: readObj(await file.text()) };
  if (kind === "3mf") return { name, soup: read3mf(await unpack(await file.arrayBuffer())) };
  if (kind === "glb") return { name, soup: await readGlb(await file.arrayBuffer()) };
  throw new ModelError("Drop an STL, 3MF, OBJ or GLB file.");
}
