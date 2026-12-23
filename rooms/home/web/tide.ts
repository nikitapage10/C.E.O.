import { canvasDpr } from "@ceo/engine/web/phone.ts";
import { isLite, liteStep } from "@ceo/engine/web/lite.ts";

/**
 * The day as a sea of light (#1360, Nikita's pick of ten: "Tide"): a field of points where each plan is a swell coming
 * toward him, a thin wall of light stands where he is in the day, and a current runs from it to what's next. What is
 * behind him keeps its shape and nearly all its light: darkened, the sea looked shifted, not later.
 *
 * One small program on the graphics chip, 21,000 points in one draw, no library. It stops when it is off screen or
 * the tab is hidden, holds still for reduced motion and the light version, and steps its own sharpness down on a
 * machine that can't keep up.
 */

/** The most swells it draws. */
export const SWELLS = 7;
const COLS = 330, ROWS = 64;

export interface TideDay {
  /** Where the present stands and where what's next stands, 0 to 1 across the canvas. */
  now: number;
  next: number;
  swells: Array<{ x: number; size: number; color: string }>;
}

const HEAD = `precision highp float;
uniform vec2 R;uniform float T,N,W;uniform vec2 E[${SWELLS}];uniform vec3 C[${SWELLS}],M;
const vec3 GOLD=vec3(.91,.75,.48),CREAM=vec3(1.,.94,.82);`;

const VERTEX = `attribute vec2 a;${HEAD}
varying vec4 c;
vec4 swell(float x,float s){vec3 k=vec3(0.);float q=0.;for(int i=0;i<${SWELLS};i++){float d=(x-E[i].x)/s,w=E[i].y*exp(-d*d);k+=C[i]*w;q+=w;}return vec4(mix(GOLD,k/max(q,.001),clamp(q*1.3,0.,1.)),q);}
float ends(float x){return smoothstep(0.,.07,x)*smoothstep(1.,.93,x);}
void main(){
 float z=a.y,X=.5+(a.x-.5)*mix(1.,1.7,1.-z),Q=M.z;vec4 e=swell(X,.06);
 float ridge=exp(-pow((z-.52)/.27,2.)),ahead=mix(.8,1.,smoothstep(N-.03,N+.02,X)),dn=X-Q,nx=exp(-pow(dn/.07,2.)),dm=X-M.x;
 float h=e.a*.29*ridge*(1.+.07*sin(T*.9)*nx)+(.026*sin(X*19.+T*.55+z*8.)+.016*sin(X*37.-T*.42+z*15.)+.018*sin(z*26.-T*.8));
 h+=.013*sin(length(vec2(dn*2.6,(z-.52)*.7))*46.-T*2.1)*exp(-abs(dn)*9.)*ahead;
 h+=M.y*.05*exp(-pow(dm/.17,2.))*cos(dm*17.-T*1.1+z*2.2)*(.35+.65*ridge)+.05*exp(-pow((X-W)/.09,2.))*ridge;
 float y=.17+.33*pow(z,.75)+h*mix(1.,.62,z);
 gl_Position=vec4(X*2.-1.,y*2.-1.,0.,1.);
 float hi=clamp(h*3.2,0.,1.),glade=exp(-pow((X-N)/.028,2.))*.6,core=exp(-pow((X-N)/.005,2.));
 float lane=smoothstep(N,N+.012,X)*smoothstep(Q+.01,Q-.02,X)*exp(-pow((z-.46-.05*sin((X-N)*16.+T*.5))/.085,2.)),run=pow(.5+.5*sin((X-N)*95.-T*2.6+z*5.),5.);
 float f=lane*(.4+1.1*run);
 gl_PointSize=(1.8+1.9*(1.-z)+1.6*hi+1.7*f+1.8*core+nx*ridge*.8)*R.y/400.;
 vec3 q=mix(e.rgb,CREAM,hi*.3);
 q=mix(q,mix(CREAM,e.rgb,clamp((X-N)/max(Q-N,.01),0.,1.)*.75),min(1.,f));
 q=mix(q,CREAM,min(1.,glade+core));
 c=vec4(q,((.32+1.05*hi+.35*nx*ridge)*ahead+.75*f+.8*glade+.6*core)*(1.-.4*z)*smoothstep(0.,.1,z)*smoothstep(1.,.88,z)*ends(X));
}`;

const FRAGMENT = `precision highp float;varying vec4 c;
void main(){float d=length(gl_PointCoord-.5)*2.,a=smoothstep(1.,.15,d)*c.a;gl_FragColor=vec4(c.rgb*a,a*max(c.r,max(c.g,c.b)));}`;

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);

export interface Tide {
  set: (day: TideDay) => void;
  /** A swell runs through from now: something was just done. */
  pulse: () => void;
  /** The pointer over the sea, 0 to 1 across, or null once it leaves. */
  point: (x: number | null) => void;
  stop: () => void;
}

/** Starts it on `canvas`, or null where the browser has no WebGL: the time line under it says everything it does. */
export function startTide(canvas: HTMLCanvasElement, first: TideDay): Tide | null {
  const gl = canvas.getContext("webgl", { alpha: true, antialias: false, premultipliedAlpha: true, powerPreference: "low-power" });
  if (!gl) return null;
  const program = gl.createProgram();
  for (const [kind, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
    const s = gl.createShader(kind);
    if (!s) return null;
    gl.shaderSource(s, source);
    gl.compileShader(s);
    gl.attachShader(program, s);
  }
  gl.bindAttribLocation(program, 0, "a");
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);
  const at = Object.fromEntries(["R", "T", "N", "W", "E", "C", "M"].map((n) => [n, gl.getUniformLocation(program, n)]));

  const points = new Float32Array(COLS * ROWS * 2);
  for (let y = 0, i = 0; y < ROWS; y++)
    for (let x = 0; x < COLS; x++) {
      points[i++] = (x + (y % 2) * 0.5) / COLS;
      points[i++] = 1 - y / ROWS;
    }
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, points, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_COLOR);
  gl.clearColor(0, 0, 0, 0);

  const E = new Float32Array(SWELLS * 2), toE = new Float32Array(SWELLS * 2);
  const C = new Float32Array(SWELLS * 3), toC = new Float32Array(SWELLS * 3);
  let now = first.now, next = first.next, day = first;
  let wave = 2, over: number | null = null, mx = 0.5, mo = 0, last = 0.5, haste = 0;
  let level = 0, frames = 0, spent = 0, warm = 0;
  let seen = false, raf = 0, prev = 0, t = 0, dirty = true;
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)");

  const aim = (d: TideDay) => {
    day = d;
    toE.fill(0);
    toC.fill(0.8);
    d.swells.slice(0, SWELLS).forEach((s, i) => {
      toE[i * 2] = s.x;
      toE[i * 2 + 1] = s.size;
      toC.set(rgb(s.color), i * 3);
    });
    // One that is gone sinks where it stood.
    for (let i = d.swells.length; i < SWELLS; i++) toE[i * 2] = E[i * 2]!;
    dirty = true;
  };
  const settle = () => {
    E.set(toE);
    C.set(toC);
    now = day.now;
    next = day.next;
  };
  const size = () => {
    const d = canvasDpr([1.5, 1, 0.7][level]);
    const w = Math.max(1, Math.round(canvas.clientWidth * d)), h = Math.max(1, Math.round(canvas.clientHeight * d));
    if (canvas.width === w && canvas.height === h) return;
    canvas.width = w;
    canvas.height = h;
    dirty = true;
  };
  const paint = () => {
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform2f(at.R!, canvas.width, canvas.height);
    gl.uniform1f(at.T!, t);
    gl.uniform1f(at.N!, now);
    gl.uniform1f(at.W!, wave > 1.3 ? 9 : now + wave);
    gl.uniform2fv(at.E!, E);
    gl.uniform3fv(at.C!, C);
    gl.uniform3f(at.M!, mx, mo, next);
    gl.drawArrays(gl.POINTS, 0, COLS * ROWS);
    dirty = false;
  };
  const frame = (ms: number) => {
    raf = requestAnimationFrame(frame);
    if (calm.matches || isLite()) {
      if (!dirty || ms - prev < liteStep()) return;
      prev = ms;
      settle();
      return paint();
    }
    const real = prev ? (ms - prev) / 1000 : 0.016;
    // A fast screen gets no more than about 80 frames a second: the sea is slow.
    if (real < 0.012) return;
    prev = ms;
    const dt = Math.min(0.08, real);
    t += dt;
    warm += dt;
    // Slower than about 42 frames a second over 50 frames: draw it a little softer.
    if (warm > 1.5 && level < 2 && real < 0.25) {
      spent += real;
      if (++frames >= 50) {
        if (spent / frames > 0.0235) {
          level++;
          size();
        }
        frames = spent = 0;
        warm = 1;
      }
    }
    const ease = 1 - Math.exp(-dt * 3.2);
    for (let i = 0; i < E.length; i++) E[i]! += (toE[i]! - E[i]!) * ease;
    for (let i = 0; i < C.length; i++) C[i]! += (toC[i]! - C[i]!) * ease;
    now += (day.now - now) * ease;
    next += (day.next - next) * ease;
    // The water follows the pointer late and softly, and more the faster it goes.
    const to = over ?? last;
    haste = Math.max(haste * Math.exp(-dt * 0.9), Math.min(1, (Math.abs(to - last) / dt) * 1.6));
    last = to;
    if (mo < 0.02) mx = to;
    mx += (to - mx) * (1 - Math.exp(-dt * 2.4));
    mo += ((over === null ? 0 : 0.3 + 0.7 * haste) - mo) * (1 - Math.exp(-dt * 1.8));
    wave += dt * 0.75;
    paint();
  };
  const run = () => {
    cancelAnimationFrame(raf);
    prev = 0;
    if (seen && document.visibilityState === "visible") raf = requestAnimationFrame(frame);
  };
  const io = new IntersectionObserver((es) => {
    seen = es.at(-1)!.isIntersecting;
    dirty = true;
    run();
  });
  const ro = new ResizeObserver(size);
  const lost = (e: Event) => {
    e.preventDefault();
    cancelAnimationFrame(raf);
  };
  aim(first);
  settle();
  size();
  io.observe(canvas);
  ro.observe(canvas);
  document.addEventListener("visibilitychange", run);
  canvas.addEventListener("webglcontextlost", lost);
  return {
    set: aim,
    pulse: () => void (wave = 0),
    point: (x) => void (over = x),
    stop: () => {
      cancelAnimationFrame(raf);
      io.disconnect();
      ro.disconnect();
      document.removeEventListener("visibilitychange", run);
      canvas.removeEventListener("webglcontextlost", lost);
      // Given back once the canvas has left the page (a dev build starts everything twice on the same one).
      setTimeout(() => !canvas.isConnected && gl.getExtension("WEBGL_lose_context")?.loseContext());
    },
  };
}
