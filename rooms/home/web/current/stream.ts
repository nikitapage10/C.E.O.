import { canvasDpr } from "@ceo/engine/web/phone.ts";
import { asksStill, isLite } from "@ceo/engine/web/lite.ts";
import { liftAt, POINTS, type Lift, type Shape } from "./shape.ts";

/**
 * The light of the current (#1360). Thousands of fine threads are laid down over a short while, a few hundred a frame, into one
 * picture that keeps far more light than a screen can show; from then on a frame only bends and lights that picture,
 * so it moves like silk and costs a slow machine next to nothing. A changed day is laid down beside the old one, which
 * then gives way to it. In the light version it moves less often; it holds still for reduced
 * motion and on a machine that draws in software, and stops when it is out of sight.
 */

const BATCH = 160, SEG = 200;

const NOISE = `
float h1(vec3 p){p=fract(p*vec3(.1031,.1030,.0973));p+=dot(p,p.yzx+33.33);return fract((p.x+p.y)*p.z)*2.-1.;}
float ns(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(mix(h1(i),h1(i+vec3(1,0,0)),f.x),mix(h1(i+vec3(0,1,0)),h1(i+vec3(1,1,0)),f.x),f.y),mix(mix(h1(i+vec3(0,0,1)),h1(i+vec3(1,0,1)),f.x),mix(h1(i+vec3(0,1,1)),h1(i+vec3(1,1,1)),f.x),f.y),f.z);}`;

/** One thread: it winds round the current in one of seven folds, and is soft where it is far from the eye. */
const THREAD_V = `#version 300 es
precision highp float;precision highp sampler2D;
uniform sampler2D P;uniform vec4 X;uniform vec2 R;uniform float F,S,N,L,V;
out float e;out vec3 c;
float r(float k){vec2 p=fract(vec2(F+float(gl_InstanceID),k)*vec2(.1031,.1130)+vec2(.137,.291));p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x*7.31+p.y);}
${NOISE}
vec3 run(float x){float t=clamp((x-X.x)/(X.y-X.x),0.,1.)*${(POINTS - 1).toFixed(1)};float i=min(floor(t),${(POINTS - 2).toFixed(1)});return mix(texelFetch(P,ivec2(int(i),0),0).xyz,texelFetch(P,ivec2(int(i)+1,0),0).xyz,t-i);}
float ph,rr,lum,stray,sheet,a0,a1,far;
vec4 at(float q){float x=mix(X.x,X.y,q);vec3 o=run(x);float al=q*N,w=o.y;
 float tw=ph+al*1.7+1.1*ns(vec3(al*.8,rr*1.5,sheet*.7));float d=rr*stray*w*(1.+.35*ns(vec3(al*1.3,ph*.6,9.)));
 float a=cos(tw)*d,z=sin(tw)*d,k=w*.5;
 a+=k*ns(vec3(al*1.7,ph*.8,rr*3.+20.))+k*.32*ns(vec3(al*5.,ph*2.5,rr*7.+40.))*stray;z+=k*ns(vec3(al*1.7,ph*.8,rr*3.+60.));
 if(far>0.){float side=ph<3.1416?1.:-1.;w=mix(w,V,.6);a=side*far*w*(.62+.5*ns(vec3(al*.55,far*.35,side*4.)))+w*.5*ns(vec3(al*1.1,far*.8,side*7.+2.));z=w*.2;}
 return vec4(x,o.x+a,z,d);}
void main(){
 sheet=floor(r(7.)*7.);ph=r(1.)*6.2832;rr=pow(r(2.),.62);if(r(3.)<.72){ph=sheet*.8976+(r(1.)-.5)*.42;rr=.12+.88*r(2.);}
 lum=.25+1.6*pow(r(4.),5.);stray=r(5.)<.03?1.+1.1*r(6.):1.;if(stray>1.)lum*=.55;
 far=step(.86,r(12.))*(1.2+4.4*r(6.));if(far>0.)lum=(.2+1.1*pow(r(4.),5.))/(1.+far*.16);a0=r(8.);a1=a0+.35+.9*r(9.);a0-=.35;
 float q=float(gl_VertexID>>1)/${(SEG - 1).toFixed(1)},s=float(gl_VertexID&1)*2.-1.;
 vec4 p=at(q),n=at(q+.002);vec2 d=normalize(n.xy-p.xy);vec3 o=run(p.x);
 float env=clamp((q-a0)/.12,0.,1.)*clamp((a1-q)/.12,0.,1.);
 float sg=max(.46/S,.20+abs(p.z-o.y*.15)*.019),core=far>0.?.1:exp(-p.w*p.w/(o.y*o.y)*2.5),warm=.5+.5*ns(vec3(al_(q),ph,3.));
 float E=L*lum*env*o.z/(sg*sqrt(o.y));
 c=r(11.)<.12?vec3(.55,.68,.95)*E:vec3(1.,.43+.24*core+.08*warm,.10+.34*core*core+.05*warm)*E;
 e=s*2.4;vec2 v=p.xy+vec2(-d.y,d.x)*s*sg*2.4;gl_Position=vec4(v.x/R.x*2.-1.,1.-v.y/R.y*2.,0.,1.);
}`.replace("al_(q)", "q*N*.7");
const THREAD_F = `#version 300 es
precision highp float;in float e;in vec3 c;out vec4 o;void main(){o=vec4(c*exp(-e*e*.5)*.0112,1.);}`;

const FULL_V = `#version 300 es
out vec2 u;void main(){u=vec2(gl_VertexID&1,gl_VertexID>>1)*2.;gl_Position=vec4(u*2.-1.,0.,1.);}`;
const BLUR_F = `#version 300 es
precision highp float;uniform sampler2D A;uniform vec2 D;in vec2 u;out vec4 o;
void main(){vec3 s=texture(A,u).rgb*.1964;s+=(texture(A,u+D*1.411).rgb+texture(A,u-D*1.411).rgb)*.2969;s+=(texture(A,u+D*3.294).rgb+texture(A,u-D*3.294).rgb)*.0945;s+=(texture(A,u+D*5.176).rgb+texture(A,u-D*5.176).rgb)*.0104;o=vec4(s,1.);}`;
/** What is seen: bent a little, lit by what runs along it, darker behind now, and developed like film. */
const SHOW_F = `#version 300 es
precision highp float;precision highp sampler2D;
uniform sampler2D A,B,C,a2,b2,P,Y;uniform vec4 X,M;uniform vec2 R;uniform float T,K,N,J,Q,G;in vec2 u;out vec4 o;
${NOISE}
vec3 run(float x){float t=clamp((x-X.x)/(X.y-X.x),0.,1.)*${(POINTS - 1).toFixed(1)};float i=min(floor(t),${(POINTS - 2).toFixed(1)});return mix(texelFetch(P,ivec2(int(i),0),0).xyz,texelFetch(P,ivec2(int(i)+1,0),0).xyz,t-i);}
float up(float x){float t=clamp((x-X.x)/(X.y-X.x),0.,1.)*${(POINTS - 1).toFixed(1)};float i=min(floor(t),${(POINTS - 2).toFixed(1)});return mix(texelFetch(Y,ivec2(int(i),0),0).x,texelFetch(Y,ivec2(int(i)+1,0),0).x,t-i);}
void main(){vec2 p=vec2(u.x,1.-u.y)*R;p.y-=up(p.x);vec3 w=run(p.x);float s=(p.y-w.x)/w.y,z=G;
 float n1=ns(vec3(p.x*.0062*z-T*.16,s*.55,T*.07)),n2=ns(vec3(p.x*.013*z-T*.30,s*1.1+7.,T*.11)),n3=ns(vec3(p.x*.004*z-T*.42,s*2.6+3.,T*.05));
 vec2 v=vec2(n2*3.,n1*w.y*.17+n2*w.y*.07);
 vec2 m=p-M.xy;float g=M.z*exp(-dot(m,m)/(5200./z));v+=m*g*.22;
 vec2 q=(p-v)/R;q.y=1.-q.y;
 vec3 l=texture(A,q).rgb+texture(B,q).rgb*.42+texture(C,q).rgb*.22;if(K<1.)l=mix(texture(a2,q).rgb+texture(b2,q).rgb*.45,l,K);
 float run1=.5+.5*n3;run1*=run1*run1;l*=.80+.95*run1+.14*n1;
 l*=mix(1.,.38+.18*smoothstep(-.22,0.,(p.x-J)/R.x),smoothstep(10.,-26.,p.x-J));
 float d=(p.x-J)/R.x;l*=1.+Q*2.6*exp(-pow((d-(1.-Q)*1.25)/.09,2.))*step(0.,d+.2);
 l*=1.+g*.7;
 float e=max(l.r,max(l.g,l.b));vec3 c=l/max(e,1e-5)*(1.-exp(-e));float hi=clamp((e-1.2)/5.,0.,1.);c=c*(1.-hi*.55)+hi*.55*vec3(1.,.93,.8);
 c=pow(c,vec3(1./2.2));c=c*c*(3.-2.*c)*.55+c*.45;c+=(h1(vec3(gl_FragCoord.xy,T))*.5)/255.;
 o=vec4(max(c,0.),clamp(max(c.r,max(c.g,c.b)),0.,1.));}`;

/**
 * The nanites: they ride along the current and wind round it in a few strands, close as a line in one place and loose as
 * dust in the next, so they are never just scattered. Most are fine points; a few are out of focus, near the eye.
 */
const DUST_V = `#version 300 es
precision highp float;precision highp sampler2D;
uniform sampler2D P,Y;uniform vec4 X,M;uniform vec2 R;uniform float T,N,J,Q,S,G;out vec3 c;out float soft;
float r(float k){vec2 p=fract(vec2(float(gl_VertexID)*1.37+3.,k)*vec2(.1031,.1130)+vec2(.137,.291));p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x*7.31+p.y);}
${NOISE}
vec3 run(float x){float t=clamp((x-X.x)/(X.y-X.x),0.,1.)*${(POINTS - 1).toFixed(1)};float i=min(floor(t),${(POINTS - 2).toFixed(1)});return mix(texelFetch(P,ivec2(int(i),0),0).xyz,texelFetch(P,ivec2(int(i)+1,0),0).xyz,t-i);}
float up(float x){float t=clamp((x-X.x)/(X.y-X.x),0.,1.)*${(POINTS - 1).toFixed(1)};float i=min(floor(t),${(POINTS - 2).toFixed(1)});return mix(texelFetch(Y,ivec2(int(i),0),0).x,texelFetch(Y,ivec2(int(i)+1,0),0).x,t-i);}
void main(){
 float near=step(.965,r(9.)),k=floor(r(1.)*6.),life=r(2.)+T*(.0035+.0065*r(3.)),q=fract(life),x=mix(X.x,X.y,q);
 vec3 o=run(x);float al=q*N,loose=.5+.5*ns(vec3(al*.75,k*3.1,T*.02));loose=loose*loose*1.5+.08;
 float out1=pow(r(4.),1.7),wd=mix(o.y,G*74.,.55),reach=mix(o.y,wd,out1)*(.85+out1*(1.+loose*4.2));
 float an=k*1.0472+al*(.75+.12*k)+T*.05+(r(5.)-.5)*6.2832*loose*.8;
 vec2 w=vec2(ns(vec3(al*1.6,k*2.+out1*1.5,T*.05+5.)),ns(vec3(al*1.3,k*2.+out1*1.7,T*.05+30.)));
 float z=sin(an);vec2 p=vec2(x+w.x*reach*.35,o.x+cos(an)*reach+w.y*reach*.45)+vec2(0.,up(x));
 vec2 m=p-M.xy;p+=normalize(m+.001)*M.z*exp(-dot(m,m)/9000.)*26.;
 float ends=smoothstep(0.,.04,q)*smoothstep(1.,.96,q),blink=.65+.35*sin(T*(.5+r(6.))+r(7.)*6.28);
 float size=near>0.?mix(14.,44.,r(8.))*G:mix(1.1,2.7,pow(r(8.),3.))*(1.+.35*z);
 float lum=near>0.?.07+.09*r(10.):(.22+.78*pow(r(10.),2.5))*(.62+.38*z)*blink/(1.+out1*.9);
 lum*=ends*mix(1.,.34,smoothstep(10.,-60.,p.x-J));
 float d=(p.x-J)/R.x;lum*=1.+Q*2.2*exp(-pow((d-(1.-Q)*1.25)/.1,2.))*step(0.,d+.2);
 c=(r(11.)<.13?vec3(.60,.72,1.):mix(vec3(1.,.70,.36),vec3(1.,.90,.72),r(12.)))*lum;soft=near;
 gl_PointSize=(near>0.?size:size*2.6)*S;gl_Position=vec4(p.x/R.x*2.-1.,1.-p.y/R.y*2.,0.,1.);}`;
const DUST_F = `#version 300 es
precision highp float;in vec3 c;in float soft;out vec4 o;
void main(){float d=length(gl_PointCoord-.5)*2.;float a=soft>0.?exp(-d*d*4.)-.018:exp(-d*d*9.)+.16*max(0.,1.-d);
 vec3 l=c*a;o=vec4(l,max(l.r,max(l.g,l.b)));}`;

export interface Stream {
  /** A new shape for the day. */
  day: (s: Shape) => void;
  /** Where now is, in pixels from the left; far off the left for a day still to come. */
  now: (x: number) => void;
  /** Pulls it up (less than 0) or down at places along it; it eases there. None lets it go. */
  lift: (l: readonly Lift[]) => void;
  /** Light runs down it: something was done or added. */
  pulse: () => void;
  stop: () => void;
}

interface Pic {
  t: WebGLTexture;
  f: WebGLFramebuffer;
}

/** Starts it on `canvas`, or null where the browser can't: the page then draws a plain line (Current.tsx). `threads` for a phone's smaller one. */
export function startStream(canvas: HTMLCanvasElement, first: Shape, nowX: number, threads: number): Stream | null {
  const gl = canvas.getContext("webgl2", { alpha: true, antialias: false, premultipliedAlpha: true, powerPreference: "low-power" });
  if (!gl || !(gl.getExtension("EXT_color_buffer_float") ?? gl.getExtension("EXT_color_buffer_half_float"))) return null;
  gl.getExtension("OES_texture_float_linear");
  const info = gl.getExtension("WEBGL_debug_renderer_info"), soft = /swiftshader|llvmpipe|software|basic render/i.test(String(info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : ""));
  const program = (v: string, f: string) => {
    const p = gl.createProgram();
    for (const [k, s] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]] as const) {
      const x = gl.createShader(k)!;
      gl.shaderSource(x, s);
      gl.compileShader(x);
      gl.attachShader(p, x);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      console.warn("Home's current:", gl.getProgramInfoLog(p), gl.getAttachedShaders(p)?.map((s) => gl.getShaderInfoLog(s)).join(" "));
      return null;
    }
    const at = new Map<string, WebGLUniformLocation | null>();
    return { p, u: (n: string) => (at.has(n) ? at.get(n)! : (at.set(n, gl.getUniformLocation(p, n)), at.get(n)!)) };
  };
  const thread = program(THREAD_V, THREAD_F), blur = program(FULL_V, BLUR_F), show = program(FULL_V, SHOW_F), dust = program(DUST_V, DUST_F);
  if (!thread || !blur || !show || !dust) return null;
  gl.bindVertexArray(gl.createVertexArray());

  const threads0 = threads;
  let w = 0, h = 0, W = 1, H = 1, S = 1;
  const pic = (a: number, b: number): Pic => {
    const t = gl.createTexture(), f = gl.createFramebuffer();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA16F, a, b);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]] as const) gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    return { t, f };
  };
  const drop = (l: Array<Pic | null | undefined>) => l.forEach((x) => x && (gl.deleteTexture(x.t), gl.deleteFramebuffer(x.f)));
  /** The threads, a small glow and a wide one, with the shape they were laid along. */
  interface Laid {
    sharp: Pic;
    near: Pic;
    wide: Pic;
    path: WebGLTexture;
    s: Shape;
    n: number;
  }
  const make = (s: Shape): Laid => {
    const path = gl.createTexture(), d = new Float32Array(POINTS * 4);
    for (let i = 0; i < POINTS; i++) d.set([s.run[i * 3]!, s.run[i * 3 + 1]!, s.run[i * 3 + 2]!, 0], i * 4);
    gl.bindTexture(gl.TEXTURE_2D, path);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, POINTS, 1, 0, gl.RGBA, gl.FLOAT, d);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    return { sharp: pic(w, h), near: pic(small(w, 4), small(h, 4)), wide: pic(small(w, 12), small(h, 12)), path, s, n: 0 };
  };
  const small = (n: number, k: number) => Math.max(8, Math.round(n / k));
  const free = (l: Laid | null) => {
    if (!l) return;
    drop([l.sharp, l.near, l.wide]);
    gl.deleteTexture(l.path);
  };
  const put = (unit: number, t: WebGLTexture, name: string, p: { u: (n: string) => WebGLUniformLocation | null }) => {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.uniform1i(p.u(name), unit);
  };
  const lay = (l: Laid, count: number) => {
    gl.useProgram(thread.p);
    gl.bindFramebuffer(gl.FRAMEBUFFER, l.sharp.f);
    gl.viewport(0, 0, w, h);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    put(0, l.path, "P", thread);
    gl.uniform4f(thread.u("X"), l.s.x0, l.s.x1, 0, 0);
    gl.uniform2f(thread.u("R"), W, H);
    gl.uniform1f(thread.u("S"), S);
    // As bright however many there are.
    gl.uniform1f(thread.u("L"), (9000 / threads) * (W > 800 ? 1.3 : 1));
    gl.uniform1f(thread.u("V"), W > 800 ? 78 : 30);
    gl.uniform1f(thread.u("N"), Math.max(4.2, (l.s.x1 - l.s.x0) / 190));
    for (let i = 0; i < count && l.n < threads; i += BATCH, l.n += BATCH) {
      gl.uniform1f(thread.u("F"), l.n);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, SEG * 2, BATCH);
    }
    gl.disable(gl.BLEND);
    glow(l);
  };
  const glow = (l: Laid) => {
    gl.useProgram(blur.p);
    let from = l.sharp;
    for (const [to, k] of [[l.near, 4], [l.wide, 12]] as const) {
      const a = small(w, k), b = small(h, k), mid = pic(a, b);
      gl.viewport(0, 0, a, b);
      for (let i = 0; i < 2; i++)
        for (const [src, dst, x, y] of [[i ? to : from, mid, 1, 0], [mid, to, 0, 1]] as const) {
          gl.bindFramebuffer(gl.FRAMEBUFFER, dst.f);
          put(0, src.t, "A", blur);
          gl.uniform2f(blur.u("D"), (x * (1 + i)) / a, (y * (1 + i)) / b);
          gl.drawArrays(gl.TRIANGLES, 0, 3);
        }
      drop([mid]);
      from = to;
    }
  };

  // How far it is pulled, eased on its way to where it should be.
  const pull = new Float32Array(POINTS), to = new Float32Array(POINTS), pulled = gl.createTexture();
  let lifts: readonly Lift[] = [], easing = true;
  const aim = (s: Shape) => {
    for (let i = 0; i < POINTS; i++) to[i] = liftAt(lifts, s.x0 + ((s.x1 - s.x0) * i) / (POINTS - 1), W);
    easing = true;
  };
  const ease = (k: number) => {
    if (!easing) return;
    easing = false;
    for (let i = 0; i < POINTS; i++) {
      const d = to[i]! - pull[i]!;
      pull[i] = Math.abs(d) < 0.2 ? to[i]! : pull[i]! + d * k;
      if (pull[i] !== to[i]) easing = true;
    }
    gl.activeTexture(gl.TEXTURE0 + 6);
    gl.bindTexture(gl.TEXTURE_2D, pulled);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32F, POINTS, 1, 0, gl.RED, gl.FLOAT, pull);
    for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, p, gl.NEAREST);
  };

  let on: Laid | null = null, old: Laid | null = null, shape = first, turned = -1e9, beat = -1e9, J = nowX, goal = nowX;
  let mx = 0, my = 0, mz = 0, want = 0;
  const still = () => soft || asksStill();
  const draw = (t: number) => {
    if (!on) return;
    ease(still() ? 1 : 0.24);
    gl.useProgram(show.p);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, w, h);
    put(0, on.sharp.t, "A", show);
    put(1, on.near.t, "B", show);
    put(2, on.wide.t, "C", show);
    put(3, (old ?? on).sharp.t, "a2", show);
    put(4, (old ?? on).near.t, "b2", show);
    put(5, on.path, "P", show);
    gl.uniform4f(show.u("X"), on.s.x0, on.s.x1, 0, 0);
    gl.uniform4f(show.u("M"), mx, my, mz, 0);
    gl.uniform2f(show.u("R"), W, H);
    const k = Math.min(1, Math.max(0, (t - turned) / 900));
    gl.uniform1f(show.u("K"), old ? k * k * (3 - 2 * k) : 1);
    gl.uniform1f(show.u("T"), still() ? 12 : (t / 1000) % 3600);
    gl.uniform1f(show.u("J"), J);
    gl.uniform1f(show.u("Q"), Math.max(0, 1 - (t - beat) / 1500));
    gl.uniform1f(show.u("G"), W < 700 ? 2.1 : 1);
    put(6, pulled, "Y", show);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.useProgram(dust.p);
    put(5, on.path, "P", dust);
    put(6, pulled, "Y", dust);
    gl.uniform4f(dust.u("X"), on.s.x0, on.s.x1, 0, 0);
    gl.uniform4f(dust.u("M"), mx, my, mz, 0);
    gl.uniform2f(dust.u("R"), W, H);
    gl.uniform1f(dust.u("T"), still() ? 12 : (t / 1000) % 3600);
    gl.uniform1f(dust.u("N"), Math.max(4.2, (on.s.x1 - on.s.x0) / 190));
    gl.uniform1f(dust.u("J"), J);
    gl.uniform1f(dust.u("Q"), Math.max(0, 1 - (t - beat) / 1500));
    gl.uniform1f(dust.u("S"), S);
    gl.uniform1f(dust.u("G"), W < 700 ? 0.5 : 1);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.drawArrays(gl.POINTS, 0, Math.round(threads0 * (W > 800 ? 0.42 : 0.3)));
    gl.disable(gl.BLEND);
    if (old && k >= 1) {
      free(old);
      old = null;
    }
  };

  let id = 0, seen = true, last = 0, gap = isLite() ? 50 : 32, slow = 0, stopped = false;
  const wake = () => {
    if (!id && !stopped && seen && !document.hidden) id = requestAnimationFrame(frame);
  };
  const frame = (t: number) => {
    id = 0;
    if (stopped || !on || !seen || document.hidden) return;
    const busy = on.n < threads;
    if (!busy && t - last < gap - 4) {
      wake();
      return;
    }
    const took = t - last;
    last = t;
    if (busy) {
      // On a machine that draws in software the page comes first: fewer threads, and less at a time.
      lay(on, soft ? BATCH * 2 : BATCH * 3);
      if (old) turned = t;
    } else if (took < 500 && !still()) {
      // It would rather move less often than hold up the page.
      slow = took > gap * 1.8 ? slow + 1 : Math.max(0, slow - 0.2);
      if (slow > 12 && gap < 120) {
        gap *= 1.6;
        slow = 0;
      }
    }
    mz += (want - mz) * 0.09;
    J += Math.abs(goal - J) > 200 ? goal - J : (goal - J) * 0.08;
    draw(t);
    if (on.n < threads || !still() || old || easing || t - beat < 1600) wake();
  };
  if (soft) threads = Math.min(threads, 1600);

  const fit = () => {
    const r = canvas.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return;
    const s = Math.min(canvasDpr(), soft ? 1 : 2), a = Math.round(canvas.clientWidth * s), b = Math.round(canvas.clientHeight * s);
    if (a === w && b === h) return;
    free(on);
    free(old);
    old = null;
    canvas.width = w = a;
    canvas.height = h = b;
    [W, H, S] = [canvas.clientWidth, canvas.clientHeight, s];
    on = make(shape);
    aim(shape);
    wake();
  };
  const ro = new ResizeObserver(fit), io = new IntersectionObserver(([e]) => ((seen = !!e?.isIntersecting), wake()));
  ro.observe(canvas);
  io.observe(canvas);
  const over = (e: PointerEvent) => {
    if (e.pointerType === "touch" || still()) return;
    const r = canvas.getBoundingClientRect();
    mx = ((e.clientX - r.left) / r.width) * W;
    my = ((e.clientY - r.top) / r.height) * H;
    want = e.clientY > r.top && e.clientY < r.bottom ? 1 : 0;
  };
  const lost = (e: Event) => {
    e.preventDefault();
    stopped = true;
  };
  window.addEventListener("pointermove", over, { passive: true });
  document.addEventListener("visibilitychange", wake);
  canvas.addEventListener("webglcontextlost", lost);
  fit();
  return {
    day: (s) => {
      shape = s;
      if (!on) return;
      free(old);
      old = on;
      on = make(s);
      aim(s);
      turned = performance.now();
      wake();
    },
    now: (x) => {
      goal = x;
      if (still()) J = x;
      wake();
    },
    lift: (l) => {
      lifts = l;
      if (on) aim(on.s);
      wake();
    },
    pulse: () => {
      if (still()) return;
      beat = performance.now();
      wake();
    },
    stop: () => {
      stopped = true;
      cancelAnimationFrame(id);
      ro.disconnect();
      io.disconnect();
      window.removeEventListener("pointermove", over);
      document.removeEventListener("visibilitychange", wake);
      canvas.removeEventListener("webglcontextlost", lost);
      free(on);
      free(old);
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    },
  };
}
