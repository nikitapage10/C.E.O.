import * as THREE from "three";

/**
 * A 3D page draws only what the graphics card has ready.
 *
 * Every look (a material, and how it is drawn) is a program the driver builds before its first use, and drawing with
 * one that isn't built holds the whole page until it is. A plain one takes a few milliseconds. One with loops and noise
 * takes Windows' own compiler 3 to 4 seconds (Nikita's PC, an RTX 3090, 2026-12-30), and the first open after an update
 * builds them all. Here they are built off to the side, several at once, the largest things first and a reflection's
 * own last, and whatever is still being built is left out of the picture until it is ready. Once
 * everything is, a page looks exactly as it did. Later opens find the programs in the browser's own cache.
 *
 * It takes over `render` for the page's own scene, so a reflection or a picture of it is covered too; every other scene
 * (an environment, a painted map) is drawn as before. A browser that can't say when a program is ready draws as before.
 *
 * A page that draws through a composer passes its `composer.render` to `first`: it is run once without drawing, so
 * exactly the programs it will use are built, and none of the ones for drawing straight to the screen (the Annex built
 * every program twice that way). `bake` does the same for an environment made from a scene, and `glow` leaves a pass
 * out until its own programs are ready.
 */
export interface ReadyFirst {
  /** Resolves when all that shows is ready, or after `hold` ms with what is ready by then. Draw nothing before it. */
  first(cam: THREE.Camera, hold?: number, frame?: () => void): Promise<void>;
  /** Resolves once everything in the scene is ready, what is hidden too. */
  all(cam: THREE.Camera): Promise<void>;
  /** An environment map of a scene, its programs built first. The scene is left to the caller to free. */
  bake(air: THREE.Scene, blur?: number, near?: number, far?: number): Promise<THREE.WebGLRenderTarget>;
  /** Whether all that `draws` draws is ready; what isn't joins the line, after the scene. Nothing is drawn. */
  glow(draws: () => void): boolean;
  /** Still building something that shows. */
  readonly busy: boolean;
}

type Drawn = THREE.Object3D & { material?: THREE.Material | THREE.Material[]; geometry?: THREE.BufferGeometry };
interface Job { o: Drawn; scene: THREE.Scene; m: THREE.Material; key: number; cam: THREE.Camera; target: THREE.WebGLRenderTarget | null; tone: THREE.ToneMapping; size: number }

/** How many are built at a time: Chrome on Windows gains about three times over one by one (measured 2026-12-30). */
const AT_ONCE = 6;
/** What a thing drawn without a scene is lit by: nothing. */
const BARE = new THREE.Scene();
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
  const baked = (...a: [THREE.Scene, number?, number?, number?]) => {
    const pm = new THREE.PMREMGenerator(gl), t = pm.fromScene(...a);
    pm.dispose();
    return t;
  };
  if (!gl.extensions.has("KHR_parallel_shader_compile")) return { first: () => Promise.resolve(), all: (cam) => gl.compileAsync(scene, cam).then(() => undefined), bake: (...a) => Promise.resolve(baked(...a)), glow: () => true, busy: false };
  const known = new WeakMap<THREE.Material, Map<number, boolean>>();
  const render = gl.render.bind(gl), dispose = gl.dispose.bind(gl);
  const queue: Job[] = [];
  /** A frame is being run through without drawing; `whole` once every program it needs is there. */
  let dry = false, whole = true, weight = 1, composed = false, depth = 0;
  let running = false, gone = false, showing = 0, idle: (() => void)[] = [], empty: (() => void)[] = [];

  const inside = (o: THREE.Object3D | null): boolean => !!o && after.length > 0 && (after.includes(o) || inside(o.parent));
  /** Whether a thing can be drawn now, as the renderer stands; if not, it joins the line. */
  const fit = (o: Drawn, cam: THREE.Camera, shows: boolean, of = scene): boolean => {
    // Only what goes straight to the screen is tone mapped by its own program.
    const target = gl.getRenderTarget(), key = kind(o) | (target ? 128 : gl.toneMapping << 8);
    let ok = true;
    for (const m of Array.isArray(o.material) ? o.material : [o.material!]) {
      let had = known.get(m);
      if (!had) known.set(m, (had = new Map()));
      const is = had.get(key);
      if (is) continue;
      ok = false;
      if (is === undefined) {
        had.set(key, false);
        const aside = depth > 0 || (target && !composed && of === scene);
        queue.push({ o, scene: of, m, key, cam, target, tone: gl.toneMapping, size: shows ? (dry && of === BARE && weight === 1 ? 1e3 : weight) * (inside(o) ? 1e-6 : 1) * (aside ? 1e-3 : 1) * (1 + reach(o)) : 0 });
        if (shows) showing++;
      }
    }
    return ok;
  };

  // What casts a shadow is drawn a second time, by a program of its own that the renderer makes on the spot. These are
  // the same ones, made ahead: a program is shared by all that ask for the same.
  const casts = new Map<string, THREE.Material>(), made: THREE.Material[] = [];
  let map: THREE.WebGLRenderTarget | null = null, lamps = [false, false];
  const twin = (o: Drawn, cam: THREE.Camera) => {
    for (const m of [o.material!].flat())
      for (const spot of [true, false]) {
        if (!lamps[spot ? 0 : 1]) continue;
        const own = spot ? o.customDepthMaterial : o.customDistanceMaterial, c = m as THREE.MeshStandardMaterial;
        const side = m.shadowSide ?? [THREE.BackSide, THREE.FrontSide, THREE.DoubleSide][m.side]!;
        const key = [own?.uuid, spot, side, kind(o), m.alphaTest > 0, !!c.map, !!c.alphaMap].join();
        if (casts.has(key)) continue;
        const d = own ?? (spot ? new THREE.MeshDepthMaterial() : new THREE.MeshDistanceMaterial());
        // What the renderer hands on from the thing itself.
        Object.assign(d, { side, map: c.map ?? null, alphaMap: c.alphaMap ?? null, alphaTest: m.alphaTest });
        casts.set(key, d);
        if (!own) made.push(d);
        map ??= new THREE.WebGLRenderTarget(1, 1);
        // A shadow can't be left out the way a thing can, so these come before everything else.
        queue.push({ o, scene, m: d, key: -1, cam, target: map, tone: gl.toneMapping, size: 1e4 });
        showing++;
      }
  };
  /** Which kinds of lamp cast shadows: a point of light has its own way. */
  const look = () => {
    lamps = [false, false];
    if (gl.shadowMap?.enabled) scene.traverseVisible((l) => void ((l as THREE.Light).isLight && l.castShadow && (lamps[(l as THREE.PointLight).isPointLight ? 1 : 0] = true)));
  };

  const begin = (j: Job) => {
    const target = gl.getRenderTarget(), tone = gl.toneMapping, m = j.o.material;
    gl.setRenderTarget(j.target);
    gl.toneMapping = j.tone;
    // A pass draws everything with one sheet, and has given it another material by now.
    j.o.material = j.m;
    const { fog, environment } = j.scene;
    if (j.key < 0) j.scene.fog = j.scene.environment = null;
    // This one thing, lit by the whole scene: not its children, whose turn comes by themselves.
    const one = { traverse: (f: (o: THREE.Object3D) => void) => f(j.o), traverseVisible: () => undefined };
    try {
      gl.compile(one as unknown as THREE.Object3D, j.cam, j.scene);
    } catch {
      // A look that can't be built says so when it is drawn, as before.
    }
    j.o.material = m;
    [j.scene.fog, j.scene.environment] = [fog, environment];
    gl.toneMapping = tone;
    gl.setRenderTarget(target);
  };
  /** Whether what a job started is built: its material's own programs, or else everything asked for so far. */
  const built = (j: Job) => {
    const own = (gl.properties?.get(j.m) as { programs?: Map<string, unknown> } | undefined)?.programs;
    return (own ? [...own.values()] : (gl.info.programs ?? [])).every((p) => (p as { isReady(): boolean }).isReady());
  };

  const build = async () => {
    if (running) return;
    running = true;
    // The rest of what is being drawn now joins the line first.
    await Promise.resolve();
    let going: Job[] = [];
    while ((queue.length || going.length) && !gone) {
      const turn = performance.now();
      queue.sort((a, b) => b.size - a.size);
      while (queue.length && going.length < AT_ONCE && performance.now() - turn < 12) {
        const j = queue.shift()!;
        begin(j);
        going.push(j);
      }
      // One that takes seconds doesn't hold up the others.
      const lost = gl.getContext().isContextLost(), done = going.filter((j) => lost || built(j));
      going = going.filter((j) => !done.includes(j));
      for (const j of done) {
        known.get(j.m)?.set(j.key, true);
        if (j.size) showing--;
      }
      if (done.some((j) => j.size)) more();
      if (!showing) for (const f of idle.splice(0)) f();
      await pause(done.length ? 0 : 8);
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
    if (dry) {
      what.updateMatrixWorld();
      const of = (what as THREE.Scene).isScene ? (what as THREE.Scene) : BARE;
      if (of === scene) look();
      each(what, true, (o, shows) => {
        if (of === scene && shows && o.castShadow && (lamps[0] || lamps[1])) twin(o, cam);
        if (!fit(o, cam, shows, of) && shows) whole = false;
      });
      return;
    }
    if (what !== scene) return render(what, cam);
    const out: [Drawn, number][] = [];
    look();
    each(scene, true, (o, shows) => {
      if (shows && o.castShadow && (lamps[0] || lamps[1])) twin(o, cam);
      if (fit(o, cam, shows) || !shows) return;
      out.push([o, o.layers.mask]);
      o.layers.mask = 0;
    });
    if (queue.length) void build();
    depth++;
    try {
      render(scene, cam);
    } finally {
      depth--;
      for (const [o, mask] of out) o.layers.mask = mask;
    }
  };
  /** Runs `draws` through without drawing; true if every program it needs is there. */
  const through = (draws: () => void, w = 1): boolean => {
    const target = gl.getRenderTarget();
    [dry, whole, weight] = [true, true, w];
    try {
      draws();
    } finally {
      [dry, weight] = [false, 1];
      gl.setRenderTarget(target);
    }
    return whole;
  };
  /** Once nothing that shows is still being built. */
  const settled = () => new Promise<void>((done) => {
    if (!showing) return done();
    idle.push(done);
    void build();
  });
  gl.dispose = () => {
    gone = true;
    for (const f of idle) f();
    idle = [];
    empty = [];
    map?.dispose();
    for (const m of made) m.dispose();
    dispose();
  };
  return {
    first: (cam, hold = 4000, frame) => new Promise((done) => {
      if (frame) {
        composed = true;
        through(frame);
      } else {
        scene.updateMatrixWorld();
        look();
        each(scene, true, (o, shows) => {
          if (shows && o.castShadow && (lamps[0] || lamps[1])) twin(o, cam);
          fit(o, cam, shows);
        });
      }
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
    bake: async (...a) => {
      const t: THREE.WebGLRenderTarget[] = [];
      through(() => t.push(baked(...a)));
      await settled();
      if (gone) return t[0]!;
      t[0]!.dispose();
      return baked(...a);
    },
    glow: (draws) => {
      const ok = through(draws, 1e-2);
      if (!ok) void build();
      return ok;
    },
    get busy() {
      return showing > 0;
    },
  };
}
