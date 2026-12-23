import * as THREE from "three";
import { add, clamp, Ease, freeShapes, loft, plate, roundRect, rr, turned, type Machine, type Mats, type XZ } from "./kit.ts";

/**
 * Petlibro's Dockstream, the fountain: a rounded tank 27 cm wide on a slim base, a steel tray across its top, and a
 * flower of a spout the water climbs out of. Opened, the tank turns to glass and shows how much water is really left.
 */
export interface DockstreamState {
  /** 0 to 100, or null when it didn't say. */
  water: number | null;
  flowing: boolean;
  online: boolean;
}

const W = 2.7;
const D = 1.75;
const C = 0.8;
const BASE = 0.4;
const TOP = 2.16;
/** The tank narrows a little toward its foot. */
const wall = (k: number, by = 0): XZ[] => rr(W - 0.22 * (1 - k) - by * 2, D - 0.16 * (1 - k) - by * 2, C - 0.08 * (1 - k) - by);

export function dockstream(M: Mats): Machine<DockstreamState> {
  const g = new THREE.Group();

  /* the base: a black disc under the tank, a slim body under that */
  add(g, loft([{ pts: rr(2.62, 1.68, 0.76), y: 0.03 }, { pts: rr(2.7, 1.76, 0.8), y: 0.07 }, { pts: rr(2.7, 1.76, 0.8), y: 0.26 }, { pts: rr(2.67, 1.73, 0.79), y: 0.29 }], { bottom: true, top: true }), M.shell);
  add(g, loft([{ pts: rr(2.62, 1.68, 0.77), y: 0.28 }, { pts: rr(2.6, 1.66, 0.76), y: 0.36 }, { pts: rr(2.2, 1.3, 0.6), y: 0.44 }], { top: true }), M.gloss);
  const on = M.lamp(0xeaf3f8, 1.2), dim = M.lamp(0x3b4145);
  const lamps = [-0.24, -0.08, 0.08, 0.24].map((x) => {
    const m = add(g, new THREE.CircleGeometry(0.018, 14), on, x, 0.165, 0.885);
    m.castShadow = false;
    return m;
  });
  for (const x of [-0.9, 0.9]) for (const z of [-0.45, 0.45]) add(g, new THREE.CylinderGeometry(0.1, 0.1, 0.05, 16), M.rubber, x, 0.02, z);

  /* the tank */
  const tankMat = M.shell.clone();
  tankMat.side = THREE.DoubleSide;
  const tank = add(g, loft([{ pts: wall(0, 0.5), y: BASE }, { pts: wall(0, 0.24), y: BASE + 0.03 }, { pts: wall(0.03, 0.09), y: BASE + 0.12 }, { pts: wall(0.08, 0.015), y: BASE + 0.27 }, { pts: wall(0.14), y: BASE + 0.42 }, { pts: wall(1), y: TOP - 0.02 }, { pts: wall(1, 0.03), y: TOP }], { bottom: true }), tankMat);
  // The clips at either end.
  for (const s of [-1, 1]) {
    const clip = add(g, plate(roundRect(0.3, 0.36, 0.06), 0.07, 0.025), M.shell, s * (W / 2 - 0.01), TOP - 0.12, 0);
    clip.rotation.y = (s * Math.PI) / 2;
  }

  /* the steel tray and the island it carries */
  const steel = M.steel;
  add(g, loft([{ pts: wall(1, -0.012), y: TOP - 0.015 }, { pts: wall(1, -0.02), y: TOP + 0.015 }, { pts: wall(1, 0.0), y: TOP + 0.035 }, { pts: wall(1, 0.05), y: TOP + 0.02 }, { pts: wall(1, 0.09), y: TOP - 0.08 }, { pts: wall(1, 0.2), y: TOP - 0.17 }, { pts: wall(1, 0.5), y: TOP - 0.19 }], { top: true }), steel);
  add(g, loft([{ pts: rr(1.2, 0.72, 0.24), y: TOP - 0.19 }, { pts: rr(1.16, 0.7, 0.23), y: TOP + 0.04 }, { pts: rr(1.08, 0.62, 0.2), y: TOP + 0.1 }, { pts: rr(0.86, 0.42, 0.14), y: TOP + 0.13 }], { top: true }), M.satin, 0, 0, -0.08);
  // The spout: three petals flaring out of a stem.
  const N = 90, stem: { pts: XZ[]; y: number }[] = [];
  const petal = (r: number, k: number, up = 0): XZ[] => Array.from({ length: N }, (_, i) => { const a = (i / N) * Math.PI * 2, q = r * (1 + k * Math.cos(3 * (a - Math.PI / 2))) + up; return [Math.cos(a) * q, Math.sin(a) * q] as XZ; });
  for (const [r, k, y] of [[0.17, 0, 0], [0.135, 0, 0.09], [0.125, 0.02, 0.2], [0.145, 0.07, 0.3], [0.2, 0.15, 0.39], [0.27, 0.22, 0.44], [0.285, 0.23, 0.45], [0.26, 0.21, 0.445], [0.16, 0.1, 0.38], [0.09, 0, 0.3]] as const) stem.push({ pts: petal(r, k), y: TOP + 0.11 + y });
  add(g, loft(stem, { top: true }), M.satin, 0, 0, -0.08);

  /* water: in the tray, over the petals, and what is left in the tank */
  const uni = { uT: { value: 0 }, uK: { value: 1 } };
  const surfMat = M.water.clone();
  surfMat.opacity = 0.5;
  surfMat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uni);
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vW;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvW = position;");
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vW;\nuniform float uT, uK;")
      // Rings running out from where the three streams land.
      .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
        vec2 gr = vec2(0.);
        for (int i = 0; i < 3; i++) {
          float a = 1.5708 + float(i) * 2.0944;
          vec2 d = vW.xz - vec2(cos(a) * .62, sin(a) * .4 - .08);
          float r = length(d) + .001;
          gr += d / r * cos(r * 26. - uT * 9. - float(i) * 2.) * exp(-r * 1.7);
        }
        gr += vec2(sin(vW.x * 9. + uT * 1.3), cos(vW.z * 11. - uT * 1.1)) * .12;
        normal = normalize(normal + (viewMatrix * vec4(gr.x, 0., gr.y, 0.)).xyz * .3 * uK);`);
  };
  const surf = add(g, loft([{ pts: wall(1, 0.5), y: TOP - 0.075 }, { pts: wall(1, 0.075), y: TOP - 0.075 }]), surfMat);
  surf.renderOrder = 3;
  // Three thin sheets, from the low point between the petals down to the tray.
  const flowMat = M.water.clone();
  flowMat.side = THREE.DoubleSide;
  flowMat.opacity = 0.6;
  flowMat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uni);
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nattribute float along;\nvarying float vA;\nuniform float uT;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvA = along;\ntransformed += normal * sin(along * 22. - uT * 16.) * .008 * along;");
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying float vA;\nuniform float uT, uK;").replace("#include <opaque_fragment>", "diffuseColor.a *= uK * (.82 + .18 * sin(vA * 19. - uT * 18.)) * smoothstep(0., .06, vA);\n#include <opaque_fragment>");
  };
  const streams = new THREE.Group();
  g.add(streams);
  for (let i = 0; i < 3; i++) {
    const a = Math.PI / 2 + (i * Math.PI * 2) / 3 + Math.PI / 3 * 0;
    const dir = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
    const from = new THREE.Vector3(0, TOP + 0.55, -0.08).addScaledVector(dir, 0.3);
    const fall = new THREE.QuadraticBezierCurve3(from, from.clone().addScaledVector(dir, 0.15).add(new THREE.Vector3(0, 0.0, 0)), new THREE.Vector3(dir.x * 0.62, TOP - 0.08, dir.z * 0.42 - 0.08));
    const t = new THREE.TubeGeometry(fall, 22, 0.05, 10), along = new Float32Array(t.attributes.position!.count);
    const p = t.attributes.position as THREE.BufferAttribute;
    const side = new THREE.Vector3(-dir.z, 0, dir.x), v = new THREE.Vector3(), c = new THREE.Vector3();
    for (let k = 0; k < p.count; k++) {
      const u = Math.floor(k / 11) / 22;
      along[k] = u;
      // Wide and flat at the lip, a cord by the time it lands.
      fall.getPoint(u, c);
      v.fromBufferAttribute(p, k).sub(c);
      const sd = v.dot(side);
      v.addScaledVector(side, sd * (1.9 * (1 - u) - 0.35)).add(c);
      p.setXYZ(k, v.x, v.y, v.z);
    }
    t.setAttribute("along", new THREE.BufferAttribute(along, 1));
    t.computeVertexNormals();
    const m = add(streams, t, flowMat);
    m.renderOrder = 4;
  }
  const bodyMat = M.water.clone();
  bodyMat.color.set(0x63b8d8);
  bodyMat.opacity = 0.55;
  const TANK0 = BASE + 0.09, TANK1 = TOP - 0.24;
  const body = add(g, loft([{ pts: wall(0.06, 0.2), y: 0 }, { pts: wall(0.12, 0.07), y: 0.16 }, { pts: wall(1, 0.06), y: 1 }], { top: true, bottom: true }), bodyMat, 0, TANK0, 0);
  body.renderOrder = 1;
  // The pump and its filter, in there too.
  const works = new THREE.Group();
  g.add(works);
  add(works, turned([[0, 0], [0.24, 0], [0.26, 0.04], [0.26, 0.42], [0.2, 0.48], [0.09, 0.5], [0.09, 1.3]], 32), M.satin, 0, BASE + 0.06, -0.08);
  add(works, plate(roundRect(0.92, 0.5, 0.12), 0.16, 0.04).rotateX(-Math.PI / 2), M.cream, 0, TOP - 0.42, -0.08);

  const glass = new Ease(0, 4), level = new Ease(0.6, 2.4), run = new Ease(0, 3);
  let s: DockstreamState = { water: null, flowing: false, online: false }, opened = false;
  return {
    group: g,
    size: [2.74, 2.72, 1.78],
    set(n) {
      s = n;
      for (const l of lamps) l.material = n.online ? on : dim;
    },
    open: (o) => void (opened = o),
    step(dt, t, still) {
      uni.uT.value = still ? 1.7 : t;
      const o = glass.to(opened ? 1 : 0, dt, still), see = o > 0.01;
      if (tankMat.transparent !== see) {
        tankMat.transparent = see;
        tankMat.depthWrite = !see;
        tankMat.needsUpdate = true;
        tank.castShadow = !see;
      }
      tankMat.opacity = 1 - o * 0.8;
      works.visible = see;
      const to = s.water === null ? 0 : clamp(s.water / 100, 0, 1), l = level.to(to, dt, still);
      body.visible = see && l > 0.01;
      body.scale.y = Math.max(0.01, l * (TANK1 - TANK0));
      const k = run.to(s.flowing ? 1 : 0, dt, still);
      uni.uK.value = k;
      streams.visible = k > 0.03;
      return s.flowing || k > 0.03 || Math.abs(o - (opened ? 1 : 0)) > 0.003 || Math.abs(l - to) > 0.003;
    },
    dispose() {
      freeShapes(g);
      for (const m of [tankMat, surfMat, flowMat, bodyMat]) m.dispose();
    },
  };
}
