import {
  ACESFilmicToneMapping,
  AdditiveBlending,
  Bone,
  BufferGeometry,
  CanvasTexture,
  Color,
  DirectionalLight,
  Euler,
  Float32BufferAttribute,
  FramebufferTexture,
  Group,
  HemisphereLight,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  Points,
  Quaternion,
  SRGBColorSpace,
  Scene,
  ShaderMaterial,
  SkinnedMesh,
  SphereGeometry,
  Vector3,
  WebGLRenderer,
  type Object3D,
  type Texture,
} from "three";
import { readyFirst } from "@ceo/engine/web/readyFirst.ts";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { recolor } from "../../../world/src/agents/bodies/recolor.ts";
import { modelUrl } from "../../../world/src/modelUrl.ts";
import { naniteBody } from "../rotunda/neural.ts";
import { ANIMATED, STYLE_OF, drawStyled } from "./faceStyles.ts";
import type { Persona } from "./persona.ts";
import type { Expression } from "./signal.ts";

/**
 * Skippy on a call (#481), as the Senate has him: his own Lattice model (lib/custom/Skippy.glb) in glass and nanites
 * with the Admiral's face of light, standing in a small web of neurons. A submind on the mic keeps its own face and
 * colour. Loaded only once Talk is tapped (HologramStage.tsx), so none of three.js is in the Desk's first load, and
 * gone with the call.
 *
 * The model has no face rig: a thin cap is fitted over the front of his head once (rig.ts, fitCap), parented to the
 * Head bone, and carries the face from faceStyles.ts, redrawn only when it changes. The picture is painted on the
 * dock's own ground and fades into it, so the stage never shows an edge.
 */

export interface HoloFrame {
  expr: Expression;
  /** Whoever has the mic (#490): its faces, poses and way of moving. */
  persona: Persona;
  /** The call's level, 0 to 1. */
  level: number;
  speaking: boolean;
  /** Holds the flicker and glitch bands still. */
  still: boolean;
  /** The call connecting (#1053, connect.ts): 1 fully garbled, 0 clear. With less motion only a gentle dimming. */
  garble?: number;
}

export interface Holo {
  frame: (dt: number, f: HoloFrame) => void;
  /** Whoever has the mic: its face, its light and its can's band. Null is Skippy himself. */
  setSpeaker: (who: string | null, colour: string | null) => void;
  resize: (w: number, h: number, dpr: number) => void;
  dispose: () => void;
}

/** The nanites' glyphs, the Senate's own set. */
const GLYPHS = [..."ᚠᚢᚦᚨᚱᚲᚷᚹᚺᚾᛁᛃᛇᛈᛉᛊᛏᛒᛖᛗᛚᛜᛞᛟ{}<>/=;∴"];

const MODEL = "lib/custom/Skippy.glb";
export { ARMS, CHILD, fitCap, HEAD, NAVY, PHI, POSES, TH0, TH1, type Aims } from "./rig.ts";
import { ARMS, CHILD, fitCap, HEAD, NAVY, PHI, POSES, TH0, TH1, shaveFace, wipeFace } from "./rig.ts";
/** Skippy's own light: the network's gold. */
export const SKIPPY_HOLO = "#ffcf7a";

const HEAD_TURN: Record<Expression, [number, number, number]> = {
  listening: [0.02, 0, 0.04],
  thinking: [-0.1, 0.2, 0.12],
  smug: [-0.04, -0.12, 0.05],
  laughing: [-0.22, 0, 0.08],
  annoyed: [0.08, -0.05, 0],
};

/** The dock's own ground (skippy.css --skp-ground): the stage is painted on it, so its picture has no edge of its own. */
const GROUND = "vec3(0.0314, 0.0353, 0.0549)";
/** The model is drawn at the Senate's scale, so the nanites (rotunda/neural.ts) come out the size they are there. */
const SCALE = 8.5;

const VERT = "varying vec2 v; void main(){ v = uv; gl_Position = vec4(position.xy, 0., 1.); }";
/** Behind him: the dock's ground with a low pool of light in whoever has the mic, gone well before the edges. */
const BACK = `
uniform vec3 tint; uniform float lift; varying vec2 v;
void main(){
  vec2 d = (v - vec2(0.5, 0.42)) / vec2(0.42, 0.5);
  float pool = exp(-dot(d, d) * 2.6);
  gl_FragColor = vec4(${GROUND} + tint * pool * (0.085 + 0.06 * lift), 1.0);
}`;
/** In front of everything: the picture sinks into the dock's ground at its foot and sides. */
const EDGE = `
varying vec2 v;
void main(){
  float k = smoothstep(0.0, 0.3, v.y) * smoothstep(0.0, 0.1, v.x) * smoothstep(1.0, 0.9, v.x) * smoothstep(1.0, 0.94, v.y);
  gl_FragColor = vec4(${GROUND}, 1.0 - k);
}`;
/** The glitch (#490, #1053), only while there is one: the finished picture torn sideways, its colours split, rows lost. */
const GLITCH = `
uniform sampler2D t; uniform float time, gl, cn; varying vec2 v;
float h(float n){ return fract(sin(n * 91.345) * 43758.5453); }
void main(){
  vec2 p = v;
  float g = max(gl, cn * 0.8);
  float ct = floor(time * 16.0);
  float mid = smoothstep(0.0, 0.12, v.x) * smoothstep(1.0, 0.88, v.x);
  float tearY = fract(time * 0.5);
  p.x += smoothstep(0.05, 0.0, abs(v.y - tearY)) * cn * (h(ct + floor(v.y * 40.0)) - 0.5) * 0.12 * mid;
  float band = floor(v.y * mix(46.0, 20.0, g));
  p.x += step(1.0 - g * 0.5, h(band + ct * 13.1)) * (h(band + 1.7 + ct) - 0.5) * g * 0.16 * mid;
  float sp = g * 0.012 * mid;
  vec3 c = vec3(texture2D(t, p + vec2(sp, 0.0)).r, texture2D(t, p).g, texture2D(t, p - vec2(sp, 0.0)).b);
  float rows = floor(v.y * 34.0);
  float gone = step(1.0 - cn * 0.3, h(rows * 1.31 + ct * 7.7)) + cn * 0.35 * h(ct * 5.1);
  gl_FragColor = vec4(mix(c, ${GROUND}, clamp(gone, 0.0, 0.9)), 1.0);
}`;

/** The web of neurons he stands in, the Senate floor's in small: points and the filaments between them, slowly lit. */
function floorWeb(uni: { time: { value: number }; tint: { value: Color }; pr: { value: number }; lift: { value: number } }): Group {
  let seed = 41;
  const rnd = () => ((seed = (seed * 16807) % 2147483647), (seed - 1) / 2147483646);
  const pts: Vector3[] = [];
  for (let i = 0; i < 420; i++) {
    const a = rnd() * Math.PI * 2;
    const r = 1.1 + Math.pow(rnd(), 0.8) * 5.6;
    pts.push(new Vector3(Math.cos(a) * r, 0.12 * Math.sin(r * 1.7 + a * 3), Math.sin(a) * r));
  }
  const line: number[] = [];
  const phase: number[] = [];
  pts.forEach((p, i) => {
    const near = pts
      .map((q, j) => [j, p.distanceToSquared(q)] as const)
      .filter(([j, d]) => j > i && d < 1.4)
      .sort((x, y) => x[1] - y[1])
      .slice(0, 3);
    for (const [j] of near) {
      const q = pts[j]!;
      line.push(p.x, p.y, p.z, q.x, q.y, q.z);
      const ph = rnd();
      phase.push(ph, ph);
    }
  });
  const material = (dots: boolean) =>
    new ShaderMaterial({
      uniforms: uni,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      vertexShader: `attribute float ph; uniform float time, pr; varying float vA;
        void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); vA = (0.35 + 0.65 * pow(0.5 + 0.5 * sin(time * 0.9 + ph * 40.0), 3.0)) * smoothstep(7.0, 2.0, length(position.xz));
          gl_PointSize = pr * (2.0 + ph * 3.0); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform vec3 tint; uniform float lift; varying float vA;
        void main(){ float a = vA * ${dots ? "exp(-dot(gl_PointCoord - 0.5, gl_PointCoord - 0.5) * 14.0) * 1.6" : "0.6"} * (0.7 + 0.8 * lift); gl_FragColor = vec4(tint * a, a); }`,
    });
  const dots = new BufferGeometry().setFromPoints(pts);
  dots.setAttribute("ph", new Float32BufferAttribute(pts.map(() => rnd()), 1));
  const lines = new BufferGeometry();
  lines.setAttribute("position", new Float32BufferAttribute(line, 3));
  lines.setAttribute("ph", new Float32BufferAttribute(phase, 1));
  const web = new Group();
  web.add(new Points(dots, material(true)), new LineSegments(lines, material(false)));
  return web;
}

/** The nanites' glyphs, 8 to a row (as rotunda/rotundaScene.ts draws them). */
function glyphAtlas(): CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 512;
  const g = c.getContext("2d")!;
  g.fillStyle = "#fff";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.font = `44px "Noto Sans Runic","Geist Mono Variable",monospace`;
  GLYPHS.slice(0, 64).forEach((ch, i) => g.fillText(ch, (i % 8) * 64 + 32, Math.floor(i / 8) * 64 + 34));
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

export async function createHolo(canvas: HTMLCanvasElement): Promise<Holo> {
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  const gltf = await loader.loadAsync(modelUrl(MODEL));

  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: "low-power" });
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1;
  renderer.autoClear = false;

  const scene = new Scene();
  scene.add(new HemisphereLight(0xfff1d8, 0x2a3350, 1.5));
  const key = new DirectionalLight(0xffe6bd, 2.6);
  key.position.set(1.5, 3, 3);
  scene.add(key);
  const rim = new DirectionalLight(0xffcf8a, 2.2);
  rim.position.set(-2.5, 2, -2);
  scene.add(rim);

  const root = new Group();
  scene.add(root);
  const model: Object3D = gltf.scene;
  root.add(model);
  model.updateMatrixWorld(true);
  const bones = new Map<string, Bone>();
  model.traverse((o) => {
    if ((o as Bone).isBone) bones.set(o.name.replace(/^mixamorig:?/, ""), o as Bone);
  });
  const bone = (n: string) => bones.get(n);
  let mesh: SkinnedMesh | null = null;
  model.traverse((o) => {
    if (!mesh && (o as SkinnedMesh).isSkinnedMesh) mesh = o as SkinnedMesh;
  });
  if (!mesh) throw new Error("Skippy's model has no skinned mesh");
  const body: SkinnedMesh = mesh;
  body.frustumCulled = false;
  const ownMat = (body.material as MeshStandardMaterial).clone();
  body.material = ownMat;
  // The face the model came with is taken off his skin: the face of light is the only one he wears.
  const ownMap: Texture | null = ownMat.map ? wipeFace(ownMat.map, body) : null;
  shaveFace(body);
  ownMat.map = ownMap;

  // The face cap, fitted at the bind pose and riding the Head bone from then on.
  const W_SEG = 48;
  const H_SEG = 24;
  const capGeo = new SphereGeometry(HEAD.r, W_SEG, H_SEG, Math.PI / 2 - PHI / 2, PHI, TH0, TH1 - TH0);
  fitCap(capGeo, body, W_SEG, H_SEG, `holo:${modelUrl(MODEL)}`);
  const faceCanvas = document.createElement("canvas");
  faceCanvas.width = 1024;
  faceCanvas.height = 512;
  const faceCtx = faceCanvas.getContext("2d")!;
  const faceTex = new CanvasTexture(faceCanvas);
  faceTex.colorSpace = SRGBColorSpace;
  // The Senate's face (senateActor.ts): light added onto a glass head, over a smoked core that gives it a dark ground.
  const capMat = new MeshBasicMaterial({ map: faceTex, transparent: true, blending: AdditiveBlending, depthWrite: false, toneMapped: false });
  const cap = new Mesh(capGeo, capMat);
  cap.renderOrder = 40;
  cap.position.copy(HEAD.c);
  const smoke = new Mesh(
    new SphereGeometry(HEAD.r * 0.93, 24, 16),
    new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      vertexShader: `varying vec3 vN; varying vec3 vV; void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `varying vec3 vN; varying vec3 vV; void main(){ float f = max(dot(normalize(vN), normalize(vV)), 0.); gl_FragColor = vec4(vec3(.006, .006, .012), min(1., 1.05 * pow(f, .7))); }`,
    }),
  );
  smoke.renderOrder = 39;
  smoke.position.copy(HEAD.c);
  smoke.position.z -= HEAD.r * 0.08;
  const head = bone("Head");
  for (const m of [cap, smoke]) {
    m.updateMatrixWorld(true);
    if (head) head.attach(m);
    else root.add(m);
  }

  // Each pose's bone rotations, worked out once from the bind pose.
  const bind = new Map<string, Quaternion>();
  for (const [name, b] of bones) bind.set(name, b.quaternion.clone());
  const aim = (name: (typeof ARMS)[number], dir: [number, number, number]) => {
    const b = bone(name);
    const c = bone(CHILD[name]);
    if (!b || !c || !b.parent) return;
    model.updateMatrixWorld(true);
    const from = c.getWorldPosition(new Vector3()).sub(b.getWorldPosition(new Vector3())).normalize();
    const q = new Quaternion().setFromUnitVectors(from, new Vector3(...dir).normalize());
    const wq = b.getWorldQuaternion(new Quaternion());
    const pq = b.parent.getWorldQuaternion(new Quaternion()).invert();
    b.quaternion.copy(pq.multiply(q.multiply(wq)));
  };
  const poses = new Map<string, Map<string, Quaternion>>();
  for (const [id, aims] of Object.entries(POSES)) {
    for (const n of ARMS) bone(n)?.quaternion.copy(bind.get(n) ?? new Quaternion());
    for (const n of ARMS) {
      const d = aims[n];
      if (d) aim(n, d);
    }
    poses.set(id, new Map(ARMS.map((n) => [n, bone(n)?.quaternion.clone() ?? new Quaternion()])));
  }
  for (const n of ARMS) {
    const p = poses.get("rest")?.get(n);
    if (p) bone(n)?.quaternion.copy(p);
  }

  // His body in nanites, glass between them (the Senate's own skin, #1343).
  root.scale.setScalar(SCALE);
  const atlas = glyphAtlas();
  const nanites = naniteBody(body, ownMat, null, atlas, scene, 900, false);
  const tint = new Color(SKIPPY_HOLO);
  const uni = { time: { value: 0 }, tint: { value: tint }, pr: { value: 1 }, lift: { value: 0 } };
  const web = floorWeb(uni);
  web.position.y = 0.05 * SCALE;
  scene.add(web);

  const camera = new PerspectiveCamera(23.5, 1, 0.1, 200);
  const full = (fragmentShader: string, uniforms: ShaderMaterial["uniforms"], order: number, transparent: boolean) => {
    const q = new Mesh(new PlaneGeometry(2, 2), new ShaderMaterial({ vertexShader: VERT, fragmentShader, uniforms, transparent, depthTest: false, depthWrite: false }));
    q.frustumCulled = false;
    q.renderOrder = order;
    return q;
  };
  scene.add(full(BACK, uni, -10, false), full(EDGE, {}, 100, true));
  // The glitch reads the picture back off the canvas, and only while there is a glitch to draw.
  let shot = new FramebufferTexture(2, 2);
  const glitchU = { t: { value: shot as Texture }, time: { value: 0 }, gl: { value: 0 }, cn: { value: 0 } };
  const post = new Scene();
  post.add(full(GLITCH, glitchU, 0, false));
  // Built off to the side before he shows, the glitch too (readyFirst.ts).
  const looks = readyFirst(renderer, scene, () => undefined);
  looks.glow(() => renderer.render(post, camera));
  await looks.first(camera);

  let time = 0;
  /** The channel-switch glitch (#490): 1 the moment the colour changes, gone in about half a second. */
  let glitch = 0;
  /** The persona's own clock: time scaled by its tempo. */
  let pt = 0;
  let colourNow: string | null = null;
  let open = 0;
  let drawn = "";
  const headTurn = new Vector3();
  const euler = new Euler();
  const tmpQ = new Quaternion();
  const beat = new Quaternion();
  let light = SKIPPY_HOLO;
  let style: string = STYLE_OF.kernel!;
  let nextBlink = 2;

  const resize = (w: number, h: number, dpr: number) => {
    renderer.setPixelRatio(dpr);
    renderer.setSize(w, h, false);
    uni.pr.value = dpr;
    shot.dispose();
    shot = new FramebufferTexture(Math.floor(w * dpr), Math.floor(h * dpr));
    glitchU.t.value = shot;
    // Framed like a video call: him from the waist up, whatever the stage's shape.
    camera.aspect = w / h;
    camera.position.set(0, 0.5 * SCALE, 2.05 * SCALE);
    camera.lookAt(0, 0.455 * SCALE, 0);
    camera.updateProjectionMatrix();
  };

  return {
    frame: (dt, f) => {
      time += dt;
      glitch = Math.max(0, glitch - dt * 1.8);
      const k = 1 - Math.exp(-dt * 7);
      // The mouth follows his voice, opening fast and closing a touch slower.
      const want = f.speaking ? Math.min(1, Math.max(0, (f.level - 0.03) * 2.6)) : 0;
      open += (want - open) * (want > open ? Math.min(1, dt * 22) : Math.min(1, dt * 12));
      const q = Math.round(open * 5);
      const p = f.persona;
      const m = p.motion;
      const face = p.faces[f.expr];
      if (time > nextBlink + 0.16) nextBlink = time + 2.2 + Math.random() * 3.5;
      const blink = !f.still && time > nextBlink ? 1 : 0;
      const alive = ANIMATED.has(style) && !f.still ? Math.floor(time * 6) : 0;
      const key2 = `${style}:${light}:${face}:${q}:${blink}:${alive}`;
      if (key2 !== drawn) {
        drawStyled(faceCtx, faceCtx, style, face, q / 5, blink, 0, 0, light, time, true);
        faceTex.needsUpdate = true;
        drawn = key2;
      }
      const move = f.still ? 0 : 1;
      // Each persona keeps its own clock, so a slow one is slow in everything and a fast one in everything.
      pt += dt * m.tempo;
      // The Pessimist's sigh: a slow drop of the head and shoulders, then back up.
      const sighT = m.sighEvery ? (time % m.sighEvery) / m.sighEvery : 1;
      const sigh = m.sighEvery && sighT < 0.3 ? Math.sin((sighT / 0.3) * Math.PI) * move : 0;
      // Arms ease toward the pose; while it talks, the hand beats with the voice; busy hands keep working.
      const pose = poses.get(p.poses[f.expr]);
      for (const n of ARMS) {
        const target = pose?.get(n);
        const b = bone(n);
        if (!target || !b) continue;
        tmpQ.copy(target);
        if (n === "RightForeArm" && f.speaking && move) {
          beat.setFromEuler(euler.set(Math.sin(pt * 5.5) * m.beat * (0.3 + open), 0, 0));
          tmpQ.multiply(beat);
        }
        if (m.busy && move && (n === "LeftForeArm" || n === "RightForeArm")) {
          const side = n === "LeftForeArm" ? 0 : Math.PI;
          beat.setFromEuler(euler.set(Math.sin(pt * 7 + side) * 0.22 * m.busy, Math.sin(pt * 3.1 + side) * 0.12 * m.busy, 0));
          tmpQ.multiply(beat);
        }
        if (sigh && (n === "LeftArm" || n === "RightArm")) {
          beat.setFromEuler(euler.set(0, 0, (n === "LeftArm" ? -1 : 1) * 0.08 * sigh));
          tmpQ.multiply(beat);
        }
        b.quaternion.slerp(tmpQ, k);
      }
      // The head: the mood's own tilt and the persona's, a nod with the words, a slow drift, its habits.
      const turn = HEAD_TURN[f.expr];
      const glance = m.glance ? Math.sign(Math.sin(pt * Math.PI * m.glanceRate)) * m.glance * (0.5 + 0.5 * Math.abs(Math.sin(pt * 1.7))) : 0;
      headTurn.lerp(
        new Vector3(
          turn[0] + m.head[0] + sigh * 0.22 + Math.sin(pt * 9) * 0.05 * open * move,
          turn[1] + m.head[1] + (glance + Math.sin(pt * 0.7) * 0.06) * move,
          turn[2] + m.head[2] + Math.sin(pt * 0.5) * 0.03 * move,
        ),
        m.glance ? Math.min(1, k * 2.4) : k,
      );
      const hb = bone("Head");
      const hq = bind.get("Head");
      if (hb && hq) hb.quaternion.copy(hq).multiply(tmpQ.setFromEuler(euler.set(headTurn.x, headTurn.y, headTurn.z)));
      // It floats: a bob at its own pace, a hop on the beat for the excitable, a little more when it laughs.
      root.position.y = move
        ? Math.sin(pt * 1.3) * m.bob - sigh * 0.01 + (f.speaking ? Math.abs(Math.sin(pt * 6)) * m.bounce : Math.abs(Math.sin(pt * 3)) * m.bounce * 0.4) + (face === "laughing" ? Math.abs(Math.sin(time * 9)) * 0.012 : 0)
        : 0;

      root.position.y *= SCALE;
      uni.time.value = f.still ? 0 : time;
      uni.lift.value = open;
      nanites.step(f.still ? 0 : time);
      renderer.clear();
      renderer.render(scene, camera);
      const garble = f.garble ?? 0;
      if (!f.still && (glitch > 0 || garble > 0)) {
        glitchU.time.value = time;
        glitchU.gl.value = glitch * glitch;
        glitchU.cn.value = garble;
        renderer.copyFramebufferToTexture(shot);
        renderer.render(post, camera);
      }
    },
    setSpeaker: (who, colour) => {
      if (colour !== colourNow) glitch = 1;
      colourNow = colour;
      style = STYLE_OF[who ?? "kernel"] ?? STYLE_OF.kernel!;
      light = `#${new Color(colour ?? SKIPPY_HOLO).lerp(new Color("#fff4dc"), 0.15).getHexString()}`;
      tint.set(colour ?? SKIPPY_HOLO);
      nanites.tint(colour);
      if (!ownMap) return;
      ownMat.map = colour ? recolor("skippy-holo", ownMap, [{ band: NAVY, color: colour }]) : ownMap;
      ownMat.needsUpdate = true;
    },
    resize,
    dispose: () => {
      for (const from of [scene, post])
        from.traverse((o) => {
          const m = o as Mesh;
          m.geometry?.dispose();
          for (const mat of [m.material].flat()) mat?.dispose();
        });
      for (const t of [faceTex, atlas, shot]) t.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
