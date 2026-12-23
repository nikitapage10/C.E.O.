import * as THREE from "three";
import { canvas, rand, type Kit } from "@ceo/engine/web/kit3d.ts";
import { STOPS, type Sky } from "./towerSky.ts";

/**
 * The Spire itself (#1374), built in code: a gilded deco tower standing out of a sea of cloud, its front cut away over
 * four floors, a lift running up its side, and a crown whose last tiers are still gold wire. Plain three.js;
 * towerFloors.ts furnishes the floors and towerScene.ts runs it.
 */

/** A floor is FH high, W wide inside and D deep; the front of the tower is at z = 0. */
export const FH = 6;
export const W = 13;
export const D = 7;
export const SLAB = 0.7;
export const TOP = FH * 4;
export const LIFT = { x: -W / 2 - 2.1, z: 1.15 };
const WING = 4.2;

export interface Stuff {
  stone: THREE.MeshStandardMaterial;
  gold: THREE.MeshStandardMaterial;
  dull: THREE.MeshStandardMaterial;
  black: THREE.MeshStandardMaterial;
  wire: THREE.LineBasicMaterial;
}
export function stuff(k: Kit): Stuff {
  return {
    stone: k.mat({ color: 0x5f5a5e, roughness: 0.78 }),
    gold: k.mat({ color: 0xcf9d48, roughness: 0.3, metalness: 1 }),
    dull: k.mat({ color: 0x80602f, roughness: 0.48, metalness: 0.9 }),
    black: k.mat({ color: 0x0d0f13, roughness: 0.42, metalness: 0.15 }),
    wire: k.keep(new THREE.LineBasicMaterial({ color: 0xf0c878, transparent: true, opacity: 0.85 })),
  };
}

/** A box whose texture runs at the same scale on every side. */
function tiled(w: number, h: number, d: number, per: [number, number]): THREE.BoxGeometry {
  const g = new THREE.BoxGeometry(w, h, d), p = g.getAttribute("position"), n = g.getAttribute("normal"), uv = g.getAttribute("uv");
  for (let i = 0; i < p.count; i++) uv.setXY(i, (Math.abs(n.getX(i)) > 0.5 ? p.getZ(i) : p.getX(i)) / per[0], (Math.abs(n.getY(i)) > 0.5 ? p.getZ(i) : p.getY(i)) / per[1]);
  return g;
}

/** Tall deco windows between ribs: the stone, and which panes are lit. */
function windows(lit: number, seed: number): [HTMLCanvasElement, HTMLCanvasElement] {
  const [c, x] = canvas(512, 1024), [e, y] = canvas(512, 1024), r = rand(seed);
  x.fillStyle = "#a39a89";
  x.fillRect(0, 0, 512, 1024);
  y.fillStyle = "#000";
  y.fillRect(0, 0, 512, 1024);
  for (let i = 0; i < 4; i++) {
    const l = i * 128;
    x.fillStyle = "#c2b8a4";
    x.fillRect(l, 0, 22, 1024);
    x.fillStyle = "#5e574b";
    x.fillRect(l + 22, 0, 6, 1024);
    x.fillRect(l + 122, 0, 6, 1024);
    for (let j = 0; j < 8; j++) {
      const t = j * 128, on = r() < lit;
      x.fillStyle = "#6f5a35";
      x.fillRect(l + 38, t + 6, 74, 24);
      x.strokeStyle = "#c39c55";
      x.lineWidth = 3;
      for (let q = 0; q < 3; q++) x.strokeRect(l + 46 + q * 9, t + 11 + q * 4, 58 - q * 18, 14 - q * 4);
      x.fillStyle = "#0a0d14";
      x.fillRect(l + 38, t + 34, 74, 90);
      if (on) {
        const g = y.createLinearGradient(0, t + 34, 0, t + 124), warm = 0.55 + r() * 0.45;
        g.addColorStop(0, `rgba(255,214,140,${warm})`);
        g.addColorStop(1, `rgba(214,120,44,${warm * 0.75})`);
        y.fillStyle = g;
        y.fillRect(l + 38, t + 34, 74, 90);
        if (r() < 0.5) {
          y.fillStyle = "rgba(0,0,0,.5)";
          y.fillRect(l + 38, t + 34, 74, 18 + r() * 46);
        }
      }
      for (const q of [x, y]) {
        q.fillStyle = q === x ? "#4b4437" : "#000";
        q.fillRect(l + 73, t + 34, 4, 90);
        q.fillRect(l + 38, t + 76, 74, 3);
      }
    }
  }
  return [c, e];
}

/** The sun-ray windows of one arch of the crown. */
function rays(): [HTMLCanvasElement, HTMLCanvasElement] {
  const [c, x] = canvas(1024, 512), [e, y] = canvas(1024, 512);
  x.fillStyle = "#d9b468";
  x.fillRect(0, 0, 1024, 512);
  y.fillStyle = "#000";
  y.fillRect(0, 0, 1024, 512);
  const n = 11;
  for (let i = 0; i < n; i++) {
    const a = Math.PI * ((i + 0.5) / n), w = (Math.PI / n) * 0.3;
    const at = (s: number, q: number): [number, number] => [512 + Math.cos(a + q) * 512 * s, 512 - Math.sin(a + q) * 512 * s];
    for (const q of [x, y]) {
      q.beginPath();
      q.moveTo(...at(0.9, 0));
      q.lineTo(...at(0.52, w * 1.35));
      q.lineTo(...at(0.52, -w * 1.35));
      q.closePath();
      q.fillStyle = q === x ? "#1a130a" : "#ffd48a";
      q.fill();
    }
  }
  for (const s of [0.46, 0.95]) {
    x.strokeStyle = "#6b4d1e";
    x.lineWidth = 6;
    x.beginPath();
    x.arc(512, 512, 512 * s, Math.PI, 0);
    x.stroke();
  }
  return [c, e];
}

export interface Shell {
  /** The lift's cab, moved by the scene. */
  cab: THREE.Group;
  /** The light at the very top. */
  beacon: THREE.Sprite;
  clouds: THREE.Sprite[];
  /** Puts the hour on the sky, the clouds and the stone. */
  paint: (q: Sky) => void;
  /** What rises round the unfinished crown. */
  motes: THREE.Points;
}

export function buildShell(k: Kit, s: Stuff, into: THREE.Object3D): Shell {
  const [face, glow] = windows(0.36, 11);
  const wall = k.tex(face, true), lit = k.tex(glow, true);
  const front = k.mat({ map: wall, emissiveMap: lit, emissive: 0xffffff, emissiveIntensity: 1.1, roughness: 0.8, color: 0x77737c });
  const block = (w: number, h: number, d: number, x: number, y: number, z: number) => k.mesh(tiled(w, h, d, [4.2, 12]), front, x, y, z, into);
  const mid = -4.4;

  // The shaft below, the wings either side of the floors, and the back.
  block(W + WING * 2, 60, 9.4, 0, -SLAB - 30, mid);
  for (const q of [-1, 1]) block(WING, TOP + 1, 9.4, q * (W + WING) / 2, TOP / 2 - 0.2, mid);
  block(W + 0.2, FH * 3, 1.2, 0, FH * 1.5 - 0.3, -D - 0.7);
  // Piers up the front, gilded where they catch the light; the wide ones carry a stepped cap.
  const pier = k.keep(new THREE.BoxGeometry(0.34, 1, 0.5));
  const spots: [number, number, number][] = [];
  for (const q of [-1, 1]) for (const dx of [0.2, 1.48, 2.76, 4.02]) spots.push([q * (W / 2 + dx), dx === 0.2 ? 0.55 : 0.3, dx === 0.2 ? 1.5 : 0]);
  const piers = new THREE.InstancedMesh(pier, s.stone, spots.length), tips = new THREE.InstancedMesh(pier, s.gold, spots.length), m = new THREE.Matrix4();
  spots.forEach(([x, z, up], i) => {
    const h = 60 + TOP + 1 + up;
    piers.setMatrixAt(i, m.makeScale(1, h, 1).setPosition(x, -60 + h / 2, z));
    tips.setMatrixAt(i, m.makeScale(0.55, 2.4, 1.25).setPosition(x, TOP + up + 0.4, z));
  });
  for (const o of [piers, tips]) {
    o.castShadow = o.receiveShadow = true;
    into.add(o);
  }
  k.keep(piers);
  k.keep(tips);

  // The lift: gold rails up the left wing, and a lit cab.
  for (const dx of [-0.92, 0.92]) k.box(0.1, 84 + 0.6, 0.12, s.gold, LIFT.x + dx, TOP - 42 + 0.3, LIFT.z - 0.55, into);
  for (let f = 0; f <= 4; f++) k.box(2.1, 0.12, 0.2, s.gold, LIFT.x, f * FH - SLAB / 2, LIFT.z - 0.5, into);
  const cab = new THREE.Group();
  cab.position.set(LIFT.x, 0, LIFT.z);
  into.add(cab);
  const glass = k.mat({ color: 0xffdca0, emissive: 0xffc268, emissiveIntensity: 0.75, roughness: 0.2, transparent: true, opacity: 0.55 });
  k.box(1.56, 2.5, 1.1, glass, 0, 1.4, 0, cab, false);
  for (const y of [0.08, 2.72]) k.box(1.76, 0.18, 1.3, s.gold, 0, y, 0, cab);
  k.mesh(new THREE.ConeGeometry(0.95, 0.5, 4).rotateY(Math.PI / 4), s.gold, 0, 3.05, 0, cab).scale.z = 0.72;
  for (const x of [-0.74, -0.25, 0.25, 0.74]) k.box(0.05, 2.6, 0.05, s.gold, x, 1.4, 0.57, cab);

  /* The crown: ledges, then sun-ray arches crossing each other, each smaller and higher; the last two still wire. */
  k.box(W + WING * 2 + 0.5, 0.35, 10, s.gold, 0, TOP + 0.35, mid, into);
  block(W + WING * 1.35, 3.2, 8.2, 0, TOP + 2, mid);
  k.box(W + WING * 1.35 + 0.4, 0.28, 8.6, s.gold, 0, TOP + 3.7, mid, into);
  const [rf, rg] = rays();
  const fan = k.mat({ map: k.tex(rf), emissiveMap: k.tex(rg), emissive: 0xffffff, emissiveIntensity: 1.25, roughness: 0.36, metalness: 0.8, color: 0xc0a890 });
  let y = TOP + 3.8;
  [[8, 6.4], [6.4, 5.7], [4.9, 5], [3.5, 4.3], [2.2, 3.4]].forEach(([hw, high], i) => {
    const wide = hw!, tall = high!, deep = Math.min(wide * 0.62, 4.1), soon = i > 2;
    const arch = (r: number) => {
      const a = new THREE.Shape();
      a.moveTo(-r, 0);
      a.absellipse(0, 0, r, tall, Math.PI, 0, true);
      a.closePath();
      return a;
    };
    for (const across of [false, true]) {
      const r = across ? deep : wide, len = (across ? wide : deep) * 2;
      const g = k.keep(new THREE.ExtrudeGeometry(arch(r), { depth: len, bevelEnabled: false, curveSegments: soon ? 10 : 36 }).translate(0, 0, -len / 2));
      if (across) g.rotateY(Math.PI / 2);
      if (soon) {
        const l = new THREE.LineSegments(k.keep(new THREE.EdgesGeometry(g, 8)), s.wire);
        l.position.set(0, y, mid);
        into.add(l);
        continue;
      }
      k.mesh(g, s.gold, 0, y, mid, into);
      const flat = new THREE.ShapeGeometry(arch(r * 0.955), 36), p = flat.getAttribute("position"), uv = flat.getAttribute("uv");
      for (let v = 0; v < p.count; v++) uv.setXY(v, p.getX(v) / (r * 1.91) + 0.5, p.getY(v) / tall);
      flat.scale(1, 0.955, 1);
      const f = k.mesh(flat, fan, across ? -len / 2 - 0.03 : 0, y, mid + (across ? 0 : len / 2 + 0.03), into, false);
      if (across) f.rotation.y = -Math.PI / 2;
    }
    y += [3.5, 3.2, 2.9, 2.5, 3][i]!;
  });
  // The needle, a wire frame round a thread of light.
  const needle = new THREE.ConeGeometry(0.62, 11, 6, 9, true);
  const nl = new THREE.LineSegments(k.keep(new THREE.WireframeGeometry(k.keep(needle))), s.wire);
  nl.position.set(0, y + 5.2, mid);
  into.add(nl);
  k.rod(0.07, 11.4, k.keep(new THREE.MeshBasicMaterial({ color: 0xffe2a6 })), "y", 0, y + 5.4, mid, into, 8).castShadow = false;
  const beacon = new THREE.Sprite(k.keep(new THREE.SpriteMaterial({ map: k.tex(halo()), color: 0xffd489, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })));
  beacon.position.set(0, y + 11, mid);
  beacon.scale.setScalar(7);
  into.add(beacon);

  // The slabs' fronts, with a gold line above and below.
  for (let f = 0; f <= 4; f++) {
    const at = f * FH - SLAB / 2;
    k.box(W + 0.1, SLAB, D + 0.35, s.black, 0, at, -D / 2 + 0.1, into);
    for (const d of [-1, 1]) k.box(W + 0.1, 0.05, 0.06, s.gold, 0, at + d * (SLAB / 2 - 0.05), 0.3, into, false);
  }
  return { cab, beacon, ...sky(k, into, front), motes: rising(k, into, y - 9, mid) };
}

function halo(): HTMLCanvasElement {
  const [c, x] = canvas(256, 256), g = x.createRadialGradient(128, 128, 0, 128, 128, 128);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.08, "rgba(255,240,210,.7)");
  g.addColorStop(0.3, "rgba(255,220,160,.16)");
  g.addColorStop(1, "rgba(255,200,120,0)");
  x.fillStyle = g;
  x.fillRect(0, 0, 256, 256);
  return c;
}

export const HAZE = 0x2b2438;
/** Over a sea of cloud: the sky, the stars, other towers' tops, the cloud banks. Its colours come from towerSky.ts. */
function sky(k: Kit, into: THREE.Object3D, front: THREE.MeshStandardMaterial): Pick<Shell, "clouds" | "paint"> {
  const [c, x] = canvas(4, 1024), air = k.tex(c);
  const dome = k.mesh(new THREE.SphereGeometry(230, 32, 40), k.keep(new THREE.MeshBasicMaterial({ map: air, side: THREE.BackSide, fog: false, depthWrite: false })), 0, 0, 0, into, false);
  dome.renderOrder = -10;

  const r = rand(5), n = 700, p = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const a = r() * Math.PI * 2, up = 0.1 + Math.pow(r(), 0.8) * 1.3;
    p.set([Math.cos(a) * Math.cos(up) * 215, Math.sin(up) * 215, Math.sin(a) * Math.cos(up) * 215], i * 3);
  }
  const sg = k.keep(new THREE.BufferGeometry());
  sg.setAttribute("position", new THREE.BufferAttribute(p, 3));
  const stars = k.keep(new THREE.PointsMaterial({ color: 0xdfe6ff, size: 1.5, sizeAttenuation: false, transparent: true, opacity: 0.7, fog: false, depthWrite: false }));
  into.add(new THREE.Points(sg, stars));

  // Other towers, a long way off, only their tops clear of the cloud.
  const [wf, wg] = windows(0.3, 29);
  const far = k.mat({ map: k.tex(wf, true), emissiveMap: k.tex(wg, true), emissive: 0xffffff, emissiveIntensity: 1.3, roughness: 0.9, color: 0x5a5670 });
  for (let i = 0; i < 26; i++) {
    const a = -Math.PI * (0.04 + 0.92 * ((i + r() * 0.8) / 26)), out = 95 + r() * 85, w = 8 + r() * 8, h = -4 + r() * r() * 30;
    let y = h;
    const at = [Math.cos(a) * out, Math.sin(a) * out - 10] as const;
    k.mesh(tiled(w, 60 + h, w, [4.2, 12]), far, at[0], h / 2 - 30, at[1], into, false);
    for (let t = 1; t < 3 + (i % 2); t++) {
      const tw = w * (1 - t * 0.24), th = 5 - t;
      k.mesh(tiled(tw, th, tw, [4.2, 12]), far, at[0], y + th / 2, at[1], into, false);
      y += th;
    }
    k.mesh(new THREE.ConeGeometry(w * 0.09, 6, 5), far, at[0], y + 3, at[1], into, false);
  }

  // The clouds: soft banks, near and far, piled from small round puffs lit from above.
  const maps = [3, 41, 77].map((seed) => {
    const [cc, cx] = canvas(1024, 512), q = rand(seed);
    const puffs = Array.from({ length: 420 }, () => {
      const u = q(), e = Math.pow(Math.sin(u * Math.PI), 0.7), rad = 14 + q() * 58 * e;
      return { x: 110 + u * 804, y: 400 - q() * q() * 250 * e - rad * 0.4, rad };
    }).sort((m, n) => m.y - n.y);
    for (const p of puffs) {
      const cg = cx.createRadialGradient(p.x - p.rad * 0.2, p.y - p.rad * 0.4, 0, p.x, p.y, p.rad), low = Math.max(0, Math.min(1, (p.y - 150) / 260)), v = Math.round(245 - low * 105);
      cg.addColorStop(0, `rgba(${v + 8},${v - 4},${v},.34)`);
      cg.addColorStop(0.6, `rgba(${v - 14},${v - 24},${v - 8},.15)`);
      cg.addColorStop(1, `rgba(${v - 30},${v - 36},${v - 10},0)`);
      cx.fillStyle = cg;
      cx.fillRect(p.x - p.rad, p.y - p.rad, p.rad * 2, p.rad * 2);
    }
    return k.tex(cc);
  });
  const clouds: THREE.Sprite[] = [];
  const bank = (x0: number, y0: number, z0: number, w: number, layer: number, o: number, i: number) => {
    const s = new THREE.Sprite(k.keep(new THREE.SpriteMaterial({ map: maps[i % 3]!, transparent: true, opacity: o, depthWrite: false, fog: false })));
    s.position.set(x0, y0, z0);
    s.scale.set(w, w * 0.5, 1);
    s.userData = { x: x0, go: 0.12 + r() * 0.25, layer };
    into.add(s);
    clouds.push(s);
  };
  for (let i = 0; i < 9; i++) bank(-190 + i * 47, -9 + r() * 6, -150 + r() * 10, 130, 0, 0.95, i);
  for (let i = 0; i < 9; i++) bank(-150 + i * 38, -13 + r() * 5, -84 + r() * 10, 100, 1, 1, i);
  for (let i = 0; i < 8; i++) bank(-84 + i * 24, -13 + r() * 4, -30 + r() * 8, 66, 2, 1, i);
  for (let i = 0; i < 8; i++) bank(-58 + i * 16.5, -12.5 + r() * 3, 8 + r() * 6, 46, 3, 1, i);
  for (let i = 0; i < 6; i++) bank(-40 + i * 16, -20 + r() * 2, 20, 46, 4, 1, i);
  const paint = (q: Sky) => {
    const g = x.createLinearGradient(0, 0, 0, 1024);
    STOPS.forEach((at, i) => g.addColorStop(at, q.dome[i]!));
    x.fillStyle = g;
    x.fillRect(0, 0, 4, 1024);
    air.needsUpdate = true;
    stars.opacity = q.stars;
    far.color.set(q.far);
    far.emissiveIntensity = q.windows * 1.15;
    front.color.set(q.stone);
    front.emissiveIntensity = q.windows;
    for (const s of clouds) s.material.color.set(q.clouds[s.userData.layer as number]!);
  };
  return { clouds, paint };
}

/** Gold sigils climbing to the tiers that are still being built. */
function rising(k: Kit, into: THREE.Object3D, y: number, z: number): THREE.Points {
  const [c, x] = canvas(64, 64);
  x.strokeStyle = "#ffe7b8";
  x.lineWidth = 5;
  x.strokeRect(20, 20, 24, 24);
  x.beginPath();
  x.moveTo(32, 4);
  x.lineTo(32, 60);
  x.stroke();
  const r = rand(37), n = 260, home = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) home.set([r() * Math.PI * 2, r(), 0.25 + r() * 0.75], i * 3);
  const g = k.keep(new THREE.BufferGeometry());
  g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  g.userData.home = home;
  const pts = new THREE.Points(g, k.keep(new THREE.PointsMaterial({ map: k.tex(c), color: 0xf0c878, size: 0.6, transparent: true, opacity: 0.95, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })));
  pts.position.set(0, y, z);
  pts.frustumCulled = false;
  into.add(pts);
  climb(pts, 0);
  return pts;
}
export function climb(pts: THREE.Points, t: number) {
  const p = pts.geometry.getAttribute("position") as THREE.BufferAttribute, home = pts.geometry.userData.home as Float32Array;
  for (let i = 0; i < p.count; i++) {
    const up = (home[i * 3 + 1]! + t * 0.018 * (0.5 + home[i * 3 + 2]!)) % 1, a = home[i * 3]! + t * 0.08 + up * 3, r = (1 - up * 0.94) * 9 * home[i * 3 + 2]! + 0.3;
    p.setXYZ(i, Math.cos(a) * r, up * 21, Math.sin(a) * r * 0.75);
  }
  p.needsUpdate = true;
}
