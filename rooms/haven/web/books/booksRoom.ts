import * as THREE from "three";
import { DENVER } from "@ceo/engine/web/home/daylight.ts";
import { leafMaker, picture } from "@ceo/engine/web/home/leaves.ts";
import { BACK, OFFICE_SKIN, finishes, glazing, shell, snakeLeaves, type RoomKit } from "@ceo/engine/web/home/office.ts";
import { weatherOn, type OfficeSky } from "@ceo/engine/web/home/officeSky.ts";
import { fuse } from "@ceo/engine/web/kit3d.ts";
import type { Book } from "@ceo/desk/library.ts";
import { buildBands, type Bands } from "./bands.ts";
import { BOARD, DEEP, FOOT, PITCH, POST, type Case } from "./case.ts";

/**
 * The room the bookcase stands in (#1393): the same white plaster, grey boards and black window frames as the plants'
 * (office.ts), and against its wall a black steel case with a thin warm light under every shelf. A generic set drawn in
 * code: no plan, no address and no photo of the home is in the repo.
 */

/** The case's own light, shared by all it falls on: how many shelves, how wide, how bright. */
export type ShelfLight = { uCase: { value: THREE.Vector4 }; uLit: { value: number }; uTints: { value: THREE.Texture | null } };
export const shelfLight = (): ShelfLight => ({ uCase: { value: new THREE.Vector4(1, 1, 0, 0) }, uLit: { value: 1 }, uTints: { value: null } });

/** Under each shelf runs a strip of light. It falls down the backs of the books and the wall, and dies on the way. */
export function litByShelves(mat: THREE.MeshStandardMaterial, u: ShelfLight, more?: (s: THREE.WebGLProgramParametersWithUniforms) => void) {
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    more?.(s);
    s.vertexShader = s.vertexShader.replace("void main() {", "varying vec3 vCase;\nvoid main() {").replace("#include <project_vertex>", `#include <project_vertex>
      vec4 caseAt = vec4(transformed, 1.);
      #ifdef USE_INSTANCING
        caseAt = instanceMatrix * caseAt;
      #endif
      vCase = (modelMatrix * caseAt).xyz;`);
    s.fragmentShader = s.fragmentShader.replace("void main() {", `varying vec3 vCase; uniform vec4 uCase; uniform float uLit; uniform sampler2D uTints;
      vec3 shelfGlow() {
        float up = (vCase.y - ${FOOT.toFixed(4)}) / ${PITCH.toFixed(4)}, down = (1. - fract(up)) * ${PITCH.toFixed(4)}, over = vCase.y - (${FOOT.toFixed(4)} + uCase.x * ${PITCH.toFixed(4)});
        float side = smoothstep(uCase.y * .5 + .03, uCase.y * .5 - .02, abs(vCase.x)), deep = smoothstep(${(BACK + DEEP + 0.16).toFixed(4)}, ${(BACK + DEEP + 0.0).toFixed(4)}, vCase.z);
        float shelf = step(0., up) * step(up, uCase.x) * side * deep * (.10 + .55 * exp(-max(0., down - .02) / .10));
        // The strip on top washes up the wall.
        float gone = length(vec2(max(0., abs(vCase.x) - uCase.y * .5 + .06), max(0., over)));
        float wash = smoothstep(-.05, .02, over) * exp(-gone / .50) * .95 * deep;
        // Each stretch is lit in the colour of the series that stands there.
        vec4 own = texture2D(uTints, vec2(vCase.x / uCase.y + .5, (floor(up) + .5) / uCase.x));
        vec3 tint = mix(vec3(1., .74, .46), own.rgb / max(.3, max(own.r, max(own.g, own.b))) * .8 + vec3(.34, .26, .17), own.a * .62);
        return (tint * shelf + vec3(1., .70, .40) * wash) * uLit;
      }
      void main() {`).replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * shelfGlow();");
  };
}

export interface BooksRoom {
  group: THREE.Group;
  day: number;
  weather: OfficeSky;
  bed: THREE.Vector3;
  /** Builds the case to hold these books. */
  build(c: Case, books: readonly Book[]): void;
  /** The case's flowing light and its nanites. */
  readonly bands: Bands | null;
  step(x: number, t: number): void;
}

export function buildRoom(light: ShelfLight, now = new Date()): BooksRoom {
  const group = new THREE.Group(), std = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial(o);
  const add: RoomKit["add"] = (parent, geo, mat, x = 0, y = 0, z = 0, shadow = true) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = shadow;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  };
  const rod: RoomKit["rod"] = (parent, a, b, r, mat, shadow = true) => {
    const m = add(parent, new THREE.CylinderGeometry(r, r, a.distanceTo(b), 8), mat, 0, 0, 0, shadow);
    m.position.copy(a).lerp(b, 0.5);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
    return m;
  };
  const black = std({ color: 0x15161a, roughness: 0.42, metalness: 0.6 }), kit = { add, rod, black }, tex = finishes(), sh = shell(kit, { ...tex, now, over: DENVER });
  // The wall behind the case is a deep warm limewash, so the case is what glows.
  const plaster = std({ color: 0x5a4d43, roughness: 0.9, bumpMap: tex.plaster, bumpScale: 0.7 });
  litByShelves(plaster, light);
  const walls = new THREE.Group(), LEFT = -3.1, RIGHT = 1.72;
  group.add(walls);
  sh.floor(walls, LEFT, RIGHT);
  const back = new THREE.Group();
  back.position.z = BACK;
  walls.add(back);
  sh.wall(back, LEFT, RIGHT, [], plaster);
  {
    const { s, at } = sh.flank(walls, LEFT, -1);
    sh.wall(s, Math.min(at(0), at(9)), Math.max(at(0), at(9)), []);
  }
  {
    // The street's side: tall black windows, close by the case.
    const { s, at } = sh.flank(walls, RIGHT, 1), open = [[0.3, 1.9], [2.06, 3.66]] as const;
    sh.wall(s, 0, 9, open.map(([a, b]) => [at(a), at(b), 0.42, 2.5]));
    for (const [a, b] of open) {
      const w = new THREE.Group();
      w.position.set(at((a + b) / 2), 0, -0.03);
      s.add(w);
      glazing(kit, w, b - a, 0.42, 2.5, [0]);
      add(w, new THREE.BoxGeometry(b - a + 0.06, 0.03, 0.12), sh.white, 0, 0.41, 0.06, false);
    }
    add(walls, new THREE.PlaneGeometry(22, 9), sh.view("street").sky, RIGHT + 7.1, 2.6, BACK - 4, false);
  }
  const weather = weatherOn([sh.view("street")], sh.day), bed = new THREE.Vector3(0.42, 0, 0.62);
  {
    const g = new THREE.Group(), rim = new THREE.TorusGeometry(0.225, 0.052, 14, 60), p = rim.attributes.position as THREE.BufferAttribute;
    g.position.copy(bed);
    walls.add(g);
    add(g, new THREE.CylinderGeometry(0.225, 0.235, 0.045, 40), std({ color: 0x26262b, roughness: 1 }), 0, 0.0225, 0);
    for (let i = 0; i < p.count; i++) {
      const a = Math.atan2(p.getY(i), p.getX(i));
      p.setZ(i, p.getZ(i) * (1 + 0.1 * Math.sin(a * 9)) * (a < -0.9 && a > -2.2 ? 0.62 : 1));
    }
    rim.computeVertexNormals();
    add(g, rim, std({ color: 0x17171a, roughness: 1 }), 0, 0.058, 0).rotation.x = -Math.PI / 2;
  }
  // A rug to stand on, and a reading lamp leaning in from the left.
  {
    const rug = add(walls, new THREE.PlaneGeometry(2.5, 1.5), std({ roughness: 1, map: rugMap() }), 0.05, 0.004, 0.72, false), brass = std({ color: 0xb58a48, roughness: 0.32, metalness: 0.9 });
    rug.rotation.x = -Math.PI / 2;
    const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z), x = -1.62;
    add(walls, new THREE.CylinderGeometry(0.15, 0.16, 0.025, 48), black, x, 0.0125, 0.02);
    rod(walls, V(x, 0.02, 0.02), V(x, 1.28, 0.02), 0.009, brass);
    add(walls, new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(x, 1.28, 0.02), V(x + 0.04, 1.49, 0.03), V(x + 0.2, 1.58, 0.06), V(x + 0.36, 1.49, 0.1)]), 40, 0.009, 8), brass);
    const shade = add(walls, new THREE.CylinderGeometry(0.035, 0.13, 0.15, 48, 1, true), std({ color: 0x17181b, roughness: 0.4, metalness: 0.5, side: THREE.DoubleSide }), x + 0.36, 1.42, 0.1, false);
    add(walls, new THREE.SphereGeometry(0.038, 24, 16), new THREE.MeshBasicMaterial({ color: new THREE.Color(3.4, 2.5, 1.5) }), shade.position.x, 1.38, 0.1, false);
  }
  fuse(walls);

  /* ── the case ── */
  const wind = { value: 0 }, steel = std({ color: 0x121316, roughness: 0.46, metalness: 0.55 }), board = std({ color: 0x1a1b1f, roughness: 0.5, metalness: 0.35 }), strip = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.1, 1.3, 0.62) }), leaf = leafMaker(wind)(OFFICE_SKIN.snake(), { roughness: 0.5 });
  const rear = std({ color: 0x33251c, roughness: 0.8, emissive: 0xffa23c, emissiveIntensity: 0.55, emissiveMap: netMap() });
  litByShelves(rear, light);
  litByShelves(board, light);
  let stand: THREE.Group | null = null, bands: Bands | null = null;
  const build = (c: Case, books: readonly Book[]) => {
    if (stand) {
      stand.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
      group.remove(stand);
    }
    const g = (stand = new THREE.Group()), w = c.width, top = FOOT + c.rows * PITCH, zf = DEEP / 2;
    g.position.z = BACK + DEEP / 2 + 0.004;
    bands?.dispose();
    bands = buildBands(c, books);
    g.add(bands.group);
    light.uCase.value.set(c.rows, w, 0, 0);
    light.uTints.value = bands.tints;
    // Broad posts the light can climb, a foot set back, and a deep head.
    for (const s of [-1, 1]) add(g, new THREE.BoxGeometry(POST, top, DEEP), steel, s * (w / 2 + POST / 2), top / 2, 0, false);
    add(g, new THREE.BoxGeometry(w, FOOT - 0.01, DEEP - 0.04), steel, 0, FOOT / 2, -0.002, false);
    add(g, new THREE.BoxGeometry(w + POST * 2 + 0.024, 0.08, DEEP + 0.022), steel, 0, top + 0.036, 0, false);
    add(g, new THREE.BoxGeometry(w, top - FOOT, 0.006), rear, 0, (top + FOOT) / 2, -zf + 0.002, false);
    for (let r = 0; r < c.rows; r++) {
      const y = FOOT + r * PITCH;
      add(g, new THREE.BoxGeometry(w, BOARD, DEEP - 0.004), board, 0, y + BOARD / 2, 0, false);
      if (r > 0) add(g, new THREE.BoxGeometry(w - 0.02, 0.004, 0.008), strip, 0, y - 0.002, zf - 0.016, false);
    }
    add(g, new THREE.BoxGeometry(w - 0.02, 0.004, 0.008), strip, 0, top - 0.007, zf - 0.016, false);
    add(g, new THREE.BoxGeometry(w - 0.1, 0.006, 0.01), strip, 0, top + 0.08, -zf + 0.03, false);
    // On top: a snake plant in a black pot, and nothing else.
    const pot = new THREE.Group();
    pot.position.set(w * 0.36, top + 0.076, 0.01);
    pot.scale.setScalar(0.78);
    g.add(pot);
    add(pot, new THREE.CylinderGeometry(0.105, 0.085, 0.15, 40), std({ color: 0x17181b, roughness: 0.55 }), 0, 0.075, 0);
    snakeLeaves(pot, leaf);
    // What stands in front is drawn first, so nobody pays for the wall behind it.
    g.traverse((o) => void (o.renderOrder = -4));
    group.add(g);
  };
  return { group, day: sh.day, weather, bed, build, get bands() { return bands; }, step(x, t) { sh.step(x); wind.value = t; } };
}

/** Fine gold lines between points of light, set into the back of the case. */
const netMap = () => {
  const t = picture(2048, 2048, (x, w, h) => {
    x.fillStyle = "#000";
    x.fillRect(0, 0, w, h);
    const r = (n: number) => Math.abs(Math.sin(n * 127.1) * 43758.5453) % 1, at = Array.from({ length: 420 }, (_, i) => [r(i) * w, r(i + 500) * h, r(i + 900)] as const);
    x.lineWidth = 1.6;
    at.forEach((a, i) => at.slice(i + 1).forEach((b) => {
      const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
      if (d > 150) return;
      x.strokeStyle = `rgba(255,255,255,${0.5 * (1 - d / 150)})`;
      x.beginPath();
      x.moveTo(a[0], a[1]);
      x.lineTo(b[0], b[1]);
      x.stroke();
    }));
    for (const [px, py, s] of at) {
      const g = x.createRadialGradient(px, py, 0, px, py, 5 + s * 9);
      g.addColorStop(0, "rgba(255,255,255,1)");
      g.addColorStop(0.3, "rgba(255,255,255,.35)");
      g.addColorStop(1, "rgba(255,255,255,0)");
      x.fillStyle = g;
      x.fillRect(px - 16, py - 16, 32, 32);
    }
  });
  t.anisotropy = 4;
  return t;
};

/** A dark wool rug: a deep field, a narrow gold border, and the weave. */
const rugMap = () =>
  picture(1024, 614, (x, w, h) => {
    x.fillStyle = "#1c2430";
    x.fillRect(0, 0, w, h);
    x.strokeStyle = "#a07c42";
    for (const [i, l] of [[30, 7], [46, 2], [86, 2]] as const) {
      x.lineWidth = l;
      x.strokeRect(i, i, w - i * 2, h - i * 2);
    }
    x.lineWidth = 1.5;
    x.strokeStyle = "rgba(160,124,66,.55)";
    for (let k = 1; k < 6; k++) {
      x.beginPath();
      x.moveTo(w / 2 - k * 66, h / 2);
      x.lineTo(w / 2, h / 2 - k * 36);
      x.lineTo(w / 2 + k * 66, h / 2);
      x.lineTo(w / 2, h / 2 + k * 36);
      x.closePath();
      x.stroke();
    }
    for (let y = 0; y < h; y += 2) {
      x.fillStyle = `rgba(0,0,0,${0.1 + 0.12 * ((y * 7) % 3)})`;
      x.fillRect(0, y, w, 1);
    }
  });

/** A soft round of light, for a glow laid over the picture. */
export const glowMap = () =>
  picture(128, 128, (x) => {
    const g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(0.35, "rgba(255,255,255,.32)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    x.fillStyle = g;
    x.fillRect(0, 0, 128, 128);
  });
