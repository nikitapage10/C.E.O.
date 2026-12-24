import * as THREE from "three";

/**
 * The weather round the Spire (#1386), drawn over its finished pictures: a deck of cloud across the open sky, rain or
 * snow in the air, fog, lightning inside the cloud, and water on a floor's own windows. The pictures stay as they are
 * (stage.ts); this only changes what is outside the glass and the light that comes in. Amounts come from mood.ts.
 */
export const skyUniforms = () => ({
  uNoise: { value: null as THREE.Texture | null },
  /** cloud, rain, snow, fog */
  uSky: { value: new THREE.Vector4() },
  /** wind, storm, lightning, seconds */
  uGust: { value: new THREE.Vector4() },
  /** Where across the sky the lightning is, and how high. */
  uBolt: { value: new THREE.Vector2(0.3, 0.12) },
  /** How much of the light is day, dusk and night. */
  uHour: { value: new THREE.Vector3(0, 1, 0) },
  /** Where a floor's picture shows open air (rooms/spire/art/glass.py). */
  uAir: { value: null as THREE.Texture | null },
});

/** Changes only while the weather is not fair, so a clear day costs what it did. */
export const SKY_GLSL = /* glsl */ `
uniform sampler2D uNoise, uAir;
uniform vec4 uSky, uGust;
uniform vec2 uBolt;
uniform vec3 uHour;
vec3 hash3(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yxz + 33.33);
  return fract((q.xxy + q.yzz) * q.zyx);
}
float luma(vec3 c) { return dot(c, vec3(0.3, 0.55, 0.15)); }
/** The deck of cloud overhead, seen along d. */
vec3 deck(vec3 d, out float n) {
  float storm = uGust.y, wet = max(max(uSky.y, storm), 0.4 * uSky.z);
  vec2 go = vec2(uGust.x * 0.0016 + 0.0009, 0.0006) * uGust.w, u = d.xy / (max(d.z, 0.0) + 0.09) * 0.17 + go + 0.21;
  u += (texture2D(uNoise, u * 0.31 + go * 0.5).rg - 0.5) * 0.5;
  n = texture2D(uNoise, u * 0.42).r * 0.55 + texture2D(uNoise, u * 1.1 + 0.37).r * 0.3 + texture2D(uNoise, u * 2.9 - go).g * 0.15;
  n = smoothstep(0.3, 0.7, n);
  vec3 lo = uHour.x * mix(vec3(0.36, 0.41, 0.48), vec3(0.15, 0.18, 0.22), wet) + uHour.y * mix(vec3(0.24, 0.20, 0.27), vec3(0.085, 0.09, 0.145), wet) + uHour.z * mix(vec3(0.045, 0.06, 0.10), vec3(0.022, 0.03, 0.055), wet);
  vec3 hi = uHour.x * mix(vec3(0.62, 0.66, 0.71), vec3(0.37, 0.41, 0.46), wet) + uHour.y * mix(vec3(0.60, 0.43, 0.43), vec3(0.25, 0.235, 0.315), wet) + uHour.z * mix(vec3(0.10, 0.125, 0.18), vec3(0.062, 0.078, 0.12), wet);
  vec3 rim = uHour.x * mix(vec3(0.71, 0.73, 0.75), vec3(0.50, 0.54, 0.57), wet) + uHour.y * mix(vec3(0.80, 0.52, 0.40), vec3(0.50, 0.33, 0.30), wet) + uHour.z * mix(vec3(0.11, 0.14, 0.20), vec3(0.075, 0.095, 0.145), wet);
  return mix(mix(lo, hi, n), rim, exp(-max(d.z, 0.0) * 11.0) * 0.85);
}
float streaks(vec2 u, float many, float fast, float seed) {
  u.x += u.y * uGust.x * 0.16;
  u *= vec2(many, many * 0.045);
  float col = floor(u.x);
  u.y += uGust.w * fast + hash3(vec2(col, seed)).x * 17.0;
  vec3 r = hash3(vec2(col, floor(u.y) + seed * 7.0));
  vec2 f = fract(u);
  return step(r.y, 0.12 + 0.4 * uSky.y) * smoothstep(0.03 + many * 0.0011, 0.0, abs(f.x - 0.2 - 0.6 * r.x)) * smoothstep(0.0, 0.5, f.y) * smoothstep(1.0, 0.5, f.y) * (0.4 + 0.6 * r.z);
}
float flakes(vec2 u, float many, float fast, float seed) {
  u *= many;
  u.y += uGust.w * fast;
  u.x -= uGust.w * fast * uGust.x * 0.8 + sin(uGust.w * 0.4 + u.y * 0.7 + seed) * 0.25;
  vec3 r = hash3(floor(u) + seed * 19.0);
  vec2 f = fract(u) - 0.3 - 0.4 * r.xy;
  return step(r.z, 0.2 + 0.6 * uSky.z) * smoothstep(0.11 + 0.08 * r.x, 0.0, length(f));
}
/** Water on a window: how far it bends what is behind it, and how much of it there is. */
vec3 beads(vec2 u) {
  vec3 o = vec3(0.0);
  // Small drops that sit there and dry off.
  vec2 a = u * 46.0, i = floor(a), f = fract(a) - 0.5;
  vec3 r = hash3(i);
  float life = fract(uGust.w * 0.05 * (0.5 + r.z) + r.x);
  vec2 q = f - (r.xy - 0.5) * 0.6;
  float m = smoothstep(0.17 * r.z + 0.05, 0.0, length(q)) * smoothstep(0.0, 0.05, life) * smoothstep(1.0, 0.6, life) * step(r.y, 0.15 + 0.3 * uSky.y);
  o += vec3(q * m, m);
  // And the ones that let go and run, leaving a line behind them.
  a = u * vec2(17.0, 2.6);
  float col = floor(a.x);
  vec3 c = hash3(vec2(col, 5.0));
  a.y += c.x * 9.0 + uGust.w * (0.10 + 0.16 * c.y);
  r = hash3(vec2(col, floor(a.y) + 40.0));
  f = fract(a);
  float t = f.y + 0.06 * sin(f.y * 30.0 + r.x * 6.0), x = f.x - 0.3 - 0.4 * r.x - 0.05 * sin(f.y * 11.0 + r.y * 9.0);
  float on = step(r.z, 0.2 + 0.6 * uSky.y);
  float head = smoothstep(0.085, 0.0, length(vec2(x, (t - 0.25) * 6.5 * 0.35))) * on, tail = smoothstep(0.035, 0.0, abs(x)) * smoothstep(0.25, 0.32, t) * smoothstep(0.95, 0.4, t) * on * 0.5;
  o += vec3(vec2(x, (t - 0.25) * 2.0) * head + vec2(x, 0.0) * tail, head + tail);
  return o;
}
/** c as the weather leaves it. out_: how much of this is open air; d: which way; f: where on the picture; rel: how dark it is against the sky round it. */
vec3 weathered(vec3 c, vec3 d, vec2 f, float out_, float rel, float solid) {
  float cloud = uSky.x, storm = uGust.y, wet = max(max(uSky.y, storm), 0.6 * uSky.z), dim = max(cloud * 0.5, wet), n = 0.5;
  // Lamps and lit floors keep their own light, everything else loses the sun.
  float lamp = max(smoothstep(-0.01, 0.06, c.r - c.b), smoothstep(0.72, 0.9, luma(c))) * (1.0 - out_);
  float l = luma(c);
  vec3 grey = mix(c, vec3(l) * vec3(0.93, 0.99, 1.08), 0.72 * dim) * (1.0 - (0.42 * wet + 0.10 * dim) * mix(0.6, 1.0, max(out_, solid)));
  // The sea of cloud goes dark with it, and its hollows darker still.
  float sea = out_ * smoothstep(0.10, -0.02, d.z) * wet;
  grey *= mix(vec3(1.0), vec3(0.88, 0.96, 1.05) * mix(0.55, 1.12, smoothstep(0.35 * uHour.x + 0.1, 0.85 * uHour.x + 0.45 * uHour.y + 0.3 * uHour.z, l)), sea);
  vec3 got = mix(grey, c, lamp);
  // The deck, over the open sky and paler into the sea of cloud under it.
  vec3 over = deck(d, n);
  float cover = smoothstep(0.0, 0.45, n - 1.0 + cloud * 1.5) * smoothstep(0.0, 0.11, d.z);
  got = mix(got, over * rel, cover * out_);
  // Lightning: inside the deck and down in the sea of cloud, never a drawn bolt.
  float flash = uGust.z;
  if (flash > 0.001) {
    vec2 e = vec2(d.x / max(d.y, 0.2), d.z) - uBolt;
    float near = exp(-dot(e * vec2(1.6, 4.2), e * vec2(1.6, 4.2)) * 7.0), wide = exp(-dot(e, e) * 2.2);
    vec3 cold = vec3(0.72, 0.80, 1.0);
    got += cold * flash * out_ * rel * (near * (0.35 + 0.65 * n) * 0.85 + wide * (0.10 + 0.8 * l) * 0.3);
    got += cold * flash * (1.0 - out_) * l * 0.35;
  }
  // Fog and falling water veil what is far.
  vec3 mist = uHour.x * vec3(0.62, 0.65, 0.68) + uHour.y * vec3(0.40, 0.33, 0.36) + uHour.z * vec3(0.085, 0.105, 0.15);
  float veil = uSky.w * (0.82 - 0.35 * smoothstep(0.0, 0.5, d.z)) + (uSky.y * 0.16 + uSky.z * 0.3) * exp(-abs(d.z) * 9.0);
  mist *= mix(1.0, 0.62, wet * (1.0 - uSky.w));
  got = mix(got, mist * rel, clamp(veil, 0.0, 0.92) * (out_ + solid * 0.45));
  float air = out_ * rel + solid;
  if (uSky.y > 0.01) {
    float s = streaks(f, 26.0, 1.15, 1.0) * 0.32 + streaks(f, 44.0, 1.0, 2.0) * 0.24 + streaks(f, 68.0, 0.85, 3.0) * 0.17;
    // Past the drops one can see, it falls in sheets.
    float sheet = texture2D(uNoise, vec2(f.x * 0.9 + f.y * uGust.x * 0.14 + uGust.w * 0.012 * uGust.x, f.y * 0.10 + uGust.w * 0.16)).g - 0.5;
    got += (mist * 0.7 + 0.03 + flash * 0.25) * (s + sheet * 0.22) * air * (0.3 + 0.45 * uSky.y);
  }
  if (uSky.z > 0.01) {
    float s = flakes(f, 7.0, 0.35, 1.0) * 0.5 + flakes(f, 13.0, 0.5, 2.0) * 0.6 + flakes(f, 24.0, 0.7, 3.0) * 0.6 + flakes(f, 43.0, 0.9, 4.0) * 0.5;
    got = mix(got, mist * 0.5 + 0.42 * (0.85 + 0.15 * uHour.x), clamp(s * air * 0.8, 0.0, 0.85));
  }
  return got;
}`;

let noise: THREE.DataTexture | null = null;
/** Two soft tiling noises, made once and only when there is weather to draw. */
export function noiseTexture(): THREE.DataTexture {
  if (noise) return noise;
  const N = 256, data = new Uint8Array(N * N * 4), fade = (t: number) => t * t * (3 - 2 * t);
  let seed = 7;
  const r = () => ((seed = (seed * 16807) % 2147483647), seed / 2147483647);
  for (let ch = 0; ch < 2; ch++) {
    const sum = new Float32Array(N * N);
    for (let o = 0, n = 4, a = 0.5; o < 6; o++, n *= 2, a *= 0.52) {
      const grid = Float32Array.from({ length: n * n }, r), s = n / N;
      for (let y = 0; y < N; y++)
        for (let x = 0; x < N; x++) {
          const i = Math.floor(x * s), j = Math.floor(y * s), fx = fade(x * s - i), fy = fade(y * s - j), i1 = (i + 1) % n, j1 = ((j + 1) % n) * n;
          const v = (grid[j * n + i]! * (1 - fx) + grid[j * n + i1]! * fx) * (1 - fy) + (grid[j1 + i]! * (1 - fx) + grid[j1 + i1]! * fx) * fy;
          // Folded, so it billows like cloud and not like smoke.
          sum[y * N + x]! += a * (ch ? v : 1 - Math.abs(2 * v - 1) * 0.9);
        }
    }
    let lo = Infinity, hi = -Infinity;
    for (const v of sum) {
      lo = Math.min(lo, v);
      hi = Math.max(hi, v);
    }
    sum.forEach((v, i) => (data[i * 4 + ch] = ((v - lo) / (hi - lo)) * 255));
  }
  noise = new THREE.DataTexture(data, N, N);
  noise.wrapS = noise.wrapT = THREE.RepeatWrapping;
  noise.magFilter = THREE.LinearFilter;
  noise.minFilter = THREE.LinearMipmapLinearFilter;
  noise.generateMipmaps = true;
  noise.needsUpdate = true;
  return noise;
}
