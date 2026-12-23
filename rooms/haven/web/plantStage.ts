import * as THREE from "three";
import { HOUSE_LOOK, PACT, SIGILS, drawArms, drawSigil, type House } from "./plantCrest.ts";

/**
 * A noble's portrait (#1352): the dark stage a plant is shown on when it is opened. A plinth, a velvet curtain and the
 * house's painted banner in its colours, one beam from above with dust in it, and the noble's own regalia. Across from the
 * cloth hangs a pane of light with the sigil of the Great House it keeps a pact with, and that House's wires run over
 * the floor and climb the plinth the way a vine would: the grown and the made. All drawn in code.
 * An absent noble (`away`, `gone`) gets the bare plinth, and one who is gone leaves a crown on it.
 */
export type StageId = House | "away" | "gone";
export interface Stage {
  /** Set at the plant's foot: its origin is the top of the plinth. */
  group: THREE.Group;
  /** What the camera frames, from the top of the plinth. */
  view: { y: number; w: number; h: number; yaw: number; pitch: number };
  /** `t` seconds since the light came up; `droop` 0 to 1, how thirsty the plant looks. */
  step: (t: number, droop: number, time: number) => void;
}

/** Per plant: the plinth's size, how high its crown sits, and the frame round it all. */
const SET: Record<StageId, { r: number; tall: number; crown: [number, number, number]; tilt: number; y: number; h: number }> = {
  pothos: { r: 0.105, tall: 0.62, crown: [0, 0.285, 0.02], tilt: -0.1, y: 0.0, h: 0.98 },
  philodendron: { r: 0.112, tall: 0.66, crown: [0, 0.335, 0.03], tilt: 0.06, y: 0.0, h: 1.0 },
  fig: { r: 0.21, tall: 0.26, crown: [0.0, 0.755, 0.0], tilt: -0.08, y: 0.4, h: 1.26 },
  snake: { r: 0.23, tall: 0.24, crown: [0.0, 0.52, 0.0], tilt: 0.16, y: 0.3, h: 1.06 },
  zz: { r: 0.21, tall: 0.26, crown: [0, 0.47, 0.03], tilt: 0, y: 0.23, h: 0.92 },
  away: { r: 0.18, tall: 0.3, crown: [0, 0, 0], tilt: 0, y: 0.16, h: 0.9 },
  gone: { r: 0.18, tall: 0.3, crown: [0, 0.075, 0], tilt: 0.1, y: 0.14, h: 0.8 },
};
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

export function createStage(id: StageId, env: THREE.Texture | null, pot: { r: number; h: number }): Stage {
  const group = new THREE.Group(), set = SET[id];
  const look = id === "away" || id === "gone" ? { cloth: "#23202c", trim: "#efe6ff" } : HOUSE_LOOK[id];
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
  const floor = add(group, new THREE.CircleGeometry(2.4, 72), new THREE.MeshPhysicalMaterial({ color: 0x15131a, roughness: 0.34, clearcoat: 0.5, clearcoatRoughness: 0.3, envMap: env, envMapIntensity: 0.1 }), 0, -T, 0);
  floor.rotation.x = -Math.PI / 2;
  floor.castShadow = false;

  /* ── the curtain, the banner and the pane across from it ── */
  let wires: THREE.ShaderMaterial | null = null;
  const drape = new THREE.PlaneGeometry(4.4, 2.9, 260, 1), dp = drape.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < dp.count; i++) {
    const x = dp.getX(i);
    dp.setZ(i, 0.055 * Math.sin(x * 27 + Math.sin(x * 5) * 1.4) + 0.02 * Math.sin(x * 61));
  }
  drape.computeVertexNormals();
  const velvet = new THREE.MeshPhysicalMaterial({ color: new THREE.Color(look.cloth).multiplyScalar(0.55), roughness: 1, sheen: 1, sheenRoughness: 0.45, sheenColor: new THREE.Color(look.cloth).multiplyScalar(0.9) });
  add(group, drape, velvet, 0, -T + 1.42, -1.0).castShadow = false;
  if (id !== "away" && id !== "gone") {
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
    const bw = 0.3, bh = 0.62, top = set.y + set.h / 2 - 0.07;
    const cg = new THREE.PlaneGeometry(bw, bh, 24, 24), cp = cg.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < cp.count; i++) {
      const u = cp.getX(i) / bw, v = 0.5 - cp.getY(i) / bh;
      // A swallowtail foot, and soft folds that deepen toward it.
      cp.setXYZ(i, cp.getX(i), cp.getY(i) - Math.max(0, v - 0.8) * 0.75 * (Math.abs(u) * 2 - 0.5) * bh * 0.7, 0.016 * v * Math.sin(u * 13 + v * 2));
    }
    cg.computeVertexNormals();
    const hang = (s: number) => {
      const b = new THREE.Group();
      b.position.set(s * 0.46, top, -0.42);
      b.rotation.y = -s * 0.2;
      group.add(b);
      return b;
    };
    const left = hang(-1);
    add(left, cg, cloth, 0, -bh / 2, 0);
    add(left, new THREE.CylinderGeometry(0.007, 0.007, bw + 0.07, 14), gold).rotation.z = Math.PI / 2;
    for (const e of [-1, 1]) add(left, new THREE.SphereGeometry(0.014, 16, 12), gold, (e * (bw + 0.07)) / 2, 0, 0);

    // The Great House's pane: smoked glass with its sigil in light.
    const ally = PACT[id], glow = SIGILS[ally].glow, pc = document.createElement("canvas");
    pc.width = 384;
    pc.height = 768;
    const y = pc.getContext("2d")!;
    y.fillStyle = "rgba(10,14,22,.62)";
    y.fillRect(0, 0, 384, 768);
    y.strokeStyle = glow;
    y.globalAlpha = 0.13;
    y.lineWidth = 1;
    for (let i = 0; i < 768; i += 6) y.strokeRect(-2, i, 390, 0.01);
    y.globalAlpha = 0.8;
    y.lineWidth = 3;
    y.strokeRect(14, 14, 356, 740);
    // Its border runs on as traces, with a pad at each end.
    y.globalAlpha = 0.6;
    y.fillStyle = glow;
    for (let i = 0; i < 9; i++) {
      const px = 60 + i * 33, len = 60 + ((i * 53) % 90);
      y.beginPath();
      y.moveTo(px, 754);
      y.lineTo(px, 754 - len);
      y.lineTo(px + (i % 2 ? 14 : -14), 740 - len);
      y.stroke();
      y.beginPath();
      y.arc(px + (i % 2 ? 14 : -14), 734 - len, 6, 0, 7);
      y.fill();
    }
    y.globalAlpha = 1;
    drawSigil(y, ally, 192, 150, 300);
    const light = new THREE.CanvasTexture(pc);
    light.colorSpace = THREE.SRGBColorSpace;
    light.anisotropy = 8;
    const right = hang(1);
    const pane = add(right, new THREE.PlaneGeometry(bw, bh * 0.98), new THREE.MeshBasicMaterial({ map: light, transparent: true, side: THREE.DoubleSide, toneMapped: false }), 0, -bh / 2, 0);
    pane.castShadow = false;
    add(right, new THREE.BoxGeometry(bw + 0.02, 0.008, 0.012), iron);

    // Its wires: square turns over the floor, then up the plinth and round the pot's foot.
    wires = new THREE.ShaderMaterial({
      uniforms: { uT: { value: 0 }, uK: { value: 0 }, uC: { value: new THREE.Color(glow) } },
      vertexShader: "attribute float aS; varying float vU,vS; void main(){vU=uv.x;vS=aS;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
      fragmentShader: "uniform float uT,uK; uniform vec3 uC; varying float vU,vS; void main(){if(vU>uK)discard;float p=fract(vU-uT*.16+vS);float run=pow(p,14.);gl_FragColor=vec4(uC*(.34+1.5*run),1.);\n#include <colorspace_fragment>\n}",
    });
    for (let i = 0; i < 7; i++) {
      const a = -0.35 + i * 0.42, c = Math.cos(a), n = Math.sin(a), F = -T + 0.004, x0 = 0.36 + i * 0.045, zMid = -0.3 + i * 0.085, rr = R * 1.19, col = R * 0.875;
      const at = [V(x0, F, -0.46), V(x0, F, zMid), V(Math.max(c * rr + 0.05, 0.02), F, zMid + 0.02), V(c * rr, F, n * rr), V(c * rr, -T + 0.045, n * rr), V(c * col, -T + 0.075, n * col)];
      const path = new THREE.CurvePath<THREE.Vector3>();
      for (let k = 1; k < at.length; k++) path.add(new THREE.LineCurve3(at[k - 1]!, at[k]!));
      // Off the floor it stops being a circuit and starts to grow: a curl up the column.
      const grow = Array.from({ length: 14 }, (_, k) => {
        const t = k / 13, w = a + Math.sin(t * 5 + i) * 0.28 * t;
        return V(Math.cos(w) * col * 1.012, -T + 0.075 + (T - 0.135) * t * (0.72 + 0.28 * Math.sin(i * 2.3) ** 2), Math.sin(w) * col * 1.012);
      });
      path.add(new THREE.CatmullRomCurve3(grow));
      const tube = new THREE.TubeGeometry(path, 150, 0.0022, 6);
      tube.setAttribute("aS", new THREE.BufferAttribute(new Float32Array(tube.attributes.position!.count).fill(i * 0.37), 1));
      group.add(new THREE.Mesh(tube, wires));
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
    cushion(0.055, 0.017, -0.135, 0.13);
    orb(group, 0.031, -0.135, 0.062, 0.13);
  } else if (id === "gone") {
    // Her crown, left on a cushion.
    cushion(0.125, 0.035);
    band(0.07, 0.022, gold);
    for (let i = 0; i < 8; i++) {
      const g = round(crown, 0.071, (i / 8) * Math.PI * 2, 0.022);
      add(g, flat((s) => s.moveTo(-0.012, 0).quadraticCurveTo(-0.003, 0.012, 0, 0.046).quadraticCurveTo(0.003, 0.012, 0.012, 0), 0.003), gold).rotation.x = 0.16;
      add(g, new THREE.SphereGeometry(0.0055, 14, 10), pearl, 0, 0.049, 0.009);
    }
  }

  const [cx, cy, cz] = set.crown;
  return {
    group,
    view: { y: set.y, w: 1.24, h: set.h, yaw: 0, pitch: 0.07 },
    step(t, droop, time) {
      // The light comes up, then the crown is lowered on; a thirsty plant can't quite hold it straight.
      const k = Math.min(1, Math.max(0, (t - 0.55) / 1.5)), ease = 1 - Math.pow(1 - k, 3);
      crown.visible = t > 0.5;
      crown.position.set(cx, cy + (1 - ease) * 0.34 - droop * 0.035, cz);
      crown.rotation.set(0.1, (1 - ease) * 2.4, set.tilt - droop * 0.3);
      beamMat.uniforms.uK!.value = dustMat.uniforms.uK!.value = Math.min(1, t / 0.9);
      dustMat.uniforms.uT!.value = time;
      if (wires) {
        wires.uniforms.uT!.value = time;
        wires.uniforms.uK!.value = Math.min(1, Math.max(0, (t - 0.3) / 1.8));
      }
    },
  };
}
