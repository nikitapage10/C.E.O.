import { KOI, Pond } from "./koi.ts";
import { HEAD, TOOLS, TOUCHES, type TableScene } from "./scenes.ts";

/**
 * The picture on the island (#1367), drawn with plain WebGL and nothing else, so a full-screen scene is up as soon as
 * the page is. One canvas, one scene at a time; a new one opens from the middle as when the projector comes on. The
 * full-screen page (page.ts) lays it through the fit; the Island page lays it on the 3D island.
 */

export interface TableOpts {
  /** How many times longer than deep the picture is, and how much of its depth an inch is. */
  aspect: number;
  inch: number;
  /** Reduced motion: one still picture, moving only while a touch plays out. */
  still?: boolean;
}

const VERT = `attribute vec2 at; varying vec2 vUv; void main(){ vUv = at * .5 + .5; gl_Position = vec4(at, 0., 1.); }`;

const LAY = `
varying vec2 vUv; uniform mat3 fit; uniform float open, card;
void main(){
  vec3 h = fit * vec3(vUv.x, 1. - vUv.y, 1.); vec2 u = h.xy / h.z;
  vec2 rim = min(u, 1. - u);
  if (rim.x < 0. || rim.y < 0.) { gl_FragColor = vec4(0., 0., 0., 1.); return; }
  vec2 p = vec2(u.x * A, u.y); vec3 c = scene(p) * smoothstep(0., .008, min(rim.x * A, rim.y));
  if (open < 1.) {
    float front = open * (A * .5 + .75) - length((p - vec2(A * .5, .5)) * vec2(1., 1.25)) + .06 * (vn(p * 6.) - .5);
    c = c * smoothstep(0., .3, front) + vec3(.62, .7, .8) * exp(-front * front * 700.) * (1. - open);
  }
  // The card for the fit: its edge, a foot between lines, and a circle that must look round.
  if (card > 0.) {
    vec2 q = abs(fract((p - vec2(A * .5, .5)) / (inch * 12.) + .5) - .5) * inch * 12.; float r = abs(length(p - vec2(A * .5, .5)) - inch * 12.);
    float v = .75 * smoothstep(.003, .001, min(q.x, q.y)) + smoothstep(.004, .0015, r) + smoothstep(.007, .005, min(rim.x * A, rim.y));
    c = mix(c, c * .25 + vec3(min(1., v)), card);
  }
  // A little noise under what the eye can see, so dark skies and water don't band.
  c = c / (1. + .32 * max(c - .6, 0.)) + (hash(gl_FragCoord.xy + fract(t) * 61.) - .5) / 255.;
  gl_FragColor = vec4(pow(max(c, 0.), vec3(.82)), 1.);
}`;

const COATS = [[0.93, 0.27, 0.07], [0.9, 0.19, 0.06], [0.98, 0.55, 0.1], [0.07, 0.07, 0.09], [0.95, 0.32, 0.08], [0.88, 0.16, 0.05], [1, 0.62, 0.16], [0.94, 0.25, 0.07], [0.06, 0.065, 0.09]] as const;

interface Ready {
  scene: TableScene;
  program: WebGLProgram;
  at: Map<string, WebGLUniformLocation | null>;
  map: WebGLTexture | null;
}

export class Table {
  private readonly gl: WebGLRenderingContext;
  private readonly quad: WebGLBuffer;
  private readonly made = new Map<string, Ready>();
  private now: Ready | null = null;
  private next: TableScene | null = null;
  private readonly touches = new Float32Array(TOUCHES * 4).fill(99);
  private turn = 0;
  private pond: Pond;
  private readonly fish = new Float32Array(KOI * 4);
  private readonly coats = new Float32Array(KOI * 4);
  private open = 0;
  private t = 20;
  fit: readonly number[] = [1, 0, 0, 0, -1, 0, 0, 1, 1];
  /** The fit's test card, over the scene. */
  card = false;

  constructor(readonly canvas: HTMLCanvasElement | OffscreenCanvas, private readonly opts: TableOpts) {
    const how = { alpha: false, antialias: false, depth: false, powerPreference: "high-performance" } as const;
    const gl = (canvas.getContext("webgl", how) ?? null) as WebGLRenderingContext | null;
    if (!gl) throw new Error("no WebGL");
    this.gl = gl;
    this.quad = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    for (let i = 3; i < this.touches.length; i += 4) this.touches[i] = 0;
    this.pond = new Pond(opts.aspect);
    for (let i = 0; i < 200; i++) this.pond.step(1 / 20, i / 20);
    this.pond.koi.forEach((k, i) => this.coats.set([...COATS[i % COATS.length]!, k.long], i * 4));
  }

  private program(frag: string): WebGLProgram {
    const { gl } = this, p = gl.createProgram()!;
    for (const [type, text] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, HEAD + frag]] as const) {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, text);
      gl.compileShader(s);
      gl.attachShader(p, s);
      gl.deleteShader(s);
    }
    gl.bindAttribLocation(p, 0, "at");
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) {
      const why = (gl.getAttachedShaders(p) ?? []).map((s) => gl.getShaderInfoLog(s)).join(" ") || gl.getProgramInfoLog(p);
      throw new Error(`the island's picture didn't build: ${why}`);
    }
    return p;
  }

  /** The part of a scene that never changes, painted once. */
  private paint(frag: string): WebGLTexture {
    const { gl } = this, { aspect, inch } = this.opts, tall = 1024, wide = Math.round(tall * aspect), p = this.program(frag);
    const map = gl.createTexture()!, frame = gl.createFramebuffer();
    gl.bindTexture(gl.TEXTURE_2D, map);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, wide, tall, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR);
    gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, map, 0);
    gl.viewport(0, 0, wide, tall);
    gl.useProgram(p);
    for (const name of ["A", "aspect"]) gl.uniform1f(gl.getUniformLocation(p, name), aspect);
    gl.uniform1f(gl.getUniformLocation(p, "inch"), inch);
    gl.uniform2f(gl.getUniformLocation(p, "px"), 1 / wide, 1 / tall);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteFramebuffer(frame);
    gl.deleteProgram(p);
    return map;
  }

  private ready(scene: TableScene): Ready {
    const had = this.made.get(scene.key);
    if (had) return had;
    const map = scene.paint ? this.paint(scene.paint) : null, program = this.program(TOOLS + scene.draw + LAY);
    const at = new Map(["A", "inch", "t", "clock", "map", "touch", "koi", "coat", "fit", "open", "card"].map((n) => [n, this.gl.getUniformLocation(program, n)]));
    const made = { scene, program, at, map };
    this.made.set(scene.key, made);
    return made;
  }

  get showing(): string | null {
    return (this.next ?? this.now?.scene)?.key ?? null;
  }

  /** Puts a scene on: the one before it closes to the middle first. */
  show(scene: TableScene) {
    if (!this.now || this.opts.still) {
      this.now = this.ready(scene);
      this.next = null;
      this.open = this.opts.still ? 1 : 0;
    } else if (scene !== this.now.scene || this.next) this.next = scene;
  }

  /** A finger on the island, in picture depths from its near left corner. */
  touch(x: number, y: number, force = 1) {
    this.touches.set([x, y, 0, force], this.turn * 4);
    this.turn = (this.turn + 1) % TOUCHES;
    if (this.now?.scene.koi) this.pond.touch(x, y);
  }

  /** Whether a still table has anything left to play out. */
  get busy() {
    for (let i = 0; i < TOUCHES; i++) if (this.touches[i * 4 + 3]! > 0 && this.touches[i * 4 + 2]! < 6) return true;
    return this.open < 1 || !!this.next;
  }

  /** One frame, `dt` seconds after the last, over the whole canvas. */
  frame(dt: number, at = new Date()) {
    const { gl, opts, touches } = this;
    if (gl.isContextLost()) return;
    if (this.next) {
      this.open -= dt / 0.55;
      if (this.open <= 0) {
        this.now = this.ready(this.next);
        this.next = null;
        this.open = 0;
      }
    } else if (this.open < 1) this.open = Math.min(1, this.open + dt / 1.9);
    const { now } = this;
    if (!now) return;
    this.t += dt;
    for (let i = 2; i < touches.length; i += 4) touches[i]! += dt;
    if (now.scene.koi) {
      this.pond.step(dt, this.t);
      this.pond.koi.forEach((k, i) => this.fish.set([k.x, k.y, k.a, k.beat], i * 4));
    }
    gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
    gl.useProgram(now.program);
    const u = (n: string) => now.at.get(n) ?? null;
    gl.uniform1f(u("A"), opts.aspect);
    gl.uniform1f(u("inch"), opts.inch);
    gl.uniform1f(u("t"), this.t);
    gl.uniform1f(u("clock"), at.getHours() * 3600 + at.getMinutes() * 60 + at.getSeconds() + at.getMilliseconds() / 1000);
    gl.uniform1f(u("open"), 1 - (1 - Math.max(0, this.open)) ** 2);
    gl.uniform1f(u("card"), this.card ? 1 : 0);
    gl.uniformMatrix3fv(u("fit"), false, this.fit as number[]);
    gl.uniform4fv(u("touch"), touches);
    if (now.scene.koi) {
      gl.uniform4fv(u("koi"), this.fish);
      gl.uniform4fv(u("coat"), this.coats);
    }
    if (now.map) {
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, now.map);
      gl.uniform1i(u("map"), 0);
    }
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  dispose() {
    const { gl } = this;
    for (const m of this.made.values()) {
      gl.deleteProgram(m.program);
      gl.deleteTexture(m.map);
    }
    this.made.clear();
    this.now = null;
    gl.deleteBuffer(this.quad);
    gl.getExtension("WEBGL_lose_context")?.loseContext();
  }
}
