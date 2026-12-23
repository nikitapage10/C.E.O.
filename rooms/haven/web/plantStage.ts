import * as THREE from "three";
import { HOUSE_LOOK, drawArms, type House } from "./plantCrest.ts";
import type { LostKind } from "./plantLost.ts";
import { movers, weld } from "./plantWeld.ts";

/**
 * A noble's portrait (#1352): the dark stage a plant is shown on when it is opened. A plinth, a velvet curtain and the
 * house's painted banners in its colours, one beam from above with dust in it, and the noble's own regalia. Living roots
 * creep over the floor and climb the plinth, putting out leaves and the house's blossom. All drawn in code.
 * An absent noble gets their own set with no banners (plantLost.ts draws them on it), or the bare plinth if we have no
 * model of the species (`away`, `gone`); one who is gone leaves a crown on a cushion.
 */
export type StageId = House | LostKind | "away" | "gone";
export const hasHouse = (id: StageId): id is House => id in HOUSE_LOOK;
export interface Stage {
  /** Set at the plant's foot: its origin is the top of the plinth. */
  group: THREE.Group;
  /** What the camera frames, from the top of the plinth. */
  view: { y: number; w: number; h: number; yaw: number; pitch: number };
  /** How much higher the lamps hang, for a tall one. */
  lift: number;
  /** All its regalia, to turn and grow with the noble when a tale is acted out. */
  noble: THREE.Group;
  /** Where the ring for a tale's players goes (plantActs.ts). */
  ring: { y: number; floor: number; r0: number; r1: number; rim: number; eye: number; tall: number };
  /** While a tale is told: the curtain and the banners go dark and what stands on the floor steps aside, 0 to 1. */
  dim: (k: number) => void;
  /** `t` seconds since the light came up; `droop` 0 to 1, how thirsty the plant looks. */
  step: (t: number, droop: number, time: number) => void;
}

/** Per plant: the plinth's size, how high its crown sits, and the frame round it all. */
const SET: Record<StageId, { r: number; tall: number; crown: [number, number, number]; tilt: number; y: number; h: number; lift?: number }> = {
  pothos: { r: 0.105, tall: 0.62, crown: [0, 0.285, 0.02], tilt: -0.1, y: 0.0, h: 0.98 },
  philodendron: { r: 0.112, tall: 0.66, crown: [0, 0.335, 0.03], tilt: 0.06, y: 0.0, h: 1.0 },
  fig: { r: 0.21, tall: 0.26, crown: [0.0, 0.755, 0.0], tilt: -0.08, y: 0.4, h: 1.26 },
  snake: { r: 0.23, tall: 0.24, crown: [0.0, 0.62, 0.0], tilt: 0.16, y: 0.36, h: 1.2, lift: 0.2 },
  zz: { r: 0.21, tall: 0.26, crown: [0, 0.47, 0.03], tilt: 0, y: 0.23, h: 0.92 },
  strelitzia: { r: 0.25, tall: 0.2, crown: [0, 0.93, 0.0], tilt: 0.1, y: 0.56, h: 1.72, lift: 0.75 },
  monstera: { r: 0.25, tall: 0.26, crown: [0.01, 0.585, 0.02], tilt: -0.14, y: 0.31, h: 1.14, lift: 0.15 },
  palm: { r: 0.32, tall: 0.3, crown: [0, 0.062, 0.2], tilt: 0.12, y: 0.32, h: 1.3, lift: 0.2 },
  away: { r: 0.18, tall: 0.3, crown: [0, 0, 0], tilt: 0, y: 0.16, h: 0.9 },
  gone: { r: 0.18, tall: 0.3, crown: [0, 0.075, 0], tilt: 0.1, y: 0.14, h: 0.8 },
};
/** The absent have no banners, only a curtain and jewels of a colour that suits them. */
const NO_HOUSE = { cloth: "#23202c", trim: "#efe6ff", bloom: "#efe6ff" };
const LOST_LOOK: Record<LostKind, typeof NO_HOUSE> = {
  strelitzia: { cloth: "#22305e", trim: "#f4f7ff", bloom: "#f7f4ea" },
  monstera: { cloth: "#4b2a1c", trim: "#ffd08a", bloom: "#ffe2a8" },
  palm: { cloth: "#262033", trim: "#efe6ff", bloom: "#efe6ff" },
};
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

export function createStage(id: StageId, env: THREE.Texture | null, pot: { r: number; h: number }): Stage {
  const group = new THREE.Group(), set = SET[id];
  const look = hasHouse(id) ? HOUSE_LOOK[id] : id === "away" || id === "gone" ? NO_HOUSE : LOST_LOOK[id];
  const std = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial(o);
  const gold = std({ color: 0xf0bd5a, metalness: 1, roughness: 0.24, envMap: env, envMapIntensity: 0.9 });
  const steel = std({ color: 0xdfe6ec, metalness: 1, roughness: 0.2, envMap: env, envMapIntensity: 0.9, flatShading: true });
  const iron = std({ color: 0x3b3d44, metalness: 0.9, roughness: 0.42, envMap: env, envMapIntensity: 0.9 });
  const pearl = new THREE.MeshPhysicalMaterial({ color: 0xfff5ea, roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.15, envMap: env, envMapIntensity: 0.6 });
  const gem = new THREE.MeshPhysicalMaterial({ color: look.trim, emissive: look.trim, emissiveIntensity: 0.22, roughness: 0.06, clearcoat: 1, envMap: env, envMapIntensity: 0.6, flatShading: true });
  const stone = new THREE.MeshPhysicalMaterial({ color: 0x1b1a20, roughness: 0.32, clearcoat: 0.6, clearcoatRoughness: 0.25, envMap: env, envMapIntensity: 0.25 });
  const add = (to: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = m.receiveShadow = true;
    to.add(m);
    return m;
  };
  const lathe = (to: THREE.Object3D, pts: [number, number][], mat: THREE.Material, y = 0) => add(to, new THREE.LatheGeometry(pts.map(([x, h]) => new THREE.Vector2(x, h)), 64), mat, 0, y, 0);
  const ring = (to: THREE.Object3D, r: number, t: number, mat: THREE.Material, y: number) => {
    const m = add(to, new THREE.TorusGeometry(r, t, 10, 72), mat, 0, y, 0);
    m.rotation.x = Math.PI / 2;
    return m;
  };
  const flat = (draw: (s: THREE.Shape) => void, depth: number) => {
    const s = new THREE.Shape();
    draw(s);
    return new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelSize: depth * 0.4, bevelThickness: depth * 0.4, bevelSegments: 2, curveSegments: 10 }).translate(0, 0, -depth / 2);
  };
  /** Puts a piece on a ring of radius r, facing out. */
  const round = (to: THREE.Object3D, r: number, a: number, y: number) => {
    const g = new THREE.Group();
    g.position.set(Math.sin(a) * r, y, Math.cos(a) * r);
    g.rotation.y = a;
    to.add(g);
    return g;
  };

  /* ── plinth and floor ── */
  const R = set.r, T = set.tall;
  lathe(group, [[R * 1.16, -T], [R * 1.14, -T + 0.036], [R * 0.95, -T + 0.05], [R * 0.86, -T + 0.07], [R * 0.86, -0.05], [R * 0.9, -0.034], [R, -0.022], [R * 1.02, -0.008], [R, 0], [0, 0]], stone);
  ring(group, R * 1.005, 0.0045, gold, -0.012);
  ring(group, R * 0.9, 0.003, gold, -0.04);
  ring(group, R * 1.1, 0.0045, gold, -T + 0.045);
  const polish = new THREE.MeshPhysicalMaterial({ color: 0x15131a, roughness: 0.34, clearcoat: 0.5, clearcoatRoughness: 0.3, envMap: env, envMapIntensity: 0.1 });
  const floor = add(group, new THREE.CircleGeometry(2.4, 72), polish, 0, -T, 0);
  floor.rotation.x = -Math.PI / 2;
  floor.castShadow = false;

  /* ── the curtain, the banners and the roots ── */
  const roots: { body: THREE.Mesh; tips: { o: THREE.Object3D; at: number; size: number }[] }[] = [];
  const drape = new THREE.PlaneGeometry(4.4, 2.9, 260, 1), dp = drape.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < dp.count; i++) {
    const x = dp.getX(i);
    dp.setZ(i, 0.055 * Math.sin(x * 27 + Math.sin(x * 5) * 1.4) + 0.02 * Math.sin(x * 61));
  }
  drape.computeVertexNormals();
  const velvet = new THREE.MeshPhysicalMaterial({ color: new THREE.Color(look.cloth).multiplyScalar(0.55), roughness: 1, sheen: 1, sheenRoughness: 0.45, sheenColor: new THREE.Color(look.cloth).multiplyScalar(0.9) });
  const back: THREE.MeshStandardMaterial[] = [velvet], hung: THREE.Object3D[] = [];
  let high = 0;
  add(group, drape, velvet, 0, -T + 1.42, -1.0).castShadow = false;
  if (hasHouse(id)) {
    const c = document.createElement("canvas"), W = 384, H = 768;
    c.width = W;
    c.height = H;
    const x = c.getContext("2d")!;
    x.fillStyle = look.cloth;
    x.fillRect(0, 0, W, H);
    // Woven threads, then a gold border and the arms.
    for (let i = 0; i < H; i += 3) {
      x.fillStyle = i % 2 ? "rgba(255,255,255,.035)" : "rgba(0,0,0,.08)";
      x.fillRect(0, i, W, 1);
    }
    x.strokeStyle = "#d9ad58";
    x.lineWidth = 9;
    x.strokeRect(16, 16, W - 32, H);
    x.lineWidth = 2.5;
    x.strokeRect(30, 30, W - 60, H);
    drawArms(x, id, W / 2, 96, 420);
    const map = new THREE.CanvasTexture(c);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 8;
    const cloth = std({ map, roughness: 0.85, side: THREE.DoubleSide, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.07 });
    back.push(cloth);
    const bw = 0.3, bh = 0.62, top = set.y + set.h / 2 - 0.07;
    const cg = new THREE.PlaneGeometry(bw, bh, 24, 24), cp = cg.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < cp.count; i++) {
      const u = cp.getX(i) / bw, v = 0.5 - cp.getY(i) / bh;
      // A swallowtail foot, and soft folds that deepen toward it.
      cp.setXYZ(i, cp.getX(i), cp.getY(i) - Math.max(0, v - 0.8) * 0.75 * (Math.abs(u) * 2 - 0.5) * bh * 0.7, 0.016 * v * Math.sin(u * 13 + v * 2));
    }
    cg.computeVertexNormals();
    high = top;
    const hang = (s: number) => {
      const b = new THREE.Group();
      b.position.set(s * 0.46, top, -0.42);
      b.rotation.y = -s * 0.2;
      group.add(b);
      hung.push(b);
      return b;
    };
    for (const side of [-1, 1]) {
      const b = hang(side);
      add(b, cg, cloth, 0, -bh / 2, 0);
      add(b, new THREE.CylinderGeometry(0.007, 0.007, bw + 0.07, 14), gold).rotation.z = Math.PI / 2;
      for (const e of [-1, 1]) add(b, new THREE.SphereGeometry(0.014, 16, 12), gold, (e * (bw + 0.07)) / 2, 0, 0);
    }

  }
  if (hasHouse(id) || id === "strelitzia" || id === "monstera") {
    // Roots from under the curtain and out of the dark: they wander in over the floor, find the plinth and climb it.
    const bark = std({ color: 0x6a4a2e, roughness: 0.85 }), green = std({ color: 0x4f8f3c, roughness: 0.5, side: THREE.DoubleSide, emissive: 0x1d4a18, emissiveIntensity: 0.35 });
    const bloom = std({ color: look.bloom, roughness: 0.6, side: THREE.DoubleSide, emissive: look.bloom, emissiveIntensity: 0.25 }), heart = std({ color: 0xffd56a, roughness: 0.6, emissive: 0xffb030, emissiveIntensity: 0.4 });
    const leaf = new THREE.PlaneGeometry(1, 1, 4, 8), lp = leaf.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < lp.count; i++) {
      const u = lp.getX(i) * 2, v = lp.getY(i) + 0.5;
      lp.setXYZ(i, u * 0.34 * Math.pow(Math.sin(Math.PI * Math.min(1, 0.06 + v * 0.94)), 0.8), v, Math.abs(u) * 0.12 - v * v * 0.3);
    }
    leaf.computeVertexNormals();
    let seed = 5 + id.length * 97;
    const rnd = (a: number, b: number) => a + ((seed = (seed * 16807) % 2147483647) / 2147483647) * (b - a);
    const col = R * 0.875, F = -T + 0.006;
    for (let i = 0; i < 11; i++) {
      // Most of them come round the sides, where the light falls; the front stays open for the regalia.
      const a = -0.55 + (i / 10) * (Math.PI + 1.1), way = a + rnd(-0.35, 0.35), far = rnd(0.7, 1.05), bend = rnd(-0.16, 0.16), out = (r: number, w: number, y: number) => V(Math.cos(w) * r, y, Math.sin(w) * r * 0.8);
      const pts = [0, 0.25, 0.5, 0.75].map((t) => out(far + (R * 1.3 - far) * t, way + (a - way) * t + bend * Math.sin(t * 7 + i), F + rnd(0, 0.008)));
      pts.push(V(Math.cos(a) * R * 1.17, -T + 0.012, Math.sin(a) * R * 1.17), V(Math.cos(a) * R * 1.12, -T + 0.046, Math.sin(a) * R * 1.12), V(Math.cos(a) * R * 0.96, -T + 0.062, Math.sin(a) * R * 0.96));
      const climb = (T - 0.14) * rnd(0.55, 1), turn = rnd(-0.9, 0.9);
      for (let k = 1; k <= 6; k++) {
        const t = k / 6, w = a + turn * t + Math.sin(t * 6 + i) * 0.14;
        pts.push(V(Math.cos(w) * col * 1.03, -T + 0.075 + climb * t, Math.sin(w) * col * 1.03));
      }
      const c = new THREE.CatmullRomCurve3(pts, false, "centripetal"), n = 150, thick = rnd(0.0055, 0.0095), g = new THREE.TubeGeometry(c, n, 1, 7), gp = g.attributes.position as THREE.BufferAttribute;
      // Thick where it comes from, thin at the tip, and never quite round.
      for (let k = 0; k < gp.count; k++) {
        const t = Math.floor(k / 8) / n, q = c.getPointAt(t), r = thick * (1 - 0.78 * t) * (1 + 0.16 * Math.sin(t * 60 + i));
        gp.setXYZ(k, q.x + (gp.getX(k) - q.x) * r, q.y + (gp.getY(k) - q.y) * r, q.z + (gp.getZ(k) - q.z) * r);
      }
      g.computeVertexNormals();
      const tips: { o: THREE.Object3D; at: number; size: number }[] = [];
      for (let k = 0; k < 13; k++) {
        const t = 0.3 + (k / 12) * 0.69, q = c.getPointAt(t), along = c.getTangentAt(t), up = q.y > -T + 0.07, away = up ? V(q.x, 0, q.z).normalize() : V(0, 1, 0);
        const o = new THREE.Group();
        o.position.copy(q).addScaledVector(away, 0.003);
        const flower = k % 6 === 4;
        if (flower) {
          o.quaternion.setFromUnitVectors(V(0, 0, 1), away.clone().add(V(0, up ? 0.25 : 0, 0.3)).normalize());
          for (let m = 0; m < 5; m++) {
            const petal = add(o, leaf, bloom);
            petal.scale.set(0.95, 0.72, 0.8);
            petal.rotation.z = (m / 5) * Math.PI * 2;
          }
          add(o, new THREE.SphereGeometry(0.16, 10, 8), heart, 0, 0, 0.06);
        } else {
          const side = along.clone().cross(away).normalize().multiplyScalar(k % 2 ? 1 : -1), y = side.add(along.clone().multiplyScalar(0.7)).addScaledVector(away, 0.45).normalize(), z = away.clone().addScaledVector(y, -away.dot(y)).normalize();
          o.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(y.clone().cross(z), y, z));
          add(o, leaf, green);
        }
        for (const m of o.children) m.castShadow = false;
        group.add(o);
        tips.push({ o, at: t, size: flower ? rnd(0.017, 0.022) : rnd(0.026, 0.042) });
      }
      roots.push({ body: add(group, g, bark), tips });
    }
  }

  /* ── the beam and its dust ── */
  const beamMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uK: { value: 0 } },
    vertexShader: "varying float vY; varying vec3 vN,vE; void main(){vY=uv.y;vec4 p=modelViewMatrix*vec4(position,1.);vN=normalize(normalMatrix*normal);vE=normalize(-p.xyz);gl_Position=projectionMatrix*p;}",
    fragmentShader: "uniform float uK; varying float vY; varying vec3 vN,vE; void main(){float e=pow(abs(dot(normalize(vN),normalize(vE))),2.2);gl_FragColor=vec4(vec3(1.,.9,.72)*e*pow(vY,1.3)*.17*uK,1.);}",
  });
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.5, 2.1, 48, 1, true), beamMat);
  beam.position.set(0, -T + 1.05, 0);
  beam.renderOrder = 4;
  group.add(beam);
  const N = 110, dust = new THREE.BufferGeometry(), at = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) {
    const a = i * 2.4, r = 0.42 * Math.sqrt(((i * 37) % N) / N);
    at.set([Math.cos(a) * r, ((i * 61) % N) / N, Math.sin(a) * r], i * 3);
  }
  dust.setAttribute("position", new THREE.BufferAttribute(at, 3));
  const dustMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uT: { value: 0 }, uK: { value: 0 } },
    vertexShader: "uniform float uT; varying float vA; void main(){float y=fract(position.y-uT*.012);vec3 p=vec3(position.x+.03*sin(uT*.3+position.y*40.),y*1.6,position.z);vA=smoothstep(0.,.15,y)*(1.-smoothstep(.7,1.,y))*(.5+.5*sin(uT*1.1+position.y*90.));vec4 v=modelViewMatrix*vec4(p,1.);gl_Position=projectionMatrix*v;gl_PointSize=7./-v.z;}",
    fragmentShader: "uniform float uK; varying float vA; void main(){float d=length(gl_PointCoord-.5)*2.;gl_FragColor=vec4(vec3(1.,.88,.62)*pow(max(0.,1.-d),2.)*vA*.6*uK,1.);}",
  });
  const motes = new THREE.Points(dust, dustMat);
  motes.position.y = -T;
  motes.frustumCulled = false;
  group.add(motes);

  /* ── the regalia ── */
  const before = group.children.length, standing: THREE.Object3D[] = [];
  /** Whatever moves by itself: wings, eyes, sparks. */
  const live: ((t: number, time: number) => void)[] = [];
  /** Lights that drift up (`rise`) or twinkle where they are, in a box `w` wide from `y0` to `y1`. */
  const sparks = (n: number, color: string, [w, y0, y1]: [number, number, number], rise: number, size: number) => {
    const g = new THREE.BufferGeometry(), p = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) p.set([(((i * 37) % n) / n - 0.5) * w, ((i * 61) % n) / n, (((i * 17) % n) / n - 0.35) * w * 0.7], i * 3);
    g.setAttribute("position", new THREE.BufferAttribute(p, 3));
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uT: { value: 0 }, uK: { value: 0 }, uC: { value: new THREE.Color(color) } },
      vertexShader: `uniform float uT; varying float vA; void main(){float r=${rise.toFixed(3)},y=fract(position.y+uT*r);vec3 p=vec3(position.x+.02*sin(uT*1.3+position.y*50.)*step(.001,r),mix(${y0.toFixed(3)},${y1.toFixed(3)},y),position.z);float tw=pow(.5+.5*sin(uT*2.1+position.y*97.+position.x*60.),r>0.?1.:7.);vA=tw*(r>0.?1.-y:1.);vec4 v=modelViewMatrix*vec4(p,1.);gl_Position=projectionMatrix*v;gl_PointSize=${size.toFixed(1)}*(.6+.4*tw)/-v.z;}`,
      fragmentShader: `uniform vec3 uC; uniform float uK; varying float vA; void main(){vec2 q=abs(gl_PointCoord-.5)*2.;float d=length(q);float a=pow(max(0.,1.-d),2.)+${rise > 0 ? "0." : "exp(-q.x*22.)*max(0.,1.-q.y)+exp(-q.y*22.)*max(0.,1.-q.x)"};gl_FragColor=vec4(uC*a*vA*uK,1.);}`,
    });
    const o = new THREE.Points(g, m);
    o.frustumCulled = false;
    o.renderOrder = 5;
    group.add(o);
    live.push((t, time) => { m.uniforms.uT!.value = time + 3; m.uniforms.uK!.value = Math.min(1, Math.max(0, t - 0.8)); });
  };
  const crown = new THREE.Group();
  group.add(crown);
  const band = (r: number, h: number, mat: THREE.Material, gems = 8) => {
    lathe(crown, [[r * 0.95, 0], [r, 0], [r * 1.03, h], [r * 0.98, h], [r * 0.95, 0]], mat);
    ring(crown, r, h * 0.11, mat, 0);
    ring(crown, r * 1.03, h * 0.11, mat, h);
    for (let i = 0; i < gems; i++) {
      const g = round(crown, r * 1.02, (i / gems) * Math.PI * 2, h * 0.5), big = i % 2 === 0;
      add(g, new THREE.OctahedronGeometry(h * (big ? 0.32 : 0.2), big ? 1 : 0), big ? gem : pearl).scale.z = 0.6;
    }
  };
  /** Stands a long thing in the light, its foot at (x, z) on the floor, leaning. */
  const prop = (x: number, z: number, lean: number) => {
    const g = new THREE.Group();
    standing.push(g);
    g.position.set(x, -T, z);
    g.rotation.set(-0.06, 0, lean);
    group.add(g);
    return g;
  };
  const orb = (to: THREE.Object3D, r: number, x: number, y: number, z: number) => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    to.add(g);
    add(g, new THREE.SphereGeometry(r, 36, 24), gold);
    ring(g, r * 1.01, r * 0.09, iron, 0);
    const over = add(g, new THREE.TorusGeometry(r * 1.01, r * 0.09, 10, 40, Math.PI), iron);
    over.rotation.y = 0.5;
    add(g, new THREE.OctahedronGeometry(r * 0.3, 1), gem, 0, 0, r).scale.z = 0.5;
    add(g, new THREE.BoxGeometry(r * 0.16, r * 0.8, r * 0.16), gold, 0, r * 1.35, 0);
    add(g, new THREE.BoxGeometry(r * 0.56, r * 0.16, r * 0.16), gold, 0, r * 1.45, 0);
    return g;
  };
  const cushion = (r: number, y: number, x = 0, z = 0) => {
    const c = add(group, new THREE.SphereGeometry(r, 40, 20), std({ color: new THREE.Color(look.cloth).multiplyScalar(1.5), roughness: 0.75 }), x, y, z);
    c.scale.set(1, 0.36, 1);
    ring(group, r * 0.99, 0.0035, gold, y).position.set(x, y, z);
  };

  if (id === "pothos") {
    // A duchess's coronet of gold leaves, and her pearls round the pot.
    band(0.062, 0.02, gold);
    const leaf = flat((s) => s.moveTo(-0.005, 0).quadraticCurveTo(-0.004, 0.012, -0.018, 0.016).quadraticCurveTo(-0.02, 0.028, -0.009, 0.027).quadraticCurveTo(-0.01, 0.041, 0, 0.044).quadraticCurveTo(0.01, 0.041, 0.009, 0.027).quadraticCurveTo(0.02, 0.028, 0.018, 0.016).quadraticCurveTo(0.004, 0.012, 0.005, 0), 0.003);
    for (let i = 0; i < 16; i++) {
      const g = round(crown, 0.063, (i / 16) * Math.PI * 2, 0.02);
      if (i % 2 === 0) add(g, leaf, gold).rotation.x = 0.2;
      else add(g, new THREE.SphereGeometry(0.0056, 16, 12), pearl, 0, 0.012, 0.002);
    }
    for (const [sag, size, n] of [[0.035, 0.0062, 46], [0.07, 0.0074, 44]] as const)
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2, front = Math.pow(Math.max(0, Math.cos(a)), 1.6);
        add(group, new THREE.SphereGeometry(size, 14, 10), pearl, Math.sin(a) * (pot.r + 0.008), pot.h * 0.9 - 0.004 - sag * front, Math.cos(a) * (pot.r + 0.009));
      }
    // Roses in her hair, and admirers.
    const rose = std({ color: 0xc92a4e, roughness: 0.55, side: THREE.DoubleSide });
    for (const [x, y, z, k] of [[-0.085, 0.215, 0.085, 1], [0.1, 0.2, 0.07, 0.85], [0.02, 0.185, 0.125, 1.1]] as const) {
      const g = new THREE.Group();
      g.position.set(x, y, z);
      g.rotation.set(0.9, x * 4, 0);
      g.scale.setScalar(k);
      group.add(g);
      for (let i = 0; i < 9; i++) {
        const r = 0.004 + i * 0.0017, petal = add(g, new THREE.CylinderGeometry(r * 1.35, r * 0.6, 0.016 - i * 0.0006, 14, 1, true, i * 2.2, 2.9), rose, 0, 0.009 - i * 0.0007, 0);
        petal.rotation.z = 0.06 * (i % 3);
      }
    }
    const wingShape = new THREE.Shape();
    wingShape.moveTo(0, 0).bezierCurveTo(0.006, 0.03, 0.034, 0.036, 0.034, 0.018).bezierCurveTo(0.034, 0.006, 0.02, 0.001, 0.014, 0).bezierCurveTo(0.028, -0.004, 0.024, -0.026, 0.012, -0.022).quadraticCurveTo(0.003, -0.016, 0, 0);
    const wingGeo = new THREE.ShapeGeometry(wingShape, 10);
    [0xe7b7ff, 0xffd98a, 0x9fd4ff, 0xffb3c8].forEach((color, i) => {
      const b = new THREE.Group(), silk = std({ color, emissive: color, emissiveIntensity: 0.35, roughness: 0.5, side: THREE.DoubleSide });
      group.add(b);
      add(b, new THREE.CapsuleGeometry(0.0019, 0.022, 4, 8), iron);
      const wings = [-1, 1].map((s) => { const w = add(b, wingGeo, silk); w.scale.x = s; w.castShadow = false; return w; });
      live.push((_t, time) => {
        const a = i * 1.7 + 0.6 + time * (0.22 + i * 0.03), flap = 0.35 + 0.75 * Math.abs(Math.sin(time * (7 + i) + i));
        b.position.set(Math.sin(a) * (0.23 + 0.03 * i), 0.06 + i * 0.085 + 0.03 * Math.sin(time * 1.3 + i * 2), 0.16 + Math.cos(a) * 0.08);
        b.rotation.set(-0.7, 0, -Math.cos(a) * 0.5);
        wings[0]!.rotation.y = flap;
        wings[1]!.rotation.y = -flap;
      });
    });
  } else if (id === "philodendron") {
    // A knight's winged circlet, and his sword by his side.
    band(0.06, 0.017, gold, 6);
    const wing = flat((s) => s.moveTo(0, 0).quadraticCurveTo(0.012, 0.035, 0.05, 0.075).quadraticCurveTo(0.052, 0.055, 0.044, 0.046).quadraticCurveTo(0.05, 0.04, 0.04, 0.03).quadraticCurveTo(0.043, 0.022, 0.031, 0.016).quadraticCurveTo(0.03, 0.004, 0, 0), 0.003);
    for (const s of [-1, 1]) {
      const w = add(crown, wing, gold, s * 0.06, 0.006, 0.006);
      w.scale.set(s * 1.35, 1.35, 1);
      w.rotation.y = s * 0.35;
      (w.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
    }
    const front = add(crown, flat((s) => s.moveTo(0, 0.034).quadraticCurveTo(-0.02, 0.012, -0.012, 0.003).quadraticCurveTo(-0.004, -0.001, 0, 0.007).quadraticCurveTo(0.004, -0.001, 0.012, 0.003).quadraticCurveTo(0.02, 0.012, 0, 0.034), 0.003), gem, 0, 0.012, 0.064);
    front.scale.setScalar(1.15);
    // His shield, hung on the plinth where everyone must pass it.
    const board = document.createElement("canvas");
    board.width = 300;
    board.height = 400;
    drawArms(board.getContext("2d")!, id, 150, 8, 384);
    const paint = new THREE.CanvasTexture(board);
    paint.colorSpace = THREE.SRGBColorSpace;
    const sg = new THREE.PlaneGeometry(0.2, 0.267, 16, 1), sp = sg.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < sp.count; i++) sp.setZ(i, -3.2 * sp.getX(i) ** 2);
    sg.computeVertexNormals();
    add(group, sg, new THREE.MeshPhysicalMaterial({ map: paint, alphaTest: 0.5, roughness: 0.3, metalness: 0.25, clearcoat: 1, envMap: env, envMapIntensity: 0.5, side: THREE.DoubleSide }), -0.01, -0.235, R * 0.9 + 0.035);
    sparks(10, "#ffe9a0", [0.42, -0.35, 0.36], 0, 40);
    const sword = prop(0.25, 0.1, -0.04);
    const blade = add(sword, new THREE.CylinderGeometry(0.019, 0.019, 0.56, 4, 1), steel, 0, 0.32, 0);
    blade.scale.z = 0.28;
    const tip = add(sword, new THREE.ConeGeometry(0.019, 0.045, 4), steel, 0, 0.0175, 0);
    tip.scale.z = 0.28;
    tip.rotation.x = Math.PI;
    add(sword, new THREE.CapsuleGeometry(0.0085, 0.15, 6, 14), gold, 0, 0.605, 0).rotation.z = Math.PI / 2;
    for (const s of [-1, 1]) add(sword, new THREE.SphereGeometry(0.0125, 16, 12), gold, s * 0.085, 0.605, 0);
    add(sword, new THREE.CylinderGeometry(0.0085, 0.01, 0.1, 14), std({ color: look.cloth, roughness: 0.6 }), 0, 0.662, 0);
    for (let i = 0; i < 5; i++) ring(sword, 0.0102, 0.0012, gold, 0.625 + i * 0.018);
    add(sword, new THREE.SphereGeometry(0.017, 24, 16), gold, 0, 0.725, 0);
    add(sword, new THREE.OctahedronGeometry(0.009, 1), gem, 0, 0.725, 0.013);
  } else if (id === "fig") {
    // An archduke's arched crown with its cap and ermine, and a scepter.
    band(0.07, 0.024, gold);
    add(crown, new THREE.SphereGeometry(0.066, 40, 20, 0, Math.PI * 2, 0, Math.PI / 2), std({ color: 0x9c1a30, roughness: 0.9 }), 0, 0.02, 0).scale.y = 0.95;
    const fur = std({ color: 0xf6f1e8, roughness: 1 });
    ring(crown, 0.07, 0.0115, fur, -0.006);
    for (let i = 0; i < 14; i++) add(round(crown, 0.081, (i / 14) * Math.PI * 2, -0.006 + (i % 2 ? 0.003 : -0.003)), new THREE.SphereGeometry(0.0022, 8, 6), iron).scale.y = 1.9;
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4, o = V(Math.sin(a), 0, Math.cos(a)), p = (r: number, y: number) => o.clone().multiplyScalar(r).setY(y);
      const c = new THREE.CatmullRomCurve3([p(0.071, 0.024), p(0.079, 0.055), p(0.058, 0.088), p(0.02, 0.094), p(0, 0.088)]);
      add(crown, new THREE.TubeGeometry(c, 30, 0.0036, 8), gold);
      for (let k = 1; k < 7; k++) { const q = c.getPointAt(k / 8); add(crown, new THREE.SphereGeometry(0.0046, 12, 8), pearl, q.x * 1.05, q.y + 0.003, q.z * 1.05); }
    }
    orb(crown, 0.0125, 0, 0.1, 0);
    const sc = prop(0.33, 0.12, 0.1);
    add(sc, new THREE.CylinderGeometry(0.0075, 0.0095, 0.62, 18), gold, 0, 0.31, 0);
    for (const y of [0.02, 0.2, 0.22, 0.44, 0.6]) ring(sc, 0.011, 0.0038, gold, y);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2, o = V(Math.sin(a), 0, Math.cos(a)), p = (r: number, y: number) => o.clone().multiplyScalar(r).setY(y);
      add(sc, new THREE.TubeGeometry(new THREE.CatmullRomCurve3([p(0.006, 0.62), p(0.036, 0.645), p(0.036, 0.69), p(0.004, 0.725)]), 24, 0.0036, 8), gold);
    }
    add(sc, new THREE.IcosahedronGeometry(0.024, 0), gem, 0, 0.668, 0);
    orb(sc, 0.011, 0, 0.735, 0);
    // His medal, for holding on.
    const medal = new THREE.Group();
    medal.position.set(0.035, pot.h * 0.66, pot.r * 0.985);
    medal.rotation.x = -0.09;
    group.add(medal);
    for (const s of [-1, 1]) add(medal, new THREE.BoxGeometry(0.013, 0.05, 0.002), std({ color: s < 0 ? 0x9c1a30 : 0xe9dfc8, roughness: 0.9 }), s * 0.0065, 0, 0);
    add(medal, new THREE.CylinderGeometry(0.019, 0.019, 0.004, 28), gold, 0, -0.04, 0.002).rotation.x = Math.PI / 2;
    add(medal, new THREE.OctahedronGeometry(0.008, 0), gem, 0, -0.04, 0.006).scale.z = 0.5;
  } else if (id === "snake") {
    // A dragon's iron crown, askew on the tallest blades, and his hoard.
    band(0.072, 0.024, iron, 9);
    for (let i = 0; i < 9; i++) {
      const g = round(crown, 0.074, ((i + 0.5) / 9) * Math.PI * 2, 0.022), tall = i % 2 ? 0.05 : 0.082;
      add(g, new THREE.ConeGeometry(0.0085, tall, 4), iron, 0, tall / 2, 0.008).rotation.x = 0.17;
    }
    const coin = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.0145, 0.0145, 0.0034, 22), gold, 520), m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
    let s = 11;
    const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 520; i++) {
      const a = rnd() * Math.PI * 2, below = i > 300, d = below ? R * 1.12 + Math.pow(rnd(), 1.7) * 0.34 : pot.r + 0.008 + rnd() * (R - pot.r - 0.014);
      const heap = below ? Math.max(0, 0.085 - (d - R * 1.12) * 0.42) : Math.max(0, 0.05 * (1 - (d - pot.r) / (R - pot.r)));
      e.set((rnd() - 0.5) * (heap > 0.012 ? 1.5 : 0.25), rnd() * 6, (rnd() - 0.5) * (heap > 0.012 ? 1.5 : 0.25));
      coin.setMatrixAt(i, m.compose(V(Math.cos(a) * d, (below ? -T : 0) + 0.004 + heap * rnd(), Math.sin(a) * d), q.setFromEuler(e), V(1, 1, 1)));
    }
    coin.castShadow = coin.receiveShadow = true;
    group.add(coin);
    for (const [x, y, z, r] of [[0.155, 0.02, 0.1, 0.017], [-0.13, 0.018, 0.13, 0.013], [-0.33, -T + 0.05, 0.1, 0.022], [0.3, -T + 0.05, 0.2, 0.018]] as const) add(group, new THREE.OctahedronGeometry(r, 0), gem, x, y, z).rotation.set(x * 9, y, 0.6);
    // He has unfolded: wings, a tail round the pot, two eyes between the blades, and embers.
    const hide = std({ color: 0x1f4426, roughness: 0.42, side: THREE.DoubleSide, emissive: 0x3a1405, emissiveIntensity: 0.35 }), scale = std({ color: 0x24472a, roughness: 0.5 });
    const F: [number, number][] = [[0.17, 0.36], [0.33, 0.3], [0.41, 0.14], [0.36, -0.04]], skin = new THREE.Shape();
    skin.moveTo(0, 0).quadraticCurveTo(0.04, 0.2, F[0]![0], F[0]![1]);
    for (let i = 1; i < F.length; i++) skin.quadraticCurveTo((F[i - 1]![0] + F[i]![0]) * 0.42, (F[i - 1]![1] + F[i]![1]) * 0.42, F[i]![0], F[i]![1]);
    skin.quadraticCurveTo(0.15, 0.0, 0, -0.05);
    const wing = new THREE.ShapeGeometry(skin, 14), wp = wing.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < wp.count; i++) wp.setZ(i, 0.05 * Math.sin(wp.getX(i) * 7));
    wing.computeVertexNormals();
    for (const side of [-1, 1]) {
      const w = new THREE.Group();
      w.position.set(side * 0.05, 0.16, -0.12);
      group.add(w);
      const f = new THREE.Group();
      f.scale.x = side;
      w.add(f);
      add(f, wing, hide);
      for (const [x, y] of F) {
        const bone = new THREE.CatmullRomCurve3([V(0, 0, 0.004), V(x * 0.45, y * 0.62, 0.05 * Math.sin(x * 3.2) + 0.006), V(x, y, 0.05 * Math.sin(x * 7) + 0.004)]);
        add(f, new THREE.TubeGeometry(bone, 18, 0.0046, 7), scale);
        add(f, new THREE.ConeGeometry(0.005, 0.024, 7), iron, x, y, 0.05 * Math.sin(x * 7) + 0.004).rotation.z = Math.atan2(-x, y);
      }
      // They open as the light comes up, and then he breathes.
      live.push((t, time) => {
        const k = 1 - Math.pow(1 - Math.min(1, Math.max(0, (t - 0.9) / 1.8)), 3);
        w.rotation.y = side * (1.35 * (1 - k) - 0.12 + 0.07 * Math.sin(time * 0.9));
        w.scale.setScalar(0.4 + 0.6 * k);
      });
    }
    const coil = new THREE.CatmullRomCurve3(Array.from({ length: 22 }, (_, i) => { const a = 2.6 + i * 0.27, r = pot.r + 0.024 + i * 0.0032; return V(Math.sin(a) * r, 0.052 + 0.012 * Math.sin(i * 0.8), Math.cos(a) * r); }));
    const tail = new THREE.TubeGeometry(coil, 90, 1, 9), tp = tail.attributes.position as THREE.BufferAttribute;
    for (let k = 0; k < tp.count; k++) {
      const u = Math.floor(k / 10) / 90, c = coil.getPointAt(u), r = 0.017 * (1 - 0.82 * u);
      tp.setXYZ(k, c.x + (tp.getX(k) - c.x) * r, c.y + (tp.getY(k) - c.y) * r, c.z + (tp.getZ(k) - c.z) * r);
    }
    tail.computeVertexNormals();
    add(group, tail, hide);
    for (let k = 3; k < 26; k++) { const c = coil.getPointAt(k / 27); add(group, new THREE.ConeGeometry(0.005 * (1 - k / 40), 0.017 * (1 - k / 40), 4), scale, c.x, c.y + 0.019 * (1 - 0.82 * (k / 27)), c.z); }
    const tipAt = coil.getPointAt(1), spade = add(group, new THREE.ConeGeometry(0.015, 0.036, 4), scale, tipAt.x, tipAt.y, tipAt.z);
    spade.quaternion.setFromUnitVectors(V(0, 1, 0), coil.getTangentAt(1));
    const lids: THREE.Group[] = [], amber = new THREE.MeshBasicMaterial({ color: 0xffa01c, toneMapped: false }), slit = new THREE.MeshBasicMaterial({ color: 0x0a0503 });
    for (const side of [-1, 1]) {
      const eye = new THREE.Group();
      eye.position.set(side * 0.047, 0.465, 0.085);
      eye.rotation.z = side * 0.32;
      eye.scale.setScalar(1.75);
      group.add(eye);
      const lens = new THREE.Shape();
      lens.moveTo(-0.021, 0).quadraticCurveTo(0, 0.019, 0.021, 0).quadraticCurveTo(0, -0.015, -0.021, 0);
      add(eye, new THREE.ShapeGeometry(lens, 12), amber).castShadow = false;
      add(eye, new THREE.CircleGeometry(0.0085, 20), slit, 0, 0.0008, 0.0008).scale.x = 0.3;
      lids.push(eye);
    }
    live.push((t, time) => {
      const awake = Math.min(1, Math.max(0, (t - 2.1) / 0.5)), blink = (time + 2) % 5.3 < 0.16 ? 0.08 : 1;
      for (const e of lids) e.scale.y = 1.75 * Math.max(0.02, awake * blink);
    });
    sparks(34, "#ff8a30", [0.5, 0, 0.85], 0.07, 17);
    const cup = new THREE.Group();
    cup.position.set(-0.17, 0, 0.06);
    cup.rotation.z = 0.12;
    group.add(cup);
    lathe(cup, [[0, 0], [0.026, 0], [0.024, 0.005], [0.006, 0.012], [0.0055, 0.035], [0.012, 0.042], [0.028, 0.055], [0.032, 0.088], [0.029, 0.088], [0.024, 0.058], [0, 0.05]], gold);
    ring(cup, 0.031, 0.0022, gold, 0.072);
  } else if (id === "zz") {
    // An emerald tiara, open at the back, and her orb.
    const r = 0.082, arc = 2.5;
    for (const [y, t] of [[0, 0.0036], [0.012, 0.0022]] as const) {
      const b = add(crown, new THREE.TorusGeometry(r, t, 8, 60, arc), gold, 0, y, 0);
      b.rotation.set(Math.PI / 2, 0, Math.PI / 2 - arc / 2, "XYZ");
    }
    for (let i = -5; i <= 5; i++) {
      const up = 0.075 * Math.pow(Math.cos((i / 5) * 1.25), 1.2) + 0.008, g = round(crown, r, (i / 5) * (arc / 2) * 0.94, 0.01);
      g.children.length = 0;
      for (const s of [-1, 1]) add(g, new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(s * 0.013, 0, 0), V(s * 0.011, up * 0.5, 0), V(0, up, 0.002)]), 14, 0.0016, 6), gold);
      const stoneAt = add(g, new THREE.OctahedronGeometry(i % 2 ? 0.0065 : 0.0095, 0), i % 2 ? pearl : gem, 0, up * 0.48, 0.001);
      stoneAt.scale.set(0.85, 1.35, 0.6);
      add(g, new THREE.SphereGeometry(0.0038, 12, 8), i % 2 ? gem : pearl, 0, up + 0.003, 0.002);
    }
    // Her glass, a bottle of something for the shine, and the shine.
    const glass = new THREE.Group();
    glass.position.set(0.145, 0, 0.095);
    glass.rotation.y = -0.35;
    group.add(glass);
    lathe(glass, [[0, 0], [0.032, 0], [0.03, 0.006], [0.008, 0.012], [0.005, 0.03], [0.008, 0.036], [0.004, 0.044], [0, 0.044]], gold);
    const rim = add(glass, new THREE.TorusGeometry(0.043, 0.0046, 10, 48), gold, 0, 0.1, 0);
    rim.scale.y = 1.3;
    add(glass, new THREE.CircleGeometry(0.042, 40), std({ color: 0xcfe8dc, metalness: 1, roughness: 0.06, envMap: env, envMapIntensity: 1.6 }), 0, 0.1, 0.001).scale.y = 1.3;
    for (let i = 0; i < 9; i++) { const a = (i / 9) * Math.PI * 2; add(glass, new THREE.SphereGeometry(i ? 0.0042 : 0.007, 12, 8), i % 3 ? pearl : gem, Math.sin(a) * 0.048, 0.1 + Math.cos(a) * 0.062, 0.002); }
    const flask = new THREE.MeshPhysicalMaterial({ color: 0x2fd07a, transparent: true, opacity: 0.65, roughness: 0.05, clearcoat: 1, emissive: 0x0f6a38, emissiveIntensity: 0.5 });
    lathe(group, [[0, 0], [0.017, 0], [0.021, 0.012], [0.016, 0.028], [0.006, 0.034], [0.006, 0.042], [0, 0.042]], flask).position.set(0.07, 0, 0.165);
    add(group, new THREE.SphereGeometry(0.0085, 14, 10), gold, 0.07, 0.049, 0.165);
    sparks(26, "#d8ffe6", [0.46, 0.16, 0.6], 0, 44);
    cushion(0.055, 0.017, -0.135, 0.13);
    orb(group, 0.031, -0.135, 0.062, 0.13);
  } else if (id === "strelitzia") {
    // A king's crown: tall gold leaves, a pearl on each, and arches over a white cap.
    band(0.066, 0.026, gold);
    add(crown, new THREE.SphereGeometry(0.061, 40, 20, 0, Math.PI * 2, 0, Math.PI / 2), std({ color: 0xf6f1e8, roughness: 0.95 }), 0, 0.022, 0).scale.y = 0.8;
    for (let i = 0; i < 8; i++) {
      const g = round(crown, 0.068, (i / 8) * Math.PI * 2, 0.026), tall = i % 2 ? 0.036 : 0.066;
      add(g, flat((s) => s.moveTo(-0.01, 0).quadraticCurveTo(-0.017, tall * 0.5, 0, tall).quadraticCurveTo(0.017, tall * 0.5, 0.01, 0), 0.003), gold).rotation.x = 0.2;
      add(g, new THREE.SphereGeometry(0.0055, 14, 10), pearl, 0, tall + 0.003, tall * 0.2);
    }
  } else if (id === "monstera") {
    // A count's coronet: a plain band and a row of pearls on points.
    band(0.05, 0.017, gold, 6);
    for (let i = 0; i < 12; i++) {
      const g = round(crown, 0.051, (i / 12) * Math.PI * 2, 0.016), tall = i % 2 ? 0.014 : 0.026;
      add(g, new THREE.ConeGeometry(0.0046, tall, 8), gold, 0, tall / 2, 0);
      add(g, new THREE.SphereGeometry(i % 2 ? 0.0044 : 0.0066, 14, 10), pearl, 0, tall + 0.003, 0);
    }
  } else if (id === "gone" || id === "palm") {
    // Her crown, left on a cushion.
    if (id === "gone") cushion(0.125, 0.035);
    else cushion(0.1, 0.03, 0, 0.2);
    band(0.07, 0.022, gold);
    for (let i = 0; i < 8; i++) {
      const g = round(crown, 0.071, (i / 8) * Math.PI * 2, 0.022);
      add(g, flat((s) => s.moveTo(-0.012, 0).quadraticCurveTo(-0.003, 0.012, 0, 0.046).quadraticCurveTo(0.003, 0.012, 0.012, 0), 0.003), gold).rotation.x = 0.16;
      add(g, new THREE.SphereGeometry(0.0055, 14, 10), pearl, 0, 0.049, 0.009);
    }
  }

  const noble = new THREE.Group();
  noble.add(...group.children.slice(before));
  group.add(noble);
  const shades = [...new Set(back)].map((m) => ({ m, color: m.color.clone(), own: m.emissiveIntensity }));
  const [cx, cy, cz] = set.crown, r0 = Math.max(0.22, R * 1.16 + 0.03);
  const stage: Stage = {
    group,
    lift: set.lift ?? 0,
    noble,
    ring: { y: Math.max(-T + 0.014, set.y - set.h * 0.55 + 0.12), floor: -T, r0, r1: r0 + 0.22, rim: R, eye: set.y, tall: set.h },
    dim(k) {
      for (const { m, color, own } of shades) { m.color.copy(color).multiplyScalar(1 - 0.72 * k); m.emissiveIntensity = own * (1 - 0.8 * k); }
      // A tale's own lamp would shine back off the polish as a blot under the stage, so the floor goes matt.
      polish.roughness = 0.34 + 0.5 * k;
      polish.clearcoat = 0.5 * (1 - k);
      // The banners are drawn up, so the sky behind has the whole width.
      for (const b of hung) { b.position.y = high + 1.1 * k * k; b.visible = k < 0.98; }
      for (const o of standing) { o.visible = k < 0.98; o.scale.setScalar(Math.max(0.001, 1 - k)); }
    },
    view: { y: set.y, w: 1.24, h: set.h, yaw: 0, pitch: 0.07 },
    step(t, droop, time) {
      // The light comes up, then the crown is lowered on; a thirsty plant can't quite hold it straight.
      const k = Math.min(1, Math.max(0, (t - 0.55) / 1.5)), ease = 1 - Math.pow(1 - k, 3);
      crown.visible = t > 0.5;
      crown.position.set(cx, cy + (1 - ease) * 0.34 - droop * 0.035, cz);
      crown.rotation.set(0.1, (1 - ease) * 2.4, set.tilt - droop * 0.3);
      for (const f of live) f(t, time);
      beamMat.uniforms.uK!.value = dustMat.uniforms.uK!.value = Math.min(1, t / 0.9);
      dustMat.uniforms.uT!.value = time;
      // The roots grow in along their length, and each leaf opens as the tip goes by.
      const grown = Math.min(1, Math.max(0, (t - 0.2) / 2.6));
      for (const { body, tips } of roots) {
        body.geometry.setDrawRange(0, Math.floor(grown * 150) * 42);
        for (const { o, at: when, size } of tips) o.scale.setScalar(Math.max(0.0001, size * Math.min(1, Math.max(0, (grown - when) * 7 + (grown === 1 ? 1 : 0)))));
      }
    },
  };
  // What stands still is joined up, a kind of paint at a time; the regalia turns with the noble, so it stays apart.
  const play = [0, 0.3, 0.6, 1, 1.4, 1.9, 2.3, 2.6, 3, 4, 6, 9].map((t) => () => stage.step(t, 0.4, t * 1.3)), dims = [0.5, 1, 0].map((k) => () => stage.dim(k));
  weld(group, movers(group, [...play, ...dims]).add(noble));
  return stage;
}
