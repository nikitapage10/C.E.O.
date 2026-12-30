import * as THREE from "three";
import type { Element } from "./element.ts";
import { heightAt } from "./world.ts";

/**
 * The monkey in each little world (#1393; Nikita: "It'd be funny if the humans in the animation were monkeys too"). One monkey of
 * our own, dressed for the kind of story: desert robes, armour, a space suit, a wizard's hat. Never a likeness of anybody in the book.
 * It is built standing a unit tall, and everything on it is brushed with paint rather than filled.
 */

const PAINT = `
  float pH(vec3 p) { p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float pN(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f);
    return mix(mix(mix(pH(i), pH(i + vec3(1, 0, 0)), f.x), mix(pH(i + vec3(0, 1, 0)), pH(i + vec3(1, 1, 0)), f.x), f.y), mix(mix(pH(i + vec3(0, 0, 1)), pH(i + vec3(1, 0, 1)), f.x), mix(pH(i + vec3(0, 1, 1)), pH(i + 1.), f.x), f.y), f.z); }`;

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
interface Pose { armL: number; armR: number; outL: number; outR: number; bendL: number; bendR: number; legL: number; legR: number; nod: number }

export class Monkey {
  readonly group = new THREE.Group();
  private u = { uKey: { value: new THREE.Color(1, 1, 1) }, uT: { value: 0 } };
  private mats = new Map<string, THREE.MeshStandardMaterial>();
  private body = new THREE.Group();
  private head = new THREE.Group();
  private arms: { root: THREE.Group; low: THREE.Group; hand: THREE.Group }[] = [];
  private legs: THREE.Group[] = [];
  private kit = new Map<Element, THREE.Object3D[]>();
  private suited: THREE.Mesh[] = [];
  private e: Element = "sand";

  /** A painted cloth, fur or metal: brush strokes along it, a lit side, and a rim of the scene's own light. `flap` makes it blow. */
  private mat(name: string, color: number, o: { rough?: number; metal?: number; flap?: number; stripe?: number; glow?: number; clear?: number } = {}): THREE.MeshStandardMaterial {
    const had = this.mats.get(name);
    if (had) return had;
    const m = new THREE.MeshStandardMaterial({ color, roughness: o.rough ?? 0.85, metalness: o.metal ?? 0, side: THREE.DoubleSide, transparent: true, opacity: o.clear ?? 1, depthWrite: !o.clear });
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, this.u);
      s.vertexShader = `uniform float uT; varying vec3 vOwn;\n${s.vertexShader}`.replace("#include <begin_vertex>", `#include <begin_vertex>
        vOwn = position; ${o.flap ? `float far = clamp(uv.y, 0., 1.); transformed += normal * sin(far * 7. - uT * 9. + uv.x * 3.) * ${o.flap.toFixed(3)} * far; transformed.x += sin(far * 5. - uT * 7.) * ${(o.flap * 0.6).toFixed(3)} * far;` : ""}`);
      s.fragmentShader = `uniform vec3 uKey; varying vec3 vOwn; ${PAINT}\n${s.fragmentShader}`.replace("#include <color_fragment>", `#include <color_fragment>
        float brush = pN(vec3(vOwn.x * 46., vOwn.y * 9., vOwn.z * 46.)) * .6 + pN(vOwn * 21.) * .4; ${o.stripe ? "diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.03, .07, .2), smoothstep(.42, .58, fract(vOwn.y * 9. + pN(vOwn * 14.) * .22)));" : ""}
        diffuseColor.rgb *= .52 + .95 * smoothstep(.18, .82, brush);`)
        .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
        float key = dot(normal, normalize(vec3(-.55, .62, .55))) + (brush - .5) * .5, rim = pow(1. - abs(dot(normal, normalize(vViewPosition))), 2.4);
        totalEmissiveRadiance += diffuseColor.rgb * mix(vec3(.10, .11, .15), vec3(1.0) * (.62 + .38 * uKey), smoothstep(-.15, .7, key)) * .75 + uKey * rim * .5 ${o.glow ? `+ diffuseColor.rgb * ${o.glow.toFixed(2)}` : ""};`);
    };
    m.customProgramCacheKey = () => `monkey:${o.flap ?? 0}:${o.stripe ?? 0}:${o.glow ?? 0}`;
    this.mats.set(name, m);
    return m;
  }

  constructor() {
    const fur = this.mat("fur", 0x7a4a28), skin = this.mat("skin", 0xd9a878), dark = this.mat("dark", 0x120c0a, { rough: 0.2 }), white = this.mat("white", 0xf4ecdd);
    const put = <T extends THREE.Object3D>(o: T, to: THREE.Object3D, x = 0, y = 0, z = 0) => { o.position.set(x, y, z); to.add(o); return o; };
    const ball = (m: THREE.Material, to: THREE.Object3D, x: number, y: number, z: number, a: number, b = a, c = a) => { const k = put(new THREE.Mesh(new THREE.SphereGeometry(1, 28, 20), m), to, x, y, z); k.scale.set(a, b, c); return k; };
    const limb = (m: THREE.Material, to: THREE.Object3D, long: number, r: number) => put(new THREE.Mesh(new THREE.CapsuleGeometry(r, long, 6, 14), m), to, 0, -long / 2, 0);
    const { body, head } = this;
    this.group.add(body);
    this.suited.push(ball(fur, body, 0, 0.42, 0, 0.18, 0.24, 0.155));
    ball(skin, body, 0, 0.4, 0.05, 0.12, 0.17, 0.115);
    put(head, body, 0, 0.66, 0);
    ball(fur, head, 0, 0.15, 0, 0.2, 0.19, 0.18);
    ball(skin, head, 0, 0.13, 0.075, 0.155, 0.135, 0.12);
    ball(skin, head, 0, 0.075, 0.15, 0.105, 0.075, 0.08);
    for (const s of [-1, 1]) {
      ball(fur, head, s * 0.2, 0.15, 0, 0.075, 0.085, 0.035);
      ball(skin, head, s * 0.205, 0.15, 0.018, 0.05, 0.06, 0.028);
      ball(white, head, s * 0.062, 0.175, 0.165, 0.042, 0.05, 0.028);
      ball(dark, head, s * 0.058, 0.172, 0.187, 0.022, 0.029, 0.016);
      ball(dark, head, s * 0.022, 0.1, 0.225, 0.009, 0.007, 0.006);
    }
    // A mouth, open in alarm or delight.
    ball(this.mat("mouth", 0x5b1512), head, 0, 0.045, 0.212, 0.036, 0.024, 0.014);
    ball(fur, head, 0, 0.35, 0.02, 0.05, 0.05, 0.045);
    for (const s of [-1, 1]) {
      const root = put(new THREE.Group(), body, s * 0.165, 0.56, 0), low = new THREE.Group(), hand = new THREE.Group();
      this.suited.push(limb(fur, root, 0.17, 0.046));
      put(low, root, 0, -0.18, 0);
      this.suited.push(limb(fur, low, 0.15, 0.04));
      put(hand, low, 0, -0.18, 0);
      ball(skin, hand, 0, 0, 0, 0.05, 0.05, 0.045);
      this.arms.push({ root, low, hand });
      const leg = put(new THREE.Group(), body, s * 0.09, 0.24, 0);
      this.suited.push(limb(fur, leg, 0.15, 0.055));
      ball(skin, leg, 0, -0.205, 0.04, 0.055, 0.032, 0.09);
      this.legs.push(leg);
    }
    const tail = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(0, 0.28, -0.13), V(0.08, 0.2, -0.3), V(0.22, 0.3, -0.38), V(0.27, 0.48, -0.34), V(0.19, 0.55, -0.3), V(0.15, 0.46, -0.3)]), 48, 0.022, 10), fur);
    body.add(tail);

    /* ── what it wears ── */
    const wear = (e: Element | Element[], ...o: THREE.Object3D[]) => { for (const k of [e].flat()) this.kit.set(k, [...(this.kit.get(k) ?? []), ...o]); };
    /** Cloth hung round it, its hem uneven. */
    const robe = (m: THREE.Material, foot = 0.1, wide = 0.27) => {
      const g = new THREE.LatheGeometry([[0.1, 0.65], [0.17, 0.61], [0.2, 0.48], [0.195, 0.4], [0.23, 0.26], [wide, foot]].map(([x, y]) => new THREE.Vector2(x, y)), 40), p = g.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < p.count; i++) {
        const y = p.getY(i), k = Math.max(0, (0.5 - y) / 0.4), a = Math.atan2(p.getX(i), p.getZ(i)), f = 1 + 0.09 * k * Math.sin(a * 7 + 1) + 0.05 * k * Math.sin(a * 13);
        p.setXYZ(i, p.getX(i) * f, y + 0.05 * k * k * Math.sin(a * 5 + 2), p.getZ(i) * f);
      }
      g.computeVertexNormals();
      return put(new THREE.Mesh(g, m), body);
    };
    const hood = (m: THREE.Material) => {
      // A shell with a round window for the face, drawn up to a soft point behind.
      const g = new THREE.SphereGeometry(0.25, 56, 40), p = g.attributes.position as THREE.BufferAttribute, ix = [...g.index!.array], keep: number[] = [];
      const gone = (i: number) => p.getZ(i) > 0.02 && Math.hypot(p.getX(i), (p.getY(i) + 0.02) * 0.92) < 0.178;
      for (let i = 0; i < ix.length; i += 3) if (!gone(ix[i]!) && !gone(ix[i + 1]!) && !gone(ix[i + 2]!)) keep.push(ix[i]!, ix[i + 1]!, ix[i + 2]!);
      for (let i = 0; i < p.count; i++) { const k = Math.max(0, p.getY(i) / 0.25) ** 3; p.setXYZ(i, p.getX(i) * (1 - 0.25 * k), p.getY(i) + 0.08 * k, p.getZ(i) - 0.09 * k); }
      g.setIndex(keep);
      g.computeVertexNormals();
      const k = put(new THREE.Mesh(g, m), head, 0, 0.14, -0.015), hem = put(new THREE.Mesh(new THREE.TorusGeometry(0.186, 0.026, 12, 44), m), head, 0, 0.125, 0.15);
      hem.scale.y = 1.08;
      const neck = put(new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.055, 12, 36), m), head, 0, -0.035, 0.01);
      neck.rotation.x = Math.PI / 2;
      return [k, hem, neck];
    };
    const cloak = (m: THREE.Material, long = 0.6) => {
      const g = new THREE.PlaneGeometry(0.42, long, 14, 18), p = g.attributes.position as THREE.BufferAttribute, uv = g.attributes.uv as THREE.BufferAttribute;
      for (let i = 0; i < p.count; i++) {
        const k = 0.5 - p.getY(i) / long, x = p.getX(i) * (0.62 + 0.75 * k);
        uv.setY(i, k);
        p.setXYZ(i, x, -k * long * (1 + 0.08 * Math.sin(p.getX(i) * 40)), -0.02 - 0.14 * k + 0.5 * x * x);
      }
      g.computeVertexNormals();
      const c = put(new THREE.Mesh(g, m), body, 0, 0.63, -0.13);
      c.rotation.x = 0.5;
      return c;
    };
    const rod = (m: THREE.Material, long: number, r = 0.016) => new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(0, -long * 0.4, 0), V(0.012, -long * 0.1, 0.006), V(-0.01, long * 0.25, 0), V(0.006, long * 0.6, 0)]), 24, r, 9), m);
    const wood = this.mat("wood", 0x6b4526), steel = this.mat("steel", 0x8f9db0, { rough: 0.35, metal: 0.55 }), gold = this.mat("gold", 0xc99a3f, { rough: 0.35, metal: 0.5 });

    // Sand: a wanderer's robes, a hood, goggles, a scarf in the wind, and a board under its feet.
    {
      const cloth = this.mat("sandCloth", 0xb79a74), scarf = this.mat("scarf", 0x8d3b22, { flap: 0.05 }), glass = this.mat("amber", 0x2c6fd6, { rough: 0.15, glow: 1.4 });
      const tails = put(new THREE.Mesh(new THREE.PlaneGeometry(0.12, 0.7, 6, 26).translate(0, -0.35, 0), scarf), body, 0.05, 0.63, -0.12);
      (tails.geometry.attributes.uv as THREE.BufferAttribute).array.forEach((v, i, a) => { if (i % 2) a[i] = 1 - v; });
      tails.rotation.set(1.25, 0.2, 0.3);
      const eyes = [-1, 1].flatMap((s) => { const ring = put(new THREE.Mesh(new THREE.TorusGeometry(0.056, 0.016, 10, 28), wood), head, s * 0.066, 0.172, 0.19), g = ball(glass, head, s * 0.066, 0.172, 0.188, 0.05, 0.05, 0.018); return [ring, g]; });
      const board = ball(wood, body, 0, -0.015, 0.02, 0.13, 0.022, 0.5);
      board.rotation.y = Math.PI / 2;
      wear("sand", robe(cloth, 0.12, 0.25), ...hood(cloth), tails, ...eyes, board);
    }
    // Storm and fire: armour and a cape, blue for one and red for the other.
    const plate = ball(steel, body, 0, 0.47, 0.012, 0.195, 0.18, 0.17), skirt = robe(this.mat("leather", 0x4a2c1c), 0.2, 0.235), shoulders = [-1, 1].map((s) => ball(steel, body, s * 0.185, 0.575, 0, 0.085, 0.06, 0.085));
    skirt.scale.set(1, 0.72, 1);
    const dome = put(new THREE.Mesh(new THREE.SphereGeometry(0.222, 36, 20, 0, 6.3, 0, 1.45), steel), head, 0, 0.17, -0.02), crest = put(new THREE.Mesh(new THREE.TorusGeometry(0.21, 0.028, 10, 32, 2.6), gold), head, 0, 0.18, -0.03);
    crest.rotation.set(0, Math.PI / 2, 0.3);
    wear(["storm", "fire"], plate, skirt, ...shoulders, dome, crest);
    wear("storm", cloak(this.mat("blueCape", 0x2a57a8, { flap: 0.07 }), 0.72));
    wear("fire", cloak(this.mat("redCape", 0x9d2417, { flap: 0.03 })));
    {
      const spear = put(rod(wood, 1.1), this.arms[1]!.hand);
      spear.add(put(new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.17, 12), steel), spear, 0.006, 0.74, 0));
      spear.rotation.x = Math.PI / 2;
      wear("storm", spear);
      // Fire: supper on a stick.
      const stick = put(rod(wood, 0.95, 0.012), this.arms[1]!.hand), banana = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.045, 12, 26, 2.1), this.mat("banana", 0xf0c22c, { glow: 0.25 }));
      put(banana, stick, -0.05, 0.6, 0);
      banana.scale.z = 0.95;
      stick.rotation.x = Math.PI - 0.35;
      wear("fire", stick);
    }
    // Sea: a striped shirt, a sailor's cap, a boat too small for this, and oars.
    {
      const shirt = ball(this.mat("shirt", 0xe9e2d0, { stripe: 1 }), body, 0, 0.44, 0, 0.195, 0.225, 0.17), cap = put(new THREE.Mesh(new THREE.LatheGeometry([[0, 0.12], [0.15, 0.11], [0.165, 0.06], [0.2, 0.05], [0.215, 0.0], [0.17, -0.02]].map(([x, y]) => new THREE.Vector2(x, y)), 36), white), head, 0.02, 0.3, -0.02);
      cap.rotation.set(-0.15, 0, -0.2);
      const hull = new THREE.SphereGeometry(1, 40, 18, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5), boat = put(new THREE.Mesh(hull, wood), body, 0, 0.3, 0.05), lip = put(new THREE.Mesh(new THREE.TorusGeometry(1, 0.045, 8, 48), this.mat("lip", 0xa8452c)), body, 0, 0.3, 0.05);
      boat.scale.set(0.3, 0.3, 0.62);
      lip.rotation.x = Math.PI / 2;
      lip.scale.set(0.3, 0.62, 0.6);
      const oars = this.arms.map((a, i) => { const o = put(rod(wood, 0.85, 0.014), a.hand); ball(wood, o, 0, 0.52, 0, 0.05, 0.11, 0.012); o.rotation.set(2.1, 0, i ? 0.7 : -0.7); return o; });
      wear("sea", shirt, cap, boat, lip, ...oars);
    }
    // Stars: a suit, a pack and a glass bowl over its head.
    {
      const suit = this.mat("suit", 0xe6e4de, { rough: 0.6 }), trim = this.mat("trim", 0xd4602a);
      const bowl = ball(this.mat("bowl", 0x9cc4ff, { clear: 0.17, rough: 0.05 }), head, 0, 0.14, 0.02, 0.285, 0.285, 0.285), collar = put(new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.04, 12, 36), trim), head, 0, -0.06, 0);
      bowl.renderOrder = 9;
      collar.rotation.x = Math.PI / 2;
      wear("stars", bowl, collar, ball(suit, body, 0, 0.42, 0, 0.215, 0.255, 0.19), ball(suit, body, 0, 0.47, -0.19, 0.15, 0.19, 0.09), ball(trim, body, 0.0, 0.47, 0.185, 0.055, 0.045, 0.02));
      wear("stars", new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(0, 0.4, -0.25), V(-0.3, 0.1, -0.5), V(-0.1, -0.5, -0.6), V(-0.6, -1.0, -0.6), V(-0.5, -1.9, -0.4)]), 70, 0.013, 8), trim));
      body.add(this.kit.get("stars")!.at(-1)!);
    }
    // Frost: a parka with a fur ring, and a flag to leave up there.
    {
      const parka = this.mat("parka", 0xb8402a), ring = put(new THREE.Mesh(new THREE.TorusGeometry(0.195, 0.05, 14, 40), white), head, 0, 0.125, 0.15), pole = put(rod(wood, 1.25), this.arms[1]!.hand);
      const flag = put(new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.42, 8, 18).rotateZ(Math.PI / 2).translate(0.21, 0, 0), this.mat("flag", 0xf0c22c, { flap: 0.045 })), pole, 0, 0.63, 0);
      flag.rotation.y = 0.3;
      pole.rotation.x = 1.55;
      wear("frost", robe(parka, 0.2, 0.22), ...hood(parka), ring, pole);
    }
    // Wild: a ranger's green cloak and a lantern on a staff.
    {
      const green = this.mat("green", 0x3f5f34), staff = put(rod(wood, 1.15), this.arms[1]!.hand), lamp = ball(this.mat("lamp", 0xffc65a, { glow: 2.6 }), staff, 0.07, 0.58, 0, 0.05, 0.065, 0.05);
      put(new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.01, 8, 20), gold), staff, 0.045, 0.67, 0);
      lamp.renderOrder = 6;
      staff.rotation.x = 1.6;
      wear("wild", robe(green, 0.14, 0.25), ...hood(green), staff);
    }
    // Arcane: a wizard's hat with a bend in it, robes, and a staff with a light.
    {
      const plum = this.mat("plum", 0x4c2b8a), hat = new THREE.Group(), staff = put(rod(wood, 1.2), this.arms[1]!.hand), cone = new THREE.CylinderGeometry(0.012, 0.175, 0.5, 32, 14, true), p = cone.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < p.count; i++) { const k = (p.getY(i) + 0.25) / 0.5; p.setX(i, p.getX(i) + 0.17 * k * k * k); p.setZ(i, p.getZ(i) - 0.1 * k * k); }
      cone.computeVertexNormals();
      put(new THREE.Mesh(cone, plum), hat, 0, 0.24, 0);
      put(new THREE.Mesh(new THREE.TorusGeometry(0.172, 0.026, 10, 36), gold), hat, 0, 0.02, 0).rotation.x = Math.PI / 2;
      const brim = new THREE.RingGeometry(0.12, 0.34, 44, 4).rotateX(-Math.PI / 2), b = brim.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < b.count; i++) { const a = Math.atan2(b.getZ(i), b.getX(i)); b.setY(i, 0.035 * Math.sin(a * 3 + 1) * (Math.hypot(b.getX(i), b.getZ(i)) / 0.34)); }
      brim.computeVertexNormals();
      hat.add(new THREE.Mesh(brim, plum));
      put(hat, head, 0, 0.27, -0.015).rotation.set(-0.12, 0, -0.08);
      staff.rotation.x = 2;
      ball(this.mat("orb", 0xd9a0ff, { glow: 3 }), staff, 0, 0.76, 0, 0.065);
      wear("arcane", robe(plum, 0.1, 0.28), hat, staff);
    }
    // Beast: the office shirt and tie it was wearing when all this began, and a sword it was handed since.
    {
      const shirt = this.mat("office", 0xe4e2dc), red = this.mat("tie", 0xb3261e, { flap: 0.03 }), sword = put(new THREE.Group(), this.arms[1]!.hand), tie = put(new THREE.Mesh(new THREE.PlaneGeometry(0.085, 0.34, 6, 16).translate(0, -0.17, 0), red), body, 0, 0.6, 0.165);
      const p = tie.geometry.attributes.position as THREE.BufferAttribute, uv = tie.geometry.attributes.uv as THREE.BufferAttribute;
      for (let i = 0; i < p.count; i++) { const k = -p.getY(i) / 0.34; p.setX(i, p.getX(i) * (0.45 + 0.7 * k) * (k > 0.93 ? 0.3 : 1)); uv.setY(i, k); }
      this.mat("slacks", 0x2b3242);
      put(new THREE.Mesh(new THREE.TorusGeometry(0.115, 0.034, 10, 32), shirt), head, 0, -0.035, 0.01).rotation.x = Math.PI / 2;
      const collar = head.children.at(-1)!, blade = ball(this.mat("blade", 0xbfeee6, { rough: 0.2, metal: 0.3, glow: 0.7 }), sword, 0, 0.42, 0, 0.034, 0.36, 0.011), guard = ball(gold, sword, 0, 0.07, 0, 0.11, 0.022, 0.026);
      sword.add(rod(wood, 0.16, 0.017));
      sword.rotation.x = 1.5;
      wear("beast", ball(shirt, body, 0, 0.43, 0, 0.196, 0.235, 0.17), tie, collar, sword, blade, guard);
    }
    // Fleet: soldier's armour over the suit, a visor, and something loud to fire.
    {
      const drab = this.mat("drab", 0x56613f, { rough: 0.6 }), visor = this.mat("visor", 0xffb347, { rough: 0.1, glow: 0.9 }), gun = put(new THREE.Group(), this.arms[1]!.hand), helm = put(new THREE.Mesh(new THREE.SphereGeometry(0.232, 36, 22, 0, 6.3, 0, 1.4), drab), head, 0, 0.165, -0.015), band = ball(visor, head, 0, 0.18, 0.12, 0.135, 0.05, 0.09);
      ball(steel, gun, 0, 0.16, 0, 0.042, 0.24, 0.05);
      ball(drab, gun, 0, 0.0, -0.05, 0.03, 0.09, 0.05);
      ball(visor, gun, 0, 0.4, 0, 0.026, 0.02, 0.026);
      gun.rotation.x = 1.7;
      wear("fleet", ball(drab, body, 0, 0.46, 0.01, 0.2, 0.18, 0.175), ball(drab, body, 0, 0.45, -0.18, 0.13, 0.17, 0.08), ...[-1, 1].map((s) => ball(drab, body, s * 0.185, 0.575, 0, 0.08, 0.06, 0.085)), helm, band, gun);
    }
    this.group.traverse((o) => void ((o.renderOrder = Math.max(o.renderOrder, 5)), (o.frustumCulled = false)));
  }

  wear(e: Element, light: THREE.Color) {
    this.e = e;
    this.u.uKey.value.copy(light);
    for (const l of this.kit.values()) for (const o of l) o.visible = false;
    for (const o of this.kit.get(e) ?? []) o.visible = true;
    const own = this.mats.get(e === "stars" || e === "fleet" ? "suit" : e === "beast" ? "office" : "fur")!;
    // The legs come fourth and seventh.
    this.suited.forEach((m, i) => void (m.material = e === "beast" && i % 3 === 0 && i ? this.mats.get("slacks")! : own));
  }

  private pose(p: Partial<Pose>) {
    const q = { armL: 0, armR: 0, outL: 0.25, outR: 0.25, bendL: 0.3, bendR: 0.3, legL: 0, legR: 0, nod: 0, ...p }, [l, r] = this.arms;
    l!.root.rotation.set(-q.armL, 0, -q.outL);
    r!.root.rotation.set(-q.armR, 0, q.outR);
    l!.low.rotation.x = -q.bendL;
    r!.low.rotation.x = -q.bendR;
    this.legs[0]!.rotation.x = -q.legL;
    this.legs[1]!.rotation.x = -q.legR;
    this.head.rotation.x = q.nod;
  }

  /** `up`, 0 to 1: how far the world has come out. */
  step(t: number, up: number) {
    const g = this.group, { sin, cos } = Math, at = (x: number, z: number) => heightAt(this.e, x, z) + 0.0175, size = 0.066 * Math.min(1, Math.max(0, up * 1.6 - 0.6));
    this.u.uT.value = t;
    g.visible = size > 0.0005;
    if (!g.visible) return;
    g.scale.setScalar(size);
    this.body.rotation.set(0, 0, 0);
    if (this.e === "sand") {
      // Down one face and up the next, just ahead of the wall.
      const w = t * 0.62, x = 0.105 * sin(w), z = 0.068 + 0.022 * sin(w * 2 + 0.6), dx = cos(w), dz = 0.42 * cos(w * 2 + 0.6), h = (at(x - 0.012, z) + at(x, z) + at(x + 0.012, z)) / 3 - 0.004, slope = (at(x + 0.012, z) - at(x - 0.012, z)) / 0.024;
      g.position.set(x, h + 0.002 + 0.006 * Math.max(0, sin(w * 3)), z);
      g.rotation.set(0, dx > 0 ? 0.55 - dz * 0.4 : -0.55 + dz * 0.4, slope * 0.7 - dx * 0.1);
      this.body.rotation.set(0.12, 0, -dx * 0.22);
      this.pose({ outL: 1.25 + 0.25 * sin(t * 5), outR: 1.2 + 0.25 * cos(t * 4.3), bendL: 0.5, bendR: 0.6, armL: 0.2, armR: 0.3, nod: -0.08 });
    } else if (this.e === "storm") {
      const a = -t * 1.5, r = 0.082 + 0.012 * sin(t * 0.7);
      g.position.set(cos(a) * r, 0.105 + 0.022 * sin(t * 1.1), 0.02 + sin(a) * r * 0.72);
      g.rotation.set(0.5 * sin(t * 1.3), -a + 1.2, 0.7 + 0.5 * sin(t * 0.9));
      this.pose({ armL: 2.6 + 0.4 * sin(t * 11), armR: 1.5, outL: 0.7, outR: 0.5, legL: 0.9 * sin(t * 12), legR: -0.9 * sin(t * 12), nod: -0.2 });
    } else if (this.e === "sea") {
      const a = -t * 0.62, r = 0.092, row = t * 6;
      g.position.set(cos(a) * r, 0.019 + 0.004 * sin(t * 3), 0.012 + sin(a) * r * 0.74);
      g.rotation.set(0.12 * sin(t * 2.6), -a, -0.3 + 0.1 * sin(t * 2), "YXZ");
      this.pose({ armL: 0.9 + 0.5 * sin(row), armR: 0.9 + 0.5 * sin(row + 0.4), outL: 0.35, outR: 0.35, bendL: 0.7 + 0.4 * cos(row), bendR: 0.7 + 0.4 * cos(row + 0.4), legL: 1.4, legR: 1.4, nod: -0.1 });
    } else if (this.e === "stars") {
      g.position.set(-0.085 + 0.012 * sin(t * 0.31), 0.088 + 0.012 * sin(t * 0.47), 0.085);
      g.rotation.set(0.15 * sin(t * 0.4), 0.5 + 0.3 * sin(t * 0.23), 0.3 + 0.2 * sin(t * 0.36));
      this.pose({ outL: 0.9 + 0.1 * sin(t), armL: 0.3, armR: 2.6, outR: 0.5 + 0.35 * sin(t * 2.6), bendR: 0.3 + 0.3 * sin(t * 2.6), legL: 0.4 + 0.2 * sin(t * 0.8), legR: -0.2 + 0.2 * cos(t * 0.7) });
    } else if (this.e === "fire") {
      const jump = Math.max(0, sin(t * 1.1) - 0.9) * 10;
      g.position.set(-0.098, at(-0.098, 0.055) - 0.002 + 0.012 * Math.abs(sin(t * 9)) * jump, 0.062);
      g.rotation.set(0, 0.85 + 0.06 * sin(t * 0.8), 0);
      this.pose({ armR: 1.05 + 0.05 * sin(t * 1.9), bendR: 0.25, outR: 0.1, armL: 1.9 * jump + 0.3, outL: 0.5, nod: -0.05 + 0.05 * sin(t * 1.4) });
    } else if (this.e === "frost") {
      const w = t * 3;
      g.position.set(0.035, at(0.035, 0.088), 0.092);
      g.rotation.set(0.1, -0.35, 0.02 * sin(t * 21));
      this.pose({ armR: 1.25 + 0.06 * sin(w), outR: 0.35, bendR: 0.35, armL: 0.5 + 0.35 * sin(w), legL: 0.35 * sin(w), legR: -0.35 * sin(w), nod: 0.05 });
    } else if (this.e === "wild") {
      const w = t * 0.2, x = 0.115 * sin(w), z = 0.104, step = t * 5;
      g.position.set(x, at(x, z) + 0.001 * Math.abs(sin(step)), z);
      g.rotation.set(0, cos(w) > 0 ? 1.0 : -1.0, 0.05 * sin(step));
      this.pose({ armR: 1.1 + 0.1 * sin(step), bendR: 0.5, outR: 0.2, armL: -0.5 * sin(step), legL: 0.55 * sin(step), legR: -0.55 * sin(step), nod: 0.08 * sin(t * 0.9) });
    } else if (this.e === "beast") {
      // Standing its ground, more or less: it hops back as the thing comes down, and swings.
      const k = (0.5 + 0.5 * sin(t * 0.95)) ** 5, x = -0.055 - 0.02 * k, z = 0.075 + 0.018 * k;
      g.position.set(x, at(x, z) + 0.016 * sin(Math.PI * k), z);
      g.rotation.set(-0.18 * k, 1.75 - 0.25 * k, 0.05 * sin(t * 1.3));
      this.pose({ armR: 1.7 + 1.0 * k + 0.12 * sin(t * 3), outR: 0.45, bendR: 0.35, armL: 0.5 + 1.2 * k, outL: 0.7, legL: 0.3 + 0.3 * k, legR: -0.35, nod: -0.25 });
    } else if (this.e === "fleet") {
      // On the back of our ship; own.ts moves it the same way.
      g.position.set(-0.045 + 0.04 * sin(t * 0.3) + 0.004, 0.118 + 0.006 * sin(t * 0.8) + 0.0135 + 0.0175, 0.05);
      g.rotation.set(0, 1.15 + 0.35 * sin(t * 0.7), 0.05 * sin(t * 2.1));
      this.pose({ armR: 1.75 + 0.08 * sin(t * 26) * Math.max(0, sin(t * 2.2)), outR: 0.15, bendR: 0.1, armL: 1.3, outL: -0.1, bendL: 0.7, legL: 0.3, legR: -0.3, nod: -0.22 });
    } else {
      g.position.set(-0.092 + 0.006 * sin(t * 0.6), 0.09 + 0.01 * sin(t * 1.3), 0.075);
      g.rotation.set(0, 0.75 + 0.1 * sin(t * 0.5), 0.06 * sin(t * 0.9));
      this.pose({ armR: 1.9 + 0.2 * sin(t * 1.7), outR: 0.3, bendR: 0.2, armL: 1.7 + 0.3 * sin(t * 1.7 + 1), outL: 0.7, legL: 0.5, legR: 0.2, nod: -0.18 });
    }
  }
}
