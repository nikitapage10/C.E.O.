import { AdditiveBlending, BufferAttribute, BufferGeometry, Color, DoubleSide, Group, InstancedBufferAttribute, InstancedMesh, LineSegments, Matrix4, NormalBlending, Points, ShaderMaterial, type IUniform } from "three";
import { rng } from "./geo.ts";

/**
 * What moves in the air (#1375): butterflies by day and fireflies by night inside the glass, and outside it the weather
 * that is really falling (the Desk's one sky, #1386). No reading, no weather: a clear sky. All of it
 * moves in the shaders, so nothing is worked out here from frame to frame.
 */
type Keep = <T extends { dispose: () => void }>(x: T) => T;

/** Butterflies wandering over the beds, most of them low and near the flowers. */
export function butterflies(keep: Keep, t: IUniform<number>, n: number, light: number): InstancedMesh {
  const r = rng(615);
  // A wing pair: two lobes a side, body down the middle, z forward.
  const wing = [[0, 0.02], [0.1, 0.34], [0.42, 0.62], [0.72, 0.6], [0.78, 0.36], [0.6, 0.06], [0.5, -0.02], [0.56, -0.3], [0.4, -0.52], [0.16, -0.36], [0, -0.1]] as const;
  const p: number[] = [];
  const ix: number[] = [];
  for (const s of [-1, 1]) {
    const c = p.length / 3;
    p.push(0, 0, 0);
    for (const [x, z] of wing) p.push(x * s, 0, z);
    for (let k = 1; k < wing.length; k++) ix.push(c, c + k, c + k + 1);
  }
  const g = keep(new BufferGeometry());
  g.setAttribute("position", new BufferAttribute(new Float32Array(p), 3));
  g.setIndex(ix);
  const mat = keep(
    new ShaderMaterial({
      side: DoubleSide,
      uniforms: { t, light: { value: 0.35 + 0.75 * light } },
      vertexShader: `uniform float t; attribute vec4 way; varying vec2 vW; varying vec3 vC;
        void main(){
          vW = position.xz; vC = instanceColor;
          float q = t * way.x + way.y;
          // A flap, a rest, a flap: wings held up while it glides.
          float beat = sin(t * 13. + way.y * 9.) * smoothstep(-.35, .25, sin(t * 1.1 + way.y * 5.));
          float a = .35 + beat * .95;
          vec3 v = vec3(position.x * cos(a), abs(position.x) * sin(a), position.z) * .13;
          vec3 at = vec3(cos(q) * way.z + cos(q * 2.7 + way.y) * .8, way.w + sin(q * 3.1) * .45 + sin(q * 7.) * .12 + beat * .025, sin(q * 1.2) * way.z + sin(q * 2.3) * .9);
          vec3 to = vec3(-sin(q) * way.z - sin(q * 2.7 + way.y) * 2.16, 0., cos(q * 1.2) * way.z * 1.2 + cos(q * 2.3) * 2.07);
          vec2 f = normalize(to.xz + 1e-4);
          v.xz = vec2(v.x * f.y + v.z * f.x, -v.x * f.x + v.z * f.y);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(at + v, 1.);
        }`,
      fragmentShader: `uniform float light; varying vec2 vW; varying vec3 vC;
        void main(){
          float x = abs(vW.x), d = length(vec2(x, vW.y));
          float edge = smoothstep(.5, .72, d);
          float vein = smoothstep(.1, .0, abs(fract(atan(vW.y, x) * 3.2) - .5)) * .35;
          vec3 c = mix(vC, vC * vC * .5, vein);
          c = mix(c, vec3(.05, .035, .03), edge);
          c = mix(c, vec3(1.), smoothstep(.05, .02, length(vec2(x - .62, vW.y - .46))) * .8);
          c = mix(vec3(.04, .03, .025), c, smoothstep(.02, .05, x));
          gl_FragColor = vec4(c * light, 1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }),
  );
  const m = keep(new InstancedMesh(g, mat, n));
  const way = new Float32Array(n * 4);
  const cols = [0xf0a02c, 0x4f9be8, 0xf6e7b0, 0xe2653a, 0x9a7be0].map((c) => new Color(c));
  for (let i = 0; i < n; i++) {
    way.set([(0.09 + r() * 0.08) * (i % 2 ? -1 : 1), r() * 40, 2.4 + r() * 4.2, 1.9 + r() * 2.6], i * 4);
    m.setColorAt(i, cols[i % cols.length]!);
    m.setMatrixAt(i, new Matrix4());
  }
  g.setAttribute("way", new InstancedBufferAttribute(way, 4));
  m.frustumCulled = false;
  return m;
}

/** Fireflies: each a slow wandering spark that lights, holds and goes out, low over the plants. */
export function fireflies(keep: Keep, t: IUniform<number>, px: IUniform<number>, n: number, R: number, dark: number): Points {
  const r = rng(338);
  const p = new Float32Array(n * 3);
  const w = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const a = r() * 6.283;
    // Half of them round the beds in the middle, half in the garden by the walls.
    const d = i % 2 ? 2 + r() * 5 : R - 4.6 + r() * 3.4;
    p.set([Math.cos(a) * d, 0.7 + r() * (i % 2 ? 2.8 : 2.2), Math.sin(a) * d], i * 3);
    w.set([0.14 + r() * 0.2, r() * 60, 0.5 + r() * 0.9], i * 3);
  }
  const g = keep(new BufferGeometry());
  g.setAttribute("position", new BufferAttribute(p, 3));
  g.setAttribute("way", new BufferAttribute(w, 3));
  const pts = new Points(
    g,
    keep(
      new ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
        uniforms: { t, px, dark: { value: dark } },
        vertexShader: `uniform float t, px, dark; attribute vec3 way; varying float vA;
          void main(){ float q = t * way.x + way.y; vec3 p = position + vec3(sin(q * 1.3) + .4 * sin(q * 3.1), .35 * sin(q * 2.1), cos(q) + .4 * cos(q * 2.7)) * way.z;
            float f = fract(t * (.11 + way.x * .3) + way.y); vA = dark * smoothstep(0., .1, f) * smoothstep(.55, .2, f);
            vec4 mv = modelViewMatrix * vec4(p, 1.); gl_PointSize = 13. * px * (8. / -mv.z); gl_Position = projectionMatrix * mv; }`,
        fragmentShader: `varying float vA; void main(){ float d = length(gl_PointCoord - .5) * 2.; if (d > 1. || vA < .01) discard;
          float a = pow(1. - d, 3.) * .55 + smoothstep(.22, .08, d); gl_FragColor = vec4(mix(vec3(.75, 1., .3), vec3(1., 1., .75), smoothstep(.3, .0, d)) * 1.5, a * vA); }`,
      }),
    ),
  );
  pts.frustumCulled = false;
  return pts;
}

/** What the trees and the ground outside show of the weather: snow lying, and how far the air closes the view in. */
export interface Outside {
  snow: IUniform<number>;
  murk: IUniform<number>;
  veil: IUniform<Color>;
}
/** Laid after the scene's own fog, on what stands outside only: the air in the house stays clear. */
export const VEILED = `#ifdef USE_FOG
  gl_FragColor.rgb = mix(gl_FragColor.rgb, uVeil, uMurk * smoothstep(24., 80., vFogDepth) * .94);
#endif
#include <fog_fragment>`;

export interface Weather {
  /** Each 0 to 1. */
  cloud: number;
  rain: number;
  snow: number;
  fog: number;
  /** Snow on the ground. */
  lying: number;
  /** Thunder about, and how much of the daylight the cloud takes away (0 to 1). */
  storm: boolean;
  gloom: number;
}
export const FAIR: Weather = { cloud: 0.25, rain: 0, snow: 0, fog: 0, lying: 0, storm: false, gloom: 0 };

/** Snow and rain coming down past the glass, all round the house: never inside it. Made when first needed. */
export function falling(keep: Keep, t: IUniform<number>, px: IUniform<number>, R: number, few: boolean): { root: Group; set: (w: Weather, light: Color) => void } {
  const root = new Group();
  const H = 22;
  const light = { value: new Color(1, 1, 1) };
  const ring = (n: number, seed: number, copies: number) => {
    const r = rng(seed);
    const p = new Float32Array(n * copies * 3);
    const w = new Float32Array(n * copies * 2);
    for (let i = 0; i < n; i++) {
      const a = r() * 6.283;
      const d = R + 1.2 + Math.pow(r(), 1.5) * 24;
      const y = r() * H;
      const own = r();
      for (let k = 0; k < copies; k++) {
        p.set([Math.cos(a) * d, y, Math.sin(a) * d], (i * copies + k) * 3);
        w.set([own, k], (i * copies + k) * 2);
      }
    }
    const g = keep(new BufferGeometry());
    g.setAttribute("position", new BufferAttribute(p, 3));
    g.setAttribute("way", new BufferAttribute(w, 2));
    return g;
  };
  let snow: Points | null = null;
  let rain: LineSegments | null = null;
  return {
    root,
    set: (w, l) => {
      light.value.copy(l);
      if (w.snow > 0.01 && !snow) {
        snow = new Points(
          ring(few ? 900 : 3200, 71, 1),
          keep(
            new ShaderMaterial({
              transparent: true,
              depthWrite: false,
              blending: NormalBlending,
              uniforms: { t, px, light, much: { value: 0 } },
              vertexShader: `uniform float t, px, much; attribute vec2 way; varying float vA;
                void main(){ vec3 p = position; p.y = mod(p.y - t * (.7 + way.x * .7), ${H.toFixed(1)});
                  p.x += sin(t * .5 + way.x * 40.) * .7; p.z += cos(t * .37 + way.x * 60.) * .7; vA = step(way.x * .97, .12 + much);
                  vec4 mv = modelViewMatrix * vec4(p, 1.); gl_PointSize = (1.6 + way.x * 2.4) * px * (22. / -mv.z); gl_Position = projectionMatrix * mv; }`,
              fragmentShader: `uniform vec3 light; varying float vA; void main(){ float d = length(gl_PointCoord - .5) * 2.; float a = smoothstep(1., .2, d) * vA * .85; if (a < .02) discard; gl_FragColor = vec4(light, a); }`,
            }),
          ),
        );
        snow.frustumCulled = false;
        root.add(snow);
      }
      if (w.rain > 0.01 && !rain) {
        rain = new LineSegments(
          ring(few ? 500 : 1700, 72, 2),
          keep(
            new ShaderMaterial({
              transparent: true,
              depthWrite: false,
              uniforms: { t, light, much: { value: 0 } },
              vertexShader: `uniform float t, much; attribute vec2 way; varying float vA;
                void main(){ vec3 p = position; p.y = mod(p.y - t * (13. + way.x * 5.), ${H.toFixed(1)}) + way.y * (.45 + way.x * .4); p.x += way.y * .05;
                  vA = step(way.x * .97, .15 + much) * mix(.05, .42, way.y); gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.); }`,
              fragmentShader: `uniform vec3 light; varying float vA; void main(){ if (vA < .02) discard; gl_FragColor = vec4(light, vA); }`,
            }),
          ),
        );
        rain.frustumCulled = false;
        root.add(rain);
      }
      if (snow) {
        snow.visible = w.snow > 0.01;
        (snow.material as ShaderMaterial).uniforms.much!.value = w.snow;
      }
      if (rain) {
        rain.visible = w.rain > 0.01;
        (rain.material as ShaderMaterial).uniforms.much!.value = w.rain;
      }
    },
  };
}
