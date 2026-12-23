import * as THREE from "three";

/**
 * The turret's sweep: one line of light going round from the vacuum, as far as it can really see. How far that is comes
 * from the home's own walls (`sees`, pure and tested); every material that should catch it goes through `catch_`.
 */
export type Wall = readonly [number, number, number, number];

/** How far one can see from (x, z) in each of `n` directions, the first along +x and turning toward +z, up to `far`. */
export function sees(walls: readonly Wall[], x: number, z: number, n: number, far: number, out = new Float32Array(n)): Float32Array {
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2, dx = Math.cos(a), dz = Math.sin(a);
    let best = far;
    for (const [ax, az, bx, bz] of walls) {
      const ex = bx - ax, ez = bz - az, det = dx * ez - dz * ex;
      if (Math.abs(det) < 1e-9) continue;
      const px = ax - x, pz = az - z, t = (px * ez - pz * ex) / det, u = (px * dz - pz * dx) / det;
      if (t > 0 && t < best && u >= -0.001 && u <= 1.001) best = t;
    }
    out[i] = best;
  }
  return out;
}

const RAYS = 720, FAR = 60;

export class Lidar {
  private seen = new Float32Array(RAYS);
  private tex = new THREE.DataTexture(this.seen, RAYS, 1, THREE.RedFormat, THREE.FloatType);
  private uni = { uSeen: { value: this.tex }, uFrom: { value: new THREE.Vector2(1e4, 1e4) }, uTurn: { value: 0 }, uLit: { value: 0 } };

  constructor(private walls: readonly Wall[]) {}

  /** Where the turret is, which way the light points, and how strong it is (0 none). */
  set(x: number, z: number, turn: number, lit: number) {
    const f = this.uni.uFrom.value;
    if (lit > 0.001 && Math.hypot(f.x - x, f.y - z) > 0.02) {
      f.set(x, z);
      sees(this.walls, x, z, RAYS, FAR, this.seen);
      this.tex.needsUpdate = true;
    }
    this.uni.uTurn.value = turn;
    this.uni.uLit.value = lit;
  }

  /** Lets a material catch the light, on top of whatever else is done to its shader. */
  catch_<T extends THREE.MeshStandardMaterial>(mat: T, k = 1): T {
    const was = mat.onBeforeCompile;
    mat.onBeforeCompile = (sh, gl) => {
      was.call(mat, sh, gl);
      Object.assign(sh.uniforms, this.uni);
      sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vLidar;").replace("#include <project_vertex>", `#include <project_vertex>
        {
          vec4 lp = vec4(transformed, 1.);
          #ifdef USE_INSTANCING
            lp = instanceMatrix * lp;
          #endif
          vLidar = (modelMatrix * lp).xyz;
        }`);
      sh.fragmentShader = sh.fragmentShader
        .replace("#include <common>", "#include <common>\nvarying vec3 vLidar;\nuniform sampler2D uSeen;\nuniform vec2 uFrom;\nuniform float uTurn, uLit;")
        .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
          if (uLit > .001) {
            vec2 to = vLidar.xz - uFrom;
            float far = length(to), at = atan(to.y, to.x) / 6.2831853, cell = fract(at) * ${RAYS}.;
            float see = mix(texelFetch(uSeen, ivec2(int(cell) % ${RAYS}, 0), 0).r, texelFetch(uSeen, ivec2((int(cell) + 1) % ${RAYS}, 0), 0).r, fract(cell));
            // Behind the line the light dies away; what it struck stays bright a little longer.
            float ago = fract(uTurn - at), hit = exp(-pow((far - see) * 2.4, 2.));
            float open = 1. - smoothstep(see + .04, see + .15, far);
            float line = exp(-ago * 130.) * 1.5 + exp(-ago * 8.) * .2;
            totalEmissiveRadiance += vec3(1., .62, .2) * uLit * open * (line / (1. + far * .07) + hit * (exp(-ago * 6.) * .55 + .03)) * ${k.toFixed(2)};
          }`);
    };
    // Two materials with different strengths must not share one compiled shader.
    const key = mat.customProgramCacheKey?.bind(mat);
    mat.customProgramCacheKey = () => `${key?.() ?? ""}|lidar${k}`;
    return mat;
  }

  dispose() {
    this.tex.dispose();
  }
}
