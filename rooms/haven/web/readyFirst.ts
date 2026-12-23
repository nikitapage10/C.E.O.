import * as THREE from "three";

/**
 * A 3D page draws only what the graphics card has ready.
 *
 * Every look (a material, and how it is drawn) is a program the driver builds before its first use. Chrome on Windows
 * builds them one after another, about 0.7 s each, and drawing with one that isn't built holds the whole page until it
 * is. The first open after an update builds them all, so a page with thirty would stand still for twenty seconds. Here
 * they are built off to the side, one at a time there and several at once elsewhere, the largest things first and a
 * reflection's own last, and whatever is still being built is left out of the picture until it is ready. Once
 * everything is, a page looks exactly as it did. Later opens find the programs in the browser's own cache.
 *
 * It takes over `render` for the page's own scene, so a reflection or a picture of it is covered too; every other scene
 * (an environment, a painted map) is drawn as before. A browser that can't say when a program is ready draws as before.
 */
export interface ReadyFirst {
  /** Resolves when all that shows is ready, or after `hold` ms with what is ready by then. Draw nothing before it. */
  first(cam: THREE.Camera, hold?: number): Promise<void>;
  /** Resolves once everything in the scene is ready, what is hidden too. */
  all(cam: THREE.Camera): Promise<void>;
  /** Still building something that shows. */
  readonly busy: boolean;
}

type Drawn = THREE.Object3D & { material?: THREE.Material | THREE.Material[]; geometry?: THREE.BufferGeometry };
interface Job { o: Drawn; m: THREE.Material; key: number; cam: THREE.Camera; target: THREE.WebGLRenderTarget | null; tone: THREE.ToneMapping; size: number }

/** Built one at a time on Windows, where the driver takes them in turn anyway and the page needs its share between. */
const AT_ONCE = typeof navigator !== "undefined" && /Windows/.test(navigator.userAgent) ? 1 : 8;
const box = new THREE.Sphere();
const pause = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** What, beside its material, gives a thing a program of its own. */
function kind(o: Drawn): number {
  const i = o as THREE.InstancedMesh, a = o.geometry?.attributes ?? {};
  return (i.isInstancedMesh ? 1 : 0) | (i.isInstancedMesh && i.instanceColor ? 2 : 0) | ((o as THREE.SkinnedMesh).isSkinnedMesh ? 4 : 0) | (a.color ? 8 : 0) | (a.tangent ? 16 : 0) | (o.geometry?.morphAttributes.position ? 32 : 0) | ((o as THREE.Points).isPoints ? 64 : 0);
}

/** How much of the picture a thing is likely to fill. */
function reach(o: Drawn): number {
  if (!o.geometry) return 0;
  if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
  const r = box.copy(o.geometry.boundingSphere!).applyMatrix4(o.matrixWorld).radius || 0;
  // Soft shadows and glass mean little before what they lie on.
  return [o.material].flat()[0]!.transparent ? r * 0.2 : r;
}

/** `more` is told whenever something new can be drawn. `after`: groups whose turn comes once the rest is ready. */
export function readyFirst(gl: THREE.WebGLRenderer, scene: THREE.Scene, more: () => void, after: THREE.Object3D[] = []): ReadyFirst {
  // Asking a program for its errors waits for it to be built.
  gl.debug.checkShaderErrors = import.meta.env?.DEV ?? false;
  if (!gl.extensions.has("KHR_parallel_shader_compile")) return { first: () => Promise.resolve(), all: (cam) => gl.compileAsync(scene, cam).then(() => undefined), busy: false };
  const known = new WeakMap<THREE.Material, Map<number, boolean>>();
  const render = gl.render.bind(gl), dispose = gl.dispose.bind(gl);
  const queue: Job[] = [];
  let running = false, gone = false, showing = 0, idle: (() => void)[] = [], empty: (() => void)[] = [];

  const inside = (o: THREE.Object3D | null): boolean => !!o && after.length > 0 && (after.includes(o) || inside(o.parent));
  /** Whether a thing can be drawn now, as the renderer stands; if not, it joins the line. */
  const fit = (o: Drawn, cam: THREE.Camera, shows: boolean): boolean => {
    const target = gl.getRenderTarget(), key = kind(o) | (target ? 128 : 0) | (gl.toneMapping << 8);
    let ok = true;
    for (const m of Array.isArray(o.material) ? o.material : [o.material!]) {
      let had = known.get(m);
      if (!had) known.set(m, (had = new Map()));
      const is = had.get(key);
      if (is) continue;
      ok = false;
      if (is === undefined) {
        had.set(key, false);
        queue.push({ o, m, key, cam, target, tone: gl.toneMapping, size: shows ? (inside(o) ? 1e-6 : 1) * (target ? 1e-3 : 1) * (1 + reach(o)) : 0 });
        if (shows) showing++;
      }
    }
    return ok;
  };

  const begin = (j: Job) => {
    const target = gl.getRenderTarget(), tone = gl.toneMapping;
    gl.setRenderTarget(j.target);
    gl.toneMapping = j.tone;
    // This one thing, lit by the whole scene: not its children, whose turn comes by themselves.
    const one = { traverse: (f: (o: THREE.Object3D) => void) => f(j.o), traverseVisible: () => undefined };
    try {
      gl.compile(one as unknown as THREE.Object3D, j.cam, scene);
    } catch {
      // A look that can't be built says so when it is drawn, as before.
    }
    gl.toneMapping = tone;
    gl.setRenderTarget(target);
  };
  const built = () => (gl.info.programs ?? []).every((p) => (p as unknown as { isReady(): boolean }).isReady());

  const build = async () => {
    if (running) return;
    running = true;
    // The rest of what is being drawn now joins the line first.
    await Promise.resolve();
    let turn = performance.now();
    while (queue.length && !gone) {
      queue.sort((a, b) => b.size - a.size);
      const going: Job[] = [], had = gl.info.programs?.length ?? 0;
      while (queue.length && (gl.info.programs?.length ?? 0) - had < AT_ONCE && performance.now() - turn < 12) {
        const j = queue.shift()!;
        begin(j);
        going.push(j);
      }
      while (!gone && !gl.getContext().isContextLost() && !built()) await pause(8);
      for (const j of going) {
        known.get(j.m)?.set(j.key, true);
        if (j.size) showing--;
      }
      if (gone) break;
      if (going.some((j) => j.size)) more();
      if (!showing) for (const f of idle.splice(0)) f();
      if (performance.now() - turn >= 12) {
        await pause(0);
        turn = performance.now();
      }
    }
    running = false;
    for (const f of empty.splice(0)) f();
  };

  const each = (o: THREE.Object3D, shows: boolean, f: (o: Drawn, shows: boolean) => void) => {
    const s = shows && o.visible;
    if ((o as Drawn).material) f(o as Drawn, s);
    for (const c of o.children) each(c, s, f);
  };

  gl.render = (what: THREE.Object3D, cam: THREE.Camera) => {
    if (what !== scene) return render(what, cam);
    const out: [Drawn, number][] = [];
    each(scene, true, (o, shows) => {
      if (fit(o, cam, shows) || !shows) return;
      out.push([o, o.layers.mask]);
      o.layers.mask = 0;
    });
    if (queue.length) void build();
    try {
      render(scene, cam);
    } finally {
      for (const [o, mask] of out) o.layers.mask = mask;
    }
  };
  gl.dispose = () => {
    gone = true;
    idle = [];
    empty = [];
    dispose();
  };
  return {
    first: (cam, hold = 4000) => new Promise((done) => {
      scene.updateMatrixWorld();
      each(scene, true, (o, shows) => void fit(o, cam, shows));
      if (!showing) return done();
      idle.push(done);
      setTimeout(done, hold);
      void build();
    }),
    all: (cam) => new Promise((done) => {
      scene.updateMatrixWorld();
      each(scene, true, (o, shows) => void fit(o, cam, shows));
      if (!queue.length && !running) return done();
      empty.push(done);
      void build();
    }),
    get busy() {
      return showing > 0;
    },
  };
}
