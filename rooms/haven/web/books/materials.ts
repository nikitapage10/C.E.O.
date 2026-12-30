import * as THREE from "three";

/** What the bookcase is drawn with (#1393): the covers, the light behind them, the dust and the place they stand in. */

/** One block per book: its cover in front, page edges round it, gold ones on a finished book. */
export function coverMaterial(map: THREE.Texture, tile: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uMap: { value: map }, uTile: { value: tile }, uFog: { value: new THREE.Vector2(8, 30) }, uAir: { value: new THREE.Color(0x05070c) }, uSun: { value: new THREE.Vector3(0, 0, -5) }, uWarm: { value: 0 }, uT: { value: 0 } },
    vertexShader: /* glsl */ `
      attribute vec2 aTile;
      attribute vec3 aSay;
      uniform float uTile;
      varying vec2 vUv, vAt;
      varying vec3 vN, vP, vSay, vFace;
      void main() {
        vUv = uv;
        vAt = (aTile + clamp(uv, 0.004, 0.996)) * uTile;
        vSay = aSay;
        vFace = normal;
        mat4 m = modelMatrix * instanceMatrix;
        vec4 p = m * vec4(position, 1.0);
        vP = p.xyz;
        vN = normalize(mat3(m) * normal);
        gl_Position = projectionMatrix * viewMatrix * p;
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      uniform vec2 uFog;
      uniform vec3 uAir, uSun;
      uniform float uWarm, uT;
      varying vec2 vUv, vAt;
      varying vec3 vN, vP, vSay, vFace;
      // A room of soft boxes, for what the gloss and the gold throw back.
      vec3 room(vec3 r) {
        float strip = smoothstep(0.42, 0.62, r.y) * (1.0 - smoothstep(0.78, 0.95, r.y));
        float side = smoothstep(0.55, 0.8, abs(r.x)) * smoothstep(-0.5, 0.4, r.y);
        return vec3(1.0, 0.9, 0.74) * strip * 1.5 + vec3(0.42, 0.56, 0.85) * side * 0.45 + vec3(0.05, 0.045, 0.04);
      }
      // Gold leaf: deep where it is dark, never burnt out where it catches the light.
      vec3 leaf(vec3 r, float key) {
        vec3 l = room(r);
        float b = dot(l, vec3(0.4));
        return mix(vec3(0.2, 0.1, 0.03), vec3(0.86, 0.52, 0.17), smoothstep(0.0, 0.9, b + key * 0.45)) + l * 0.1;
      }
      void main() {
        vec3 n = normalize(vN), v = normalize(cameraPosition - vP), r = reflect(-v, n);
        float key = max(0.0, dot(n, normalize(vec3(-0.25, 0.5, 0.85)))), rim = pow(1.0 - max(0.0, dot(n, v)), 3.0);
        vec3 toSun = uSun - vP;
        float sun = max(0.0, dot(n, normalize(toSun))) * uWarm * 26.0 / (6.0 + dot(toSun, toSun));
        vec3 gold = vec3(0.95, 0.62, 0.22), c;
        float edge = min(min(vUv.x, 1.0 - vUv.x), min(vUv.y, 1.0 - vUv.y));
        // Grown with the distance, so a gold edge far off is still one.
        float w = 0.018 + fwidth(vUv.x) * 0.6;
        if (vFace.z > 0.5) {
          c = texture2D(uMap, vAt).rgb;
          c = c * (0.16 + 1.02 * key) + room(r) * (0.035 + 0.35 * rim);
          float border = 1.0 - smoothstep(w, w * 1.35, edge);
          c = mix(c, leaf(r, key), border * vSay.y);
          if (vSay.x > 0.0) {
            float in_ = step(0.05, vUv.x) * step(vUv.x, 0.95), bar = in_ * step(0.035, vUv.y) * step(vUv.y, 0.07);
            float on = step((vUv.x - 0.05) / 0.9, vSay.x);
            c = mix(c, mix(vec3(0.02), vec3(1.0, 0.56, 0.16), on), bar * 0.94);
          }
          // The chosen one, lit by a lamp of its own.
          c *= 1.0 + 0.22 * vSay.z;
        } else if (vFace.z < -0.5) {
          c = mix(vec3(0.02, 0.014, 0.01), gold * 0.05, vSay.y) * (0.4 + key) + room(r) * 0.008;
        } else {
          float at = (abs(vFace.x) > 0.5 ? vUv.x : vUv.y) * 60.0, page = 0.8 + 0.2 * sin(at) * (1.0 - smoothstep(0.6, 2.0, fwidth(at)));
          c = mix(vec3(0.62, 0.56, 0.45) * page * (0.12 + 0.6 * key), leaf(r, key), max(vSay.y, 0.0));
        }
        c += gold * sun * (vFace.z > 0.5 ? 0.12 : vFace.z < -0.5 ? 0.018 : 0.3);
        float far = distance(cameraPosition, vP);
        c = mix(c, uAir, 0.86 * smoothstep(uFog.x, uFog.y, far));
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`,
  });
}

const NOISE = /* glsl */ `
  float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
  float fbm(vec2 p) { float a = 0.5, s = 0.0; for (int i = 0; i < 4; i++) { s += a * noise(p); p = p * 2.03 + 7.1; a *= 0.5; } return s; }`;

/** The light in the middle: a tall column in the tower, a sun in the orrery. Always turned to the camera. */
export function lightMaterial(sun: boolean): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { uT: { value: 0 }, uUp: { value: 0 }, uOn: { value: 0 } },
    vertexShader: "varying vec2 vUv; void main() { vUv = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      uniform float uT, uUp, uOn;
      ${NOISE}
      void main() {
        ${
          sun
            ? `float d = length(vUv), a = atan(vUv.y, vUv.x);
        float ball = 1.0 - smoothstep(0.2, 0.215, d);
        vec2 s = vUv / max(0.02, sqrt(max(0.0, 0.05 - d * d)) + 0.12);
        float fire = fbm(s * 2.6 + vec2(uT * 0.05, -uT * 0.03)) * 0.9 + fbm(s * 7.0 - uT * 0.06) * 0.5;
        float ray = 0.75 + 0.5 * fbm(vec2(a * 3.0, uT * 0.07)) * fbm(vec2(a * 9.0 + 4.0, 2.0 - uT * 0.05));
        vec3 c = mix(vec3(1.0, 0.36, 0.07), vec3(1.0, 0.86, 0.52), fire) * ball * (0.7 + 1.5 * fire) + vec3(1.0, 0.56, 0.2) * pow(max(0.0, 1.0 - d), 4.2) * ray * 0.7 * (1.0 - ball * 0.5);`
            : `float x = abs(vUv.x), up = vUv.y * 9.0 + uUp;
        float strand = 0.0;
        for (int i = 0; i < 4; i++) { float k = float(i); float at = sin(up * (0.55 + 0.1 * k) + k * 1.9 - uT * 0.35) * (0.34 + 0.1 * sin(uT * 0.13 + k)); strand += 0.011 / (0.012 + abs(vUv.x - at + 0.06 * (noise(vec2(up * 2.0, k + uT * 0.2)) - 0.5))); }
        float glow = pow(max(0.0, 1.0 - x), 3.0), ends = 1.0 - smoothstep(0.75, 1.0, abs(vUv.y));
        vec3 c = (vec3(1.0, 0.6, 0.24) * glow * (0.55 + 0.5 * fbm(vec2(vUv.x * 3.0, up * 0.5 - uT * 0.2))) + vec3(1.0, 0.8, 0.5) * strand * 0.3 * (1.0 - smoothstep(0.5, 0.95, x))) * ends;`
        }
        gl_FragColor = vec4(c * uOn, 1.0);
        #include <colorspace_fragment>
      }`,
  });
}

/** Fine gold dust: it climbs round the tower, streams over the wheel, circles in the orrery. */
export function dustMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { uT: { value: 0 }, uTurn: { value: 0 }, uMix: { value: new THREE.Vector3(1, 0, 0) }, uSize: { value: new THREE.Vector3(2, 6, 5) }, uPx: { value: 1 }, uOn: { value: 1 } },
    vertexShader: /* glsl */ `
      attribute vec4 aSeed;
      uniform float uT, uTurn, uPx;
      uniform vec3 uMix, uSize;
      varying float vA;
      void main() {
        vec4 s = aSeed;
        float a = s.x * 6.2832, wob = sin(uT * (0.2 + s.z * 0.5) + s.w * 30.0);
        float R = uSize.x + 0.5 + 1.6 * s.z * s.z + 0.15 * wob, up = fract(s.y + uT * 0.006 + 0.02 * s.w) * 2.0 - 1.0;
        float ta = floor(s.w * 3.0) * 2.094 + up * 7.0 + uT * 0.05 - uTurn + (s.x - 0.5) * 1.1;
        vec3 tower = vec3(sin(ta) * R, up * 9.0, cos(ta) * R - uSize.x);
        float wa = a + uT * 0.02 - uTurn, W = uSize.y + 0.4 + 1.5 * s.z * s.z;
        vec3 wheel = vec3((s.y - 0.5) * 9.0, sin(wa) * W, cos(wa) * W - uSize.y);
        float oa = a + uT * (0.03 + 0.05 * s.z), O = uSize.z * (0.3 + 1.1 * s.y);
        vec3 orr = vec3(sin(oa) * O, (s.w - 0.5) * 0.9 * O * 0.3 + sin(oa) * O * 0.3, cos(oa) * O - uSize.z);
        vec4 mv = viewMatrix * vec4(tower * uMix.x + wheel * uMix.y + orr * uMix.z, 1.0);
        vA = (0.25 + 0.75 * s.z) * (0.6 + 0.4 * wob) * smoothstep(1.0, 3.0, -mv.z);
        gl_PointSize = uPx * (0.03 + 0.06 * s.w * s.w) * 900.0 / -mv.z * 0.5;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      varying float vA;
      uniform float uOn;
      void main() {
        float d = length(gl_PointCoord - 0.5) * 2.0;
        gl_FragColor = vec4(vec3(1.0, 0.72, 0.36) * vA * uOn * pow(max(0.0, 1.0 - d), 2.2), 1.0);
      }`,
  });
}

/** The place itself: a finished picture behind everything, crossed into the next look's, moving a little less than the books. */
export function placeMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    uniforms: { uA: { value: null }, uB: { value: null }, uHas: { value: new THREE.Vector2(0, 0) }, uCross: { value: 0 }, uFitA: { value: new THREE.Vector4(1, 1, 0, 0) }, uFitB: { value: new THREE.Vector4(1, 1, 0, 0) }, uDim: { value: 1 } },
    vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 1.0, 1.0); }",
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      uniform sampler2D uA, uB;
      uniform vec2 uHas;
      uniform vec4 uFitA, uFitB;
      uniform float uCross, uDim;
      vec3 see(sampler2D m, vec4 f, float has) {
        vec3 plain = mix(vec3(0.012, 0.011, 0.014), vec3(0.05, 0.035, 0.022), pow(max(0.0, 1.0 - length(vUv - vec2(0.5, 0.45)) * 1.3), 2.0));
        return has > 0.5 ? texture2D(m, (vUv - 0.5) * f.xy + 0.5 + f.zw).rgb : plain;
      }
      void main() {
        vec3 c = mix(see(uA, uFitA, uHas.x), see(uB, uFitB, uHas.y), uCross) * uDim;
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`,
  });
}
