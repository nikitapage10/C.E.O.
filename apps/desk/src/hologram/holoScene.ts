import {
  AmbientLight,
  Bone,
  CanvasTexture,
  Color,
  DirectionalLight,
  Euler,
  Group,
  HemisphereLight,
  Mesh,
  MeshStandardMaterial,
  OrthographicCamera,
  PerspectiveCamera,
  PlaneGeometry,
  Quaternion,
  SRGBColorSpace,
  Scene,
  ShaderMaterial,
  SkinnedMesh,
  SphereGeometry,
  Vector2,
  Vector3,
  WebGLRenderTarget,
  WebGLRenderer,
  type Object3D,
  type Texture,
} from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { recolor } from "../../../world/src/agents/bodies/recolor.ts";
import { modelUrl } from "../../../world/src/modelUrl.ts";
import { FACE_H, FACE_W, drawFace } from "./face.ts";
import type { Persona } from "./persona.ts";
import type { Expression } from "./signal.ts";

/**
 * Skippy as a hologram (#481): his own Lattice model (the admiral can, lib/custom/Skippy.glb), posed per expression,
 * with a face that moves, drawn through a hologram pass (cyan, scanlines, a soft edge glow, the odd glitch band).
 * Loaded only once Talk is tapped (HologramStage.tsx), so none of three.js is in the Desk's first load.
 *
 * The model has no face rig: his eyes and mouth are painted into the texture and the head carries only a Head bone.
 * So a thin cap is fitted over the front of his head once, by casting from the head's centre onto the real surface
 * (smoothed so the modelled brow ridges don't print through), and parented to the Head bone; it carries the face from
 * face.ts on a canvas, redrawn when his expression or his mouth changes.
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
  /** The hologram's colour and the can's navy: Skippy's own (null) or a submind's. */
  setColour: (colour: string | null) => void;
  resize: (w: number, h: number, dpr: number) => void;
  dispose: () => void;
}

const MODEL = "lib/custom/Skippy.glb";
export { ARMS, CHILD, fitCap, HEAD, NAVY, PHI, POSES, TH0, TH1, type Aims } from "./rig.ts";
import { ARMS, CHILD, fitCap, HEAD, NAVY, PHI, POSES, TH0, TH1 } from "./rig.ts";
/** Skippy's own hologram cyan. */
export const SKIPPY_HOLO = "#ffcf7a"; // concept: gold light, the network's, not a sci-fi cyan

const HEAD_TURN: Record<Expression, [number, number, number]> = {
  listening: [0.02, 0, 0.04],
  thinking: [-0.1, 0.2, 0.12],
  smug: [-0.04, -0.12, 0.05],
  laughing: [-0.22, 0, 0.08],
  annoyed: [0.08, -0.05, 0],
};

const VERT = "varying vec2 v; void main(){ v = uv; gl_Position = vec4(position.xy, 0., 1.); }";
const FRAG = `
uniform sampler2D t; uniform vec2 res; uniform float time; uniform float still; uniform vec3 tint; uniform float gl; uniform float cn; varying vec2 v;
float h(float n){ return fract(sin(n * 91.345) * 43758.5453); }
float h2(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
vec4 S(vec2 p){ return texture2D(t, p); }
void main(){
  vec2 p = v;
  float y = p.y * res.y;
  // Connecting (#1053): cn garbles him on top of the switch glitch, a jitter, a tear rolling up and rows dropping out.
  float cg = cn * (1.0 - still);
  float ct = floor(time * 18.0);
  p.y += (h(ct * 3.7) - 0.5) * 0.03 * cg * step(0.6, h(ct + 0.3));
  float tearY = fract(time * 0.55 + h(floor(time * 0.55)) * 0.5);
  float tear = smoothstep(0.05, 0.0, abs(v.y - tearY)) * cg;
  p.x += tear * (h(ct + v.y * 40.0) - 0.5) * 0.22;
  float g = max(gl, cg * 0.85) * (1.0 - still);
  float tick = floor(time * mix(7.0, 34.0, g)) * (1.0 - still);
  float band = floor(p.y * mix(60.0, 22.0, g));
  p.x += step(0.965 - g * 0.6, h(band + tick * 13.1)) * (h(band + 1.7 + tick) - 0.5) * (0.04 + g * 0.3) * (1.0 - still);
  vec4 c = S(p);
  float sp = 0.002 + g * 0.024;
  c.r = S(p + vec2(sp, 0.0)).r; c.b = S(p - vec2(sp, 0.0)).b;
  float a = c.a, glow = 0.0, ring = 0.0;
  for (int i = 0; i < 12; i++) {
    float an = float(i) * 0.5236; vec2 o = vec2(cos(an), sin(an));
    glow += S(p + o * 0.012).a + S(p + o * 0.026).a * 0.6;
    ring += S(p + o * 0.004).a;
  }
  glow /= 19.2; ring = clamp(1.0 - ring / 12.0, 0.0, 1.0) * a;
  float l = dot(c.rgb, vec3(0.3, 0.55, 0.15));
  vec3 bright = mix(tint, vec3(1.0), 0.6), dark = tint * 0.42;
  vec3 col = mix(dark, bright, pow(clamp(l * 1.35, 0.0, 1.0), 0.65)) * 1.3;
  col = mix(col, c.rgb * mix(vec3(1.0), tint, 0.5), 0.12);
  float sl = 0.72 + 0.28 * sin((y + time * 40.0 * (1.0 - still)) * 1.15);
  col *= sl;
  col += bright * ring * 1.1;
  col += (h2(p * res + time) - 0.5) * (0.1 + g * 0.5);
  col *= 1.0 + g * 0.7;
  float flick = 1.0 - (1.0 - still) * (0.08 + g * 0.5) * step(0.9 - g * 0.5, h(floor(time * 12.0 + g * 40.0)));
  float alpha = a * 0.8 * (0.82 + 0.18 * sl) * flick;
  alpha *= mix(0.25, 1.0, smoothstep(0.06, 0.3, v.y));
  float rows = floor(v.y * mix(14.0, 40.0, h(ct * 0.13)));
  alpha *= 1.0 - step(1.0 - cg * 0.42, h(rows * 1.31 + ct * 7.7));
  alpha *= mix(1.0, 0.45 + 0.55 * h(ct * 5.1 + 2.0), cg);
  alpha *= 1.0 - cn * still * 0.55;
  float ga = glow * (1.0 - a) * 0.7;
  vec3 outc = (col * alpha + mix(tint, vec3(1.0), 0.2) * ga) / max(alpha + ga, 1e-4);
  gl_FragColor = vec4(outc, clamp(alpha + ga, 0.0, 1.0));
}`;


export async function createHolo(canvas: HTMLCanvasElement): Promise<Holo> {
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  const gltf = await loader.loadAsync(modelUrl(MODEL));

  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, premultipliedAlpha: false, powerPreference: "low-power" });
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.setClearColor(0x000000, 0);
  const rt = new WebGLRenderTarget(2, 2, { samples: 4, colorSpace: SRGBColorSpace });

  const scene = new Scene();
  scene.add(new HemisphereLight(0xffffff, 0x445066, 2.2));
  scene.add(new AmbientLight(0xffffff, 0.2));
  const key = new DirectionalLight(0xffffff, 2.4);
  key.position.set(1.2, 2, 3);
  scene.add(key);
  const rim = new DirectionalLight(0xbfe6ff, 1.5);
  rim.position.set(-2, 1, -2);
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
  const ownMap: Texture | null = ownMat.map;

  // The face cap, fitted at the bind pose and riding the Head bone from then on.
  const W_SEG = 48;
  const H_SEG = 24;
  const capGeo = new SphereGeometry(HEAD.r, W_SEG, H_SEG, Math.PI / 2 - PHI / 2, PHI, TH0, TH1 - TH0);
  fitCap(capGeo, body, W_SEG, H_SEG, `holo:${modelUrl(MODEL)}`);
  const faceCanvas = document.createElement("canvas");
  faceCanvas.width = FACE_W;
  faceCanvas.height = FACE_H;
  const faceCtx = faceCanvas.getContext("2d")!;
  const faceTex = new CanvasTexture(faceCanvas);
  faceTex.colorSpace = SRGBColorSpace;
  const capMat = new MeshStandardMaterial({ map: faceTex, transparent: true, roughness: 0.35, metalness: 0, depthWrite: false });
  const cap = new Mesh(capGeo, capMat);
  cap.renderOrder = 2;
  cap.position.copy(HEAD.c);
  cap.updateMatrixWorld(true);
  const head = bone("Head");
  if (head) head.attach(cap);
  else root.add(cap);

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

  const camera = new PerspectiveCamera(26, 1, 0.01, 50);
  const quadMat = new ShaderMaterial({
    transparent: true,
    uniforms: { t: { value: rt.texture }, res: { value: new Vector2(2, 2) }, time: { value: 0 }, still: { value: 0 }, tint: { value: new Color(SKIPPY_HOLO) }, gl: { value: 0 }, cn: { value: 0 } },
    vertexShader: VERT,
    fragmentShader: FRAG,
  });
  const quad = new Mesh(new PlaneGeometry(2, 2), quadMat);
  const post = new Scene();
  post.add(quad);
  const postCam = new OrthographicCamera(-1, 1, 1, -1, 0, 1);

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

  const resize = (w: number, h: number, dpr: number) => {
    renderer.setPixelRatio(dpr);
    renderer.setSize(w, h, false);
    rt.setSize(Math.round(w * dpr), Math.round(h * dpr));
    (quadMat.uniforms.res!.value as Vector2).set(w * dpr, h * dpr);
    camera.aspect = w / h;
    // Keep his whole height in frame whatever the aspect: the can is about 0.8 tall with the hat.
    const look = new Vector3(0, 0.42, 0);
    const dist = 2.05;
    camera.fov = 26;
    camera.position.set(0, look.y + 0.06, dist);
    camera.lookAt(look);
    camera.updateProjectionMatrix();
  };

  return {
    frame: (dt, f) => {
      time += dt;
      glitch = Math.max(0, glitch - dt * 1.8);
      quadMat.uniforms.gl!.value = glitch * glitch;
      const k = 1 - Math.exp(-dt * 7);
      // The mouth follows his voice, opening fast and closing a touch slower.
      const want = f.speaking ? Math.min(1, Math.max(0, (f.level - 0.03) * 2.6)) : 0;
      open += (want - open) * (want > open ? Math.min(1, dt * 22) : Math.min(1, dt * 12));
      const q = Math.round(open * 8);
      const p = f.persona;
      const m = p.motion;
      const face = p.faces[f.expr];
      const key2 = `${face}:${q}`;
      if (key2 !== drawn) {
        drawFace(faceCtx, face, q / 8);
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

      renderer.setRenderTarget(rt);
      renderer.clear();
      renderer.render(scene, camera);
      renderer.setRenderTarget(null);
      quadMat.uniforms.time!.value = time;
      quadMat.uniforms.still!.value = f.still ? 1 : 0;
      quadMat.uniforms.cn!.value = f.garble ?? 0;
      renderer.clear();
      renderer.render(post, postCam);
    },
    setColour: (colour) => {
      if (colour !== colourNow) glitch = 1;
      colourNow = colour;
      (quadMat.uniforms.tint!.value as Color).set(colour ? new Color(colour).lerp(new Color(SKIPPY_HOLO), 0.08) : new Color(SKIPPY_HOLO));
      if (!ownMap) return;
      ownMat.map = colour ? recolor("skippy-holo", ownMap, [{ band: NAVY, color: colour }]) : ownMap;
      ownMat.needsUpdate = true;
    },
    resize,
    dispose: () => {
      renderer.dispose();
      rt.dispose();
      faceTex.dispose();
      capGeo.dispose();
      capMat.dispose();
      quadMat.dispose();
      ownMat.dispose();
      model.traverse((o) => {
        const m = o as Mesh;
        if (m.isMesh) m.geometry.dispose();
      });
      renderer.forceContextLoss();
    },
  };
}
