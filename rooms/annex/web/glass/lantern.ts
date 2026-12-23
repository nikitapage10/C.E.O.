import { BufferAttribute, BufferGeometry, Color, LatheGeometry, MeshStandardMaterial, TorusGeometry, Vector2, type IUniform } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

/**
 * A job's lantern (#1375): a gourd of ribbed glass with a flame standing in it, held in a small brass cage. Two shapes,
 * each drawn once for all of them: the glass (tinted by what the job is) and the cage.
 */

/** The gourd, one unit in radius, hanging from y = 1.2. */
const SKIN = [[0.3, -1.12], [0.62, -1.0], [0.88, -0.66], [1, -0.2], [0.97, 0.22], [0.8, 0.62], [0.54, 0.92], [0.34, 1.08]] as const;

export function lanternGlass(few: boolean): BufferGeometry {
  return new LatheGeometry(SKIN.map(([x, y]) => new Vector2(x, y)), few ? 16 : 28);
}

/** Brass: a cap, a foot with its drop, a ring round the waist, and six ribs down the glass. */
export function lanternCage(few: boolean): BufferGeometry {
  const parts: BufferGeometry[] = [];
  const lathe = (pts: [number, number][]) => parts.push(new LatheGeometry(pts.map(([x, y]) => new Vector2(x, y)), few ? 10 : 18));
  lathe([[0.42, 1.0], [0.44, 1.07], [0.3, 1.16], [0.26, 1.3], [0.1, 1.38], [0.07, 1.5], [0, 1.52]]);
  lathe([[0, -1.62], [0.05, -1.56], [0.09, -1.46], [0.04, -1.38], [0.1, -1.3], [0.36, -1.18], [0.38, -1.08], [0.3, -1.06]]);
  if (!few) {
    for (const [x, y] of [[0.99, 0.02], [0.72, 0.74], [0.72, -0.9]] as const) {
      const ring = new TorusGeometry(x + 0.02, 0.028, 5, 28);
      ring.rotateX(Math.PI / 2);
      ring.translate(0, y, 0);
      parts.push(ring);
    }
    // The ribs: a thin ribbon standing off the glass, one down each sixth of it.
    const p: number[] = [];
    const n: number[] = [];
    const uv: number[] = [];
    const ix: number[] = [];
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2;
      const cx = Math.cos(a);
      const cz = Math.sin(a);
      SKIN.forEach(([x, y], j) => {
        const b = p.length / 3;
        for (const s of [-1, 1]) {
          p.push(cx * (x + 0.035) - cz * s * 0.03, y, cz * (x + 0.035) + cx * s * 0.03);
          n.push(cx, 0, cz);
          uv.push(0, 0);
        }
        if (j) ix.push(b - 2, b, b - 1, b - 1, b, b + 1);
      });
    }
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(new Float32Array(p), 3));
    g.setAttribute("normal", new BufferAttribute(new Float32Array(n), 3));
    g.setAttribute("uv", new BufferAttribute(new Float32Array(uv), 2));
    g.setIndex(ix);
    parts.push(g);
  }
  const all = mergeGeometries(parts)!;
  for (const g of parts) g.dispose();
  return all;
}

/** Lit from inside: the flame shows through the middle of the glass and breathes, each on its own time; the ribs of the
 *  glass bend it, and the edge of the gourd falls away to its own deep colour. */
export function lanternMaterial(t: IUniform<number>): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ color: new Color(0x080808), emissive: 0xffffff, roughness: 0.12, metalness: 0, envMapIntensity: 1.3 });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uT = t;
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vGourd; varying float vOwn;")
      .replace("#include <begin_vertex>", `#include <begin_vertex>\nvGourd = position; vOwn = 0.;\n#ifdef USE_INSTANCING\n vOwn = instanceMatrix[3].x * 7. + instanceMatrix[3].z * 11.;\n#endif`);
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform float uT; varying vec3 vGourd; varying float vOwn;")
      // The tint is the light's, not the glass's.
      .replace("#include <color_fragment>", "")
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
        #ifdef USE_COLOR
          float face = max(0., dot(normalize(vNormal), normalize(vViewPosition)));
          float gore = atan(vGourd.z, vGourd.x) * 18. / 6.28318;
          float rib = abs(fract(gore) - .5) * 2.;
          float breath = .9 + .1 * sin(uT * 2.3 + vOwn) * sin(uT * 3.7 + vOwn * 1.7);
          float up = vGourd.y + .28;
          float flame = pow(face, 5.) * exp(-up * up * (up > 0. ? 1.7 : 5.)) * breath;
          float body = (.2 + .55 * pow(face, 1.6)) * mix(.62, 1., smoothstep(.0, .55, rib)) * (1. - .28 * smoothstep(-.2, 1.1, vGourd.y));
          vec3 tint = vColor.rgb;
          totalEmissiveRadiance = tint * body * breath + mix(tint, vec3(1., .93, .78) * max(tint.r, max(tint.g, tint.b)), .55) * flame * 1.9;
        #endif`,
      );
  };
  m.customProgramCacheKey = () => "lantern";
  return m;
}
