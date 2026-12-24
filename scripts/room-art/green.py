"""
The Green's stadium (#1370): a modern bowl at dusk under a ring of light, the mountains past its open end, nobody on the
turf. The helmets, the score on the board and the ball are live and drawn by the page.

  python green.py <wide|tall> <base|sky> <out dir> [scale] [samples]
"""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *
from PIL import Image, ImageDraw, ImageFont

SHAPE, PASS, OUT = sys.argv[1:4]
SCALE = float(sys.argv[4]) if len(sys.argv) > 4 else 1.0
SPP = int(sys.argv[5]) if len(sys.argv) > 5 else 96
YD = 0.9144
L, B = 120 * YD, 53.33 * YD

VIEW = dict(
    wide=dict(eye=(-70.0, -47.0, 32.0), look=(3.0, 4.5, 10.5), hfov=78, shift=(-0.12, 0.0), size=(2560, 1440)),
    tall=dict(eye=(-96.0, 0.0, 34.0), look=(0.0, 0.0, 9.0), hfov=44, shift=(0, 0), size=(1200, 1800)),
)[SHAPE]

concrete = rough_noise(mat("concrete", (0.085, 0.087, 0.095), 0.7), 0.6, 0.8, 0.6, bump=0.05)
dark = mat("dark", (0.018, 0.02, 0.026), 0.45)
steel = mat("steel", (0.20, 0.21, 0.24), 0.34, 1.0)
white = mat("canopy", (0.42, 0.43, 0.46), 0.5)
seatm = mat("seat", (0.035, 0.042, 0.062), 0.45)
ring = lamp("ring", (1.0, 0.90, 0.76), 14)
suite = lamp("suite", WARM, 0.42)
screen = mat("screen", (0.004, 0.0045, 0.006), 0.12, coat=1.0)

# ── the turf ──
K = 36
im = Image.new("RGB", (120 * K, round(53.33 * K)), (30, 74, 30))
d = ImageDraw.Draw(im)
for i in range(24):
    if i % 2:
        d.rectangle([i * 5 * K, 0, (i + 1) * 5 * K, im.height], fill=(37, 88, 36))
for x in (0, 110):
    d.rectangle([x * K, 0, (x + 10) * K, im.height], fill=(16, 42, 25))
W = (214, 220, 208)
lw = K // 7
for y in range(10, 111, 5):
    d.rectangle([y * K - lw, 0, y * K + lw, im.height], fill=W)
for y in range(10, 111):
    for a in (0.4, 23.58 - 0.33, 29.75 - 0.33, 52.3):
        d.rectangle([y * K - lw // 2, a * K, y * K + lw // 2, (a + 0.66) * K], fill=W)
f = ImageFont.truetype(next(p for p in ("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf") if os.path.exists(p)), int(2.6 * K))
for y in range(20, 101, 10):
    n = str(min(y - 10, 110 - y))
    for side in (0, 1):
        t = Image.new("L", (int(5 * K), int(3 * K)), 0)
        g = ImageDraw.Draw(t)
        for ch, x in zip(n, (1.35, 3.65)):
            g.text((x * K, 1.5 * K), ch, font=f, fill=255, anchor="mm")
        # The near numbers read from this side, the far ones from the other.
        if side == 0:
            t = t.rotate(180)
        im.paste(W, (int((y - 2.5) * K), int((9 if side == 0 else 53.33 - 9 - 3) * K)), t)
for s in ((-3, 0, 0), ):
    d.rectangle([0, 0, im.width, K // 2], fill=W); d.rectangle([0, im.height - K // 2, im.width, im.height], fill=W)
    d.rectangle([0, 0, K // 2, im.height], fill=W); d.rectangle([im.width - K // 2, 0, im.width, im.height], fill=W)
os.makedirs(OUT, exist_ok=True)
im.save(f"{OUT}/turf.png")
turf = mat("turf", (0.05, 0.12, 0.05), 0.75)
n, l = turf.node_tree.nodes, turf.node_tree.links
tx, uv, no, mx, bu = n.new("ShaderNodeTexImage"), n.new("ShaderNodeTexCoord"), n.new("ShaderNodeTexNoise"), n.new("ShaderNodeMix"), n.new("ShaderNodeBump")
tx.image = bpy.data.images.load(os.path.abspath(f"{OUT}/turf.png"))
no.inputs["Scale"].default_value, no.inputs["Detail"].default_value = 220, 8
mx.data_type, mx.blend_type = "RGBA", "MULTIPLY"
mx.inputs[0].default_value = 0.55
l.new(uv.outputs["Generated"], tx.inputs[0]); l.new(uv.outputs["Object"], no.inputs["Vector"])
no2 = n.new("ShaderNodeTexNoise"); no2.inputs["Scale"].default_value = 0.35; no2.inputs["Detail"].default_value = 6
l.new(uv.outputs["Object"], no2.inputs["Vector"])
l.new(tx.outputs[0], mx.inputs[6]); l.new(no2.outputs["Fac"], mx.inputs[7])
hs = n.new("ShaderNodeHueSaturation"); hs.inputs["Value"].default_value = 0.95; hs.inputs["Saturation"].default_value = 0.78
l.new(mx.outputs[2], hs.inputs["Color"]); l.new(hs.outputs[0], n["Principled BSDF"].inputs["Base Color"])
bu.inputs["Strength"].default_value = 0.5; bu.inputs["Distance"].default_value = 0.05
l.new(no.outputs["Fac"], bu.inputs["Height"]); l.new(bu.outputs[0], n["Principled BSDF"].inputs["Normal"])
o = mesh("turf", [(-L / 2, -B / 2, 0), (L / 2, -B / 2, 0), (L / 2, B / 2, 0), (-L / 2, B / 2, 0)], [(0, 1, 2, 3)], turf, smooth=False)
border = rough_noise(mat("border", (0.022, 0.05, 0.028), 0.8), 0.7, 0.85, 90, bump=0.2)
mesh("apron", [(-90, -60, -0.02), (90, -60, -0.02), (90, 60, -0.02), (-90, 60, -0.02)], [(0, 1, 2, 3)], border, smooth=False)

# ── the bowl ──
E = 3.4
def plan(k, z, n=420):
    """The outline k metres out from the wall round the field."""
    return oval(L / 2 + 9 + k, B / 2 + 11 + k, n, E, z=z)
people, colour = [], []
def tier(k0, z0, rows, rise, run, gap):
    pts = []
    for i in range(rows):
        z = z0 + i * rise * (1 + 0.012 * i)
        pts += [(k0 + i * run, z), (k0 + (i + 1) * run, z)]
        ringp = plan(k0 + (i + 0.55) * run, z, 4000)
        seg = np.linalg.norm(np.roll(ringp, -1, 0) - ringp, axis=1)
        s = np.concatenate([[0], np.cumsum(seg)])
        m = int(s[-1] / 0.56)
        at = (np.arange(m) + 0.5) * s[-1] / m
        j = np.searchsorted(s, at) - 1
        p = ringp[j] + (np.roll(ringp, -1, 0)[j] - ringp[j]) * ((at - s[j]) / seg[j])[:, None]
        t = np.arctan2(p[:, 1] / (B / 2 + 11), p[:, 0] / (L / 2 + 9))
        aisle = np.abs(((t * 26 / TAU * 2) % 1) - 0.5) < 0.02
        p = p[~aisle]
        people.append(p)
    pts.append((k0 + rows * run, pts[-1][1] + 1.0))
    loft("tier", [plan(k, z) for k, z in pts], concrete, smooth=False)
    return pts[-1]
loft("wall", [plan(0, 0), plan(0, 1.5), plan(0.4, 1.5)], dark, smooth=False)
k, z = tier(0.4, 1.5, 26, 0.42, 0.82, 0)
# Two bands of lit boxes between the tiers, behind glass, and the ribbon under the upper deck.
loft("concourse", [plan(k, z), plan(k, z + 6.2)], dark, smooth=False)
for a in (0.7, 3.7):
    # Each box is a room of its own: most are lit, some low, a few dark.
    q = plan(k - 0.1, 0, 420)
    for m, lo, hi in ((suite, 0, 0.45), (lamp("low suite", WARM, 0.12), 0.45, 0.8), (dark, 0.8, 1.01)):
        luck = {i: np.random.default_rng(i * 7 + int(a * 10)).random() for i in range(0, 420, 5)}
        rooms = [i for i in luck if lo <= luck[i] < hi]
        v, fs = [], []
        for i in rooms:
            for t in range(5):
                p0, p1 = q[(i + t) % 420], q[(i + t + 1) % 420]
                n0 = len(v)
                v += [(p0[0], p0[1], z + a), (p1[0], p1[1], z + a), (p1[0], p1[1], z + a + 1.7), (p0[0], p0[1], z + a + 1.7)]
                fs.append((n0, n0 + 1, n0 + 2, n0 + 3))
        mesh("suites", v, fs, m, smooth=False)
    for i in range(0, 420, 5):
        box("mullion", (q[i, 0], q[i, 1], z + a + 0.85), (0.35, 0.35, 1.7), dark)
    loft("slab", [plan(k - 0.9, z + a - 0.35), plan(k - 0.9, z + a - 0.05), plan(k, z + a - 0.05)], white, smooth=False)
k1, z1 = k - 2.6, z + 6.2
loft("deck front", [plan(k1, z1 - 1.0), plan(k1, z1 + 0.6), plan(k1 + 0.3, z1 + 0.6)], dark, smooth=False)
loft("deck line", [plan(k1 - 0.04, z1 - 1.02), plan(k1 - 0.04, z1 - 0.92)], lamp("line", SOFT, 5), smooth=False)
loft("deck under", [plan(k1, z1 - 1.0), plan(k, z1)], concrete, smooth=False)
k2, z2 = tier(k1 + 0.3, z1 + 0.2, 28, 0.56, 0.80, 0)
# The canopy: a thin ring over the upper deck, its inner edge one line of light.
inner = k1 - 3.0
loft("canopy", [plan(inner, z2 + 6.6), plan(inner, z2 + 7.1), plan(k2 + 3, z2 + 10.4), plan(k2 + 3, z2 + 9.4), plan(inner, z2 + 6.6)], white, smooth=False)
loft("halo", [plan(inner + 0.4, z2 + 6.55), plan(inner + 1.6, z2 + 6.65)], ring, smooth=False)
q0, q1 = plan(inner, z2 + 6.5, 84), plan(k2 + 2, z2 + 9.3, 84)
for a, b in zip(q0, q1):
    tube("truss", [a, b], 0.16, steel, k=6)
q2 = plan(k2 + 0.4, z2, 84)
for a, b in zip(q2, q1):
    tube("post", [a, b], 0.22, steel, k=6)

# The crowd: shoulders, a body and a head each, one mesh. Nobody stands right in front of the camera.
p = np.concatenate(people)
p = p[rng.random(len(p)) < 0.86]
p = p[np.linalg.norm(p - np.array(VIEW["eye"]), axis=1) > 15]
N = len(p)
print("seats", N)
sq = np.array([[-1, -1], [1, -1], [1, 1], [-1, 1]], float)
c = np.concatenate([np.c_[sq * 0.8, np.zeros(4)], np.c_[sq * 1.0, np.full(4, 0.72)], np.c_[sq * 0.45, np.full(4, 0.84)]])
size = np.c_[np.full(N, 0.23), np.full(N, 0.15), 0.95 + 0.4 * (rng.random(N) < 0.35) + 0.12 * rng.random(N)]
turn = np.arctan2(-p[:, 1] * 1.6, -p[:, 0]) + math.pi / 2 + rng.normal(0, 0.25, N)
v = c[None] * size[:, None]
h = np.array([[1, 0, 0], [0.5, 0.87, 0], [-0.5, 0.87, 0], [-1, 0, 0], [-0.5, -0.87, 0], [0.5, -0.87, 0], [0, 0, 1.25], [0, 0, -1.25]]) * 0.115
head = h[None] + np.c_[np.zeros((N, 2)), size[:, 2] * 0.84 + 0.12][:, None]
v = np.concatenate([v, head], 1)
ct, st = np.cos(turn)[:, None], np.sin(turn)[:, None]
v = np.stack([v[..., 0] * ct - v[..., 1] * st, v[..., 0] * st + v[..., 1] * ct, v[..., 2]], -1) + p[:, None]
v[..., :2] += (rng.random((N, 1, 2)) - 0.5) * 0.12
box4 = lambda o: [[o + i, o + (i + 1) % 4, o + 4 + (i + 1) % 4, o + 4 + i] for i in range(4)]
f = np.array(box4(0) + box4(4) + [[8, 9, 10, 11]])
tri = np.array([[12 + i, 12 + (i + 1) % 6, 18] for i in range(6)] + [[12 + (i + 1) % 6, 12 + i, 19] for i in range(6)])
me = bpy.data.meshes.new("crowd")
off = np.arange(N)[:, None, None] * 20
F4, F3 = (f[None] + off).reshape(-1, 4), (tri[None] + off).reshape(-1, 3)
me.vertices.add(N * 20); me.vertices.foreach_set("co", v.ravel())
me.loops.add(F4.size + F3.size); me.loops.foreach_set("vertex_index", np.concatenate([F4.ravel(), F3.ravel()]).astype(np.int32))
me.polygons.add(len(F4) + len(F3)); me.polygons.foreach_set("loop_start", np.concatenate([np.arange(len(F4)) * 4, F4.size + np.arange(len(F3)) * 3]).astype(np.int32))
me.update(calc_edges=True)
pal = np.array([(0.33, 0.10, 0.02), (0.02, 0.035, 0.10), (0.25, 0.25, 0.27), (0.03, 0.03, 0.035), (0.10, 0.09, 0.085), (0.40, 0.17, 0.04)])
col = pal[rng.choice(len(pal), N, p=(0.07, 0.24, 0.07, 0.34, 0.24, 0.04))] * (0.25 + 0.6 * rng.random((N, 1)))
skin = np.array([(0.32, 0.19, 0.13), (0.12, 0.065, 0.04), (0.05, 0.035, 0.03), (0.03, 0.03, 0.04)])[rng.choice(4, N, p=(0.3, 0.2, 0.3, 0.2))] * 0.7
a = me.color_attributes.new("c", "BYTE_COLOR", "CORNER")
one = lambda x, k: np.repeat(np.c_[np.clip(x, 0, 1), np.ones(N)], k, 0)
a.data.foreach_set("color", np.concatenate([one(col, len(f) * 4), one(skin, len(tri) * 3)]).ravel().astype(np.float32))
crowd = mat("crowd", (0.1, 0.1, 0.1), 0.8)
at = crowd.node_tree.nodes.new("ShaderNodeAttribute"); at.attribute_name = "c"
crowd.node_tree.links.new(at.outputs["Color"], crowd.node_tree.nodes["Principled BSDF"].inputs["Base Color"])
me.materials.append(crowd)
C.objects.link(bpy.data.objects.new("crowd", me))

# ── what stands on the ground ──
gold = lamp("post", (1.0, 0.72, 0.22), 0.9)
# A phone looks down the field from behind its near posts, which would stand in the way.
for s in (-1, 1) if SHAPE == "wide" else (1,):
    x = s * L / 2
    tube("neck", [(x + s * 1.6, 0, 0), (x + s * 1.6, 0, 1.8), (x + s * 1.2, 0, 2.7), (x, 0, 3.05)], 0.14, gold)
    tube("bar", [(x, -2.82, 3.05), (x, 2.82, 3.05)], 0.10, gold)
    for y in (-2.82, 2.82):
        tube("upright", [(x, y, 3.05), (x, y, 13.7)], 0.08, gold)

# The board: one long sheet of black glass under the canopy, past the far corner. The page writes the score on it. A phone has the score in
# its words instead.
BOARD = dict(at=(73.0, 24.0, 33.5), size=(40.0, 12.0), tilt=0.14, turn=-0.98)
if SHAPE == "wide":
    bx, by, bz = BOARD["at"]
    w, h = BOARD["size"]
    o = box("board", (0, 0, 0), (w + 0.9, 0.9, h + 0.9), dark, bevel=0.08)
    o.location, o.rotation_euler = (bx - 0.5 * math.sin(BOARD["turn"]), by + 0.5 * math.cos(BOARD["turn"]), bz), (BOARD["tilt"], 0, BOARD["turn"])
    o = box("glass", (0, 0, 0), (w, 0.05, h), screen)
    o.location, o.rotation_euler = (bx, by, bz), (BOARD["tilt"], 0, BOARD["turn"])
    for x in (-w / 2.4, w / 2.4):
        c0, s0 = math.cos(BOARD["turn"]), math.sin(BOARD["turn"])
        a = np.array((bx + x * c0 - s0, by + x * s0 + c0, bz + h / 2))
        tube("hanger", [a, a + (0, 0, 9)], 0.2, steel)

# ── light ──
q = plan(inner + 1.0, z2 + 6.4, 28)
for i, a in enumerate(q):
    area(tuple(a), (a[0] * 0.35, a[1] * 0.12, 0), (6, 1.2), (1.0, 0.95, 0.88), 1500, spread=math.radians(62))
sky((0.014, 0.034, 0.105), (0.085, 0.095, 0.19), 0.7, glow=(0.90, 0.36, 0.13), height=0.55)
# The Front Range, past the rim.
th = np.linspace(0, 2 * math.pi, 1400)
r = sum(a * np.abs(np.sin(th * f + ph)) for a, f, ph in ((52, 4, 1.1), (36, 11, 0.4), (17, 29, 2.0), (8, 83, 0.8), (3, 231, 0.2)))
ring = [(1500 * math.cos(t), 1500 * math.sin(t)) for t in th]
mnt = lamp("mountains", (0.030, 0.034, 0.068), 1.0)
mesh("range", [(x, y, -40) for x, y in ring] + [(x, y, 130 + z) for (x, y), z in zip(ring, r)], [(i + 1, i, 1400 + i, 1401 + i) for i in range(1399)], mnt, smooth=False)

if PASS == "sky":
    only_sky(hills=("mountains",))
render(f"{OUT}/green-{PASS}-{SHAPE}", VIEW, [round(v * SCALE) for v in VIEW["size"]], SPP, 0.6)
