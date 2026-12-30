import * as THREE from "three";
import { track, type Scene } from "./scene.ts";
import type { Shared } from "./world.ts";

/**
 * The air round a book's little world (#1393; Nikita, 2026-12-30: "adding some more volumetric and atmospheric effects to really fill it
 * out"): sheets of haze that hang between the painted layers and drift, shafts of light fanning out from behind whatever stands in the
 * way of it, and big soft motes near the lens. The shafts come from the world's own small picture (world.ts, `canvas`), so they cost
 * little: it is smeared away from the light at an eighth of the size.
 */

const SHEETS = [{ z: -0.215, y: 0.1, w: 1.05, h: 0.34, at: -285, k: 0.5 }, { z: -0.155, y: 0.05, w: 0.95, h: 0.22, at: -270, k: 0.42 }, { z: 0.14, y: -0.012, w: 0.8, h: 0.12, at: 305, k: 0.3 }] as const;
const MOTES = 26;

export class Air {
  readonly group = new THREE.Group();
  /** Laid over everything, as wide as the picture. */
  readonly shafts: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private canvas = new THREE.WebGLRenderTarget(8, 8, { type: THREE.HalfFloatType, depthBuffer: false });
  private smear: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private inside = new THREE.Scene();
  private u: { uN: { value: THREE.Texture | null }; uHue: { value: THREE.Color }; uUp: THREE.IUniform; uT: THREE.IUniform; uFlash: THREE.IUniform; uThick: { value: number } };
  private lamp = new THREE.Vector3(0.09, 0.27, -0.12);
  private scene: Scene | null = null;

  constructor(shared: Shared) {
    this.u = { uN: { value: null }, uHue: { value: new THREE.Color() }, uUp: shared.uUp, uT: shared.uT, uFlash: shared.uFlash, uThick: { value: 1 } };
    const soft = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending } as const;
    for (const s of SHEETS) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(s.w, s.h), new THREE.ShaderMaterial({
        ...soft, depthTest: true, uniforms: { ...this.u, uK: { value: s.k }, uSeed: { value: s.z * 7 } },
        vertexShader: "varying vec2 vAt; void main() { vAt = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }",
        fragmentShader: `precision highp sampler3D; uniform sampler3D uN; uniform vec3 uHue; uniform float uUp, uT, uFlash, uThick, uK, uSeed; varying vec2 vAt;
          void main() { vec2 q = vAt - .5; float n = texture(uN, vec3(q.x * 1.3 - uT * .010, q.y * .8 + uSeed, uT * .012 + uSeed)).r, m = texture(uN, vec3(q.x * 3.4 - uT * .026, q.y * 2.4, uSeed + .5 - uT * .01)).r;
            float d = smoothstep(.30, .85, n * .62 + m * .38 + .12) * smoothstep(.5, .12, abs(q.x)) * smoothstep(.5, .06, abs(q.y + .06)) * uK * uUp * uThick * (1. + uFlash * 1.6);
            gl_FragColor = vec4(uHue * d * .20, 1.);
            #include <colorspace_fragment>
          }`,
      }));
      m.position.set(0, s.y, s.z);
      m.renderOrder = 5 + s.at / 100;
      m.frustumCulled = false;
      this.group.add(m);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(new Float32Array(MOTES * 3).map((_, i) => (Math.abs(Math.sin(i * 91.7) * 4375.5) % 1) - 0.5), 3));
    const motes = new THREE.Points(g, new THREE.ShaderMaterial({
      ...soft, uniforms: this.u,
      vertexShader: "uniform float uT, uUp; varying float vA; void main() { vec3 q = position; float s = q.x * 40.; vec3 p = vec3((fract(q.x + .5 + uT * (.006 + .012 * abs(q.z))) - .5) * .8, .10 + q.y * .30 + .02 * sin(uT * .5 + s), .16 + .28 * abs(q.z)); vec4 v = modelViewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * v; gl_PointSize = (9. + 26. * abs(q.z)) * 1.1 / -v.z; vA = uUp * (.35 + .65 * sin(uT * .7 + s) * sin(uT * .7 + s)) * smoothstep(.4, .3, abs(p.x)); }",
      fragmentShader: "uniform vec3 uHue; varying float vA; void main() { float d = length(gl_PointCoord - .5) * 2., k = smoothstep(1., .55, d) * (.55 + .45 * smoothstep(.4, .9, d)) * vA * .10; if (k < .002) discard; gl_FragColor = vec4(uHue * k, 1.);\n#include <colorspace_fragment>\n}",
    }));
    motes.renderOrder = 8.6;
    motes.frustumCulled = false;
    this.group.add(motes);

    const full = new THREE.PlaneGeometry(2, 2), vertexShader = "varying vec2 vAt; void main() { vAt = uv; gl_Position = vec4(position.xy, 0., 1.); }";
    this.smear = new THREE.Mesh(full, new THREE.ShaderMaterial({
      depthTest: false, depthWrite: false, uniforms: { uMap: { value: null }, uFrom: { value: new THREE.Vector2() }, uHue: this.u.uHue, uT: shared.uT }, vertexShader,
      // Light is let through where the world is thin, and every step away from it carries a little less.
      fragmentShader: `uniform sampler2D uMap; uniform vec2 uFrom; uniform vec3 uHue; uniform float uT; varying vec2 vAt; void main() { vec2 d = (uFrom - vAt) / 22., q = vAt + d * fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(.0671, .00584)))); vec3 s = vec3(0.); float k = 1.;
        for (int i = 0; i < 20; i++) { vec4 c = texture2D(uMap, q); float disc = exp(-dot(q - uFrom, q - uFrom) * 26.); s += (min(c.rgb, 3.) * .20 + uHue * disc * (1. - c.a) * 1.15) * k; k *= .93; q += d; }
        float a = atan(vAt.y - uFrom.y, vAt.x - uFrom.x); s *= .74 + .26 * sin(a * 7. + uT * .11 + 2. * sin(a * 3.1)) * sin(a * 17. - uT * .17 + 1.4 * sin(a * 5.3)); s *= smoothstep(1.25, .1, length((vAt - uFrom) * vec2(1., .8))); gl_FragColor = vec4(s / 14., 1.); }`,
    }));
    this.inside.add(this.smear);
    this.shafts = new THREE.Mesh(full, new THREE.ShaderMaterial({
      ...soft, depthTest: false, uniforms: { uMap: { value: this.canvas.texture }, uK: { value: 0 } }, vertexShader,
      fragmentShader: `uniform sampler2D uMap; uniform float uK; varying vec2 vAt; void main() { gl_FragColor = vec4(texture2D(uMap, vAt).rgb * uK, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    }));
    this.shafts.frustumCulled = this.smear.frustumCulled = false;
    this.shafts.renderOrder = 8.8;
  }
  wear(scene: Scene | null, hue: THREE.Color, noise: THREE.Texture | null) {
    this.scene = scene;
    this.u.uHue.value.copy(hue);
    this.u.uN.value = noise;
    this.u.uThick.value = scene?.haze ?? 1;
    this.lamp.set(0.09, 0.27, -0.12);
  }
  step(t: number, up: number) {
    this.group.visible = this.shafts.visible = up > 0.02 && !!this.u.uN.value;
    if (this.scene?.lamp) this.lamp.set(track(this.scene.lamp[0], t), track(this.scene.lamp[1], t), track(this.scene.lamp[2], t));
    this.shafts.material.uniforms.uK!.value = 0.42 * (this.scene?.shafts ?? 1) * up;
  }
  /** Builds what the smear is drawn with, before it is first needed. */
  warm(gl: THREE.WebGLRenderer) {
    if (this.warmed) return;
    this.warmed = true;
    const was = gl.getRenderTarget();
    gl.setRenderTarget(this.canvas);
    gl.compile(this.inside, this.flat);
    gl.setRenderTarget(was);
  }
  private warmed = false;
  /** Smears the world's picture away from the light. */
  draw(gl: THREE.WebGLRenderer, camera: THREE.Camera, from: THREE.Object3D, world: THREE.Texture, w: number, h: number) {
    if (!this.shafts.visible) return;
    const W = Math.max(16, Math.round(w / 8)), H = Math.max(16, Math.round(h / 8)), u = this.smear.material.uniforms, was = gl.getRenderTarget(), q = from.localToWorld(LAMP.copy(this.lamp)).project(camera);
    if (this.canvas.width !== W || this.canvas.height !== H) this.canvas.setSize(W, H);
    u.uMap!.value = world;
    (u.uFrom!.value as THREE.Vector2).set(q.x * 0.5 + 0.5, q.y * 0.5 + 0.5);
    gl.setRenderTarget(this.canvas);
    gl.render(this.inside, this.flat);
    gl.setRenderTarget(was);
  }
  dispose() {
    this.canvas.dispose();
    for (const o of [...this.group.children, this.smear, this.shafts]) {
      (o as THREE.Mesh).geometry.dispose();
      ((o as THREE.Mesh).material as THREE.Material).dispose();
    }
  }
}
const LAMP = new THREE.Vector3();
