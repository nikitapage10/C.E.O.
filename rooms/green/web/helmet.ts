import { BoxGeometry, BufferGeometry, Color, Float32BufferAttribute, Mesh, MeshBasicMaterial, MeshStandardMaterial, PMREMGenerator, Scene, SphereGeometry, TubeGeometry, Vector3, CatmullRomCurve3, type Texture, type WebGLRenderer } from "three";

/**
 * A football helmet drawn in code, one per starter on the Green's field (bowl.ts): a shell in his NFL team's colours with
 * its stripe, the opening cut and its edge rolled, and a metal facemask in gold (yours) or steel (theirs). It faces +x.
 */

/** Each NFL team's shell and stripe. Colours only: no logos, no wordmarks. */
export const TEAM_COLORS: Record<string, [number, number]> = {
  ARI: [0xe8e6e1, 0x97233f],
  ATL: [0x16171a, 0xc0203a],
  BAL: [0x231a6b, 0x9e7c0c],
  BUF: [0xeef0f4, 0xc60c30],
  CAR: [0x9ea6ad, 0x0085ca],
  CHI: [0x0f1c33, 0xc83803],
  CIN: [0xf2551d, 0x111111],
  CLE: [0xf0480f, 0x3a1d00],
  DAL: [0x9aa6b4, 0x12346b],
  DEN: [0x10264f, 0xfb4f14],
  DET: [0x9fb0bd, 0x0076b6],
  GB: [0xf0b323, 0x1f4a35],
  HOU: [0x0b2440, 0xb0162e],
  IND: [0xeef1f5, 0x1a4a8c],
  JAX: [0x111417, 0x0b8094],
  KC: [0xd21a35, 0xffc233],
  LAC: [0xeef1f5, 0xffc20e],
  LAR: [0x1446a6, 0xffc72c],
  LV: [0xaab2b8, 0x0c0c0c],
  MIA: [0xeef1f4, 0x0a939b],
  MIN: [0x562d92, 0xffc62f],
  NE: [0xaeb6bd, 0xc60c30],
  NO: [0xc8b078, 0x121212],
  NYG: [0x15347f, 0xb01b30],
  NYJ: [0x176b4e, 0xf2f4f3],
  PHI: [0x0d5560, 0xb4bcc0],
  PIT: [0x15171a, 0xffb612],
  SEA: [0x10264a, 0x69be28],
  SF: [0xb99b5e, 0xb0141c],
  TB: [0x8f8a83, 0xd01c10],
  TEN: [0x1b3560, 0x5a9fe0],
  WAS: [0x6b1f1f, 0xffb612],
};

/** The shell's own ball, longer front to back and narrower across; the material cuts the face and the neck out of it. */
export function helmetGeometry(): SphereGeometry {
  const g = new SphereGeometry(1, 48, 32);
  g.scale(1.14, 1.02, 0.94);
  return g;
}

/** Two bars curved round the face, the posts that hold them, and the nose guard: one mesh. */
export function facemask(): BufferGeometry {
  const bar = (pts: [number, number, number][], r = 0.055) => new TubeGeometry(new CatmullRomCurve3(pts.map((p) => new Vector3(...p))), 18, r, 7);
  const round = (y: number, out: number, back: number, w = 0.86): [number, number, number][] => [
    [back, y + 0.04, w],
    [0.86 * out, y, 0.66],
    [1.34 * out, y, 0.26],
    [1.34 * out, y, -0.26],
    [0.86 * out, y, -0.66],
    [back, y + 0.04, -w],
  ];
  const parts = [
    bar(round(-0.1, 1, 0.34)),
    bar(round(-0.36, 1.02, 0.5, 0.8)),
    bar(round(-0.62, 0.98, 0.52, 0.7)),
    ...[-0.27, 0.27].map((z) => bar([[1.35, -0.08, z], [1.39, -0.36, z], [1.32, -0.64, z]], 0.05)),
    bar([[1.06, 0.34, 0], [1.3, 0.16, 0], [1.4, -0.1, 0]], 0.05),
  ];
  const pos: number[] = [];
  const nor: number[] = [];
  for (const p of parts) {
    const n = p.toNonIndexed();
    pos.push(...(n.attributes.position!.array as Float32Array));
    nor.push(...(n.attributes.normal!.array as Float32Array));
    n.dispose();
    p.dispose();
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new Float32BufferAttribute(nor, 3));
  return g;
}

export type HelmetMaterial = MeshStandardMaterial & { paint: (shell: number, stripe: number, light: number) => void };

/** The shell's paint: glossy, its stripe and ear hole drawn on, the opening cut with a rolled edge, the padding dark inside. */
export function helmetMaterial(env: Texture): HelmetMaterial {
  const stripe = { value: new Color(0xffffff) };
  const light = { value: 1 };
  const m = new MeshStandardMaterial({ color: 0xffffff, roughness: 0.24, metalness: 0.35, envMap: env, envMapIntensity: 1.15, side: 2 }) as HelmetMaterial;
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uStripe = stripe;
    sh.uniforms.uLight = light;
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vHp;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvHp = position;");
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vHp; uniform vec3 uStripe; uniform float uLight;")
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
        // How far inside the shell this point is, from the face's opening and the neck's.
        float brow = .36 - vHp.y;
        float cheek = .3 + .34 * smoothstep(-.12, -.62, vHp.y);
        float face = max(-brow, cheek - vHp.x);
        float neck = vHp.y + .74 + .16 * smoothstep(-.2, -1., vHp.x);
        float edge = min(face, neck);
        if (edge < 0.) discard;
        if (!gl_FrontFacing) diffuseColor.rgb = vec3(.012);
        else {
          float w = abs(vHp.z);
          float band = smoothstep(.17, .15, w) * step(.1, vHp.y + .5);
          diffuseColor.rgb = mix(diffuseColor.rgb, uStripe, band);
          diffuseColor.rgb *= mix(1., .55, smoothstep(.19, .17, w) * (1. - band));
          float ear = length(vec2(vHp.x + .02, vHp.y + .2));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.01), smoothstep(.13, .11, ear) * step(.4, w));
          diffuseColor.rgb = mix(vec3(.03), diffuseColor.rgb, smoothstep(.03, .06, edge));
        }
        diffuseColor.rgb *= uLight;`,
      );
  };
  m.customProgramCacheKey = () => "green-helmet";
  m.paint = (shell, st, l) => {
    m.color.setHex(shell);
    stripe.value.setHex(st);
    light.value = l;
    m.envMapIntensity = 1.15 * l;
  };
  return m;
}

/** What the helmets reflect: a night sky, four banks of floodlights and the stands' warm rim. */
export function nightEnv(renderer: WebGLRenderer): Texture {
  const s = new Scene();
  s.background = new Color(0x05070d);
  const geos: BoxGeometry[] = [];
  const mats: MeshBasicMaterial[] = [];
  const lamp = (x: number, y: number, z: number, w: number, h: number, d: number, c: number, k: number) => {
    const g = new BoxGeometry(w, h, d);
    const m = new MeshBasicMaterial({ color: new Color(c).multiplyScalar(k) });
    geos.push(g);
    mats.push(m);
    const b = new Mesh(g, m);
    b.position.set(x, y, z);
    s.add(b);
  };
  for (const x of [-7, 7]) for (const z of [-6, 6]) lamp(x, 7, z, 3.4, 1.4, 3.4, 0xfff0d6, 16);
  lamp(0, 1.4, -11, 24, 1, 0.4, 0xc99a4a, 1.6);
  lamp(0, 1.4, 11, 24, 1, 0.4, 0xc99a4a, 1.6);
  lamp(0, -4, 0, 24, 0.4, 20, 0x2a4a2c, 0.5);
  const pm = new PMREMGenerator(renderer);
  const rt = pm.fromScene(s, 0.02);
  pm.dispose();
  for (const g of geos) g.dispose();
  for (const m of mats) m.dispose();
  return rt.texture;
}
