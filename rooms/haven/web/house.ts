import * as THREE from "three";
import { readyFirst, type ReadyFirst } from "./readyFirst.ts";
import { SIGILS } from "@ceo/engine/sigils/sigils.ts";
import { islandGlowOn, studioGreenOf } from "./fixtures.ts";
import { centreOf, roomAt, type HavenPlan, type Lit, type PlanItem, type PlanRoom, type Seg, type Spot } from "./data.ts";
import { makeNight, type Night, type SkyState } from "./night.ts";
import { makeSurroundings, nearFor, STOREY, type Box2 } from "./surroundings.ts";
import { THREAD_TO, threadPoint, type GaugeId, type Tone } from "./plinth.ts";
import { KEEP_SHAPE, KIND_STYLE, LIGHT, RISE, WALL_WHITE } from "./style.ts";
import { plaster } from "./plaster.ts";
import { gymBeyond, gymRoom, withGym } from "./gymFill.ts";
import { PACKAGE_ROOM, packageBlock, withPackageRoom, type PackageBlock } from "./packageBlock.ts";
import { emittersOf, type EmitterIn } from "./emitters.ts";
import { contactShadows, floorLook, mergeStill, roomLight, shinyOnly, softDisc, surfaces } from "./finish.ts";
export { finishReady } from "./finish.ts";
import { holdPageZoom } from "./pageZoom.ts";
import { disposeMats, GYM_MODELS, GymGeo, gymMats, gymModel } from "./gymKit.ts";
import { CatBrain, navGrid, type CatSignals } from "./catBrain.ts";
import { furnish } from "./furnish.ts";
import type { Light } from "./lights.ts";
import { drawList, RealLights } from "./realLights.ts";
import { dayLevel, glowLevel, moonAt, sunAt, toward } from "@ceo/engine/web/home/daylight.ts";
import { flashAt } from "@ceo/engine/web/home/outside.ts";
import { Falling, outdoors, throughPanes } from "./skyFx.ts";
import { CLEAR, type SkyLook } from "./skyNow.ts";
import { LiveVacuum } from "./vacuumLive.ts";
import type { VacuumRun } from "./vacuumPlace.ts";
import { SURROUND_LABELS, type PlanLight } from "../../../api/_haven/planShape.ts";
import { deviceModel, disposeHomeMats, DOCKED_AT, HOME_MODELS, homeMats, homeModel, robotModel, STUDIO_GREEN, type HomeMats } from "./homeKit.ts";
import { backing } from "./placed.ts";
import { FACES_TABLE, headOf, SEAT_MODELS, seatMats, seatModel, type SeatMats } from "./seatKit.ts";
import type { HouseCat } from "./myshkaHouse.ts";
import { islandRig, type IslandRig } from "./islandKit.ts";
import { clearOfRig, realIsland, rigSpot } from "./islandPlan.ts";
import { registerShotRender } from "@ceo/engine/web/screenshot.ts";
import { wasdPan, type WasdPan } from "@ceo/engine/web/wasdPan.ts";
import { isLite } from "@ceo/engine/web/lite.ts";
import { dprGuard, sceneDpr } from "@ceo/engine/web/phone.ts";

/**
 * The Haven's house in 3D (#616): a generic renderer for whatever floor plan the private store holds. Nikita's round-6
 * pick, a blend of two concepts: the night interior (grey wood, white and black furniture, lamp pools, green LEDs,
 * night windows) seen through frosted-glass walls, where only the rooms with something going on are lit and the quiet
 * ones stay dim. Sigil nanites (the code-and-rune glyphs Ilyr is built from, relay/sigils.ts) hang in the glass of the
 * lit rooms, drift up in their light, rise off the devices that are working and swarm the ones that need Nikita.
 *
 * Starts on a high three-quarter view fitted to the plan (#1076: about 45° up, looking down over the whole home from the
 * hall's side toward the studio, the Gym block at the top), after a quick fly-up from beside the building, one unit up on an upper floor of a courtyard block with a street, a park and a boulevard round it
 * (surroundings.ts, #1007, #1035), on a
 * Denver plain under its sky (night.ts, #665), all in the one scene; drag to orbit, pinch or
 * scroll to zoom, tap a room to fly in (300 ms), and `resetView` comes back to the fitted view. Reduced motion: every move is
 * instant and the frame is still (drawn only when something changes). Loaded lazily, with three from the Lattice's own
 * chunk, and only for a passkey session with a plan.
 *
 * Real light (#974): by day the house is lit by the sun over Denver (daylight.ts), at night by its lights alone. Once
 * the lights are read (setLights), only the placed lights that are really on light the rooms (realLights.ts: a floor
 * lamp's LED line, an under-light's glow, soft light over a ceiling light's area), and the Studio's while Nikita is on the Desk from a desktop;
 * before that, or without the lights' keys, the rooms with something going on glow as they did. The scene keeps one
 * fixed set of point lights whatever is on (a change in their number rebuilds every shader, a visible flash).
 */

export interface ClearBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface HouseOpts {
  /** The house is about to draw its first frame: the loader may go. */
  onReady?: () => void;
  reduce: boolean;
  onPick: (room: string | null) => void;
  onHover?: (room: string | null) => void;
  /** The camera has left the default view (a drag or a zoom), or come back to it. */
  onAway?: (away: boolean) => void;
  /** A device's marker was tapped (the Nest's opens the climate control, #671). */
  onSpot?: (spot: Spot) => void;
  /** The plant cabinet or the plants on the Studio's desk were tapped (#1352). */
  onPlants?: (at: "cabinet" | "office") => void;
  /** The kitchen island was tapped (#1367). */
  onIsland?: () => void;
  /** Play the opening fly-up (#1076): once per open of the Haven, the page decides; never under reduced motion. */
  intro?: boolean;
  /** Pixels at the top of the house's box to keep clear on a narrow screen (the page's heading sits there). */
  clearTop?: () => number;
  /** The panels (px, in the house's own frame) the fitted view keeps the rooms out of: the lights and the console (#680). */
  keepClear?: () => ClearBox[];
  /** Pixels at the foot of the house's box to keep clear: the room bar stands there. */
  clearFoot?: () => number;
  /** Where the line to a control's thing starts (px, in the house's own frame): the edge of the card pointing at it. */
  pointFrom?: () => [number, number] | null;
  /** The small pictures on the control cards, by what each shows: `light:<id>` or `room:<id>`. The house paints them. */
  pictures?: ReadonlyMap<string, HTMLCanvasElement>;
}

/**
 * The line from a control to its thing (Nikita, 2026-12-23: only "when you click on something or you hover over
 * something"): what it lands on, its lamp's tone, and how busy its nanites are (0 to 1).
 */
export interface ThreadState {
  id: GaugeId | `light:${string}`;
  tone: Tone;
  level: number;
  /** Its own colour ("r,g,b"): the climate's heat or cool (#718), a lamp's own light. */
  rgb?: string;
}

export interface RoomFacts {
  /** The room's short line under its name: "vacuum running", "3 to get". */
  fact?: string;
}

const U = 100; // plan units per world unit
/** The point lights the house has, whatever is on (#974: a fixed count; a change rebuilds every shader). */
const LAMPS = 8;
const DAY_SKY = new THREE.Color(0xe6eefa);
const DAY_GROUND = new THREE.Color(0x4a4540);
const MOON = 0x9fb2ff;
const SUN = new THREE.Color(0xfff1dc);
const MOON_AT = new THREE.Vector3(-4, 9, 3).normalize();
/** What the windows show: the night's deep blue, the day's sky. */
const PANE_NIGHT = 0x24335a;
const PANE_DAY = new THREE.Color(0x8fb0dc), PANE_GREY = new THREE.Color(0x9aa3b0), PANE_WARM = new THREE.Color(0xd9966a);
const RUG = 0.007; // how thick a rug or a mat lies
const FOG_NIGHT = new THREE.Color().setRGB(0.05, 0.052, 0.066), FOG_DAY = new THREE.Color().setRGB(0.42, 0.44, 0.47);
const SUN_LOW = new THREE.Color(0xffa766);
const GREY_SKY = new THREE.Color(0xc3cad6);
/**
 * Heights in the house are inches, a hundredth of a unit each, and the whole house (`world`) is stretched upward by RISE
 * so they stand true to the floor plan (2026-12-23; until then everything stood at 57% of its real height). WH is the
 * 12 ft walls inside the house, WALL_TOP the same out in the scene, where the camera, the sky and the lamps are.
 */
export const WH = 1.44;
export const WALL_TOP = WH * RISE;
/** The neighbours' roofs stop short of the home's walls, so they never hide the rooms along that side. */
const ROOFS = WH * 0.55;
const SILL = WH * 0.25, WIN_TOP = WH * 0.92; // windows run from a 3 ft sill to a foot below the wall top, never past it
/** Where a window's top light starts, over the bar across it. A balcony door ends at the same height. */
const TOP_LIGHT = (sill: number) => WIN_TOP - (WIN_TOP - sill) * 0.28;
const T = 0.06; // wall thickness
const FLY_MS = 300;
/** How high a lit room's lamp hangs: under the ceiling, but low enough to still pool on the floor. */
const LAMP_AT = WALL_TOP * 0.7;
const GLYPHS = SIGILS.slice(0, 64);

/** The orbit: target (tx, tz, and `ly` above the floor, 0 unless a view looks up), turn, tilt from straight down, distance. */
export type Cam = { tx: number; tz: number; th: number; ph: number; r: number; ly?: number };

/**
 * The standard view (#1076, Nikita's pick): a high three-quarter view, the camera on the hall's side of the home looking
 * across it toward the studio, the Gym block at the top of the frame, about 45° above the floor. "Reset view" comes back
 * here too.
 */
export const HOME_TH = -0.82;
export const HOME_PH = 0.8;
/**
 * The opening fly-up (#1076): a short hold on the street view (long enough for the room loader's cover to fade off it),
 * then a quick ease-out rise into the standard view.
 */
export const RISE_HOLD_MS = 550;
export const RISE_MS = 1900;
/** How long the house keeps drawing once a room's page opens over it: its flight in, and the page's own fade. */
const STILL_MS = 700;

/**
 * Where the fly-up starts (#1076): low beside the building, a little round from the standard view's turn, nearly level,
 * looking along the street face of the block across to the home, so the rise reads as coming up from the street.
 */
export function riseFrom(home: Cam): Cam {
  return { ...home, th: home.th - 0.12, ph: 1.37, r: home.r * 0.82, ly: 0 };
}
const FOV = 30;
type V3 = [number, number, number];

/**
 * Fit a box (the plan's rooms, floor to wall tops, in world units round the orbit target) into a W×H frame at a given
 * orbit angle: the camera distance that makes its projection fill the inner box (the frame less its margins, in px),
 * and the view offset (px) that centres the projection there. Perspective makes the near end bigger, so the box's
 * picture is off-centre round the target; the offset puts it back without moving the orbit's pivot.
 */
export function fitView(box: { x0: number; x1: number; z0: number; z1: number; h: number; corners?: [number, number][] }, th: number, ph: number, W: number, H: number, m: { l: number; r: number; t: number; b: number }) {
  const tan = Math.tan((FOV * Math.PI) / 360);
  const d: V3 = [Math.sin(ph) * Math.sin(th), Math.cos(ph), Math.sin(ph) * Math.cos(th)];
  const f: V3 = [-d[0], -d[1], -d[2]];
  // right = f × (0,1,0), up = right × f
  const rl = Math.hypot(f[2], f[0]) || 1;
  const rt: V3 = [-f[2] / rl, 0, f[0] / rl];
  const up: V3 = [rt[1] * f[2] - rt[2] * f[1], rt[2] * f[0] - rt[0] * f[2], rt[0] * f[1] - rt[1] * f[0]];
  const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const pts: V3[] = [];
  // The rooms' own corners when given (an L-shaped or split plan leaves its bounding box's corners empty), else the box's.
  const flat: [number, number][] = box.corners?.length ? box.corners : [[box.x0, box.z0], [box.x0, box.z1], [box.x1, box.z0], [box.x1, box.z1]];
  for (const [x, z] of flat) for (const y of [0, box.h]) pts.push([x, y, z]);
  const project = (r: number) => {
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const p of pts) {
      const q: V3 = [p[0] - d[0] * r, p[1] - d[1] * r, p[2] - d[2] * r];
      const k = (H / 2) / (dot(q, f) * tan);
      const X = dot(q, rt) * k, Y = dot(q, up) * k;
      x0 = Math.min(x0, X);
      x1 = Math.max(x1, X);
      y0 = Math.min(y0, Y);
      y1 = Math.max(y1, Y);
    }
    return { x0, x1, y0, y1 };
  };
  const aw = Math.max(40, W - m.l - m.r), ah = Math.max(40, H - m.t - m.b);
  const reach = Math.hypot(box.x1 - box.x0, box.z1 - box.z0, box.h);
  let lo = reach * 0.55, hi = reach * 40;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2, b = project(mid);
    if (b.x1 - b.x0 <= aw && b.y1 - b.y0 <= ah) hi = mid;
    else lo = mid;
  }
  const b = project(hi);
  const icx = m.l + aw / 2, icy = m.t + ah / 2;
  return { r: hi, pan: [W / 2 + (b.x0 + b.x1) / 2 - icx, H / 2 - (b.y0 + b.y1) / 2 - icy] as [number, number] };
}

/** The doorway between the kitchen and the utility closet (the laundry's machines stand in it): along x or not, its line, its two ends, and which way the closet lies. */
export function utilityDoorway(plan: HavenPlan): { hz: boolean; line: number; span: [number, number]; into: 1 | -1 } | null {
  const room = plan.rooms.find((r) => r.id === "laundry"), kitchen = plan.rooms.find((r) => r.id === "kitchen");
  if (!room || !kitchen) return null;
  for (const [x0, y0, x1, y1] of plan.doors) {
    const hz = y0 === y1, line = hz ? y0 : x0, span: [number, number] = hz ? [Math.min(x0, x1), Math.max(x0, x1)] : [Math.min(y0, y1), Math.max(y0, y1)];
    const mid = (span[0] + span[1]) / 2;
    const has = (r: HavenPlan["rooms"][number], d: number): boolean => r.parts.some(([x, y, w, h]) => (hz ? mid > x && mid < x + w && line + d > y && line + d < y + h : mid > y && mid < y + h && line + d > x && line + d < x + w));
    for (const into of [1, -1] as const) if (has(room, into * 4) && has(kitchen, -into * 4)) return { hz, line, span, into };
  }
  return null;
}

/** The walls: every room part's edges, merged where they run together, with the doors and balcony doors cut out. Generic. */
/** Storeys of the building under the home (#1035): it is up on an upper floor, the ground and the street well below. */
export const STOREYS_BELOW = 5;

/**
 * The front door (#1035): a door with a room of the home on one side and nothing of the home on the other, a hall's
 * first; with the way out from it, a unit step in plan (and world) axes. Null when the plan has none.
 */
/**
 * Which side the courtyard is on (#1040, #1044): the side its living room's balcony door faces (the balcony looks onto
 * the courtyard), the long street across the home from it. East when there is no balcony to go by.
 */
export function courtyardEast(plan: HavenPlan, x0: number, x1: number): boolean {
  const living = plan.rooms.find((r) => !r.detached && /\bliving\b/i.test(r.name));
  const own = (s: Seg) => !living || living.parts.some(([px, py, w, h]) => s[0] >= px - 6 && s[0] <= px + w + 6 && s[1] >= py - 6 && s[1] <= py + h + 6);
  const xs = plan.balconies.filter((s) => s[0] === s[2] && own(s)).map((s) => s[0]);
  if (!xs.length) return true;
  const mid = (x0 + x1) / 2;
  // A balcony on the east half puts the courtyard east, the street west.
  return xs.reduce((a, b) => a + b, 0) / xs.length > mid;
}

/** The stored plan as it is drawn: furnished, its openings cut, the island at its real size. The Hall page lays the same one out. */
export const dressed = (plan: HavenPlan): HavenPlan => clearOfRig(realIsland(furnish(plan), wallsOf), wallsOf);

export function frontDoor(plan: HavenPlan): { seg: Seg; out: [number, number] } | null {
  const home = plan.rooms.filter((r) => !r.detached);
  const roomAt = (x: number, y: number) => home.find((r) => r.parts.some(([px, py, w, h]) => x > px && x < px + w && y > py && y < py + h));
  const found: { seg: Seg; out: [number, number]; hall: boolean }[] = [];
  for (const d of plan.doors) {
    const hz = d[1] === d[3];
    if (!hz && d[0] !== d[2]) continue;
    const mx = (d[0] + d[2]) / 2, my = (d[1] + d[3]) / 2;
    for (const k of [-1, 1]) {
      const out: [number, number] = hz ? [0, k] : [k, 0];
      const inner = roomAt(mx - out[0] * 12, my - out[1] * 12);
      if (inner && !roomAt(mx + out[0] * 12, my + out[1] * 12)) found.push({ seg: d, out, hall: /\b(hall|hallway|entry|foyer|corridor)\b/i.test(inner.name) });
    }
  }
  const pick = found.find((f) => f.hall) ?? found[0];
  return pick ? { seg: pick.seg, out: pick.out } : null;
}

export function wallsOf(plan: HavenPlan): Seg[] {
  const H = new Map<number, [number, number][]>(), V = new Map<number, [number, number][]>();
  const add = (m: Map<number, [number, number][]>, k: number, a: number, b: number) => {
    const l = m.get(k) ?? [];
    l.push([Math.min(a, b), Math.max(a, b)]);
    m.set(k, l);
  };
  for (const r of plan.rooms)
    for (const [x, y, w, h] of r.parts) {
      add(H, y, x, x + w);
      add(H, y + h, x, x + w);
      add(V, x, y, y + h);
      add(V, x + w, y, y + h);
    }
  const merge = (l: [number, number][]) => {
    l.sort((a, b) => a[0] - b[0]);
    const o: [number, number][] = [];
    for (const s of l) {
      const last = o[o.length - 1];
      if (last && s[0] <= last[1]) last[1] = Math.max(last[1], s[1]);
      else o.push([s[0], s[1]]);
    }
    return o;
  };
  const cut = (l: [number, number][], d: [number, number]) => {
    const o: [number, number][] = [];
    for (const s of l) {
      if (d[1] <= s[0] || d[0] >= s[1]) o.push(s);
      else {
        if (d[0] > s[0]) o.push([s[0], d[0]]);
        if (d[1] < s[1]) o.push([d[1], s[1]]);
      }
    }
    return o;
  };
  const out: Seg[] = [];
  for (const [y, l0] of H) {
    let l = merge(l0);
    for (const d of plan.doors) if (d[1] === y && d[3] === y) l = cut(l, [Math.min(d[0], d[2]), Math.max(d[0], d[2])]);
    for (const s of l) if (s[1] - s[0] > 1) out.push([s[0], y, s[1], y]);
  }
  for (const [x, l0] of V) {
    let l = merge(l0);
    for (const d of plan.doors) if (d[0] === x && d[2] === x) l = cut(l, [Math.min(d[1], d[3]), Math.max(d[1], d[3])]);
    for (const s of l) if (s[1] - s[0] > 1) out.push([x, s[0], x, s[1]]);
  }
  return out;
}

/**
 * Where the kitchen is looked at from (#747): the camera's turn that puts it on the side of the main bedroom, so the
 * room-focus view reads like walking out of the bedroom toward the hall and the kitchen. Null for any other room, or
 * when the plan has no bedroom.
 */
export function kitchenFrom(plan: HavenPlan, room: PlanRoom): number | null {
  if (room.tab !== "kitchen" && !/\bkitchen\b/i.test(room.name)) return null;
  const beds = plan.rooms.filter((r) => !r.detached && /\b(master|bed)/i.test(r.name) && !/\bbath/i.test(r.name));
  if (!beds.length) return null;
  const [kx, ky] = centreOf(room);
  const bed = beds.find((r) => /\bmaster|primary/i.test(r.name)) ?? beds.reduce((a, b) => (Math.hypot(...sub(centreOf(b), [kx, ky])) < Math.hypot(...sub(centreOf(a), [kx, ky])) ? b : a));
  const [bx, by] = centreOf(bed);
  // The camera sits at the target plus (sin th, cos th) in world x and z, which run with the plan's x and y.
  return Math.atan2(bx - kx, by - ky);
}
/** Where a seat at (x, y) looks: the nearest point of the nearest piece, or its middle (`middle`); pushed in under one, straight in. */
export function nearestOn(items: readonly PlanItem[], x: number, y: number, middle = false): [number, number] | null {
  let best: [number, number] | null = null, d = 220;
  for (const t of items) {
    const [x0, y0] = t.round ? [t.x - t.w / 2, t.y - t.w / 2] : [t.x, t.y], h = t.round ? t.w : t.h;
    const px = Math.max(x0, Math.min(x0 + t.w, x)), py = Math.max(y0, Math.min(y0 + h, y)), away = Math.hypot(px - x, py - y);
    if (away >= d) continue;
    d = away;
    if (middle) best = [x0 + t.w / 2, y0 + h / 2];
    else if (away >= 1) best = [px, py];
    else {
      const l = x - x0, r = x0 + t.w - x, u = y - y0, b = y0 + h - y, m = Math.min(l, r, u, b);
      best = m === u ? [x, y + 1] : m === b ? [x, y - 1] : m === l ? [x + 1, y] : [x - 1, y];
    }
  }
  return best;
}

const sub = (a: [number, number], b: [number, number]): [number, number] => [a[0] - b[0], a[1] - b[1]];

/** The glyph atlas: each sigil drawn once, white, into an 8 x 8 grid. Redrawn when the arcane fonts arrive. */
function drawAtlas(c: HTMLCanvasElement) {
  const x = c.getContext("2d");
  if (!x) return;
  const cs = c.width / 8;
  x.clearRect(0, 0, c.width, c.height);
  x.textAlign = "center";
  x.textBaseline = "middle";
  x.fillStyle = "#fff";
  GLYPHS.forEach((g, i) => {
    const cx = (i % 8) * cs + cs / 2, cy = Math.floor(i / 8) * cs + cs / 2;
    const code = /[\x20-\x7e]/.test(g) || g === "λ" || g === "∴";
    x.font = code ? `600 ${g.length > 1 ? cs * 0.44 : cs * 0.58}px "Geist Mono Variable", ui-monospace, monospace` : `400 ${cs * 0.64}px "Noto Sans Symbols", "Noto Sans Symbols 2", "Noto Sans Runic", serif`;
    x.shadowColor = "rgba(255,255,255,.55)";
    x.shadowBlur = cs * 0.08;
    x.fillText(g, cx, cy + 2);
    x.shadowBlur = 0;
    x.fillText(g, cx, cy + 2);
  });
}

const NV = `attribute float aSize; attribute float aGlyph; attribute vec4 aCol; uniform float uScale; varying float vG; varying vec4 vC;
void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = aSize * uScale / max(.1, -mv.z); vG = aGlyph; vC = aCol; }`;
const NF = `uniform sampler2D uAtlas; varying float vG; varying vec4 vC;
void main(){ vec2 pc = gl_PointCoord; float g = floor(vG + .5); vec2 cell = vec2(mod(g, 8.), floor(g / 8.));
 vec2 uv = vec2((cell.x + pc.x) / 8., 1. - (cell.y + pc.y) / 8.); float a = texture2D(uAtlas, uv).a;
 float d = length(pc - .5); a = max(a, .22 * smoothstep(.5, .0, d)); if (a * vC.a < .004) discard; gl_FragColor = vec4(vC.rgb, a * vC.a); }`;

/** A particle's job this frame: dust in a lit room's light, a mote in its glass, a stream off a working device, a swarm round one that needs Nikita, a trickle along the path, or the faint field over the whole house. */
type Role = { k: "dust"; room: PlanRoom; level: number } | { k: "wall"; seg: Seg; needs: boolean } | { k: "rise"; x: number; y: number; lift: number; spread: number } | { k: "swarm"; x: number; y: number; spread: number } | { k: "path" } | { k: "field" };

const fract = (v: number) => v - Math.floor(v);
const ease = (x: number) => 1 - Math.pow(1 - x, 3);

export class House {
  private renderer: THREE.WebGLRenderer;
  private camera = new THREE.PerspectiveCamera(FOV, 1, 0.05, 2600);
  private scene = new THREE.Scene();
  private world = new THREE.Group();
  private cam: Cam = { tx: 0, tz: 0, th: 0, ph: 0.3, r: 12 };
  private home: Cam = { tx: 0, tz: 0, th: 0, ph: 0.3, r: 12 };
  private fitR = 12;
  private pan: [number, number] = [0, 0];
  private away = false;
  private night: Night | null = null;
  /** The courtyard block, the street and the rest round the home (#1007, surroundings.ts). */
  private around: ReturnType<typeof makeSurroundings> | null = null;
  private tween: { from: Cam; to: Cam; t0: number; ms: number; intro?: boolean } | null = null;
  private W = 1;
  private H = 1;
  private raf = 0;
  private guard: { frame: (now: number) => void };
  private dirty = true;
  private odd = false;
  /** The shaders are in: nothing is drawn before. */
  private ready = false;
  /**
   * On screen, as the IntersectionObserver last said. False until its first report (#1173): a first frame drawn out of
   * sight links every program at once on the main thread, seconds of a frozen page on a desktop GPU.
   */
  private visible = false;
  /** Behind a room's page: when the house stops, once its flight has landed (`setBackdrop`). */
  private stillAt = 0;
  private atlasPainted = false;
  private backdrop = false;
  private focusId: string | null = null;
  private hover: string | null = null;
  private lastUser = -1e9;
  private t0 = performance.now();
  private last = performance.now();
  private disposers: (() => void)[] = [];
  private lights: THREE.PointLight[] = [];
  /** The real lights (#974), drawn once they are read; null until then (the rooms' activity glow stands in). */
  private real: RealLights | null = null;
  private realOn = false;
  private hemi!: THREE.HemisphereLight;
  /** On a phone, the few materials that mirror the room; on a desktop the whole scene does (`scene.environment`). */
  private shiny: THREE.MeshStandardMaterial[] = [];
  /** The one light from the sky: the moon by night, swinging to the sun by day. It casts the house's shadows. */
  private sky!: THREE.DirectionalLight;
  private sunAtNow = new THREE.Vector3(0, 10, 0);
  private skyDir = new THREE.Vector3();
  private middle = new THREE.Vector3();
  /** Everything that never moves, gathered here while the house is built, then joined (finish.ts). */
  private still = new THREE.Group();
  private paneMat: THREE.MeshBasicMaterial | null = null;
  private glintMat: THREE.MeshBasicMaterial | null = null;
  /** A soft round patch, white fading out: the lamps' pools and the cat's shadow. */
  private softTex: THREE.Texture | null = null;
  private catShade: THREE.Mesh | null = null;
  /** Daylight now (eased) and wanted, 0 night to 1 day, and when the sun was last looked up. */
  private dayNow = -1;
  private dayWant = 0;
  private dayAt = -1e9;
  /** The weather (#1358): what was last read, and what is drawn, easing toward it. */
  private skyWant: SkyLook = CLEAR;
  private skyNow: SkyLook = CLEAR;
  private skyPlace = "";
  private skySeen = false;
  private skyState: { -readonly [K in keyof SkyState]: SkyState[K] } = { sun: [0, -1, 0], moon: [0, -1, 0], glow: 0, cloud: 0, fog: 0, flash: 0, blown: [0, 0] };
  private falling: Falling | null = null;
  private out: ReturnType<typeof outdoors> | null = null;
  private paneWeather: ReturnType<typeof throughPanes> | null = null;
  private tint = new THREE.Color();
  /** The robot vacuum, where it really is (#1358). */
  private vac: LiveVacuum | null = null;
  /** Placing a light (#974): the next tap on the floor is its spot. */
  private placing: { name: string; onPlace: (x: number, y: number) => void } | null = null;
  /** The drawn plan's offset from the stored one (the Gym moved out back shifts the home, gymFill.ts gymBeyond). */
  private shift: [number, number] = [0, 0];
  /** On a desktop, not a phone: the Studio's light is taken as on (#974). */
  private desk = false;
  /** The full finish: relief, reflections on everything, finer shadows. A computer, unless it is on the light version (lite.ts). */
  private rich: boolean;
  private gymLight: THREE.PointLight | null = null;
  private pools: THREE.Mesh[] = [];
  private poolMat: THREE.MeshBasicMaterial[] = [];
  private lit: Record<string, Lit> = {};
  private litNow = new Map<string, number>();
  private labels: { el: HTMLElement; p: THREE.Vector3; room?: string; spot?: Spot; street?: boolean }[] = [];
  private atlasCanvas = document.createElement("canvas");
  private atlas: THREE.CanvasTexture;
  private pts!: THREE.Points;
  private nMat!: THREE.ShaderMaterial;
  private N: number;
  private roles: Role[] = [];
  private seeds: Float32Array;
  private pos!: Float32Array;
  private col!: Float32Array;
  private glyph!: Float32Array;
  private size!: Float32Array;
  private pathLen = 0;
  private walls: Seg[];
  /** The line from a control to its device (#680): a 2D layer over the scene. */
  private thr = document.createElement("canvas");
  private thrCtx: CanvasRenderingContext2D | null = null;
  private thread: ThreadState | null = null;
  private threadDrawn = false;
  private ends = new Map<GaugeId, THREE.Vector3>();
  /** Where each light stands, for its line and its picture. */
  private lightEnds = new Map<string, THREE.Vector3>();
  /** The control cards' pictures waiting to be taken, one a frame. */
  private shots: string[] = [];
  private shotAt = 0;
  private looks!: ReadyFirst;
  /** The panels' columns either side (px), for the names outside. */
  private columns: [number, number][] = [];
  private shotTimer = 0;
  private shotDay = -1;
  private dot: HTMLCanvasElement | null = null;
  private tints = new Map<string, HTMLCanvasElement>();
  /** Myshka (#729): where he's going (catBrain.ts), and his body once its model is in (myshkaHouse.ts, lazy). */
  private catBrain: CatBrain | null = null;
  private cat: HouseCat | null = null;
  private gone = false;
  /** WASD to look around (#776): a pan over the plan, Q/E to turn. */
  private wasd!: WasdPan;

  constructor(
    private host: HTMLElement,
    private labelHost: HTMLElement,
    private plan: HavenPlan,
    private opts: HouseOpts,
  ) {
    // The Gym drawn filled out (#718): whatever of the kit the plan doesn't place, placed in its free floor.
    // Drawn beyond the home (#729), at the top of the default view, not in front of it.
    // The main rooms dressed from their own walls (#747, furnish.ts), before the Gym is moved out back.
    this.plan = withPackageRoom(withGym(gymBeyond(dressed(plan))));
    const main = plan.rooms.find((r) => !r.detached), drawn = main && this.plan.rooms.find((r) => r.id === main.id);
    if (main && drawn) this.shift = [main.parts[0]![0] - drawn.parts[0]![0], main.parts[0]![1] - drawn.parts[0]![1]];
    const phone = Math.min(window.innerWidth, window.innerHeight) < 600;
    this.desk = !phone && !(typeof window.matchMedia === "function" && window.matchMedia("(pointer: coarse)").matches);
    this.rich = this.desk && !isLite();
    this.N = phone ? 700 : 1400;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
    // At most 2x on a phone, stepped down while frames run slow (the engine's sceneDpr and dprGuard, #1070), 1.75x on
    // a small landscape screen, 2x on a desktop.
    this.renderer.setPixelRatio(sceneDpr(phone ? 1.75 : 2));
    this.guard = dprGuard((d) => {
      this.renderer.setPixelRatio(d);
      this.thr.width = Math.round(this.W * d);
      this.thr.height = Math.round(this.H * d);
      this.dirty = true;
    }, phone ? 1.75 : 2, undefined, true);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.domElement.className = "hv-gl";
    host.appendChild(this.renderer.domElement);
    // A picture of the page for Skippy (#1027, look_at_screen): drawn right before it is read, even when the house is idle.
    this.disposers.push(registerShotRender(this.renderer.domElement, () => (this.paintAtlas(), this.renderer.render(this.scene, this.camera))));
    this.thr.className = "hv-thr";
    this.thr.setAttribute("aria-hidden", "true");
    host.appendChild(this.thr);
    this.thrCtx = this.thr.getContext("2d");
    for (const [id, to] of Object.entries(THREAD_TO) as [GaugeId, (typeof THREAD_TO)[GaugeId]][]) {
      const p = threadPoint(this.plan, to);
      if (p) this.ends.set(id, new THREE.Vector3(this.wx(p[0]), (p[2] / U) * RISE, this.wz(p[1])));
    }
    this.world.scale.y = RISE;
    this.scene.add(this.world);
    this.atlasCanvas.width = this.atlasCanvas.height = 1024;
    // Painted just before it is first needed (paintAtlas), not here: a 1024px canvas of glyphs is a tenth of a second
    // of drawing, kept out of the build's own task (#1173).
    this.atlas = new THREE.CanvasTexture(this.atlasCanvas);
    this.atlas.minFilter = THREE.LinearMipmapLinearFilter;
    this.atlas.anisotropy = 4;
    // The arcane fonts come with the sigils kit; draw the atlas again once they are in.
    if (document.fonts?.load) {
      void Promise.all(['400 64px "Noto Sans Runic"', '400 64px "Noto Sans Symbols"', '400 64px "Noto Sans Symbols 2"', '600 60px "Geist Mono Variable"'].map((f) => document.fonts.load(f, "ᚠ☿🜁⊕{").catch(() => [])))
        .then(() => {
          if (!this.atlasPainted || this.gone) return;
          drawAtlas(this.atlasCanvas);
          this.atlas.needsUpdate = true;
          this.dirty = true;
        })
        .catch(() => undefined);
    }
    this.seeds = new Float32Array(this.N * 6);
    let s = 7;
    for (let i = 0; i < this.seeds.length; i++) {
      s = (s * 16807) % 2147483647;
      this.seeds[i] = s / 2147483647;
    }
    this.walls = wallsOf(this.plan);
    this.wasd = wasdPan({ el: host, reduce: opts.reduce, enabled: () => !this.backdrop, bounds: () => ({ kind: "box", x0: this.wx(0), x1: this.wx(this.plan.w), z0: this.wz(0), z1: this.wz(this.plan.h) }), origin: () => [this.cam.tx, this.cam.tz], forward: () => [-Math.sin(this.cam.th), -Math.cos(this.cam.th)], rotate: (d) => (this.stopIntro(), (this.tween = null), (this.cam.th += d), (this.lastUser = performance.now())) });
    this.disposers.push(() => this.wasd.dispose());
    this.build();
    this.startCat();
    this.bind();
    this.resize();
    this.cam = { ...this.home };
    // The opening fly-up (#1076): the camera starts low beside the building and rises quickly into the standard view.
    // Once per open of the Haven (the page says when, `intro`); reduced motion starts on the standard view. Any drag,
    // pinch, scroll, tap or key hands the camera straight over (stopIntro).
    if (!opts.reduce && opts.intro) {
      this.cam = riseFrom(this.home);
      this.tween = { from: { ...this.cam }, to: this.home, t0: -1, ms: RISE_MS, intro: true };
    }
    this.apply();
    const ro = new ResizeObserver(() => this.resize());
    ro.observe(host);
    this.disposers.push(() => ro.disconnect());
    const io = new IntersectionObserver((es) => {
      this.visible = es.some((e) => e.isIntersecting);
      this.run();
    });
    io.observe(host);
    this.disposers.push(() => io.disconnect());
    // Drawn once all that shows is ready, or after four seconds with what is ready by then; the rest joins as it comes.
    this.looks = readyFirst(this.renderer, this.scene, () => {
      this.renderer.shadowMap.needsUpdate = true;
      this.dirty = true;
      this.run();
    }, [this.around?.group, this.night?.group].filter((g) => !!g));
    void this.looks.first(this.camera).then(() => {
      if (this.gone) return;
      this.ready = true;
      this.opts.onReady?.();
      this.run();
    });
  }

  /** The nanites' glyph atlas, painted once, before the first draw that samples it. */
  private paintAtlas() {
    if (this.atlasPainted) return;
    this.atlasPainted = true;
    drawAtlas(this.atlasCanvas);
    this.atlas.needsUpdate = true;
  }

  /* ── plan to world ── */
  private wx = (x: number) => (x - this.plan.w / 2) / U;
  private wz = (y: number) => (y - this.plan.h / 2) / U;

  private build() {
    // Night: a dim cool sky and a low moon, so quiet rooms stay legible but dark. By day (#974) the sky brightens and
    // the sun comes up; both lights are always there, only their strength changes (no shader rebuild at dusk).
    this.hemi = new THREE.HemisphereLight(0x8890b0, 0x0a0a0c, 0.55);
    this.scene.add(this.hemi);
    this.sky = new THREE.DirectionalLight(MOON, 0.35);
    this.scene.add(this.sky, this.sky.target);
    this.shadows();
    const env = roomLight(this.renderer);
    if (this.rich) this.scene.environment = env.texture;
    this.disposers.push(() => env.dispose());
    // A few lamps, moved to whichever rooms (or real lights) are lit: a fixed count, so no shader rebuilds.
    for (let i = 0; i < LAMPS; i++) {
      const l = new THREE.PointLight(LIGHT.lamp, 0, 4.2, 1.6);
      l.position.set(0, LAMP_AT, 0);
      this.scene.add(l);
      this.lights.push(l);
    }
    this.world.add(this.floor());
    // The block round the home first (surroundings.ts), then the Denver night round that: the plain, the city's lights
    // (none on the block's own streets and roofs, where they'd sit on its surfaces and flicker, #1020), the range, the sky.
    const b = this.roomBounds();
    const around = this.surroundings();
    const rooms = { x0: this.wx(b[0]), x1: this.wx(b[2]), z0: this.wz(b[1]), z1: this.wz(b[3]) };
    this.night = makeNight({
      centre: [this.wx((b[0] + b[2]) / 2), this.wz((b[1] + b[3]) / 2)],
      keep: around ? { x0: Math.min(rooms.x0, around.x0), x1: Math.max(rooms.x1, around.x1), z0: Math.min(rooms.z0, around.z0), z1: Math.max(rooms.z1, around.z1) } : rooms,
      west: Math.atan2(-Math.sin(HOME_TH), -Math.cos(HOME_TH)),
      phone: Math.min(window.innerWidth, window.innerHeight) < 600,
    });
    // The plain and its lights down at the street, under the upper floor the home is on (#1035).
    this.night.group.position.y = -STOREYS_BELOW * STOREY * RISE;
    this.scene.add(this.night.group);
    // The weather round the home, never over its own rooms (#1358).
    if (this.around) this.out = outdoors(this.around.group, [(rooms.x0 + rooms.x1) / 2, (rooms.z0 + rooms.z1) / 2]);
    const box = (parts: readonly (readonly [number, number, number, number])[]): Box2 => ({ x0: this.wx(Math.min(...parts.map((p) => p[0]))), z0: this.wz(Math.min(...parts.map((p) => p[1]))), x1: this.wx(Math.max(...parts.map((p) => p[0] + p[2]))), z1: this.wz(Math.max(...parts.map((p) => p[1] + p[3]))) });
    const home = this.plan.rooms.filter((r) => !r.detached).flatMap((r) => r.parts);
    const inside = [...(home.length ? [box(home)] : []), ...this.plan.rooms.filter((r) => r.detached).map((r) => box(r.parts))];
    this.falling = new Falling([(rooms.x0 + rooms.x1) / 2, (rooms.z0 + rooms.z1) / 2], -STOREYS_BELOW * STOREY * RISE, inside, Math.min(window.innerWidth, window.innerHeight) < 600);
    this.scene.add(this.falling.mesh);
    // Frosted glass walls with bright top edges.
    const boxes = (segs: Seg[], h: number, t: number, y0: number) =>
      segs.map((s) => {
        const hz = s[1] === s[3];
        const L = (hz ? Math.abs(s[2] - s[0]) : Math.abs(s[3] - s[1])) / U + t;
        return { x: this.wx((s[0] + s[2]) / 2), y: y0 + h / 2, z: this.wz((s[1] + s[3]) / 2), sx: hz ? L : t, sy: h, sz: hz ? t : L };
      });
    // White on the room side of the outside walls (plaster.ts).
    const paint = new THREE.MeshLambertMaterial({ color: WALL_WHITE });
    const tall = this.plan.tall ?? [];
    const faces = plaster(this.plan, this.walls, { wall: WH, top: WIN_TOP, sill: (w) => ((this.plan.balconies ?? []).includes(w) ? 0 : tall.some((t) => t.every((v, i) => v === w[i])) ? WH * 0.04 : SILL) });
    const white = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), paint, Math.max(1, faces.length));
    const o = new THREE.Object3D();
    faces.forEach(({ seg: s, into, y0, y1 }, i) => {
      o.position.set(this.wx((s[0] + s[2]) / 2) + into[0] * 0.004, (y0 + y1) / 2, this.wz((s[1] + s[3]) / 2) + into[1] * 0.004);
      o.rotation.y = Math.atan2(into[0], into[1]);
      o.scale.set((Math.abs(s[2] - s[0]) + Math.abs(s[3] - s[1])) / U, y1 - y0, 1);
      o.updateMatrix();
      white.setMatrixAt(i, o.matrix);
    });
    white.count = faces.length;
    white.receiveShadow = true;
    white.name = "white walls";
    this.disposers.push(() => (white.geometry.dispose(), paint.dispose()));
    this.world.add(white);
    // Plain shading, and only the near face of each wall: they cover much of the picture, a sheen on glass this faint never
    // showed, and one face at this strength reads as the two at 0.16 it replaced, for half the work.
    const glass = new THREE.MeshLambertMaterial({ color: WALL_WHITE, transparent: true, opacity: 0.29, depthWrite: false, emissive: 0x1a2030, emissiveIntensity: 0.4 });
    this.world.add(this.instanced(new THREE.BoxGeometry(1, 1, 1), glass, boxes(this.walls, WH, T, 0), 5));
    const cap = new THREE.MeshBasicMaterial({ color: 0xf4f1ea, transparent: true, opacity: 0.7, depthWrite: false });
    this.world.add(this.instanced(new THREE.BoxGeometry(1, 1, 1), cap, boxes(this.walls, 0.012, T + 0.006, WH), 6));
    // One set of shapes and materials for everything the kits build.
    const G = new GymGeo(gymMats());
    const M = (this.mats = homeMats());
    const wear = surfaces(!this.rich);
    wear.wood(M.wood);
    wear.stone(M.stone);
    wear.stone(M.marble);
    const S = seatMats();
    // A shade lighter than the kits' own black, with a little sheen: at night it still has a shape.
    M.black.color.setHex(0x1b1b1f);
    M.black.roughness = 0.34;
    M.soft.color.setHex(0x26262b);
    M.stone.color.setHex(0xe2e0dc);
    wear.cloth(S.duvet, 0.05, 0.8);
    wear.cloth(S.linen, 0.045, 0.5);
    wear.cloth(M.soft, 0.045);
    wear.cloth(M.cushion, 0.035);
    wear.cloth(G.mats.pad, 0.02, 0.4);
    this.disposers.push(() => (G.dispose(), disposeMats(G.mats), disposeHomeMats(M), Object.values(S).forEach((m) => m.dispose()), wear.dispose()));
    this.windows(G);
    this.utilityDoor(G, M);
    this.balconies(G);
    this.rugs(G, wear.cloth);
    this.furniture(G, M, S);
    this.devices(G, M);
    const joined = mergeStill(this.still);
    this.disposers.push(() => joined.dispose());
    this.world.add(joined.group, this.still);
    this.lightPools();
    this.real = new RealLights(this.wx, this.wz);
    this.world.add(this.real.group);
    this.nanites();
    this.buildLabels();
    if (!this.rich) this.shiny = shinyOnly(this.scene, env.texture);
  }

  /**
   * The home as one unit of a courtyard block (#1007): the block's roofs on every side the home's rooms, decks and
   * walk don't take, the courtyard on the side its balconies face, the street on the other (surroundings.ts).
   */
  private surroundings(): Box2 | null {
    const P = this.plan;
    const W = (x0: number, y0: number, x1: number, y1: number): Box2 => ({ x0: this.wx(Math.min(x0, x1)), z0: this.wz(Math.min(y0, y1)), x1: this.wx(Math.max(x0, x1)), z1: this.wz(Math.max(y0, y1)) });
    const keep: Box2[] = P.rooms.flatMap((r) => r.parts.map(([x, y, w, h]) => W(x, y, x + w, y + h)));
    for (const [x1, y1, x2, y2] of [...(P.decks ?? []), ...P.balconies]) keep.push(W(Math.min(x1, x2) - 140, Math.min(y1, y2) - 140, Math.max(x1, x2) + 140, Math.max(y1, y2) + 140));
    P.path.forEach(([x, y], i) => {
      const n = P.path[i + 1];
      if (n) keep.push(W(Math.min(x, n[0]) - 20, Math.min(y, n[1]) - 20, Math.max(x, n[0]) + 20, Math.max(y, n[1]) + 20));
    });
    const home = P.rooms.filter((r) => !r.detached).flatMap((r) => r.parts);
    if (!home.length) return null;
    const hx0 = Math.min(...home.map((p) => p[0])), hx1 = Math.max(...home.map((p) => p[0] + p[2]));
    const hy0 = Math.min(...home.map((p) => p[1])), hy1 = Math.max(...home.map((p) => p[1] + p[3]));
    // The home as it sits in its building (#1035, #1040, #1044): the courtyard on the side its living room's balcony
    // faces, the long street on the other, up on an upper floor; its front door off a small entrance alcove.
    const door = frontDoor(P);
    let alcove: { x: number; z: number; out: [number, number]; w: number } | undefined;
    if (door) {
      const [x0, y0, x1, y1] = door.seg;
      alcove = { x: this.wx((x0 + x1) / 2), z: this.wz((y0 + y1) / 2), out: door.out, w: Math.hypot(x1 - x0, y1 - y0) / U };
      const pts = [-1, 1].flatMap((k) => [0, 1.1].map((v) => [alcove!.x - door.out[1] * k * (alcove!.w / 2 + 0.35) + door.out[0] * v, alcove!.z + door.out[0] * k * (alcove!.w / 2 + 0.35) + door.out[1] * v]));
      keep.push({ x0: Math.min(...pts.map((p) => p[0]!)), z0: Math.min(...pts.map((p) => p[1]!)), x1: Math.max(...pts.map((p) => p[0]!)), z1: Math.max(...pts.map((p) => p[1]!)) });
    }
    this.around = makeSurroundings({ home: W(hx0, hy0, hx1, hy1), keep, east: courtyardEast(P, hx0, hx1), phone: Math.min(window.innerWidth, window.innerHeight) < 600, wallH: ROOFS, below: STOREYS_BELOW, door: alcove });
    this.world.add(this.around.group);
    return this.around.bounds;
  }

  /** Myshka, loaded after the house: a failed load just leaves the house without him. */
  private startCat() {
    this.catBrain = new CatBrain(navGrid(this.plan, this.walls), this.plan, this.opts.reduce);
    void import("./myshkaHouse.ts")
      .then((m) => m.loadHouseCat())
      .then((cat) => {
        if (this.gone) return cat.dispose();
        this.cat = cat;
        // Himself, not stretched with the house.
        cat.group.scale.y /= RISE;
        this.world.add(cat.group);
        // The soft dark under him: he moves, so the house's own shadows leave him out.
        const geo = new THREE.PlaneGeometry(0.5, 0.36);
        const mat = new THREE.MeshBasicMaterial({ map: this.softTex, color: 0x000000, transparent: true, opacity: 0.5, depthWrite: false });
        this.disposers.push(() => (geo.dispose(), mat.dispose()));
        this.catShade = new THREE.Mesh(geo, mat);
        this.catShade.rotation.order = "YXZ";
        this.catShade.renderOrder = 2;
        this.world.add(this.catShade);
        this.host.dataset.cat = "on";
        // Reduced motion: settle him into his loaf once, then he stays as drawn.
        if (this.opts.reduce) for (let i = 0; i < 90; i++) this.poseCat(2.5, 1 / 30);
        this.dirty = true;
      })
      .catch(() => undefined);
  }

  private poseCat(t: number, dt: number) {
    if (!this.cat || !this.catBrain) return;
    this.cat.update(this.catBrain.update(performance.now(), dt), t, dt, (x, y) => [this.wx(x), this.wz(y)], U);
    const at = this.cat.group;
    this.catShade?.position.set(at.position.x, RUG + 0.004, at.position.z);
    this.catShade?.rotation.set(-Math.PI / 2, at.rotation.y + Math.PI / 2, 0);
  }

  /** What the pets' devices say (#729): a feed sends Myshka to the feeders, a Litter-Robot cycle to the litter. */
  setCat(s: CatSignals) {
    this.catBrain?.setSignals(s);
  }

  private instanced(geo: THREE.BufferGeometry, mat: THREE.Material, list: { x: number; y: number; z: number; sx: number; sy: number; sz: number }[], order = 0) {
    const m = new THREE.InstancedMesh(geo, mat, Math.max(1, list.length));
    const o = new THREE.Object3D();
    list.forEach((b, i) => {
      o.position.set(b.x, b.y, b.z);
      o.scale.set(b.sx, b.sy, b.sz);
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
    });
    m.count = list.length;
    m.renderOrder = order;
    this.disposers.push(() => geo.dispose());
    return m;
  }

  /**
   * The sky's shadows: one map over the home, drawn when the sun has moved or something in the house has changed place,
   * not every frame. Glass throws none.
   */
  private shadows() {
    const [x0, y0, x1, y1] = this.roomBounds();
    this.middle.set(this.wx((x0 + x1) / 2), 0, this.wz((y0 + y1) / 2));
    this.sky.target.position.copy(this.middle);
    const reach = Math.hypot(x1 - x0, y1 - y0) / U / 2 + 0.6;
    const cam = this.sky.shadow.camera;
    cam.left = cam.bottom = -reach;
    cam.right = cam.top = reach;
    cam.near = 1;
    cam.far = 24 + reach;
    const size = this.rich ? 2048 : 1024;
    this.sky.shadow.mapSize.set(size, size);
    this.sky.shadow.radius = 2.5;
    this.sky.shadow.normalBias = 0.02;
    this.sky.shadow.bias = -0.0004;
    this.sky.castShadow = true;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
  }

  /** The floors, a tiling finish each (finish.ts), the rugs on them, and the soft dark where things stand. */
  private floor(): THREE.Group {
    const P = this.plan;
    const out = new THREE.Group();
    const flat = (rects: readonly (readonly [number, number, number, number])[], mat: THREE.Material, y = 0) => {
      const p: number[] = [], n: number[] = [], uv: number[] = [], ix: number[] = [];
      for (const [x, z, w, h] of rects) {
        const k = p.length / 3;
        for (const [a, b] of [[x, z], [x + w, z], [x + w, z + h], [x, z + h]] as const) {
          p.push(this.wx(a), y, this.wz(b));
          n.push(0, 1, 0);
          uv.push(a, -b);
        }
        ix.push(k, k + 2, k + 1, k, k + 3, k + 2);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
      geo.setAttribute("normal", new THREE.Float32BufferAttribute(n, 3));
      geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
      geo.setIndex(ix);
      this.disposers.push(() => geo.dispose());
      const m = new THREE.Mesh(geo, mat);
      m.receiveShadow = true;
      out.add(m);
      return m;
    };
    for (const kind of new Set(P.rooms.map((r) => r.floor))) {
      const look = floorLook(kind, !this.rich);
      this.disposers.push(() => look.dispose());
      flat(P.rooms.filter((r) => r.floor === kind).flatMap((r) => r.parts), look.mat);
    }
    // The walk to a detached block.
    if (P.path.length > 1) {
      const mat = new THREE.MeshStandardMaterial({ color: 0x26282d, roughness: 0.9 });
      this.disposers.push(() => mat.dispose());
      const legs = P.path.slice(1).map(([x, y], i): [number, number, number, number] => {
        const [a, b] = P.path[i]!;
        return [Math.min(a, x) - 7, Math.min(b, y) - 7, Math.abs(a - x) + 14, Math.abs(b - y) + 14];
      });
      flat(legs, mat, -0.002);
    }
    // Contact shadows under the furniture and along the walls.
    const tex = contactShadows(P.w, P.h, P.rooms.flatMap((r) => r.parts), (s) => {
      s.fillStyle = "rgba(0,0,0,.8)";
      for (const it of P.items) {
        const st = KIND_STYLE[it.k];
        if (st.height <= 2 || st.lift > 20) continue;
        if (it.round) {
          s.beginPath();
          s.arc(it.x + 1, it.y + 2, it.w / 2 + 2, 0, 7);
          s.fill();
        } else s.fillRect(it.x - 1, it.y, it.w + 3, it.h + 3);
      }
      s.strokeStyle = "rgba(0,0,0,.55)";
      s.lineWidth = 9;
      for (const w of this.walls) {
        s.beginPath();
        s.moveTo(w[0], w[1]);
        s.lineTo(w[2], w[3]);
        s.stroke();
      }
    });
    if (tex) {
      const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false });
      const geo = new THREE.PlaneGeometry(P.w / U, P.h / U);
      this.disposers.push(() => (tex.dispose(), mat.dispose(), geo.dispose()));
      const m = new THREE.Mesh(geo, mat);
      m.rotation.x = -Math.PI / 2;
      m.position.y = RUG + 0.001;
      m.renderOrder = 1;
      out.add(m);
    }
    return out;
  }

  /** Rugs and mats: thin cloth on the floor, each in its colour; the living room's white one with its grey border. */
  private rugs(G: GymGeo, cloth: (m: THREE.MeshStandardMaterial, soft: number, bump?: number) => void) {
    const mats = new Map<number, THREE.MeshStandardMaterial>();
    const wear = (colour: number) => {
      let m = mats.get(colour);
      if (!m) {
        mats.set(colour, (m = new THREE.MeshStandardMaterial({ color: colour, roughness: 1 })));
        cloth(m, 0.004, 3);
        const made = m;
        this.disposers.push(() => made.dispose());
      }
      return m;
    };
    for (const it of this.plan.items) {
      const st = KIND_STYLE[it.k];
      if (st.height > 2 || st.lift > 0) continue;
      if (it.round) {
        G.c(this.still, wear(st.colour), it.w / U / 2, RUG, this.wx(it.x), RUG / 2, this.wz(it.y));
        continue;
      }
      const x = this.wx(it.x + it.w / 2), z = this.wz(it.y + it.h / 2), w = it.w / U, h = it.h / U;
      if (it.k === "lrug") {
        // White with a soft grey border (#1057): the border's four sides laid between the edge and the middle.
        const b = Math.min(w, h) * 0.06, t = b * 0.5;
        const white = wear(st.colour), grey = wear(0x9c9da1);
        G.b(this.still, white, w, RUG - 0.001, h, x, (RUG - 0.001) / 2, z);
        for (const s of [-1, 1]) {
          G.b(this.still, grey, w - 2 * b + t, 0.002, t, x, RUG - 0.001, z + s * (h / 2 - b));
          G.b(this.still, grey, t, 0.002, h - 2 * b - t, x + s * (w / 2 - b), RUG - 0.001, z);
        }
        continue;
      }
      G.b(this.still, wear(st.colour), w, RUG, h, x, RUG / 2, z);
    }
  }

  /**
   * The windows: panes that show the sky outside (deep blue at night, bright by day; updateLights), the city's lights in
   * them after dark, and black frames standing proud of the glass.
   */
  private windows(G: GymGeo) {
    const pane = (draw: (x: CanvasRenderingContext2D) => void) => {
      const cv = document.createElement("canvas");
      cv.width = cv.height = 256;
      const x = cv.getContext("2d");
      if (x) draw(x);
      const t = new THREE.CanvasTexture(cv);
      t.colorSpace = THREE.SRGBColorSpace;
      this.disposers.push(() => t.dispose());
      return t;
    };
    const sky = pane((x) => {
      const g = x.createLinearGradient(0, 0, 0, 256);
      g.addColorStop(0, "#ffffff");
      g.addColorStop(0.6, "#c3cbdd");
      g.addColorStop(1, "#8d97b4");
      x.fillStyle = g;
      x.fillRect(0, 0, 256, 256);
    });
    const city = pane((x) => {
      for (let i = 0; i < 46; i++) {
        const px = (i * 53 + 17) % 256, py = 122 + ((i * 29) % 126), r = 1.2 + (i % 3) * 0.9;
        const g = x.createRadialGradient(px, py, 0, px, py, r * 3);
        const c = `255,${190 + ((i * 37) % 50)},140`;
        g.addColorStop(0, `rgba(${c},${0.45 + ((i * 13) % 40) / 100})`);
        g.addColorStop(0.35, `rgba(${c},.18)`);
        g.addColorStop(1, `rgba(${c},0)`);
        x.fillStyle = g;
        x.fillRect(px - r * 3, py - r * 3, r * 6, r * 6);
      }
    });
    const mat = (this.paneMat = new THREE.MeshBasicMaterial({ map: sky, color: PANE_NIGHT, transparent: true, opacity: 0.88 }));
    this.paneWeather = throughPanes(mat);
    const lights = (this.glintMat = new THREE.MeshBasicMaterial({ map: city, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    const frame = new THREE.MeshStandardMaterial({ color: 0x0b0b0c, roughness: 0.42 });
    frame.userData.sharp = true;
    const steel = new THREE.MeshStandardMaterial({ color: 0xb9bcc2, roughness: 0.3, metalness: 0.7 });
    const list: { x: number; y: number; z: number; sx: number; sy: number; sz: number }[] = [];
    const tall = this.plan.tall ?? [];
    // A balcony door (Nikita, 2026-12-23) is a window that comes down to the floor: as wide as the windows beside it, in
    // their frame, and over the door its own window, level with their top lights.
    const doors = new Set(this.plan.balconies ?? []);
    for (const w of [...this.plan.windows, ...doors]) {
      const hz = w[1] === w[3], door = doors.has(w);
      const L = (hz ? Math.abs(w[2] - w[0]) : Math.abs(w[3] - w[1])) / U;
      // A tall window (#1022) is one pane from just over the floor.
      const high = tall.some((t) => t.every((v, i) => v === w[i]));
      const sill = door ? 0 : high ? WH * 0.04 : SILL;
      const n = high || door ? 1 : Math.max(1, Math.round(L / 0.5)), seg = L / n;
      for (let k = 0; k < n; k++) {
        const f = (k + 0.5) / n;
        const x = this.wx(w[0] + (w[2] - w[0]) * f), z = this.wz(w[1] + (w[3] - w[1]) * f), y = (sill + WIN_TOP) / 2, tallness = WIN_TOP - sill, wide = seg - 0.02;
        // The glass ends inside its frame, or the two flicker through each other along the edges.
        const glass = wide - 0.016;
        list.push({ x, y, z, sx: hz ? glass : T + 0.012, sy: tallness - 0.016, sz: hz ? T + 0.012 : glass });
        // Its frame: the four sides, the bar across under the top light, and the one down the middle below it.
        const deep = T + 0.034, bar = 0.022, cross = TOP_LIGHT(high ? sill : SILL);
        const put = (len: number, high: number, along: number, up: number) => G.b(this.still, frame, hz ? len : deep, high, hz ? deep : len, x + (hz ? along : 0), up, z + (hz ? 0 : along));
        for (const up of [sill + bar / 2, WIN_TOP - bar / 2, cross]) put(wide, bar, 0, up);
        for (const s of [-1, 1]) put(bar, tallness, s * (wide / 2 - bar / 2), y);
        if (!door) {
          put(bar * 0.8, cross - sill, 0, (cross + sill) / 2);
          continue;
        }
        // The door: one leaf (#935, never a pair), its own rails inside the frame, a deeper one at the foot, and a tall
        // handle, so it never reads as a window.
        const leaf = wide - bar * 2;
        for (const s of [-1, 1]) put(bar * 1.3, cross, s * (leaf / 2 - bar * 0.65), cross / 2);
        put(leaf, bar * 1.3, 0, cross - bar * 1.15);
        put(leaf, WH * 0.05, 0, WH * 0.025);
        const grip = (deep + 0.05) / 2, side = leaf / 2 - bar * 2.4;
        for (const out of [-1, 1]) G.b(this.still, steel, hz ? 0.018 : 0.014, WH * 0.12, hz ? 0.014 : 0.018, x + (hz ? side : out * grip), WH * 0.3, z + (hz ? out * grip : side));
      }
    }
    this.disposers.push(() => (mat.dispose(), lights.dispose(), frame.dispose(), steel.dispose()));
    if (!list.length) return;
    this.world.add(this.instanced(new THREE.BoxGeometry(1, 1, 1), mat, list, 2));
    this.world.add(this.instanced(new THREE.BoxGeometry(1, 1, 1), lights, list.map((b) => ({ ...b, sx: b.sx + 0.002, sz: b.sz + 0.002 })), 3));
  }

  /**
   * The utility closet by the projector is the one room with its door drawn (Nikita, 2026-12-23): a plain white leaf in
   * its frame, standing a little open into the closet, 80 inches high like a real one.
   */
  private utilityDoor(G: GymGeo, M: HomeMats) {
    const seg = utilityDoorway(this.plan);
    if (!seg) return;
    const { hz, into } = seg, [a, b] = seg.span;
    const len = (b - a) / U, high = 0.8, jamb = 0.03, deep = T + 0.03, leaf = len - jamb * 2 - 0.012, thick = 0.032;
    const g = new THREE.Group();
    // Built along local X from the hinge, the closet toward local +Z.
    g.position.set(this.wx(hz ? a : seg.line), 0, this.wz(hz ? seg.line : a));
    g.rotation.y = hz ? 0 : -Math.PI / 2;
    const flip = hz ? into : -into;
    for (const x of [jamb / 2, len - jamb / 2]) G.b(g, M.white, jamb, high + jamb, deep, x, (high + jamb) / 2, 0);
    G.b(g, M.white, len, jamb, deep, len / 2, high + jamb / 2, 0);
    const door = new THREE.Group();
    door.position.set(jamb + 0.006, 0, flip * (deep / 2 - thick / 2));
    door.rotation.y = -flip * 0.5;
    G.b(door, M.white, leaf, high - 0.012, thick, leaf / 2, high / 2, 0);
    // Two flat raised panels a side, and a black lever.
    for (const s of [-1, 1]) {
      for (const [y, h] of [[0.21, 0.3], [0.57, 0.36]] as const) G.b(door, M.white, leaf * 0.7, h, 0.008, leaf / 2, y, s * (thick / 2 + 0.003));
      G.b(door, M.black, 0.075, 0.009, 0.014, leaf - 0.065, 0.38, s * (thick / 2 + 0.028));
      G.b(door, M.black, 0.02, 0.014, 0.03, leaf - 0.035, 0.38, s * (thick / 2 + 0.014));
    }
    g.add(door);
    this.still.add(g);
  }

  private furniture(G: GymGeo, M: HomeMats, S: SeatMats) {
    this.gymKit(G);
    this.packageRoom(G);
    this.homeKit(G, M, S);
    this.overIsland(G, M);
    // Whatever has no model of its own: a plain shape of its size, in its kind's colour.
    const plain = new Map<string, THREE.MeshStandardMaterial>();
    for (const it of this.plan.items) {
      const st = KIND_STYLE[it.k];
      if (st.height <= 2 || GYM_MODELS.has(it.k) || HOME_MODELS.has(it.k) || SEAT_MODELS.has(it.k)) continue;
      let mat = plain.get(it.k);
      if (!mat) {
        const made = (mat = new THREE.MeshStandardMaterial({ color: st.colour, roughness: st.rough, metalness: st.metal ?? 0 }));
        if (st.glow) {
          mat.emissive = new THREE.Color(st.glow[0]);
          mat.emissiveIntensity = st.glow[1] * 1.6;
        }
        plain.set(it.k, mat);
        this.disposers.push(() => made.dispose());
      }
      const h = st.height / U, y = st.lift / U + h / 2;
      if (it.round) G.c(this.still, mat, it.w / U / 2, h, this.wx(it.x), y, this.wz(it.y));
      else G.b(this.still, mat, it.w / U, h, it.h / U, this.wx(it.x + it.w / 2), y, this.wz(it.y + it.h / 2));
    }
  }

  /**
   * Which wall a footprint backs onto (#747): the nearest side of the room part it stands in, and the turn that puts
   * a model's back (local +Z) against it. `along` and `into` are its size along that wall and out from it, in plan units.
   */
  private backing(x0: number, y0: number, x1: number, y1: number) {
    return backing(this.plan, x0, y0, x1, y1);
  }

  /** The projector, the mirror and the Kinect over the kitchen island, whose top stays bare (#1367, islandKit.ts). */
  private table: IslandRig | null = null;
  private overIsland(G: GymGeo, M: HomeMats) {
    const spot = rigSpot(this.plan, this.walls);
    if (!spot) return;
    const rig = (this.table = islandRig(G, M, spot, (x, y) => [this.wx(x), this.wz(y)], U, KIND_STYLE.island.height / U));
    // Taps are met out in the scene, where the house is stretched.
    rig.box.min.y *= RISE;
    rig.box.max.y *= RISE;
    this.still.add(rig.group);
  }

  private mats: HomeMats | null = null;
  /** Where the plants stand (#1352), for a tap on them. */
  private plantBoxes: { at: "cabinet" | "office"; box: THREE.Box3 }[] = [];

  /** The home's furniture, modelled (#747, homeKit.ts): cabinets and tops, appliances, sofas, baths, the cat's things. */
  private homeKit(G: GymGeo, M: HomeMats, S: SeatMats) {
    for (const it of this.plan.items) {
      const seat = SEAT_MODELS.has(it.k);
      if (!seat && !HOME_MODELS.has(it.k)) continue;
      const st = KIND_STYLE[it.k];
      const [x0, y0, x1, y1] = it.round ? [it.x - it.w / 2, it.y - it.w / 2, it.x + it.w / 2, it.y + it.w / 2] : [it.x, it.y, it.x + it.w, it.y + it.h];
      let { rot, along, into } = this.backing(x0, y0, x1, y1);
      // A bed's head is where its nightstands are, whichever wall is nearer.
      const head = it.k === "bed" ? headOf(it, this.plan.items) : null;
      if (head !== null) [rot, along, into] = Math.abs(Math.sin(head)) > 0.5 ? [head, it.h, it.w] : [head, it.w, it.h];
      const m = seat ? seatModel(G, M, S, it.k, along / U, into / U, st.height / U, st.lift / U) : homeModel(G, M, it.k, along / U, into / U, st.height / U, st.lift / U);
      if (!m) continue;
      m.position.set(this.wx((x0 + x1) / 2), 0, this.wz((y0 + y1) / 2));
      if (KEEP_SHAPE.has(it.k)) {
        m.scale.y = 1 / RISE;
        m.position.y = (st.lift / U) * (1 - 1 / RISE);
      }
      m.rotation.y = rot;
      // A round accent chair faces the coffee table it stands by (#1022), not the wall behind it; a dining chair its
      // table, a stool the island, the office chair its desk.
      const to: readonly string[] | undefined = it.k === "accent" ? ["ctable"] : FACES_TABLE[it.k];
      const face = to ? nearestOn(this.plan.items.filter((t) => to.includes(t.k)), (x0 + x1) / 2, (y0 + y1) / 2, it.k === "accent") : null;
      if (face) m.rotation.y = Math.atan2(-(this.wx(face[0]) - m.position.x), -(this.wz(face[1]) - m.position.z));
      if (m.userData.dispose) this.disposers.push(m.userData.dispose as () => void);
      if (it.k === "greenhouse" || it.k === "potplant") {
        const box = new THREE.Box3().setFromObject(m);
        box.min.y *= RISE;
        box.max.y *= RISE;
        // A little room round the small ones, for a finger.
        if (it.k === "potplant") box.expandByScalar(0.1);
        this.plantBoxes.push({ at: it.k === "greenhouse" ? "cabinet" : "office", box });
      }
      this.still.add(m);
    }
  }

  /**
   * The balconies (#747): a slab outside each balcony door (drawn with the windows), on the side away from the rooms,
   * with a low glass rail round it. Its slab (`decks`, #860) runs the width of the wall it serves.
   */
  private balconies(G: GymGeo) {
    const list = this.plan.balconies ?? [];
    if (!list.length) return;
    const frame = new THREE.MeshStandardMaterial({ color: 0x0b0b0c, roughness: 0.5 });
    const slab = new THREE.MeshStandardMaterial({ color: 0x55565a, roughness: 0.9 });
    const rail = new THREE.MeshStandardMaterial({ color: 0xd8e6f0, roughness: 0.05, transparent: true, opacity: 0.18, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true });
    this.disposers.push(() => (frame.dispose(), slab.dispose(), rail.dispose()));
    const decks = this.plan.decks ?? [];
    // A door no deck holds (a plan drawn before #860) gets a balcony just wider than itself.
    const holds = (d: Seg, s: Seg) => (s[1] === s[3] ? d[1] === s[1] && d[3] === s[1] && Math.min(d[0], d[2]) >= Math.min(s[0], s[2]) && Math.max(d[0], d[2]) <= Math.max(s[0], s[2]) : d[0] === s[0] && d[2] === s[0] && Math.min(d[1], d[3]) >= Math.min(s[1], s[3]) && Math.max(d[1], d[3]) <= Math.max(s[1], s[3]));
    const along = (s: Seg) => {
      const hz = s[1] === s[3];
      const a = hz ? Math.min(s[0], s[2]) : Math.min(s[1], s[3]), b = hz ? Math.max(s[0], s[2]) : Math.max(s[1], s[3]);
      const mid = (a + b) / 2, line = hz ? s[1] : s[0];
      // Outside: the side of the wall with no room.
      const probe = (d: number) => (hz ? roomAt(this.plan, mid, line + d) : roomAt(this.plan, line + d, mid));
      const out = probe(30) ? -1 : probe(-30) ? 1 : 1;
      const at = (t: number, off: number): [number, number] => (hz ? [this.wx(t), this.wz(line + off)] : [this.wx(line + off), this.wz(t)]);
      const put = (mat: THREE.Material, len: number, sy: number, dep: number, t: number, off: number, y: number) => {
        const [x, z] = at(t, off);
        G.b(this.still, mat, hz ? len : dep, sy, hz ? dep : len, x, y, z);
      };
      return { a, b, mid, out, put };
    };
    // The balconies beyond.
    for (const s of [...decks, ...list.filter((d) => !decks.some((k) => holds(d, k)))]) {
      const { a, b, mid, out, put } = along(s);
      const dep = 120, wide = b - a + (b - a > 140 ? 24 : 80);
      put(slab, wide / U, 0.04, dep / U, mid, out * (dep / 2 + 3), -0.015);
      const RH = WH * 0.3; // the balcony rail: about waist height against the wall
      put(rail, wide / U, RH, 0.01, mid, out * (dep + 3), RH / 2);
      put(frame, wide / U, 0.02, 0.025, mid, out * (dep + 3), RH);
      for (const e of [mid - wide / 2, mid + wide / 2]) put(rail, 0.01, RH, dep / U, e, out * (dep / 2 + 3), RH / 2);
    }
  }

  /** The Gym's equipment, modelled (#718, gymKit.ts), and its own lights: a cool white overhead, always on. */
  private gymKit(G: GymGeo) {
    const bar = !this.plan.items.some((i) => i.k === "barbell");
    for (const it of this.plan.items) {
      if (!GYM_MODELS.has(it.k)) continue;
      const st = KIND_STYLE[it.k];
      const w = (it.round ? it.w : it.w) / U, d = (it.round ? it.w : it.h) / U;
      const along = w >= d;
      const m = gymModel(G, it.k, along ? w : d, along ? d : w, st.height / U, st.lift / U, bar);
      if (!m) continue;
      m.position.set(this.wx(it.round ? it.x : it.x + it.w / 2), 0, this.wz(it.round ? it.y : it.y + it.h / 2));
      // Its front (local -Z, where a rack holds its bar) faces into the room, away from the nearer wall.
      const cx = it.round ? it.x : it.x + it.w / 2, cy = it.round ? it.y : it.y + it.h / 2;
      const part = this.plan.rooms.flatMap((r) => r.parts).find(([x, y, pw, ph]) => cx >= x && cx < x + pw && cy >= y && cy < y + ph);
      const flip = part ? (along ? cy - part[1] < part[1] + part[3] - cy : cx - part[0] < part[0] + part[2] - cx) : false;
      m.rotation.y = (along ? 0 : Math.PI / 2) + (flip ? Math.PI : 0);
      this.still.add(m);
    }
    const room = gymRoom(this.plan);
    if (!room) return;
    // One light for the whole room, reaching its far corners: every light in the scene is worked out for every pixel.
    const [cx, cy] = centreOf(room);
    const wide = Math.max(...room.parts.map((p) => Math.hypot(p[2], p[3]))) / U;
    this.gymLight = new THREE.PointLight(LIGHT.gym, 1.6, Math.max(4.5, wide * 0.8), 1.1);
    this.gymLight.position.set(this.wx(cx), LAMP_AT, this.wz(cy));
    this.scene.add(this.gymLight);
    const bar0 = new THREE.MeshBasicMaterial({ color: 0xf4f7ff });
    this.disposers.push(() => bar0.dispose());
    for (const [x, y, w, h] of room.parts) {
      const along = w >= h;
      const n = Math.max(1, Math.round((along ? w : h) / 220));
      for (let i = 0; i < n; i++) {
        const f = (i + 0.5) / n;
        const px = along ? x + w * f : x + w / 2, py = along ? y + h / 2 : y + h * f;
        // A linear ceiling light, drawn bright, and a point light under it.
        for (const off of [-0.25, 0.25]) {
          G.b(this.still, bar0, along ? 0.5 : 0.04, 0.015, along ? 0.04 : 0.5, this.wx(px) + (along ? 0 : (off * w) / U), WH - 0.02, this.wz(py) + (along ? (off * h) / U : 0));
        }
      }
    }
  }

  private mailroom: PackageBlock | null = null;
  private waiting = 0;

  /** The building's package room beside the Gym (#1353, packageBlock.ts). */
  private packageRoom(G: GymGeo) {
    const part = this.plan.rooms.find((r) => r.id === PACKAGE_ROOM)?.parts[0];
    if (!part) return;
    const block = (this.mailroom = packageBlock(G, part[2] / U, part[3] / U, WH));
    this.disposers.push(() => block.dispose());
    block.group.position.set(this.wx(part[0] + part[2] / 2), 0, this.wz(part[1] + part[3] / 2));
    this.still.add(block.group);
  }

  /** How many packages wait: its lamp, its open lockers and the parcels on its bench. */
  setPackages(n: number) {
    this.waiting = n;
    this.renderer.shadowMap.needsUpdate = true;
    this.dirty = true;
  }

  private devices(G: GymGeo, M: HomeMats) {
    const body = new THREE.MeshStandardMaterial({ color: 0xf2f2ef, roughness: 0.35 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x1a1b1f, roughness: 0.4, emissive: 0x4fd6ff, emissiveIntensity: 0.25 });
    this.disposers.push(() => (body.dispose(), dark.dispose()));
    const s = 1 / U;
    for (const d of this.plan.devices) {
      // The pets' devices as they are (#747): modelled, their front to the room.
      const model = deviceModel(G, M, d.kind, s);
      if (model) {
        model.position.set(this.wx(d.x), d.lift / U, this.wz(d.y));
        model.scale.y = 1 / RISE;
        model.rotation.y = this.backing(d.x - 10, d.y - 10, d.x + 10, d.y + 10).rot;
        this.still.add(model);
        if (d.kind === "vacuum" && !this.vac) this.addRobot(G, d, model.rotation.y, s);
        continue;
      }
      let geo: THREE.BufferGeometry;
      if (d.kind === "vacuum") geo = new THREE.BoxGeometry(26 * s, 30 * s, 22 * s);
      else if (d.kind === "dry-feeder" || d.kind === "wet-feeder") geo = new THREE.CylinderGeometry(11 * s, 13 * s, 28 * s, 24);
      else if (d.kind === "fountain") geo = new THREE.CylinderGeometry(13 * s, 13 * s, 16 * s, 24);
      else if (d.kind === "litter") geo = new THREE.SphereGeometry(18 * s, 24, 16);
      else geo = new THREE.CylinderGeometry(5 * s, 5 * s, 2 * s, 24);
      const mesh = new THREE.Mesh(geo, d.kind === "thermostat" || d.kind === "vacuum" ? dark : body);
      const h = d.kind === "litter" ? 22 * s : ((geo as THREE.CylinderGeometry).parameters?.height ?? 30 * s) / 2;
      mesh.position.set(this.wx(d.x), d.lift / U + h / RISE, this.wz(d.y));
      if (d.kind === "thermostat") mesh.rotation.x = Math.PI / 2;
      if (d.kind === "litter") mesh.scale.y = 1.25;
      if (d.kind !== "thermostat") mesh.scale.y /= RISE;
      this.disposers.push(() => geo.dispose());
      this.still.add(mesh);
    }
  }

  /** The robot on its dock, its back to it (the model's own back is +z, the wall's side). */
  private addRobot(G: GymGeo, d: { x: number; y: number }, rot: number, s: number) {
    const dock: [number, number] = [d.x - Math.sin(rot) * DOCKED_AT, d.y - Math.cos(rot) * DOCKED_AT];
    const joined = mergeStill(robotModel(G, this.mats!, s));
    this.disposers.push(() => joined.dispose());
    this.vac = new LiveVacuum(joined.group, dock, rot, ([x, y]) => [this.wx(x), this.wz(y)], s, this.opts.reduce);
    this.vac.group.scale.y = 1 / RISE;
    this.world.add(this.vac.group);
  }

  /**
   * Where the vacuum is (#1358): its run on the stored plan (vacuumPlace.ts), null on its dock, "unknown" when it is out
   * and its map can't be read (nothing is drawn then, rather than a guess).
   */
  setVacuum(run: VacuumRun | null | "unknown") {
    if (!this.vac) return;
    const was = this.vac.away;
    // The stored plan's spot, on the drawn plan: the Gym moved out back shifts the home (gymBeyond).
    const move = ([x, y]: readonly [number, number]): [number, number] => [x - this.shift[0], y - this.shift[1]];
    this.vac.set(run && run !== "unknown" ? { path: run.path.map(move), at: move(run.at) } : null, performance.now(), run === "unknown");
    this.host.dataset.vacuum = run === "unknown" ? "unknown" : run ? "out" : "docked";
    if (was !== this.vac.away) this.assign();
    this.dirty = true;
  }

  /** The weather outside (#1358, skyNow.ts). The first reading is simply there; a change eases in. */
  setSky(look: SkyLook, place = "") {
    this.skyWant = look;
    // Somewhere else, the sun stands elsewhere: looked up again straight away.
    if (place !== this.skyPlace) this.dayAt = -Infinity;
    this.skyPlace = place;
    if (!this.skySeen || this.opts.reduce) this.skyNow = look;
    this.skySeen = true;
    this.host.dataset.sky = look.storm ? "storm" : look.rain && look.snow ? "sleet" : look.snow ? "snow" : look.rain ? "rain" : look.fog > 0.3 ? "fog" : look.cloud > 0.6 ? "cloud" : "clear";
    this.dirty = true;
  }

  private stepSky(t: number, dt: number) {
    const a = this.skyNow, b = this.skyWant;
    if (a !== b) {
      const k = Math.min(1, dt * 0.4), to = (x: number, y: number) => (Math.abs(y - x) < 0.002 ? y : x + (y - x) * k);
      const next: SkyLook = { cloud: to(a.cloud, b.cloud), rain: to(a.rain, b.rain), snow: to(a.snow, b.snow), fog: to(a.fog, b.fog), storm: b.storm, lying: to(a.lying, b.lying), drift: [to(a.drift[0], b.drift[0]), to(a.drift[1], b.drift[1])], sun: to(a.sun, b.sun), gloom: to(a.gloom, b.gloom) };
      this.skyNow = (["cloud", "rain", "snow", "fog", "lying", "sun", "gloom"] as const).every((f) => next[f] === b[f]) && next.drift[0] === b.drift[0] && next.drift[1] === b.drift[1] ? b : next;
    }
    const w = this.skyNow, s = this.skyState, day = this.lightNow();
    s.cloud = w.cloud;
    s.fog = w.fog;
    s.flash = w.storm && !this.opts.reduce ? flashAt(Date.now() / 1000) : 0;
    // The clouds go with the wind, slowly; a still day's barely move.
    if (!this.opts.reduce) s.blown = [s.blown[0] - (w.drift[0] * 0.004 + 0.0008) * dt, s.blown[1] - w.drift[1] * 0.004 * dt];
    if (this.out) {
      this.out.snow.value = w.lying;
      this.out.fog.value = w.fog;
      this.out.haze.copy(FOG_NIGHT).lerp(FOG_DAY, day);
    }
    this.paneWeather?.set(t, w.rain, w.snow);
    this.paneWeather?.sky(w.cloud, s.blown, day);
    this.falling?.update(t, w.rain, w.snow, w.drift, day, (2 * Math.tan((this.camera.fov * Math.PI) / 360)) / Math.max(1, this.renderer.domElement.height));
  }

  private lightPools() {
    // A soft lamp pool on each room's floor, faded in when the room is lit: the light reads from straight above too.
    const tex = (this.softTex = softDisc(128, [[0, 1], [0.4, 0.4], [1, 0]]));
    this.disposers.push(() => tex.dispose());
    for (const r of this.plan.rooms) {
      const [cx, cy] = centreOf(r);
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const [px, py, pw, ph] of r.parts) {
        x0 = Math.min(x0, px);
        y0 = Math.min(y0, py);
        x1 = Math.max(x1, px + pw);
        y1 = Math.max(y1, py + ph);
      }
      const mat = new THREE.MeshBasicMaterial({ map: tex, color: LIGHT.lamp, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
      const geo = new THREE.PlaneGeometry(((x1 - x0) / U) * 1.15, ((y1 - y0) / U) * 1.15);
      const m = new THREE.Mesh(geo, mat);
      m.rotation.x = -Math.PI / 2;
      m.position.set(this.wx(cx), 0.01, this.wz(cy));
      m.userData.room = r.id;
      m.renderOrder = 3;
      this.disposers.push(() => (geo.dispose(), mat.dispose()));
      this.world.add(m);
      this.pools.push(m);
      this.poolMat.push(mat);
    }
  }

  private nanites() {
    const n = this.N;
    const g = new THREE.BufferGeometry();
    this.pos = new Float32Array(n * 3);
    this.col = new Float32Array(n * 4);
    this.glyph = new Float32Array(n);
    this.size = new Float32Array(n);
    for (let i = 0; i < n; i++) this.glyph[i] = Math.floor(this.seeds[i * 6 + 3]! * GLYPHS.length);
    g.setAttribute("position", new THREE.BufferAttribute(this.pos, 3));
    g.setAttribute("aCol", new THREE.BufferAttribute(this.col, 4));
    g.setAttribute("aGlyph", new THREE.BufferAttribute(this.glyph, 1));
    g.setAttribute("aSize", new THREE.BufferAttribute(this.size, 1));
    this.nMat = new THREE.ShaderMaterial({ uniforms: { uAtlas: { value: this.atlas }, uScale: { value: 400 } }, vertexShader: NV, fragmentShader: NF, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    this.pts = new THREE.Points(g, this.nMat);
    this.pts.frustumCulled = false;
    this.pts.renderOrder = 10;
    this.disposers.push(() => (g.dispose(), this.nMat.dispose(), this.atlas.dispose()));
    // Held still they are only stray dots over the rooms (Nikita 2026-12-23), so they are drawn only where they move.
    this.pts.visible = !this.opts.reduce;
    this.world.add(this.pts);
    for (let i = 1; i < this.plan.path.length; i++) {
      const [a, b] = [this.plan.path[i - 1]!, this.plan.path[i]!];
      this.pathLen += Math.hypot(b[0] - a[0], b[1] - a[1]);
    }
    this.assign();
  }

  /** Shares the particles out among the jobs the readings call for; whatever is left is the faint field. */
  private assign() {
    const P = this.plan;
    const jobs: { role: () => Role; weight: number }[] = [];
    for (const [id, l] of Object.entries(this.lit)) {
      const room = P.rooms.find((r) => r.id === id);
      if (!room) continue;
      jobs.push({ role: () => ({ k: "dust", room, level: l.level }), weight: 90 * Math.max(0.4, l.level) });
      const segs = this.walls.filter((w) => room.parts.some(([x, y, ww, hh]) => w[0] >= x - 1 && w[2] <= x + ww + 1 && w[1] >= y - 1 && w[3] <= y + hh + 1));
      segs.forEach((seg) => jobs.push({ role: () => ({ k: "wall", seg, needs: l.needs }), weight: (l.needs ? 26 : 12) * Math.max(0.5, (Math.abs(seg[2] - seg[0]) + Math.abs(seg[3] - seg[1])) / 200) }));
    }
    // Devices standing together share one wider, calmer emitter (#729), so the pets' corner isn't one dense cloud.
    const live: EmitterIn[] = [];
    for (const d of P.devices) {
      const room = d.lights ?? roomAt(P, d.x, d.y)?.id;
      const l = room ? this.lit[room] : undefined;
      if (!l || d.kind === "thermostat" || (d.kind === "vacuum" && this.vac?.away)) continue;
      live.push({ x: d.x, y: d.y, lift: d.lift, needs: l.needs });
    }
    for (const e of emittersOf(live)) {
      const spread = e.spread / U;
      jobs.push({ role: () => ({ k: "rise", x: e.x, y: e.y, lift: e.lift, spread }), weight: 40 * e.weight * (e.n > 1 ? 0.8 : 1) });
      if (e.needs) jobs.push({ role: () => ({ k: "swarm", x: e.x, y: e.y, spread }), weight: 46 * (e.n > 1 ? 0.7 : 1) });
    }
    if (this.pathLen > 0) jobs.push({ role: () => ({ k: "path" }), weight: 60 });
    const budget = Math.round(this.N * 0.82);
    const total = jobs.reduce((a, j) => a + j.weight, 0);
    const scale = total > budget ? budget / total : 1;
    this.roles = [];
    for (const j of jobs) for (let k = 0; k < Math.round(j.weight * scale); k++) this.roles.push(j.role());
    while (this.roles.length < this.N) this.roles.push({ k: "field" });
    this.roles.length = this.N;
    this.dirty = true;
  }

  private step(t: number) {
    const P = this.plan, sd = this.seeds, pos = this.pos, col = this.col, size = this.size;
    for (let i = 0; i < this.N; i++) {
      const r = this.roles[i]!, a = sd[i * 6]!, b = sd[i * 6 + 1]!, c = sd[i * 6 + 2]!, sp = 0.6 + sd[i * 6 + 4]! * 0.8;
      let x: number, y: number, z: number, al: number, cr = 1, cg = 0.86, cb = 0.66, sz = 0.085;
      if (r.k === "dust") {
        const part = r.room.parts[Math.floor(a * r.room.parts.length)]!;
        const f = fract(t * 0.05 * sp + c);
        x = this.wx(part[0] + b * part[2]) + Math.sin(t * 0.3 + a * 6) * 0.05;
        z = this.wz(part[1] + fract(a * 7.3) * part[3]) + Math.cos(t * 0.27 + b * 6) * 0.05;
        y = 0.04 + f * WH * 1.15;
        al = Math.sin(Math.PI * f) * (0.35 + 0.5 * r.level);
      } else if (r.k === "wall") {
        const s = r.seg, u = a;
        x = this.wx(s[0] + (s[2] - s[0]) * u);
        z = this.wz(s[1] + (s[3] - s[1]) * u);
        y = 0.05 + b * (WH - 0.08) + Math.sin(t * 0.4 * sp + c * 6) * 0.02;
        al = 0.35 + 0.35 * Math.sin(t * 1.3 * sp + a * 20);
        if (r.needs) [cr, cg, cb] = [1, 0.58, 0.42];
        else [cr, cg, cb] = [0.86, 0.92, 1];
        sz = 0.07;
      } else if (r.k === "rise") {
        // A shared emitter rises slower, over its devices' spread.
        const f = fract(t * (r.spread ? 0.15 : 0.22) * sp + a);
        const ang = b * 6.283 + t * (r.spread ? 0.8 : 1.4) * sp;
        const rad = 0.04 + f * 0.14 + r.spread * fract(c * 3.7);
        x = this.wx(r.x) + Math.cos(ang) * rad;
        z = this.wz(r.y) + Math.sin(ang) * rad;
        y = r.lift / U + 0.15 + f * 1.5;
        al = (1 - f) * 0.9;
        [cr, cg, cb] = [0.62, 1, 0.78];
        sz = 0.075;
      } else if (r.k === "swarm") {
        const ang = a * 6.283 + t * (0.8 + c) * (b > 0.5 ? 1 : -1) * (r.spread ? 0.6 : 1);
        const rad = 0.16 + b * 0.14 + r.spread;
        x = this.wx(r.x) + Math.cos(ang) * rad;
        z = this.wz(r.y) + Math.sin(ang) * rad;
        y = 0.08 + c * 0.45 + Math.sin(t * 2 + a * 9) * 0.03;
        al = 0.75;
        [cr, cg, cb] = [1, 0.6, 0.42];
        sz = 0.08;
      } else if (r.k === "path") {
        let d = fract(t * 0.025 * sp + a) * this.pathLen;
        let px = P.path[0]![0], py = P.path[0]![1];
        for (let k = 1; k < P.path.length; k++) {
          const [p0, p1] = [P.path[k - 1]!, P.path[k]!];
          const L = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
          if (d <= L) {
            px = p0[0] + ((p1[0] - p0[0]) * d) / L;
            py = p0[1] + ((p1[1] - p0[1]) * d) / L;
            break;
          }
          d -= L;
          px = p1[0];
          py = p1[1];
        }
        x = this.wx(px) + (b - 0.5) * 0.08;
        z = this.wz(py) + (c - 0.5) * 0.08;
        y = 0.03 + b * 0.06;
        al = 0.22;
        [cr, cg, cb] = [0.7, 0.78, 1];
        sz = 0.06;
      } else {
        x = this.wx(a * P.w) + Math.sin(t * 0.07 + b * 9) * 0.3;
        z = this.wz(b * P.h) + Math.cos(t * 0.05 + c * 9) * 0.3;
        y = 0.2 + c * 1.6 + Math.sin(t * 0.1 + a * 7) * 0.1;
        al = 0.09 + 0.06 * Math.sin(t * 0.6 + a * 30);
        [cr, cg, cb] = [0.75, 0.82, 1];
        sz = 0.06;
      }
      pos[i * 3] = x;
      pos[i * 3 + 1] = y;
      pos[i * 3 + 2] = z;
      col[i * 4] = cr;
      col[i * 4 + 1] = cg;
      col[i * 4 + 2] = cb;
      col[i * 4 + 3] = Math.max(0, al);
      size[i] = sz;
      // Every so often a glyph rewrites itself.
      if (sd[i * 6 + 5]! > 0.7 && fract(t * 0.5 * sd[i * 6 + 5]! + a) < 0.02) this.glyph[i] = Math.floor(fract(a * 13 + t * 0.1) * GLYPHS.length);
    }
    const g = this.pts.geometry;
    (["position", "aCol", "aSize", "aGlyph"] as const).forEach((k) => (g.attributes[k]!.needsUpdate = true));
  }

  /* ── labels: HTML over the canvas, placed every frame ── */
  private buildLabels() {
    this.labelHost.replaceChildren();
    this.labels = [];
    for (const r of this.plan.rooms) {
      const el = document.createElement("div");
      el.className = "hv-lab";
      const b = document.createElement("b");
      b.textContent = r.name;
      const em = document.createElement("em");
      el.append(b, em);
      this.labelHost.appendChild(el);
      const [cx, cy] = centreOf(r);
      this.labels.push({ el, p: new THREE.Vector3(this.wx(cx), WALL_TOP + 0.04, this.wz(cy)), room: r.id });
    }
    for (const d of this.plan.devices) {
      const el = document.createElement("div");
      el.className = "hv-dev";
      el.dataset.kind = d.kind;
      const i = document.createElement("i");
      const span = document.createElement("span");
      el.append(i, span);
      if (d.kind === "thermostat" && this.opts.onSpot) {
        el.classList.add("is-tap");
        el.title = "Climate";
        const tap = (e: Event) => {
          e.stopPropagation();
          this.opts.onSpot?.(d.kind);
        };
        el.addEventListener("click", tap);
        this.disposers.push(() => el.removeEventListener("click", tap));
      }
      this.labelHost.appendChild(el);
      this.labels.push({ el, p: new THREE.Vector3(this.wx(d.x), (d.lift / U) * RISE + 0.42, this.wz(d.y)), spot: d.kind });
    }
    this.aroundLabels();
  }

  /** The streets' and the river's names round the block (#1040), only when the plan carries them (private, never built in). */
  private aroundLabels() {
    const names = this.plan.surroundings?.labels;
    if (!names || !this.around) return;
    for (const k of SURROUND_LABELS) {
      const text = names[k];
      if (!text) continue;
      const el = document.createElement("div");
      el.className = "hv-lab hv-street";
      const b = document.createElement("b");
      b.textContent = text;
      el.append(b);
      this.labelHost.appendChild(el);
      const a = this.around.anchors[k];
      this.labels.push({ el, p: new THREE.Vector3(a.x, a.y * RISE, a.z), street: true });
    }
  }

  /** Its tag and its gauge's thread stay with the vacuum as it drives. */
  private followVacuum() {
    if (!this.vac) return;
    const [x, y] = this.vac.at, wx = this.wx(x), wz = this.wz(y);
    const tag = this.labels.find((l) => l.spot === "vacuum");
    tag?.p.set(wx, tag.p.y, wz);
    const end = this.ends.get("roborock");
    end?.set(wx, end.y, wz);
  }

  private v = new THREE.Vector3();
  private placeLabels() {
    for (const l of this.labels) {
      this.v.copy(l.p).project(this.camera);
      const x = ((this.v.x + 1) / 2) * this.W;
      let vis = this.v.z < 1 && Math.abs(this.v.x) < 1.1 && Math.abs(this.v.y) < 1.1;
      // A street's or the river's name never runs behind the page's title and panels.
      if (vis && l.street) vis = !this.columns.some(([a, b]) => x > a && x < b) && Math.abs(this.v.x) < 0.94;
      l.el.style.transform = `translate(${x.toFixed(1)}px,${(((1 - this.v.y) / 2) * this.H).toFixed(1)}px) translate(-50%,-50%)`;
      l.el.style.visibility = vis ? "" : "hidden";
      if (l.room) l.el.classList.toggle("is-hover", this.hover === l.room || this.focusId === l.room);
    }
  }

  /* ── camera ── */
  /** The rooms' extent in plan units: [x0, y0, x1, y1]. */
  private roomBounds(): [number, number, number, number] {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const r of this.plan.rooms)
      for (const [px, py, pw, ph] of r.parts) {
        x0 = Math.min(x0, px);
        y0 = Math.min(y0, py);
        x1 = Math.max(x1, px + pw);
        y1 = Math.max(y1, py + ph);
      }
    return Number.isFinite(x0) ? [x0, y0, x1, y1] : [0, 0, this.plan.w, this.plan.h];
  }

  private frameHome() {
    const [x0, y0, x1, y1] = this.roomBounds();
    // The orbit turns round the middle of the rooms; the box is measured from there.
    const tx = this.wx((x0 + x1) / 2), tz = this.wz((y0 + y1) / 2);
    const hw = (x1 - x0) / U / 2, hd = (y1 - y0) / U / 2;
    const narrow = this.W < 600;
    const top = narrow ? Math.max(this.H * 0.04, (this.opts.clearTop?.() ?? 0) + 6) : this.H * 0.05;
    // Snug (#671): the rooms' own corners fill the box, with only a sliver of margin.
    const m0 = narrow ? { l: this.W * 0.02, r: this.W * 0.02, t: top, b: this.H * 0.02 + (this.opts.clearFoot?.() ?? 0) } : { l: this.W * 0.015, r: this.W * 0.02, t: top, b: this.H * 0.03 + (this.opts.clearFoot?.() ?? 0) };
    const corners: [number, number][] = [];
    for (const r of this.plan.rooms) for (const [px, py, pw, ph] of r.parts) for (const [cx, cy] of [[px, py], [px + pw, py], [px, py + ph], [px + pw, py + ph]] as const) corners.push([this.wx(cx) - tx, this.wz(cy) - tz]);
    const fitWith = (m: typeof m0) => {
      const fit = fitView({ x0: -hw, x1: hw, z0: -hd, z1: hd, h: WALL_TOP, corners }, HOME_TH, HOME_PH, this.W, this.H, m);
      // A touch closer than the fit (Nikita, 07:17Z): the box's outermost corners (the near walls' tops) may just touch the edge.
      return { home: { tx, tz, th: HOME_TH, ph: HOME_PH, r: fit.r * 0.93 } as Cam, pan: fit.pan };
    };
    let best = fitWith(m0);
    // The lights stand on its left and the console on its right (#680): when the rooms would run under either, the fit
    // moves in from both sides, no further than it takes. The home is a diamond on screen, so it may reach past a
    // panel's edge above or below it.
    const keep = (this.opts.keepClear?.() ?? []).filter((b) => b.w > 0 && b.h > 0);
    this.columns = keep.map((b) => [b.x - 70, b.x + b.w + 70]);
    if (keep.length) {
      const l = Math.max(0, ...keep.filter((b) => b.x + b.w / 2 < this.W / 2).map((b) => b.x + b.w + 10));
      const r = Math.max(0, ...keep.filter((b) => b.x + b.w / 2 >= this.W / 2).map((b) => this.W - b.x + 10));
      for (let k = 0; k <= 12; k++) {
        best = fitWith({ ...m0, l: Math.max(m0.l, (l * k) / 12), r: Math.max(m0.r, (r * k) / 12) });
        if (!keep.some((b) => this.hits(best, corners, tx, tz, b))) break;
      }
    }
    this.fitR = best.home.r;
    this.pan = best.pan;
    this.home = best.home;
  }

  /** Would the rooms, seen from this view, run under the box (px)? Their outline's corners and edges against it. */
  private hits(view: { home: Cam; pan: [number, number] }, corners: [number, number][], tx: number, tz: number, box: { x: number; y: number; w: number; h: number }): boolean {
    const was = { cam: this.cam, pan: this.pan };
    this.cam = view.home;
    this.pan = view.pan;
    const c = this.cam, sp = Math.sin(c.ph), cp = Math.cos(c.ph);
    this.camera.aspect = this.W / this.H;
    this.camera.position.set(c.tx + c.r * sp * Math.sin(c.th), c.r * cp, c.tz + c.r * sp * Math.cos(c.th));
    this.camera.lookAt(c.tx, 0, c.tz);
    this.camera.setViewOffset(this.W, this.H, this.pan[0], this.pan[1], this.W, this.H);
    // The near plane with the distance (#1020): a fixed 0.05 left the depth buffer too coarse out at the block's streets
    // and courtyards, so their layers fought over each pixel and strobed as the view turned. Nothing comes nearer the
    // camera than a few percent of its distance to what it looks at.
    this.camera.near = nearFor(c.r);
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld();
    const pts: [number, number][] = [];
    for (const [x, z] of corners)
      for (const y of [0, WALL_TOP]) {
        this.v.set(x + tx, y, z + tz).project(this.camera);
        pts.push([((this.v.x + 1) / 2) * this.W, ((1 - this.v.y) / 2) * this.H]);
      }
    this.cam = was.cam;
    this.pan = was.pan;
    // Pad the box a little, so the walls don't graze it.
    const pad = 10, bx0 = box.x - pad, by0 = box.y - pad, bx1 = box.x + box.w + pad, by1 = box.y + box.h + pad;
    return hullHits(hullOf(pts), [bx0, by0, bx1, by1]);
  }

  private setAway(on: boolean) {
    if (on === this.away) return;
    this.away = on;
    this.opts.onAway?.(on);
  }

  private apply() {
    const c = this.cam;
    this.camera.aspect = this.W / this.H;
    const sp = Math.sin(c.ph), cp = Math.cos(c.ph), tx = c.tx + (this.wasd?.x ?? 0), tz = c.tz + (this.wasd?.z ?? 0);
    this.camera.position.set(tx + c.r * sp * Math.sin(c.th), c.r * cp, tz + c.r * sp * Math.cos(c.th));
    this.camera.lookAt(tx, c.ly ?? 0, tz);
    // The fitted view's offset, so the house sits in its box whatever the perspective does to it.
    this.camera.setViewOffset(this.W, this.H, this.pan[0], this.pan[1], this.W, this.H);
    // The near plane with the distance (#1020): a fixed 0.05 left the depth buffer too coarse out at the block's streets
    // and courtyards, so their layers fought over each pixel and strobed as the view turned. Nothing comes nearer the
    // camera than a few percent of its distance to what it looks at.
    this.camera.near = nearFor(c.r);
    this.camera.updateProjectionMatrix();
    this.nMat.uniforms.uScale!.value = this.renderer.domElement.height / (2 * Math.tan((this.camera.fov * Math.PI) / 360));
    this.dirty = true;
  }

  private go(to: Cam, ms = FLY_MS) {
    if (this.opts.reduce || !ms) {
      this.cam = { ...to };
      this.tween = null;
      this.apply();
      return;
    }
    this.tween = { from: { ...this.cam }, to, t0: performance.now(), ms };
  }

  private roomView(id: string): Cam | null {
    const r = this.plan.rooms.find((x) => x.id === id);
    if (!r) return null;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const [px, py, pw, ph] of r.parts) {
      x0 = Math.min(x0, px);
      y0 = Math.min(y0, py);
      x1 = Math.max(x1, px + pw);
      y1 = Math.max(y1, py + ph);
    }
    const fov = (this.camera.fov * Math.PI) / 180, asp = this.W / this.H;
    const w = (x1 - x0) / U, d = (y1 - y0) / U;
    const r0 = Math.max((d * 1.9) / 2 / Math.tan(fov / 2), (w * 1.8) / 2 / (Math.tan(fov / 2) * asp)) + 0.8;
    const turn = Math.atan2(Math.sin(this.cam.th - HOME_TH), Math.cos(this.cam.th - HOME_TH));
    // The kitchen (#747) as it is seen walking out of the bedroom: from the bedroom's side, lower and closer, looking
    // across the island to the fridge and the cabinet run.
    const from = kitchenFrom(this.plan, r);
    if (from) return { tx: this.wx((x0 + x1) / 2), tz: this.wz((y0 + y1) / 2), th: from, ph: 0.62, r: Math.max(3.1, r0 * 0.85), ly: 0.3 };
    return { tx: this.wx((x0 + x1) / 2), tz: this.wz((y0 + y1) / 2) + 0.1, th: HOME_TH + turn * 0.5, ph: 0.55, r: Math.max(3.8, r0 * 1.08), ly: 0.4 };
  }

  /** The fit changed under the fly-up: it lands on the new standard view, and starts from the new street view if it hasn't begun. */
  private retarget() {
    if (!this.tween?.intro) return;
    this.tween.to = this.home;
    if (this.tween.t0 < 0) {
      this.tween.from = riseFrom(this.home);
      this.cam = { ...this.tween.from };
    }
  }

  /** The user took the camera (#1076): any move stops the fly-up where it is; the view is theirs, so "Reset view" shows. */
  private stopIntro() {
    if (!this.tween?.intro) return;
    this.tween = null;
    if (!this.focusId) this.setAway(true);
  }

  private clampR = (r: number) => Math.max(this.fitR * 0.2, Math.min(this.fitR * 1.6, r));

  private resize() {
    const W = Math.max(1, this.host.clientWidth), H = Math.max(1, this.host.clientHeight);
    if (W === this.W && H === this.H) return;
    this.W = W;
    this.H = H;
    this.renderer.setSize(W, H, false);
    const pr = this.renderer.getPixelRatio();
    this.thr.width = Math.round(W * pr);
    this.thr.height = Math.round(H * pr);
    this.frameHome();
    if (!this.focusId && !this.tween) {
      this.cam = { ...this.home };
      this.setAway(false);
    } else if (this.tween?.intro) this.retarget();
    else if (this.focusId) this.cam = this.roomView(this.focusId) ?? this.cam;
    this.apply();
    // A resized canvas is blank until it is drawn again, even while the house is stopped.
    this.dirty = true;
    this.run();
  }

  /* ── pointer: drag to orbit, wheel or pinch to zoom, tap a room ── */
  private bind() {
    const cv = this.renderer.domElement;
    this.disposers.push(holdPageZoom(this.host.closest<HTMLElement>(".hv-houseWrap") ?? this.host, cv));
    const ptrs = new Map<number, [number, number]>();
    let down: { moved: number } | null = null, pinch: { d: number; r: number } | null = null;
    const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hit = new THREE.Vector3();
    /** Where a point on the canvas meets the floor, in the drawn plan's units, or null. */
    const floorAt = (cx: number, cy: number): [number, number] | null => {
      const rc = cv.getBoundingClientRect();
      ndc.set(((cx - rc.left) / rc.width) * 2 - 1, -((cy - rc.top) / rc.height) * 2 + 1);
      ray.setFromCamera(ndc, this.camera);
      if (!ray.ray.intersectPlane(plane, hit)) return null;
      return [hit.x * U + this.plan.w / 2, hit.z * U + this.plan.h / 2];
    };
    /** The plants under a point, nearest first (#1352); a wall doesn't hide them, as the walls are see-through. */
    const plantsAt = (cx: number, cy: number) => {
      const rc = cv.getBoundingClientRect();
      ndc.set(((cx - rc.left) / rc.width) * 2 - 1, -((cy - rc.top) / rc.height) * 2 + 1);
      ray.setFromCamera(ndc, this.camera);
      return this.plantBoxes.find((p) => ray.ray.intersectsBox(p.box))?.at ?? null;
    };
    /** The island under a point (its top stands well off the floor, so the floor behind it won't do). */
    const islandAt = (cx: number, cy: number) => {
      const rc = cv.getBoundingClientRect();
      ndc.set(((cx - rc.left) / rc.width) * 2 - 1, -((cy - rc.top) / rc.height) * 2 + 1);
      ray.setFromCamera(ndc, this.camera);
      return !!this.table && ray.ray.intersectsBox(this.table.box);
    };
    const pick = (cx: number, cy: number) => {
      const at = floorAt(cx, cy);
      return at ? (roomAt(this.plan, at[0], at[1])?.id ?? null) : null;
    };
    const on = <K extends keyof HTMLElementEventMap>(k: K, f: (e: HTMLElementEventMap[K]) => void, o?: AddEventListenerOptions) => {
      cv.addEventListener(k, f as EventListener, o);
      this.disposers.push(() => cv.removeEventListener(k, f as EventListener));
    };
    on("pointerdown", (e) => {
      if (this.backdrop) return;
      ptrs.set(e.pointerId, [e.clientX, e.clientY]);
      cv.setPointerCapture?.(e.pointerId);
      this.lastUser = performance.now();
      this.stopIntro();
      this.tween = null;
      if (ptrs.size === 1) down = { moved: 0 };
      else {
        const [a, b] = [...ptrs.values()] as [[number, number], [number, number]];
        pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), r: this.cam.r };
        down = null;
      }
    });
    on("pointermove", (e) => {
      const p = ptrs.get(e.pointerId);
      if (!p) {
        if (e.pointerType === "mouse" && !this.backdrop) {
          const id = pick(e.clientX, e.clientY);
          if (id !== this.hover) {
            this.hover = id;
            this.opts.onHover?.(id);
            this.dirty = true;
          }
          cv.style.cursor = this.placing ? "crosshair" : id ? "pointer" : "grab";
        }
        return;
      }
      const dx = e.clientX - p[0], dy = e.clientY - p[1];
      ptrs.set(e.pointerId, [e.clientX, e.clientY]);
      this.lastUser = performance.now();
      if (ptrs.size >= 2 && pinch) {
        const [a, b] = [...ptrs.values()] as [[number, number], [number, number]];
        this.cam.r = this.clampR((pinch.r * pinch.d) / Math.max(20, Math.hypot(a[0] - b[0], a[1] - b[1])));
        this.apply();
        if (!this.focusId) this.setAway(true);
        return;
      }
      if (down) {
        down.moved += Math.abs(dx) + Math.abs(dy);
        if (down.moved > 6) {
          this.cam.th -= dx * 0.0055;
          this.cam.ph = Math.max(0.03, Math.min(1.42, this.cam.ph - dy * 0.0045));
          this.apply();
          if (!this.focusId) this.setAway(true);
          cv.style.cursor = "grabbing";
        }
      }
    });
    const up = (e: PointerEvent) => {
      const was = down;
      ptrs.delete(e.pointerId);
      if (ptrs.size < 2) pinch = null;
      if (was && was.moved <= 6 && e.type === "pointerup") {
        if (this.placing) {
          // The spot on the floor, in the stored plan's units; a tap off the plan does nothing.
          const at = floorAt(e.clientX, e.clientY);
          if (at && at[0] >= 0 && at[1] >= 0 && at[0] <= this.plan.w && at[1] <= this.plan.h) this.placing.onPlace(at[0] + this.shift[0], at[1] + this.shift[1]);
        } else {
          const plants = this.opts.onPlants ? plantsAt(e.clientX, e.clientY) : null;
          if (plants) this.opts.onPlants?.(plants);
          else if (this.opts.onIsland && islandAt(e.clientX, e.clientY)) this.opts.onIsland();
          else this.opts.onPick(pick(e.clientX, e.clientY));
        }
      }
      down = null;
      cv.style.cursor = "";
    };
    on("pointerup", up);
    on("pointercancel", up);
    on("pointerleave", (e) => {
      if (e.pointerType === "mouse" && this.hover) {
        this.hover = null;
        this.opts.onHover?.(null);
        this.dirty = true;
      }
    });
    on(
      "wheel",
      (e) => {
        if (this.backdrop) return;
        e.preventDefault();
        this.lastUser = performance.now();
        this.stopIntro();
        this.tween = null;
        this.cam.r = this.clampR(this.cam.r * Math.exp(e.deltaY * 0.0012));
        this.apply();
        if (!this.focusId) this.setAway(true);
      },
      { passive: false },
    );
  }

  /* ── the page's calls ── */

  /** Which rooms are lit, and the facts their labels carry. */
  setLit(lit: Record<string, Lit>, facts: Record<string, RoomFacts>, tags: Partial<Record<Spot, string>>) {
    const changed = JSON.stringify(Object.keys(lit).sort().map((k) => [k, lit[k]!.needs, lit[k]!.level])) !== JSON.stringify(Object.keys(this.lit).sort().map((k) => [k, this.lit[k]!.needs, this.lit[k]!.level]));
    this.lit = lit;
    if (changed) this.assign();
    for (const l of this.labels) {
      if (l.room) {
        const on = lit[l.room];
        l.el.classList.toggle("is-lit", !!on);
        l.el.classList.toggle("is-needs", !!on?.needs);
        l.el.querySelector("em")!.textContent = facts[l.room]?.fact ?? "";
      } else if (l.spot) {
        const tag = tags[l.spot];
        l.el.querySelector("span")!.textContent = tag ?? "";
        l.el.classList.toggle("has-tag", !!tag);
      }
    }
    this.dirty = true;
  }

  /** Fly to a room (null: back to the whole house). */
  focus(id: string | null) {
    if (id === this.focusId) return;
    this.focusId = id;
    const to = id ? this.roomView(id) : this.home;
    if (!id) this.setAway(false);
    if (to) this.go(to);
  }

  /** Back to the fitted default view. */
  resetView() {
    this.focusId = null;
    this.lastUser = performance.now();
    this.setAway(false);
    this.wasd.home();
    this.go(this.home, 450);
  }

  /**
   * Play the opening fly-up again (#1076): the kept Haven has come back on screen. Not under reduced motion, nor with a
   * room open over the house; its clock starts on the first frame drawn.
   */
  rise() {
    if (this.opts.reduce || this.focusId || this.backdrop) return;
    this.setAway(false);
    this.cam = riseFrom(this.home);
    this.tween = { from: { ...this.cam }, to: this.home, t0: -1, ms: RISE_MS, intro: true };
    this.apply();
  }

  /** While a room's content is open over the house: no input, and, once settled, no drawing either. */
  setBackdrop(on: boolean) {
    this.backdrop = on;
    this.renderer.domElement.style.pointerEvents = on ? "none" : "";
    this.thr.style.visibility = on ? "hidden" : "";
    this.stillAt = performance.now() + STILL_MS;
    this.dirty = true;
    this.run();
  }

  /** Start drawing again, if there is anything to draw for. */
  private run() {
    if (this.raf || this.gone || !this.awake(performance.now())) return;
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.loop);
  }

  /**
   * Whether the house has frames to draw. Off screen it has none; behind a room's page, none once its flight in has
   * landed and settled: the page in front gets the whole machine, over the house's last frame.
   */
  private awake(now: number): boolean {
    return this.ready && this.visible && (!this.backdrop || this.tween !== null || this.dirty || now < this.stillAt);
  }

  /** The strip's box changed: fit the default view round it again (#680). */
  refit() {
    this.frameHome();
    if (!this.focusId && !this.tween && !this.away) this.cam = { ...this.home };
    else if (this.tween?.intro) this.retarget();
    this.apply();
  }

  /** The control under the cursor points at its thing; null takes the line away. */
  setPointer(to: ThreadState | null) {
    this.thread = to;
    this.dirty = true;
  }

  /** A step closer (above 1) or further out, for the view's own buttons. */
  zoom(by: number) {
    if (this.backdrop) return;
    this.lastUser = performance.now();
    this.stopIntro();
    const from = this.tween?.to ?? this.cam;
    this.go({ ...from, r: this.clampR(from.r / by) }, 220);
    if (!this.focusId) this.setAway(true);
  }

  /* ── the control cards' pictures ── */

  /** Takes the cards' pictures again once the house has settled into its new light. */
  retake(ms = 1600) {
    if (!this.opts.pictures) return;
    window.clearTimeout(this.shotTimer);
    this.shotTimer = window.setTimeout(() => {
      this.shots = [...(this.opts.pictures?.keys() ?? [])];
      this.dirty = true;
      this.run();
    }, ms);
  }

  /** The camera for a card's picture: over the light, or over the room, from the standard side. */
  private pictureView(key: string, asp: number): Cam | null {
    const id = key.slice(key.indexOf(":") + 1);
    if (key.startsWith("light:")) {
      const p = this.lightEnds.get(id);
      return p ? { tx: p.x, tz: p.z, th: HOME_TH, ph: 0.8, r: 5.2, ly: WALL_TOP * 0.2 } : null;
    }
    const r = this.plan.rooms.find((x) => x.id === id);
    if (!r) return null;
    const xs = r.parts.flatMap(([x, , w]) => [x, x + w]), ys = r.parts.flatMap(([, y, , h]) => [y, y + h]);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    const across = Math.hypot(x1 - x0, y1 - y0) / U;
    const half = Math.tan((this.camera.fov * Math.PI) / 360) * asp;
    return { tx: this.wx((x0 + x1) / 2), tz: this.wz((y0 + y1) / 2), th: HOME_TH, ph: 0.8, r: Math.max(3, (across * 0.4) / half), ly: WALL_TOP * 0.2 };
  }

  /**
   * One picture: drawn small in the corner of the house's own canvas and copied to its card before the real frame goes
   * over it, so nothing of it is ever seen and no second renderer is needed. Copied canvas to canvas and never read
   * back, which Safari would speckle.
   */
  private takePicture(key: string) {
    const card = this.opts.pictures?.get(key), ctx = card?.getContext("2d");
    if (!card || !ctx) return;
    const view = this.pictureView(key, card.width / card.height);
    if (!view) return;
    const R = this.renderer, gl = R.domElement, pr = R.getPixelRatio();
    const k = Math.min(1, gl.width / card.width, gl.height / card.height);
    const w = Math.floor(card.width * k), h = Math.floor(card.height * k);
    const sp = Math.sin(view.ph);
    this.camera.clearViewOffset();
    this.camera.aspect = w / h;
    this.camera.position.set(view.tx + view.r * sp * Math.sin(view.th), view.r * Math.cos(view.ph), view.tz + view.r * sp * Math.cos(view.th));
    this.camera.lookAt(view.tx, view.ly ?? 0, view.tz);
    this.camera.near = nearFor(view.r);
    this.camera.updateProjectionMatrix();
    R.setViewport(0, 0, w / pr, h / pr);
    R.setScissor(0, 0, w / pr, h / pr);
    R.setScissorTest(true);
    this.pts.visible = false;
    const light = R.toneMappingExposure;
    R.toneMappingExposure = light * 1.35;
    R.render(this.scene, this.camera);
    R.toneMappingExposure = light;
    this.pts.visible = true;
    R.setScissorTest(false);
    R.setViewport(0, 0, this.W, this.H);
    ctx.drawImage(gl, 0, gl.height - h, w, h, 0, 0, card.width, card.height);
    card.dataset.taken = "";
    this.apply();
  }

  /** Where the line starts moves when the page scrolls or lays out again: draw it again. */
  touch() {
    this.dirty = true;
  }

  /**
   * The lights (#931, #974, #1020): each placed light drawn where it stands (realLights.ts) as soft light over its area,
   * lit only while it's really on. No markers over them: the Lights panel switches and moves them. `spots` are the
   * stored plan's (the page keeps them, so placing a light doesn't rebuild the house). Null: the lights aren't read
   * here, and the rooms' activity glow stands in. The host's `data-lights` / `data-lights-on` count what's drawn.
   */
  setLights(lights: readonly Light[] | null, spots: readonly PlanLight[] | undefined) {
    this.realOn = lights !== null;
    // The stored plan's spots, on the drawn plan: the Gym moved out back shifts the home's coordinates (gymBeyond).
    const moved = spots?.map((s) => ({ ...s, x: s.x - this.shift[0], y: s.y - this.shift[1], ...(s.x2 !== undefined && s.y2 !== undefined ? { x2: s.x2 - this.shift[0], y2: s.y2 - this.shift[1] } : {}) }));
    const list = lights ? drawList(this.plan, lights, moved, this.desk) : [];
    this.lightEnds = new Map(list.filter((d) => !d.virtual).map((d) => [d.light.id, new THREE.Vector3(this.wx(d.x), WALL_TOP * 0.32, this.wz(d.y))]));
    this.retake();
    this.real?.set(list, this.opts.reduce);
    // The island's green underglow follows its real light (#1085).
    if (this.mats) {
      const on = islandGlowOn(lights);
      this.mats.underglow.visible = on;
      this.mats.underwash.visible = on;
      this.mats.underhalo.visible = on;
      // In the Studio lamps' green (#1122): theirs while one is on in green, else the house's Studio green.
      const green = studioGreenOf(lights) ?? STUDIO_GREEN;
      for (const m of [this.mats.underglow, this.mats.underwash, this.mats.underhalo]) m.color.setHex(green);
      this.host.dataset.islandGlow = on ? "on" : "off";
    }
    const placed = list.filter((d) => !d.virtual);
    this.host.dataset.lights = String(placed.length);
    this.host.dataset.lightsOn = String(placed.filter((d) => d.light.online && d.light.on === true).length);
    this.dirty = true;
  }

  /**
   * Placing a light (#974): while `name` is set, a tap on the house's floor is that light's spot, handed back in the
   * stored plan's units (`onPlace`) instead of opening a room. Null ends it.
   */
  setPlacing(name: string | null, onPlace: (x: number, y: number) => void) {
    this.placing = name ? { name, onPlace } : null;
    this.renderer.domElement.style.cursor = name ? "crosshair" : "";
    if (name) this.host.dataset.placing = "";
    else delete this.host.dataset.placing;
  }

  private loop = (now: number) => {
    this.raf = 0;
    // The observer reports a frame or two late: a page just hidden (display: none) is caught here, before it draws.
    if (!(this.host.checkVisibility?.() ?? true)) this.visible = false;
    if (this.gone || !this.awake(now)) return;
    this.raf = requestAnimationFrame(this.loop);
    this.guard.frame(now);
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    if (document.visibilityState === "hidden") return;
    if (this.tween && this.tween.t0 < 0) {
      // The fly-up's clock starts once the first frame is drawn (the shaders compile on it), after a short hold.
      if (!this.dirty) this.tween.t0 = now + RISE_HOLD_MS;
    } else if (this.tween) {
      const f = Math.max(0, Math.min(1, (now - this.tween.t0) / this.tween.ms)), e = ease(f);
      const { from, to } = this.tween;
      let dth = to.th - from.th;
      dth = Math.atan2(Math.sin(dth), Math.cos(dth));
      this.cam = { tx: from.tx + (to.tx - from.tx) * e, tz: from.tz + (to.tz - from.tz) * e, ph: from.ph + (to.ph - from.ph) * e, r: from.r + (to.r - from.r) * e, th: from.th + dth * e, ly: (from.ly ?? 0) + ((to.ly ?? 0) - (from.ly ?? 0)) * e };
      this.apply();
      if (f >= 1) this.tween = null;
    } else if (!this.opts.reduce && (this.backdrop || (!this.focusId && now - this.lastUser > 4000))) {
      this.cam.th += (this.backdrop ? 0.03 : 0.012 * Math.sin((now - this.t0) / 7000)) * dt;
      this.apply();
    }
    // WASD (#776) takes the camera from the fly-up the moment a key goes down (#1076).
    if (this.wasd.keys) this.stopIntro();
    if (this.wasd.step(dt)) {
      this.lastUser = now;
      this.apply();
    }
    // The lamps ease to their rooms' levels.
    let moving = false;
    for (const r of this.plan.rooms) {
      const want = this.lit[r.id] ? 0.35 + 0.65 * this.lit[r.id]!.level : 0;
      const was = this.litNow.get(r.id) ?? 0;
      const nowL = this.opts.reduce ? want : was + (want - was) * Math.min(1, dt * 6);
      if (Math.abs(nowL - was) > 0.001) moving = true;
      this.litNow.set(r.id, nowL);
    }
    // Each picture draws the whole house once more: one at a time, with room between them for the page to breathe.
    if (this.shots.length && !this.looks.busy && !this.tween && !this.backdrop && now - this.shotAt > 150) {
      this.shotAt = now;
      this.takePicture(this.shots.shift()!);
    }
    if (this.opts.reduce && !this.dirty && !moving) return;
    const t = this.opts.reduce ? 2.5 : (now - this.t0) / 1000;
    this.updateLights(t, dt, now);
    // On a phone the nanites drift at half the frames: they move too slowly for it to show.
    if (this.desk || this.dirty || (this.odd = !this.odd)) this.step(t);
    if (!this.opts.reduce) this.poseCat(t, dt);
    if (this.vac?.step(now, dt)) this.dirty = true;
    this.followVacuum();
    this.stepSky(t, dt);
    if (this.night) {
      // The sky is there day and night (#1002); by day it turns blue and the city lights give way (night.ts).
      this.night.group.visible = !this.backdrop;
      if (this.around) {
        this.around.group.visible = !this.backdrop;
        this.around.update(this.lightNow(), this.skyNow.cloud, this.skyState.glow);
      }
      this.night.update(this.renderer.domElement.width, this.renderer.domElement.height, t, this.camera, this.renderer.getPixelRatio(), this.lightNow(), this.skyState);
    }
    if (this.falling && this.backdrop) this.falling.mesh.visible = false;
    this.paintAtlas();
    this.renderer.render(this.scene, this.camera);
    this.drawThread(t);
    this.placeLabels();
    this.dirty = false;
  };

  /**
   * The line (#680) from the control under the cursor into its device: a faint curve with nanites drifting along it,
   * quick and bright for a busy reading, few and slow for a quiet one, ember for a device that's down, and only the
   * faint curve while it waits; a ring marks where it lands. Still in reduced motion (the motes evenly spaced).
   */
  private drawThread(t: number) {
    const x = this.thrCtx;
    if (!x) return;
    const pr = this.renderer.getPixelRatio();
    const th = this.thread;
    if (this.threadDrawn) {
      x.setTransform(1, 0, 0, 1, 0, 0);
      x.clearRect(0, 0, this.thr.width, this.thr.height);
      this.threadDrawn = false;
    }
    if (this.backdrop || !th) return;
    x.setTransform(pr, 0, 0, pr, 0, 0);
    if (!this.dot) {
      const c = document.createElement("canvas");
      c.width = c.height = 32;
      const g = c.getContext("2d");
      if (g) {
        const gr = g.createRadialGradient(16, 16, 0, 16, 16, 16);
        gr.addColorStop(0, "rgba(255,255,255,1)");
        gr.addColorStop(0.35, "rgba(255,255,255,.55)");
        gr.addColorStop(1, "rgba(255,255,255,0)");
        g.fillStyle = gr;
        g.fillRect(0, 0, 32, 32);
      }
      this.dot = c;
    }
    const tint = this.tints;
    const dotOf = (rgb: string) => {
      let c = tint.get(rgb);
      if (c) return c;
      c = document.createElement("canvas");
      c.width = c.height = 32;
      const g = c.getContext("2d")!;
      g.drawImage(this.dot!, 0, 0);
      g.globalCompositeOperation = "source-in";
      g.fillStyle = `rgb(${rgb})`;
      g.fillRect(0, 0, 32, 32);
      tint.set(rgb, c);
      return c;
    };
    const end = th.id.startsWith("light:") ? this.lightEnds.get(th.id.slice(6)) : this.ends.get(th.id as GaugeId);
    const a = this.opts.pointFrom?.();
    if (!end || !a) return;
    this.v.copy(end).project(this.camera);
    if (this.v.z >= 1 || Math.abs(this.v.x) > 1.05 || Math.abs(this.v.y) > 1.05) return;
    const b: [number, number] = [((this.v.x + 1) / 2) * this.W, ((1 - this.v.y) / 2) * this.H];
    // Out of the card sideways, then over into the device from above.
    const reach = Math.max(40, Math.abs(a[0] - b[0]) * 0.5) * Math.sign(b[0] - a[0] || 1);
    const c1: [number, number] = [a[0] + reach, a[1]];
    const c2: [number, number] = [b[0] - reach * 0.3, b[1] - 46];
    const at = (u: number): [number, number] => {
      const v = 1 - u;
      return [v * v * v * a[0] + 3 * v * v * u * c1[0] + 3 * v * u * u * c2[0] + u * u * u * b[0], v * v * v * a[1] + 3 * v * v * u * c1[1] + 3 * v * u * u * c2[1] + u * u * u * b[1]];
    };
    const rgb = th.tone === "down" ? "255,154,106" : (th.rgb ?? "240,201,135");
    x.globalCompositeOperation = "source-over";
    x.strokeStyle = `rgba(${rgb},${th.tone === "wait" ? 0.45 : 0.7})`;
    x.lineWidth = 1.4;
    x.setLineDash(th.tone === "wait" ? [2, 5] : []);
    x.beginPath();
    x.moveTo(a[0], a[1]);
    x.bezierCurveTo(c1[0], c1[1], c2[0], c2[1], b[0], b[1]);
    x.stroke();
    x.setLineDash([]);
    this.threadDrawn = true;
    // Where it lands: a ring on the spot, breathing outward.
    const beat = this.opts.reduce ? 0.4 : fract(t * 0.6);
    for (const [r, o] of [[7, 0.95], [7 + beat * 16, (1 - beat) * 0.6]] as const) {
      x.strokeStyle = `rgba(${rgb},${o})`;
      x.lineWidth = 1.5;
      x.beginPath();
      x.ellipse(b[0], b[1], r, r * 0.72, 0, 0, Math.PI * 2);
      x.stroke();
    }
    if (th.tone === "wait") return;
    const n = th.tone === "down" ? 10 : Math.round(14 + th.level * 22);
    const speed = th.tone === "down" ? 0.04 : 0.07 + th.level * 0.12;
    const img = dotOf(rgb);
    x.globalCompositeOperation = "lighter";
    for (let i = 0; i < n; i++) {
      const sd = this.seeds[(i * 3) % this.seeds.length]!, sd2 = this.seeds[(i * 3 + 1) % this.seeds.length]!;
      const u = this.opts.reduce ? (i + 0.5) / n : fract(sd + t * speed * (0.7 + sd2 * 0.6));
      const [px, py] = at(u);
      const wob = Math.sin(t * 2 + sd * 40) * 2.2 * (1 - Math.abs(u - 0.5) * 2);
      const fade = Math.min(1, u * 6, (1 - u) * 6);
      const r = 2.2 + sd2 * 2.4;
      x.globalAlpha = (0.35 + 0.55 * sd2) * fade;
      x.drawImage(img, px + wob - r, py - r, r * 2, r * 2);
    }
    x.globalAlpha = 1;
    x.globalCompositeOperation = "source-over";
  }

  /** The daylight that reaches the ground: a storm's cloud keeps near half of it (#1386). */
  private lightNow(): number {
    return Math.max(0, this.dayNow) * (1 - this.skyNow.gloom);
  }

  private updateLights(t: number, dt: number, now: number) {
    // Day or night (#974): the sun over the place Nikita is in (#1386), looked up every half minute and eased in.
    if (now - this.dayAt > 30_000) {
      this.dayAt = now;
      const when = new Date(), sun = sunAt(when);
      this.dayWant = dayLevel(sun.alt);
      this.skyState.sun = toward(sun);
      this.skyState.moon = toward(moonAt(when));
      this.skyState.glow = glowLevel(sun.alt);
      // North is the top of the plan (-z), east its right (+x).
      const c = Math.cos(sun.alt);
      // Never lower than about 25°: a truer dawn would lay one long shadow over the whole home.
      this.sunAtNow.set(Math.sin(sun.az) * c * 10, Math.max(4.5, Math.sin(sun.alt) * 10), -Math.cos(sun.az) * c * 10).normalize();
    }
    this.dayNow = this.dayNow < 0 || this.opts.reduce ? this.dayWant : this.dayNow + (this.dayWant - this.dayNow) * Math.min(1, dt * 0.5);
    const day = this.lightNow();
    if (Math.abs(day - this.shotDay) > 0.15) {
      this.shotDay = day;
      this.retake();
    }
    // Under cloud (#1358) the daylight goes soft and grey and the sun's own beams fade; near the horizon it is warm.
    const w = this.skyNow, warm = this.skyState.glow, flash = this.skyState.flash * (1 - 0.6 * day);
    this.hemi.intensity = 0.42 + day * (0.85 + 0.1 * w.cloud) + flash * 1.4 + (this.rich ? 0 : 0.2);
    this.hemi.color.setHex(0x8890b0).lerp(DAY_SKY, day).lerp(GREY_SKY, day * w.cloud * 0.6);
    this.hemi.groundColor.setHex(0x0a0a0c).lerp(DAY_GROUND, day);
    this.scene.environmentIntensity = 0.5 + 0.25 * day;
    for (const m of this.shiny) m.envMapIntensity = this.scene.environmentIntensity;
    this.sky.color.setHex(MOON).lerp(this.tint.copy(SUN).lerp(SUN_LOW, warm * 0.8), day);
    this.sky.intensity = 0.55 + day * (1.6 * w.sun - 0.3 * (1 - w.sun));
    this.v.copy(MOON_AT).lerp(this.sunAtNow, day).normalize();
    // The shadows are drawn again only once the light has really moved.
    if (this.v.distanceToSquared(this.skyDir) > 0.0004) {
      this.skyDir.copy(this.v);
      this.sky.position.copy(this.middle).addScaledVector(this.v, 14);
      this.renderer.shadowMap.needsUpdate = true;
    }
    // The panes show the sky that is out there: blue, grey under cloud, warm at dawn and dusk.
    this.paneMat?.color.setHex(PANE_NIGHT).lerp(this.tint.copy(PANE_DAY).lerp(PANE_GREY, Math.max(w.cloud * 0.85, w.fog)), day).lerp(PANE_WARM, warm * 0.45 * (1 - 0.7 * w.cloud)).lerp(GREY_SKY, flash * 0.6);
    if (this.glintMat) this.glintMat.opacity = (1 - day) * (1 - 0.8 * w.fog);
    // The Gym's overhead (#718): on whatever the readings say, brighter while its week has sessions to do.
    const gym = gymRoom(this.plan);
    const gv = gym ? (this.litNow.get(gym.id) ?? 0) : 0;
    if (this.gymLight) this.gymLight.intensity = (3.4 + gv * 2.6) * (1 - 0.6 * day);
    this.mailroom?.set(this.waiting, day);
    if (this.realOn && this.real) {
      // Real light (#974): only the lights that are on, each in its own colour; the rooms' activity glow is off.
      const lamps = this.real.step(dt, day, this.opts.reduce);
      this.lights.forEach((l, i) => {
        const x = lamps[i];
        if (!x) return void (l.intensity = 0);
        l.position.copy(x.p);
        l.position.y *= RISE;
        l.color.copy(x.colour);
        l.distance = x.distance;
        l.intensity = x.intensity;
      });
      for (const m of this.poolMat) m.opacity = 0;
      return;
    }
    this.real?.step(dt, day, this.opts.reduce);
    const ranked = this.plan.rooms.map((r) => ({ r, v: this.litNow.get(r.id) ?? 0 })).filter((x) => x.v > 0.01).sort((a, b) => b.v - a.v);
    this.lights.forEach((l, i) => {
      const x = ranked[i];
      if (!x || i >= 6) return void (l.intensity = 0);
      const [cx, cy] = centreOf(x.r);
      l.position.set(this.wx(cx), LAMP_AT, this.wz(cy));
      l.color.setHex(this.lit[x.r.id]?.needs ? LIGHT.needs : LIGHT.lamp);
      l.distance = 4.2;
      // Something running (or wanting Nikita) breathes on top of the steady glow of a connected room (#671).
      const busy = (this.lit[x.r.id]?.level ?? 0) >= 0.6 ? 0.16 : 0.04;
      l.intensity = x.v * 5 * (1 + busy * Math.sin(t * (busy > 0.1 ? 2.6 : 2) + i)) * (1 - 0.7 * day);
    });
    this.pools.forEach((m, i) => {
      const id = m.userData.room as string;
      const v = this.litNow.get(id) ?? 0;
      this.poolMat[i]!.opacity = v * 0.32 * (1 - 0.7 * day);
      this.poolMat[i]!.color.setHex(this.lit[id]?.needs ? LIGHT.needs : LIGHT.lamp);
    });
  }

  dispose() {
    this.gone = true;
    window.clearTimeout(this.shotTimer);
    this.cat?.dispose();
    cancelAnimationFrame(this.raf);
    for (const d of this.disposers.splice(0)) d();
    this.night?.dispose();
    this.falling?.dispose();
    this.vac?.dispose();
    this.around?.dispose();
    this.real?.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
    this.thr.remove();
    this.labelHost.replaceChildren();
  }
}

/** The convex hull of points (px), counter-clockwise in screen terms. */
export function hullOf(p: [number, number][]): [number, number][] {
  const pts = [...p].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (pts.length < 3) return pts;
  const cross = (o: [number, number], a: [number, number], b: [number, number]) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo: [number, number][] = [], hi: [number, number][] = [];
  for (const q of pts) {
    while (lo.length >= 2 && cross(lo[lo.length - 2]!, lo[lo.length - 1]!, q) <= 0) lo.pop();
    lo.push(q);
  }
  for (const q of pts.reverse()) {
    while (hi.length >= 2 && cross(hi[hi.length - 2]!, hi[hi.length - 1]!, q) <= 0) hi.pop();
    hi.push(q);
  }
  return [...lo.slice(0, -1), ...hi.slice(0, -1)];
}

/** Does a convex polygon touch a box [x0, y0, x1, y1]? (separating axes: the box's two and the polygon's edges) */
export function hullHits(h: [number, number][], b: [number, number, number, number]): boolean {
  if (!h.length) return false;
  const xs = h.map((p) => p[0]), ys = h.map((p) => p[1]);
  if (Math.max(...xs) < b[0] || Math.min(...xs) > b[2] || Math.max(...ys) < b[1] || Math.min(...ys) > b[3]) return false;
  const box: [number, number][] = [[b[0], b[1]], [b[2], b[1]], [b[2], b[3]], [b[0], b[3]]];
  for (let i = 0; i < h.length; i++) {
    const p = h[i]!, q = h[(i + 1) % h.length]!;
    const nx = q[1] - p[1], ny = p[0] - q[0];
    const proj = (v: [number, number]) => v[0] * nx + v[1] * ny;
    const hp = h.map(proj), bp = box.map(proj);
    if (Math.max(...hp) < Math.min(...bp) || Math.min(...hp) > Math.max(...bp)) return false;
  }
  return true;
}

/** For the page: can this browser draw it at all? */
export function canDraw3D(): boolean {
  try {
    const gl = document.createElement("canvas").getContext("webgl2");
    // Let go at once: a browser allows a page only so many contexts, and each holds memory until it is collected.
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
    return !!gl;
  } catch {
    return false;
  }
}
