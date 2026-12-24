"""
What the rooms' rendered places are modelled with (#1370): the materials, shapes and lamps, from the Spire's (rooms/spire/art/scenes.py),
and `render`, which writes what develop.py turns into the page's picture. Metres, z up, the camera looks along +y. README.md says how to run it.
"""
import json, math, os
import bpy
import numpy as np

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


# ── the picture ──


def sky(top, low, power=1.0, glow=None, height=0.35):
    """A plain sky: one colour overhead, another at the horizon, and a band of last light along it."""
    w = bpy.data.worlds.new("sky")
    S.world = w
    w.use_nodes = True
    n, l = w.node_tree.nodes, w.node_tree.links
    co, sep, ra = n.new("ShaderNodeTexCoord"), n.new("ShaderNodeSeparateXYZ"), n.new("ShaderNodeValToRGB")
    ra.color_ramp.elements[0].position, ra.color_ramp.elements[0].color = 0.0, (*(glow or low), 1)
    ra.color_ramp.elements[1].position, ra.color_ramp.elements[1].color = height, (*top, 1)
    e = ra.color_ramp.elements.new(height * 0.3); e.color = (*low, 1)
    l.new(co.outputs["Generated"], sep.inputs[0]); l.new(sep.outputs["Z"], ra.inputs[0]); l.new(ra.outputs[0], n["Background"].inputs[0])
    n["Background"].inputs[1].default_value = power


def only_sky(*glass, hills=(), screens=(), keep=()):
    """
    The `sky` pass, a mask. Red and green and blue (white) where the sky shows, past everything or through the `glass`
    materials; green alone on far `hills` (what is in `keep` brings its own green, how pale it is); blue alone on `screens`;
    black elsewhere.
    """
    tint = {**{k: (1, 1, 1, 1) for k in glass}, **{k: (0, 1, 0, 1) for k in hills}, **{k: (0, 0, 1, 1) for k in screens}}
    for m in bpy.data.materials:
        if m.name in keep:
            continue
        m.use_nodes = True
        n, l = m.node_tree.nodes, m.node_tree.links
        n.clear()
        o = n.new("ShaderNodeOutputMaterial")
        if m.name == "pane":
            t = n.new("ShaderNodeBsdfTransparent"); l.new(t.outputs[0], o.inputs[0])
            continue
        e = n.new("ShaderNodeEmission")
        e.inputs[0].default_value = tint.get(m.name, (0, 0, 0, 1))
        l.new(e.outputs[0], o.inputs[0])
    for o in [o for o in bpy.data.objects if o.type == "LIGHT"]:
        bpy.data.objects.remove(o)
    w = S.world or bpy.data.worlds.new("sky")
    S.world = w
    w.use_nodes = True
    n, l = w.node_tree.nodes, w.node_tree.links
    n.clear()
    b, o = n.new("ShaderNodeBackground"), n.new("ShaderNodeOutputWorld")
    b.inputs[0].default_value = (1, 1, 1, 1)
    l.new(b.outputs[0], o.inputs[0])


def render(raw, view, size, samples, exposure):
    """Renders `view` (eye, look, hfov, shift) to `raw`.exr, with the camera beside it."""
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
    S.render.engine = "CYCLES"
    c = S.cycles
    c.device, c.samples, c.use_adaptive_sampling, c.adaptive_threshold = "CPU", samples, True, 0.015
    c.max_bounces, c.diffuse_bounces, c.glossy_bounces, c.transparent_max_bounces = 9, 4, 4, 16
    c.caustics_reflective = c.caustics_refractive = False
    c.sample_clamp_indirect = 5
    c.use_denoising = True
    S.render.resolution_x, S.render.resolution_y = size
    S.view_settings.view_transform = "Standard"
    if hasattr(S.render.image_settings, "media_type"):
        S.render.image_settings.media_type = "MULTI_LAYER_IMAGE"
    S.render.image_settings.file_format = "OPEN_EXR_MULTILAYER"
    S.view_layers[0].use_pass_z = True
    S.render.filepath = raw + ".exr"
    bpy.ops.render.render(write_still=True)
    bpy.context.view_layer.update()
    m = np.array(o.matrix_world)
    json.dump(dict(eye=[round(v, 4) for v in view["eye"]], right=m[:3, 0].tolist(), up=m[:3, 1].tolist(), back=m[:3, 2].tolist(), tan=math.tan(cam.angle / 2), shift=view["shift"], size=list(size), exposure=exposure), open(raw + ".cam.json", "w"))
