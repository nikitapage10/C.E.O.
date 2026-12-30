import * as THREE from "three";
import type { Outlook } from "./office.ts";
import { CLEAR, flashAt, type SkyLook } from "./outside.ts";

/**
 * The real weather past the office's windows (#1352, #1386): the Plants page and the Workshop. What stands outside
 * (office.ts) is a painted picture on a plane; here its paint learns cloud, rain, snow, fog, storm and snow on the roofs.
 * Nothing reported leaves the picture as it was painted.
 */
export interface OfficeSky {
  /** The weather as it is now; it eases over. */
  set(look: SkyLook): void;
  step(dt: number, t: number, still: boolean): void;
  /** How much of the daylight still comes through, 0 to 1. */
  readonly sun: number;
  /** How dark a storm makes it, 0 to 1. */
  readonly gloom: number;
}

const KEYS = ["cloud", "rain", "snow", "fog", "lying", "sun", "gloom"] as const;

export function weatherOn(views: readonly Outlook[], day: number): OfficeSky {
  const now = { ...CLEAR }, u = { uW: { value: new THREE.Vector4() }, uL: { value: new THREE.Vector3(0, day, 0) }, uT: { value: 0 }, uFlash: { value: 0 }, uGloom: { value: 0 } };
  let want: SkyLook = CLEAR, first = true, drift = 0;
  for (const { sky, aspect, open, flat } of views) {
    sky.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, u);
      s.fragmentShader = s.fragmentShader
        .replace("void main() {", `uniform vec4 uW; uniform vec3 uL; uniform float uT, uFlash, uGloom;
          float wh(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
          float wn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(wh(i), wh(i + vec2(1, 0)), f.x), mix(wh(i + vec2(0, 1)), wh(i + 1.), f.x), f.y); }
          float wf(vec2 p) { return wn(p) * .52 + wn(p * 2.1 + 7.) * .28 + wn(p * 4.3 + 3.) * .2; }
          // One sheet of flakes: a cell each, some of them empty.
          float flakes(vec2 p, float n, float fall, float share) {
            p.x += uL.z * fall * .7 + .02 * sin(uT * .8 + p.y * 9.); p.y += uT * fall; p *= n;
            vec2 c = floor(p), f = fract(p) - .5; float r = wh(c);
            return step(1. - share, r) * smoothstep(.17, .05, length(f - (vec2(wh(c + 3.), wh(c + 9.)) - .5) * .6));
          }
          void main() {`)
        .replace("#include <map_fragment>", `
          vec3 w = texture2D(map, vMapUv).rgb; vec2 q = vMapUv * vec2(${(aspect * 1.22).toFixed(3)}, 1.);
          float cloud = uW.x, rain = uW.y, snow = uW.z, fog = uW.w, day = uL.y, up = ${open};
          vec3 grey = mix(vec3(.035, .038, .055), vec3(.5, .54, .6), day) * (1. - uGloom * .9);
          float puff = wf(vec2(q.x * 5. + uL.z * .02 + uT * .006, q.y * 11.)), edge = mix(.7, .02, cloud), cover = smoothstep(edge, edge + .2, puff);
          // Broken cloud is white with a grey belly; a full cover is grey right across.
          vec3 white = mix(vec3(.045, .05, .072), vec3(1.3, 1.32, 1.35), day);
          w = mix(w, mix(white * (.62 + .5 * smoothstep(edge, edge + .45, puff)), grey * (.72 + .62 * puff), smoothstep(.45, .95, cloud)), cover * up * min(1., cloud * 4.));
          // A storm's cloud is dark, and darkens the town.
          w *= 1. - uGloom * .55;
          // No sun on the town under a full sky.
          w = mix(w, vec3(dot(w, vec3(.3, .55, .15))) * vec3(.8, .86, .95), (1. - up) * cloud * .5);
          // Snow lies where something ends against what is behind it: the roofs, the ledges, the tops of the trees.
          if (uL.x > .01) {
            vec3 a = texture2D(map, vMapUv + vec2(0., .0065)).rgb, b = texture2D(map, vMapUv).rgb;
            float ledge = smoothstep(.02, .1, dot(a - b, vec3(.4))) * (1. - up), drifts = (.34 + .36 * wn(q * 26.)) * ${flat.toFixed(2)};
            w = mix(w, mix(vec3(.13, .15, .22), vec3(.8, .85, .92), day), (1. - up) * uL.x * max(ledge * .95, drifts));
          }
          w = mix(w, grey * 1.12, clamp(fog * .92 + (snow * .34 + rain * .22) * (1. - .5 * vMapUv.y), 0., .94));
          float fall = 0.;
          if (snow > .01) fall = flakes(q, 120., .035, .2 + .6 * snow) * .4 + flakes(q + 5., 74., .05, .16 + .6 * snow) * .6 + flakes(q + 11., 42., .075, .1 + .45 * snow) * .8;
          if (rain > .01) { vec2 r = vec2((q.x + q.y * (.05 + uL.z * .01)) * 420., q.y * 11. + uT * 7.); float k = wh(floor(vec2(r.x, 0.))); r.y += k * 9.; fall += step(1. - .4 * rain, wh(floor(r))) * smoothstep(.5, .1, abs(fract(r.x) - .5)) * smoothstep(0., .6, fract(r.y)) * step(.45, fract(r.y)) * .2; }
          w += mix(vec3(.2, .22, .28), vec3(.55, .57, .6), day) * fall + vec3(.5, .55, .7) * uFlash * (.4 + up);
          diffuseColor.rgb *= w;`);
    };
    // Two pictures, two programs: where the sky is, is written into the shader.
    sky.customProgramCacheKey = () => `office-sky ${open}`;
  }
  return {
    set(look) { want = look; },
    step(dt, t, still) {
      const k = still || first ? 1 : 1 - Math.exp(-dt * 0.9);
      if (want !== CLEAR) first = false;
      for (const n of KEYS) now[n] += (want[n] - now[n]) * k;
      if (!still) drift += dt * want.drift[0];
      u.uW.value.set(now.cloud, now.rain, now.snow, now.fog);
      u.uL.value.set(now.lying, day, drift);
      u.uT.value = still ? 0 : t;
      u.uGloom.value = now.gloom;
      // Far-off lightning: a soft glow in the cloud, the same moment on every page.
      u.uFlash.value = want.storm && !still ? 0.6 * flashAt(Date.now() / 1000) : 0;
    },
    get sun() { return now.sun * (1 - now.gloom); },
    get gloom() { return now.gloom; },
  };
}
