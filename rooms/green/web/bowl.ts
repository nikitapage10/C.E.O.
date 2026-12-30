import { liteStep } from "@ceo/engine/web/lite.ts";
import { ACESFilmicToneMapping, AdditiveBlending, BoxGeometry, CanvasTexture, Color, DirectionalLight, Group, HemisphereLight, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, SRGBColorSpace, Scene, ShaderMaterial, SphereGeometry, Vector3, WebGLRenderer } from "three";
import { Plate, plateEye, plateShape, type PlateShape } from "@ceo/engine/web/plate.ts";
import { readyFirst } from "@ceo/engine/web/readyFirst.ts";
import { yieldNow } from "@ceo/engine/web/roomReady.ts";
import { dprGuard, sceneDpr } from "@ceo/engine/web/phone.ts";
import { clamp } from "@ceo/engine/sigils/wvCanvas.ts";
import type { BowlMan, BowlView } from "./bowlView.ts";
import { facemask, helmetGeometry, helmetMaterial, nightEnv, TEAM_COLORS, type HelmetMaterial } from "./helmet.ts";

/**
 * The Green's stadium in three.js (#824; a real place since Nikita liked best about the Spire that it is one). A bowl at
 * dusk under one ring of light, the mountains past its rim: a finished picture (`@ceo/engine/web/plate.ts`, modelled in
 * scripts/room-art/green.py), and on its turf only what is his: both lineups as helmets in their NFL teams' colours,
 * the bigger the more points, gold rings under yours and steel under theirs; the ball on the line of the win chance;
 * and the score on the board (a phone has it in the words). In a live game the rings fill as the points come in.
 *
 * Metres, z up, your end line at −x. A drag, A/D or the mouse moves the eye a few steps. Lazy loaded with three.js,
 * never in the Desk's first load; reduced motion holds it still.
 */

export interface BowlOpts {
  phone: boolean;
  reduce: boolean;
  view: BowlView;
  /** Where each anchor is on screen (host CSS pixels): each starter by his id. */
  onPlace: (id: string, x: number, y: number, on: boolean) => void;
}

export interface Bowl {
  set: (view: BowlView) => void;
  /** The starter pointed at: his helmet lifts. */
  hover: (id: string | null) => void;
  dispose: () => void;
}

export function canDraw3D(): boolean {
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") || c.getContext("webgl"));
  } catch {
    return false;
  }
}

/** Changes when the stadium's pictures do. */
const PICTURES = "1";
/** The field, end lines and sidelines. */
const LENGTH = 120 * 0.9144;
const WIDTH = 53.33 * 0.9144;
/** The black glass under the canopy, as green.py hangs it. */
const BOARD = { at: [73, 24, 33.5], size: [40, 12], tilt: 0.14, turn: -0.98 } as const;
const GOLD = 0xf2b658;
const STEEL = 0xc2ccde;
const AMBER = 0xf0803c;
const MAX_MEN = 24;
/** What stands where in the window: a spot of the picture, and the spot it goes to. */
const FRAME: Record<PlateShape, { focus: readonly [number, number]; at: readonly [number, number] }> = {
  wide: { focus: [0.56, 0.5], at: [0.6, 0.47] },
  tall: { focus: [0.5, 0.62], at: [0.5, 0.66] },
};

const fieldX = (along: number) => (along - 0.5) * LENGTH;
/** Both sides stand a little closer to the middle than on paper, so all of them are in the picture, with a gap between them. */
const standX = (along: number) => fieldX(0.5 + (along - 0.5) * 0.84) + (along < 0.5 ? -2 : 3.5);
const fieldY = (across: number) => (0.5 - across) * WIDTH;
/** A helmet's size in metres: a starter with twenty-five points to come stands half as big again as one with none. */
const sizeOf = (m: BowlMan, far: number) => (1.35 + clamp(m.proj / 25, 0, 1) * 0.85) * far;

interface Spot {
  g: Group;
  head: Group;
  shell: HelmetMaterial;
  mask: MeshStandardMaterial;
  ring: ShaderMaterial;
  man: BowlMan | null;
  r: number;
  hot: number;
  done: number;
}

const RING_V = `varying vec2 vU; void main(){ vU = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`;
/** The helmet's shadow on the turf, and a thin ring of light round it that fills with the share of his points he has scored. */
const RING_F = `uniform vec3 c; uniform float o, f, live, hot; varying vec2 vU;
  void main(){ float r = length(vU); float w = fwidth(r) * 1.2; float a = atan(vU.x, -vU.y) / 6.28318 + .5;
    float ring = 1. - smoothstep(.013, .013 + w, abs(r - .74)); float k = mix(1., mix(.22, 1., step(a, f)), live);
    float shade = .62 * (1. - smoothstep(.2, .72, r)); float lit = ring * k * o * (1. + hot) + exp(-r * r * 7.) * hot * .25;
    float al = max(shade, min(1., lit)); if (al < .004) discard; gl_FragColor = vec4(c * min(1., lit) / max(al, .001), al); }`;

const SANS = `"Jost Variable","Jost",system-ui,sans-serif`;

export async function createBowl(host: HTMLElement, cv: HTMLCanvasElement, opts: BowlOpts): Promise<Bowl> {
  const { reduce } = opts;
  let view = opts.view;
  const renderer = new WebGLRenderer({ canvas: cv, antialias: true, powerPreference: "high-performance" });
  renderer.setClearColor(0x080a10, 1);
  renderer.setPixelRatio(sceneDpr());
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;
  const scene = new Scene();
  const looks = readyFirst(renderer, scene, () => undefined);
  const disposables: { dispose: () => void }[] = [];
  const keep = <T extends { dispose: () => void }>(x: T) => (disposables.push(x), x);
  try {
    await Promise.all([document.fonts.load(`300 40px ${SANS}`), document.fonts.load(`400 40px ${SANS}`)]);
  } catch {
    /* the fallback faces are fine */
  }

  // ---- the stadium -------------------------------------------------------------------------------------------------
  const load = (shape: PlateShape) => Plate.load(renderer, { src: "/desk/places/green", v: PICTURES, shape, light: false, open: true, pivot: 74 });
  let shape = plateShape(host);
  let plate = await load(shape);
  scene.add(plate.mesh);
  const sun = new DirectionalLight(0xfff1dc, 2.2);
  sun.position.set(-30, -20, 60);
  const rim = new DirectionalLight(0xffe2ba, 1.5);
  rim.position.set(40, 30, 30);
  scene.add(sun, rim, new HemisphereLight(0x8fa4d8, 0x1d3a1f, 0.9));

  // ---- the board: the score on black glass ---------------------------------------------------------------------------
  const bc = document.createElement("canvas");
  bc.width = 1600;
  bc.height = 480;
  const bt = keep(new CanvasTexture(bc));
  bt.colorSpace = SRGBColorSpace;
  bt.anisotropy = 8;
  const board = new Group();
  board.position.set(...BOARD.at);
  board.rotation.set(BOARD.tilt, 0, BOARD.turn, "ZYX");
  const face = new Mesh(keep(new PlaneGeometry(...BOARD.size)), keep(new MeshBasicMaterial({ map: bt, transparent: true, depthWrite: false, toneMapped: false, blending: AdditiveBlending })));
  face.rotation.x = Math.PI / 2;
  face.position.y = -0.1;
  board.add(face);
  scene.add(board);
  const paint = () => {
    const g = bc.getContext("2d")!;
    g.fillStyle = "#000";
    g.fillRect(0, 0, bc.width, bc.height);
    g.textAlign = "center";
    const { me, them } = view;
    if (!me) return void (bt.needsUpdate = true);
    const put = (x: number, team: string, score: number, c: string) => {
      g.fillStyle = c;
      g.font = `300 250px ${SANS}`;
      g.fillText(score ? score.toFixed(1) : "0", x, 262);
      g.font = `400 68px ${SANS}`;
      let name = team;
      while (name.length > 4 && g.measureText(name).width > 720) name = name.slice(0, -2).trimEnd() + "…";
      g.fillText(name, x, 366);
    };
    g.fillStyle = "rgba(213,222,239,.62)";
    g.font = `400 44px ${SANS}`;
    g.fillText(view.live ? "Live" : "Projected", 800, 452);
    put(them ? 410 : 800, me.team, me.score, "#ffc873");
    if (them) {
      put(1190, them.team, them.score, "#d5deef");
      g.fillStyle = "rgba(213,222,239,.4)";
      g.fillRect(799, 90, 2, 300);
    }
    bt.needsUpdate = true;
  };

  // ---- the ball, on the line of the win chance -------------------------------------------------------------------------
  const line = new Mesh(keep(new PlaneGeometry(0.5, WIDTH)), keep(new MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.9, depthWrite: false, depthTest: false, toneMapped: false })));
  line.position.z = 0.03;
  line.renderOrder = -40;
  const ball = new Mesh(keep(new SphereGeometry(0.62, 28, 18)), keep(new MeshStandardMaterial({ color: 0x8a4a24, roughness: 0.5 })));
  ball.scale.set(1.65, 1, 1);
  ball.rotation.z = 0.35;
  ball.position.z = 0.62;
  const lace = new Mesh(keep(new BoxGeometry(0.44, 0.09, 0.05)), keep(new MeshBasicMaterial({ color: 0xf4efe4 })));
  lace.position.z = 0.61;
  ball.add(lace);
  scene.add(line, ball);
  let ballX = fieldX(view.ball);

  // ---- the starters ----------------------------------------------------------------------------------------------------
  const env = keep(await nightEnv(looks));
  const shellGeo = keep(helmetGeometry());
  const maskGeo = keep(facemask());
  const ringGeo = keep(new PlaneGeometry(2, 2));
  const spots: Spot[] = Array.from({ length: MAX_MEN }, () => {
    const g = new Group();
    const ring = keep(new ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { c: { value: new Color(GOLD) }, o: { value: 1 }, f: { value: 0 }, live: { value: 0 }, hot: { value: 0 } }, vertexShader: RING_V, fragmentShader: RING_F }));
    const flat = new Mesh(ringGeo, ring);
    flat.position.z = 0.04;
    flat.renderOrder = -30;
    // The helmet is modelled y up.
    const up = new Group();
    up.rotation.x = Math.PI / 2;
    const head = new Group();
    const shell = keep(helmetMaterial(env));
    const mask = keep(new MeshStandardMaterial({ metalness: 0.85, roughness: 0.28, envMap: env, envMapIntensity: 1.3 }));
    head.add(new Mesh(shellGeo, shell), new Mesh(maskGeo, mask));
    up.add(head);
    g.add(flat, up);
    g.visible = false;
    scene.add(g);
    return { g, head, shell, mask, ring, man: null, r: 1, hot: 0, done: 0 };
  });

  const apply = (snap: boolean) => {
    paint();
    spots.forEach((s, i) => {
      const m = view.men[i] ?? null;
      s.man = m;
      s.g.visible = !!m;
      if (!m) return;
      const off = m.state === "bye" || m.state === "out" || m.state === "empty";
      const [a, b] = (m.team && TEAM_COLORS[m.team]) || [0x3a3d46, 0x8a8f9c];
      const c = m.state === "sit" ? AMBER : m.mine ? GOLD : STEEL;
      s.shell.paint(m.state === "empty" ? 0x23252b : a, b, off ? 0.35 : 1);
      s.mask.color.setHex(m.state === "sit" ? AMBER : m.mine ? 0xe8c77a : 0xc6ccd8);
      const u = s.ring.uniforms;
      u.c!.value.setHex(c).convertLinearToSRGB();
      u.o!.value = off ? 0.3 : m.mine ? 0.95 : 0.7;
      u.live!.value = view.live ? 1 : 0;
      // Theirs stand further off: a little bigger, so both sides read.
      s.r = sizeOf(m, shape === "tall" ? 1.35 + 0.35 * m.along : 1 + 0.3 * m.along);
      s.g.position.set(standX(m.along), fieldY(m.across), 0);
      if (snap) s.done = 0;
    });
    line.visible = view.win !== null && !!view.them;
    ball.visible = !!view.me;
    if (snap) ballX = fieldX(view.ball);
  };
  apply(true);

  // ---- sizing, the eye ---------------------------------------------------------------------------------------------------
  let gone = false;
  const size = () => {
    renderer.setSize(Math.max(1, host.clientWidth), Math.max(1, host.clientHeight), false);
    const now = plateShape(host);
    if (now === shape) return;
    shape = now;
    void load(now)
      .then((next) => {
        if (gone || shape !== now) return next.dispose();
        plate.mesh.removeFromParent();
        plate.dispose();
        plate = next;
        scene.add(plate.mesh);
        apply(false);
      })
      .catch(() => undefined);
  };
  size();
  const guard = dprGuard((d) => {
    renderer.setPixelRatio(d);
    size();
  });
  const ro = typeof ResizeObserver === "function" ? new ResizeObserver(size) : null;
  ro?.observe(host);
  const eye = plateEye(host, cv, { side: 3.4, rise: 1.4, near: 0.35, reduce });

  const placed = new Map<string, string>();
  const place = (id: string, x: number, y: number, on: boolean) => {
    const k = on ? `${Math.round(x)}|${Math.round(y)}` : "off";
    if (placed.get(id) === k) return;
    placed.set(id, k);
    opts.onPlace(id, x, y, on);
  };
  const p = new Vector3();
  let T = 0;
  let hot = "";
  const draw = (dt: number) => {
    if (!reduce) T += dt;
    plate.tick(T, !reduce);
    const k = (n: number) => (reduce ? 1 : 1 - Math.exp(-dt * n));
    const w = Math.max(1, host.clientWidth);
    const h = Math.max(1, host.clientHeight);
    const e = eye.step(dt, T);
    plate.aim(w, h, FRAME[shape].focus, FRAME[shape].at, 1 + e.near, e.x, e.z);
    board.visible = shape === "wide";
    spots.forEach((s, i) => {
      const m = s.man;
      if (!m) return;
      s.hot += ((m.id === hot ? 1 : 0) - s.hot) * k(9);
      s.done += ((m.proj > 0 ? clamp(m.banked / m.proj, 0, 1) : 0) - s.done) * k(2);
      s.ring.uniforms.f!.value = s.done;
      s.ring.uniforms.hot!.value = s.hot;
      const r = s.r * (1 + s.hot * 0.12);
      s.g.scale.setScalar(r);
      (s.head.parent as Group).position.z = 0.78 + s.hot * 0.35;
      s.head.rotation.y = (m.mine ? 0 : Math.PI) + (reduce ? 0 : Math.sin(T * 0.4 + i * 2.3) * 0.12);
    });
    ballX += (fieldX(view.ball) - ballX) * k(2.4);
    ball.position.x = line.position.x = ballX;
    renderer.render(scene, plate.cam);
    for (const s of spots) {
      if (!s.man) continue;
      const [x, y] = plate.project(p.set(s.g.position.x, s.g.position.y, s.r * (1.95 + s.hot * 0.35)), w, h);
      place(s.man.id, x, y, x > -40 && x < w + 40 && y > -20 && y < h + 20);
    }
    for (const id of placed.keys()) if (!view.men.some((m) => m.id === id)) place(id, 0, 0, false);
  };

  // ---- the loop -----------------------------------------------------------------------------------------------------------
  let visible = true;
  const io = typeof IntersectionObserver === "function" ? new IntersectionObserver((en) => (visible = en[en.length - 1]!.isIntersecting)) : null;
  io?.observe(host);
  let then = performance.now();
  let raf = 0;
  const minStep = opts.phone ? 1000 / 30 - 2 : 0;
  const frame = (now: number) => {
    raf = requestAnimationFrame(frame);
    guard.frame(now);
    if (!visible || document.visibilityState === "hidden") {
      then = now;
      return;
    }
    if (now - then < Math.max(minStep, liteStep())) return;
    const dt = Math.min(0.05, Math.max(0, (now - then) / 1000));
    then = now;
    draw(dt);
  };
  await yieldNow();
  await looks.first(plate.cam);
  await yieldNow();
  draw(0.016);
  raf = requestAnimationFrame(frame);

  return {
    set: (next) => {
      view = next;
      apply(false);
    },
    hover: (id) => {
      hot = id ?? "";
    },
    dispose: () => {
      gone = true;
      cancelAnimationFrame(raf);
      ro?.disconnect();
      io?.disconnect();
      eye.dispose();
      plate.dispose();
      for (const x of disposables) x.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
