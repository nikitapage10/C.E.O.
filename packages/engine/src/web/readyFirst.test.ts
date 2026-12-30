import * as THREE from "three";
import { describe, expect, it, vi } from "vitest";
import { readyFirst } from "./readyFirst.ts";

/** A renderer whose programs are built when the test says so; each material is a program of its own. */
function card(parallel = true) {
  const programs: { ok: boolean; isReady(): boolean }[] = [], drawn: string[][] = [], had = new Set<THREE.Material>();
  const gl = {
    debug: {}, toneMapping: 0, info: { programs }, extensions: { has: () => parallel },
    getContext: () => ({ isContextLost: () => false }), getRenderTarget: () => null, setRenderTarget: () => undefined, dispose: () => undefined,
    compile: (o: THREE.Object3D) => o.traverse((x) => {
      const m = (x as THREE.Mesh).material as THREE.Material;
      if (had.has(m)) return;
      had.add(m);
      const p = { ok: false, isReady: () => p.ok };
      programs.push(p);
    }),
    render: (s: THREE.Object3D) => {
      const names: string[] = [];
      s.traverse((x) => (x as THREE.Mesh).isMesh && x.layers.mask && names.push(x.name));
      drawn.push(names);
    },
  };
  return { gl: gl as unknown as THREE.WebGLRenderer, programs, drawn };
}
const thing = (name: string, size: number) => Object.assign(new THREE.Mesh(new THREE.BoxGeometry(size, size, size), new THREE.MeshBasicMaterial()), { name });

describe("readyFirst", () => {
  it("draws only what is built, then everything, and leaves the things as they were", async () => {
    const { gl, programs, drawn } = card(), scene = new THREE.Scene().add(thing("cup", 1), thing("wall", 9)), cam = new THREE.PerspectiveCamera(), more = vi.fn();
    readyFirst(gl, scene, more);
    gl.render(scene, cam);
    expect(drawn.at(-1)).toEqual([]);
    expect(scene.children.every((o) => o.layers.mask === 1)).toBe(true);
    await vi.waitFor(() => expect(programs.length).toBe(2));
    programs.forEach((p) => (p.ok = true));
    await vi.waitFor(() => expect(more).toHaveBeenCalled());
    gl.render(scene, cam);
    expect(drawn.at(-1)).toEqual(["cup", "wall"]);
  });

  it("waits for what shows, but not for ever, and not for what is hidden", async () => {
    const a = card(), wall = thing("wall", 9), scene = new THREE.Scene().add(wall), cam = new THREE.PerspectiveCamera();
    const looks = readyFirst(a.gl, scene, () => undefined);
    await looks.first(cam, 30);
    expect(looks.busy).toBe(true);
    const b = card(), dark = thing("dark", 1);
    dark.visible = false;
    const next = readyFirst(b.gl, new THREE.Scene().add(dark), () => undefined);
    await next.first(cam, 60_000);
    expect(next.busy).toBe(false);
  });

  it("leaves other scenes alone, and a browser that can't tell", () => {
    const a = card(), map = new THREE.Scene().add(thing("map", 1)), cam = new THREE.PerspectiveCamera();
    readyFirst(a.gl, new THREE.Scene(), () => undefined);
    a.gl.render(map, cam);
    expect(a.drawn).toEqual([["map"]]);
    const b = card(false), scene = new THREE.Scene().add(thing("cup", 1));
    readyFirst(b.gl, scene, () => undefined);
    b.gl.render(scene, cam);
    expect(b.drawn).toEqual([["cup"]]);
  });

  it("runs a frame through without drawing, and builds each sheet a pass draws with its own material", async () => {
    const { gl, programs, drawn } = card(), scene = new THREE.Scene().add(thing("cup", 1)), cam = new THREE.PerspectiveCamera();
    const looks = readyFirst(gl, scene, () => undefined), sheet = thing("sheet", 1), a = new THREE.MeshBasicMaterial(), b = new THREE.MeshBasicMaterial();
    const ready = looks.first(cam, 60_000, () => {
      gl.render(scene, cam);
      for (const m of [a, b]) {
        sheet.material = m;
        gl.render(sheet, cam);
      }
    });
    expect(drawn).toEqual([]);
    await vi.waitFor(() => expect(programs.length).toBe(3));
    expect(sheet.material).toBe(b);
    programs.forEach((p) => (p.ok = true));
    await ready;
    gl.render(scene, cam);
    expect(drawn).toEqual([["cup"]]);
  });

  it("says when a glow is ready", async () => {
    const { gl, programs, drawn } = card(), cam = new THREE.PerspectiveCamera(), looks = readyFirst(gl, new THREE.Scene(), () => undefined), sheet = thing("sheet", 1);
    const glow = () => looks.glow(() => gl.render(sheet, cam));
    expect(glow()).toBe(false);
    await vi.waitFor(() => expect(programs.length).toBe(1));
    programs[0]!.ok = true;
    await vi.waitFor(() => expect(glow()).toBe(true));
    expect(drawn).toEqual([]);
  });
});
