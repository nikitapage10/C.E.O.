import { liteStep } from "@ceo/engine/web/lite.ts";
import { canvasDpr, dprGuard } from "@ceo/engine/web/phone.ts";
import { BENCH, OFFICE_SKIN, finishes, greenLamp, snakeLeaves, zzLeaves } from "@ceo/engine/web/home/office.ts";
import * as THREE from "three";
import { readyFirst } from "./readyFirst.ts";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";

import type { PlantId } from "../../../api/_haven/plantShape.ts";
import { Leaves, V, clamp, leafGeo, leafMaker, lerp, picture, reseed, rnd, veins } from "@ceo/engine/web/home/leaves.ts";
import { isHouse } from "./plantCrest.ts";
import { buildLost, swiss, lostKind, type Lost, type LostKind } from "./plantLost.ts";
import { createAct, type Act } from "./plantActs.ts";
import { wither, type Skin } from "./plantProps.ts";
import type { OfficeWall } from "@ceo/engine/web/home/officePlan.ts";
import { OFFICE_X, buildRooms, catRounds } from "./plantRooms.ts";
import type { SkyLook } from "./skyNow.ts";
import { movers, weld } from "./plantWeld.ts";
import { createStage, hasHouse, type Stage, type StageId } from "./plantStage.ts";

/**
 * The plant cabinet (#1352): one lit wire cabinet with three plants and a humidifier, and the office pair on a black table.
 * Every pot hides a water reservoir. The slit on its front shows how much should be left (an estimate from the
 * last fill; dark until one is known). Opening a plant blacks the room out and lights that noble alone on a stage of its
 * own (plantStage.ts), its pot turned to glass. A dry plant hangs its leaves; filling
 * it pours water in and they lift again. Everything is drawn in code: no photo of the real ones is in the repo.
 */

export type Place = "cabinet" | "office";
export interface SceneHooks {
  /** A plant was tapped, or the room round it (null). */
  onPick?: (id: PlantId | null) => void;
  /** After every frame, for the labels. */
  onFrame?: () => void;
}
interface Pot {
  r: number;
  h: number;
  shell: THREE.MeshPhysicalMaterial;
  inner: THREE.Group;
  pool: THREE.Mesh;
  water: THREE.MeshPhysicalMaterial;
  gauge: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  open: number;
}
interface Plant {
  id: PlantId;
  g: THREE.Group;
  pot: Pot | null;
  mat: THREE.Material | null;
  hit: THREE.Mesh;
  level: number;
  want: number;
  /** False until a fill is known: the gauge stays dark. */
  known: boolean;
  droop: number;
}
type Point = [number, number, number];
const SKIN = {
  pothos: () => picture(256, 320, (x, w, h) => {
    x.fillStyle = "#2f7a35"; x.fillRect(0, 0, w, h);
    // Marbling: cream and lime flecks that run outward along the veins.
    for (let i = 0; i < 900; i++) {
      const s = rnd() > 0.5 ? 1 : -1, r = rnd(), y = rnd(0, h), l = rnd(6, 46), p = Math.sin(y * 0.021 + s * 2) + Math.sin(r * 9 + s);
      if (p < 0.1) continue;
      x.strokeStyle = ["rgba(226,232,170,.62)", "rgba(186,212,108,.5)", "rgba(240,240,205,.55)"][(rnd() * 3) | 0]!;
      x.lineWidth = rnd(1, 6);
      const px = w / 2 + s * r * w * 0.5;
      x.beginPath(); x.moveTo(px, y); x.lineTo(px + s * l, y - l * 0.75); x.stroke();
    }
    veins(x, w, h, 7, "rgba(200,220,140,.35)", 1.4, 0.24);
  }),
  philodendron: () => picture(256, 320, (x, w, h) => {
    const g = x.createLinearGradient(0, 0, w, 0);
    g.addColorStop(0, "#1c4d2b"); g.addColorStop(0.5, "#2a6b35"); g.addColorStop(1, "#1a4627");
    x.fillStyle = g; x.fillRect(0, 0, w, h);
    veins(x, w, h, 8, "rgba(120,170,100,.32)", 1.6, 0.3);
    // The lime flash down the middle, torn at its edges.
    x.fillStyle = "#c3d849"; x.beginPath(); x.moveTo(w * 0.5, h);
    for (let y = h; y > 0; y -= 9) x.lineTo(w * (0.5 - 0.02 - 0.085 * Math.abs(Math.sin(y * 0.012 + 0.6)) * rnd(0.5, 1.2)), y);
    for (let y = 0; y < h; y += 9) x.lineTo(w * (0.5 + 0.015 + 0.07 * Math.abs(Math.sin(y * 0.016)) * rnd(0.4, 1.3)), y);
    x.fill();
  }),
  fig: () => picture(320, 400, (x, w, h) => {
    const g = x.createLinearGradient(0, h, 0, 0);
    g.addColorStop(0, "#23593a"); g.addColorStop(1, "#1d4c36");
    x.fillStyle = g; x.fillRect(0, 0, w, h);
    for (let i = 0; i < 500; i++) { x.fillStyle = rnd() > 0.5 ? "rgba(70,130,80,.12)" : "rgba(8,34,24,.14)"; x.beginPath(); x.ellipse(rnd(0, w), rnd(0, h), rnd(4, 22), rnd(3, 12), rnd(0, 3), 0, 7); x.fill(); }
    veins(x, w, h, 6, "rgba(176,206,120,.75)", 2.2, 0.17);
    x.strokeStyle = "rgba(150,190,110,.22)"; x.lineWidth = 1;
    for (let i = 0; i < 90; i++) { const px = rnd(0, w), py = rnd(0, h); x.beginPath(); x.moveTo(px, py); x.lineTo(px + rnd(-26, 26), py + rnd(-26, 26)); x.stroke(); }
  }),
  /** The same leaf after a fight: three claw marks through it, a piece out of the side, and brown where it healed. */
  figTorn: () => picture(320, 400, (x, w, h) => {
    x.drawImage(SKIN.fig().image as HTMLCanvasElement, 0, 0);
    const claws = [0, 1, 2].map((i) => [w * (0.6 + i * 0.12), h * (0.2 + i * 0.05), w * (0.24 + i * 0.12), h * (0.5 + i * 0.06)] as const);
    const slash = ([a, b, c, d]: (typeof claws)[number], wide: number) => { x.beginPath(); x.moveTo(a, b); x.quadraticCurveTo((a + c) / 2 + wide, (b + d) / 2 + wide, c, d); x.quadraticCurveTo((a + c) / 2 - wide, (b + d) / 2 - wide, a, b); x.fill(); };
    const bite = (r: number) => { x.beginPath(); for (const [px, py, k] of [[0.02, 0.36, 1], [0.05, 0.46, 0.8], [0, 0.55, 0.9]] as const) { x.moveTo(w * px + r * k, h * py); x.arc(w * px, h * py, r * k, 0, 7); } x.fill(); };
    x.fillStyle = "#7a4d24"; for (const c of claws) slash(c, 26); bite(62);
    x.globalCompositeOperation = "destination-out"; for (const c of claws) slash(c, 15); bite(50);
  }),
};

/* ── leaf outlines ── */
const SHAPE = {
  heart: { w: (t: number) => 0.47 * Math.pow(Math.sin(Math.PI * (0.27 + 0.73 * t)), 0.82) * (1 - 0.3 * Math.pow(t, 6)), lobe: 0.2, fold: 0.2, curl: 0.34 },
  fig: { w: (t: number) => 0.13 + 0.26 * Math.pow(Math.sin(Math.PI * Math.min(1, 0.1 + t * 0.93)), 0.7) * (0.62 + 0.75 * t) - 0.13 * Math.pow(t, 14) - 0.05 * Math.exp(-((t - 0.3) ** 2) / 0.02), lobe: 0.05, fold: 0.2, curl: 0.3, wave: 0.035 },
};
/** Where a recording has got to, and whether it is running. */
export type TaleClock = () => { t: number; on: boolean };
export interface Telling { key: string; clock: TaleClock; cues?: Readonly<Record<string, number>>; secs: number }
export type PlantScene = ReturnType<typeof createPlants>;

export function createPlants(host: HTMLElement, hooks: SceneHooks = {}, windows: OfficeWall | null = null) {
  reseed();
  const canvas = document.createElement("canvas");
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const gl = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  gl.setPixelRatio(canvasDpr());
  gl.toneMapping = THREE.ACESFilmicToneMapping;
  gl.toneMappingExposure = 1.08;
  gl.shadowMap.enabled = true;
  gl.shadowMap.type = THREE.PCFShadowMap;
  // The shadows are drawn on every other picture: nothing here moves fast enough to tell, and they are half the work.
  gl.shadowMap.autoUpdate = false;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x07080b);
  const fog = (scene.fog = new THREE.Fog(0x07080b, 4.2, 9));
  const pm = new THREE.PMREMGenerator(gl);
  scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.13;
  pm.dispose();
  const cam = new THREE.PerspectiveCamera(27, 1, 0.1, 20);

  const M = {
    black: new THREE.MeshStandardMaterial({ color: 0x15161a, roughness: 0.42, metalness: 0.6 }),
    liner: new THREE.MeshStandardMaterial({ color: 0xdfe3e6, roughness: 0.5 }),
    soil: new THREE.MeshStandardMaterial({ color: 0x6b3f28, roughness: 1 }),
    lid: new THREE.MeshStandardMaterial({ color: 0x2e2522, roughness: 0.55 }),
    stem: new THREE.MeshStandardMaterial({ color: 0x6f8f3e, roughness: 0.6 }),
    vine: new THREE.MeshStandardMaterial({ color: 0xb5792f, roughness: 0.6 }),
    bark: new THREE.MeshStandardMaterial({ color: 0x5c4030, roughness: 0.9 }),
    sheath: new THREE.MeshStandardMaterial({ color: 0xe8855a, roughness: 0.5, emissive: 0x6b2410, emissiveIntensity: 0.35 }),
    tube: new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 2.55, 2.75) }),
    cord: new THREE.MeshStandardMaterial({ color: 0x24252a, roughness: 0.9 }),
  };
  const add = (parent: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0, shadow = true) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = shadow; m.receiveShadow = true;
    parent.add(m);
    return m;
  };
  const rod = (parent: THREE.Object3D, a: THREE.Vector3, b: THREE.Vector3, r: number, mat: THREE.Material, shadow = true) => {
    const m = add(parent, new THREE.CylinderGeometry(r, r, a.distanceTo(b), 8), mat, 0, 0, 0, shadow);
    m.position.copy(a).lerp(b, 0.5);
    m.quaternion.setFromUnitVectors(V(0, 1, 0), b.clone().sub(a).normalize());
    return m;
  };
  const tube = (parent: THREE.Object3D, pts: THREE.Vector3[], r: number, mat: THREE.Material, n = 40) => add(parent, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), n, r, 6), mat);

  /* ── the room: a plaster wall and a grey wood floor, seen by the cabinet's own light ── */
  const { plaster, boards } = finishes();
  const rooms = buildRooms({ add, rod, black: M.black }, { plaster, boards, windows });
  scene.add(rooms.cabinet, rooms.office);

  const wind = { value: 0 }, leafMat = leafMaker(wind);

  /* ── a pot with its hidden reservoir ── */
  const WATER = new THREE.Color(0x3fb4ff), LOW = new THREE.Color(0xff9a4a);
  const GAUGE = "varying vec2 vUv; void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}";
  const gaugeMat = () => new THREE.ShaderMaterial({
    transparent: true, uniforms: { uLevel: { value: 1 }, uTime: wind, uCol: { value: WATER.clone() }, uOn: { value: 1 } }, vertexShader: GAUGE,
    fragmentShader: `uniform float uLevel,uTime,uOn; uniform vec3 uCol; varying vec2 vUv;
      void main(){
        vec2 q=abs(vUv-.5)*vec2(1.,8.); float d=length(max(q-vec2(0.,3.5),0.)); float a=1.-smoothstep(.40,.5,max(d,q.x)); if(a<.01)discard;
        float top=uLevel+.012*sin(uTime*2.2+vUv.x*5.); float w=1.-smoothstep(top-.012,top+.012,vUv.y);
        float line=exp(-pow((vUv.y-top)*38.,2.));
        vec3 c=mix(vec3(.015,.02,.028),uCol*(.75+.9*vUv.y)*1.5,w)+uCol*line*1.3;
        gl_FragColor=vec4(c,a*uOn);
        #include <colorspace_fragment>
      }`,
  });
  function pot(parent: THREE.Object3D, { r, h, color, taper = 0.84, rough = 0.4 }: { r: number; h: number; color: number; taper?: number; rough?: number }): Pot {
    const g = new THREE.Group(); parent.add(g);
    const prof = [[0, 0], [r * taper * 0.86, 0], [r * taper * 0.97, h * 0.05], [lerp(r * taper, r, 0.45), h * 0.4], [r, h * 0.97], [r * 0.985, h], [r * 0.93, h], [r * 0.92, h * 0.9]].map(([x, y]) => new THREE.Vector2(x!, y!));
    const shell = new THREE.MeshPhysicalMaterial({ color, roughness: rough, clearcoat: 0.25, clearcoatRoughness: 0.5, side: THREE.DoubleSide });
    add(g, new THREE.LatheGeometry(prof, 56), shell);
    const soil = add(g, new THREE.CircleGeometry(r * 0.925, 40), M.soil, 0, h * 0.9, 0);
    soil.rotation.x = -Math.PI / 2;
    const crumbs = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), M.soil, 130), m4 = new THREE.Matrix4();
    for (let i = 0; i < 130; i++) { const a = rnd(0, 6.28), d = r * 0.88 * Math.sqrt(rnd()), s = rnd(0.002, 0.007); crumbs.setMatrixAt(i, m4.makeScale(s, s, s).setPosition(Math.cos(a) * d, h * 0.9, Math.sin(a) * d)); }
    g.add(crumbs);
    // The filler lid at the front edge of the soil.
    const lid = add(g, new THREE.CylinderGeometry(r * 0.4, r * 0.4, 0.006, 32), M.lid, 0, h * 0.905, r * 0.66);
    lid.scale.z = 0.5;
    // What the pot hides: the roots' soil, and the water under and round it.
    const inner = new THREE.Group(); g.add(inner); inner.visible = false;
    const roots = add(inner, new THREE.CylinderGeometry(r * 0.72, r * 0.6, h * 0.62, 40), M.soil, 0, h * 0.58, 0, false);
    roots.renderOrder = 1;
    const water = new THREE.MeshPhysicalMaterial({ color: WATER, transparent: true, opacity: 0.62, roughness: 0.08, emissive: WATER, emissiveIntensity: 0.55, depthWrite: false });
    const pool = add(inner, new THREE.CylinderGeometry(r * 0.88, r * taper * 0.86, 1, 48).translate(0, 0.5, 0), water, 0, h * 0.04, 0, false);
    pool.renderOrder = 2;
    const gauge = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.985, r * (taper + 0.045), h * 0.62, 12, 1, true, -0.075 * (0.15 / r), 0.15 * (0.15 / r)), gaugeMat());
    gauge.position.y = h * 0.44; gauge.scale.set(1.012, 1, 1.012); g.add(gauge);
    return { r, h, shell, inner, pool, water, gauge, open: 0 };
  }

  /* ── the cabinet ── */
  const W = 0.96, D = 0.46, H = 1.82, SHELF = 0.42;
  const cab = new THREE.Group(); scene.add(cab);
  for (const x of [-1, 1]) for (const z of [-1, 1]) {
    rod(cab, V((x * W) / 2, 0.06, (z * D) / 2), V((x * W) / 2, H, (z * D) / 2), 0.0125, M.black);
    for (let y = 0.12; y < H; y += 0.05) add(cab, new THREE.TorusGeometry(0.0128, 0.0011, 5, 14), M.black, (x * W) / 2, y, (z * D) / 2, false).rotation.x = Math.PI / 2;
    const wheel = add(cab, new THREE.CylinderGeometry(0.03, 0.03, 0.018, 20), M.black, (x * W) / 2, 0.03, (z * D) / 2); wheel.rotation.z = Math.PI / 2;
  }
  const wires = (y: number, solid: boolean) => {
    const pts: THREE.Vector3[] = [];
    const L = (a: THREE.Vector3, b: THREE.Vector3) => pts.push(a, b);
    for (const e of [0, -0.032]) {
      for (const z of [-1, 1]) L(V(-W / 2, y + e, (z * D) / 2), V(W / 2, y + e, (z * D) / 2));
      for (const x of [-1, 1]) L(V((x * W) / 2, y + e, -D / 2), V((x * W) / 2, y + e, D / 2));
    }
    for (const z of [-1, 1]) for (let i = 0; i < 28; i++) { const a = -W / 2 + (i * W) / 28; L(V(a, y - (i % 2) * 0.032, (z * D) / 2), V(a + W / 28, y - ((i + 1) % 2) * 0.032, (z * D) / 2)); }
    if (!solid) for (let i = 1; i < 34; i++) L(V(-W / 2 + (i * W) / 34, y, -D / 2), V(-W / 2 + (i * W) / 34, y, D / 2));
    const im = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.0023, 0.0023, 1, 5), M.black, pts.length / 2), q = new THREE.Quaternion();
    for (let i = 0; i < pts.length; i += 2) { const a = pts[i]!, b = pts[i + 1]!, d = b.clone().sub(a), l = d.length(); im.setMatrixAt(i / 2, new THREE.Matrix4().compose(a.clone().lerp(b, 0.5), q.setFromUnitVectors(V(0, 1, 0), d.normalize()).clone(), V(1, l, 1))); }
    cab.add(im);
  };
  wires(0.13, false); wires(SHELF, true); wires(H - 0.02, false);
  add(cab, new THREE.BoxGeometry(W - 0.03, 0.006, D - 0.02), M.liner, 0, SHELF + 0.004, 0);
  // The grow lights: a hooded bar under the top, and a strip up the right-hand back post.
  add(cab, new THREE.BoxGeometry(W * 0.88, 0.045, 0.1), M.black, 0, H - 0.09, -0.02);
  add(cab, new THREE.BoxGeometry(W * 0.84, 0.012, 0.05), M.tube, 0, H - 0.118, -0.02, false);
  add(cab, new THREE.BoxGeometry(0.014, 1.05, 0.014), M.tube, W / 2 - 0.035, 1.12, -D / 2 + 0.03, false);
  // The clip fan, top left.
  const fan = new THREE.Group(); fan.position.set(-W / 2 + 0.12, 1.55, -0.1); fan.rotation.set(0.15, 0.5, 0); cab.add(fan);
  for (const r of [0.088, 0.066, 0.044, 0.022]) add(fan, new THREE.TorusGeometry(r, 0.0022, 6, 40), M.black, 0, 0, 0.02);
  for (let i = 0; i < 14; i++) { const a = (i / 14) * 6.283; rod(fan, V(0, 0, 0.022), V(Math.cos(a) * 0.088, Math.sin(a) * 0.088, 0.018), 0.0012, M.black, false); }
  add(fan, new THREE.TorusGeometry(0.09, 0.009, 8, 44), M.black);
  const blades = new THREE.Group(); fan.add(blades);
  for (let i = 0; i < 4; i++) { const b = add(blades, new THREE.CircleGeometry(0.078, 12, 0, 1.0), new THREE.MeshStandardMaterial({ color: 0x3c4658, roughness: 0.5, side: THREE.DoubleSide })); b.rotation.set(0.25, 0, (i * Math.PI) / 2); }
  rod(cab, V(-W / 2 + 0.01, 1.42, -0.18), fan.position.clone().add(V(0, -0.05, -0.02)), 0.007, M.black);
  // The clear cover: thin film that only shows at its folds and edges, with its cloth ties.
  const film = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uK: { value: 1 } },
    vertexShader: "varying vec2 vUv; varying vec3 vP; void main(){vUv=uv;vec4 w=modelMatrix*vec4(position,1.);vP=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}",
    fragmentShader: `uniform float uK; varying vec2 vUv; varying vec3 vP;
      float h(vec2 p){return fract(sin(dot(p,vec2(41.3,289.1)))*43758.5);} float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y);}
      void main(){
        vec3 v=normalize(cameraPosition-vP);
        float f=n(vUv*vec2(7.,3.)+n(vUv*vec2(3.,9.))*2.2); float crease=pow(1.-abs(f-.5)*2.,16.);
        float slant=smoothstep(.02,.0,abs(fract((vUv.x*.7+vUv.y*.5+v.x*.35)*1.05)-.5)-.055)*.05;
        float edge=pow(abs(vUv.x-.5)*2.,18.)*.2+pow(abs(vUv.y-.5)*2.,30.)*.2;
        float a=(.012+crease*.10+slant+edge)*uK; gl_FragColor=vec4(vec3(.86,.93,1.),a);
      }`,
  });
  const pane = (w: number, h: number, x: number, y: number, z: number, ry: number) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), film); m.position.set(x, y, z); m.rotation.y = ry; m.renderOrder = 6; cab.add(m); };
  pane(W + 0.03, H - 0.1, 0, H / 2 + 0.05, D / 2 + 0.02, 0);
  pane(D + 0.03, H - 0.1, -W / 2 - 0.018, H / 2 + 0.05, 0, Math.PI / 2);
  pane(D + 0.03, H - 0.1, W / 2 + 0.018, H / 2 + 0.05, 0, Math.PI / 2);
  const tie = new THREE.MeshStandardMaterial({ color: 0xe9e4da, roughness: 0.9, transparent: true, opacity: 0.5 });
  for (const x of [-W / 2 + 0.05, W / 2 - 0.05]) add(cab, new THREE.BoxGeometry(0.02, H - 0.12, 0.002), tie, x, H / 2 + 0.05, D / 2 + 0.024, false);

  /* ── lights ── */
  const grow = new THREE.SpotLight(0xf4f2ff, 10.5, 4.5, 0.74, 0.95, 1.7);
  grow.position.set(0, H + 0.42, 0.2); grow.target.position.set(0, 0.4, -0.03);
  grow.castShadow = true; grow.shadow.mapSize.set(2048, 2048); grow.shadow.bias = -0.0006; grow.shadow.normalBias = 0.012; grow.shadow.radius = 4;
  grow.shadow.camera.near = 0.5;
  scene.add(grow, grow.target);
  // The bar itself would shade everything from a lamp over it, so the hood and the top stay out of the shadow pass.
  // Nor do the frame and the fan throw their long bars across the wall: only the shelves, the pots and the leaves shade.
  cab.traverse((o) => { if (o instanceof THREE.Mesh) o.castShadow = false; });
  const side = new THREE.PointLight(0xe6ecff, 0.85, 2.4, 1.7); side.position.set(W / 2 - 0.08, 1.15, 0.12); scene.add(side);
  const fill = new THREE.PointLight(0xffd9b0, 0.62, 6, 1.6); fill.position.set(-1.1, 1.7, 2.1); scene.add(fill);
  const lampG = new THREE.PointLight(0x39ff7a, 0.5, 2.4, 1.7); lampG.position.set(0.6, 1.5, 1.4); scene.add(lampG);
  const lampW = new THREE.SpotLight(0xffdcb4, 7, 4, 0.42, 1, 1.7); lampW.position.set(3.6, 2.9, 1.5); lampW.target.position.set(-0.3, 0, 1.1);
  lampW.castShadow = true; lampW.shadow.mapSize.set(1024, 1024); lampW.shadow.bias = -0.0008; lampW.shadow.normalBias = 0.012; scene.add(lampW, lampW.target);
  const glowTex = picture(128, 128, (x) => { const g = x.createRadialGradient(64, 64, 0, 64, 64, 64); g.addColorStop(0, "rgba(255,255,255,1)"); g.addColorStop(0.35, "rgba(255,255,255,.32)"); g.addColorStop(1, "rgba(255,255,255,0)"); x.fillStyle = g; x.fillRect(0, 0, 128, 128); });
  const glow = (x: number, y: number, z: number, w: number, h: number, c: number, o: number) => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: c, opacity: o, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); s.position.set(x, y, z); s.scale.set(w, h, 1); s.renderOrder = 7; scene.add(s); return s; };
  glow(0, H - 0.13, 0.02, 1.5, 0.42, 0xdfe2ff, 0.16);
  glow(W / 2 - 0.035, 1.12, -D / 2 + 0.05, 0.22, 1.5, 0xdfe6ff, 0.2);

  /* ── the plants ── */
  const P = {} as Record<PlantId, Plant>;
  const holder = (x: number, y: number, z: number) => { const g = new THREE.Group(); g.position.set(x, y, z); scene.add(g); return g; };
  const keep = (id: PlantId, g: THREE.Group, p: Pot | null, mat: THREE.Material | null, look: THREE.Vector3, r: number) => {
    const hit = new THREE.Mesh(new THREE.SphereGeometry(r, 10, 8), new THREE.MeshBasicMaterial({ visible: false }));
    hit.position.copy(look); hit.userData.id = id; scene.add(hit);
    P[id] = { id, g, pot: p, mat, hit, level: 1, want: 1, known: false, droop: 0 };
  };
  const heart = leafGeo(SHAPE.heart, 12, 18);

  // A trailing plant: a crown of leaves over the pot, and vines that spill over the rim.
  function trailing(g: THREE.Group, p: Pot, mat: THREE.Material, { crown, size, vines, stem, sheaths }: { crown: number; size: number; vines: Point[][]; stem: THREE.Material; sheaths?: boolean }) {
    const L = new Leaves(), top = p.h * 0.9;
    for (let i = 0; i < crown; i++) {
      const a = i * 2.4 + rnd(-0.3, 0.3), k = Math.sqrt((i + 0.5) / crown), out = V(Math.cos(a), 0, Math.sin(a));
      const root = out.clone().multiplyScalar(p.r * 0.4 * k).setY(top), tip = out.clone().multiplyScalar(p.r * (0.35 + 0.85 * k)).setY(top + lerp(0.15, 0.045, k) + rnd(-0.015, 0.02));
      tube(g, [root, root.clone().lerp(tip, 0.5).add(V(0, 0.03, 0)), tip], 0.0021, stem, 8);
      L.put(tip, out.clone().add(V(rnd(-0.3, 0.3), lerp(0.25, -0.75, k), rnd(-0.3, 0.3))), out.clone().multiplyScalar(lerp(0.3, 0.9, k)).add(V(0, 1, 0.35)), size * rnd(0.75, 1.1), rnd(0.8, 1.15));
    }
    for (const v of vines) {
      const c = new THREE.CatmullRomCurve3(v.map((q) => V(...q)));
      add(g, new THREE.TubeGeometry(c, 60, 0.0026, 6), stem);
      const len = c.getLength(), n = Math.max(2, Math.round(len / (size * 0.55)));
      for (let i = 1; i <= n; i++) {
        const t = i / n, at = c.getPointAt(Math.min(1, t)), along = c.getTangentAt(Math.min(1, t)), s = i % 2 ? 1 : -1;
        const sideways = along.clone().cross(V(0, 0, 1)).normalize().multiplyScalar(s);
        const tip = at.clone().addScaledVector(sideways, size * 0.24).add(V(0, 0.008, 0.02));
        rod(g, at, tip, 0.0014, stem, false);
        L.put(tip, sideways.multiplyScalar(0.75).add(V(0, -0.8, 0.25)).addScaledVector(along, 0.25), V(rnd(-0.25, 0.25), 0.35, 1), size * lerp(1.02, 0.6, t) * rnd(0.85, 1.12), rnd(0.85, 1.2));
        if (sheaths && i % 3 === 0) { const sh = add(g, new THREE.ConeGeometry(0.0045, 0.05, 7), M.sheath, at.x, at.y, at.z); sh.quaternion.setFromUnitVectors(V(0, 1, 0), along.clone().multiplyScalar(0.7).add(V(0, 0.3, 0.6)).normalize()); }
      }
    }
    L.build(g, heart, mat);
  }

  const cords = new THREE.Group(), high = holder(0.27, 1.2, 0.0);
  { // Marble pothos: top left, hung on cords.
    const g = holder(-0.27, 1.16, 0.02).add(cords), p = pot(g, { r: 0.088, h: 0.15, color: 0xcfb9a8, taper: 0.86 }), mat = leafMat(SKIN.pothos());
    for (let i = 0; i < 4; i++) { const a = Math.PI / 4 + (i * Math.PI) / 2, x = Math.cos(a), z = Math.sin(a); tube(cords, [V(0, -0.004, 0), V(x * 0.082, 0.012, z * 0.082), V(x * 0.096, 0.13, z * 0.096), V(x * 0.05, 0.36, z * 0.05), V(0, 0.51, 0)], 0.0018, M.cord, 24); }
    trailing(g, p, mat, { crown: 24, size: 0.092, stem: M.stem, vines: [
      [[-0.07, 0.14, 0.04], [-0.12, 0.13, 0.08], [-0.14, 0.02, 0.1], [-0.125, -0.12, 0.1], [-0.15, -0.26, 0.09]],
      [[0.05, 0.14, 0.06], [0.09, 0.15, 0.1], [0.105, 0.05, 0.12], [0.085, -0.08, 0.12]],
      [[0.02, 0.15, 0.0], [0.03, 0.27, 0.03], [0.1, 0.37, 0.03], [0.21, 0.4, 0.02], [0.3, 0.36, 0.03]],
    ] });
    keep("pothos", g, p, mat, V(-0.27, 1.27, 0.04), 0.2);
  }
  { // Philodendron: top right, on a round bracket.
    const g = holder(0.27, 1.2, 0.0), p = pot(g, { r: 0.094, h: 0.14, color: 0xd9d6d1, taper: 0.88 }), mat = leafMat(SKIN.philodendron());
    add(cab, new THREE.CylinderGeometry(0.115, 0.115, 0.012, 40), M.black, 0.27, 1.193, 0);
    rod(cab, V(0.36, 1.19, -0.07), V(0.36, H - 0.03, -0.07), 0.011, M.black);
    trailing(g, p, mat, { crown: 30, size: 0.1, stem: M.vine, sheaths: true, vines: [
      [[0.06, 0.13, 0.06], [0.1, 0.13, 0.1], [0.115, 0.03, 0.12], [0.095, -0.09, 0.12], [0.11, -0.2, 0.11], [0.1, -0.27, 0.11]],
      [[-0.06, 0.13, 0.07], [-0.1, 0.12, 0.12], [-0.105, 0.02, 0.13], [-0.085, -0.1, 0.13]],
      [[0.0, 0.15, 0.02], [-0.03, 0.29, 0.02], [-0.1, 0.37, 0.05], [-0.17, 0.33, 0.07]],
    ] });
    // One vine up the bracket and along the top in swags, like a ribbon hung for a party. It holds on to the cabinet, so it
    // is a group of its own, and it stays inside: under the top wires, behind the clear front, no lower than Lady Pothos.
    const pin = H - 1.2 - 0.065, swag = Array.from({ length: 19 }, (_, i): Point => {
      const u = i / 18;
      return [0.08 - 0.66 * u, pin - 0.105 * Math.abs(Math.sin(u * Math.PI * 3)), 0.1 + 0.015 * Math.sin(u * 11)];
    });
    trailing(high, p, mat, { crown: 0, size: 0.066, stem: M.vine, sheaths: true, vines: [[[0.04, 0.15, -0.01], [0.085, 0.27, -0.02], [0.095, 0.41, 0.03], ...swag]] });
    keep("philodendron", g, p, mat, V(0.28, 1.28, 0.03), 0.21);
  }
  let figs: { plain: THREE.Object3D; war: THREE.Object3D };
  { // Fiddle leaf fig: centred at the bottom.
    const g = holder(-0.02, SHELF + 0.007, 0.03), p = pot(g, { r: 0.142, h: 0.235, color: 0x2f3136, taper: 0.86, rough: 0.5 }), mat = leafMat(SKIN.fig(), { roughness: 0.36, emissiveIntensity: 0.07 });
    const trunk = new THREE.CatmullRomCurve3([V(0, 0.2, -0.01), V(0.008, 0.36, -0.015), V(-0.008, 0.52, -0.01), V(0.004, 0.68, 0)]);
    add(g, new THREE.TubeGeometry(trunk, 40, 0.0075, 9), M.bark);
    // In the cabinet he is a healthy fig. On his own stage he is dressed for it: five leaves cut to a stub, three still
    // wearing the claw marks, a bandage, and new growth on top.
    const n = 16, blade = leafGeo(SHAPE.fig, 14, 24), scars = leafMat(SKIN.figTorn(), { roughness: 0.4, emissiveIntensity: 0.07, alphaTest: 0.5 });
    const face = new THREE.MeshStandardMaterial({ color: 0xd9bd8a, roughness: 0.9 }), gauze = new THREE.MeshStandardMaterial({ color: 0xf4efe4, roughness: 0.95 });
    const dress = (war: boolean) => {
      const o = new THREE.Group(), L = new Leaves(), torn = new Leaves();
      g.add(o);
      for (let i = 0; i < n; i++) {
        const t = 0.2 + (0.8 * i) / (n - 1), hurt = war ? [2, 6, 9].indexOf(i) : -1, a = [0.2, 2.75, 0.75][hurt] ?? i * 2.39996 + 0.7, up = lerp(-0.12, 1.55, Math.pow(t, 2.2)), out = V(Math.cos(a), 0, Math.sin(a) * 0.86);
        const at = trunk.getPointAt(t), tip = at.clone().addScaledVector(out, 0.03).add(V(0, 0.012, 0));
        if (war && [0, 1, 3, 4, 7].includes(i)) {
          tip.addScaledVector(out, 0.012);
          rod(o, at, tip, 0.0052, M.bark);
          const end = add(o, new THREE.CylinderGeometry(0.0062, 0.0062, 0.0024, 12), face, tip.x, tip.y, tip.z);
          end.quaternion.setFromUnitVectors(V(0, 1, 0), tip.clone().sub(at).normalize());
          continue;
        }
        rod(o, at, tip, 0.0028, M.stem);
        // A torn one is turned to the front, scars and all: he is proud of them.
        (hurt < 0 ? L : torn).put(tip, out.clone().add(V(0, hurt < 0 ? up : -0.3, 0)), V(0, 1, 0).addScaledVector(out, -0.55 * up).add(V(0, 0, hurt < 0 ? 0.45 : 1.7)), lerp(0.23, 0.17, Math.pow(t, 3)) * rnd(0.92, 1.1), i >= n - (war ? 3 : 2) ? "#dcf59a" : rnd(0.85, 1.15));
      }
      L.build(o, blade, mat);
      if (war) {
        torn.build(o, blade, scars);
        for (let k = 0; k < 8; k++) { const b = add(o, new THREE.TorusGeometry(0.0095, 0.0036, 6, 18), gauze); b.position.copy(trunk.getPointAt(0.4 + k * 0.012)); b.rotation.set(Math.PI / 2 + (k % 2 ? 0.2 : -0.2), 0, 0); }
      }
      return o;
    };
    figs = { plain: dress(false), war: dress(true) };
    figs.war.visible = false;
    Object.assign(mat.userData.droop as object, { twin: scars.userData.droop as object });
    keep("fig", g, p, mat, V(-0.02, 0.86, 0.05), 0.27);
  }

  /* ── the office pair, on the printer's bench (plantRooms.ts) ── */
  const TOP = BENCH.top;
  // A tall green lamp in the corner behind.
  greenLamp({ add }, rooms.office);
  glow(OFFICE_X - 0.86, 0.95, -0.28, 0.6, 2.2, 0x39ff7a, 0.12);
  /** On the bench beside the printer they stand at their true size; on their own stage they fill it. */
  const BESIDE: Partial<Record<PlantId, number>> = { snake: 0.83, zz: 0.72 };
  { // Snake plant.
    const g = holder(OFFICE_X - 0.47, TOP, 0.12), p = pot(g, { r: 0.092, h: 0.15, color: 0x2b3f66, taper: 0.93 }), mat = leafMat(OFFICE_SKIN.snake(), { roughness: 0.5, emissiveIntensity: 0.05 });
    snakeLeaves(g, mat);
    keep("snake", g, p, mat, V(OFFICE_X - 0.47, TOP + 0.36, 0.12), 0.26);
  }
  { // ZZ plant.
    const g = holder(OFFICE_X - 0.06, TOP, 0.2), p = pot(g, { r: 0.112, h: 0.165, color: 0x35373c, taper: 0.9, rough: 0.5 }), mat = leafMat(OFFICE_SKIN.zz(), { roughness: 0.22, emissiveIntensity: 0.05 });
    zzLeaves({ add }, g, mat, M.stem);
    keep("zz", g, p, mat, V(OFFICE_X - 0.06, TOP + 0.22, 0.2), 0.2);
  }

  /* ── the humidifier: back right, a ribbed black tank with a tall water window, its hose carrying the mist up top ── */
  const hum = holder(0.31, SHELF + 0.007, -0.1);
  {
    const w = 0.209, d = 0.169, h = 0.385, r = 0.042, o = new THREE.Shape(), x = w / 2, y = d / 2;
    o.moveTo(-x + r, -y).lineTo(x - r, -y).quadraticCurveTo(x, -y, x, -y + r).lineTo(x, y - r).quadraticCurveTo(x, y, x - r, y).lineTo(-x + r, y).quadraticCurveTo(-x, y, -x, y - r).lineTo(-x, -y + r).quadraticCurveTo(-x, -y, -x + r, -y);
    const slab = (t: number) => new THREE.ExtrudeGeometry(o, { depth: t - 0.006, bevelSize: 0.003, bevelThickness: 0.003, bevelSegments: 2, curveSegments: 12 }).rotateX(-Math.PI / 2).translate(0, 0.003, 0);
    const shell = new THREE.MeshPhysicalMaterial({ color: 0x24262b, roughness: 0.38, clearcoat: 0.4, metalness: 0.2 });
    add(hum, slab(h * 0.34), shell); add(hum, slab(h * 0.655), shell, 0, h * 0.345, 0);
    for (let i = -6; i <= 6; i++) add(hum, new THREE.BoxGeometry(0.0016, h * 0.6, 0.0014), M.black, i * 0.0062, h * 0.67, d / 2 + 0.003, false);
    const face = picture(96, 260, (c) => {
      c.fillStyle = "#050608"; c.fillRect(0, 0, 96, 260); c.strokeStyle = c.fillStyle = "#dfe9f5"; c.lineWidth = 4;
      for (let i = 0; i < 9; i++) c.fillRect(16 + i * 7.4, 62, 4, 4);
      for (const q of [104, 142, 180, 218]) { c.beginPath(); c.arc(48, q, 7, 0.4, 5.4); c.stroke(); }
    });
    add(hum, new THREE.PlaneGeometry(0.034, 0.092), new THREE.MeshBasicMaterial({ map: face }), 0, h * 0.18, d / 2 + 0.0045, false);
    tube(scene, [V(0.31, 0.8, -0.1), V(0.33, 0.88, -0.11), V(0.4, 0.97, -0.13), V(0.37, 1.08, -0.14), V(0.27, 1.14, -0.11), V(0.17, 1.13, -0.05)], 0.0145, M.cord, 60);
    const ribs = new THREE.CatmullRomCurve3([V(0.31, 0.8, -0.1), V(0.33, 0.88, -0.11), V(0.4, 0.97, -0.13), V(0.37, 1.08, -0.14), V(0.27, 1.14, -0.11), V(0.17, 1.13, -0.05)]), im = new THREE.InstancedMesh(new THREE.TorusGeometry(0.0148, 0.0016, 6, 18), M.black, 90), q = new THREE.Quaternion();
    for (let i = 0; i < 90; i++) im.setMatrixAt(i, new THREE.Matrix4().compose(ribs.getPointAt(i / 89), q.setFromUnitVectors(V(0, 0, 1), ribs.getTangentAt(i / 89)).clone(), V(1, 1, 1)));
    scene.add(im);
  }
  const hg = new THREE.Mesh(new THREE.PlaneGeometry(0.017, 0.2), gaugeMat()); hg.position.set(0, 0.255, 0.0905); hum.add(hg);
  keep("humidifier", hum, null, null, V(0.31, 0.62, -0.02), 0.16);
  const N = 90, mist = new THREE.BufferGeometry(), mp = new Float32Array(N * 3), ma = new Float32Array(N);
  for (let i = 0; i < N; i++) { ma[i] = i / N; mp[i * 3] = rnd(-1, 1); mp[i * 3 + 2] = rnd(-1, 1); mp[i * 3 + 1] = rnd(0, 6); }
  mist.setAttribute("position", new THREE.BufferAttribute(mp, 3)); mist.setAttribute("aAge", new THREE.BufferAttribute(ma, 1));
  const mistMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { uTime: wind, uK: { value: 1 }, uPx: { value: 1 } },
    vertexShader: `attribute float aAge; uniform float uTime,uPx; varying float vA;
      void main(){ float t=fract(aAge+uTime*.075); vec3 p=vec3(position.x*(.008+t*.085)+sin(t*5.+position.y)*.03*t-t*t*.13, t*.62, position.z*(.008+t*.06)+.02*t);
      vA=smoothstep(0.,.08,t)*pow(1.-t,1.7); vec4 v=modelViewMatrix*vec4(p,1.); gl_Position=projectionMatrix*v; gl_PointSize=uPx*(.025+t*.17)/-v.z; }`,
    fragmentShader: "uniform float uK; varying float vA; void main(){ float d=length(gl_PointCoord-.5)*2.; float a=pow(max(0.,1.-d),2.)*vA*.3*uK; gl_FragColor=vec4(.86,.93,1.,a);} ",
  });
  const cloud = new THREE.Points(mist, mistMat);
  cloud.position.set(0.16, 1.13, -0.04);
  cloud.frustumCulled = false;
  cloud.renderOrder = 5;
  scene.add(cloud);

  /* ── the pour: a bead of water at a time, into the filler lid ── */
  const beads = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 10, 8), new THREE.MeshPhysicalMaterial({ color: 0xbfe6ff, emissive: 0x2d9cff, emissiveIntensity: 0.9, roughness: 0.05 }), 46);
  beads.frustumCulled = false; beads.visible = false; scene.add(beads);
  let pouring: { id: PlantId; t: number; from: number } | null = null;

  /* ── the stage: which set is up, the room's own things and lights put away, and the blackout between the two ── */
  // Each plant, the cabinet and the humidifier are joined up first, all but the parts that move, clear or swap by themselves.
  const free = new Set<unknown>([cab, blades, cords, high, hum, figs.plain, figs.war]);
  for (const { g, pot: q } of Object.values(P)) { free.add(g); if (q) for (const o of [q.inner, q.pool, q.gauge]) free.add(o); }
  for (const o of [cab, high, ...Object.values(P).map((p) => p.g)]) weld(o, free);
  const roomParts = scene.children.filter((o) => !(o instanceof THREE.Light) && o !== beads && !Object.values(P).some((p) => p.g === o && p.pot));
  const roomOf = (o: THREE.Object3D): Place => (o.position.x > OFFICE_X / 2 ? "office" : "cabinet");
  const LAMPS: { light: THREE.SpotLight | THREE.PointLight; on: [number, number, number]; aim?: [number, number, number]; power: number; tint: number; angle?: number }[] = [
    { light: grow, on: [0.12, 1.75, 0.75], aim: [0, 0.12, 0], power: 19, tint: 0xffecd2, angle: 0.36 },
    { light: lampW, on: [-0.95, 1.2, -0.75], aim: [0, 0.25, 0], power: 9, tint: 0xbfd0ff, angle: 0.5 },
    { light: side, on: [0.75, 0.75, -0.2], power: 0.55, tint: 0xffc98a },
    { light: fill, on: [-0.75, 0.55, 1.5], power: 0.75, tint: 0xffe0bd },
    { light: lampG, on: [0, 0.75, -0.45], power: 0.42, tint: 0xffd9a8 },
  ];
  // What the same five do in each room. By day the window's own light is most of it; after dark, the lamps are.
  const day = rooms.day, OX = OFFICE_X;
  type Lamp = { at: THREE.Vector3; aim: THREE.Vector3 | null; power: number; tint: number; angle: number };
  const home: Record<Place, Lamp[]> = {
    cabinet: LAMPS.map(({ light }) => ({ at: light.position.clone(), aim: light instanceof THREE.SpotLight ? light.target.position.clone() : null, power: light.intensity, tint: light.color.getHex(), angle: light instanceof THREE.SpotLight ? light.angle : 0 })),
    // His office is lit by tungsten bulbs (Nikita, 2026-12-30): amber after dark, and by day only a little, so the walls stay white.
    office: [
      { at: V(OX - 1.1, 2.55, 1.9), aim: V(OX - 0.05, 0.75, 0.05), power: 11 + 8 * day, tint: day > 0.5 ? 0xffd09a : 0xffb26a, angle: 0.5 },
      { at: V(OX - 1.5, 3.0, -2.4), aim: V(OX - 0.1, 0.6, 0.3), power: 5 + 26 * day, tint: day > 0.5 ? 0xfff0da : 0x8fa8e0, angle: 0.5 },
      { at: V(OX + 0.35, 1.9, 0.7), aim: null, power: 0.6, tint: 0xffc890, angle: 0 },
      { at: V(OX - 1.7, 1.7, 2.2), aim: null, power: 3.6 - 1.8 * day, tint: day > 0.5 ? 0xffd2a0 : 0xffb066, angle: 0 },
      { at: V(OX - 0.8, 1.15, -0.12), aim: null, power: 0.1, tint: 0x39ff7a, angle: 0 },
    ],
  };
  {
    const sun = home.cabinet[1]!, sill = home.cabinet[4]!;
    [sun.power, sun.tint, sun.angle] = [6 + 34 * day, day > 0.5 ? 0xffeccd : 0x93abe6, 0.46];
    [sill.power, sill.tint] = [0.25 + 0.7 * day, day > 0.5 ? 0xdbe8fa : 0x7f93cc];
  }
  // The sun lamps: what the clock gives them, less what the cloud takes.
  const suns = [[home.cabinet[1]!, 6, 34 * day], [home.office[0]!, 11, 8 * day], [home.office[1]!, 5, 26 * day]] as const;
  const AIR = { cabinet: 0.12 + 0.2 * day, office: 0.07 + 0.22 * day };
  const stages = new Map<StageId, Stage>();
  /** The plants who aren't here, built when their page is first opened. */
  const losts = new Map<LostKind, Lost>();
  const isLost = (id: StageId): id is LostKind => id === "strelitzia" || id === "monstera" || id === "palm";
  const VACANT = V(0, 0.9, 0);
  const footOf = (id: StageId) => (hasHouse(id) ? P[id].g.position : VACANT);
  let set: StageId | null = null, wanted: StageId | null = null, lit = 1, since = 0, room: Place = "cabinet";
  function raise(id: StageId | null) {
    if (id !== set) strike();
    set = id;
    since = 0;
    room = place;
    for (const o of roomParts) o.visible = id === null && roomOf(o) === room;
    for (const p of Object.values(P)) if (p.pot) { p.g.visible = id === null ? roomOf(p.g) === room : p.id === id; p.g.scale.setScalar(id === null ? (BESIDE[p.id] ?? 1) : 1); }
    cords.visible = id === null;
    figs.plain.visible = !(figs.war.visible = id === "fig");
    if (id !== null && !stages.has(id)) {
      const st = createStage(id, scene.environment, (hasHouse(id) && P[id].pot) || { r: 0.1, h: 0.15 });
      stages.set(id, st);
      scene.add(st.group);
      if (isLost(id)) {
        const lost = buildLost(id, { add, tube, rod, pot, leafMat });
        weld(lost.group, movers(lost.group, [0, 0.4, 1, 1.7, 2.5, 4, 7, 12].map((t) => () => lost.step(t, t * 1.3))));
        losts.set(id, lost);
        st.group.add(lost.group);
      }
    }
    for (const [k, st] of stages) st.group.visible = k === id;
    const foot = id && footOf(id), up = id ? stages.get(id)!.lift : 0;
    if (id && foot) stages.get(id)!.group.position.copy(foot);
    LAMPS.forEach((l, i) => {
      const h = home[room][i]!;
      if (foot) l.light.position.set(...l.on).add(foot).add(V(0, l.light === grow ? up : up * 0.4, 0));
      else l.light.position.copy(h.at);
      l.light.intensity = foot ? l.power * (1 + up * 0.75) : h.power;
      l.light.color.set(foot ? l.tint : h.tint);
      if (l.light instanceof THREE.SpotLight) {
        l.light.angle = foot ? l.angle! : h.angle;
        if (foot) l.light.target.position.set(...l.aim!).add(foot).add(V(0, up * 0.5, 0));
        else l.light.target.position.copy(h.aim!);
      }
    });
    scene.environmentIntensity = foot ? 0.05 : AIR[room];
    drag.yaw = drag.pitch = 0;
    cut = true;
  }
  /**
   * The plant under the pointer has the light to itself: the room goes down by half and a soft spot finds the plant.
   * Never quite dark, and only in the rooms; a portrait has its own light.
   */
  const solo = new THREE.SpotLight(0xfff1dc, 0, 5, 0.16, 0.9, 1.6);
  scene.add(solo, solo.target);
  let near: PlantId | null = null, alone = 0;
  function single(dt: number) {
    const k = still ? 1 : 1 - Math.exp(-dt * 5), on = near !== null && !set && !down?.moved && roomOf(P[near].g) === room;
    if (on) {
      const at = P[near!].hit.getWorldPosition(V(0, 0, 0)), jump = alone < 0.03 ? 1 : k;
      solo.target.position.lerp(at, jump);
      solo.position.lerp(at.add(V(-0.35, 0.9, 1.7)), jump);
    }
    alone = lerp(alone, on ? 1 : 0, k);
    if (set) return void (show || (solo.intensity = 0));
    solo.intensity = 11 * alone;
    LAMPS.forEach((l, i) => { l.light.intensity = home[room][i]!.power * (1 - 0.62 * alone); });
    scene.environmentIntensity = AIR[room] * (1 - 0.55 * alone);
    rooms.dim(1 - 0.6 * alone);
  }
  /* ── a tale, acted out on the ring round the plinth (plantActs.ts) ── */
  let show: { id: StageId; act: Act | null; clock: TaleClock; t: number } | null = null, wish: Telling | null = null, telling = false, told = 0;
  const acts = new Map<string, Act>(), skins = new Map<Skin, THREE.Texture>(), hung = new Map<StageId, { m: THREE.Material; droop: number }[]>();
  const skinOf: Record<Skin, () => THREE.Texture> = {
    marble: SKIN.pothos, gold: SKIN.philodendron, sword: OFFICE_SKIN.snake, plain: OFFICE_SKIN.zz, split: () => swiss(false),
    frond: () => picture(64, 256, (x, w, h) => { const g = x.createLinearGradient(0, 0, w, 0); g.addColorStop(0, "#2f7a3c"); g.addColorStop(0.5, "#5fae52"); g.addColorStop(1, "#2f7a3c"); x.fillStyle = g; x.fillRect(0, 0, w, h); }),
  };
  const leaf = (skin: Skin) => { if (!skins.has(skin)) skins.set(skin, skinOf[skin]()); return leafMat(skins.get(skin)!, skin === "split" ? { alphaTest: 0.5 } : {}); };
  /** The noble's own body, whoever it is, and the leaves on it. */
  const bodyOf = (id: StageId) => (hasHouse(id) ? P[id].g : isLost(id) ? losts.get(id)?.group : undefined);
  const leavesOf = (id: StageId, body: THREE.Object3D) => {
    let l = hung.get(id);
    if (!l) {
      const all = new Set<THREE.Material>();
      body.traverse((o) => { const m = (o as THREE.Mesh).material; if (m && !Array.isArray(m) && m.userData.droop) all.add(m); });
      hung.set(id, (l = [...all].map((m) => ({ m, droop: (m.userData.droop as { value: number }).value }))));
    }
    return l;
  };
  // One light for the tales' own colours. It is always there, dark, so nothing has to be rebuilt when a tale begins.
  const tint2 = new THREE.PointLight(0xffffff, 0, 3.2, 1.5);
  scene.add(tint2);
  let shake = 0, push = 0;
  const catBox = new THREE.Group(), CAT = 0.72, NIGHT = new THREE.Color(0x6d86dc), tint = new THREE.Color();
  catBox.scale.setScalar(CAT);
  /** Clears the ring at once and puts the noble back as they were. */
  function strike() {
    if (!show) return;
    const { id, act } = show, body = bodyOf(id), st = stages.get(id);
    if (act) act.group.visible = false;
    if (cat && cat.group.parent === catBox) { rooms.cabinet.add(cat.group); cat.look(0, 0); }
    if (body) {
      body.scale.setScalar(1);
      body.rotation.set(0, 0, 0);
      for (const { m, droop } of leavesOf(id, body)) wither(m, 0, hasHouse(id) ? P[id].droop : droop);
    }
    st?.noble.scale.setScalar(1);
    st?.noble.rotation.set(0, 0, 0);
    st?.dim(0);
    solo.angle = 0.16;
    solo.color.set(0xfff1dc);
    solo.intensity = 0;
    tint2.intensity = shake = push = 0;
    show = null;
    telling = false;
    told = 0;
  }
  /** Sets the stage for the tale the page wants told, once its noble stands in the light. */
  function begin(id: StageId, { key, cues, secs, clock }: Telling) {
    let act = acts.get(key) ?? null;
    if (!act && cues) {
      act = createAct(id, { env: scene.environment, leaf }, stages.get(id)!.ring, cues, secs);
      acts.set(key, act);
      scene.add(act.group);
    }
    show = { id, act, clock, t: clock().t };
  }
  function perform(dt: number, time: number) {
    telling = wish !== null;
    if (wish && set && set === wanted && !show) begin(set, wish);
    if (!show || show.id !== set) return;
    if (wish) show.clock = wish.clock;
    const { id, act, clock } = show, now = clock(), foot = footOf(id), st = stages.get(id)!;
    // The recording's clock comes in steps; between them the play keeps its own time.
    if (now.on) show.t += dt;
    show.t = Math.abs(show.t - now.t) > 0.3 ? now.t : lerp(show.t, now.t, 0.12);
    told = still ? Number(telling) : clamp(told + (telling ? dt / 1.4 : -dt / 1.8), 0, 1);
    if (!told && !telling) return void (strike(), raise(set));
    const k = told * told * (3 - 2 * told), t = still && act ? act.picture(show.t) : show.t, m = act?.mood(t);
    st.dim(k);
    const night = k * (m?.night ?? 0), warm = k * (m?.warm ?? 0);
    LAMPS.forEach((l, i) => {
      l.light.intensity = l.power * (1 + st.lift * 0.75) * (1 - k * (l.light === grow ? 0.3 : i === 1 ? 0.6 : 0.35)) * (1 - 0.62 * night);
      l.light.color.copy(tint.set(l.tint)).lerp(NIGHT, 0.75 * night);
    });
    solo.position.set(-0.55, 0.95 + st.lift * 0.4, 1.75).add(foot);
    solo.target.position.set(0, st.ring.y + 0.12, 0.1).add(foot);
    solo.angle = 0.42;
    solo.color.set(0xffe2bd).lerp(tint.set(0xffb469), 0.6 * warm).lerp(NIGHT, 0.6 * night);
    solo.intensity = k * (8 + 6 * warm) * (1 - 0.5 * night);
    if (!act || !m) return;
    act.group.visible = true;
    act.group.position.copy(foot);
    act.group.scale.setScalar(Math.max(0.001, telling ? 1 : k));
    act.step(t, still ? t : time);
    tint2.intensity = k * act.lamp(t, time, tint2);
    tint2.position.add(foot);
    shake = still ? 0 : k * act.shake(t);
    push = still ? 0 : k * act.push(t);
    const body = bodyOf(id), size = Math.max(0.001, lerp(1, m.grow * m.show, k));
    for (const o of [body, st.noble]) if (o) {
      o.scale.set(size * (1 + 0.6 * m.squash * k), size * (1 - m.squash * k), size * (1 + 0.6 * m.squash * k));
      o.rotation.set(m.nod * k, m.yaw * k, m.lean * k);
      o.visible = size > 0.01;
    }
    if (body) for (const { m: leafs, droop } of leavesOf(id, body)) wither(leafs, m.dry * k, (hasHouse(id) ? P[id].droop : droop) + m.droop * k);
    const c = act.cat(t);
    if (cat && c) {
      if (cat.group.parent !== catBox) catBox.add(cat.group);
      if (catBox.parent !== act.group) act.group.add(catBox);
      cat.look(c.up, c.paw);
      cat.update({ x: c.x / CAT, y: c.z / CAT, heading: c.heading, mode: c.mode, speed: c.speed / CAT }, time, still ? 9 : dt, (x, y) => [x, y], 1);
      cat.group.position.y = c.y / CAT;
    }
    catBox.visible = c !== null;
  }
  /** Down to black, change the set, and the light comes up again. */
  function blackout(dt: number) {
    if (wanted !== set || (!wanted && place !== room)) {
      lit = still ? 0 : Math.max(0, lit - dt / 0.3);
      if (lit === 0) raise(wanted);
    } else if (lit < 1) lit = still ? 1 : Math.min(1, lit + dt / 0.8);
    canvas.style.opacity = lit < 1 ? String(lit * lit * (3 - 2 * lit)) : "";
    since += still ? 9 : dt;
  }

  /* ── camera ── */
  const VIEWS: Record<Place | PlantId, { at: THREE.Vector3; w: number; h: number; yaw: number; pitch: number }> = {
    cabinet: { at: V(0.02, 0.92, 0), w: 1.3, h: 2.14, yaw: -0.2, pitch: 0.07 },
    office: { at: V(OFFICE_X - 0.2, 0.92, 0.1), w: 1.95, h: 1.5, yaw: -0.2, pitch: 0.13 },
    pothos: { at: V(-0.25, 1.24, 0.04), w: 0.56, h: 0.72, yaw: -0.16, pitch: 0.1 },
    philodendron: { at: V(0.27, 1.2, 0.04), w: 0.58, h: 0.76, yaw: 0.28, pitch: 0.1 },
    fig: { at: V(-0.02, 0.79, 0.04), w: 0.64, h: 0.86, yaw: 0.14, pitch: 0.13 },
    humidifier: { at: V(0.27, 0.82, -0.06), w: 0.5, h: 0.92, yaw: 0.12, pitch: 0.12 },
    snake: { at: V(OFFICE_X, 1.1, 0), w: 0.5, h: 0.8, yaw: -0.18, pitch: 0.12 },
    zz: { at: V(OFFICE_X, 1.1, 0), w: 0.56, h: 0.66, yaw: 0.14, pitch: 0.16 },
  };
  const cur = { at: V(0, 0.96, 0), dist: 7, yaw: 0.5, pitch: 0.12 }, drag = { yaw: 0, pitch: 0 };
  let place: Place = "cabinet", open: PlantId | null = null, inset = { l: 0, r: 0, t: 0, b: 0 }, size = { w: 1, h: 1 }, first = true, cut = false;
  const off = { x: 0, y: 0 };
  function aim(dt: number) {
    const st = set && stages.get(set)!, v = st ? { ...st.view, at: footOf(set!).clone().setY(footOf(set!).y + st.view.y) } : VIEWS[open === "humidifier" ? open : room], fw = Math.max(80, size.w - inset.l - inset.r), fh = Math.max(80, size.h - inset.t - inset.b);
    const tan = Math.tan((cam.fov * Math.PI) / 360), dist = (st ? 1 + 0.09 * told - 0.13 * push : 1) * Math.max((v.h * size.h) / fh / 2 / tan, (v.w * size.h) / fw / 2 / tan) + 0.2;
    const jump = first || cut, k = jump || still ? 1 : 1 - Math.exp(-dt * (set ? 1.7 : 4.2));
    cur.at.lerp(v.at, k); cur.dist = lerp(cur.dist, dist, k);
    cur.yaw = lerp(cur.yaw, v.yaw + drag.yaw, jump ? 1 : 1 - Math.exp(-dt * 7)); cur.pitch = lerp(cur.pitch, clamp(v.pitch + drag.pitch, 0.02, 0.6), jump ? 1 : 1 - Math.exp(-dt * 7));
    off.x = lerp(off.x, (inset.r - inset.l) / 2, k); off.y = lerp(off.y, (inset.b - inset.t) / 2, k);
    // A cut in the dark, then a slow push in.
    if (cut && !still) cur.dist *= set ? 1.16 : 1.06;
    first = cut = false;
    const c = Math.cos(cur.pitch);
    cam.position.set(cur.at.x + Math.sin(cur.yaw) * c * cur.dist, Math.max(0.12, cur.at.y + Math.sin(cur.pitch) * cur.dist), cur.at.z + Math.cos(cur.yaw) * c * cur.dist);
    cam.lookAt(cur.at);
    if (shake) { cam.position.y += 0.006 * shake; cam.rotation.z += 0.0035 * shake; }
    fog.near = cur.dist + 0.6; fog.far = cur.dist + 5;
    cam.setViewOffset(size.w, size.h, off.x, off.y, size.w, size.h);
  }
  const ray = new THREE.Raycaster();
  const aimRay = (e: PointerEvent) => {
    const b = canvas.getBoundingClientRect(), p = new THREE.Vector2(((e.clientX - b.left) / b.width) * 2 - 1, -((e.clientY - b.top) / b.height) * 2 + 1);
    ray.setFromCamera(p, cam);
  };
  const pick = (e: PointerEvent): PlantId | null => {
    aimRay(e);
    return (ray.intersectObjects(Object.values(P).filter((x) => (set ? x.id === set : roomOf(x.g) === room)).map((x) => x.hit))[0]?.object.userData.id as PlantId | undefined) ?? null;
  };
  let down: { x: number; y: number; yaw: number; pitch: number; moved: boolean } | null = null;
  const on = (n: "pointerleave" | "pointerdown" | "pointermove" | "pointerup" | "pointercancel", f: (e: PointerEvent) => void) => {
    canvas.addEventListener(n, f);
    return () => canvas.removeEventListener(n, f);
  };
  const offs = [
    on("pointerdown", (e) => { down = { x: e.clientX, y: e.clientY, yaw: drag.yaw, pitch: drag.pitch, moved: false }; canvas.setPointerCapture?.(e.pointerId); }),
    on("pointermove", (e) => {
      if (!down) { if (e.pointerType === "mouse") { near = set ? null : pick(e); canvas.style.cursor = near || (set && pick(e)) || onCat(e) ? "pointer" : "grab"; } return; }
      const dx = e.clientX - down.x, dy = e.clientY - down.y;
      if (Math.hypot(dx, dy) > 6) down.moved = true;
      if (down.moved) { drag.yaw = clamp(down.yaw - dx * 0.005, -0.95, 0.95); drag.pitch = clamp(down.pitch + dy * 0.003, -0.2, 0.4); }
    }),
    on("pointerup", (e) => { if (down && !down.moved) { if (onCat(e)) { fuss = FUSS; facing = cat!.group.rotation.y; } else hooks.onPick?.(pick(e)); } down = null; }),
    on("pointerleave", () => { near = null; }),
    on("pointercancel", () => { down = null; }),
  ];

  /* ── Myshka, once he is loaded: in and out of the greenhouse's corner (catRounds) ── */
  let cat: import("./myshkaHouse.ts").HouseCat | null = null, gone = false;
  // Mostly he comes in just after you do; sometimes he was here first, asleep or looking.
  let looked = [1.2, 1.2, 1.2, 12, 24][Math.floor(Math.random() * 5)]!;
  const rounds = catRounds(rooms.bed);
  void import("./myshkaHouse.ts").then((m) => m.loadHouseCat()).then((c) => {
    if (gone) return c.dispose();
    cat = c;
    c.group.traverse((o) => { o.castShadow = o.receiveShadow = true; });
    rooms.cabinet.add(c.group);
  }).catch(() => undefined);
  // A tap on him and he leaves off what he was doing, sits up to you for a while, and is pleased about it.
  const FUSS = 5.5, spot = V(0, 0, 0), love = picture(64, 64, (x) => { x.fillStyle = "#ff7d9c"; x.beginPath(); x.moveTo(32, 56); x.bezierCurveTo(-4, 32, 10, 4, 32, 20); x.bezierCurveTo(54, 4, 68, 32, 32, 56); x.fill(); });
  const hearts = [0, 1, 2, 3, 4].map(() => { const h = new THREE.Sprite(new THREE.SpriteMaterial({ map: love, transparent: true, opacity: 0, depthWrite: false, toneMapped: false })); h.visible = false; h.renderOrder = 7; rooms.cabinet.add(h); return h; });
  let fuss = 0, facing = 0, turned = 0;
  const onCat = (e: PointerEvent) => {
    if (!cat || set || room !== "cabinet") return false;
    aimRay(e);
    return ray.ray.distanceToPoint(cat.group.getWorldPosition(spot).setY(0.12)) < 0.17;
  };
  function stroll(dt: number, t: number) {
    if (!cat || set || room !== "cabinet") return;
    if (fuss > 0) {
      fuss = Math.max(0, fuss - dt);
      const g = cat.group.position, gone = FUSS - fuss, to = Math.atan2(cam.position.x - g.x, cam.position.z - g.z), y = g.y;
      turned = 1;
      facing += Math.atan2(Math.sin(to - facing), Math.cos(to - facing)) * (still ? 1 : 1 - Math.exp(-dt * 6));
      cat.look(0.3 + 0.15 * Math.sin(t * 1.7), gone > 1.4 && gone < 3.6 ? 0.8 : 0);
      cat.update({ x: g.x, y: g.z, heading: facing, mode: "sit", speed: 0 }, t, still ? 9 : dt, (x, z) => [x, z], 1);
      g.y = y;
      hearts.forEach((h, i) => {
        const u = (gone - 0.35 - i * 0.55) / 2.1;
        h.visible = !still && u > 0 && u < 1;
        h.position.set(g.x + 0.05 * Math.sin(i * 2.4 + u * 5), 0.3 + 0.3 * u, g.z + 0.05);
        h.scale.setScalar(0.03 + 0.03 * Math.min(1, u * 4));
        h.material.opacity = Math.min(1, u * 8) * (1 - u) * 1.2;
      });
      return;
    }
    looked += dt;
    // A page that keeps still finds him asleep in his bed.
    const c = rounds(still ? 30 : looked);
    cat.look(c.up, c.paw);
    turned = Math.max(0, turned - dt / 0.7);
    cat.update({ x: c.x, y: c.z, heading: c.heading + Math.atan2(Math.sin(facing - c.heading), Math.cos(facing - c.heading)) * turned * turned, mode: c.mode, speed: c.speed }, t, still ? 9 : dt, (x, y) => [x, y], 1);
    if (c.mode === "nap") cat.group.position.y = 0.045;
    // The leaf he is batting at gives a little.
    P.fig.g.rotation.z = Math.sin(t * 17) * 0.012 * c.paw;
  }

  const col = new THREE.Color(), m4 = new THREE.Matrix4();
  function step(dt: number, t: number) {
    rooms.weather.step(dt, t, still);
    for (const [lamp, base, by] of suns) lamp.power = base + by * (0.35 + 0.65 * rooms.weather.sun);
    wind.value = still ? 0 : t;
    blades.rotation.z -= still ? 0 : dt * 9;
    for (const p of Object.values(P)) {
      const fillNow = pouring?.id === p.id;
      if (!fillNow) p.level = still ? p.want : lerp(p.level, p.want, 1 - Math.exp(-dt * 6));
      const g = (p.pot?.gauge ?? hg).material.uniforms as { uLevel: { value: number }; uCol: { value: THREE.Color }; uOn: { value: number } };
      g.uLevel.value = clamp(p.level, 0.015, 1);
      g.uCol.value.copy(col.copy(LOW).lerp(WATER, clamp((p.level - 0.06) / 0.16, 0, 1)));
      if (p.id === "humidifier") { g.uOn.value = p.known ? 1 : 0; mistMat.uniforms.uK!.value = lerp(mistMat.uniforms.uK!.value as number, p.level > 0.03 ? 1 : 0, 1 - Math.exp(-dt * 2)); continue; }
      const q = p.pot;
      if (!q || !p.mat) continue;
      const thirst = 1 - clamp(p.level / 0.12, 0, 1);
      p.droop = lerp(p.droop, thirst * (p.id === "snake" ? 0.12 : p.id === "fig" ? 0.55 : p.id === "zz" ? 0.4 : 0.85), still ? 1 : 1 - Math.exp(-dt * 1.6));
      const hang = p.mat.userData.droop as { value: number; twin?: { value: number } };
      hang.value = p.droop;
      if (hang.twin) hang.twin.value = p.droop;
      q.open = lerp(q.open, set === p.id ? 1 : 0, still ? 1 : 1 - Math.exp(-dt * 5));
      const glass = q.open > 0.02;
      if (q.shell.transparent !== glass) { q.shell.transparent = glass; q.shell.depthWrite = !glass; q.shell.needsUpdate = true; }
      q.shell.opacity = 1 - q.open * 0.8;
      q.inner.visible = glass; q.pool.visible = p.known; q.gauge.visible = q.open < 0.6; g.uOn.value = (1 - q.open) * (p.known ? 1 : 0);
      q.pool.scale.y = Math.max(0.002, q.h * 0.72 * p.level);
      q.water.color.copy(g.uCol.value); q.water.emissive.copy(g.uCol.value);
      q.water.opacity = 0.62 * q.open;
    }
    if (pouring) {
      pouring.t += dt;
      const p = P[pouring.id], k = clamp((pouring.t - 0.45) / 1.9, 0, 1);
      p.level = lerp(pouring.from, 1, k * k * (3 - 2 * k));
      const lid = p.pot ? V(0, p.pot.h * 0.9, p.pot.r * 0.66).add(p.g.position) : V(0, 0.4, 0).add(p.g.position);
      for (let i = 0; i < 46; i++) {
        const a = pouring.t * 1.5 - i * 0.055, live = a > 0 && a < 1 && pouring.t - a / 1.5 < 2.1, s = live ? 0.0055 * (0.7 + 0.5 * Math.sin(i * 2.1)) : 0;
        beads.setMatrixAt(i, m4.makeScale(s, s * 1.7, s).setPosition(lid.x + Math.sin(i * 7) * 0.002 + (1 - a) * 0.045, lid.y + 0.3 * (1 - a * a), lid.z + (1 - a) * 0.03));
      }
      beads.instanceMatrix.needsUpdate = true; beads.visible = true;
      if (pouring.t > 2.9) { p.want = 1; beads.visible = false; pouring = null; }
    }
    blackout(dt);
    if (set) stages.get(set)!.step(since, hasHouse(set) ? P[set].droop : 0, still ? 0 : t);
    if (set && isLost(set)) losts.get(set)!.step(since, still ? 0 : t);
    single(dt);
    perform(dt, t);
    aim(dt);
    rooms.step(cam.position);
    stroll(dt, t);
  }
  const resize = () => {
    const b = host.getBoundingClientRect();
    size = { w: Math.max(1, b.width), h: Math.max(1, b.height) };
    gl.setSize(size.w, size.h, false); cam.aspect = size.w / size.h; cam.updateProjectionMatrix();
    mistMat.uniforms.uPx!.value = (size.h * gl.getPixelRatio()) / (2 * Math.tan((cam.fov * Math.PI) / 360)) ;
  };
  host.appendChild(canvas);
  const ro = new ResizeObserver(resize); ro.observe(host); resize();

  let time = 0, last = 0, raf = 0, drawn = 0;
  const frame = (dt: number) => {
    time += dt;
    const was = set;
    step(dt, time);
    gl.shadowMap.needsUpdate = still || set !== was || drawn++ % 2 === 0;
    gl.render(scene, cam);
    hooks.onFrame?.();
  };
  // A tale fills the picture with sky, smoke and fire: a machine that can't keep up draws it a little less finely.
  const guard = dprGuard((d) => { gl.setPixelRatio(d); resize(); }, 2, undefined, true);
  const loop = (now: number) => {
    raf = requestAnimationFrame(loop);
    if (!begun) return;
    guard.frame(now);
    if (now - last < liteStep(!!pouring)) return;
    const dt = Math.min(0.05, (now - last) / 1000 || 0.016);
    last = now;
    if (!document.hidden) frame(dt);
  };
  let begun = false;
  void readyFirst(gl, scene, () => undefined).first(cam).then(() => (begun = true));
  return {
    /** Draws while the page is on screen, and stops while it isn't. */
    run(on: boolean) {
      if (on === raf > 0) return;
      if (on) raf = requestAnimationFrame(loop);
      else {
        cancelAnimationFrame(raf);
        raf = 0;
      }
    },
    view(v: Place) {
      place = v;
      open = wanted = null;
      drag.yaw = drag.pitch = 0;
    },
    focus(id: PlantId) {
      open = id;
      wanted = isHouse(id) ? id : null;
      place = id === "snake" || id === "zz" ? "office" : "cabinet";
      drag.yaw = drag.pitch = 0;
    },
    /** The sky outside, the Desk's one (#1386). */
    weather(look: SkyLook) {
      rooms.weather.set(look);
    },
    /** Acts out the open noble's tale by the recording's clock, or, with null, lets the light come back. */
    tell(tale: Telling | null) {
      wish = tale;
    },
    /** The plant to put in its own light, from the page's own list; null for none. */
    solo(id: PlantId | null) {
      near = id;
    },
    /** A noble who isn't here, as they are now; one of a species we have no model of leaves an empty plinth. */
    vacant(fate: "away" | "gone", species: string) {
      open = null;
      wanted = lostKind(species) ?? fate;
    },
    /** About how full a pot is, 0 to 1; null when no fill is known, which leaves its gauge dark. */
    level(id: PlantId, v: number | null) {
      const p = P[id];
      p.known = v !== null;
      p.want = v === null ? 1 : clamp(v, 0, 1);
      if (time < 0.05) p.level = p.want;
    },
    pour(id: PlantId) {
      if (still) return;
      if (pouring) P[pouring.id].want = 1;
      pouring = { id, t: 0, from: P[id].known ? P[id].level : 0 };
    },
    /** What the page's words cover, so the plants sit in the part left clear. */
    insets(i: { l: number; r: number; t: number; b: number }) {
      inset = i;
    },
    /** Where a plant's label goes, in the canvas's pixels. */
    project(id: PlantId) {
      const p = P[id], v = p.g.position.clone().add(p.pot ? V(0, -0.005, p.pot.r) : V(0, 0.43, 0.05)).project(cam);
      return { x: ((v.x + 1) / 2) * size.w, y: ((1 - v.y) / 2) * size.h };
    },
    dispose() {
      gone = true;
      cat?.dispose();
      cancelAnimationFrame(raf);
      ro.disconnect();
      offs.forEach((f) => f());
      scene.traverse((o) => {
        const m = o as Partial<THREE.Mesh>;
        m.geometry?.dispose();
        for (const x of Array.isArray(m.material) ? m.material : m.material ? [m.material] : []) {
          for (const v of Object.values(x)) if (v instanceof THREE.Texture) v.dispose();
          x.dispose();
        }
      });
      scene.environment?.dispose();
      gl.dispose();
      canvas.remove();
    },
  };
}
