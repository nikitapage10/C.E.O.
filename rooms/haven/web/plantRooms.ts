import * as THREE from "three";
import { DENVER } from "@ceo/engine/web/home/daylight.ts";
import { BACK, BENCH, PRINTER, buildOffice, glazing, shell, spool, type RoomKit } from "@ceo/engine/web/home/office.ts";
import type { OfficeWall } from "@ceo/engine/web/home/officePlan.ts";
import { fuse } from "@ceo/engine/web/kit3d.ts";
import { weatherOn, type OfficeSky } from "@ceo/engine/web/home/officeSky.ts";
import type { PetMode } from "../../../apps/world/src/pets/types.ts";
import { V, clamp, lerp, picture } from "@ceo/engine/web/home/leaves.ts";

/**
 * The two rooms the plants stand in (#1352), as Nikita described them: the greenhouse in its corner, a door on one side
 * and the glazed wall with the balcony door hard against the other, a cat's bed in front; and the 3D printer's bench
 * under the office windows, the computer one side of it and a wall the other. Both are generic sets drawn in code:
 * no plan, no address and no photo of the home is in the repo. A wall steps aside when the camera goes behind it.
 */

/** The office is a room of its own, far enough along that neither ever shows in the other. */
export const OFFICE_X = 14;

const std = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial(o);

export interface Rooms {
  cabinet: THREE.Group;
  office: THREE.Group;
  /** The bed, for the cat. */
  bed: THREE.Vector3;
  /** 0 at night, 1 in the day. */
  day: number;
  /** The real weather past the glass. */
  weather: OfficeSky;
  step(cam: THREE.Vector3): void;
  /** Turns down what lights itself (the sky, the screens): 1 as it is, 0 dark. */
  dim(k: number): void;
}

export function buildRooms(kit: RoomKit, { plaster, boards, now = new Date(), windows }: { plaster: THREE.Texture; boards: THREE.Texture; now?: Date; windows?: OfficeWall | null }): Rooms {
  const { add, rod, black } = kit;
  const sh = shell(kit, { plaster, boards, now, over: DENVER }), { day, view, white, wall, floor, flank } = sh, sky = view("street").sky, chrome = std({ color: 0xb9bcc2, roughness: 0.25, metalness: 0.9 });

  const weather = weatherOn([view("street"), view("courtyard")], day);

  /* ── the greenhouse's corner ── */
  const cabinet = new THREE.Group();
  const LEFT = -1.95, RIGHT = 0.78;
  floor(cabinet, LEFT, RIGHT);
  {
    const back = new THREE.Group();
    back.position.z = BACK;
    cabinet.add(back);
    // The way to the next room, just left of the cabinet, its door standing shut.
    const a = -1.78, b = -0.92, hi = 2.1;
    wall(back, LEFT, RIGHT, [[a, b, 0, hi]]);
    const door = std({ color: 0xcfc8bc, roughness: 0.55 }), panel = std({ color: 0xc4bcaf, roughness: 0.6 });
    add(back, new THREE.BoxGeometry(b - a, hi, 0.04), door, (a + b) / 2, hi / 2, -0.03, false);
    for (const [y, h] of [[0.52, 0.72], [1.46, 0.98]] as const) add(back, new THREE.BoxGeometry(b - a - 0.24, h, 0.012), panel, (a + b) / 2, y, -0.008, false);
    for (const x of [a - 0.035, b + 0.035]) add(back, new THREE.BoxGeometry(0.075, hi + 0.075, 0.03), white, x, (hi + 0.075) / 2, 0.012, false);
    add(back, new THREE.BoxGeometry(b - a + 0.145, 0.075, 0.03), white, (a + b) / 2, hi + 0.0375, 0.012, false);
    rod(back, V(b - 0.09, 1.0, 0), V(b - 0.09, 1.0, 0.05), 0.012, black, false);
    rod(back, V(b - 0.09, 1.0, 0.05), V(b - 0.21, 1.0, 0.05), 0.009, black, false);
  }
  {
    const { s, at } = flank(cabinet, LEFT, -1);
    wall(s, Math.min(at(0), at(9)), Math.max(at(0), at(9)), []);
  }
  {
    // The glazed wall, close by the cabinet: the balcony door first, then the windows, and the balcony past them.
    const { s, at } = flank(cabinet, RIGHT, 1);
    const near = 0.12, wide = 0.92, open = [[near, near + wide, 0, 2.3], [near + wide + 0.16, near + wide + 1.96, 0.42, 2.3], [near + wide + 2.12, near + wide + 3.92, 0.42, 2.3]] as [number, number, number, number][];
    wall(s, 0, 9, open.map(([a, b, lo, hi]) => [at(a), at(b), lo, hi]));
    for (const [a, b, lo, hi] of open) {
      const w = new THREE.Group();
      w.position.set(at((a + b) / 2), 0, -0.03);
      s.add(w);
      glazing(kit, w, b - a, lo, hi, lo > 0 ? [0] : [], lo > 0 ? undefined : 0.36);
      if (lo > 0) add(w, new THREE.BoxGeometry(b - a + 0.06, 0.03, 0.12), white, 0, lo - 0.01, 0.06, false);
    }
    rod(s, V(at(near + wide - 0.1), 1.0, 0.03), V(at(near + wide - 0.1), 1.16, 0.03), 0.011, chrome, false);
    const slab = add(s, new THREE.PlaneGeometry(9, 1.5), std({ color: 0x55565a, roughness: 0.95 }), at(4.5), -0.02, -0.8, false);
    slab.rotation.x = -Math.PI / 2;
    for (const y of [0.12, 1.04]) add(s, new THREE.BoxGeometry(9, 0.035, 0.035), black, at(4.5), y, -1.45, false);
    const bars = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.007, 0.007, 0.92, 6), black, 80), m4 = new THREE.Matrix4();
    for (let i = 0; i < 80; i++) bars.setMatrixAt(i, m4.makeTranslation(at(i * 0.112), 0.58, -1.45));
    s.add(bars);
    // This side is the street's, with the garage straight across. Square to the room and a little nearer than the office's picture.
    add(cabinet, new THREE.PlaneGeometry(22, 9), sky, 7.9, 2.6, BACK - 4, false);
  }
  // A small black bed in front, for whoever comes to look.
  const bed = V(0.14, 0, 0.66);
  {
    const g = new THREE.Group(), plush = std({ color: 0x17171a, roughness: 1 }), pad = std({ color: 0x26262b, roughness: 1 });
    g.position.copy(bed);
    cabinet.add(g);
    add(g, new THREE.CylinderGeometry(0.225, 0.235, 0.045, 40), pad, 0, 0.0225, 0);
    const rim = new THREE.TorusGeometry(0.225, 0.052, 14, 60), p = rim.attributes.position as THREE.BufferAttribute;
    // Lower at the front, and a little lumpy, the way a stuffed rim sits.
    for (let i = 0; i < p.count; i++) { const a = Math.atan2(p.getY(i), p.getX(i)); p.setZ(i, p.getZ(i) * (1 + 0.1 * Math.sin(a * 9)) * (a < -0.9 && a > -2.2 ? 0.62 : 1)); }
    rim.computeVertexNormals();
    add(g, rim, plush, 0, 0.058, 0).rotation.x = -Math.PI / 2;
  }

  /* ── the office ── */
  const office = new THREE.Group();
  office.position.x = OFFICE_X;
  buildOffice(kit, sh, office, windows ?? {});
  buildPrinter(kit, office);
  // Nothing in either room moves by itself, so each is drawn in as few pieces as it has materials.
  fuse(cabinet);
  fuse(office);

  let own: [THREE.MeshBasicMaterial, THREE.Color][] | null = null;
  const lit = () => {
    if (own) return own;
    own = [];
    for (const g of [cabinet, office]) g.traverse((o) => { const m = (o as THREE.Mesh).material; if (m instanceof THREE.MeshBasicMaterial && !own!.some((q) => q[0] === m)) own!.push([m, m.color.clone()]); });
    return own;
  };
  return {
    cabinet, office, bed, day, weather,
    dim(k) {
      for (const [m, c] of lit()) m.color.copy(c).multiplyScalar(k);
    },
    step(cam) {
      sh.step(cam.x);
    },
  };
}

/**
 * The printer, a Bambu Lab P2S (392 by 406 by 478 mm) with its AMS on top: a grey shell round a dark glass door, the
 * screen on its corner, a lit chamber with the bed and the gantry in it, and four spools under a smoked lid.
 */
function buildPrinter(kit: RoomKit, room: THREE.Object3D) {
  const { add, rod } = kit, g = new THREE.Group(), W = 0.392, D = 0.406, H = 0.478, t = 0.026;
  g.position.set(PRINTER.x, BENCH.top, PRINTER.z);
  room.add(g);
  const grey = std({ color: 0x74767a, roughness: 0.5, metalness: 0.35 }), dark = std({ color: 0x0d0e10, roughness: 0.5 }), steel = std({ color: 0xaeb1b7, roughness: 0.25, metalness: 0.9 });
  const smoke = new THREE.MeshPhysicalMaterial({ color: 0x14161a, transparent: true, opacity: 0.36, roughness: 0.06, clearcoat: 1, depthWrite: false, side: THREE.DoubleSide });
  // The shell, open at the front: a rounded frame, two sides, a floor, a roof and a back.
  const f = new THREE.Shape(), R = 0.022, x = W / 2;
  f.moveTo(-x + R, 0).lineTo(x - R, 0).quadraticCurveTo(x, 0, x, R).lineTo(x, H - R).quadraticCurveTo(x, H, x - R, H).lineTo(-x + R, H).quadraticCurveTo(-x, H, -x, H - R).lineTo(-x, R).quadraticCurveTo(-x, 0, -x + R, 0);
  const iw = x - t, top = H - 0.07;
  f.holes.push(new THREE.Path([[-iw, 0.034], [-iw, top], [iw, top], [iw, 0.034]].map(([a, b]) => new THREE.Vector2(a, b))));
  add(g, new THREE.ExtrudeGeometry(f, { depth: D - 0.02, bevelSize: 0.004, bevelThickness: 0.004, bevelSegments: 2, curveSegments: 8 }), grey, 0, 0.004, -D / 2);
  add(g, new THREE.BoxGeometry(iw * 2, top - 0.034, 0.01), dark, 0, (top + 0.034) / 2, -D / 2 + 0.02, false);
  for (const s of [-1, 1]) add(g, new THREE.BoxGeometry(0.004, top - 0.034, D - 0.04), dark, s * (iw - 0.002), (top + 0.034) / 2, 0, false);
  // Inside: the bed on its screws, a print half done, the gantry and the head, and the chamber's light.
  add(g, new THREE.BoxGeometry(0.27, 0.012, 0.27), std({ color: 0xc09a4e, roughness: 0.55, metalness: 0.3 }), 0, 0.17, 0);
  for (const [a, b] of [[-0.14, -0.13], [0.14, -0.13], [0, 0.14]] as const) rod(g, V(a, 0.04, b), V(a, top, b), 0.0045, steel, false);
  const print = std({ color: 0x35b56a, roughness: 0.45 });
  add(g, new THREE.CylinderGeometry(0.034, 0.046, 0.075, 6), print, -0.02, 0.213, 0.03);
  add(g, new THREE.TorusGeometry(0.036, 0.004, 6, 6), print, -0.02, 0.25, 0.03, false).rotation.x = Math.PI / 2;
  for (const z of [-0.01, 0.025]) rod(g, V(-iw, 0.345, z), V(iw, 0.345, z), 0.005, steel, false);
  add(g, new THREE.BoxGeometry(0.075, 0.095, 0.07), std({ color: 0x3a3c41, roughness: 0.5 }), 0.03, 0.34, 0.045, false);
  add(g, new THREE.CylinderGeometry(0.02, 0.02, 0.008, 28), dark, 0.03, 0.352, 0.081, false).rotation.x = Math.PI / 2;
  add(g, new THREE.CylinderGeometry(0.006, 0.0025, 0.02, 12), steel, 0.03, 0.284, 0.045, false);
  add(g, new THREE.BoxGeometry(iw * 1.5, 0.006, 0.008), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.9, 2, 2.2) }), 0, top - 0.008, D / 2 - 0.045, false);
  const lamp = new THREE.PointLight(0xdfe9ff, 0.12, 0.55, 1.6);
  lamp.position.set(0, top - 0.05, 0.1);
  g.add(lamp);
  // The door, its handle, and the screen standing on the left corner.
  const door = add(g, new THREE.PlaneGeometry(iw * 2 + 0.012, top - 0.026), smoke, 0, (top + 0.034) / 2, D / 2 - 0.012, false);
  door.renderOrder = 3;
  add(g, new THREE.BoxGeometry(0.036, 0.012, 0.014), steel, iw - 0.02, top * 0.63, D / 2 - 0.004);
  const face = picture(320, 190, (c, w, h) => {
    c.fillStyle = "#101216"; c.fillRect(0, 0, w, h);
    c.fillStyle = "#1c2026"; for (const [a, b, p, q] of [[34, 14, 124, 74], [34, 98, 124, 78], [170, 14, 136, 162]] as const) { c.beginPath(); c.roundRect(a, b, p, q, 9); c.fill(); }
    c.fillStyle = "#3fd07b"; c.fillRect(48, 66, 78, 7); c.beginPath(); c.moveTo(238, 62); c.lineTo(276, 126); c.lineTo(200, 126); c.fill();
    c.fillStyle = "#dfe6ee"; c.font = "600 26px sans-serif"; c.fillText("64%", 48, 50); c.font = "18px sans-serif"; c.fillText("220 °C", 48, 130); c.fillText("55 °C", 48, 158);
    c.fillStyle = "#59616c"; for (let i = 0; i < 5; i++) { c.beginPath(); c.arc(17, 24 + i * 35, 5, 0, 7); c.fill(); }
  });
  const scr = new THREE.Group();
  scr.position.set(-x + 0.066, H + 0.012, D / 2 + 0.012);
  scr.rotation.x = -0.2;
  g.add(scr);
  add(scr, new THREE.BoxGeometry(0.125, 0.077, 0.011), dark);
  add(scr, new THREE.PlaneGeometry(0.115, 0.067), new THREE.MeshBasicMaterial({ map: face }), 0, 0, 0.0062, false);
  // The AMS: a dark tub, four spools in it, and the smoked lid curved over them.
  const aw = 0.372, ad = 0.28, ah = 0.112, a = new THREE.Group();
  a.position.set(0, H + 0.008, -0.03);
  g.add(a);
  const tub = std({ color: 0x24262a, roughness: 0.45 });
  add(a, new THREE.BoxGeometry(aw, 0.03, ad), tub, 0, 0.015, 0);
  for (const s of [-1, 1]) { add(a, new THREE.BoxGeometry(0.014, ah, ad), tub, s * (aw / 2 - 0.007), ah / 2, 0); const end = add(a, new THREE.CylinderGeometry(ad * 0.42, ad * 0.42, 0.014, 40, 1, false, 0, Math.PI), tub, s * (aw / 2 - 0.007), ah, 0); end.rotation.set(0, 0, Math.PI / 2); }
  add(a, new THREE.BoxGeometry(aw, ah, 0.012), tub, 0, ah / 2, -ad / 2 + 0.006);
  add(a, new THREE.BoxGeometry(aw - 0.02, ah - 0.03, 0.006), smoke, 0, ah / 2 + 0.015, ad / 2 - 0.004, false).renderOrder = 4;
  [0xf0efec, 0x2f5fd0, 0x56b948, 0xe5562c].forEach((c, i) => {
    const sx = -0.128 + i * 0.0855;
    spool(kit, a, sx, 0.122, -0.004, 0.096, 0.062, c, true);
    add(a, new THREE.CylinderGeometry(0.018, 0.026, 0.05, 16), dark, sx, 0.05, ad / 2 - 0.036, false);
  });
  const lid = add(a, new THREE.CylinderGeometry(ad * 0.425, ad * 0.425, aw - 0.028, 48, 1, true, 0, Math.PI), smoke, 0, ah, 0, false);
  lid.rotation.z = Math.PI / 2;
  lid.renderOrder = 4;
  // The filament's white tube, looped from the back of one to the other.
  add(g, new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(0.12, H + 0.1, -0.17), V(0.2, H + 0.12, -0.24), V(0.225, H - 0.06, -0.25), V(0.17, H - 0.12, -0.2)]), 30, 0.003, 6), std({ color: 0xe9ecef, roughness: 0.4 }));
}

/* ── the cat ── */

export interface CatStep {
  x: number;
  z: number;
  heading: number;
  mode: PetMode;
  /** Metres a second. */
  speed: number;
  /** 0 to 1: how far the raised paw is out. */
  paw: number;
  /** 0 to 1: looking up at the plants. */
  up: number;
}
interface Beat { x: number; z: number; mode: PetMode; stay: number; paws?: number; face?: number; up?: number }
const PACE = 0.42;
/**
 * What Myshka does here, round and round: in by the hall, a look at the plants, now and then a paw at one, a nap in his
 * bed, and off again. `t` is seconds since the page opened; `first` puts him in his bed for a page that keeps still.
 */
export function catRounds(bed: { x: number; z: number }): (t: number) => CatStep {
  const beats: Beat[] = [
    { x: -1.5, z: 3.6, mode: "idle", stay: 1.5 },
    { x: -0.72, z: 1.1, mode: "idle", stay: 1.4, face: 2.75, up: 0.6 },
    { x: -0.36, z: 0.5, mode: "sit", stay: 9, face: 2.2, up: 1, paws: 2 },
    { x: bed.x, z: bed.z, mode: "nap", stay: 26, face: -0.7 },
    { x: -0.34, z: 0.86, mode: "groom", stay: 8, face: 0.5 },
    { x: -0.5, z: 0.52, mode: "sit", stay: 7, face: 2.3, up: 1, paws: 1 },
    { x: -0.62, z: 0.95, mode: "sit", stay: 7, face: 0.2 },
    { x: -1.5, z: 3.6, mode: "idle", stay: 16 },
  ];
  const legs = beats.map((b, i) => { const n = beats[(i + 1) % beats.length]!, d = Math.hypot(n.x - b.x, n.z - b.z); return { b, n, d, walk: d / PACE, turn: Math.atan2(n.x - b.x, n.z - b.z) }; });
  const round = legs.reduce((s, l) => s + l.b.stay + l.walk, 0), ease = (v: number) => { const k = clamp(v, 0, 1); return k * k * (3 - 2 * k); };
  const swing = (a: number, b: number, k: number) => a + (((((b - a) % (Math.PI * 2)) + Math.PI * 3) % (Math.PI * 2)) - Math.PI) * k;
  return (t) => {
    let at = ((t % round) + round) % round, i = 0;
    while (at >= legs[i]!.b.stay + legs[i]!.walk && i < legs.length - 1) at -= legs[i]!.b.stay + legs[i++]!.walk;
    const { b, n, walk, turn } = legs[i]!, came = legs[(i + legs.length - 1) % legs.length]!.turn, face = b.face ?? came;
    if (at < b.stay) {
      // He turns to what he came for, and back to the way out at the end.
      const heading = swing(swing(came, face, ease(at / 0.9)), turn, ease((at - b.stay + 0.6) / 0.6)), calm = ease((at - 1) / 0.8) * ease((b.stay - 0.8 - at) / 0.6);
      let paw = 0;
      for (let k = 0; k < (b.paws ?? 0); k++) { const s = at - 3.2 - k * 3; if (s > 0 && s < 1.5) paw = Math.sin((s / 1.5) * Math.PI) * (0.72 + 0.28 * Math.sin(s * 17)); }
      return { x: b.x, z: b.z, heading, mode: b.mode, speed: 0, paw, up: (b.up ?? 0) * calm };
    }
    const k = (at - b.stay) / walk;
    return { x: lerp(b.x, n.x, k), z: lerp(b.z, n.z, k), heading: turn, mode: "walk", speed: PACE, paw: 0, up: 0 };
  };
}
