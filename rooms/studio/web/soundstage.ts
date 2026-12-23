import { liteStep } from "@ceo/engine/web/lite.ts";
import {
  ACESFilmicToneMapping,
  AdditiveBlending,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  CatmullRomCurve3,
  CircleGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DirectionalLight,
  DoubleSide,
  Euler,
  EdgesGeometry,
  FogExp2,
  Group,
  HemisphereLight,
  InstancedMesh,
  LineBasicMaterial,
  LineSegments,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PCFSoftShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  PointLight,
  Points,
  Quaternion,
  Raycaster,
  RepeatWrapping,
  SRGBColorSpace,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  SpotLight,
  Sprite,
  SpriteMaterial,
  TorusGeometry,
  TextureLoader,
  TubeGeometry,
  Vector2,
  Vector3,
  VideoTexture,
  WebGLRenderer,
  PMREMGenerator,
  type Material,
} from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { CSS3DObject, CSS3DRenderer } from "three/examples/jsm/renderers/CSS3DRenderer.js";
import { yieldNow } from "@ceo/engine/web/roomReady.ts";
import { edgeFactor, wasdPan } from "@ceo/engine/web/wasdPan.ts";
import type { Step } from "./line.ts";
import { dprGuard, sceneDpr } from "@ceo/engine/web/phone.ts";

/**
 * The Studio in 3D (#828): an edit suite in the foreground with a sound stage behind it, drawn the way the Senate draws
 * its chamber (apps/desk/src/rotunda/rotundaScene.ts) and the Foundry its factory hall (rooms/foundry/web/hall/scene.ts).
 * Solid models first (the edit desk and its three monitors, the jog controller and speakers; the green cyc, the riser
 * with its tall 9:16 light frame and the host's mark, the truss with its fresnels, a softbox, a ring light and the
 * camera on its tripod), each with a wire skin, gold sigil nanites drifting in the light, and the frame's edges coming
 * undone into gold wire and code as the Senate's do.
 *
 * The monitors show the page's own desk and nothing else (#1227): the episode's four stages as a timeline (the
 * selected one under the playhead), that stage in the tall preview, and the series' episodes in the bin. The
 * monitor's tally reads ROLLING while a stage is being made.
 *
 * The review (#1229): the cut Nikita is watching plays inside the tall frame on the riser, and on the desk's tall
 * monitor, with his notes marked along the frame's foot. Around it stand cutouts from the show on their rods: the hero
 * on his mark, the guidebook on the stool, a zombie hand coming up through the riser, two of the horde peeking round the
 * frame to watch, and one more behind the bin monitor. They sway a little, waiting for their call.
 *
 * Phones get fewer particles, no shadows, a lower pixel ratio and 30 frames a second; reduced motion holds the scene
 * nearly still. Lazy loaded with three.js (StudioStage.tsx), never in the Desk's first load.
 */

export interface StudioView {
  steps: Step[];
  /** The step under the playhead (the page's selection). */
  sel: number;
  /** The series' episodes, newest last. */
  episodes: string[];
  /** A stage is being made right now. */
  rolling?: boolean;
}

export interface StudioOpts {
  phone: boolean;
  reduce: boolean;
  view: StudioView;
  /** Where each label's anchor is on screen (host CSS pixels), whenever it moves: the stage. */
  onPlace: (id: string, x: number, y: number, on: boolean) => void;
  /** The tall frame on the riser was clicked (the cut playing there). */
  onFrame?: () => void;
  /** A click on the room, off the monitors and the frame: back to the stage. */
  onAway?: () => void;
}

/** The working screens: the edit desk's three monitors (#1229, #1299: Program in the middle, Reference at its left,
 * Publish at its right), the Writer's Desk off to the left of the stage (#1297: the script on its big monitor, the
 * pitches beside it), the mix board off to the right (#1298) and the analytics corner (#1299: the feed's numbers and
 * what's going out next). */
export type ScreenId = "edit" | "ref" | "publish" | "pitch" | "stats" | "queue" | "writers" | "mix";
/** Each screen's page, in CSS pixels; the screen's world size is this scaled down. */
/** How much sharper than its CSS size each screen's page is drawn (see `monitor`). */
const PAGE_ZOOM = 2;
export const SCREEN_CSS: Record<ScreenId, { w: number; h: number }> = { edit: { w: 1280, h: 660 }, ref: { w: 900, h: 610 }, publish: { w: 900, h: 610 }, pitch: { w: 900, h: 610 }, stats: { w: 1280, h: 800 }, queue: { w: 900, h: 610 }, writers: { w: 1280, h: 800 }, mix: { w: 1280, h: 800 } };

export interface Soundstage {
  set: (view: StudioView) => void;
  /** The cut on the page's player, shown in the tall frame and on the desk's tall monitor; null puts the plan back. */
  setVideo: (video: HTMLVideoElement | null, marks?: Mark[]) => void;
  /** The picture the tall frame shows until the cut plays: its cover, filling the frame (null: none). */
  setPoster: (url: string | null) => void;
  /** The element each working screen's page renders into, laid on the monitor in 3D; none on a phone (#1313). */
  screens: Partial<Record<ScreenId, HTMLElement>>;
  /** Dolly in until that screen fills the view (shifted right by `shift`, a share of the width), or back out with null. */
  focus: (id: ScreenId | null, shift?: number) => void;
  dispose: () => void;
}

/** A note on the cut: a moment (t) or a range (t to t2), in seconds; `sent` once it's gone to the Director. */
export interface Mark {
  t: number;
  t2?: number;
  sent?: boolean;
}

const GLYPHS = [..."ᚠᚢᚦᚨᚱᚲᚷᚹᚺᚾᛁᛃᛇᛈᛉᛊᛏᛒᛖᛗᛚᛜᛞᛟ{}<>/=;∴λΣ#*+:[]()&|$%!?~^"];
const PHONE_W = 760;
const GOLD = 0xc9a85c;
/** Where the host stands: the mark on the riser, the point every lamp and the camera turn to. */
const MARK = new Vector3(0, 1.45, -3.35);
const SANS = `"IBM Plex Sans", system-ui, sans-serif`;
const MONO = `"IBM Plex Mono", ui-monospace, monospace`;

export function canDraw3D(): boolean {
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") || c.getContext("webgl"));
  } catch {
    return false;
  }
}

/** Wraps text into lines that fit `w` pixels on a 2D canvas. */
function wrap(g: CanvasRenderingContext2D, text: string, w: number): string[] {
  const out: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/)) {
    const next = line ? `${line} ${word}` : word;
    if (g.measureText(next).width > w && line) {
      out.push(line);
      line = word;
    } else line = next;
  }
  if (line) out.push(line);
  return out;
}

export async function createSoundstage(host: HTMLElement, canvas: HTMLCanvasElement, opts: StudioOpts): Promise<Soundstage> {
  const { reduce } = opts;
  const PH = opts.phone;
  let view = opts.view;
  const renderer = new WebGLRenderer({ canvas, antialias: !PH, powerPreference: "high-performance" });
  renderer.setPixelRatio(sceneDpr()); // 2x on a phone, stepped down while frames run slow (#1070)
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.shadowMap.enabled = !PH;
  renderer.shadowMap.type = PCFSoftShadowMap;
  // The working screens' pages ride a CSS3D layer over the canvas (#1229); only the pages themselves take the pointer.
  const css3d = new CSS3DRenderer();
  css3d.domElement.className = "st-css3d";
  css3d.domElement.style.position = "absolute";
  css3d.domElement.style.inset = "0";
  css3d.domElement.style.pointerEvents = "none";
  host.appendChild(css3d.domElement);
  const scene = new Scene();
  scene.background = new Color(0x060608);
  scene.fog = new FogExp2(0x07070a, 0.03);
  const cam = new PerspectiveCamera(40, 1, 0.1, 120);
  const disposables: { dispose: () => void }[] = [];
  const keep = <T extends { dispose: () => void }>(x: T) => (disposables.push(x), x);
  const mesh = <M extends Material>(g: BufferGeometry, m: M) => new Mesh(keep(g), m);
  const solid = (m: Mesh, cast = true) => {
    m.castShadow = cast;
    m.receiveShadow = true;
    return m;
  };

  // ---- light ------------------------------------------------------------------------------------------------------
  // A soft room to reflect: without it the truss, the lamps and the brass are black shapes (#1376).
  {
    const pm = new PMREMGenerator(renderer);
    const room = new RoomEnvironment();
    const env = pm.fromScene(room, 0.04);
    scene.environment = env.texture;
    scene.environmentIntensity = 0.32;
    room.dispose();
    pm.dispose();
    disposables.push(env);
  }
  scene.add(new HemisphereLight(0xa3aecf, 0x2a1c10, 0.8));
  const rim = new DirectionalLight(0x9fb4ff, 0.55);
  rim.position.set(-6, 9, -12);
  const fill = new DirectionalLight(0xffe2c0, 0.75);
  fill.position.set(5, 6, 12);
  scene.add(rim, fill);
  // The key: one fresnel off the front truss does the real lighting, with the shadows.
  const key = new SpotLight(0xfff0d8, 190, 22, 0.42, 0.6, 1.4);
  key.position.set(-2.6, 6, -0.9);
  key.target.position.copy(MARK).setY(0.6);
  key.castShadow = !PH;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.bias = -0.0004;
  key.shadow.camera.near = 1;
  key.shadow.camera.far = 20;
  scene.add(key, key.target);
  const back = new SpotLight(0xd8e4ff, 60, 18, 0.5, 0.8, 1.4);
  back.position.set(2.8, 6.2, -5.4);
  back.target.position.copy(MARK);
  scene.add(back, back.target);
  // The monitors' own glow on the desk.
  const screenGlow = new PointLight(0xbcd0ff, 14, 6, 1.5);
  screenGlow.position.set(0, 1.5, 5.6);
  scene.add(screenGlow);

  // Shared materials.
  const metal = keep(new MeshStandardMaterial({ color: 0x2a2a2e, metalness: 0.75, roughness: 0.38 }));
  const black = keep(new MeshStandardMaterial({ color: 0x0f0f12, metalness: 0.35, roughness: 0.5 }));
  const brass = keep(new MeshStandardMaterial({ color: 0x9c7c3c, metalness: 0.9, roughness: 0.32, emissive: 0x1e1506 }));
  const goldLine = keep(new LineBasicMaterial({ color: GOLD, transparent: true, opacity: 0.26, depthWrite: false }));
  const lineMats = new Map<number, LineBasicMaterial>();
  /** A wire skin over a solid: its hard edges in gold, the Lattice's drawing showing through. */
  const skin = <T extends Mesh>(m: T, op = 0.26, angle = 30): T => {
    let mat = goldLine;
    if (op !== 0.26) {
      mat = lineMats.get(op) ?? keep(new LineBasicMaterial({ color: GOLD, transparent: true, opacity: op, depthWrite: false }));
      lineMats.set(op, mat);
    }
    m.add(new LineSegments(keep(new EdgesGeometry(m.geometry, angle)), mat));
    return m;
  };
  const glowTex = (() => {
    const c = document.createElement("canvas");
    c.width = c.height = 128;
    const g = c.getContext("2d")!;
    const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, "rgba(255,255,255,1)");
    gr.addColorStop(0.25, "rgba(255,255,255,.45)");
    gr.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = gr;
    g.fillRect(0, 0, 128, 128);
    const t = keep(new CanvasTexture(c));
    t.colorSpace = SRGBColorSpace;
    return t;
  })();
  const glow = (col: number, size: number, op: number) => {
    const s = new Sprite(keep(new SpriteMaterial({ map: glowTex, color: col, transparent: true, opacity: op, depthWrite: false, blending: AdditiveBlending })));
    s.scale.setScalar(size);
    return s;
  };
  /** A rod from a to b (a stand's pole, a truss chord, a tripod leg). */
  const rodG = keep(new CylinderGeometry(1, 1, 1, 10));
  const UP = new Vector3(0, 1, 0);
  const rod = (a: Vector3, b: Vector3, r: number, m: Material = metal) => {
    const d = new Vector3().subVectors(b, a);
    const o = new Mesh(rodG, m);
    o.scale.set(r, d.length(), r);
    o.position.copy(a).addScaledVector(d, 0.5);
    o.quaternion.setFromUnitVectors(UP, d.normalize());
    return solid(o);
  };

  // ---- the floor --------------------------------------------------------------------------------------------------
  const floorTex = (() => {
    const c = document.createElement("canvas");
    c.width = c.height = 256;
    const g = c.getContext("2d")!;
    g.fillStyle = "#18181a";
    g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 900; i++) {
      g.fillStyle = `rgba(255,255,255,${Math.random() * 0.03})`;
      g.fillRect(Math.random() * 256, Math.random() * 256, 2 + Math.random() * 3, 2 + Math.random() * 3);
    }
    g.strokeStyle = "rgba(0,0,0,.55)";
    g.lineWidth = 2;
    g.strokeRect(0, 0, 256, 256);
    const t = keep(new CanvasTexture(c));
    t.wrapS = t.wrapT = RepeatWrapping;
    t.repeat.set(9, 9);
    t.colorSpace = SRGBColorSpace;
    return t;
  })();
  const floor = solid(mesh(new PlaneGeometry(36, 36), keep(new MeshStandardMaterial({ map: floorTex, color: 0x9a9690, metalness: 0.35, roughness: 0.42 }))), false);
  floor.rotation.x = -Math.PI / 2;
  scene.add(floor);
  // The stage's line on the floor, where the suite ends and the set begins: a gold hairline.
  {
    const l = mesh(new PlaneGeometry(13, 0.025), keep(new MeshBasicMaterial({ color: GOLD, transparent: true, opacity: 0.45 })));
    l.rotation.x = -Math.PI / 2;
    l.position.set(0, 0.006, 2.2);
    scene.add(l);
  }

  // ---- the sound stage: the green cyc ---------------------------------------------------------------------------
  // A floor-to-wall cove, swept across the stage: floor out front, a curve, then the wall.
  const CYC_W = 12.5;
  const cycGeo = (() => {
    const prof: [number, number][] = [];
    const Z0 = 0.6;
    const ZC = -5.4;
    const R = 1.7;
    const steps = 14;
    prof.push([Z0, 0]);
    for (let i = 0; i <= steps; i++) {
      const a = (i / steps) * (Math.PI / 2);
      prof.push([ZC - Math.sin(a) * R, R - Math.cos(a) * R]);
    }
    prof.push([ZC - R, 7.4]);
    const X = 24;
    const pos: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    for (let i = 0; i < prof.length; i++)
      for (let j = 0; j <= X; j++) {
        const x = -CYC_W / 2 + (j / X) * CYC_W;
        pos.push(x, prof[i]![1] + 0.004, prof[i]![0]);
        uv.push(j / X, i / (prof.length - 1));
      }
    for (let i = 0; i < prof.length - 1; i++)
      for (let j = 0; j < X; j++) {
        const a = i * (X + 1) + j;
        const b = a + X + 1;
        idx.push(a, b, a + 1, b, b + 1, a + 1);
      }
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
    g.setAttribute("uv", new BufferAttribute(new Float32Array(uv), 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  })();
  const cyc = solid(mesh(cycGeo, keep(new MeshStandardMaterial({ color: 0x3f8f5c, roughness: 0.92, metalness: 0, side: DoubleSide }))), false);
  scene.add(cyc);
  // The cyc's frame: two flats at its sides, braced from behind.
  for (const s of [-1, 1]) {
    const flat = solid(mesh(new BoxGeometry(0.14, 7.4, 2.6), keep(new MeshStandardMaterial({ color: 0x1b1b1e, metalness: 0.2, roughness: 0.8 }))));
    flat.position.set(s * (CYC_W / 2 + 0.07), 3.7, -6.0);
    scene.add(skin(flat, 0.18));
  }
  // The studio's back wall, dark acoustic panels behind the cyc.
  const panelTex = (() => {
    const c = document.createElement("canvas");
    c.width = c.height = 256;
    const g = c.getContext("2d")!;
    g.fillStyle = "#101012";
    g.fillRect(0, 0, 256, 256);
    for (let x = 0; x < 256; x += 64)
      for (let y = 0; y < 256; y += 64) {
        const gr = g.createLinearGradient(x, y, x + 64, y + 64);
        gr.addColorStop(0, "#1c1c20");
        gr.addColorStop(1, "#121215");
        g.fillStyle = gr;
        g.fillRect(x + 3, y + 3, 58, 58);
      }
    const t = keep(new CanvasTexture(c));
    t.wrapS = t.wrapT = RepeatWrapping;
    t.repeat.set(10, 5);
    t.colorSpace = SRGBColorSpace;
    return t;
  })();
  const wall = mesh(new PlaneGeometry(30, 14), keep(new MeshStandardMaterial({ map: panelTex, color: 0xaaaaaa, roughness: 0.95 })));
  wall.position.set(0, 7, -7.6);
  scene.add(wall);

  // ---- the set: a riser, the tall frame, the host's mark, a stool -----------------------------------------------
  const riser = solid(mesh(new BoxGeometry(3.4, 0.26, 2.1), keep(new MeshStandardMaterial({ color: 0x1d1c1f, metalness: 0.3, roughness: 0.6 }))));
  riser.position.set(0, 0.13, -3.4);
  scene.add(skin(riser, 0.4));
  const riserLip = mesh(new BoxGeometry(3.42, 0.03, 0.03), brass);
  riserLip.position.set(0, 0.26, -2.35);
  scene.add(riserLip);
  // The tall frame: a 9:16 light box standing on the riser, the shape every short is cut to.
  // Half as big again (Nikita, 2026-11-26: "make this video substantially bigger"); a click on it plays and pauses.
  const FRAME_W = 1.95;
  const FRAME_H = (FRAME_W * 16) / 9;
  const tallFrame = new Group();
  tallFrame.position.set(0, 0.26, -3.95);
  scene.add(tallFrame);
  const frameMat = keep(new MeshStandardMaterial({ color: 0x222226, metalness: 0.7, roughness: 0.3 }));
  const ledMat = keep(new MeshStandardMaterial({ color: 0xfff3dc, emissive: 0xffe9c4, emissiveIntensity: 1.6, roughness: 0.4 }));
  for (const [w, h, x, y] of [
    [FRAME_W + 0.16, 0.08, 0, FRAME_H + 0.04],
    [FRAME_W + 0.16, 0.08, 0, -0.04 + 0.08],
    [0.08, FRAME_H, -FRAME_W / 2 - 0.04, FRAME_H / 2 + 0.04],
    [0.08, FRAME_H, FRAME_W / 2 + 0.04, FRAME_H / 2 + 0.04],
  ] as const) {
    const bar = solid(mesh(new BoxGeometry(w, h, 0.14), frameMat));
    bar.position.set(x, y, 0);
    tallFrame.add(skin(bar, 0.4));
    const led = mesh(new BoxGeometry(w > h ? w - 0.1 : 0.025, w > h ? 0.025 : h - 0.06, 0.02), ledMat);
    led.position.set(x, y, 0.075);
    tallFrame.add(led);
  }
  {
    const feet = solid(mesh(new BoxGeometry(FRAME_W + 0.5, 0.06, 0.5), frameMat));
    feet.position.set(0, 0.03, 0);
    tallFrame.add(feet);
    const g1 = glow(0xffe2b0, 4.2, 0.22);
    g1.position.set(0, FRAME_H / 2, 0.2);
    tallFrame.add(g1);
  }
  // The host's mark, taped on the riser: a gold-tape cross.
  for (const r of [Math.PI / 4, -Math.PI / 4]) {
    const t = mesh(new BoxGeometry(0.42, 0.006, 0.05), keep(new MeshStandardMaterial({ color: 0xd9b45e, emissive: 0x3a2a08, roughness: 0.5 })));
    t.rotation.y = r;
    t.position.set(0, 0.263, -3.0);
    scene.add(t);
  }
  // A tall stool by the frame, for the analogy's props.
  {
    const st = new Group();
    st.position.set(1.5, 0.26, -2.75);
    const seat = solid(mesh(new CylinderGeometry(0.22, 0.22, 0.06, 24), keep(new MeshStandardMaterial({ color: 0x3a2618, roughness: 0.55 }))));
    seat.position.y = 0.78;
    st.add(skin(seat, 0.3));
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * Math.PI * 2;
      st.add(rod(new Vector3(Math.cos(a) * 0.2, 0, Math.sin(a) * 0.2), new Vector3(Math.cos(a) * 0.12, 0.76, Math.sin(a) * 0.12), 0.016));
    }
    const ring = mesh(new TorusGeometry(0.16, 0.012, 6, 32), metal);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.3;
    st.add(ring);
    scene.add(st);
  }

  // ---- the review: the cut in the tall frame, and the show's cutouts standing by (#1229) ---------------------------
  const vidMat = keep(new MeshBasicMaterial({ color: 0xffffff, toneMapped: false }));
  const vidPlane = mesh(new PlaneGeometry(FRAME_W, FRAME_H), vidMat);
  vidPlane.position.set(0, FRAME_H / 2 + 0.04, 0.03);
  vidPlane.visible = false;
  tallFrame.add(vidPlane);
  // The cut's cover, over the player's still first frame until it plays.
  const posterMat = keep(new MeshBasicMaterial({ color: 0xffffff, toneMapped: false }));
  const posterPlane = mesh(new PlaneGeometry(FRAME_W, FRAME_H), posterMat);
  posterPlane.position.set(0, FRAME_H / 2 + 0.04, 0.036);
  posterPlane.visible = false;
  tallFrame.add(posterPlane);
  const posterLoader = new TextureLoader();
  let posterUrl: string | null = null;
  let posterOn = false;
  const setPoster = (url: string | null) => {
    if (url === posterUrl) return;
    posterUrl = url;
    posterOn = false;
    if (!url) return;
    posterLoader.load(
      url,
      (t) => {
        // A slower answer for a cover he has already left.
        if (posterUrl !== url) return t.dispose();
        t.colorSpace = SRGBColorSpace;
        t.anisotropy = 4;
        const { width, height } = t.image as { width: number; height: number };
        const k = width / height / (FRAME_W / FRAME_H);
        if (k > 1) t.repeat.set(1 / k, 1);
        else t.repeat.set(1, k);
        t.offset.set((1 - t.repeat.x) / 2, (1 - t.repeat.y) / 2);
        posterMat.map?.dispose();
        posterMat.map = t;
        posterMat.needsUpdate = true;
        posterOn = true;
      },
      undefined,
      () => undefined,
    );
  };
  // The frame's foot: where the cut is up to, and the notes on it.
  const footC = document.createElement("canvas");
  footC.width = 1024;
  footC.height = 40;
  const footTex = keep(new CanvasTexture(footC));
  footTex.colorSpace = SRGBColorSpace;
  const foot = mesh(new PlaneGeometry(FRAME_W + 0.16, ((FRAME_W + 0.16) * 40) / 1024), keep(new MeshBasicMaterial({ map: footTex, toneMapped: false, transparent: true })));
  foot.position.set(0, 0.04, 0.085);
  foot.visible = false;
  tallFrame.add(foot);
  const swayers: { o: Group; ph: number; amp: number; rate: number }[] = [];
  {
    const loader = new TextureLoader();
    // The show's own art on cardboard (Nikita, 2026-11-25: never remake the puppets in 3D): the real cut-out on the
    // front, plain cardboard on the back, and a wooden stick; only the board and stick are 3D.
    const stickMat = keep(new MeshStandardMaterial({ color: 0x8a6239, roughness: 0.8 }));
    const prop = (file: string, h: number, x: number, y: number, z: number, yaw = 0, onRod = true, amp = 0.025) => {
      const g = new Group();
      g.position.set(x, y, z);
      g.rotation.y = yaw;
      scene.add(g);
      const board = new Group();
      g.add(board);
      const face = (name: string, back: boolean) => {
        const tex = keep(loader.load(new URL(`./props/${name}.webp`, import.meta.url).href, (t) => {
          const img = t.image as { width: number; height: number };
          board.scale.x = img.width / img.height;
        }));
        tex.colorSpace = SRGBColorSpace;
        const m = mesh(new PlaneGeometry(h, h), keep(new MeshStandardMaterial({ map: tex, alphaTest: 0.5, roughness: 0.92, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.16 })));
        m.position.set(0, h / 2, back ? -0.012 : 0);
        if (back) m.rotation.y = Math.PI;
        m.castShadow = true;
        board.add(m);
      };
      face(file, false);
      face(`${file}-back`, true);
      board.scale.x = 0.6;
      if (onRod) g.add(rod(new Vector3(0, -y + 0.27, -0.03), new Vector3(0, h * 0.18, -0.03), 0.014, stickMat));
      swayers.push({ o: g, ph: Math.random() * 6, amp, rate: 0.6 + Math.random() * 0.5 });
    };
    // Around the room, off the stage and the green (Nikita, 2026-11-25): life-size standees on the studio floor, each
    // turned to face the suite. Clear of the cyc (x within CYC_W / 2 from z 0.6 back) and of the desk's monitors.
    const floorProp = (file: string, h: number, x: number, z: number, amp = 0.012) => prop(file, h, x, 0, z, Math.atan2(-x, 16 - z), false, amp);
    floorProp("hero", 1.9, -3.9, 1.6);
    floorProp("horde-c", 1.75, 3.5, 1.1);
    floorProp("horde-a", 2.1, -7.3, -1.2);
    floorProp("horde-b", 2.2, 8.6, -3.4);
    floorProp("horde-a", 2.3, -7.9, -5.2);
    floorProp("horde-c", 2.2, 8.0, -5.4);
    floorProp("guide", 1.0, 6.9, 1.6, 0.006);
    floorProp("hand", 1.1, -7.0, 1.6, 0.02);
    // The show's profile photo, a framed print on the edit desk.
    {
      const tex = keep(loader.load(new URL("./props/profile.webp", import.meta.url).href));
      tex.colorSpace = SRGBColorSpace;
      const fr = new Group();
      fr.position.set(-1.25, 0.82, 5.62);
      fr.rotation.set(-0.18, 0.35, 0);
      scene.add(fr);
      const body = solid(mesh(new BoxGeometry(0.34, 0.34, 0.025), keep(new MeshStandardMaterial({ color: 0x2a1c12, roughness: 0.5 }))));
      body.position.y = 0.17;
      fr.add(body);
      const pic = mesh(new PlaneGeometry(0.28, 0.28), keep(new MeshStandardMaterial({ map: tex, roughness: 0.6 })));
      pic.position.set(0, 0.17, 0.0135);
      fr.add(pic);
    }
  }

  // ---- the rigging: truss, fresnels, their beams -----------------------------------------------------------------
  const TRUSS_Y = 6.3;
  const T = 0.32;
  const chordM = keep(new MeshStandardMaterial({ color: 0x8c8c92, metalness: 0.9, roughness: 0.28 }));
  const truss = (a: Vector3, b: Vector3) => {
    const d = new Vector3().subVectors(b, a);
    const len = d.length();
    const dir = d.clone().normalize();
    const side = new Vector3().crossVectors(dir, UP).normalize();
    const up = UP.clone();
    const corners = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ].map(([s, u]) => side.clone().multiplyScalar((s! * T) / 2).addScaledVector(up, (u! * T) / 2));
    for (const c of corners) scene.add(rod(a.clone().add(c), b.clone().add(c), 0.022, chordM));
    // The lattice: zigzag braces on every face, one instanced mesh.
    const n = Math.max(2, Math.round(len / T));
    const lat = new InstancedMesh(rodG, chordM, n * 4);
    const M = new Matrix4();
    const q = new Quaternion();
    const s = new Vector3();
    const p = new Vector3();
    let k = 0;
    for (let f = 0; f < 4; f++) {
      const c0 = corners[f]!;
      const c1 = corners[(f + 1) % 4]!;
      for (let i = 0; i < n; i++) {
        const t0 = i / n;
        const t1 = (i + 1) / n;
        const A = a.clone().addScaledVector(d, t0).add(i % 2 ? c0 : c1);
        const B = a.clone().addScaledVector(d, t1).add(i % 2 ? c1 : c0);
        const e = new Vector3().subVectors(B, A);
        p.copy(A).addScaledVector(e, 0.5);
        s.set(0.011, e.length(), 0.011);
        q.setFromUnitVectors(UP, e.normalize());
        M.compose(p, q, s);
        lat.setMatrixAt(k++, M);
      }
    }
    lat.castShadow = true;
    scene.add(lat);
    disposables.push({ dispose: () => lat.dispose() });
  };
  const tF = new Vector3(-5.6, TRUSS_Y, -1.0);
  const tF2 = new Vector3(5.6, TRUSS_Y, -1.0);
  const tB = new Vector3(-5.6, TRUSS_Y + 0.4, -5.6);
  const tB2 = new Vector3(5.6, TRUSS_Y + 0.4, -5.6);
  truss(tF, tF2);
  truss(tB, tB2);
  truss(tF, tB);
  truss(tF2, tB2);
  // Chain hoists up into the dark: the rig hangs from the grid above.
  for (const p of [tF, tF2, tB, tB2]) scene.add(rod(p.clone().setY(p.y + 0.2), p.clone().setY(p.y + 6), 0.012, metal));

  // A fresnel: can, yoke, barn doors, a warm lens, and a soft beam of haze to the mark.
  const beamMat = keep(
    new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      side: DoubleSide,
      uniforms: { t: { value: 0 } },
      vertexShader: `varying vec2 vU; varying vec3 vN, vV; void main(){ vU = uv; vec4 mv = modelViewMatrix * vec4(position, 1.); vV = normalize(-mv.xyz); vN = normalize(normalMatrix * normal); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform float t; varying vec2 vU; varying vec3 vN, vV;
        void main(){ float along = vU.y; float side = pow(abs(dot(vN, vV)), 1.6);
          float a = side * smoothstep(0., .25, along) * (.55 + .45 * along) * (.9 + .1 * sin(t * .7 + along * 6.));
          gl_FragColor = vec4(vec3(1., .91, .74) * a * .085, 1.); }`,
    }),
  );
  const fresnelLens = keep(new MeshStandardMaterial({ color: 0xfff4e0, emissive: 0xffe2b0, emissiveIntensity: 2.2, roughness: 0.2 }));
  const canG = keep(new CylinderGeometry(0.17, 0.2, 0.42, 20));
  const doorG = keep(new BoxGeometry(0.34, 0.2, 0.012));
  const fresnel = (at: Vector3, aim: Vector3, beam: boolean) => {
    const g = new Group();
    g.position.copy(at);
    scene.add(g);
    // The yoke hangs from the truss.
    g.add(rod(new Vector3(0, 0.05, 0), new Vector3(0, 0.38, 0), 0.02));
    const head = new Group();
    g.add(head);
    g.updateMatrixWorld(true);
    head.lookAt(aim);
    const can = solid(new Mesh(canG, black));
    can.rotation.x = Math.PI / 2;
    head.add(skin(can, 0.3));
    const lens = new Mesh(keep(new CircleGeometry(0.15, 24)), fresnelLens);
    lens.position.z = 0.215;
    head.add(lens);
    for (let k = 0; k < 4; k++) {
      const d = new Mesh(doorG, black);
      const a = (k / 4) * Math.PI * 2;
      d.position.set(Math.cos(a) * 0.19, Math.sin(a) * 0.19, 0.3);
      d.rotation.z = a + Math.PI / 2;
      d.rotateX(Math.PI / 2 + 0.35);
      head.add(d);
    }
    const lg = glow(0xffd9a0, 0.9, 0.5);
    lg.position.z = 0.26;
    head.add(lg);
    if (beam) {
      const len = at.distanceTo(aim) * 0.92;
      const cone = new Mesh(keep(new ConeGeometry(0.85, len, 28, 1, true)), beamMat);
      cone.rotation.x = -Math.PI / 2;
      cone.position.z = 0.22 + len / 2;
      // The cone's uv runs tip (0) to base (1) once flipped: the beam brightens away from the lens.
      cone.scale.y = -1;
      head.add(cone);
    }
    return g;
  };
  [-3.3, -1.1, 1.1, 3.3].forEach((x, i) => fresnel(new Vector3(x, TRUSS_Y - 0.62, -1.0), MARK, i === 0 || i === 2 || !PH));
  [-2.2, 2.2].forEach((x) => fresnel(new Vector3(x, TRUSS_Y - 0.22, -5.6), new Vector3(0, 1.8, -3.2), false));

  // ---- stands: a softbox and a ring light, both turned to the mark ---------------------------------------------
  const stand = (x: number, z: number, h: number) => {
    const g = new Group();
    g.position.set(x, 0, z);
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * Math.PI * 2 + 0.4;
      g.add(rod(new Vector3(Math.cos(a) * 0.5, 0.01, Math.sin(a) * 0.5), new Vector3(0, 0.55, 0), 0.016));
    }
    g.add(rod(new Vector3(0, 0.5, 0), new Vector3(0, h, 0), 0.022));
    scene.add(g);
    return g;
  };
  {
    const s = stand(-3.4, -2.0, 2.3);
    const box = new Group();
    box.position.set(0, 2.35, 0);
    s.add(box);
    s.updateMatrixWorld(true);
    box.lookAt(MARK.clone().setY(2.1));
    // A softbox: a four-sided cone, its open face a white diffuser glowing at the mark.
    const sb = solid(mesh(new ConeGeometry(0.75, 0.7, 4, 1, true), keep(new MeshStandardMaterial({ color: 0x141416, roughness: 0.85, side: DoubleSide }))));
    // Its point at the back, its open face at the diffuser.
    sb.rotation.set(-Math.PI / 2, Math.PI / 4, 0);
    sb.position.z = 0.3;
    box.add(skin(sb, 0.3));
    const diff = mesh(new PlaneGeometry(1.04, 1.04), keep(new MeshStandardMaterial({ color: 0xfaf5ec, emissive: 0xfff1dc, emissiveIntensity: 1.3, side: DoubleSide })));
    diff.position.z = 0.66;
    box.add(diff);
    const gl = glow(0xfff0d6, 2.6, 0.18);
    gl.position.z = 0.75;
    box.add(gl);
  }
  {
    const s = stand(3.3, -2.2, 1.95);
    const ring = new Group();
    ring.position.set(0, 2.1, 0);
    s.add(ring);
    s.updateMatrixWorld(true);
    ring.lookAt(MARK.clone().setY(1.95));
    const rl = solid(mesh(new TorusGeometry(0.42, 0.06, 14, 64), keep(new MeshStandardMaterial({ color: 0x1a1a1d, metalness: 0.5, roughness: 0.4 }))));
    ring.add(skin(rl, 0.25, 50));
    const ledR = mesh(new TorusGeometry(0.42, 0.028, 8, 64), keep(new MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff6ea, emissiveIntensity: 1.8 })));
    ledR.position.z = 0.04;
    ring.add(ledR);
    const gl = glow(0xfff6ea, 1.8, 0.2);
    gl.position.z = 0.1;
    ring.add(gl);
  }

  // ---- the camera, on its tripod, turned to the mark --------------------------------------------------------------
  const camRig = new Group();
  camRig.position.set(1.9, 0, 0.4);
  scene.add(camRig);
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * Math.PI * 2 + 0.6;
    camRig.add(rod(new Vector3(Math.cos(a) * 0.62, 0.01, Math.sin(a) * 0.62), new Vector3(0, 1.22, 0), 0.026, black));
  }
  {
    const spreader = mesh(new TorusGeometry(0.28, 0.012, 6, 3), metal);
    spreader.rotation.x = Math.PI / 2;
    spreader.position.y = 0.42;
    camRig.add(spreader);
  }
  const headPan = new Group();
  headPan.position.y = 1.3;
  camRig.add(headPan);
  camRig.updateMatrixWorld(true);
  headPan.lookAt(MARK.clone().setY(1.3));
  {
    const fluid = solid(mesh(new BoxGeometry(0.22, 0.12, 0.26), black));
    headPan.add(fluid);
    const body = solid(mesh(new BoxGeometry(0.26, 0.28, 0.48), keep(new MeshStandardMaterial({ color: 0x3a3a40, metalness: 0.6, roughness: 0.36 }))));
    body.position.y = 0.21;
    headPan.add(skin(body, 0.34));
    const lens = solid(mesh(new CylinderGeometry(0.085, 0.1, 0.36, 24), keep(new MeshStandardMaterial({ color: 0x0c0c0e, metalness: 0.6, roughness: 0.3 }))));
    lens.rotation.x = Math.PI / 2;
    lens.position.set(0, 0.22, 0.42);
    headPan.add(skin(lens, 0.3));
    const glass = mesh(new CircleGeometry(0.08, 24), keep(new MeshStandardMaterial({ color: 0x0a1020, metalness: 1, roughness: 0.05, emissive: 0x0a1428 })));
    glass.position.set(0, 0.22, 0.601);
    headPan.add(glass);
    const matte = solid(mesh(new BoxGeometry(0.34, 0.26, 0.12), black));
    matte.position.set(0, 0.22, 0.64);
    headPan.add(skin(matte, 0.24));
    const handle = rod(new Vector3(0, 0.36, -0.14), new Vector3(0, 0.36, 0.16), 0.016, metal);
    headPan.add(handle);
    headPan.add(rod(new Vector3(0, 0.35, -0.12), new Vector3(0, 0.42, -0.12), 0.014), rod(new Vector3(0, 0.35, 0.14), new Vector3(0, 0.42, 0.14), 0.014));
    headPan.children.at(-1)!.position.y += 0.04;
    headPan.children.at(-2)!.position.y += 0.04;
    // Its viewfinder: tall, as tall as a phone.
    const vf = solid(mesh(new BoxGeometry(0.13, 0.22, 0.025), black));
    vf.position.set(-0.2, 0.3, -0.12);
    vf.rotation.y = -0.5;
    headPan.add(vf);
    const vfScreen = mesh(new PlaneGeometry(0.11, 0.19), keep(new MeshBasicMaterial({ color: 0x1b2a22 })));
    vfScreen.position.set(-0.2 - Math.sin(0.5) * 0.0135 * -1, 0.3, -0.1335);
    vfScreen.rotation.y = Math.PI - 0.5;
    headPan.add(vfScreen);
    // Pan bar, back to the operator.
    headPan.add(rod(new Vector3(0.05, 0, -0.1), new Vector3(0.22, -0.18, -0.7), 0.014, black));
  }
  // The tally lamp, dark: nothing is rolling.
  const tallyMat = keep(new MeshStandardMaterial({ color: 0x3a1414, emissive: 0x3a0c0c, emissiveIntensity: 0.6, roughness: 0.3 }));
  const tally = mesh(new SphereGeometry(0.035, 12, 10), tallyMat);
  tally.position.set(0.1, 0.4, 0.18);
  headPan.add(tally);

  // ---- the edit suite -------------------------------------------------------------------------------------------
  const DESK_Z = 5.35;
  /** The writer's desk (#1297): where it stands and which way it faces (toward the suite). */
  const WRITER = { x: -5.7, z: 4.6, yaw: 0.85 };
  /** The mix board (#1298): the writer's desk's mirror, off the stage's right, facing the suite. */
  const MIXER = { x: 5.1, z: 4.0, yaw: -0.85 };
  /** The analytics corner (#1299): upstage right, beside the set, turned to the suite. */
  const ANALYTICS = { x: 5.6, z: -1.9, yaw: -0.95 };
  const DESK_Y = 0.78;
  const walnutTex = (() => {
    const c = document.createElement("canvas");
    c.width = 512;
    c.height = 128;
    const g = c.getContext("2d")!;
    g.fillStyle = "#2c1d13";
    g.fillRect(0, 0, 512, 128);
    for (let i = 0; i < 70; i++) {
      g.strokeStyle = `rgba(${Math.random() < 0.5 ? "20,12,6" : "70,46,28"},${0.25 + Math.random() * 0.35})`;
      g.lineWidth = 0.6 + Math.random() * 1.6;
      g.beginPath();
      const y = Math.random() * 128;
      g.moveTo(0, y);
      for (let x = 0; x <= 512; x += 32) g.lineTo(x, y + Math.sin(x * 0.02 + i) * 3 + (Math.random() - 0.5) * 2);
      g.stroke();
    }
    const t = keep(new CanvasTexture(c));
    t.colorSpace = SRGBColorSpace;
    return t;
  })();
  const walnut = keep(new MeshStandardMaterial({ map: walnutTex, color: 0xb59a86, roughness: 0.5, metalness: 0.08 }));
  const deskTop = solid(mesh(new BoxGeometry(6.2, 0.08, 1.35), walnut));
  deskTop.position.set(0, DESK_Y, DESK_Z);
  scene.add(skin(deskTop, 0.38));
  const deskEdge = mesh(new BoxGeometry(6.22, 0.02, 0.02), brass);
  deskEdge.position.set(0, DESK_Y - 0.03, DESK_Z - 0.68);
  scene.add(deskEdge);
  for (const x of [-2.55, 2.55]) {
    const ped = solid(mesh(new BoxGeometry(0.9, DESK_Y - 0.04, 1.2), keep(new MeshStandardMaterial({ color: 0x18181b, metalness: 0.4, roughness: 0.55 }))));
    ped.position.set(x, (DESK_Y - 0.04) / 2, DESK_Z + 0.02);
    scene.add(skin(ped, 0.22));
  }
  {
    const modesty = solid(mesh(new BoxGeometry(4.2, 0.46, 0.04), black));
    modesty.position.set(0, DESK_Y - 0.3, DESK_Z - 0.55);
    scene.add(modesty);
  }
  // The monitors: a wide timeline in the middle, the tall preview at its left, the bin at its right.
  const SCREEN_PX = 1024;
  const screens: { canvas: HTMLCanvasElement; tex: CanvasTexture; mat: MeshBasicMaterial; w: number; h: number }[] = [];
  const cssScreens: Partial<Record<ScreenId, HTMLElement>> = {};
  const screenPose = {} as Record<ScreenId, { at: Vector3; normal: Vector3; w: number; h: number }>;
  const monitors: Group[] = [];
  const monitor = (w: number, h: number, x: number, y: number, z: number, yaw: number, tilt = -0.06, id?: ScreenId) => {
    const g = new Group();
    g.position.set(x, 0, z);
    g.rotation.y = yaw;
    scene.add(g);
    const bez = solid(mesh(new BoxGeometry(w + 0.06, h + 0.06, 0.05), keep(new MeshStandardMaterial({ color: 0x0c0c0e, metalness: 0.5, roughness: 0.35 }))));
    bez.position.y = y;
    bez.rotation.x = tilt;
    g.add(skin(bez, 0.42));
    const backBox = solid(mesh(new BoxGeometry(w * 0.6, h * 0.55, 0.08), metal));
    backBox.position.set(0, y, -0.06);
    backBox.rotation.x = tilt;
    g.add(backBox);
    const c = document.createElement("canvas");
    c.width = SCREEN_PX;
    c.height = Math.round((SCREEN_PX * h) / w);
    const tex = keep(new CanvasTexture(c));
    tex.colorSpace = SRGBColorSpace;
    tex.anisotropy = 4;
    const mat = keep(new MeshBasicMaterial({ map: tex, toneMapped: false }));
    const scr = mesh(new PlaneGeometry(w, h), mat);
    scr.position.set(0, y, 0.027);
    scr.rotation.x = tilt;
    // Off the plane's tilt: keep it flush with the bezel's face.
    scr.position.z += Math.sin(-tilt) * 0;
    g.add(scr);
    g.add(rod(new Vector3(0, DESK_Y + 0.04, -0.12), new Vector3(0, y - h * 0.2, -0.1), 0.03, metal));
    const foot = solid(mesh(new BoxGeometry(Math.min(0.5, w * 0.4), 0.025, 0.32), metal));
    foot.position.set(0, DESK_Y + 0.05, -0.1);
    g.add(foot);
    const gl = glow(0x9fb4ff, Math.max(w, h) * 1.6, 0.06);
    gl.position.set(0, y, 0.3);
    g.add(gl);
    screens.push({ canvas: c, tex, mat, w, h });
    // No page on the glass on a phone (#1313): the phone lays its screens flat under the stage, and each page here is a
    // 3D-transformed layer twice its CSS size. Eight of them (since #1297-#1305) ran an iPhone's tab out of memory: the
    // Studio went black and Safari reloaded it.
    if (id && !PH) {
      // The screen's real page, laid on the glass (CSS3DRenderer), so it works like any page.
      const css = SCREEN_CSS[id];
      const el = document.createElement("div");
      el.className = "st-screen";
      el.dataset.screen = id;
      el.style.width = `${css.w}px`;
      el.style.height = `${css.h}px`;
      // Rasterised at twice its size, then scaled down: the page stays crisp when the camera dollies in close.
      // A plain transform, not CSS zoom: zoom inside the CSS3D layer threw off its size and its pointer hits.
      el.style.transform = `scale(${PAGE_ZOOM})`;
      el.style.transformOrigin = "0 0";
      const holder = document.createElement("div");
      holder.className = "st-screen-holder";
      holder.style.pointerEvents = "none";
      holder.style.width = `${css.w * PAGE_ZOOM}px`;
      holder.style.height = `${css.h * PAGE_ZOOM}px`;
      holder.appendChild(el);
      const obj = new CSS3DObject(holder);
      obj.position.set(0, y, 0.03);
      obj.rotation.x = tilt;
      obj.scale.setScalar(w / (css.w * PAGE_ZOOM));
      g.add(obj);
      cssScreens[id] = el;
      g.updateMatrixWorld(true);
      const at = new Vector3(0, y, 0.03).applyMatrix4(g.matrixWorld);
      const normal = new Vector3(0, 0, 1).applyEuler(new Euler(tilt, yaw, 0, "YXZ"));
      screenPose[id] = { at, normal, w, h: (w * css.h) / css.w };
    }
    monitors.push(g);
    return g;
  };
  // Bigger since the desk moved onto them (#1229). Three monitors, like an edit bay (#1299): Program in the middle (the
  // cut, its timeline and the notes), Reference at its left (a second player on the same playhead), Publish at its
  // right (readiness, platforms, the slot). The numbers moved to their own corner.
  monitor(2.9, 1.5, 0, 1.72, DESK_Z - 0.32, 0, -0.04, "edit");
  monitor(1.55, 1.05, -2.3, 1.52, DESK_Z - 0.06, 0.42, -0.04, "ref");
  monitor(1.55, 1.05, 2.3, 1.52, DESK_Z - 0.06, -0.42, -0.04, "publish");

  // ---- the writer's desk (#1297) ------------------------------------------------------------------------------------
  // Its own corner off the stage's left, turned toward the suite (Nikita, 2026-12-01: "a writer's desk… where we
  // workshop… the planning ideas, the writing, the script"): the script on a big monitor, the pitches on a smaller
  // one at its left, a brass lamp, a stack of drafts and a mug. Same height as the edit desk, so the monitors stand
  // on it the same way.
  {
    const at = (lx: number, lz: number) => ({ x: WRITER.x + lx * Math.cos(WRITER.yaw) + lz * Math.sin(WRITER.yaw), z: WRITER.z - lx * Math.sin(WRITER.yaw) + lz * Math.cos(WRITER.yaw) });
    const g = new Group();
    g.position.set(WRITER.x, 0, WRITER.z);
    g.rotation.y = WRITER.yaw;
    scene.add(g);
    const top = solid(mesh(new BoxGeometry(4.5, 0.08, 1.2), walnut));
    top.position.set(-0.45, DESK_Y, 0.05);
    g.add(skin(top, 0.38));
    const edge = mesh(new BoxGeometry(4.52, 0.02, 0.02), brass);
    edge.position.set(-0.45, DESK_Y - 0.03, 0.66);
    g.add(edge);
    // Four turned legs, a writing table rather than a console.
    for (const [lx, lz] of [[-2.55, -0.45], [1.65, -0.45], [-2.55, 0.55], [1.65, 0.55]] as const) {
      const leg = solid(mesh(new CylinderGeometry(0.04, 0.03, DESK_Y - 0.04, 10), walnut));
      leg.position.set(lx, (DESK_Y - 0.04) / 2, lz);
      g.add(leg);
    }
    // A stack of drafts and a loose page.
    const paper = keep(new MeshStandardMaterial({ color: 0xece4d2, roughness: 0.9 }));
    for (let k = 0; k < 7; k++) {
      const sheet = solid(mesh(new BoxGeometry(0.3, 0.012, 0.4), paper), k === 6);
      sheet.position.set(1.05 + Math.sin(k * 1.7) * 0.015, DESK_Y + 0.05 + k * 0.013, 0.22 + Math.cos(k * 2.3) * 0.015);
      sheet.rotation.y = Math.sin(k * 3.1) * 0.08;
      g.add(sheet);
    }
    const loose = solid(mesh(new BoxGeometry(0.3, 0.006, 0.4), paper), false);
    loose.position.set(0.25, DESK_Y + 0.047, 0.32);
    loose.rotation.y = -0.35;
    g.add(loose);
    const pencil = mesh(new CylinderGeometry(0.008, 0.008, 0.2, 6), keep(new MeshStandardMaterial({ color: 0xd9a63a, roughness: 0.6 })));
    pencil.rotation.z = Math.PI / 2;
    pencil.rotation.y = 0.6;
    pencil.position.set(0.3, DESK_Y + 0.06, 0.3);
    g.add(pencil);
    const mug = solid(mesh(new CylinderGeometry(0.055, 0.05, 0.11, 18), keep(new MeshStandardMaterial({ color: 0x6b2f2a, roughness: 0.5 }))));
    mug.position.set(-2.25, DESK_Y + 0.095, 0.35);
    g.add(mug);
    // The lamp: a brass arm and a green shade, warm light on the drafts.
    const lampBase = solid(mesh(new CylinderGeometry(0.1, 0.12, 0.03, 20), brass));
    lampBase.position.set(1.55, DESK_Y + 0.055, -0.2);
    g.add(lampBase);
    g.add(rod(new Vector3(1.55, DESK_Y + 0.06, -0.2), new Vector3(1.45, DESK_Y + 0.5, -0.12), 0.012, brass));
    g.add(rod(new Vector3(1.45, DESK_Y + 0.5, -0.12), new Vector3(1.2, DESK_Y + 0.55, 0.08), 0.012, brass));
    const shade = solid(mesh(new ConeGeometry(0.13, 0.16, 20, 1, true), keep(new MeshStandardMaterial({ color: 0x1f4a33, metalness: 0.3, roughness: 0.45, side: DoubleSide }))));
    shade.position.set(1.18, DESK_Y + 0.52, 0.1);
    shade.rotation.z = 0.35;
    g.add(shade);
    const bulb = glow(0xffd9a0, 0.9, 0.5);
    bulb.position.set(1.16, DESK_Y + 0.46, 0.12);
    g.add(bulb);
    const lamp = new PointLight(0xffd29a, PH ? 2.5 : 4, 3.2, 1.6);
    lamp.position.set(1.1, DESK_Y + 0.4, 0.15);
    g.add(lamp);
    // A floor rug marks the corner.
    const rug = mesh(new PlaneGeometry(5.4, 2.6), keep(new MeshStandardMaterial({ color: 0x2a1d17, roughness: 0.95 })));
    rug.rotation.x = -Math.PI / 2;
    rug.position.set(-0.45, 0.006, 0.6);
    rug.receiveShadow = true;
    g.add(rug);
    const big = at(-0.25, -0.3);
    monitor(2.3, 1.44, big.x, 1.74, big.z, WRITER.yaw, -0.04, "writers");
    const side = at(-2.0, 0.0);
    monitor(1.25, 0.85, side.x, 1.5, side.z, WRITER.yaw + 0.42, -0.04, "pitch");
  }

  // ---- the mix board (#1298) ---------------------------------------------------------------------------------------
  // Its own corner off the stage's right, the writer's desk's mirror (Nikita, 2026-12-01: "a mix board for sound…
  // where I could actually change volumes… and see a timeline on the volumes"): a long console with a sloped bank of
  // channel strips (faders, knobs, a meter each), the tracks' timeline on a big monitor behind it, and a pair of
  // studio monitors on stands at its ends.
  {
    const at = (lx: number, lz: number) => ({ x: MIXER.x + lx * Math.cos(MIXER.yaw) + lz * Math.sin(MIXER.yaw), z: MIXER.z - lx * Math.sin(MIXER.yaw) + lz * Math.cos(MIXER.yaw) });
    const g = new Group();
    g.position.set(MIXER.x, 0, MIXER.z);
    g.rotation.y = MIXER.yaw;
    scene.add(g);
    const top = solid(mesh(new BoxGeometry(4.5, 0.08, 1.2), walnut));
    top.position.set(0.45, DESK_Y, 0.05);
    g.add(skin(top, 0.38));
    const edge = mesh(new BoxGeometry(4.52, 0.02, 0.02), brass);
    edge.position.set(0.45, DESK_Y - 0.03, 0.66);
    g.add(edge);
    // A closed base, a console rather than a table.
    const base = solid(mesh(new BoxGeometry(4.3, DESK_Y - 0.06, 1.0), black));
    base.position.set(0.45, (DESK_Y - 0.06) / 2, 0.0);
    g.add(base);
    // The console: a sloped bank of channel strips toward the chair.
    const bank = new Group();
    bank.position.set(0.45, DESK_Y + 0.1, 0.25);
    bank.rotation.x = 0.2;
    g.add(bank);
    const plate = solid(mesh(new BoxGeometry(3.3, 0.09, 0.62), keep(new MeshStandardMaterial({ color: 0x17181d, metalness: 0.55, roughness: 0.4 }))));
    bank.add(skin(plate, 0.4));
    const STRIPS = 16;
    const slotMat = keep(new MeshStandardMaterial({ color: 0x050506, roughness: 0.8 }));
    const capMat = keep(new MeshStandardMaterial({ color: 0xd8d2c4, roughness: 0.45 }));
    const capGold = keep(new MeshStandardMaterial({ color: 0xc9a85c, metalness: 0.6, roughness: 0.35 }));
    const knobMat = keep(new MeshStandardMaterial({ color: 0x2a2b31, metalness: 0.3, roughness: 0.5 }));
    for (let k = 0; k < STRIPS; k++) {
      const x = -1.5 + (k * 3.0) / (STRIPS - 1);
      const master = k === STRIPS - 1;
      const slot = mesh(new BoxGeometry(0.018, 0.006, 0.26), slotMat);
      slot.position.set(x, 0.048, 0.13);
      bank.add(slot);
      const cap = solid(mesh(new BoxGeometry(0.07, 0.035, 0.04), master ? capGold : capMat), false);
      cap.position.set(x, 0.065, 0.13 + Math.sin(k * 1.9) * 0.08);
      bank.add(cap);
      for (let j = 0; j < 3; j++) {
        const knob = mesh(new CylinderGeometry(0.022, 0.025, 0.03, 12), knobMat);
        knob.position.set(x, 0.06, -0.08 - j * 0.07);
        bank.add(knob);
      }
      const meter = glow(master ? 0xffd27a : 0x7fe39a, 0.05, 0.7);
      meter.scale.set(0.02, 0.03 + 0.05 * Math.abs(Math.sin(k * 2.3 + 0.4)), 1);
      meter.position.set(x + 0.05, 0.07, -0.12);
      bank.add(meter);
    }
    // Two studio monitors on stands, one at each end, toed in to the chair.
    const cab = keep(new MeshStandardMaterial({ color: 0x141418, roughness: 0.55 }));
    const cone = keep(new MeshStandardMaterial({ color: 0x2b2b30, metalness: 0.2, roughness: 0.6 }));
    for (const [lx, toe] of [[-2.25, 0.3], [3.15, -0.3]] as const) {
      const sp = new Group();
      sp.position.set(lx, 0, -0.2);
      sp.rotation.y = toe;
      g.add(sp);
      sp.add(rod(new Vector3(0, 0, 0), new Vector3(0, 1.05, 0), 0.025, metal));
      const box = solid(mesh(new BoxGeometry(0.3, 0.46, 0.3), cab));
      box.position.set(0, 1.3, 0);
      sp.add(box);
      for (const [y, r] of [[1.38, 0.1], [1.18, 0.04]] as const) {
        const c = mesh(new CylinderGeometry(r, r, 0.02, 20), cone);
        c.rotation.x = Math.PI / 2;
        c.position.set(0, y, 0.155);
        sp.add(c);
      }
    }
    // Headphones on the console's corner.
    const band = mesh(new TorusGeometry(0.09, 0.012, 8, 20, Math.PI), cab);
    band.position.set(2.35, DESK_Y + 0.15, 0.3);
    band.rotation.y = 0.4;
    g.add(band);
    const rug = mesh(new PlaneGeometry(5.4, 2.6), keep(new MeshStandardMaterial({ color: 0x1b1f24, roughness: 0.95 })));
    rug.rotation.x = -Math.PI / 2;
    rug.position.set(0.45, 0.006, 0.6);
    rug.receiveShadow = true;
    g.add(rug);
    const big = at(0.45, -0.35);
    monitor(2.3, 1.44, big.x, 1.86, big.z, MIXER.yaw, -0.04, "mix");
  }

  // ---- the analytics corner (#1299) --------------------------------------------------------------------------------
  // Its own place upstage right, beside the set (Nikita, 2026-12-01: "a separate area for analytics, the feed, that
  // stuff"): a long low credenza with the feed's numbers on a big monitor and what's going out next on a smaller one,
  // a gold rail of light along its back, a tall stool, and a stack of old trade papers.
  {
    const at = (lx: number, lz: number) => ({ x: ANALYTICS.x + lx * Math.cos(ANALYTICS.yaw) + lz * Math.sin(ANALYTICS.yaw), z: ANALYTICS.z - lx * Math.sin(ANALYTICS.yaw) + lz * Math.cos(ANALYTICS.yaw) });
    const g = new Group();
    g.position.set(ANALYTICS.x, 0, ANALYTICS.z);
    g.rotation.y = ANALYTICS.yaw;
    scene.add(g);
    const top = solid(mesh(new BoxGeometry(4.2, 0.07, 1.0), walnut));
    top.position.set(0, DESK_Y, 0.0);
    g.add(skin(top, 0.38));
    const body = solid(mesh(new BoxGeometry(4.1, DESK_Y - 0.05, 0.9), black));
    body.position.set(0, (DESK_Y - 0.05) / 2, -0.02);
    g.add(body);
    // Three doors on the credenza's face, brass pulls.
    for (let k = 0; k < 3; k++) {
      if (k > 0) {
        const seam = mesh(new BoxGeometry(0.01, DESK_Y - 0.2, 0.01), brass);
        seam.position.set(-2.04 + k * 1.36, (DESK_Y - 0.05) / 2, 0.44);
        g.add(seam);
      }
      const pull = mesh(new BoxGeometry(0.16, 0.015, 0.02), brass);
      pull.position.set(-1.36 + k * 1.36, DESK_Y - 0.16, 0.445);
      g.add(pull);
    }
    // A rail of gold light along the back, low on the floor.
    const rail = glow(GOLD, 1.2, 0.35);
    rail.scale.set(4.4, 0.08, 1);
    rail.position.set(0, 0.05, -0.55);
    g.add(rail);
    const wash = new PointLight(0xffcf8a, PH ? 2 : 3.2, 3.6, 1.6);
    wash.position.set(0, 2.4, 0.9);
    g.add(wash);
    // A tall stool, out front.
    const seat = solid(mesh(new CylinderGeometry(0.2, 0.2, 0.05, 20), keep(new MeshStandardMaterial({ color: 0x3a2418, roughness: 0.6 }))));
    seat.position.set(0.5, 0.74, 1.05);
    g.add(seat);
    g.add(rod(new Vector3(0.5, 0.02, 1.05), new Vector3(0.5, 0.72, 1.05), 0.025, metal));
    const ringFoot = mesh(new TorusGeometry(0.16, 0.012, 8, 24), metal);
    ringFoot.rotation.x = Math.PI / 2;
    ringFoot.position.set(0.5, 0.3, 1.05);
    g.add(ringFoot);
    // Trade papers, stacked.
    const paper = keep(new MeshStandardMaterial({ color: 0xd9d0bb, roughness: 0.9 }));
    for (let k = 0; k < 5; k++) {
      const sheet = solid(mesh(new BoxGeometry(0.34, 0.02, 0.46), paper), k === 4);
      sheet.position.set(1.75 + Math.sin(k * 2.1) * 0.02, DESK_Y + 0.05 + k * 0.021, 0.18);
      sheet.rotation.y = Math.sin(k * 1.3) * 0.1;
      g.add(sheet);
    }
    const rug = mesh(new PlaneGeometry(5.0, 2.6), keep(new MeshStandardMaterial({ color: 0x1d1a16, roughness: 0.95 })));
    rug.rotation.x = -Math.PI / 2;
    rug.position.set(0, 0.006, 0.7);
    rug.receiveShadow = true;
    g.add(rug);
    const big = at(-0.35, -0.2);
    monitor(2.3, 1.44, big.x, 1.82, big.z, ANALYTICS.yaw, -0.04, "stats");
    const side = at(1.45, 0.0);
    monitor(1.25, 0.85, side.x, 1.52, side.z, ANALYTICS.yaw - 0.42, -0.04, "queue");
  }
  // On the desk: keyboard, a jog-and-shuttle controller, a mouse, two speakers.
  {
    const kb = solid(mesh(new BoxGeometry(0.95, 0.03, 0.3), keep(new MeshStandardMaterial({ color: 0x1e1e22, roughness: 0.6 }))));
    kb.position.set(-0.2, DESK_Y + 0.055, DESK_Z + 0.22);
    scene.add(skin(kb, 0.2));
    const ctl = solid(mesh(new BoxGeometry(0.62, 0.06, 0.36), keep(new MeshStandardMaterial({ color: 0x232327, metalness: 0.4, roughness: 0.45 }))));
    ctl.position.set(0.85, DESK_Y + 0.07, DESK_Z + 0.2);
    scene.add(skin(ctl, 0.3));
    const jog = solid(mesh(new CylinderGeometry(0.12, 0.12, 0.04, 32), brass));
    jog.position.set(1.0, DESK_Y + 0.12, DESK_Z + 0.22);
    scene.add(skin(jog, 0.4));
    const shuttle = mesh(new TorusGeometry(0.13, 0.018, 8, 32), metal);
    shuttle.rotation.x = Math.PI / 2;
    shuttle.position.copy(jog.position).setY(DESK_Y + 0.12);
    scene.add(shuttle);
    for (let k = 0; k < 6; k++) {
      const b = mesh(new BoxGeometry(0.06, 0.02, 0.05), k === 2 ? keep(new MeshStandardMaterial({ color: 0x5a1c1c, emissive: 0x200606 })) : black);
      b.position.set(0.62 + (k % 3) * 0.08, DESK_Y + 0.11, DESK_Z + 0.12 + Math.floor(k / 3) * 0.08);
      scene.add(b);
    }
    const mouse = solid(mesh(new SphereGeometry(0.06, 16, 10), black));
    mouse.scale.set(0.8, 0.45, 1.2);
    mouse.position.set(0.42, DESK_Y + 0.06, DESK_Z + 0.25);
    scene.add(mouse);
  }
  // Cables: from the camera back to the suite, and up into the rig.
  {
    const cableMat = keep(new MeshStandardMaterial({ color: 0x0b0b0c, roughness: 0.7 }));
    const runs = [
      [new Vector3(1.9, 0.3, 0.4), new Vector3(2.0, 0.02, 1.6), new Vector3(1.2, 0.02, 3.0), new Vector3(0.6, 0.02, 4.6), new Vector3(0.2, 0.4, 5.4)],
      [new Vector3(-3.4, 0.02, -2.0), new Vector3(-3.0, 0.02, -0.4), new Vector3(-2.2, 0.02, 1.8), new Vector3(-1.5, 0.02, 4.4)],
      [new Vector3(3.3, 0.02, -2.2), new Vector3(4.2, 0.02, -0.8), new Vector3(4.6, 0.02, 2.4)],
    ];
    for (const pts of runs) {
      const c = solid(mesh(new TubeGeometry(new CatmullRomCurve3(pts), 40, 0.022, 6), cableMat), false);
      scene.add(c);
    }
  }

  // ---- the monitors' pictures: the page's own plan ----------------------------------------------------------------
  const drawScreens = () => {
    const { steps, sel, episodes, rolling } = view;
    // The timeline.
    {
      const s = screens[0]!;
      const g = s.canvas.getContext("2d")!;
      const W = s.canvas.width;
      const H = s.canvas.height;
      g.fillStyle = "#0b0c10";
      g.fillRect(0, 0, W, H);
      g.fillStyle = "#13141a";
      g.fillRect(0, 0, W, 52);
      g.font = `600 20px ${MONO}`;
      g.textBaseline = "middle";
      g.fillStyle = "#e3c98d";
      g.fillText("THE EPISODE LINE", 24, 27);
      g.fillStyle = "#8b8f9c";
      g.textAlign = "center";
      g.fillText("00:00:00:00", W / 2, 27);
      g.textAlign = "right";
      g.fillStyle = rolling ? "#ff5a5a" : "#9c6a69";
      g.fillText(rolling ? "ROLLING" : "NOT ROLLING", W - 24, 27);
      g.beginPath();
      g.fillStyle = rolling ? "#ff3b3b" : "#4a1c1c";
      g.arc(W - 186, 27, 7, 0, Math.PI * 2);
      g.fill();
      g.textAlign = "left";
      // The program view of the step under the playhead.
      const st = steps[sel];
      if (st) {
        g.fillStyle = "#e3c98d";
        g.font = `500 18px ${MONO}`;
        g.fillText(`STEP ${st.k} / ${String(steps.length).padStart(2, "0")}`, 24, 88);
        g.fillStyle = "#eceef3";
        g.font = `500 40px ${SANS}`;
        g.fillText(st.t, 24, 132);
        g.fillStyle = "#a6aab6";
        g.font = `400 21px ${SANS}`;
        wrap(g, st.w, W - 48)
          .slice(0, 1)
          .forEach((l, i) => g.fillText(l, 24, 172 + i * 26));
      }
      // Ruler, track, clips.
      const L = 70;
      const R = W - 24;
      const top = 214;
      g.strokeStyle = "#2a2c35";
      g.lineWidth = 1;
      g.beginPath();
      for (let i = 0; i <= 90; i++) {
        const x = L + ((R - L) * i) / 90;
        g.moveTo(x + 0.5, top);
        g.lineTo(x + 0.5, top + (i % 10 ? 7 : 14));
      }
      g.stroke();
      g.font = `500 15px ${MONO}`;
      g.fillStyle = "#6d7180";
      g.fillText("V1", 24, top + 64);
      g.fillText("A1", 24, top + 152);
      g.fillText("C1", 24, top + 210);
      const cw = (R - L) / steps.length;
      steps.forEach((step, i) => {
        const x = L + i * cw + 3;
        const y = top + 26;
        const on = i === sel;
        g.fillStyle = on ? "#3a3020" : "#191b22";
        g.fillRect(x, y, cw - 6, 78);
        g.strokeStyle = on ? "#e3c98d" : "#2c2f3a";
        g.lineWidth = on ? 3 : 1.5;
        g.strokeRect(x + 0.5, y + 0.5, cw - 7, 77);
        g.fillStyle = on ? "#e3c98d" : "#c48a89";
        g.font = `500 15px ${MONO}`;
        g.fillText(step.k, x + 10, y + 20);
        g.fillStyle = on ? "#f3ecdc" : "#9da1ad";
        g.font = `500 16px ${SANS}`;
        wrap(g, step.t, cw - 22)
          .slice(0, 2)
          .forEach((l, k) => g.fillText(l, x + 10, y + 44 + k * 19));
      });
      // Voice and captions: empty tracks, waiting on their keys.
      g.fillStyle = "#12131a";
      g.fillRect(L, top + 128, R - L, 46);
      g.fillRect(L, top + 188, R - L, 40);
      g.fillStyle = "#545866";
      g.font = `400 15px ${MONO}`;
      g.fillText("voice · waits on the ElevenLabs key", L + 14, top + 152);
      g.fillText("captions · waits on the voice", L + 14, top + 209);
      // The playhead, gold, parked on the selected step.
      const px0 = L + sel * cw + 3;
      g.fillStyle = "#e3c98d";
      g.fillRect(px0 - 1, top - 4, 3, H - top);
      g.beginPath();
      g.moveTo(px0 - 9, top - 6);
      g.lineTo(px0 + 10, top - 6);
      g.lineTo(px0 + 0.5, top + 8);
      g.fill();
      s.tex.needsUpdate = true;
    }
    // The tall preview: the selected step in the 9:16 frame.
    {
      const s = screens[1]!;
      const g = s.canvas.getContext("2d")!;
      const W = s.canvas.width;
      const H = s.canvas.height;
      const bg = g.createLinearGradient(0, 0, 0, H);
      bg.addColorStop(0, "#14151c");
      bg.addColorStop(1, "#0a0a0e");
      g.fillStyle = bg;
      g.fillRect(0, 0, W, H);
      g.strokeStyle = "rgba(227,201,141,.35)";
      g.lineWidth = 3;
      g.strokeRect(40, 40, W - 80, H - 80);
      const st = steps[sel];
      g.textBaseline = "alphabetic";
      g.textAlign = "left";
      if (st) {
        g.fillStyle = "#e3c98d";
        g.font = `500 64px ${MONO}`;
        g.fillText(st.k, 96, 240);
        g.fillStyle = "#eceef3";
        g.font = `500 104px ${SANS}`;
        wrap(g, st.t, W - 190)
          .slice(0, 3)
          .forEach((l, i) => g.fillText(l, 96, 400 + i * 116));
        g.fillStyle = "#a6aab6";
        g.font = `400 52px ${SANS}`;
        const body = wrap(g, st.s, W - 190).slice(0, 7);
        body.forEach((l, i) => g.fillText(l, 96, 820 + i * 70));
        g.fillStyle = "#c48a89";
        g.font = `500 42px ${MONO}`;
        wrap(g, st.w, W - 190)
          .slice(0, 3)
          .forEach((l, i) => g.fillText(l, 96, H - 300 + i * 56));
      }
      g.fillStyle = "#6d7180";
      g.font = `500 40px ${MONO}`;
      g.fillText("9:16 · PREVIEW", 96, H - 96);
      s.tex.needsUpdate = true;
    }
    // The bin: the series' episodes.
    {
      const s = screens[2]!;
      const g = s.canvas.getContext("2d")!;
      const W = s.canvas.width;
      const H = s.canvas.height;
      g.fillStyle = "#0b0c10";
      g.fillRect(0, 0, W, H);
      g.fillStyle = "#13141a";
      g.fillRect(0, 0, W, 64);
      g.textBaseline = "middle";
      g.font = `600 26px ${MONO}`;
      g.fillStyle = "#e3c98d";
      g.fillText("BIN · EPISODES", 28, 33);
      g.textAlign = "right";
      g.fillStyle = "#6d7180";
      g.fillText(String(episodes.length), W - 28, 33);
      g.textAlign = "left";
      const rowH = (H - 84) / Math.max(1, episodes.length);
      episodes.forEach((t, i) => {
        const y = 76 + i * rowH;
        g.fillStyle = i % 2 ? "#0f1015" : "#121319";
        g.fillRect(16, y, W - 32, rowH - 6);
        g.strokeStyle = "#2c2f3a";
        g.lineWidth = 2;
        g.strokeRect(34, y + 10, (rowH - 26) * (9 / 16), rowH - 26);
        g.fillStyle = "#c48a89";
        g.font = `500 24px ${MONO}`;
        g.fillText(String(i + 1).padStart(2, "0"), 34 + (rowH - 26) * (9 / 16) + 22, y + rowH / 2 - 3);
        g.fillStyle = "#c9ccd6";
        g.font = `400 27px ${SANS}`;
        const line = wrap(g, t, W - 260)[0] ?? t;
        g.fillText(line, 34 + (rowH - 26) * (9 / 16) + 76, y + rowH / 2 - 3);
      });
      s.tex.needsUpdate = true;
    }
  };
  drawScreens();

  // ---- nanites: sigil glyphs from one atlas ----------------------------------------------------------------------
  try {
    await document.fonts.load('40px "Noto Sans Runic"', "ᚠ");
  } catch {
    /* the fallback glyphs are fine */
  }
  const atlas = (() => {
    const c = document.createElement("canvas");
    c.width = c.height = 512;
    const g = c.getContext("2d")!;
    g.fillStyle = "#fff";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.font = `42px "Noto Sans Runic","Geist Mono Variable",monospace`;
    GLYPHS.slice(0, 64).forEach((ch, i) => g.fillText(ch, (i % 8) * 64 + 32, Math.floor(i / 8) * 64 + 34));
    const t = keep(new CanvasTexture(c));
    t.colorSpace = SRGBColorSpace;
    return t;
  })();
  const NG = Math.min(64, GLYPHS.length);
  const px = { value: renderer.getPixelRatio() };
  const nanU = { t: { value: 0 }, atlas: { value: atlas }, px };
  // Gold sigils hanging in the haze: they drift down the fresnels' beams and circle the tall frame.
  const NN = PH ? 160 : 420;
  {
    const p = new Float32Array(NN * 3);
    const r = new Float32Array(NN);
    const gl = new Float32Array(NN);
    for (let i = 0; i < NN; i++) {
      if (i < NN * 0.6) {
        // In the stage's air, over the set.
        p.set([(Math.random() - 0.5) * 9, 0.4 + Math.random() * 5.6, -1 - Math.random() * 5.2], i * 3);
      } else {
        // Round the tall frame, a loose swarm.
        const a = Math.random() * Math.PI * 2;
        const rr = 1.25 + Math.random() * 0.8;
        p.set([Math.cos(a) * rr, 0.4 + Math.random() * (FRAME_H + 0.4), -3.95 + Math.sin(a) * rr * 0.6], i * 3);
      }
      r[i] = Math.random();
      gl[i] = Math.floor(Math.random() * NG);
    }
    const geo = keep(new BufferGeometry());
    geo.setAttribute("position", new BufferAttribute(p, 3));
    geo.setAttribute("rnd", new BufferAttribute(r, 1));
    geo.setAttribute("glyph", new BufferAttribute(gl, 1));
    const pts = new Points(
      geo,
      keep(
        new ShaderMaterial({
          transparent: true,
          depthWrite: false,
          blending: AdditiveBlending,
          uniforms: nanU,
          vertexShader: `attribute float rnd, glyph; uniform float t, px; varying vec2 vCell; varying float vA;
            void main(){ float g = mod(glyph + floor(t * .4 + rnd * 9.), ${NG.toFixed(1)}); vCell = vec2(mod(g, 8.), floor(g / 8.));
              vec3 p = position; float s = t * (.05 + rnd * .05);
              p.x += sin(s * 6.283 + rnd * 40.) * .35; p.z += cos(s * 6.283 + rnd * 23.) * .25; p.y += sin(t * .2 + rnd * 17.) * .3;
              vA = .35 + .65 * (.5 + .5 * sin(t * (.6 + rnd) + rnd * 60.));
              vec4 mv = modelViewMatrix * vec4(p, 1.); gl_PointSize = (.35 + rnd * .35) * 26. * px * (8. / -mv.z); gl_Position = projectionMatrix * mv; }`,
          fragmentShader: `uniform sampler2D atlas; varying vec2 vCell; varying float vA;
            void main(){ vec2 uv = (vCell + gl_PointCoord) / 8.; uv.y = 1. - uv.y; float m = texture2D(atlas, uv).a; if (m < .05) discard;
              gl_FragColor = vec4(vec3(.89, .79, .55), m * vA * .55); }`,
        }),
      ),
    );
    pts.frustumCulled = false;
    pts.renderOrder = 6;
    scene.add(pts);
  }

  // ---- the edges come undone into gold wire and code (the Senate's language, #856) -------------------------------
  const edgeU = { t: { value: 0 }, res: { value: new Vector2(1, 1) }, atlas: { value: atlas }, px };
  const EDGE = `uniform vec2 res; float edgeOf(){ vec2 q = gl_FragCoord.xy / res * 2. - 1.; return length(q * vec2(.9, 1.)) / 1.32; }
    float hash(vec3 p){ return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }`;
  const veil = new Mesh(
    keep(new PlaneGeometry(2, 2)),
    keep(
      new ShaderMaterial({
        uniforms: edgeU,
        transparent: true,
        depthTest: false,
        depthWrite: false,
        vertexShader: `void main(){ gl_Position = vec4(position.xy, 0., 1.); }`,
        fragmentShader: `uniform float t; ${EDGE}
          void main(){ float e = smoothstep(.52, .98, edgeOf()); if (e < .01) discard;
            float g = hash(vec3(floor(gl_FragCoord.xy / 3.), floor(t * 6.)));
            float scan = .5 + .5 * sin(gl_FragCoord.y * .9 + t * 2.);
            vec3 c = vec3(.026, .022, .018) + vec3(.79, .66, .36) * e * .05 * scan;
            gl_FragColor = vec4(c, e * (.6 + .14 * g)); }`,
      }),
    ),
  );
  veil.frustumCulled = false;
  veil.renderOrder = 20;
  scene.add(veil);
  // The grid the room comes undone into: the floor, the back wall and the side walls, as gold lines.
  const wire: number[] = [];
  const seg = (a: number[], b: number[]) => wire.push(a[0]!, a[1]!, a[2]!, b[0]!, b[1]!, b[2]!);
  const GX = 9;
  const ZB = -7.4;
  const ZF = 11;
  const step = PH ? 1.2 : 0.8;
  for (let x = -GX; x <= GX + 0.001; x += step) seg([x, 0.02, ZB], [x, 0.02, ZF]);
  for (let z = ZB; z <= ZF + 0.001; z += step) seg([-GX, 0.02, z], [GX, 0.02, z]);
  for (let x = -GX; x <= GX + 0.001; x += step) seg([x, 0, ZB], [x, 12, ZB]);
  for (let y = 0; y <= 12.001; y += step) seg([-GX, y, ZB], [GX, y, ZB]);
  for (const sx of [-GX, GX]) {
    for (let z = ZB; z <= ZF + 0.001; z += step * 1.5) seg([sx, 0, z], [sx, 12, z]);
    for (let y = 0; y <= 12.001; y += step) seg([sx, y, ZB], [sx, y, ZF]);
  }
  const wireGeo = keep(new BufferGeometry());
  wireGeo.setAttribute("position", new BufferAttribute(new Float32Array(wire), 3));
  const wires = new LineSegments(
    wireGeo,
    keep(
      new ShaderMaterial({
        uniforms: edgeU,
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
        vertexShader: `varying vec3 vW; void main(){ vW = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
        fragmentShader: `uniform float t; varying vec3 vW; ${EDGE}
          void main(){ float e = smoothstep(.36, .92, edgeOf()); if (e < .01) discard;
            vec3 cell = floor(vW * 2.2); float h = hash(cell + floor(t * .7 + hash(cell) * 4.));
            if (h < .35 - e * .2) discard;
            float fl = .75 + .25 * sin(t * 3. + h * 40.);
            gl_FragColor = vec4(vec3(.79, .66, .36) * fl, e * .7); }`,
      }),
    ),
  );
  wires.frustumCulled = false;
  wires.renderOrder = 21;
  scene.add(wires);
  // Code dust on those planes, and sigils peeling off the wires as the grid turns into nanites (#878).
  const ND = PH ? 380 : 1000;
  const dp = new Float32Array(ND * 3);
  const dg = new Float32Array(ND);
  const dr = new Float32Array(ND);
  for (let i = 0; i < ND; i++) {
    const w = Math.random();
    if (w < 0.4) dp.set([(Math.random() - 0.5) * GX * 2, 0.05, ZB + Math.random() * (ZF - ZB)], i * 3);
    else if (w < 0.7) dp.set([(Math.random() - 0.5) * GX * 2, Math.random() * 11, ZB + 0.05], i * 3);
    else dp.set([(Math.random() < 0.5 ? -1 : 1) * (GX - 0.05), Math.random() * 11, ZB + Math.random() * (ZF - ZB)], i * 3);
    dg[i] = Math.floor(Math.random() * NG);
    dr[i] = Math.random();
  }
  const dGeo = keep(new BufferGeometry());
  dGeo.setAttribute("position", new BufferAttribute(dp, 3));
  dGeo.setAttribute("glyph", new BufferAttribute(dg, 1));
  dGeo.setAttribute("rnd", new BufferAttribute(dr, 1));
  const codeDust = new Points(
    dGeo,
    keep(
      new ShaderMaterial({
        uniforms: edgeU,
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
        vertexShader: `attribute float glyph, rnd; uniform float t, px; varying vec2 vCell; varying float vR;
          void main(){ vR = rnd; float g = mod(glyph + floor(t * .8 + rnd * 9.), ${NG.toFixed(1)}); vCell = vec2(mod(g, 8.), floor(g / 8.));
            vec3 p = position; p.y += fract(t * .03 + rnd) * 1.4;
            vec4 mv = modelViewMatrix * vec4(p, 1.); gl_PointSize = (.6 + rnd * .6) * 24. * px * (7. / -mv.z); gl_Position = projectionMatrix * mv; }`,
        fragmentShader: `uniform sampler2D atlas; uniform float t; varying vec2 vCell; varying float vR; ${EDGE}
          void main(){ float e = smoothstep(.4, .95, edgeOf()); if (e < .01) discard;
            vec2 uv = (vCell + gl_PointCoord) / 8.; uv.y = 1. - uv.y; float m = texture2D(atlas, uv).a; if (m < .05) discard;
            float wink = .45 + .55 * sin(t * 1.7 + vR * 50.);
            gl_FragColor = vec4(mix(vec3(.79, .66, .36), vec3(.89, .79, .55), vR), m * e * wink * .85); }`,
      }),
    ),
  );
  codeDust.frustumCulled = false;
  codeDust.renderOrder = 22;
  scene.add(codeDust);
  const NP = PH ? 120 : 340;
  const pp = new Float32Array(NP * 3);
  const pd = new Float32Array(NP * 3);
  const pg = new Float32Array(NP);
  const pr = new Float32Array(NP);
  const segs = wire.length / 6;
  for (let i = 0; i < NP; i++) {
    const k = Math.floor(Math.random() * segs) * 6;
    const f = Math.random();
    const x = wire[k]! + (wire[k + 3]! - wire[k]!) * f;
    const y = wire[k + 1]! + (wire[k + 4]! - wire[k + 1]!) * f;
    const z = wire[k + 2]! + (wire[k + 5]! - wire[k + 2]!) * f;
    pp.set([x, y, z], i * 3);
    // Off the floor they rise; off a wall they lean into the room.
    const onFloor = y < 0.05;
    const inX = Math.abs(x) > GX - 0.01 ? -Math.sign(x) : 0;
    const inZ = z < ZB + 0.01 ? 1 : 0;
    pd.set([inX * (0.5 + Math.random() * 0.8) + (Math.random() - 0.5) * 0.3, onFloor ? 0.6 + Math.random() * 0.8 : 0.25 + Math.random() * 0.6, inZ * (0.5 + Math.random() * 0.8) + (Math.random() - 0.5) * 0.3], i * 3);
    pg[i] = Math.floor(Math.random() * NG);
    pr[i] = Math.random();
  }
  const pGeo = keep(new BufferGeometry());
  pGeo.setAttribute("position", new BufferAttribute(pp, 3));
  pGeo.setAttribute("drift", new BufferAttribute(pd, 3));
  pGeo.setAttribute("glyph", new BufferAttribute(pg, 1));
  pGeo.setAttribute("rnd", new BufferAttribute(pr, 1));
  const peel = new Points(
    pGeo,
    keep(
      new ShaderMaterial({
        uniforms: edgeU,
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
        vertexShader: `attribute float glyph, rnd; attribute vec3 drift; uniform float t, px; varying vec2 vCell; varying float vL;
          void main(){ float ph = fract(t * (.035 + rnd * .03) + rnd * 7.31); vL = ph;
            float g = mod(glyph + floor(ph * 3. + rnd * 5.), ${NG.toFixed(1)}); vCell = vec2(mod(g, 8.), floor(g / 8.));
            vec3 p = position + drift * ph * (1. + ph * .6);
            vec4 mv = modelViewMatrix * vec4(p, 1.); gl_PointSize = (.45 + rnd * .35) * 22. * px * (7. / -mv.z) * (1. - ph * .35);
            gl_Position = projectionMatrix * mv; }`,
        fragmentShader: `uniform sampler2D atlas; varying vec2 vCell; varying float vL; ${EDGE}
          void main(){ float e = smoothstep(.38, .95, edgeOf()); if (e < .01) discard;
            vec2 uv = (vCell + gl_PointCoord) / 8.; uv.y = 1. - uv.y; float m = texture2D(atlas, uv).a; if (m < .05) discard;
            float life = smoothstep(0., .12, vL) * (1. - smoothstep(.45, 1., vL));
            vec3 c = mix(vec3(.89, .79, .55), vec3(.79, .66, .36), smoothstep(0., .5, vL));
            gl_FragColor = vec4(c, m * e * life * .34); }`,
      }),
    ),
  );
  peel.frustumCulled = false;
  peel.renderOrder = 22;
  scene.add(peel);

  // ---- sizing, the camera, the pointer ---------------------------------------------------------------------------
  const phone = () => host.clientWidth < PHONE_W;
  const size = () => {
    const w = Math.max(1, host.clientWidth);
    const h = Math.max(1, host.clientHeight);
    renderer.setSize(w, h, false);
    css3d.setSize(w, h);
    cam.aspect = w / h;
    cam.fov = w < PHONE_W ? 52 : 38;
    cam.updateProjectionMatrix();
    px.value = renderer.getPixelRatio();
  };
  size();
  const guard = dprGuard((d) => {
    renderer.setPixelRatio(d);
    size();
  });
  const ro = typeof ResizeObserver === "function" ? new ResizeObserver(size) : null;
  ro?.observe(host);
  // The camera swivels round the stage on a set arc, never roams (Nikita, 2026-11-06): A/D (or a mouse drag) turn it
  // within YAW_MAX, W/S dolly in and out a little, both meeting a soft edge past 80% and easing back inside it when
  // let go; Escape snaps home (the shared helper, #776, keeps the keys off while anything is typed into).
  const YAW_MAX = 0.42;
  const ZOOM_IN = 0.8;
  const ZOOM_OUT = 1.12;
  let yaw = 0;
  let yawTo = 0;
  let zoom = 1;
  let zoomTo = 1;
  let held = 0;
  const turn = (d: number) => {
    const out = Math.sign(d) === Math.sign(yawTo) || yawTo === 0;
    yawTo = Math.max(-YAW_MAX, Math.min(YAW_MAX, yawTo + (out ? d * edgeFactor(Math.abs(yawTo) / YAW_MAX) : d)));
    held = 0.25;
  };
  const pan = wasdPan({
    el: host,
    reduce,
    bounds: () => null,
    origin: () => [0, 0],
    forward: () => [0, -1],
    orbit: {
      turn: (r) => turn(r * 0.6),
      zoom: (a) => {
        zoomTo = Math.max(ZOOM_IN, Math.min(ZOOM_OUT, zoomTo - a * 0.35));
        held = 0.25;
      },
      home: () => {
        yawTo = 0;
        zoomTo = 1;
      },
    },
  });
  let downAt: number | null = null;
  const onMove = (e: PointerEvent) => {
    if (downAt === null || e.pointerType !== "mouse") return;
    turn((e.clientX - downAt) * 0.003);
    downAt = e.clientX;
  };
  const onDown = (e: PointerEvent) => {
    downAt = e.clientX;
  };
  const ray = new Raycaster();
  const ndc = new Vector2();
  let pressAt: [number, number] | null = null;
  const onPress = (e: PointerEvent) => void (pressAt = [e.clientX, e.clientY]);
  const onClick = (e: PointerEvent) => {
    if (!pressAt || Math.hypot(e.clientX - pressAt[0], e.clientY - pressAt[1]) > 6) return;
    pressAt = null;
    const r = canvas.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, cam);
    if (ray.intersectObject(tallFrame, true).length) opts.onFrame?.();
    else if (focused && !ray.intersectObjects(monitors, true).length) opts.onAway?.();
  };
  canvas.addEventListener("pointerdown", onPress);
  canvas.addEventListener("pointerup", onClick);
  const onUp = () => {
    downAt = null;
  };
  canvas.addEventListener("pointermove", onMove);
  canvas.addEventListener("pointerdown", onDown);
  window.addEventListener("pointerup", onUp);

  const anchors: [string, Vector3][] = [
    ["stage", new Vector3(0, 0.26 + FRAME_H + 0.42, -3.95)],
  ];
  const placed = new Map<string, string>();
  const tmpV = new Vector3();
  const place = () => {
    const w = host.clientWidth;
    const h = host.clientHeight;
    for (const [id, p] of anchors) {
      tmpV.copy(p).project(cam);
      const x = ((tmpV.x + 1) / 2) * w;
      const y = ((1 - tmpV.y) / 2) * h;
      const on = tmpV.z < 1 && x > 20 && x < w - 20 && y > 20 && y < h - 20;
      const key = `${Math.round(x)}|${Math.round(y)}|${on}`;
      if (placed.get(id) === key) continue;
      placed.set(id, key);
      opts.onPlace(id, x, y, on);
    }
  };

  // ---- the cut under review (#1229) -------------------------------------------------------------------------------
  let video: HTMLVideoElement | null = null;
  let vtex: VideoTexture | null = null;
  let marks: Mark[] = [];
  const drawFoot = () => {
    const g = footC.getContext("2d")!;
    const W = footC.width;
    const H = footC.height;
    g.clearRect(0, 0, W, H);
    g.fillStyle = "rgba(10,10,14,.85)";
    g.fillRect(0, 0, W, H);
    const d = video && Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 0;
    if (d) {
      for (const m of marks) {
        const a = (m.t / d) * W;
        g.fillStyle = m.sent ? "rgba(227,201,141,.9)" : "rgba(255,120,110,.95)";
        if (m.t2 !== undefined) g.fillRect(a, 8, Math.max(4, ((m.t2 - m.t) / d) * W), H - 16);
        else g.fillRect(a - 3, 2, 6, H - 4);
      }
      g.fillStyle = "#fff3dc";
      g.fillRect(0, H - 6, (video!.currentTime / d) * W, 6);
    }
    footTex.needsUpdate = true;
  };
  const setVideo = (el: HTMLVideoElement | null, m: Mark[] = []) => {
    marks = m;
    if (el === video) {
      if (video) drawFoot();
      return;
    }
    vtex?.dispose();
    vtex = null;
    video = el;
    if (el) {
      vtex = new VideoTexture(el);
      vtex.colorSpace = SRGBColorSpace;
      vidMat.map = vtex;
    } else vidMat.map = null;
    vidMat.needsUpdate = true;
    vidPlane.visible = !!el;
    foot.visible = !!el;
    if (el) drawFoot();
  };

  // ---- the loop ---------------------------------------------------------------------------------------------------
  let visible = true;
  const io =
    typeof IntersectionObserver === "function"
      ? new IntersectionObserver((en) => {
          visible = en[en.length - 1]!.isIntersecting;
        })
      : null;
  io?.observe(host);
  let last = performance.now();
  let TT = 0;
  let footAt = 0;
  let raf = 0;
  const minStep = PH ? 1000 / 30 - 2 : 0;
  const pivot = new Vector3(0, 0, 0.8);
  const wantPos = new Vector3();
  const wantLook = new Vector3();
  const camPos = new Vector3();
  const camLook = new Vector3();
  const camOff = new Vector2();
  let camSet = false;
  let focused: ScreenId | null = null;
  let focusShift = 0;
  // Room kept clear under a dollied-in screen for the monitors' nav and the Talk and Ask Skippy buttons, which share the
  // foot of the view; over it, only a gap under the Desk's own menu.
  const FOCUS_TOP = 18;
  const FOCUS_FOOT = 88;
  const draw = (dt: number) => {
    TT += dt * (reduce ? 0.12 : 1);
    edgeU.t.value = reduce ? 0 : TT;
    nanU.t.value = TT;
    beamMat.uniforms.t!.value = TT;
    renderer.getDrawingBufferSize(edgeU.res.value);
    if (!reduce) for (const p of swayers) p.o.rotation.z = Math.sin(TT * p.rate + p.ph) * p.amp;
    posterPlane.visible = posterOn && (!video || (video.paused && video.currentTime < 0.05));
    if (video && (footAt += dt) > 0.12) {
      footAt = 0;
      drawFoot();
    }
    const ph = phone();
    pan.step(dt);
    held = Math.max(0, held - dt);
    // Let go: back inside the soft edge of the arc and the dolly.
    if (!held && downAt === null) {
      const sk = reduce ? 1 : 1 - Math.exp(-dt * 3);
      const lim = YAW_MAX * 0.8;
      if (Math.abs(yawTo) > lim) yawTo += (Math.sign(yawTo) * lim - yawTo) * sk;
      const zIn = 1 - (1 - ZOOM_IN) * 0.8;
      const zOut = 1 + (ZOOM_OUT - 1) * 0.8;
      if (zoomTo < zIn) zoomTo += (zIn - zoomTo) * sk;
      if (zoomTo > zOut) zoomTo += (zOut - zoomTo) * sk;
    }
    const ek = reduce ? 1 : 1 - Math.exp(-dt * 4);
    yaw += (yawTo - yaw) * ek;
    zoom += (zoomTo - zoom) * ek;
    if (Math.abs(yawTo - yaw) < 1e-5) yaw = yawTo;
    if (Math.abs(zoomTo - zoom) < 1e-5) zoom = zoomTo;
    // No idle drift: a camera that never rests keeps the pages on the monitors moving, and the browser then never
    // redraws them sharp (the blurry screens, Nikita 2026-11-26).
    const th = yaw;
    // Over the editor's shoulder, across the suite to the stage; a phone stands further back and higher.
    const D = (ph ? (cam.aspect < 0.7 ? 15.5 : 13) : 11.4) * zoom;
    const camY = (ph ? 4.2 : 4.5) * (0.8 + zoom * 0.2);
    wantPos.set(pivot.x + Math.sin(th) * D, camY, pivot.z + Math.cos(th) * D);
    wantLook.set(0, ph ? 2.1 : 1.75, -2.2);
    const w = host.clientWidth;
    const h = host.clientHeight;
    let offX = ph ? 0 : -w * 0.1;
    let offY = ph ? -h * 0.14 : -h * 0.03;
    if (focused && screenPose[focused]) {
      // Square on to the screen, near enough that it fills the view with a little margin.
      const p = screenPose[focused];
      const fov = (cam.fov * Math.PI) / 180;
      const room = 1 - focusShift;
      // The screen fits the band over the nav (#1306), so nothing covers its title row or its last buttons.
      const top = FOCUS_TOP;
      const foot = Math.min(FOCUS_FOOT, h * 0.14);
      const band = Math.max(1, h - top - foot) / h;
      const dist = Math.max((p.h * 1.04) / 2 / Math.tan(fov / 2) / band, (p.w * 1.04) / 2 / Math.tan(fov / 2) / (cam.aspect * room));
      wantPos.copy(p.at).addScaledVector(p.normal, dist);
      wantLook.copy(p.at);
      offX = -w * focusShift * 0.5;
      offY = -(top - foot) / 2;
    }
    const ck = reduce ? 1 : 1 - Math.exp(-dt * 5);
    if (!camSet) {
      camPos.copy(wantPos);
      camLook.copy(wantLook);
      camOff.set(offX, offY);
      camSet = true;
    }
    camPos.lerp(wantPos, ck);
    camLook.lerp(wantLook, ck);
    camOff.x += (offX - camOff.x) * ck;
    camOff.y += (offY - camOff.y) * ck;
    // Land exactly once close, so the CSS layer stops changing and the screens re-rasterise crisp.
    if (camPos.distanceToSquared(wantPos) < 1e-8) camPos.copy(wantPos);
    if (camLook.distanceToSquared(wantLook) < 1e-8) camLook.copy(wantLook);
    if (Math.abs(offX - camOff.x) < 0.05) camOff.x = offX;
    if (Math.abs(offY - camOff.y) < 0.05) camOff.y = offY;
    cam.position.copy(camPos);
    cam.lookAt(camLook);
    cam.setViewOffset(w, h, camOff.x, camOff.y, w, h);
    renderer.render(scene, cam);
    css3d.render(scene, cam);
    place();
  };
  const frame = (now: number) => {
    raf = requestAnimationFrame(frame);
    guard.frame(now);
    if (!visible || document.visibilityState === "hidden") {
      last = now;
      return;
    }
    if (now - last < Math.max(minStep, liteStep())) return;
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
    last = now;
    draw(dt);
  };
  // Compile before the first frame (#759), then one draw, still unseen, so the first frame on screen doesn't stall.
  await yieldNow();
  await renderer.compileAsync(scene, cam).catch(() => undefined);
  await yieldNow();
  draw(0.016);
  raf = requestAnimationFrame(frame);

  return {
    set: (next) => {
      view = next;
      drawScreens();
    },
    setVideo,
    setPoster,
    screens: cssScreens,
    focus: (id, shift = 0) => {
      focused = id;
      focusShift = id ? Math.max(0, Math.min(0.5, shift)) : 0;
    },
    dispose: () => {
      cancelAnimationFrame(raf);
      ro?.disconnect();
      io?.disconnect();
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerdown", onDown);
      canvas.removeEventListener("pointerdown", onPress);
      canvas.removeEventListener("pointerup", onClick);
      css3d.domElement.remove();
      window.removeEventListener("pointerup", onUp);
      pan.dispose();
      vtex?.dispose();
      posterUrl = null;
      posterMat.map?.dispose();
      for (const d of disposables) d.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
