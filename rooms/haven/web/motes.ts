import * as THREE from "three";
import { dice } from "./machines/kit.ts";

/**
 * Dust hanging in the light: a few dozen specks drifting inside the boxes given, turned by one clock in the shader, one
 * draw call. `tone` is how bright each box's are, so they go down with its lamp.
 */
export interface MoteBox {
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  d: number;
}
export class Motes {
  readonly points: THREE.Points;
  private uni = { uT: { value: 0 }, uPx: { value: 1 }, uTone: { value: [1, 1, 1, 1] } };

  constructor(boxes: readonly MoteBox[], each: number, size: number, colour: number) {
    const roll = dice(77), n = boxes.length * each, at = new Float32Array(n * 3), by = new Float32Array(n * 4);
    boxes.forEach((b, k) => {
      for (let i = 0; i < each; i++) {
        const j = k * each + i;
        at.set([b.x + roll(-0.5, 0.5) * b.w, b.y + roll(-0.5, 0.5) * b.h, b.z + roll(-0.5, 0.5) * b.d], j * 3);
        by.set([roll(0, 6.3), roll(0.5, 1.3), roll(0.5, 1), k], j * 4);
      }
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(at, 3));
    g.setAttribute("by", new THREE.BufferAttribute(by, 4));
    const mat = new THREE.ShaderMaterial({
      uniforms: { ...this.uni, uCol: { value: new THREE.Color(colour) }, uSize: { value: size } },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: `attribute vec4 by; uniform float uT, uPx, uSize; uniform float uTone[4]; varying float vA;
        void main() {
          float t = uT * .22 * by.y + by.x;
          vec3 p = position + vec3(sin(t) + .4 * sin(t * 2.3), .8 * sin(t * .7 + by.x), cos(t * .9)) * .34;
          vec4 v = modelViewMatrix * vec4(p, 1.);
          gl_Position = projectionMatrix * v;
          gl_PointSize = max(1.5, uSize * by.z * uPx * projectionMatrix[1][1] / -v.z);
          // They catch the light and lose it as they turn.
          vA = uTone[int(by.w + .5)] * by.z * (.25 + .75 * pow(.5 + .5 * sin(t * 2.6 + by.x * 5.), 3.));
        }`,
      fragmentShader: `uniform vec3 uCol; varying float vA;
        void main() { float d = length(gl_PointCoord - .5) * 2.; gl_FragColor = vec4(uCol * vA * smoothstep(1., .1, d), 1.);
        #include <colorspace_fragment>
        }`,
    });
    this.points = new THREE.Points(g, mat);
    this.points.frustumCulled = false;
  }

  /** `px`: half the canvas's height in real pixels. */
  step(t: number, px: number, tone?: readonly number[]) {
    this.uni.uT.value = t;
    this.uni.uPx.value = px;
    tone?.forEach((v, i) => (this.uni.uTone.value[i] = v));
  }

  dispose() {
    this.points.geometry.dispose();
    (this.points.material as THREE.Material).dispose();
  }
}
