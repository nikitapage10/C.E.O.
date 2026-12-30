/** Shapes, creatures' parts and air that the books' own scenes are put together from (scene.ts), in GLSL. What a scene doesn't use costs nothing. */
export const KIT = `
  mat2 rot(float a) { float s = sin(a), c = cos(a); return mat2(c, -s, s, c); }
  float smin(float a, float b, float k) { float h = clamp(.5 + .5 * (b - a) / k, 0., 1.); return mix(b, a, h) - k * h * (1. - h); }
  float smax(float a, float b, float k) { return -smin(-a, -b, k); }
  float egg(vec3 p, vec3 r) { float k = length(p / r); return k * (k - 1.) / max(length(p / (r * r)), 1e-4); }
  float rod(vec3 p, vec3 a, vec3 b, float r, float s) { vec3 q = p - a, d = b - a; float h = clamp(dot(q, d) / dot(d, d), 0., 1.); return length(q - d * h) - mix(r, s, h); }
  float slab(vec3 p, vec3 b, float r) { vec3 q = abs(p) - b + r; return length(max(q, 0.)) + min(max(q.x, max(q.y, q.z)), 0.) - r; }
  float ring(vec3 p, float R, float r) { return length(vec2(length(p.xz) - R, p.y)) - r; }
  float drum(vec3 p, float r, float h, float e) { vec2 d = vec2(length(p.xz) - r, abs(p.y) - h) + e; return min(max(d.x, d.y), 0.) + length(max(d, 0.)) - e; }
  float cone(vec3 p, float r, float h) { float k = length(p.xz); vec2 n = normalize(vec2(h, r)); return max(dot(vec2(k - r, p.y), n), -p.y); }
  // A bent limb through three points.
  float limb(vec3 p, vec3 a, vec3 b, vec3 c, float r0, float r1, float r2) { return min(rod(p, a, b, r0, r1), rod(p, b, c, r1, r2)); }
  // A long curved horn or tentacle: from a, going along b, curling toward c.
  float curl(vec3 p, vec3 a, vec3 b, vec3 c, float r0, float r1) { float d = 1e3; vec3 o = a; for (int i = 1; i < 7; i++) { float t = float(i) / 6.; vec3 q = mix(mix(a, b, t), mix(b, c, t), t); d = min(d, rod(p, o, q, mix(r0, r1, t - .1667), mix(r0, r1, t))); o = q; } return d; }
  // A thin leathery sail between three points, like a wing's.
  float sail(vec3 p, vec3 a, vec3 b, vec3 c, float r) { vec3 ba = b - a, cb = c - b, ac = a - c, n = cross(ba, ac), pa = p - a, pb = p - b, pc = p - c; float s = sign(dot(cross(ba, n), pa)) + sign(dot(cross(cb, n), pb)) + sign(dot(cross(ac, n), pc)); return (s < 2. ? sqrt(min(min(dot(ba * clamp(dot(ba, pa) / dot(ba, ba), 0., 1.) - pa, ba * clamp(dot(ba, pa) / dot(ba, ba), 0., 1.) - pa), dot(cb * clamp(dot(cb, pb) / dot(cb, cb), 0., 1.) - pb, cb * clamp(dot(cb, pb) / dot(cb, cb), 0., 1.) - pb)), dot(ac * clamp(dot(ac, pc) / dot(ac, ac), 0., 1.) - pc, ac * clamp(dot(ac, pc) / dot(ac, ac), 0., 1.) - pc))) : abs(dot(n, pa)) / length(n)) - r; }
  float veins(vec3 p, float k) { return smoothstep(k, 1., 1. - abs(2. * N(p).x - 1.)); }
  float bump(vec3 p, float f, float a) { return (N(p * f).y - .45) * a; }

  /* air */
  vec3 orb(vec3 p, vec3 c, float r) { vec3 q = p - c; return vec3(exp(-dot(q, q) / (r * r))); }
  // Low mist over the ground, drifting along x.
  float mist(vec3 p, float high, float fast) { return smoothstep(high, 0., p.y - land0(p.xz)) * smoothstep(.40, .78, N(vec3(p.x * 6. - uT * fast, p.y * 14., p.z * 8. + uT * fast * .3)).x + .14 * N(p * 19.).y); }
  // A bank of cloud between two heights; thicker with k.
  float bank(vec3 p, float lo, float hi, float k, float fast) { float m = smoothstep(lo, mix(lo, hi, .35), p.y) * smoothstep(hi, mix(hi, lo, .35), p.y); return clamp(m * 1.3 + (N(vec3(p.x * 5. - uT * fast, p.y * 7., p.z * 5.)).y - 1. + k) * 2.4 * step(.001, m) + (N(p * 15. - vec3(uT * fast * 2., 0., 0.)).y - .5) * .9 * step(.001, m), 0., 1.) * step(.001, m); }
  // Cloud standing at the back, like a storm coming.
  float wall(vec3 p, float z, float high, float fast) { float into = (z + .05 * cos(p.x * 12.) - p.z) / .035, top = (high * (1. - 9. * p.x * p.x) * uUp - p.y) / .05; return clamp(min(into, top) + (N(vec3(p.x * 4.6 + uT * fast, p.y * 4.6 - uT * fast, p.z * 4.6)).y - .5) * 2.5 + (N(p * 15. - vec3(0., uT * fast * 2.5, 0.)).y - .5) - .1, 0., 1.); }
  // Smoke or steam going up from a place, wider as it goes.
  float plume(vec3 p, vec3 at, float r0, float r1, float high, float fast) { float y = (p.y - at.y) / high; vec2 c = at.xz + vec2(.02 * sin(y * 5. + uT * .6), .012 * cos(y * 4.)) * y; float R = mix(r0, r1, clamp(y, 0., 1.)); return clamp((R - length(p.xz - c)) / (.005 + R * .4) + (N(vec3(p.x * 9., p.y * 8. - uT * fast, p.z * 9.)).y - .5) * 2.8 + (N(vec3(p.x * 21., p.y * 18. - uT * fast * 2.2, p.z * 21.)).y - .5) * 1.2, 0., 1.) * step(0., y) * smoothstep(1., .7, y) * uUp; }
  // Fire, licking up from a place: add it to glow.
  vec3 fire(vec3 p, vec3 at, float r, float high) { float y = (p.y - at.y) / high; vec2 n = N(vec3(p.x * 13., p.y * 9. - uT * .7, p.z * 13.)); float R = r * (1. - y) * (.6 + .8 * n.x); float d = smoothstep(R, R * .3, length(p.xz - at.xz + .012 * (n - .5))) * smoothstep(-.02, .06, y) * step(y, 1.); return mix(vec3(4.6, 2.3, .6), vec3(3., .5, .06), clamp(y * 1.4, 0., 1.)) * d * uUp; }
  // A line of light between two places, running along itself.
  float bolt(vec3 p, vec3 a, vec3 b, float r) { vec3 q = p - a, d = b - a; float h = clamp(dot(q, d) / dot(d, d), 0., 1.); vec3 k = q - d * h; k += (N(vec3(h * 3., uT * 1.7, a.x * 9.)).xyx - .5) * .03 * sin(h * 3.1416); return exp(-dot(k, k) / (r * r)); }
  float beam(vec3 p, vec3 a, vec3 b, float r) { vec3 q = p - a, d = b - a; float h = clamp(dot(q, d) / dot(d, d), 0., 1.); vec3 k = q - d * h; return exp(-dot(k, k) / (r * r)); }
  float shot(vec3 p, vec3 a, vec3 b, float s) { vec3 d = b - a; float l = length(d); d /= l; float k = fract(s) * 1.25 - .1, y = dot(p - a, d), r = length(p - a - d * y); return exp(-r * r * 260000.) * exp(-pow((y - k * l) * 75., 2.)) * step(0., y) * step(y, l) * uUp; }
  // A curtain of northern light.
  float aurora(vec3 p, float z, float lo) { float w = p.z - z + .038 * sin(p.x * 17. + uT * .22) + .014 * sin(p.x * 43. - uT * .3), up = clamp((p.y - lo) / .14, 0., 1.); return exp(-w * w * 5200.) * smoothstep(0., .12, up) * pow(1. - up, 1.1) * smoothstep(.40, .78, .45 + .55 * N(vec3(p.x * 9. + uT * .03, .2, uT * .02)).x) * uUp; }
  // Sun through leaves or windows out of the picture.
  float rays(vec3 p, float lean) { float a = p.x + p.y * lean; return smoothstep(.52, .8, N(vec3(a * 7.5, uT * .012, p.z * 3.)).x + .08) * smoothstep(.33, .1, p.y) * uUp; }
  float stars(vec2 q, float k) { return step(k, hash(floor(q * 900.))) * hash(floor(q * 900.) + 7.); }
  float rain(vec3 p, float fast) { return smoothstep(.55, .8, N(vec3(p.x * 24., p.y * 1.1 + uT * fast, p.z * 24.)).x); }
`;
