import * as THREE from "three";
import type { Element } from "./element.ts";
import type { Pace, PlaneKind, Set as Cuts, Worn } from "./scene.ts";
import { Sheet, cos, PI, round, sin, type FeltLight, type FeltMesh, type P } from "./felt.ts";

/**
 * The old multiplane trick (#1393; Nikita: "implement the Disney effect", as his show does it): each world stands between painted layers at their own
 * distances. Two ridges behind it, highest at the sides, and three frames of near things in front, all edges and corners with the middle left open. As
 * the camera drifts they slide past one another, and a flat picture turns into a place.
 */

type Kind = PlaneKind;
/** What the near things are, and the colours from far to near. */
const SET: Record<Element, Cuts> = {
  sand: { kind: "bone", far: "#8a5a35", mid: "#6d4022", near: "#3a2112", trim: "#e2c795" },
  storm: { kind: "rock", far: "#33475f", mid: "#22334a", near: "#111b2a", trim: "#6f8cad" },
  sea: { kind: "wave", far: "#17616c", mid: "#0f4854", near: "#0a2c38", trim: "#bfeee6" },
  stars: { kind: "orb", far: "#372a6b", mid: "#4a2f7d", near: "#171334", trim: "#e0a45c" },
  fire: { kind: "rock", far: "#5a261a", mid: "#3a1712", near: "#190b0a", trim: "#ff7a2c" },
  frost: { kind: "fir", far: "#5d7ea6", mid: "#33506f", near: "#152536", trim: "#eef6ff" },
  wild: { kind: "trunk", far: "#3f6535", mid: "#2a4a26", near: "#142512", trim: "#8fc15a" },
  arcane: { kind: "shard", far: "#523482", mid: "#3a2163", near: "#1a0f33", trim: "#d69cff" },
  beast: { kind: "pillar", far: "#2b3a52", mid: "#253142", near: "#10161f", trim: "#5be0cc" },
  fleet: { kind: "orb", far: "#253a63", mid: "#5b5f6b", near: "#14171f", trim: "#e0954a" },
};

const wob = (n: number) => Math.abs(sin(n * 91.7) * 4375.5) % 1;
/** A ridge from side to side, its foot out of sight. */
/** What the far layers are cut like, when they aren't bare hills. */
function skyline(w: number, high: number, seed: number, back: NonNullable<Cuts["back"]>): P[] {
  const pts: P[] = [[-w, -0.06]], n = back === "waves" ? 60 : back === "trees" ? 26 : 17;
  for (let i = 0; i < n; i++) {
    const x0 = -w + (2 * w * i) / n, x1 = x0 + (2 * w) / n, m = (x0 + x1) / 2, k = high * (0.5 + 0.5 * wob(i + Math.floor(seed) * 5)) * (0.6 + 0.4 * Math.abs(m / w));
    if (back === "city") pts.push([x0 + 0.002, k * 0.92], [m - 0.004, k * 0.95], [m, k * (1 + 0.3 * (wob(i * 7) > 0.6 ? 1 : 0))], [m + 0.004, k * 0.95], [x1 - 0.003, k * 0.9], [x1 - 0.001, k * 0.35]);
    else if (back === "trees") pts.push([x0, k * 0.35], [m - 0.006, k * 0.7], [m, k * 1.15], [m + 0.006, k * 0.68]);
    else if (back === "waves") pts.push([x0, high * (0.5 + 0.14 * sin(i * 0.9 + seed) + 0.07 * sin(i * 2.3 + seed * 3))]);
    else if (wob(i * 5 + seed) > 0.4) pts.push([x0 + 0.004, k * 0.98], [m, k], [x1 - 0.008, k * 0.86], [x1 - 0.006, k * 0.2]);
    else pts.push([x0, k * 0.3], [m, k * 0.42]);
  }
  return [...pts, [w, -0.06]];
}
const ridge = (w: number, high: number, seed: number, sharp: boolean): P[] => {
  const pts: P[] = [[-w, -0.06]], n = sharp ? 15 : 9;
  for (let i = 0; i <= n; i++) { const k = i / n; pts.push([(k * 2 - 1) * w, high * (0.42 + 0.58 * wob(i + Math.floor(seed)) + 0.12 * sin(i * 1.7 + seed * 9)) * (0.55 + 0.45 * Math.abs(k * 2 - 1)) + 0.012]); }
  return [...pts, [w, -0.06]];
};

/** One near thing standing at `x`, `h` tall, leaning in. */
function thing(s: Sheet, kind: Kind, x: number, h: number, c: string, trim: string, seed: number) {
  const side = x < 0 ? 1 : -1, w = h * 0.3, sew = `${trim}4a`;
  if (kind === "bone") {
    // Ribs of something enormous and long dead, curving in over the sand, and a wind-worn needle of stone beside them.
    s.felt(round([[x - side * w * 1.5, -0.07], [x - side * w * 1.25, h * 0.42], [x - side * w * 0.95, h * 0.6], [x - side * w * 0.8, h * 0.94], [x - side * w * 0.45, h], [x - side * w * 0.3, h * 0.66], [x - side * w * 0.05, h * 0.4], [x + side * w * 0.3, -0.07]]), c, { stitch: sew });
    for (let i = 0; i < 3; i++) {
      const a = x + side * w * (0.1 + i * 0.52), k = h * (0.94 - i * 0.2), at = (q: number) => [a - side * k * 0.3 * sin(PI * q * 0.9) + side * k * 0.42 * q * q, -0.06 + (k + 0.06) * sin(q * PI * 0.5)] as const, l: P[] = [], b: P[] = [];
      for (let n = 0; n <= 12; n++) { const q = n / 12, [u, v] = at(q), r = 0.0095 * (1 - q * 0.86) * (1 + 0.12 * sin(n * 2.3 + seed)); l.push([u - r, v - r * q]); b.unshift([u + r, v + r * q]); }
      s.felt([...l, ...b], i === 1 ? "#c9a873" : trim, { fur: 0.005 });
    }
  } else if (kind === "rock") {
    s.felt(round([[x - w * 1.5, -0.07], [x - w * 1.1, h * 0.4], [x - w * 0.2, h * 0.62], [x + side * w * 0.3, h], [x + w * 0.7, h * 0.55], [x + w * 1.6, -0.07]], 4), c, { stitch: sew });
    s.sew([[x - w * 0.3, h * 0.05], [x, h * 0.35], [x + side * w * 0.2, h * 0.7]], trim, false, 0.003);
  } else if (kind === "wave") {
    for (let i = 2; i >= 0; i--) { const k = h * (1 - i * 0.25), a = x - side * i * w * 0.5; s.felt(round([[a - side * w * 2, -0.07], [a - side * w * 1.4, k * 0.5], [a - side * w * 0.2, k], [a + side * w * 1.3, k * 0.86], [a + side * w * 1.5, k * 0.6], [a + side * w * 0.8, k * 0.68], [a + side * w * 0.4, k * 0.4], [a + side * w * 1.2, -0.07]]), i ? c : trim, i ? { stitch: sew } : {}); }
  } else if (kind === "orb") {
    const r = h * 0.3, y = h * 0.72;
    s.felt(Array.from({ length: 36 }, (_, i) => { const a = (i / 36) * PI * 2, k = r * (1 + 0.05 * sin(a * 5 + seed)); return [x + cos(a) * k, y + sin(a) * k] as const; }), c, { stitch: sew });
    for (let i = 0; i < 4; i++) { const a = seed + i * 1.9, d = r * 0.5; s.felt(Array.from({ length: 16 }, (_, j) => { const q = (j / 16) * PI * 2, k = r * (0.1 + 0.05 * wob(i + seed)); return [x + cos(a) * d + cos(q) * k, y + sin(a) * d + sin(q) * k] as const; }), i % 2 ? trim : c); }
  } else if (kind === "fir") {
    s.felt(round([[x - 0.006, -0.06], [x - 0.004, h * 0.3], [x + 0.004, h * 0.3], [x + 0.006, -0.06]]), "#3b271a");
    for (let i = 0; i < 4; i++) { const y = h * (0.16 + i * 0.2), k = w * (1.15 - i * 0.24); s.felt(round([[x - k, y], [x - k * 0.4, y + h * 0.13], [x, y + h * 0.3], [x + k * 0.4, y + h * 0.13], [x + k, y], [x + k * 0.4, y + 0.004], [x, y - 0.006], [x - k * 0.4, y + 0.004]]), c, { fur: 0.012 }); s.line([[x - k * 0.7, y + 0.012], [x - k * 0.2, y + h * 0.14], [x, y + h * 0.24]], trim, 0.006); }
  } else if (kind === "trunk") {
    s.felt(round([[x - w * 0.8, -0.07], [x - w * 0.32, h * 0.2], [x - w * 0.3, h * 1.2], [x + w * 0.3, h * 1.2], [x + w * 0.34, h * 0.2], [x + w * 0.9, -0.07]]), "#3a2618", { stitch: "#a9774a88" });
    for (let i = 0; i < 6; i++) { const a = x + side * w * (0.3 + i * 0.32), k = h * (0.42 - i * 0.03) * (0.7 + 0.5 * wob(i + seed)), b = side * k * (0.25 + i * 0.08); s.felt(round([[a - 0.004, -0.05], [a + b * 0.3 - 0.013, k * 0.55], [a + b, k], [a + b * 0.3 + 0.013, k * 0.5], [a + 0.004, -0.05]]), i % 2 ? c : trim); }
  } else if (kind === "shard") {
    for (let i = 0; i < 4; i++) { const a = x + side * w * i * 0.55, k = h * (1 - i * 0.22), l = side * k * (0.1 + 0.16 * wob(i + seed)), r = w * 0.27; s.felt(round([[a - r, -0.06], [a - r + l * 0.7, k * 0.72], [a + l, k], [a + r + l * 0.7, k * 0.66], [a + r, -0.06]], 3), i % 2 ? trim : c, { shine: 0.4 }); }
  } else if (kind === "tower") {
    // Buildings, crooked with age, some windows lit.
    for (let i = 0; i < 3; i++) { const a = x + side * w * (i - 0.6) * 1.05, k = h * (1 - 0.24 * ((i + seed) % 3)), r = w * 0.52, l = (wob(i + seed) - 0.5) * 0.012; s.felt(round([[a - r, -0.07], [a - r + l, k * 0.8], [a - r * 0.2 + l, k * 0.86], [a + l, k], [a + r * 0.3 + l, k * 0.84], [a + r + l, k * 0.78], [a + r, -0.07]], 3), c, { stitch: sew }); for (let j = 0; j < 9; j++) if (wob(j * 3 + i + seed) > 0.45) { const wx = a + ((j % 3) - 1) * r * 0.5 + l * 0.6, wy = k * (0.2 + 0.2 * Math.floor(j / 3)); s.felt(round([[wx - 0.0035, wy], [wx + 0.0035, wy], [wx + 0.0035, wy + 0.009], [wx - 0.0035, wy + 0.009]], 3), trim, { flat: true }); } }
  } else if (kind === "leaf" || kind === "grass") {
    const wide = kind === "leaf" ? 0.016 : 0.0055, many = kind === "leaf" ? 7 : 13;
    for (let i = 0; i < many; i++) { const a = x + side * w * (i / many - 0.35) * 2.4, k = h * (1 - 0.5 * wob(i + seed)), b = side * k * (wob(i * 3 + seed) - 0.25) * 0.75; s.felt(round([[a - wide * 0.25, -0.06], [a + b * 0.35 - wide, k * 0.55], [a + b, k], [a + b * 0.35 + wide, k * 0.5], [a + wide * 0.25, -0.06]]), i % 3 === 1 ? trim : c, kind === "leaf" ? { stitch: "rgba(255,255,255,.16)" } : {}); }
  } else if (kind === "shelf") {
    // A bookcase of its own, leaning in.
    s.felt(round([[x - w, -0.07], [x - w * 1.02, h * 1.1], [x + w, h * 1.06], [x + w, -0.07]], 4), c, { stitch: sew });
    for (let j = 0; j < 4; j++) for (let i = 0; i < 7; i++) { const a = x - w * 0.84 + i * w * 0.25, y = h * (0.02 + j * 0.26), k = h * (0.14 + 0.07 * wob(i + j * 7 + seed)); s.felt(round([[a, y], [a + 0.002, y + k], [a + w * 0.19, y + k], [a + w * 0.2, y]], 3), ["#8c3b2a", "#2f5d6b", trim, "#5b4a86", "#3f6b45"][(i * 3 + j + seed) % 5]!); }
  } else if (kind === "curtain") {
    s.felt(round([[x - side * w * 1.9, -0.07], [x - side * w * 1.9, h * 1.3], [x + side * w * 1.5, h * 1.3], [x + side * w * 0.7, h * 0.85], [x - side * w * 0.2, h * 0.5], [x + side * w * 0.3, h * 0.2], [x + side * w * 0.6, -0.07]]), c, { stitch: sew });
    for (let i = 0; i < 5; i++) { const a = x + side * w * (1.1 - i * 0.62); s.line([[a, h * 1.24], [a - side * w * 0.5, h * 0.75], [x - side * w * (0.3 + i * 0.22), h * 0.45], [x - side * w * (0.1 + i * 0.3), -0.04]], "rgba(0,0,0,.35)", 0.007); }
    s.felt(round([[x - side * w * 1.6, h * 0.4], [x - side * w * 0.05, h * 0.5], [x + side * w * 0.05, h * 0.42], [x - side * w * 1.6, h * 0.3]]), trim, { stitch: "rgba(255,255,255,.4)" });
  } else if (kind === "gear") {
    for (let i = 0; i < 3; i++) { const r = h * (0.36 - i * 0.09), y = h * (0.28 + i * 0.27), a = x + side * w * (i % 2 ? 0.5 : -0.2), n = 9 + i * 2; s.felt(Array.from({ length: n * 4 }, (_, j) => { const q = (j / (n * 4)) * PI * 2, k = r * (j % 4 < 2 ? 1 : 0.8); return [a + cos(q) * k, y + sin(q) * k] as const; }), i % 2 ? trim : c, { shine: 0.35, stitch: sew }); s.felt(Array.from({ length: 24 }, (_, j) => { const q = (j / 24) * PI * 2; return [a + cos(q) * r * 0.3, y + sin(q) * r * 0.3] as const; }), i % 2 ? c : trim); }
  } else if (kind === "web") {
    // Silk strung between bent branches.
    s.felt(round([[x - side * w * 1.4, -0.07], [x - side * w * 0.9, h * 0.5], [x + side * w * 0.2, h * 1.05], [x + side * w * 1.2, h * 1.1], [x + side * w * 0.2, h * 0.92], [x - side * w * 0.6, h * 0.42], [x - side * w * 0.7, -0.07]]), c);
    for (let i = 0; i < 6; i++) s.line([[x - side * w * 0.8, h * 0.3], [x + side * w * (1.4 - i * 0.35), h * (1 - i * 0.2)]], `${trim}aa`, 0.0018);
    for (let j = 1; j < 5; j++) s.line(Array.from({ length: 6 }, (_, i) => { const k = j / 5; return [x - side * w * 0.8 + side * w * (2.2 - i * 0.35) * k, h * 0.3 + h * (0.7 - i * 0.2) * k] as const; }), `${trim}99`, 0.0016);
  } else {
    // A broken column, and roots over its foot.
    s.felt(round([[x - w * 0.6, -0.07], [x - w * 0.5, h * 0.82], [x - w * 0.2, h * 0.95], [x + w * 0.05, h * 0.8], [x + w * 0.3, h], [x + w * 0.5, h * 0.76], [x + w * 0.6, -0.07]], 4), c, { stitch: sew });
    for (const k of [-0.24, 0, 0.24]) s.line([[x + k * w, h * 0.05], [x + k * w, h * 0.72]], "rgba(0,0,0,.4)", 0.006);
    for (let i = 0; i < 3; i++) { const a = x + side * w * (0.4 + i * 0.5); s.felt(round([[a - 0.008, -0.05], [a - side * 0.01, h * 0.16], [a - side * w * 0.8, h * (0.3 + i * 0.12)], [a + side * 0.006, h * 0.12], [a + 0.012, -0.05]]), i % 2 ? trim : c); }
  }
}

/** How each layer stands: its distance from the fold, how fine it is drawn (the nearest is out of focus), and the order it is laid. */
const BACK = [{ z: -0.25, w: 0.46, h: 0.27, at: -290 }, { z: -0.19, w: 0.38, h: 0.17, at: -280 }] as const;
const FRONT = [{ z: 0.115, x: 0.2, h: 0.115, px: 1500, at: 300 }, { z: 0.165, x: 0.235, h: 0.15, px: 800, at: 310 }, { z: 0.23, x: 0.262, h: 0.17, px: 170, at: 320 }] as const;

export class Planes {
  readonly group = new THREE.Group();
  private made = new Map<string, FeltMesh[]>();
  private light: FeltLight = { uFrom: { value: new THREE.Vector3(-0.4, 0.75, 0.5) }, uGlow: { value: new THREE.Color() } };
  private on: FeltMesh[] = [];

  wear(key: string, light: THREE.Color) {
    const next = this.made.get(key);
    if (!next) return;
    this.group.clear();
    this.light.uGlow.value.copy(light).multiplyScalar(0.4);
    this.on = next;
    this.group.add(...next);
    for (const [k, old] of this.made) if (this.made.size > 2 && old !== next) { drop(old); this.made.delete(k); }
  }
  async make({ key, e, scene }: Worn, pace: Pace): Promise<void> {
    if (this.made.has(key)) return;
    const c = scene?.set ?? SET[e], back = c.back ?? (e === "stars" || e === "fleet" ? "none" : e === "sand" || e === "sea" || e === "wild" ? "hills" : "peaks"), sharp = back !== "hills", space = back === "none", all: FeltMesh[] = [];
    const cut = (w: number, h: number, seed: number) => (back === "hills" || back === "peaks" ? round(ridge(w, h, seed, sharp), sharp ? 3 : 10) : round(skyline(w, h, seed, back), back === "waves" || back === "trees" ? 4 : 2));
    const lay = (s: Sheet, at: number, z: number, thick: number) => { const m = s.mesh(at, this.light, thick); m.position.z = z; all.push(m); };
    if (c.sky) {
      const s = new Sheet([-0.52, -0.06, 0.52, 0.4], 1000);
      for (const p of c.sky) { s.lay(p); await pace(); }
      s.melt(0.05, 0.2, 0.12);
      lay(s, -298, -0.275, 0);
    }
    if (!space) for (const [i, b] of BACK.entries()) {
      const s = new Sheet([-b.w - 0.02, -0.07, b.w + 0.02, b.h + 0.03], 1100);
      s.felt(cut(b.w, b.h, i * 7 + 3), i ? c.mid : c.far, { fur: 0.012 });
      // Fold behind fold, each a strip of its own, so the slope has a grain to it.
      for (let n = 1; n < 4; n++) {
        await pace();
        s.felt(cut(b.w, b.h * (1 - n * 0.21), i * 7 + 3 + n * 0.37), `#${new THREE.Color(i ? c.mid : c.far).lerp(new THREE.Color(c.near), n * 0.2).getHexString()}`, { fur: 0.012 });
      }
      s.melt(0.11, 0.16);
      lay(s, b.at, b.z, 0.004);
      await pace();
    }
    for (const [i, f] of FRONT.entries()) {
      const s = new Sheet([-f.x - 0.13, -0.075, f.x + 0.13, f.h * 1.25 + 0.02], f.px), col = i === 0 ? c.mid : c.near;
      thing(s, c.kind, -f.x, f.h * (i === 1 ? 0.8 : 1), col, c.trim, i + 1);
      await pace();
      thing(s, c.kind, f.x, f.h * (i === 1 ? 1 : 0.72), col, c.trim, i + 5);
      // Along the bottom, low enough to leave the middle open.
      if (c.back !== "none" && !space && i) s.felt(round([[-f.x - 0.12, -0.075], [-f.x - 0.1, 0.02], [-f.x + 0.06, 0.012], [-0.09, -0.034], [0.06, -0.04], [f.x - 0.07, 0.008], [f.x + 0.1, 0.024], [f.x + 0.12, -0.075]]), col, { stitch: `${c.trim}3c` });
      s.melt(0.06, 0.07);
      lay(s, f.at, f.z, i === 2 ? 0 : 0.005);
      await pace();
    }
    this.made.set(key, all);
  }
  /** They come up off the page one after another, the far ones first. */
  step(t: number, up: number) {
    this.group.visible = up > 0.02;
    this.on.forEach((m, i) => {
      const k = Math.min(1, Math.max(0, up * 2.1 - i * 0.24)), s = k * k * (3 - 2 * k);
      m.rotation.x = -(PI / 2) * (1 - s) + 0.18 * sin(k * PI * 2) * (1 - k);
      m.scale.setScalar(0.6 + 0.4 * s);
      m.material.opacity = s;
      m.position.y = 0.006 + 0.0012 * sin(t * 0.7 + i);
    });
  }
  dispose() {
    for (const l of this.made.values()) drop(l);
    this.made.clear();
  }
}
const drop = (l: FeltMesh[]) => { for (const m of l) { m.geometry.dispose(); m.material.map?.dispose(); m.material.dispose(); m.dispose(); } };
