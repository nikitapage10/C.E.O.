import * as THREE from "three";

/**
 * A polished floor's reflection: the stage drawn once more upside down at half size, then laid softly into the floor's
 * own material, stronger toward the far side as a real polish is. Everything that shows in it hangs under one group
 * (`world`); the floor itself does not. The light version leaves it out.
 */
export class Sheen {
  private rt = new THREE.WebGLRenderTarget(16, 16, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, type: THREE.HalfFloatType });
  private uni = { uSheen: { value: this.rt.texture }, uSize: { value: new THREE.Vector2(1, 1) }, uK: { value: 1 } };

  /** `k`: how much of it shows, `soft`: how blurred it lies. */
  constructor(mat: THREE.MeshStandardMaterial, k = 1, soft = 2.2) {
    this.uni.uK.value = k;
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, this.uni);
      sh.fragmentShader = sh.fragmentShader
        .replace("#include <common>", "#include <common>\nuniform sampler2D uSheen;\nuniform vec2 uSize;\nuniform float uK;")
        .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
          {
            vec2 at = gl_FragCoord.xy / uSize;
            // The boards' own grain breaks it up a little.
            at.x += (diffuseColor.r - .05) * .02;
            vec3 seen = texture2D(uSheen, at, ${soft.toFixed(1)}).rgb * .6 + texture2D(uSheen, at + vec2(.004, .006), ${(soft + 1).toFixed(1)}).rgb * .4;
            float graze = pow(1. - clamp(dot(normalize(vNormal), normalize(vViewPosition)), 0., 1.), 3.);
            totalEmissiveRadiance += seen * (.05 + .55 * graze) * uK;
          }`);
    };
  }

  size(w: number, h: number, dpr: number) {
    this.rt.setSize(Math.max(1, Math.round((w * dpr) / 2)), Math.max(1, Math.round((h * dpr) / 2)));
    this.uni.uSize.value.set(w * dpr, h * dpr);
  }

  draw(gl: THREE.WebGLRenderer, scene: THREE.Scene, cam: THREE.Camera, world: THREE.Object3D, floor: THREE.Object3D) {
    const shadows = gl.shadowMap.needsUpdate, tone = gl.toneMapping;
    gl.shadowMap.needsUpdate = false;
    gl.toneMapping = THREE.NoToneMapping;
    floor.visible = false;
    world.scale.y = -1;
    gl.setRenderTarget(this.rt);
    gl.clear();
    gl.render(scene, cam);
    gl.setRenderTarget(null);
    world.scale.y = 1;
    floor.visible = true;
    gl.toneMapping = tone;
    gl.shadowMap.needsUpdate = shadows;
  }

  dispose() {
    this.rt.dispose();
  }
}
