/**
 * Worlds made for one book or one series (#1393; Nikita, of the shared ones: "These generic ones are all boring"). Each is our own picture of
 * the kind of story it is, from its public description: never its people, its creatures or a scene out of it. `solid` is a shape
 * that stands in the air, walked to by its distance; `skin` is its colour, and `gOwn` the light it gives off.
 */
export type Own = "sand" | "beast" | "fleet";
interface Solid { solid: string; skin: string }

const SMIN = "float smin(float a, float b, float k) { float h = clamp(.5 + .5 * (b - a) / k, 0., 1.); return mix(b, a, h) - k * h * (1. - h); }\n float egg(vec3 p, vec3 r) { float k = length(p / r); return k * (k - 1.) / max(length(p / (r * r)), 1e-4); }\n float rod(vec3 p, vec3 a, vec3 b, float r, float s) { vec3 q = p - a, d = b - a; float h = clamp(dot(q, d) / dot(d, d), 0., 1.); return length(q - d * h) - mix(r, s, h); }\n";

export const SOLIDS: Record<Own, Solid> = {
  // Two moons over the dunes.
  sand: {
    solid: `const vec3 M1 = vec3(.108, .272, -.105), M2 = vec3(.058, .305, -.12);
    float solid(vec3 p) { return min(length(p - M1) - .021 * uUp, length(p - M2) - .0095 * uUp); }`,
    skin: `vec3 skin(vec3 p, vec3 n) { vec3 c = length(p - M1) < .03 ? vec3(1.0, .74, .52) : vec3(.72, .74, .86); float s = N(p * 34.).y; gOwn = c * .16; return c * (.45 + .8 * smoothstep(.2, .6, s)); }`,
  },
  // A thing of smoke and horn that comes up out of the ground behind him, and lunges.
  beast: {
    solid: `vec3 lunge() { float k = pow(.5 + .5 * sin(uT * .95), 5.); return vec3(.034 * sin(uT * .5), .165 + .010 * sin(uT * 1.1) - .040 * k, -.045 + .062 * k); }
    float gape() { return .35 + .65 * pow(.5 + .5 * sin(uT * .95 + .5), 3.); }
    float solid(vec3 p) {
      vec3 c = lunge() - vec3(0., (1. - uUp) * .24, 0.), q = p - c; float turn = .35 * sin(uT * .5), s = sin(turn), k = cos(turn); q.xz = mat2(k, -s, s, k) * q.xz; float open = gape();
      vec3 m = vec3(abs(q.x), q.yz);
      float d = egg(q, vec3(.050, .038, .050)); d = smin(d, egg(q - vec3(0., -.006, .044), vec3(.027, .016, .052)), .016);
      // Brows, cheeks, and the pits its eyes burn in.
      d = smin(d, rod(m, vec3(.006, .012, .054), vec3(.046, .036, .022), .0085, .006), .007); d = max(d, -(length(m - vec3(.023, .012, .046)) - .0085));
      vec3 j = q - vec3(0., -.018, .008); float a = -.62 * open; j.yz = mat2(cos(a), sin(a), -sin(a), cos(a)) * j.yz; d = min(d, smin(egg(j - vec3(0., -.010, .036), vec3(.025, .008, .050)), egg(j - vec3(0., -.006, 0.), vec3(.034, .014, .022)), .012));
      // Horns, swept back and up, and teeth.
      float h = rod(m, vec3(.034, .026, -.004), vec3(.066, .052, -.022), .0115, .0085); h = min(h, rod(m, vec3(.066, .052, -.022), vec3(.084, .092, -.014), .0085, .0055)); h = min(h, rod(m, vec3(.084, .092, -.014), vec3(.074, .122, .012), .0055, .0012)); d = smin(d, h, .006);
      for (int i = 0; i < 4; i++) { float f = float(i); vec3 r = vec3(.023 - f * .0042, -.016, .046 + f * .0130); d = min(d, rod(m, r, r + vec3(0., -.015 - .008 * step(2.5, f), .001), .0036, .0005)); vec3 l = vec3(abs(j.x), j.yz) - vec3(.020 - f * .0036, -.004, .046 + f * .0120); d = min(d, rod(l, vec3(0.), vec3(0., .015, .002), .0030, .0004)); }
      // Claws over both edges of the book.
      vec3 w = vec3(abs(p.x), p.y - .010 + (1. - uUp) * .2, p.z); for (int i = 0; i < 4; i++) { float f = float(i); vec3 a0 = vec3(.128, .030, .010 + f * .017), a1 = a0 + vec3(.012, .012, .014), a2 = a1 + vec3(-.006, -.034, .016); d = min(d, min(rod(w, a0, a1, .0085, .007), rod(w, a1, a2, .0065, .0008))); }
      d = min(d, rod(w, vec3(.118, .085, -.07), vec3(.134, .026, .034), .014, .017));
      return (d + (N(p * 11.).x - .5) * .007) * .75;
    }`,
    skin: `vec3 skin(vec3 p, vec3 n) {
      vec3 c = lunge(), q = p - c; float turn = .35 * sin(uT * .5), s = sin(turn), k = cos(turn); q.xz = mat2(k, -s, s, k) * q.xz; vec3 m = vec3(abs(q.x), q.yz);
      float eye = smoothstep(.0105, .0055, length((m - vec3(.023, .0095 , .045)) * vec3(.8, 1.5, 1.))), maw = smoothstep(.035, .0, length(q - vec3(0., -.024, .018))), vein = smoothstep(.93, 1., 1. - abs(2. * N(p * 5.5 + .3).x - 1.));
      gOwn = vec3(.5, 3.8, 3.0) * eye * 1.3 + vec3(3.4, .9, .2) * maw * (.6 + .4 * sin(uT * 7.)) + vec3(.06, .9, .75) * vein * .35 * smoothstep(.02, -.03, q.z);
      float bone = smoothstep(.055, .09, m.y + m.x * .4) + smoothstep(-.017, -.020, q.y) * smoothstep(-.040, -.034, q.y) * smoothstep(.040, .046, q.z); return mix(vec3(.040, .043, .070), vec3(.50, .43, .33), clamp(bone, 0., 1.));
    }`,
  },
  // Three ships over a planet: one of ours, and two that are not.
  fleet: {
    solid: `vec3 ours() { return vec3(-.045 + .040 * sin(uT * .30), .118 + .006 * sin(uT * .8), .050); }
    vec3 them(float i) { return i < .5 ? vec3(.060 + .040 * sin(uT * .23 + 1.), .222 + .008 * sin(uT * .5), -.060) : vec3(-.085 + .035 * sin(uT * .27 + 3.), .262 + .006 * cos(uT * .4), -.095); }
    float hull(vec3 q, float s) {
      // Long and grown rather than built: a spine, a belly, two pods on arms.
      vec3 m = vec3(q.x, q.y, abs(q.z)) / s; float d = egg(m, vec3(.062, .0125, .0165)); d = smin(d, egg(m - vec3(-.030, .006, 0.), vec3(.026, .013, .013)), .008); d = smin(d, rod(m, vec3(-.026, .0, .008), vec3(-.040, -.003, .030), .0045, .003), .005); d = min(d, egg(m - vec3(-.040, -.003, .031), vec3(.024, .0062, .0062))); d = min(d, rod(m, vec3(.03, -.004, 0.), vec3(.074, -.007, 0.), .0032, .0008));
      return (d + (N(m * 26.).y - .4) * .0024) * s;
    }
    float claw(vec3 q, float s) { vec3 m = vec3(q.x, q.y, abs(q.z)) / s; float d = egg(m, vec3(.034, .014, .020)); d = smin(d, rod(m, vec3(.0, .0, .014), vec3(-.034, .010, .044), .0085, .006), .012); d = smin(d, rod(m, vec3(-.034, .010, .044), vec3(-.082, -.002, .026), .006, .0008), .006); return (d + (N(m * 20.).y - .4) * .003) * s; }
    float solid(vec3 p) { float up = max(uUp, .02); return min(hull(p - ours(), up), min(claw(p - them(0.), 1.15 * up), claw(p - them(1.), .8 * up))) * .85; }`,
    skin: `vec3 skin(vec3 p, vec3 n) {
      vec3 q = p - ours(); bool mine = length(q) < .085 && p.z > 0.; float seam = smoothstep(.90, .99, 1. - abs(2. * N(p * 15.).x - 1.)), port = step(.86, hash(floor(p.xy * 460.))) * smoothstep(.006, .002, abs(q.y - .002));
      gOwn = mine ? vec3(2.6, 1.9, 1.0) * port * .8 + vec3(.5, 1.2, 3.4) * smoothstep(-.054, -.064, q.x) : vec3(2.8, .12, .25) * pow(seam, 2.) * .8; return mine ? mix(vec3(.17, .19, .21), vec3(.62, .22, .03), step(.02, q.x) * step(q.x, .028)) : vec3(.060, .035, .080);
    }`,
  },
};
for (const s of Object.values(SOLIDS)) s.solid = SMIN + s.solid;

export const OWN_WORLDS: Record<Exclude<Own, "sand">, string> = {
  beast: `
    const vec3 SKY = vec3(.008, .012, .024), SUNC = vec3(.055, .070, .125), LIT = vec3(.95, 1.05, 1.5), DARK = vec3(.045, .055, .10);
    float air(vec3 p, inout vec3 glow) {
      // Its body: smoke, boiling up out of the crack it came through and trailing off its shoulders.
      float up = clamp(p.y / .19, 0., 1.); vec2 n = N(vec3(p.x * 6.5, p.y * 5.5 - uT * .10, p.z * 6.5)), m = N(vec3(p.x * 15., p.y * 13. - uT * .28, p.z * 15.));
      vec2 c = vec2(.034 * sin(uT * .5) * up, -.075 + .02 * up); float r = length((p.xz - c) * vec2(.85, 1.25)), R = (.050 + .050 * sin(up * 2.7)) * uUp * smoothstep(1.18, .92, p.y / .19);
      float d = clamp((R - r) / .030 + (n.y - .5) * 2.4 + (m.y - .5) * 1.4, 0., 1.) * step(p.y, .24);
      // Mist over the stones.
      d += .22 * smoothstep(.03, .0, p.y - land0(p.xz)) * smoothstep(.45, .75, n.x + .1);
      glow += vec3(.10, 1.25, 1.05) * d * smoothstep(.55, .8, m.x) * smoothstep(.16, .02, p.y) * .55 + vec3(.5, .8, 1.5) * uFlash * d * .5;
      // The moon behind it.
      return d;
    }
    vec3 land(vec3 p, vec3 n, float h, float g) {
      // Old paving, broken, with something lit underneath.
      vec2 q = p.xz + (N(vec3(p.xz * 5., .4)) - .5) * .012; float crack = smoothstep(.90, .985, 1. - abs(2. * N(vec3(q * 5.2, .72)).x - 1.)), r = length(p.xz * vec2(1., 1.2) - vec2(0., -.07)), ring = exp(-pow((length(p.xz - vec2(-.062, .083)) - .038) * 420., 2.));
      gOwn = vec3(.10, 2.2, 1.8) * pow(crack, 2.) * (.14 + 1.5 * exp(-r * 20.)) * (.75 + .25 * sin(uT * 2.2)) + vec3(2.6, 1.7, .45) * ring * (.5 + .5 * sin(atan(p.z - .083, p.x + .062) * 9. + uT * 2.)); return mix(vec3(.09, .10, .11), vec3(.20, .22, .21), g) * (1. - .6 * crack);
    }`,
  fleet: `
    const vec3 SKY = vec3(.02, .03, .06), SUNC = vec3(.40, .40, .46), LIT = vec3(2.1, 1.95, 1.75), DARK = vec3(.05, .07, .13);
    float blast(vec3 p, float i, inout vec3 glow) {
      float s = uT * .42 + i * .37, k = fract(s), id = floor(s) + i * 17.; vec3 c = them(step(.5, hash(vec2(id, 3.)))) + (vec3(hash(vec2(id, 1.)), hash(vec2(id, 2.)), hash(vec2(id, 5.))) - .5) * vec3(.07, .03, .04); float r = length(p - c), R = .034 * sqrt(k); vec2 n = N(p * 13. + id * .3); float d = clamp((R - r) / .009 + (n.y - .5) * 2.6, 0., 1.) * (1. - k) * step(r, .06) * uUp;
      glow += mix(vec3(5., 2.4, .8), vec3(1.6, .30, .08), smoothstep(.05, .6, k + (n.x - .5) * .5)) * d * (1. - k) * 2.6; return d * .5;
    }
    void shot(vec3 p, vec3 a, vec3 b, float s, vec3 c, inout vec3 glow) { vec3 d = b - a; float l = length(d); d /= l; float k = fract(s) * 1.25 - .1, y = dot(p - a, d), r = length(p - a - d * y); glow += c * exp(-r * r * 260000.) * exp(-pow((y - k * l) * 75., 2.)) * step(0., y) * step(y, l) * uUp; }
    float air(vec3 p, inout vec3 glow) {
      float over = p.y - land0(p.xz), rim = exp(-max(over, 0.) / .008) * smoothstep(1., .8, edge(p.xz)); glow += vec3(.10, .42, 1.3) * rim * .30;
      // Weather, a long way down.
      float d = .55 * smoothstep(.010, .004, abs(over - .006)) * smoothstep(.52, .72, N(vec3(p.x * 5. + uT * .006, .3, p.z * 7.)).y + .12 * N(p * 21.).x);
      vec3 o = ours(); o.x += .04;
      d += blast(p, 0., glow) + blast(p, 1.3, glow);
      shot(p, o, them(0.), uT * 1.1, vec3(.8, 3.2, 1.3) * 5., glow); shot(p, o, them(1.), uT * 1.1 + .5, vec3(.8, 3.2, 1.3) * 5., glow); shot(p, them(0.), ours() + vec3(.0, .012, -.02), uT * .8 + .3, vec3(4., .5, .9) * 5., glow); shot(p, them(1.), ours() + vec3(.03, .012, -.02), uT * .8 + .8, vec3(4., .5, .9) * 5., glow);
      // What pushes ours along.
      vec3 q = p - ours(); float back = -q.x - .058; glow += vec3(.5, 1.3, 3.6) * step(0., back) * (exp(-back * 34.) * exp(-(q.y * q.y + pow(abs(q.z) - .028, 2.)) * 42000.) + .8 * exp(-back * 44.) * exp(-dot(q.yz, q.yz) * 26000.)) * uUp * (.85 + .15 * sin(uT * 40.));
      return d;
    }
    vec3 land(vec3 p, vec3 n, float h, float g) {
      float c = N(vec3(p.xz * 3.1 + uT * .0012, .22)).x * .7 + N(vec3(p.xz * 9., .5)).x * .3, dry = smoothstep(.49, .53, c), night = smoothstep(.02, .10, p.x), town = step(.955, hash(floor(p.xz * 700.))) * smoothstep(.5, .56, c);
      gOwn = vec3(2.4, 1.4, .5) * town * night; return mix(vec3(.015, .085, .20), mix(vec3(.10, .20, .07), vec3(.36, .28, .16), smoothstep(.55, .66, c)), dry) * (1. - .75 * night);
    }`,
};
