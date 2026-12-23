import * as THREE from "three";
import { readyFirst } from "./readyFirst.ts";
import { isPhone, sceneDpr } from "@ceo/engine/web/phone.ts";
import { isLite, liteStep, mayAuto } from "@ceo/engine/web/lite.ts";
import { CatRounds, type Stop } from "./catRounds.ts";
import { CatWalk } from "./catWalk.ts";
import { add, dice, drawn, Ease, makeMats, studioLight, type Machine, type Mats } from "./machines/kit.ts";
import { dockstream, type DockstreamState } from "./machines/dockstream.ts";
import { granary, type GranaryState } from "./machines/granary.ts";
import { litterRobot, type LitterState } from "./machines/litterRobot.ts";
import { polar, type PolarState } from "./machines/polar.ts";
import { BOOTHS, boothX, frameBooth, NICHE, SPAN, type Booth, type Poster } from "./petBooths.ts";
import { floorLook } from "./finish.ts";
import { WALL_WHITE } from "./style.ts";
import { Motes } from "./motes.ts";
import { Sheen } from "./sheen.ts";
import type { HouseCat } from "./myshkaHouse.ts";
import type { CatPose } from "./catBrain.ts";

/**
 * The Pets page's stage: Myshka's own dining room at night. A white fluted wall, as his own walls are white, with four lamp-lit niches in it, a
 * machine in each and its reading over it in brass, on a floor polished enough to see them in. A niche's lamp is on
 * while its machine answers. Picked, the camera walks up to one, the others go down, and the machine opens to show what
 * it holds. Myshka does his rounds in front. Everything drawn comes from a real reading; what a machine didn't say is
 * not drawn. docs/HOME-DEVICES.md, "The Pets page".
 */

export interface PetStates {
  /** `fedAt` and `visits` are only watched for a change: something really happened there, and Myshka goes over. */
  dry: (GranaryState & { fedAt?: string | null }) | null;
  wet: PolarState | null;
  fountain: (DockstreamState & { visits?: number | null }) | null;
  litter: (LitterState & { cat: boolean }) | null;
}
export interface Insets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

/** How each machine is set in its niche: its size there (the small ones are drawn larger than life), its plinth, its turn. */
const SET: Record<Booth, { k: number; stand: number; r: number; z: number; yaw: number; pitch: number }> = {
  dry: { k: 1.42, stand: 0.7, r: 2.35, z: 0.5, yaw: 0.42, pitch: 0.13 },
  wet: { k: 1.5, stand: 1.1, r: 2.95, z: 0.4, yaw: -0.3, pitch: 0.34 },
  fountain: { k: 1.5, stand: 1.1, r: 2.7, z: 0.3, yaw: 0.34, pitch: 0.2 },
  litter: { k: 0.85, stand: 0, r: 0, z: 0.6, yaw: -0.42, pitch: 0.12 },
};
/** The wall's face. */
const WALL_Z = -1.9;
/** A flute of the wall, across. */
const FLUTE = 0.46;
/** Myshka over his size in the house: as big beside the machines as he is at home. */
const CAT = 13.4;
/** Between two frames while he sits and nothing else moves, on a phone or a Mac: 30 a second is all that breathing needs. */
const CALM_MS = 30;
const HONEY = 0xffd3a1;
const FONT = '"Bodoni Moda Variable", "Bodoni Moda", Didot, Georgia, serif';
const SMALL = '"Jost Variable", Jost, "Geist Variable", system-ui, sans-serif';

/** The niche's own plaster: fine trowelled grain, lit from the arch down. */
function plaster(): THREE.CanvasTexture {
  return drawn(512, 512, (c) => {
    const r = dice(19), g = c.createLinearGradient(0, 0, 0, 512);
    // Top of the picture is the crown of the arch.
    for (const [at, k] of [[0, 255], [0.2, 236], [0.42, 178], [0.7, 118], [1, 84]] as const) g.addColorStop(at, `rgb(${k},${k},${k})`);
    c.fillStyle = g;
    c.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 900; i++) {
      c.globalAlpha = r(0.006, 0.026);
      c.strokeStyle = r() > 0.5 ? "#fff" : "#000";
      c.lineWidth = r(2, 16);
      const x = r(0, 512), y = r(0, 512), a = r(-0.5, 0.5);
      c.beginPath();
      c.moveTo(x, y);
      c.quadraticCurveTo(x + r(10, 50), y + a * 30, x + r(40, 110), y + a * 70);
      c.stroke();
    }
    c.globalAlpha = 1;
  });
}

interface Rig {
  root: THREE.Group;
  /** The brass over the niche, and the shadow it throws on the wall. */
  brass: THREE.MeshStandardMaterial;
  halo: THREE.MeshBasicMaterial;
  sign: THREE.CanvasTexture;
  /** The letters stand out of the wall over all four, and sink back into it while one machine is open. */
  word: THREE.Object3D;
  line: THREE.MeshBasicMaterial;
  above: THREE.Object3D;
  out: Ease;
  glow: THREE.CanvasTexture;
  key: string;
  shell: THREE.MeshStandardMaterial;
  pool: THREE.MeshBasicMaterial;
  cove: THREE.MeshBasicMaterial;
  beam: { value: number };
  lamp: THREE.PointLight;
  lit: Ease;
  live: boolean;
  spin: Ease;
  turn: number;
  in: number;
}

export class PetStage {
  private gl: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  /** All of it but the floor, which it shows in. */
  private world = new THREE.Group();
  private floor: THREE.Mesh;
  private sheen: Sheen | null = null;
  private motes: Motes | null = null;
  private frame = 0;
  /** A phone or a Mac spares its battery and its fan; the main desktop always draws every frame of everything. */
  private spare = isPhone() || mayAuto(navigator.platform || "");
  /** Only breathing, water and dust are moving. */
  private calm = false;
  private cam = new THREE.PerspectiveCamera(20, 1, 1, 260);
  private mats: Mats;
  private env: { texture: THREE.Texture; dispose(): void };
  private sun: THREE.DirectionalLight;
  private machines: { dry: ReturnType<typeof granary>; wet: Machine<PolarState>; fountain: Machine<DockstreamState>; litter: Machine<LitterState> };
  private rigs = new Map<Booth, Rig>();
  private trash: { dispose(): void }[] = [];
  private focus: Booth | null = null;
  private eyes = new THREE.Group();
  private cat: HouseCat | null = null;
  private walk = new CatWalk({ x: -SPAN / 2 - 4, z: 5, heading: Math.PI / 2 });
  private catMode: CatPose["mode"] = "idle";
  private rounds = new CatRounds();
  private stopAt: Stop | null = null;
  private bow = new Ease(0, 2.6);
  private onto = new Ease(0, 4);
  private seen: PetStates | null = null;
  private catWait = 0;
  private catHidden = false;
  private ins: Insets = { top: 0, right: 0, bottom: 0, left: 0 };
  private view = { x: new Ease(0, 3.2), y: new Ease(7, 3.2), d: new Ease(110, 3.2), pitch: new Ease(0.1, 3.2), ox: new Ease(0, 4), oy: new Ease(0, 4) };
  private lean = { x: new Ease(0, 3), y: new Ease(0, 3), tx: 0, ty: 0 };
  private fresh = true;
  private W = 1;
  private H = 1;
  private t = 0;
  private last = 0;
  private slow = 0;
  private raf = 0;
  private timer = 0;
  private shown = false;
  private dirty = true;
  private dead = false;
  /** The first look is ready to be drawn (readyFirst.ts). */
  private begun = false;
  private ro: ResizeObserver;
  private off: (() => void)[] = [];

  constructor(private el: HTMLCanvasElement, private on: { onPick(b: Booth): void; onSwipe(by: 1 | -1): void }, private still: boolean) {
    this.gl = new THREE.WebGLRenderer({ canvas: el, antialias: true, powerPreference: "high-performance" });
    this.gl.toneMapping = THREE.NeutralToneMapping;
    this.gl.shadowMap.enabled = true;
    this.gl.shadowMap.type = THREE.PCFShadowMap;
    this.gl.shadowMap.autoUpdate = false;
    this.gl.setPixelRatio(sceneDpr());
    this.gl.setClearColor(0x0b0705);
    this.env = studioLight(this.gl, { sky: 0x1d1712, floor: 0x3b2a1a, key: 16, fill: 6 });
    this.scene.environment = this.env.texture;
    this.scene.environmentIntensity = 0.34;
    this.scene.add(this.world);
    this.mats = makeMats();
    this.mats.reflect(this.env.texture, 0.85);
    this.sun = new THREE.DirectionalLight(0xfff0e0, 0.7);
    this.sun.castShadow = true;
    const small = isLite() || el.clientWidth < 760;
    this.sun.shadow.mapSize.set(small ? 1024 : 2048, small ? 1024 : 2048);
    this.sun.shadow.radius = 5;
    this.sun.shadow.normalBias = 0.04;
    this.world.add(this.sun, this.sun.target);
    this.machines = { dry: granary(this.mats), wet: polar(this.mats), fountain: dockstream(this.mats), litter: litterRobot(this.mats) };
    this.floor = this.lay();
    this.wall();
    const crown = this.keep(plaster());
    for (const [i, b] of BOOTHS.entries()) this.build(b.id, i, crown);
    if (!this.still && !isLite()) {
      this.motes = this.keep(new Motes(BOOTHS.map((_, i) => ({ x: boothX(i), y: 5.4, z: -0.6, w: 5, h: 8, d: 3.4 })), 26, 0.075, 0xffdca8));
      this.world.add(this.motes.points);
    }
    this.glowEyes();
    this.bind();
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(el);
    this.resize();
    const looks = readyFirst(this.gl, this.scene, () => this.wake());
    void looks.first(this.cam).then(() => {
      this.begun = true;
      this.wake();
    });
    if (document.fonts) void Promise.all([document.fonts.load(`600 100px ${FONT}`), document.fonts.load(`500 40px ${SMALL}`)]).then(() => {
      for (const r of this.rigs.values()) r.key = "";
      if (this.posters) this.setPosters(this.posters);
    }).catch(() => undefined);
    // The cat walks in once the rest is up; without his model the page is the same page.
    void import("./myshkaHouse.ts").then((m) => m.loadHouseCat()).then((c) => {
      if (this.dead) return c.dispose();
      this.cat = c;
      c.group.scale.multiplyScalar(CAT);
      c.group.traverse((o) => {
        const m = o as THREE.Mesh;
        m.castShadow = true;
        // Fur, all of it: the model's own shine map leaves a glittering line along its seams under a lamp.
        for (const f of [m.material ?? []].flat()) if (f instanceof THREE.MeshStandardMaterial) Object.assign(f, { metalnessMap: null, metalness: 0, roughnessMap: null, roughness: 0.92, side: THREE.DoubleSide });
      });
      this.world.add(c.group);
      this.wake();
    }).catch(() => undefined);
  }

  private keep<T extends { dispose(): void }>(o: T): T {
    this.trash.push(o);
    return o;
  }

  /** Dark oak boards, polished. */
  private lay(): THREE.Mesh {
    const look = this.keep(floorLook("wood", isLite()));
    const mat = this.keep(new THREE.MeshStandardMaterial({ map: look.mat.map, bumpMap: look.mat.bumpMap, bumpScale: look.mat.bumpScale * 0.35, color: new THREE.Color().setRGB(0.2, 0.125, 0.08), roughness: 0.42 }));
    // Set back a hair in depth: Myshka's tail, laid along the floor, must not sink into it.
    Object.assign(mat, { polygonOffset: true, polygonOffsetFactor: 0, polygonOffsetUnits: 60000 });
    const g = this.keep(new THREE.PlaneGeometry(180, 90).rotateX(-Math.PI / 2)), pos = g.attributes.position!, uv = g.attributes.uv as THREE.BufferAttribute;
    // The finish is in the plan's units, a centimetre each.
    for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i) * 14, pos.getZ(i) * 14);
    const f = new THREE.Mesh(g, mat);
    f.position.z = 40;
    f.receiveShadow = true;
    f.renderOrder = 1;
    this.scene.add(f);
    if (!isLite()) this.sheen = this.keep(new Sheen(mat));
    return f;
  }

  /** The fluted plaster, cut round the four arches. */
  private wall() {
    const wood = this.keep(new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.8 }));
    const n = Math.ceil(150 / FLUTE), round = this.keep(new THREE.CylinderGeometry(FLUTE * 0.47, FLUTE * 0.47, 1, 14, 1, true, -Math.PI / 2, Math.PI));
    const flutes = new THREE.InstancedMesh(round, wood, n), m = new THREE.Matrix4(), tone = new THREE.Color(), roll = dice(31), high = 46;
    // Cut to the arches in the shader, so the wall meets the brass in a true curve.
    wood.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec2 vWall;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvWall = (instanceMatrix * vec4(position, 1.)).xy;");
      const inside = BOOTHS.map((_, i) => `vec2(vWall.x - ${boothX(i).toFixed(3)}, max(0., vWall.y - ${NICHE.spring.toFixed(3)}))`).map((v) => `length(${v}) < ${(NICHE.r + 0.36).toFixed(3)}`).join(" || ");
      sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec2 vWall;").replace("#include <clipping_planes_fragment>", `#include <clipping_planes_fragment>\nif (${inside}) discard;`);
    };
    for (let i = 0; i < n; i++) {
      m.makeScale(1, high, 1).setPosition((i - n / 2 + 0.5) * FLUTE, high / 2, WALL_Z);
      flutes.setMatrixAt(i, m);
      flutes.setColorAt(i, tone.set(WALL_WHITE).multiplyScalar(roll(0.93, 1)));
    }
    flutes.receiveShadow = true;
    this.keep(flutes);
    // The machines first, then the wall and the floor behind them: what they hide is never worked out.
    flutes.renderOrder = 1;
    this.world.add(flutes);
    // Dark behind them, with the same arches cut out.
    const back = new THREE.Shape([new THREE.Vector2(-76, 0), new THREE.Vector2(76, 0), new THREE.Vector2(76, high), new THREE.Vector2(-76, high)]);
    BOOTHS.forEach((_, i) => {
      const h = new THREE.Path(), x = boothX(i);
      h.moveTo(x - NICHE.r, 0.001);
      h.lineTo(x - NICHE.r, NICHE.spring);
      h.absarc(x, NICHE.spring, NICHE.r, Math.PI, 0, true);
      h.lineTo(x + NICHE.r, 0.001);
      back.holes.push(h);
    });
    const dark = new THREE.Mesh(this.keep(new THREE.ShapeGeometry(back, 40)), this.keep(new THREE.MeshStandardMaterial({ color: WALL_WHITE, roughness: 0.9 })));
    dark.position.z = WALL_Z - 0.02;
    dark.renderOrder = 2;
    this.world.add(dark);
  }

  private build(id: Booth, i: number, crown: THREE.Texture) {
    const s = SET[id], root = new THREE.Group(), { r: R, spring, deep } = NICHE;
    root.position.x = boothX(i);
    root.userData.booth = id;
    this.world.add(root);
    /* the niche: a round-backed alcove under a half dome */
    const prof: THREE.Vector2[] = [new THREE.Vector2(R, 0), new THREE.Vector2(R, spring * 0.5), new THREE.Vector2(R, spring)];
    for (let k = 1; k <= 20; k++) prof.push(new THREE.Vector2(Math.cos((k / 20) * (Math.PI / 2)) * R, spring + Math.sin((k / 20) * (Math.PI / 2)) * R));
    const apse = this.keep(new THREE.LatheGeometry(prof, 48, Math.PI / 2, Math.PI)), uv = apse.attributes.uv as THREE.BufferAttribute, ap = apse.attributes.position!;
    for (let k = 0; k < uv.count; k++) uv.setY(k, ap.getY(k) / (spring + R));
    apse.scale(1, 1, deep / R);
    const shell = this.keep(new THREE.MeshStandardMaterial({ color: 0xa98a68, map: crown, emissive: 0xe0aa6c, emissiveMap: crown, roughness: 0.86, side: THREE.DoubleSide }));
    const alcove = add(root, apse, shell, 0, 0, WALL_Z);
    alcove.castShadow = false;
    alcove.renderOrder = 1;
    // The lamp's light lying on the floor of it, and spilling out in front.
    const pool = this.keep(new THREE.MeshBasicMaterial({ color: HONEY, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, map: this.soft() }));
    const spill = add(root, this.keep(new THREE.PlaneGeometry(11, 10).rotateX(-Math.PI / 2)), pool, 0, 0.015, WALL_Z + 1.4);
    spill.userData.floor = true;
    // The lamp's own beam, coming down from the crown: strongest at the top, gone before the floor.
    const beam = { value: 0 };
    const air = this.keep(new THREE.ShaderMaterial({
      uniforms: { uK: beam, uCol: { value: new THREE.Color(HONEY) }, uMap: { value: this.shaft() } },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.BackSide,
      vertexShader: `varying vec2 vUv; varying vec3 vN, vV;
        void main() { vUv = uv; vec4 v = modelViewMatrix * vec4(position, 1.); vN = normalMatrix * normal; vV = v.xyz; gl_Position = projectionMatrix * v; }`,
      // Thin at its sides, where there is less lit air to look through.
      fragmentShader: `uniform float uK; uniform vec3 uCol; uniform sampler2D uMap; varying vec2 vUv; varying vec3 vN, vV;
        void main() { float e = abs(dot(normalize(vN), normalize(vV))); gl_FragColor = vec4(uCol * texture2D(uMap, vUv).rgb * uK * e * e * 1.7, 1.);
        #include <colorspace_fragment>
        }`,
    }));
    const cone = add(root, this.keep(new THREE.CylinderGeometry(0.55, 2.7, spring + R - 1, 48, 1, true)), air, 0, (spring + R) / 2 + 0.2, WALL_Z + 1.9);
    cone.renderOrder = 3;
    /* the brass round the arch, and the line of light tucked behind it */
    const arch = (r: number) => {
      const p = new THREE.CurvePath<THREE.Vector3>();
      p.add(new THREE.LineCurve3(new THREE.Vector3(-r, 0, 0), new THREE.Vector3(-r, spring, 0)));
      p.add(new THREE.CatmullRomCurve3(Array.from({ length: 33 }, (_, k) => new THREE.Vector3(-Math.cos((k / 32) * Math.PI) * r, spring + Math.sin((k / 32) * Math.PI) * r, 0))));
      p.add(new THREE.LineCurve3(new THREE.Vector3(r, spring, 0), new THREE.Vector3(r, 0, 0)));
      return p;
    };
    const metal = this.keep(new THREE.MeshStandardMaterial({ color: 0xc99a52, metalness: 1, roughness: 0.27, envMapIntensity: 2.1 }));
    add(root, this.keep(new THREE.TubeGeometry(arch(R + 0.2), 140, 0.2, 12)), metal, 0, 0, WALL_Z + 0.1);
    const cove = this.keep(new THREE.MeshBasicMaterial({ color: HONEY }));
    add(root, this.keep(new THREE.TubeGeometry(arch(R - 0.03), 120, 0.05, 6)), cove, 0, 0, WALL_Z - 0.06).castShadow = false;
    /* the plinth: black stone with a brass band */
    if (s.stand) {
      const stone = this.keep(new THREE.MeshPhysicalMaterial({ color: 0x17130f, roughness: 0.22, clearcoat: 0.7, clearcoatRoughness: 0.12, envMapIntensity: 1.3 }));
      const drum = (pts: number[][]) => this.keep(new THREE.LatheGeometry(pts.map(([a, b]) => new THREE.Vector2(a, b)), 96));
      add(root, drum([[0, 0], [s.r, 0], [s.r, s.stand - 0.07], [s.r - 0.07, s.stand], [0, s.stand]]), stone, 0, 0, s.z);
      add(root, drum([[s.r + 0.015, 0.12], [s.r + 0.03, 0.14], [s.r + 0.03, 0.24], [s.r + 0.015, 0.26]]), metal, 0, 0, s.z);
    }
    /* the machine */
    const m = this.machines[id].group;
    m.scale.setScalar(s.k);
    m.position.set(0, s.stand, s.z);
    // The dry feeder's bowl reaches forward: its tower stands back so the pair is centred.
    if (id === "dry") m.children.forEach((c) => (c.position.z -= 0.9));
    m.rotation.y = s.yaw;
    root.add(m);
    /* its reading, in brass, standing off the wall with its shadow behind it */
    const sign = this.keep(drawn(1024, 512, () => undefined, false)), glow = this.keep(drawn(256, 128, () => undefined, false));
    sign.generateMipmaps = true;
    sign.minFilter = THREE.LinearMipmapLinearFilter;
    sign.anisotropy = 4;
    const brass = this.keep(new THREE.MeshStandardMaterial({ color: 0xc98f3c, metalness: 0.8, roughness: 0.34, alphaMap: sign, alphaTest: 0.4, alphaToCoverage: true, envMapIntensity: 1.6, emissive: 0xf0b45e }));
    const halo = this.keep(new THREE.MeshBasicMaterial({ color: 0x3a2008, alphaMap: glow, transparent: true, depthWrite: false }));
    const small = this.keep(drawn(1024, 96, () => undefined, false));
    small.generateMipmaps = true;
    const line = this.keep(new THREE.MeshBasicMaterial({ color: 0x24160b, alphaMap: small, transparent: true, depthWrite: false }));
    const y = spring + R + 2.2, layers = 9, solid = new THREE.InstancedMesh(this.keep(new THREE.PlaneGeometry(7.4, 3.7)), brass, layers), at = new THREE.Matrix4(), tone = new THREE.Color();
    // Solid letters: the same cut-out stacked to a thickness, its sides darker than its face.
    for (let k = 0; k < layers; k++) {
      solid.setMatrixAt(k, at.makeTranslation(0, 0, k * 0.035));
      solid.setColorAt(k, tone.setScalar(k === layers - 1 ? 1 : 0.3 + 0.03 * k));
    }
    // An emissive glow ignores a copy's color; here it follows it, so the sides stay dark.
    brass.onBeforeCompile = (sh) => void (sh.fragmentShader = sh.fragmentShader.replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\n#ifdef USE_COLOR\ntotalEmissiveRadiance *= vColor.rgb * mix(.55, 1.25, smoothstep(.08, .62, vAlphaMapUv.y));\n#endif"));
    this.keep(solid);
    solid.position.set(0, y, WALL_Z + 0.42);
    root.add(solid);
    add(root, this.keep(new THREE.PlaneGeometry(11, 5.5)), halo, 0.12, y - 0.14, WALL_Z + 0.3).castShadow = false;
    const above = add(root, this.keep(new THREE.PlaneGeometry(7.4, 0.694)), line, 0, y, WALL_Z + 0.4);
    above.castShadow = false;
    const lamp = new THREE.PointLight(0xffe9d2, 0, 16, 1.6);
    lamp.position.set(0, spring + 1.9, 2.4);
    root.add(lamp);
    root.traverse((o) => void (o.userData.booth = id));
    this.rigs.set(id, { root, brass, halo, sign, word: solid, line, above, out: new Ease(1, 3), glow, key: "", shell, pool, cove, beam, lamp, lit: new Ease(0, 2.4), live: false, spin: new Ease(s.yaw, 7), turn: 0, in: this.still ? 1 : -0.35 * i });
  }

  private shaftTex: THREE.CanvasTexture | null = null;
  private shaft(): THREE.CanvasTexture {
    return (this.shaftTex ??= this.keep(drawn(256, 128, (c) => {
      const g = c.createLinearGradient(0, 0, 0, 128);
      for (const [at, k] of [[0, 90], [0.3, 46], [0.7, 12], [1, 0]] as const) g.addColorStop(at, `rgb(${k},${k},${k})`);
      c.fillStyle = g;
      c.fillRect(0, 0, 256, 128);
      // Uneven round its edge, as light through dust is.
      const r = dice(8);
      for (let i = 0; i < 40; i++) {
        c.fillStyle = `rgba(0,0,0,${r(0.03, 0.16)})`;
        c.fillRect(r(-20, 256), 0, r(3, 26), 128);
      }
    })));
  }

  private softTex: THREE.CanvasTexture | null = null;
  private soft(): THREE.CanvasTexture {
    return (this.softTex ??= this.keep(drawn(256, 256, (c) => {
      const g = c.createRadialGradient(128, 128, 0, 128, 128, 128);
      for (const [at, k] of [[0, 0.42], [0.35, 0.26], [0.7, 0.07], [1, 0]] as const) g.addColorStop(at, `rgba(255,255,255,${k})`);
      c.fillStyle = "#000";
      c.fillRect(0, 0, 256, 256);
      c.fillStyle = g;
      c.fillRect(0, 0, 256, 256);
    })));
  }

  /** Two eyes in the dark of the globe, when the Litter-Robot says the cat is in it. */
  private glowEyes() {
    const m = this.keep(new THREE.MeshBasicMaterial({ color: new THREE.Color(0xd9ff8a).multiplyScalar(1.7) })), g = this.keep(new THREE.SphereGeometry(0.13, 16, 12));
    for (const x of [-0.24, 0.24]) {
      const e = new THREE.Mesh(g, m);
      e.position.set(x, 0, 0);
      e.scale.set(1, 0.85, 0.4);
      this.eyes.add(e);
    }
    this.eyes.position.set(0.1, 4.6, 0.7);
    this.eyes.visible = false;
    this.machines.litter.group.add(this.eyes);
  }

  private posters: Record<Booth, Poster> | null = null;
  setPosters(p: Record<Booth, Poster>) {
    this.posters = p;
    for (const b of BOOTHS) {
      const r = this.rigs.get(b.id)!, q = p[b.id], key = `${q.name}|${q.big}|${q.small}`;
      if (r.key === key) continue;
      r.key = key;
      const cv = r.sign.image as HTMLCanvasElement, c = cv.getContext("2d");
      if (!c) continue;
      c.fillStyle = "#000";
      c.fillRect(0, 0, 1024, 512);
      c.fillStyle = "#fff";
      c.textAlign = "center";
      c.textBaseline = "alphabetic";
      let size = 300;
      c.font = `600 ${size}px ${FONT}`;
      size = Math.min(size, (size * 880) / Math.max(1, c.measureText(q.big).width));
      c.font = `600 ${size}px ${FONT}`;
      if (q.big) {
        c.fillText(q.big, 512, 450);
        // This face's thin strokes are too thin to stand as metal.
        c.strokeStyle = "#fff";
        c.lineWidth = 8;
        c.lineJoin = "round";
        c.strokeText(q.big, 512, 450);
      }
      const over = (r.line.alphaMap!.image as HTMLCanvasElement).getContext("2d")!;
      over.fillStyle = "#000";
      over.fillRect(0, 0, 1024, 96);
      over.fillStyle = "#fff";
      over.textAlign = "center";
      over.font = `500 60px ${SMALL}`;
      over.fillText([q.name, q.small].filter(Boolean).join("  ·  "), 512, 66, 1000);
      r.line.alphaMap!.needsUpdate = true;
      // It sits just over the letters, however tall they came out.
      r.above.position.y = r.word.position.y - 1.4 + (q.big ? (size * 0.72 * 3.7) / 512 + 0.52 : 0.6);
      r.sign.needsUpdate = true;
      const h = (r.glow.image as HTMLCanvasElement).getContext("2d")!;
      h.fillStyle = "#000";
      h.fillRect(0, 0, 256, 128);
      // Soft without a canvas blur, which not every phone has: the word laid down many times, a little off each way.
      h.globalAlpha = 0.02;
      h.globalCompositeOperation = "lighter";
      const roll = dice(5);
      for (let i = 0; i < 160; i++) {
        const a = roll(0, 6.3), d = Math.sqrt(roll()) * 24;
        h.drawImage(cv, 42 + Math.cos(a) * d, 21 + Math.sin(a) * d, 172, 86);
      }
      h.globalAlpha = 1;
      h.globalCompositeOperation = "source-over";
      r.glow.needsUpdate = true;
    }
    this.wake();
  }

  set(s: PetStates) {
    const m = this.machines, was = this.seen;
    this.seen = s;
    if (was) {
      if (s.wet?.lidOpen && !was.wet?.lidOpen) this.callTo("wet");
      else if (s.dry?.fedAt && was.dry && s.dry.fedAt !== was.dry.fedAt) this.callTo("dry");
      else if (s.litter?.cycling && !was.litter?.cycling) this.callTo("litter");
      else if (was.fountain && (s.fountain?.visits ?? 0) > (was.fountain.visits ?? Infinity)) this.callTo("fountain");
    }
    m.dry.set(s.dry ?? { low: false, online: false, served: false });
    m.wet.set(s.wet ?? { front: null, lidOpen: false, online: false, full: [false, false, false] });
    m.fountain.set(s.fountain ?? { water: null, flowing: false, online: false });
    m.litter.set(s.litter ?? { drawer: null, litter: null, cycling: false, online: false, alert: false });
    for (const b of BOOTHS) this.rigs.get(b.id)!.live = !!s[b.id]?.online;
    this.eyes.visible = this.catHidden = !!s.litter?.cat;
    this.wake();
  }

  feed() {
    this.machines.dry.feed();
    this.callTo("dry");
    this.wake();
  }

  setFocus(b: Booth | null) {
    if (b === this.focus) return;
    this.focus = b;
    for (const x of BOOTHS) this.machines[x.id].open(x.id === b);
    for (const r of this.rigs.values()) r.turn = 0;
    if (b) this.send(this.rounds.beside(b));
    else this.catWait = 99;
    this.wake();
  }

  setInsets(i: Insets) {
    this.ins = i;
    this.wake();
  }

  setShown(on: boolean) {
    if (on === this.shown) return;
    this.shown = on;
    this.last = 0;
    this.stop();
    if (on) this.wake();
  }

  private stop() {
    cancelAnimationFrame(this.raf);
    window.clearTimeout(this.timer);
    this.raf = this.timer = 0;
  }
  private wake() {
    this.dirty = true;
    if (this.shown && !this.raf && !this.timer && !this.dead) this.raf = requestAnimationFrame(this.tick);
  }

  private bind() {
    const el = this.el;
    const listen = <K extends keyof HTMLElementEventMap>(k: K, f: (e: HTMLElementEventMap[K]) => void) => {
      el.addEventListener(k, f as EventListener);
      this.off.push(() => el.removeEventListener(k, f as EventListener));
    };
    const h = { id: -1, x: 0, y: 0, moved: 0, dx: 0 };
    listen("pointerdown", (e) => {
      Object.assign(h, { id: e.pointerId, x: e.clientX, y: e.clientY, moved: 0, dx: 0 });
      el.setPointerCapture(e.pointerId);
    });
    listen("pointermove", (e) => {
      const b = el.getBoundingClientRect();
      if (e.pointerType === "mouse" && !this.still) {
        this.lean.tx = ((e.clientX - b.left) / b.width - 0.5) * 2;
        this.lean.ty = ((e.clientY - b.top) / b.height - 0.5) * 2;
        this.wake();
      }
      if (h.id !== e.pointerId) return;
      const dx = e.clientX - h.x;
      h.x = e.clientX;
      h.dx += dx;
      h.moved += Math.abs(dx);
      // A mouse turns the machine; a finger's sideways swipe goes to the next one.
      if (this.focus && e.pointerType === "mouse") {
        this.rigs.get(this.focus)!.turn += dx * 0.009;
        this.wake();
      }
    });
    const up = (e: PointerEvent) => {
      if (h.id !== e.pointerId) return;
      h.id = -1;
      if (e.type === "pointercancel") return;
      if (e.pointerType !== "mouse" && this.focus && Math.abs(h.dx) > 44) return this.on.onSwipe(h.dx < 0 ? 1 : -1);
      if (h.moved > 8) return;
      // Tap him and he comes up to the front and looks at you.
      if (this.onCat(e.clientX, e.clientY)) {
        this.send(this.rounds.greet(this.walk.at));
        return this.wake();
      }
      const b = this.pickAt(e.clientX, e.clientY);
      if (b && b !== this.focus) this.on.onPick(b);
    };
    listen("pointerup", up);
    listen("pointercancel", up);
  }

  private pickAt(x: number, y: number): Booth | null {
    const b = this.el.getBoundingClientRect(), ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(((x - b.left) / b.width) * 2 - 1, 1 - ((y - b.top) / b.height) * 2), this.cam);
    return (ray.intersectObjects(this.scene.children, true).find((i) => i.object.userData.booth)?.object.userData.booth as Booth | undefined) ?? null;
  }

  private resize() {
    const w = Math.max(1, this.el.clientWidth), h = Math.max(1, this.el.clientHeight);
    if (w === this.W && h === this.H) return;
    this.W = w;
    this.H = h;
    this.gl.setSize(w, h, false);
    this.sheen?.size(w, h, this.gl.getPixelRatio());
    this.cam.aspect = w / h;
    this.fresh = true;
    this.wake();
  }

  private readonly tick = (now: number) => {
    this.raf = 0;
    if (this.dead || !this.shown || !this.begun) return;
    if (this.spare && this.calm && !this.dirty && now - this.last < CALM_MS) {
      this.raf = requestAnimationFrame(this.tick);
      return;
    }
    const raw = this.last ? (now - this.last) / 1000 : 1 / 60;
    this.last = now;
    // A machine that can't keep up gets fewer pixels, not fewer frames.
    this.slow = raw > (this.calm ? 1 / 22 : 1 / 32) ? this.slow + 1 : Math.max(0, this.slow - 2);
    if (this.slow > 45 && this.gl.getPixelRatio() > 1) {
      this.gl.setPixelRatio(Math.max(1, this.gl.getPixelRatio() - 0.5));
      this.gl.setSize(this.W, this.H, false);
      this.sheen?.size(this.W, this.H, this.gl.getPixelRatio());
      this.slow = 0;
    }
    this.dirty = false;
    const moving = this.step(Math.min(raw, 0.06));
    this.render();
    // Held still, the page draws again only when something changes.
    if (this.still ? this.dirty : moving || this.dirty) {
      const wait = liteStep();
      if (wait > 0) this.timer = window.setTimeout(() => {
        this.timer = 0;
        this.raf = requestAnimationFrame(this.tick);
      }, wait);
      else this.raf = requestAnimationFrame(this.tick);
    } else this.last = 0;
  };

  /** Draws the page `seconds` on, for tests and stills. */
  settle(seconds: number) {
    for (let t = 0; t < seconds; t += 1 / 30) this.step(1 / 30);
    this.render();
  }

  private step(dt: number): boolean {
    this.t += dt;
    const still = this.still;
    let moving = false, easing = false;
    for (const [i, b] of BOOTHS.entries()) {
      const r = this.rigs.get(b.id)!;
      if (r.in < 1) {
        r.in = still ? 1 : Math.min(1, r.in + dt * 1.1);
        moving = true;
      }
      // The lamps come up one after the other; with one open the rest go down, and a machine that doesn't answer stays dark.
      const want = (r.live ? 1 : 0.16) * (this.focus === null || this.focus === b.id ? 1 : 0.3) * (r.in > 0 ? 1 : 0), k = r.lit.to(want, dt, still);
      if (Math.abs(k - want) > 0.002) moving = true;
      r.shell.emissiveIntensity = 0.02 + k * 0.62;
      r.shell.color.setRGB(0.36, 0.25, 0.16).multiplyScalar(0.35 + k * 0.65);
      r.pool.color.set(HONEY).multiplyScalar(k * 0.75);
      r.beam.value = k * 0.85;
      r.cove.color.set(0xffd08a).multiplyScalar(0.12 + k * 1.5);
      const out = r.out.to(this.focus === null ? 1 : 0, dt, still);
      if (out > 0.002 && out < 0.998) moving = true;
      r.word.position.z = WALL_Z - 0.4 + 0.82 * out;
      r.word.visible = out > 0.02;
      r.line.opacity = out;
      r.halo.opacity = 0.3 * out;
      r.brass.emissiveIntensity = 0.04 + k * 0.2;
      r.lamp.intensity = k * 30;
      const to = SET[b.id].yaw * (this.focus === b.id ? 0.8 : 1) + r.turn, yaw = r.spin.to(to, dt, still);
      this.machines[b.id].group.rotation.y = yaw;
      if (Math.abs(yaw - to) > 0.001) moving = true;
      easing ||= moving;
      if (this.machines[b.id].step(dt, this.t, still) && (this.focus === null || Math.abs(BOOTHS.findIndex((x) => x.id === this.focus) - i) < 2)) moving = true;
    }
    this.motes?.step(this.t, (this.H * this.gl.getPixelRatio()) / 2, BOOTHS.map((b) => this.rigs.get(b.id)!.lit.x));
    const settling = this.aim(dt);
    moving = this.moveCat(dt) || settling || moving;
    this.calm = !settling && !easing && this.walk.speed < 0.05;
    // The light stays with what is looked at, so its shadows are as sharp up close as they need to be.
    const x = this.view.x.x, all = this.focus === null, r = all ? SPAN / 2 + 3 : 9;
    this.sun.position.set(x - 8, 20, 17);
    this.sun.target.position.set(x, 2, 0);
    const c = this.sun.shadow.camera;
    if (c.right !== r) {
      Object.assign(c, { left: -r, right: r, top: all ? 13 : 11, bottom: all ? -13 : -10, near: 1, far: 60 });
      c.updateProjectionMatrix();
    }
    return moving;
  }

  private render() {
    // The reflection lies blurred: every other frame of it is plenty. A phone or a Mac draws the shadows on the frames between.
    const even = this.frame++ % 2 === 0;
    if (even || this.still) this.sheen?.draw(this.gl, this.scene, this.cam, this.world, this.floor);
    this.gl.shadowMap.needsUpdate = !even || !this.spare || this.still || this.frame < 3;
    this.gl.render(this.scene, this.cam);
  }

  private aim(dt: number): boolean {
    const v = this.view, jump = this.still || this.fresh, tan = Math.tan((this.cam.fov * Math.PI) / 360);
    this.fresh = false;
    const f = frameBooth(this.focus, { w: this.W, h: this.H, ...this.ins }, tan);
    const pitch = this.focus ? SET[this.focus].pitch : 0.075;
    const to = [f.x, f.y, f.d, pitch, f.ox, f.oy];
    const now = [v.x, v.y, v.d, v.pitch, v.ox, v.oy].map((e, i) => e.to(to[i]!, dt, jump));
    const lx = this.lean.x.to(this.lean.tx * (this.focus ? 0.07 : 0.04), dt, this.still), ly = this.lean.y.to(this.lean.ty * 0.014, dt, this.still);
    const [x, y, d, p] = now as [number, number, number, number, number, number], a = p + ly;
    this.cam.position.set(x + Math.sin(lx) * d, y + Math.sin(a) * d, Math.cos(a) * Math.cos(lx) * d);
    this.cam.lookAt(x, y, 0);
    this.cam.near = Math.max(1, d - 40);
    this.cam.far = d + 40;
    this.cam.setViewOffset(this.W, this.H, now[4]!, now[5]!, this.W, this.H);
    return now.some((n, i) => Math.abs(n - to[i]!) > (i === 3 ? 0.0005 : 0.01)) || Math.abs(this.lean.tx * (this.focus ? 0.07 : 0.04) - lx) > 0.0004;
  }

  /** A machine did something: he goes to see, unless another one is open in front of him. */
  private callTo(b: Booth) {
    if (this.focus === null || this.focus === b) this.send(this.rounds.to(b));
  }
  private send(to: Stop) {
    if (this.still) return;
    this.stopAt = to;
    // Up off his haunches before he goes, and out of a sleep with a long stretch.
    this.walk.go(to.spot, this.catMode === "nap" ? 3.1 : this.catMode === "idle" ? 0.1 : 0.9);
    if (this.catMode !== "walk") this.catMode = "idle";
    this.catWait = 0;
  }

  /** His rounds (catRounds.ts), walked along a curve (catWalk.ts), and what he does at each stop. */
  private moveCat(dt: number): boolean {
    const c = this.cat;
    if (!c) return false;
    c.group.visible = !this.catHidden;
    if (this.catHidden) return false;
    const w = this.walk;
    let bow = 0, onto = 0;
    if (this.still) {
      w.at = this.focus ? this.rounds.beside(this.focus).spot : { x: boothX(1) + SPAN / 8 - 0.3, z: 4.9, heading: 0.95 };
      this.catMode = "sit";
    } else if (!this.stopAt) this.send(this.rounds.next(w.at));
    else if (!w.there) {
      w.step(dt, this.stopAt.gait);
      this.catMode = w.speed > 0.05 ? "walk" : "idle";
    } else {
      this.catWait += dt;
      const t = this.catWait, { act, stay } = this.stopAt;
      if (act === "eat") {
        this.catMode = "idle";
        // The two tall ones he gets his front paws up onto the plinth for.
        onto = this.stopAt.up && t > 0.3 && t < stay - 0.8 ? 1 : 0;
        // Head down to it, up for a look round halfway, and down again.
        bow = t > 0.5 && t < stay - 1.2 && !(t > stay * 0.45 && t < stay * 0.45 + 1.8) ? (this.stopAt.up ? -0.45 : -1) + Math.sin(this.t * 7) * 0.04 : 0;
      } else if (act === "greet") {
        this.catMode = t < 0.6 ? "idle" : "sit";
        bow = t > 1.6 && t < stay - 1 ? 0.55 : 0;
      } else if (act === "stand") this.catMode = "idle";
      else if (act === "nap") this.catMode = t < 1.2 ? "idle" : t < 3 ? "sit" : "nap";
      else this.catMode = t < 1.6 ? "idle" : act === "groom" && t > 4.5 && t < stay - 2 ? "groom" : "sit";
      if (t > stay) this.send(this.focus ? this.rounds.beside(this.focus) : this.rounds.next(w.at));
    }
    c.look(this.bow.to(bow, dt, this.still), 0, this.onto.to(onto, dt, this.still));
    // Always the speed he is really doing: his paws are planted from it.
    c.update({ x: w.at.x, y: w.at.z, heading: w.at.heading, mode: this.catMode, speed: w.speed / CAT }, this.t, this.still ? 9 : dt, (x, y) => [x, y], 1);
    return true;
  }
  /** Is this point on him, near enough for a finger? */
  private onCat(x: number, y: number): boolean {
    if (!this.cat || this.catHidden || this.still) return false;
    const b = this.el.getBoundingClientRect(), v = new THREE.Vector3(this.walk.at.x, 2, this.walk.at.z), side = v.clone();
    v.project(this.cam);
    side.setX(side.x + 2.3).project(this.cam);
    const px = ((v.x + 1) / 2) * b.width + b.left, py = ((1 - v.y) / 2) * b.height + b.top, near = Math.max(26, (Math.abs(side.x - v.x) / 2) * b.width);
    return Math.hypot(px - x, py - y) < near;
  }

  dispose() {
    this.dead = true;
    this.stop();
    this.ro.disconnect();
    this.off.forEach((f) => f());
    this.cat?.dispose();
    for (const b of BOOTHS) this.machines[b.id].dispose();
    this.trash.forEach((t) => t.dispose());
    this.mats.dispose();
    this.env.dispose();
    this.sun.dispose();
    this.gl.dispose();
  }
}
