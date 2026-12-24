"""
The Spire's pictures (#1374): the tower above the clouds and its five floors, modelled here in code and rendered in Blender
(the `bpy` module from PyPI, Cycles on the processor). README.md says how to run it.

  python scenes.py <scene> <mood> <shape> <out dir> [scale] [samples]

It writes <scene>-<mood>-<shape>.exr and .cam.json (the camera), which develop.py turns into what the page uses. Metres, z up; a floor's
own floor is z = 0 and its windows look along +y, toward the last light.
"""
import json, math, os, subprocess, sys
import bpy
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
SCENE, MOOD, SHAPE, OUT = sys.argv[1:5]
SCALE = float(sys.argv[5]) if len(sys.argv) > 5 else 1.0
SPP = int(sys.argv[6]) if len(sys.argv) > 6 else 128
SKY = os.environ.get("SPIRE_SKY", "/tmp/spire-art/sky")
TAU = math.tau
rng = np.random.default_rng(7)

bpy.ops.wm.read_factory_settings(use_empty=True)
S = bpy.context.scene
C = S.collection

# ── stuff ──


def mat(name, color=(0.5, 0.5, 0.5), rough=0.4, metal=0.0, coat=0.0, emit=None, power=0.0, ior=1.5, aniso=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*color, 1)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    b.inputs["Coat Weight"].default_value = coat
    b.inputs["Coat Roughness"].default_value = 0.04
    b.inputs["IOR"].default_value = ior
    b.inputs["Anisotropic"].default_value = aniso
    if emit:
        b.inputs["Emission Color"].default_value = (*emit, 1)
        b.inputs["Emission Strength"].default_value = power
    return m


def rough_noise(m, lo, hi, scale=3.0, stretch=(1, 1, 1), bump=0.0):
    """Polish is never quite even: the roughness wanders a little."""
    t = m.node_tree
    n, l = t.nodes, t.links
    b = n["Principled BSDF"]
    co, mp, no, rg = n.new("ShaderNodeTexCoord"), n.new("ShaderNodeMapping"), n.new("ShaderNodeTexNoise"), n.new("ShaderNodeMapRange")
    mp.inputs["Scale"].default_value = stretch
    no.inputs["Scale"].default_value = scale
    no.inputs["Detail"].default_value = 7
    rg.inputs["From Min"].default_value, rg.inputs["From Max"].default_value = 0.3, 0.7
    rg.inputs["To Min"].default_value, rg.inputs["To Max"].default_value = lo, hi
    l.new(co.outputs["Object"], mp.inputs[0]); l.new(mp.outputs[0], no.inputs["Vector"]); l.new(no.outputs[0], rg.inputs[0]); l.new(rg.outputs[0], b.inputs["Roughness"])
    if bump:
        bu = n.new("ShaderNodeBump")
        bu.inputs["Strength"].default_value = bump
        bu.inputs["Distance"].default_value = 0.01
        l.new(no.outputs[0], bu.inputs["Height"]); l.new(bu.outputs[0], b.inputs["Normal"])
    return m


def veined(m, base, vein, scale=0.35):
    """Dark stone with a few fine pale veins."""
    t = m.node_tree
    n, l = t.nodes, t.links
    co, no, wa, ra = n.new("ShaderNodeTexCoord"), n.new("ShaderNodeTexNoise"), n.new("ShaderNodeTexNoise"), n.new("ShaderNodeValToRGB")
    no.inputs["Scale"].default_value = scale; no.inputs["Detail"].default_value = 9; no.inputs["Distortion"].default_value = 1.6
    ra.color_ramp.elements[0].position, ra.color_ramp.elements[1].position = 0.488, 0.512
    ra.color_ramp.elements[0].color = ra.color_ramp.elements[1].color = (*base, 1)
    e = ra.color_ramp.elements.new(0.5); e.color = (*vein, 1)
    l.new(co.outputs["Object"], no.inputs["Vector"]); l.new(no.outputs[0], ra.inputs[0]); l.new(ra.outputs[0], n["Principled BSDF"].inputs["Base Color"])
    n.remove(wa)
    return m


def lamp(name, color, power):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    n = m.node_tree.nodes
    n.clear()
    e, o = n.new("ShaderNodeEmission"), n.new("ShaderNodeOutputMaterial")
    e.inputs[0].default_value = (*color, 1)
    e.inputs[1].default_value = power
    m.node_tree.links.new(e.outputs[0], o.inputs[0])
    return m


def pane(name="pane", tint=(0.93, 0.965, 0.97), gloss=1.0):
    """Window glass: the view straight through it, and the room's lights on it at a slant."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    n, l = m.node_tree.nodes, m.node_tree.links
    n.clear()
    f, tr, gl, mx, o, mu = (n.new(f"ShaderNode{k}") for k in ("Fresnel", "BsdfTransparent", "BsdfGlossy", "MixShader", "OutputMaterial", "Math"))
    f.inputs[0].default_value = 1.45
    mu.operation = "MULTIPLY"; mu.inputs[1].default_value = gloss
    tr.inputs[0].default_value = (*tint, 1)
    gl.inputs["Roughness"].default_value = 0.0
    l.new(f.outputs[0], mu.inputs[0]); l.new(mu.outputs[0], mx.inputs[0]); l.new(tr.outputs[0], mx.inputs[1]); l.new(gl.outputs[0], mx.inputs[2]); l.new(mx.outputs[0], o.inputs[0])
    return m


WARM = (1.0, 0.74, 0.45)
SOFT = (1.0, 0.85, 0.68)
gold = mat("champagne", (0.80, 0.60, 0.38), 0.24, 1.0)
bronze = mat("bronze", (0.26, 0.19, 0.135), 0.36, 1.0)
silver = mat("silver", (0.42, 0.40, 0.40), 0.25, 1.0)
steel = mat("black steel", (0.035, 0.037, 0.043), 0.28, 1.0)
lacquer = mat("lacquer", (0.006, 0.0065, 0.008), 0.16, 0.0, 1.0)
stone = veined(rough_noise(mat("stone", (0.011, 0.0115, 0.014), 0.1, 0.0, 0.0, ior=1.6), 0.045, 0.12, 0.8), (0.0105, 0.011, 0.0135), (0.045, 0.04, 0.036))
plaster = mat("plaster", (0.075, 0.074, 0.08), 0.62)
pale = mat("pale", (0.55, 0.52, 0.49), 0.6)
leather = rough_noise(mat("leather", (0.028, 0.024, 0.023), 0.42, 0.0, 0.12), 0.34, 0.5, 40, bump=0.12)
cream = rough_noise(mat("cream", (0.46, 0.41, 0.35), 0.72), 0.65, 0.8, 60, bump=0.18)
glass = pane(tint=(0.60, 0.655, 0.72))
line = lamp("line", SOFT, 7)
glow = lamp("glow", WARM, 6)
hair = lamp("hair", SOFT, 2.6)

# ── shapes ──


def mesh(name, verts, faces, m=None, smooth=True, bevel=0.0, solid=0.0, sub=0):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(map(float, p)) for p in verts], [], [tuple(int(i) for i in f) for f in faces])
    me.validate()
    o = bpy.data.objects.new(name, me)
    C.objects.link(o)
    if m:
        me.materials.append(m)
    if smooth:
        me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
    if solid:
        k = o.modifiers.new("s", "SOLIDIFY"); k.thickness = solid; k.offset = 0
    if bevel:
        k = o.modifiers.new("b", "BEVEL"); k.width = bevel; k.segments = 3; k.limit_method = "ANGLE"; k.harden_normals = True
    if sub:
        k = o.modifiers.new("u", "SUBSURF"); k.levels = k.render_levels = sub
    return o


def loft(name, rings, m, closed=True, caps=False, loop=False, **kw):
    """Skins a run of rings, each the same number of points."""
    r = np.asarray(rings, float)
    k, n, _ = r.shape
    f = [(i * n + j, i * n + (j + 1) % n, ((i + 1) % k) * n + (j + 1) % n, ((i + 1) % k) * n + j) for i in range(k if loop else k - 1) for j in range(n if closed else n - 1)]
    v = r.reshape(-1, 3)
    if caps:
        # The ends have points of their own, so their light stays flat.
        f += [tuple(k * n + j for j in range(n))[::-1], tuple((k + 1) * n + j for j in range(n))]
        v = np.concatenate([v, r[0], r[-1]])
    return mesh(name, v, f, m, **kw)


def rrect(w, h, r, k=5):
    """A rounded rectangle's outline, centred, as (across, up)."""
    r = min(r, w / 2 - 1e-5, h / 2 - 1e-5)
    return np.array([(sx * (w / 2 - r) + r * math.cos(a0 + t * math.pi / 2 / k), sy * (h / 2 - r) + r * math.sin(a0 + t * math.pi / 2 / k)) for sx, sy, a0 in ((1, 1, 0), (-1, 1, math.pi / 2), (-1, -1, math.pi), (1, -1, 1.5 * math.pi)) for t in range(k + 1)])


def sweep(name, path, prof, m, loop=False, **kw):
    """Carries an outline (out, up) along a flat path (x, y[, z]), kept upright."""
    p = np.asarray(path, float)
    if p.shape[1] == 2:
        p = np.c_[p, np.zeros(len(p))]
    d = np.roll(p, -1, 0) - np.roll(p, 1, 0) if loop else np.gradient(p, axis=0)
    d[:, 2] = 0
    d /= np.linalg.norm(d, axis=1)[:, None]
    out = np.c_[d[:, 1], -d[:, 0], d[:, 2]]
    if loop and (p[:, 0] * np.roll(p[:, 1], -1) - np.roll(p[:, 0], -1) * p[:, 1]).sum() < 0:
        out = -out  # out is always away from the middle
    pr = np.asarray(prof, float)
    rings = p[:, None] + out[:, None] * pr[None, :, 0, None] + np.array([0, 0, 1.0]) * pr[None, :, 1, None]
    return loft(name, rings, m, loop=loop, caps=not loop, **kw)


def tube(name, pts, r, m, loop=False, k=10, **kw):
    """A round bar along any run of points; its radius may change along it."""
    p = np.asarray(pts, float)
    d = np.roll(p, -1, 0) - np.roll(p, 1, 0) if loop else np.gradient(p, axis=0)
    d /= np.linalg.norm(d, axis=1)[:, None]
    up = np.array([0.0, 0, 1])
    a = np.cross(d, up); bad = np.linalg.norm(a, axis=1) < 1e-3; a[bad] = (1, 0, 0); a /= np.linalg.norm(a, axis=1)[:, None]
    b = np.cross(d, a)
    rr = np.broadcast_to(np.asarray(r, float), (len(p),))
    t = np.linspace(0, TAU, k, endpoint=False)
    rings = p[:, None] + (a[:, None] * np.cos(t)[None, :, None] + b[:, None] * np.sin(t)[None, :, None]) * rr[:, None, None]
    return loft(name, rings, m, loop=loop, caps=not loop, **kw)


def oval(a, b, n=160, e=2.0, at=(0, 0), z=0.0, t0=0.0, t1=TAU):
    """A superellipse: 2 is round, more is squarer."""
    t = np.linspace(t0, t1, n, endpoint=abs(t1 - t0) < TAU - 1e-6)
    c, s = np.cos(t), np.sin(t)
    return np.c_[at[0] + a * np.sign(c) * np.abs(c) ** (2 / e), at[1] + b * np.sign(s) * np.abs(s) ** (2 / e), np.full(n, z)]


def disc(name, path, m, z=None):
    p = np.asarray(path, float).copy()
    if z is not None:
        p[:, 2] = z
    return mesh(name, p, [tuple(range(len(p)))], m, smooth=False)


def ringplate(name, a, b, m):
    """The flat between two outlines of the same count."""
    return loft(name, [a, b], m, smooth=False)


def box(name, at, size, m, bevel=0.0, turn=0.0):
    x, y, z = (s / 2 for s in size)
    o = mesh(name, [(i * x, j * y, k * z) for i in (-1, 1) for j in (-1, 1) for k in (-1, 1)], [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)], m, smooth=bevel > 0, bevel=bevel)
    o.location = at
    o.rotation_euler[2] = turn
    return o


def area(at, look, size, color, power, shape="RECTANGLE", spread=math.pi, seen=False):
    d = bpy.data.lights.new("area", "AREA")
    d.shape = shape
    d.size, d.size_y = size
    d.color, d.energy, d.spread = color, power, spread
    o = bpy.data.objects.new("area", d)
    C.objects.link(o)
    o.location = at
    o.rotation_euler = aim(at, look)
    o.visible_camera = seen
    o.visible_glossy = seen
    return o


def spot(at, look, color, power, angle=0.6, blend=0.7, size=0.05):
    d = bpy.data.lights.new("spot", "SPOT")
    d.color, d.energy, d.spot_size, d.spot_blend, d.shadow_soft_size = color, power, angle, blend, size
    o = bpy.data.objects.new("spot", d)
    C.objects.link(o)
    o.location = at
    o.rotation_euler = aim(at, look)
    o.visible_glossy = False
    return o


def aim(at, look):
    from mathutils import Vector
    return (Vector(look) - Vector(at)).to_track_quat("-Z", "Y").to_euler()


# ── what every floor shares: the shell of the tower ──

PLAN_R = 17.0


def plan(r=PLAN_R, turn=0.0, n=240, z=0.0, k=0.085):
    """The tower's outline: a soft triangle, as it is from outside."""
    t = np.linspace(0, TAU, n, endpoint=False)
    q = r * (1 + k * np.cos(3 * (t - turn)))
    return np.c_[q * np.cos(t), q * np.sin(t), np.full(n, z)]


def shell(high, twist=0.24, bars=54, lean=0.0, turn=math.pi / 6, ceiling=True, floor=stone, cove=True, blades=True):
    """Floor, ceiling, leaning mullions, the glass and the three big blades that wind up the outside."""
    disc("floor", plan(PLAN_R + 0.5, turn), floor, 0)
    n = 240
    tops = plan(PLAN_R - lean, turn + twist, n, high)
    bots = plan(PLAN_R, turn, n, 0)
    tt = np.linspace(0, 1, 9)
    at = lambda i, s, g=0.0: (lambda p: p * np.array([1 - g / PLAN_R, 1 - g / PLAN_R, 1]))(bots[int(i) % n] * (1 - s) + tops[(int(i) + round(twist / TAU * n * 0)) % n] * s)
    # The outline turns as it rises, so the bars lean with it.
    rise = lambda a, s, g=0.0: _rise(a, s, high, twist, lean, turn, g)
    loft("glass", [[rise(a, s) for a in np.linspace(0, TAU, n, endpoint=False)] for s in tt], glass)
    for i in range(bars):
        a = i / bars * TAU
        p = np.array([rise(a, s, 0.06) for s in tt])
        fin("bar", p, 0.035, 0.17, steel)
    if blades:
        for i in range(3):
            a = turn + i * TAU / 3
            p = np.array([rise(a, s, 0.42) for s in tt])
            fin("blade", p, 0.30, 0.85, bronze, bevel=0.1)
            q = np.array([rise(a, s, 0.90) for s in tt])
            fin("blade light", q, 0.012, 0.02, hair)
    sweep("sill", plan(PLAN_R - 0.12, turn), rrect(0.3, 0.09, 0.03) + (0, 0.045), steel, loop=True)
    if ceiling:
        disc("slab", plan(PLAN_R + 0.5, turn + twist, z=high + 0.02), plaster)
        sweep("edge", plan(PLAN_R - 0.55, turn + twist, z=high - 0.16), rrect(0.8, 0.3, 0.05), plaster, loop=True)
        if cove:
            sweep("cove", plan(PLAN_R - 1.02, turn + twist, z=high - 0.05), rrect(0.03, 0.02, 0.008), hair, loop=True)


def _rise(a, s, high, twist, lean, turn, g=0.0):
    r = (PLAN_R - lean * s) * (1 + 0.085 * math.cos(3 * (a - turn))) - g
    b = a + twist * s
    return (r * math.cos(b), r * math.sin(b), high * s)


def fin(name, pts, w, d, m, bevel=0.0):
    """A flat bar that stands edge on to the middle of the room."""
    p = np.asarray(pts, float)
    out = p * (1, 1, 0); out /= np.linalg.norm(out, axis=1)[:, None]
    side = np.c_[-out[:, 1], out[:, 0], out[:, 2]]
    pr = rrect(w, d, bevel or min(w, d) * 0.2, 3)
    return loft(name, p[:, None] + side[:, None] * pr[None, :, 0, None] + out[:, None] * pr[None, :, 1, None], m, caps=True)


# ── furniture ──

_chair = []


def chair(x, y, face, m=leather, s=1.0):
    """One curved shell on a slim stem. Every chair after the first is a copy of it."""
    if not _chair:
        prof = np.array([(0.27, 0.435), (0.22, 0.465), (0.05, 0.445), (-0.12, 0.43), (-0.21, 0.46), (-0.255, 0.56), (-0.285, 0.72), (-0.325, 0.88), (-0.365, 1.0)])
        wide = np.array([0.24, 0.265, 0.285, 0.29, 0.285, 0.275, 0.262, 0.235, 0.17])
        up = np.array([0.0, 0.01, 0.03, 0.05, 0.06, 0.03, 0.0, 0.0, 0.0])
        wrap = np.array([0.0, 0.0, 0.0, 0.02, 0.07, 0.13, 0.13, 0.09, 0.04])
        us = np.linspace(-1, 1, 9)
        v = [(w * u, p[0] + k * u * u, p[1] + q * u * u) for p, w, q, k in zip(prof, wide, up, wrap) for u in us]
        f = [(i * 9 + j, i * 9 + j + 1, i * 9 + j + 10, i * 9 + j + 9) for i in range(8) for j in range(8)]
        seat = mesh("chair", v, f, m, solid=0.035, sub=2)
        back = mesh("chair back", [(a * 1.012, b - 0.022, c) for a, b, c in v[36:]], [(i * 9 + j, i * 9 + j + 1, i * 9 + j + 10, i * 9 + j + 9) for i in range(4) for j in range(8)], gold, solid=0.012, sub=2)
        stem = tube("stem", [(0, -0.02, 0.03), (0, -0.02, 0.2), (0, -0.02, 0.43)], [0.032, 0.022, 0.05], gold, k=20)
        foot = loft("foot", [oval(r, r, 40, at=(0, -0.02), z=z) for r, z in ((0.27, 0.0), (0.27, 0.012), (0.05, 0.035))], gold, caps=True)
        _chair.extend([seat, back, stem, foot])
        parts = _chair
    else:
        parts = [bpy.data.objects.new(p.name, p.data) for p in _chair]
        for p, q in zip(parts, _chair):
            C.objects.link(p)
            for k in q.modifiers:
                c = p.modifiers.new(k.name, k.type)
                for a in ("thickness", "offset", "levels", "render_levels"):
                    if hasattr(k, a):
                        setattr(c, a, getattr(k, a))
    for p in parts:
        p.location = (x, y, 0)
        p.rotation_euler[2] = face
        p.scale = (s, s, s)


# ── the floors ──


def boardroom():
    """The top of the tower: glass all the way up to where the blades meet, one long table, and the edge of the world."""
    high, turn = 15.0, math.pi / 6 - 0.10
    disc("floor", plan(PLAN_R + 0.5, turn), stone, 0)
    ts = np.linspace(0, 1, 40)

    def up(a, s, g=0.0):
        r = PLAN_R * (1 - s ** 2.3 * 0.93) * (1 + 0.085 * math.cos(3 * (a - turn))) - g * (1 - 0.7 * s)
        b = a + 0.55 * s
        return (r * math.cos(b), r * math.sin(b), high * s * (1 + 0.10 * s))

    loft("glass", [[up(a, s) for a in np.linspace(0, TAU, 180, endpoint=False)] for s in ts], glass)
    for i in range(36):
        if i % 12 == 0:
            continue
        p = np.array([up(turn + i / 36 * TAU, s, 0.08) for s in ts])
        tube("rib", p, 0.028 * (1 - 0.4 * ts), steel, k=8)
    for i in range(3):
        a = turn + i * TAU / 3
        p = np.array([up(a, s, 0.40) for s in ts])
        out = p * (1, 1, 0); out /= np.linalg.norm(out, axis=1)[:, None]
        side = np.c_[-out[:, 1], out[:, 0], out[:, 2]]
        pr = rrect(0.46, 0.9, 0.16, 4)
        k = (1 - 0.72 * ts)[:, None, None]
        loft("blade", p[:, None] + (side[:, None] * pr[None, :, 0, None] + out[:, None] * pr[None, :, 1, None]) * k, bronze, caps=True)
        tube("blade light", np.array([up(a, s, 0.89 - 0.33 * s) for s in ts]), 0.008, hair, k=6)
    for z in (0.32, 0.56, 0.76):
        tube("hoop", [up(a, z, 0.06) for a in np.linspace(0, TAU, 180, endpoint=False)], 0.022, steel, loop=True, k=8)
    sweep("sill", plan(PLAN_R - 0.25, turn), rrect(0.55, 0.32, 0.06) + (0, 0.16), lacquer, loop=True)
    sweep("sill light", plan(PLAN_R - 0.56, turn, z=0.02), rrect(0.02, 0.014, 0.005), glow, loop=True)
    # A line of brass let into the floor, following the table.
    for r, w in ((2.9, 0.022), (3.05, 0.008)):
        ringplate("inlay", oval(5.6 + r, r - 0.2, 200, 2.6, z=0.002)[:, [1, 0, 2]], oval(5.6 + r + w, r - 0.2 + w, 200, 2.6, z=0.002)[:, [1, 0, 2]], gold)
    # The table: one long blade of black lacquer, a hair of brass round it and a slot of light down the middle.
    A, B = 6.4, 1.38
    ov = lambda g, z: oval(A + g, B + g, 220, 2.35, z=z)[:, [1, 0, 2]]
    loft("table", [ov(g, z) for g, z in ((-0.95, 0.655), (-0.30, 0.70), (-0.02, 0.733), (0, 0.742), (-0.006, 0.75), (-0.02, 0.754))], lacquer, caps=True)
    ringplate("table brass", ov(-0.075, 0.7555), ov(-0.083, 0.7555), gold)
    slot = lambda g: oval(4.6 + g, 0.055 + g, 160, 2.0, z=0.7565)[:, [1, 0, 2]]
    disc("table light", slot(0), line)
    ringplate("table lip", slot(0), slot(0.02), gold)
    for y in (-3.4, 3.4):
        loft("table foot", [oval(a, b, 60, 2.6, at=(0, y), z=z) for a, b, z in ((0.62, 1.25, 0), (0.62, 1.25, 0.02), (0.16, 0.9, 0.10), (0.13, 0.85, 0.4), (0.45, 1.6, 0.67))], bronze, caps=True)
    n = 20
    for i in range(n):
        t = (i + 0.5) / n * TAU
        p = oval(A + 0.55, B + 0.62, 1, 2.35, t0=t, t1=t + 0.001)[0]
        x, y = p[1], p[0]
        if y < -6.3:
            continue
        tx, ty = x * 0.0 + (0 if abs(y) < 4.2 else 0), max(-5.4, min(5.4, y))
        chair(x, y, math.atan2(-(tx - x), ty - y) if abs(x) > 0.1 else (math.pi if y > 0 else 0))
    # Two slim rings of light over it, one a little across the other.
    for a, b, z, tilt, r in ((6.2, 1.55, 4.2, 0.012, 0.026), (4.9, 1.05, 4.5, -0.02, 0.018)):
        p = oval(a, b, 220, 2.3)[:, [1, 0, 2]]
        p[:, 2] = z + p[:, 1] * tilt
        o = sweep("halo", p, rrect(0.06, 0.04, 0.016), steel, loop=True)
        q = p.copy(); q[:, 2] -= 0.024
        sweep("halo light", q, rrect(0.026, 0.012, 0.005), lamp("halo", SOFT, 9), loop=True)
        for k in range(8):
            c = p[int((k + 0.5) / 8 * len(p))]
            tube("wire", [c, c + (0, 0, 6)], 0.003, steel, k=4)
    area((0, 0, 4.4), (0, 0, 0), (2.4, 10), SOFT, 80)
    for i in range(3):
        a = turn + i * TAU / 3
        p, q = up(a, 0.0, 1.5), up(a, 0.62, 0.6)
        spot((p[0], p[1], 0.12), q, WARM, 420, 0.5, 0.9)
    spot((-3.5, -7, 7), (0, -1, 0.7), WARM, 260, 0.7)
    return dict(eye=(-1.7, -12.4, 2.25), look=(0.35, 3, 1.75), hfov=56, shift=(0.10, 0.05), tall=dict(eye=(-1.4, -13.2, 2.4), look=(0.15, 3, 1.9), hfov=52, shift=(0, 0.03)), exposure=dict(dusk=1.15, night=1.75, day=-0.75))


def ideas():
    """The studio floor: a ceiling of long fins that rolls like water, over a black mirror where the ideas stand."""
    high, turn = 6.4, math.pi / 6 + math.pi + 0.62
    shell(high, turn=turn, cove=False, bars=42)
    xs = np.arange(-15.5, 15.6, 0.34)
    for x in xs:
        half = math.sqrt(max(0.1, (PLAN_R - 1.3) ** 2 - x * x))
        y = np.linspace(-half, half, 90)
        z = 5.05 + 0.55 * np.sin(x * 0.30 + y * 0.17 + 0.9) + 0.34 * np.sin(y * 0.36 - x * 0.13 + 0.7)
        pr = rrect(0.045, 0.42, 0.018, 2)
        p = np.c_[np.full(90, x), y, z]
        loft("fin", p[:, None] + np.array([1.0, 0, 0]) * pr[None, :, 0, None] + np.array([0, 0, 1.0]) * pr[None, :, 1, None], warmwood, caps=True)
    # Light falls between the fins from above.
    area((0, 2, 6.25), (0, 2, 0), (17, 17), WARM, 330)
    # Arcs of light in the floor: where the ideas stand.
    for r, w in ((5.2, 0.012), (7.6, 0.012), (10.0, 0.012)):
        a, b = oval(r, r, 200, at=(0, -4.2), z=0.003, t0=math.radians(38), t1=math.radians(142)), oval(r + w, r + w, 200, at=(0, -4.2), z=0.003, t0=math.radians(38), t1=math.radians(142))
        loft("arc", [a, b], hair, closed=False, smooth=False)
    for x in (-10.6, 10.6):
        bench(x, 5.2, 2.8, 0.5 * (1 if x < 0 else -1))
    return dict(eye=(0, -11.4, 2.05), look=(0, 3, 1.95), hfov=66, shift=(0.10, 0.02), tall=dict(eye=(0, -11.8, 2.2), look=(0, 3, 1.9), hfov=56, shift=(0, 0.02)), exposure=dict(dusk=1.2, night=1.35, day=-0.75))


def bench(x, y, w, turn):
    o = sweep("bench", np.c_[np.linspace(-w / 2, w / 2, 12), np.zeros(12)], rrect(0.62, 0.17, 0.08) + (0, 0.36), cream)
    q = box("bench foot", (0, 0, 0.14), (w * 0.72, 0.3, 0.28), lacquer, 0.02)
    for k in (o, q):
        k.location = (x, y, k.location[2])
        k.rotation_euler[2] = turn


def show():
    """The screening floor: one great curved screen, a deep sofa, and the sky going round behind it."""
    high, turn = 6.6, math.pi / 6 + math.pi
    shell(high, turn=turn, bars=42)
    disc("carpet", oval(7.2, 6.0, 120, 2.2, at=(0, -2.2), z=0.012), rough_noise(mat("carpet", (0.03, 0.031, 0.04), 0.95), 0.9, 1, 90, bump=0.5))
    # The screen: 11 m round, its back to the sky. The page plays the real posts on it (web/places.ts has the same numbers).
    R, Y, H0, H1 = 9.2, -2.6, 0.75, 4.75
    span = math.radians(46)
    t = np.linspace(math.pi / 2 - span, math.pi / 2 + span, 100)
    arc = np.c_[R * np.cos(t), Y + R * np.sin(t)]
    sweep("screen", arc, rrect(0.12, H1 - H0 + 0.16, 0.05) + (0.09, (H0 + H1) / 2), lacquer)
    face = np.c_[(R + 0.02 - 0.0) * np.cos(t), Y + (R + 0.02) * np.sin(t)]
    loft("screen face", [np.c_[arc * 1.0, np.full(100, z)] - np.c_[0.0 * np.cos(t), 0.0 * np.sin(t), np.zeros(100)] for z in (H0, H1)], lamp("screen glow", (0.42, 0.55, 0.95), 0.02), closed=False)
    sweep("screen line", arc, rrect(0.02, 0.012, 0.005) + (-0.03, H0 - 0.07), hair)
    for s in (-1, 1):
        k = arc[0 if s > 0 else -1]
    area((0, 5.4, 2.7), (0, -4, 0.8), (8, 3.6), (0.72, 0.80, 1.0), 95)
    # The sofa, seen from behind: eight deep modules on one plinth.
    a0, a1, n = math.radians(204), math.radians(336), 8
    where = lambda a: np.c_[4.9 * np.cos(a), -1.2 + 3.5 * np.sin(a)]
    for i in range(n):
        g = 0.006
        a = np.linspace(a0 + (a1 - a0) * i / n + g, a0 + (a1 - a0) * (i + 1) / n - g, 14)
        sweep("seat", where(a), rrect(1.12, 0.24, 0.09) + (-0.36, 0.33), cream, bevel=0.03)
        sweep("back", where(a), rrect(0.26, 0.46, 0.12) + (0.18, 0.55), cream, bevel=0.03)
        sweep("cushion", where(a[2:-2]), rrect(0.20, 0.36, 0.095) + (-0.06, 0.61), pillow, bevel=0.04)
    a = np.linspace(a0, a1, 90)
    sweep("sofa foot", where(a), rrect(1.2, 0.10, 0.02) + (-0.28, 0.15), lacquer)
    sweep("sofa light", where(a), rrect(0.012, 0.01, 0.003) + (0.30, 0.095), glow)
    for x, y, r, z in ((-0.55, -1.6, 0.72, 0.34), (0.62, -1.15, 0.5, 0.44)):
        loft("low table", [oval(q, q, 60, at=(x, y), z=h) for q, h in ((r * 0.5, 0.02), (r * 0.16, 0.10), (r * 0.16, z - 0.09), (r * 0.98, z - 0.03), (r, z - 0.012), (r * 0.985, z))], lacquer if r > 0.6 else gold, caps=True)
    # Floating rings in the ceiling.
    for r in (3.2, 5.4, 7.6):
        p = oval(r * 1.2, r, 200, at=(0, -1.6), z=high - 0.28)
        sweep("ceiling ring", p, rrect(1.5, 0.12, 0.05), bronze, loop=True)
        sweep("ceiling light", np.c_[p[:, :2] , p[:, 2] + 0.09], rrect(0.03, 0.02, 0.008) + (-0.6, 0.05), glow, loop=True)
    spot((-5, -9, 6), (0, -4, 0.6), WARM, 380, 0.7)
    spot((5, -9, 6), (0, -4, 0.6), WARM, 380, 0.7)
    return dict(eye=(0, -11.8, 2.75), look=(0, 3, 2.1), hfov=66, shift=(0.10, 0.015), tall=dict(eye=(0, -12.4, 2.8), look=(0, 3, 2.0), hfov=61, shift=(0, 0.02)), exposure=dict(dusk=1.3, night=1.55, day=-0.65))


def invoices():
    """The gallery: slim arches one behind another down to the sky, and a rail of light where the invoices hang."""
    high, turn = 7.0, math.pi / 6 + math.pi
    shell(high, turn=turn, bars=42, ceiling=False)
    disc("slab", plan(PLAN_R + 0.5, turn + 0.24, z=high + 0.02), plaster)
    n = 19
    for i in range(n):
        y = -12.5 + i * 1.42
        k = i / (n - 1)
        w, h = 5.9 + 0.55 * math.sin(k * 5.2 + 0.4), 5.75 + 0.35 * math.sin(k * 5.2 + 1.9)
        th = np.linspace(-0.06, math.pi + 0.06, 90)
        c, s = np.cos(th), np.sin(th)
        e = 2 / 3.1
        x, z = w * np.sign(c) * np.abs(c) ** e, h * np.sign(s) * np.abs(s) ** e
        p = np.c_[x, np.full(90, y), z]
        d = np.gradient(p, axis=0); d /= np.linalg.norm(d, axis=1)[:, None]
        o = np.cross(d, (0, 1.0, 0))
        thick = 0.62 + 0.5 * np.abs(c) ** 2
        pr = rrect(0.11, 1.0, 0.045, 3)
        loft("arch", p[:, None] + np.array([0, 1.0, 0]) * pr[None, :, 0, None] - o[:, None] * pr[None, :, 1, None] * thick[:, None, None], rib, caps=True)
        q = p - o * (thick / 2 + 0.05)[:, None] * -1
        if i < n - 1:
            r = p + np.array([0, 0.10, 0]) + o * 0.10
            tube("arch light", r, 0.016, glow, k=6)
    # The rail: a low black table the length of the room with one line of light down it.
    L0, L1 = -7.4, 9.0
    path = np.c_[np.zeros(60), np.linspace(L0, L1, 60)]
    sweep("rail", path, np.array([(-0.55, 0.0), (-0.52, 0.03), (0.52, 0.03), (0.55, 0.0), (0.40, -0.07), (-0.40, -0.07)]) + (0, 0.62), lacquer)
    sweep("rail foot", path[4:-4], rrect(0.16, 0.56, 0.03) + (0, 0.28), bronze)
    for s in (-1, 1):
        sweep("rail light", path + (s * 0.36, 0), rrect(0.008, 0.008, 0.003) + (0, 0.653), hair)
        sweep("path light", np.c_[np.full(60, s * 4.35), np.linspace(-12, 12.5, 60)], rrect(0.012, 0.01, 0.003) + (0, 0.004), hair)
    area((0, 0, 5.2), (0, 0, 0), (1.2, 20), SOFT, 110)
    return dict(eye=(-1.7, -12.0, 2.05), look=(-0.1, 2.2, 1.72), hfov=62, shift=(0.115, 0.035), tall=dict(eye=(-1.8, -11.8, 2.2), look=(0.1, 2, 1.7), hfov=56, shift=(0, 0.03)), exposure=dict(dusk=1.35, night=1.25, day=-0.45))


def costs():
    """The quiet floor at the foot: a black pool under an open ring of light, where the limits hang as rings."""
    high, turn = 7.4, math.pi / 6 + math.pi - 0.75
    water = mat("water", (0.002, 0.004, 0.006), 0.012, 0.0, 0.0, ior=1.33)
    t = water.node_tree
    no, bu, co = t.nodes.new("ShaderNodeTexNoise"), t.nodes.new("ShaderNodeBump"), t.nodes.new("ShaderNodeTexCoord")
    no.inputs["Scale"].default_value = 1.1; no.inputs["Detail"].default_value = 2
    bu.inputs["Strength"].default_value = 0.05; bu.inputs["Distance"].default_value = 0.05
    t.links.new(co.outputs["Object"], no.inputs["Vector"]); t.links.new(no.outputs[0], bu.inputs["Height"]); t.links.new(bu.outputs[0], t.nodes["Principled BSDF"].inputs["Normal"])
    shell(high, turn=turn, bars=42, ceiling=False)
    disc("water", oval(7.4, 7.4, 160, z=0.10), water)
    sweep("kerb", oval(7.5, 7.5, 200), rrect(0.36, 0.26, 0.05) + (0.12, 0.13), stone2, loop=True)
    sweep("kerb light", oval(7.5, 7.5, 200), rrect(0.02, 0.02, 0.006) + (0.31, 0.02), glow, loop=True)
    sweep("pool light", oval(7.36, 7.36, 200), rrect(0.012, 0.012, 0.004) + (0, 0.15), hair, loop=True)
    # The ceiling steps up in rings to an opening, each edge lit from behind.
    rings = [(17.6, 5.6), (12.6, 5.6), (12.6, 6.1), (10.2, 6.1), (10.2, 6.65), (7.9, 6.65), (7.9, 7.3), (5.6, 7.3), (5.6, 8.3)]
    for (r0, z0), (r1, z1) in zip(rings, rings[1:]):
        if z0 == z1:
            sweep("step", oval((r0 + r1) / 2, (r0 + r1) / 2, 240, z=z0 + 0.06), rrect(r0 - r1, 0.12, 0.05), rib, loop=True)
        else:
            sweep("step light", oval(r0 + 0.22, r0 + 0.22, 240, z=z0 + 0.16), rrect(0.03, 0.02, 0.008), glow, loop=True)
    disc("lid", oval(17.8, 17.8, 120, z=8.6), plaster)
    # Slender columns lean round the water, each a blade.
    for i in range(18):
        a = i / 18 * TAU + 0.09
        if abs(((a + math.pi / 2 + math.pi) % TAU) - math.pi) < 0.42:
            continue
        p = np.array([(11.4 * math.cos(a + 0.16 * s), 11.4 * math.sin(a + 0.16 * s), 5.7 * s) for s in np.linspace(0, 1, 12)])
        fin("column", p, 0.13, 0.62, rib, bevel=0.05)
        c = p[0] * 0.965
        spot((c[0] * 0.94, c[1] * 0.94, 0.06), (p[6][0], p[6][1], 5.4), WARM, 70, 0.7, 0.9)
    area((0, 0, 8.2), (0, 0, 0), (8, 8), SOFT, 260, "ELLIPSE")
    return dict(eye=(0, -12.0, 2.35), look=(0, 3, 2.35), hfov=68, shift=(0.10, 0.02), tall=dict(eye=(0, -12.4, 2.5), look=(0, 3, 2.3), hfov=54, shift=(0, 0.02)), exposure=dict(dusk=1.15, night=1.35, day=-0.65))


warmwood = rough_noise(mat("fin wood", (0.20, 0.145, 0.105), 0.42), 0.34, 0.52, 2.2, (6, 0.4, 6))
rib = mat("rib", (0.31, 0.245, 0.19), 0.36, 0.85)
pillow = rough_noise(mat("pillow", (0.16, 0.115, 0.08), 0.7), 0.6, 0.8, 60, bump=0.18)
stone2 = mat("kerb", (0.02, 0.021, 0.024), 0.22, ior=1.6)

# ── from outside ──

TOWER_H = 560.0
BASE_Z = -190.0
#: Where each floor stands on the outside, as a share of the height; web/places.ts pushes in on these.
STOPS = dict(boardroom=0.865, ideas=0.765, show=0.665, invoices=0.565, costs=0.465)


def tower():
    """One long lens of glass, twisted as it rises, a line of light up each of its two edges; the top is cut like a sail."""
    twist = math.radians(236)

    def at(t, h, g=0.0):
        w = 1 - 0.50 * h ** 1.25
        c, s = math.cos(t), math.sin(t)
        x, y = (37 * w + g) * math.copysign(abs(c) ** 1.12, c), (18.5 * w + g) * math.copysign(abs(s) ** 1.02, s)
        b = 0.62 + twist * h
        return (x * math.cos(b) - y * math.sin(b), x * math.sin(b) + y * math.cos(b), BASE_Z + TOWER_H * (h + 0.085 * h ** 14 * (c - 0.35)))

    top = 0.90
    floors, cells = 124, 240
    dark = mat("skin", (0.008, 0.012, 0.019), 0.05, 0.0, 0.0, ior=2.7)
    n = dark.node_tree.nodes
    at_n = n.new("ShaderNodeAttribute"); at_n.attribute_name = "lit"
    dark.node_tree.links.new(at_n.outputs["Color"], n["Principled BSDF"].inputs["Emission Color"])
    n["Principled BSDF"].inputs["Emission Strength"].default_value = 1.0
    # Each storey is three bands of glass: only the ceiling's glow shows from down here, brightest at the top.
    hs = np.array([(i + b) / floors * top for i in range(floors) for b in (0, 0.55, 0.82)] + [top] + list(np.linspace(top, 0.998, 26)[1:]))
    o = loft("skin", [[at(j / cells * TAU, h) for j in range(cells)] for h in hs], dark, smooth=True)
    rows = len(hs) - 1
    lit = np.zeros((rows, cells, 3))
    stops = np.array(list(STOPS.values()))
    a = np.arange(cells) / cells * TAU
    soft = sum(rng.random() * np.sin(np.outer(np.arange(floors) * f + rng.random() * 9, np.ones(cells)) + a * k + rng.random() * 9) for k, f in ((1, 0.21), (2, 0.5), (3, 1.3), (5, 2.2), (7, 0.9), (4, 3.1)))
    soft = 0.10 + 0.9 * np.clip((soft + 0.3) / 2.6, 0, 1) ** 1.8
    for i in range(rows):
        h = (hs[i] + hs[i + 1]) / 2
        if i >= floors * 3:
            lit[i] = np.array((1.0, 0.72, 0.42)) * 0.22 * (1 - (h - top) / (1 - top)) ** 1.5
            continue
        f, b = divmod(i, 3)
        if np.abs(stops - h).min() < 0.0105:
            lit[i] = np.outer(0.92 + 0.08 * np.sin(a * 24), (1.0, 0.66, 0.33)) * (0.7, 1.1, 2.2)[b]
        else:
            lit[i] = np.outer(0.035 + soft[f], (1.0, 0.69, 0.38)) * (0.03, 0.10, 0.34)[b]
    a = o.data.color_attributes.new("lit", "FLOAT_COLOR", "CORNER")
    a.data.foreach_set("color", np.repeat(np.concatenate([lit, np.ones((rows, cells, 1))], 2).reshape(-1, 4), 4, 0).ravel().astype(np.float32))
    hs = np.linspace(0, top, floors + 1)
    # Slab edges, fine and proud of the glass.
    for i, h in enumerate(hs[:-1]):
        tube("slab", [at(t, h, 0.15) for t in np.linspace(0, TAU, 96, endpoint=False)], 0.13, steel, loop=True, k=5)
    # Fine fins wind up with the glass.
    ts = np.linspace(0, 1.0, 200)
    for j in range(64):
        if j % 32 == 0:
            continue
        p = np.array([at(j / 64 * TAU, h, 0.2) for h in ts])
        fin("fin", p, 0.10, 0.42, silver)
    # The two edges carry the light. One goes on above the glass, to a point.
    for t in (0, math.pi):
        hs2 = np.linspace(0, 1.0, 200)
        p = np.array([at(t, h, 0.4) for h in hs2])
        if t == 0:
            d = p[-1] - p[-2]; d /= np.linalg.norm(d)
            p = np.concatenate([p, [p[-1] + (d * (0.6, 0.6, 1) * k) for k in np.linspace(2, 58, 24)]])
        n = len(p); q = np.linspace(0, 1, n)
        thin = (1 - 0.55 * q) * np.clip((1.0 - q) / 0.10, 0.04, 1) if t == 0 else (1 - 0.55 * q)
        out = p * (1, 1, 0); out /= np.maximum(np.linalg.norm(out, axis=1), 1e-3)[:, None]
        side = np.c_[-out[:, 1], out[:, 0], out[:, 2]]
        pr = rrect(1.5, 3.0, 0.6, 4)
        loft("blade", p[:, None] + (side[:, None] * pr[None, :, 0, None] + out[:, None] * pr[None, :, 1, None]) * thin[:, None, None], bronze, caps=True)
        tube("blade light", p + out * (1.56 * thin)[:, None], 0.26 * thin, lamp("edge", (1.0, 0.80, 0.55), 6), k=6)
    sweep("crown rim", np.array([at(t, 1.0, 0.2) for t in np.linspace(0, TAU, 200, endpoint=False)]), rrect(0.8, 0.6, 0.2), gold, loop=True)
    # Each of his floors is ringed with light.
    for h in STOPS.values():
        for d in (-0.0112, 0.0112):
            sweep("ring", np.array([at(t, h + d, 0.9) for t in np.linspace(0, TAU, 200, endpoint=False)]), rrect(1.7, 0.42, 0.15), gold, loop=True)
    return dict(eye=(0, -960, 78), look=(0, 0, 200), hfov=46.5, shift=(0.10, 0.0), tall=dict(eye=(0, -1060, 78), look=(0, 0, 214), hfov=30, shift=(0, 0.0)), exposure=dict(dusk=0.55, night=1.75, day=-0.55))


# ── the picture ──

SIZES = dict(wide=(2560, 1440), tall=(1200, 1200))


def main():
    spec = globals()[SCENE]()
    view = {**spec, **spec["tall"]} if SHAPE == "tall" else spec
    W, H = (round(v * SCALE) for v in SIZES[SHAPE])
    cam = bpy.data.cameras.new("cam")
    o = bpy.data.objects.new("cam", cam)
    C.objects.link(o)
    o.location = view["eye"]
    o.rotation_euler = aim(view["eye"], view["look"])
    cam.sensor_fit = "HORIZONTAL"
    cam.angle = math.radians(view["hfov"])
    cam.shift_x, cam.shift_y = view["shift"]
    cam.clip_end = 5000
    S.camera = o

    w = bpy.data.worlds.new("sky")
    S.world = w
    w.use_nodes = True
    env = w.node_tree.nodes.new("ShaderNodeTexEnvironment")
    env.image = bpy.data.images.load(hdr())
    w.node_tree.links.new(env.outputs[0], w.node_tree.nodes["Background"].inputs[0])
    w.cycles.sampling_method = "AUTOMATIC"

    S.render.engine = "CYCLES"
    c = S.cycles
    c.device = "CPU"
    c.samples = SPP
    c.use_adaptive_sampling = True
    c.adaptive_threshold = 0.015
    c.max_bounces, c.diffuse_bounces, c.glossy_bounces, c.transparent_max_bounces = 10, 4, 5, 24
    c.caustics_reflective = c.caustics_refractive = False
    c.sample_clamp_indirect = 6
    c.use_denoising = True
    S.render.resolution_x, S.render.resolution_y = W, H
    S.render.film_transparent = SCENE == "tower"
    S.view_settings.view_transform = "Standard"
    S.render.image_settings.media_type = "MULTI_LAYER_IMAGE" if hasattr(S.render.image_settings, "media_type") else "IMAGE"
    S.render.image_settings.file_format = "OPEN_EXR_MULTILAYER"
    S.view_layers[0].use_pass_z = True
    raw = f"{OUT}/{SCENE}-{MOOD}-{SHAPE}.exr"
    S.render.filepath = raw
    bpy.ops.render.render(write_still=True)

    bpy.context.view_layer.update()
    m = np.array(o.matrix_world)
    t = math.tan(cam.angle / 2)
    json.dump(dict(eye=[round(v, 4) for v in view["eye"]], right=m[:3, 0].tolist(), up=m[:3, 1].tolist(), back=m[:3, 2].tolist(), tan=t, shift=view["shift"], size=[W, H], exposure=view["exposure"][MOOD], scene=SCENE), open(raw[:-4] + ".cam.json", "w"))


def hdr():
    """Blender reads .hdr; the sky comes as .pfm."""
    p = f"{SKY}/{MOOD}.hdr"
    if os.path.exists(p):
        return p
    f = open(p[:-3] + "pfm", "rb"); f.readline(); w, h = map(int, f.readline().split()); f.readline()
    a = np.frombuffer(f.read(), np.float32).reshape(h, w, 3)[::-1]
    big = a.max(2); e = np.ceil(np.log2(np.maximum(big, 1e-9))); q = np.exp2(-e)[..., None] * 255.99
    out = np.concatenate([np.clip(a * q, 0, 255), (e + 128)[..., None]], 2).astype(np.uint8)
    with open(p, "wb") as g:
        g.write(b"#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n" + f"-Y {h} +X {w}\n".encode())
        g.write(out.tobytes())
    return p


main()
