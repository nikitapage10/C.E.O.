"""
The Exchange's trading hall (#1370): an old exchange at night, all dark stone and bronze, empty but for the chart that stands
in the middle of it. The chart is live and drawn by the page; here it is only the light it throws.

  python exchange.py <wide|tall> <base|light|sky> <out dir> [scale] [samples]
"""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *

SHAPE, PASS, OUT = sys.argv[1:4]
SCALE = float(sys.argv[4]) if len(sys.argv) > 4 else 1.0
SPP = int(sys.argv[5]) if len(sys.argv) > 5 else 96

bronze = rough_noise(mat("bronze", (0.30, 0.205, 0.125), 0.34, 1.0), 0.26, 0.42, 3)
gold = mat("gilt", (0.72, 0.50, 0.27), 0.28, 1.0)
floor = veined(rough_noise(mat("floor", (0.012, 0.0125, 0.015), 0.1, ior=1.6), 0.05, 0.14, 0.7), (0.0115, 0.012, 0.0145), (0.024, 0.022, 0.021), 0.22)
wall = rough_noise(mat("wall", (0.105, 0.100, 0.098), 0.62), 0.5, 0.72, 2.4, bump=0.1)
shaft = veined(rough_noise(mat("shaft", (0.055, 0.053, 0.055), 0.3, ior=1.55), 0.22, 0.36, 2), (0.05, 0.048, 0.05), (0.085, 0.077, 0.07), 0.5)
dark = mat("dark", (0.02, 0.021, 0.024), 0.4)
cove = lamp("cove", WARM, 13 if PASS == "base" else 0)
globe = lamp("globe", SOFT, 9 if PASS == "base" else 0)

# The hall: 28 wide, from behind the camera to the far wall, a barrel vault on two rows of columns.
X, BACK, FAR, SPRING, R = 11.0, -30.0, 27.0, 13.0, 11.0
BAY = 5.4
rows = [FAR - BAY * (k + 0.5) for k in range(10)]

mesh("floor", [(-40, BACK, 0), (40, BACK, 0), (40, 60, 0), (-40, 60, 0)], [(0, 1, 2, 3)], floor, smooth=False)
# Bronze let into the floor: a long border and a line at every bay.
for x in (-9.4, 9.4, -9.0, 9.0):
    box("inlay", (x, 0, 0.002), (0.05, 120, 0.004), gold)
for y in rows:
    box("inlay", (0, y + BAY / 2, 0.002), (18.0, 0.035, 0.004), gold)

flutes = 20
th = np.linspace(0, TAU, flutes * 8, endpoint=False)
def column(x, y, h=10.6, r=0.72):
    box("plinth", (x, y, 0.28), (2.0, 2.0, 0.56), dark, bevel=0.04)
    for z, rr, t in ((0.66, 0.96, 0.13), (0.90, 0.86, 0.08)):
        tube("torus", oval(rr - t, rr - t, 48, at=(x, y), z=z), t, bronze, loop=True, k=10)
    rings = []
    for z in np.linspace(1.0, h, 24):
        q = (z - 1) / (h - 1)
        rr = r * (1 - 0.15 * q ** 1.6)
        end = min(1, min(z - 1.0, h - z) / 0.35 + 0.05)
        f = rr - 0.055 * end * np.abs(np.sin(th * flutes / 2)) ** 0.7
        rings.append(np.c_[x + f * np.cos(th), y + f * np.sin(th), np.full(len(th), z)])
    loft("shaft", rings, shaft)
    # The capital: a bell of bronze under a square slab.
    prof = [(0.62, h), (0.70, h + 0.1), (0.64, h + 0.18), (0.70, h + 0.6), (0.92, h + 1.05), (1.04, h + 1.15)]
    t48 = np.linspace(0, TAU, 48, endpoint=False)
    loft("bell", [np.c_[x + (a * (1 + 0.05 * np.cos(t48 * 12))) * np.cos(t48), y + (a * (1 + 0.05 * np.cos(t48 * 12))) * np.sin(t48), np.full(48, z)] for a, z in prof], bronze)
    box("abacus", (x, y, h + 1.27), (2.25, 2.25, 0.24), bronze, bevel=0.03)

for y in rows:
    for s in (-1, 1):
        column(s * X, y)

# The entablature the vault stands on, with a line of hidden light along its top.
for s in (-1, 1):
    out = s * 1
    for z0, z1, d, m in ((11.98, 12.5, 0.95, wall), (12.5, 12.62, 1.05, bronze), (12.62, 13.3, 0.9, wall), (13.3, 13.55, 1.35, wall), (13.55, 13.62, 1.42, bronze)):
        box("frieze", (s * X, (BACK + FAR) / 2, (z0 + z1) / 2), (d * 2, FAR - BACK, z1 - z0), m, bevel=0.015)
    box("cove", (s * (X - 0.95), (BACK + FAR) / 2, 13.70), (0.10, FAR - BACK, 0.05), cove)

# The vault: coffers sunk in it, a gilt rosette's worth of shadow in each.
A, n_a, bays = np.pi, 9, len(rows) * 2
top_z = 13.62
RV = X - 0.35
def rib(r0, r1, y0, y1, a0, a1, m, k=10):
    t = np.linspace(a0, a1, k)
    v = [(r * np.cos(a), y, top_z + r * np.sin(a)) for y in (y0, y1) for r in (r0, r1) for a in t]
    f = []
    for i in range(k - 1):
        for p, q in ((0, 1), (1, 3), (3, 2), (2, 0)):
            f.append((p * k + i, p * k + i + 1, q * k + i + 1, q * k + i))
    f += [(0, k, 3 * k, 2 * k), (k - 1, 2 * k - 1, 4 * k - 1, 3 * k - 1)]
    return mesh("rib", v, f, m, smooth=False)
t = np.linspace(0, np.pi, 80)
loft("shell", [np.c_[(RV + 0.62) * np.cos(t), np.full(80, y), top_z + (RV + 0.62) * np.sin(t)] for y in (BACK, FAR)], wall, closed=False)
half = BAY / 2
ys = np.arange(FAR, BACK, -half)
for y in ys:
    rib(RV, RV + 0.62, y - 0.28, y + 0.28, 0, np.pi, wall, 64)
    rib(RV + 0.30, RV + 0.62, y - 0.46, y + 0.46, 0, np.pi, wall, 64)
for a in np.linspace(0, np.pi, n_a + 2)[1:-1]:
    w = 0.028
    rib(RV + 0.02, RV + 0.62, BACK, FAR, a - w, a + w, wall, 3)
    rib(RV + 0.31, RV + 0.62, BACK, FAR, a - w * 1.7, a + w * 1.7, wall, 3)

# The aisles behind the columns, each bay with a tall arched window full of the last light.
glassm = lamp("dusk", (1, 1, 1), 0.5 if PASS == "base" else 0)
_n, _l = glassm.node_tree.nodes, glassm.node_tree.links
_g, _s, _r = _n.new("ShaderNodeNewGeometry"), _n.new("ShaderNodeSeparateXYZ"), _n.new("ShaderNodeValToRGB")
_m = _n.new("ShaderNodeMapRange"); _m.inputs["From Min"].default_value, _m.inputs["From Max"].default_value = 1.5, 21
for _i, (_p, _c) in enumerate(((0.0, (0.62, 0.30, 0.15)), (0.30, (0.20, 0.23, 0.40)), (1.0, (0.030, 0.065, 0.19)))):
    _e = _r.color_ramp.elements[_i] if _i < 2 else _r.color_ramp.elements.new(1.0)
    _e.position, _e.color = _p, (*_c, 1)
_l.new(_g.outputs["Position"], _s.inputs[0]); _l.new(_s.outputs["Z"], _m.inputs[0]); _l.new(_m.outputs[0], _r.inputs[0])
_l.new(_r.outputs[0], next(n for n in _n if n.type == "EMISSION").inputs[0])
def arch(cx, w, z0, zs, k=24):
    a = np.linspace(0, np.pi, k)
    return np.array([(cx + w / 2, z0), *[(cx + w / 2 * np.cos(q), zs + w / 2 * np.sin(q)) for q in a], (cx - w / 2, z0)])
for s in (-1, 1):
    wx = s * 17.0
    for y in rows:
        p = arch(y, 3.0, 2.0, 8.4)
        mesh("window", [(wx, q[0], q[1]) for q in p], [tuple(range(len(p)))], glassm, smooth=False)
        for off, rr, m in ((0.0, 0.16, wall), (-0.22, 0.05, bronze)):
            tube("surround", [(wx - s * 0.05, y + (q[0] - y) * (1 + 0.09 + off * 0.2), q[1] + (0.12 if q[1] > 8.4 else 0)) for q in p], rr, m, k=8)
        for d in (-0.75, 0, 0.75):
            box("bar", (wx - s * 0.04, y + d, 5.6), (0.07, 0.05, 8.4), bronze)
        for z in (3.6, 5.2, 6.8, 8.4):
            box("bar", (wx - s * 0.04, y, z), (0.07, 3.0, 0.05), bronze)
        # The wall round the window.
        out = [(y - half, 0), (y + half, 0), (y + half, 13.6), (y - half, 13.6)]
        box("wall", (wx + s * 0.16, y, 1.0), (0.3, BAY, 2.0), wall)
        for d in (-1, 1):
            box("pier", (wx + s * 0.16, y + d * (1.5 + (half - 1.5) / 2), 6.8), (0.3, half - 1.5, 13.6), wall)
        ar = arch(y, 3.0, 8.4, 8.4)[1:-1]
        k = len(ar)
        mesh("spandrel", [(wx, q[0], q[1]) for q in ar] + [(wx, y + (1.5 if i < k / 2 else -1.5) if 0 < i < k - 1 else q[0], 13.6) for i, q in enumerate(ar)], [(i, i + 1, k + i + 1, k + i) for i in range(k - 1)], wall, smooth=False)
        box("aisle beam", (s * 14.2, y + half, 12.0), (5.6, 0.7, 0.8), wall)
    mesh("aisle ceiling", [(s * 10, BACK, 12.4), (s * 17.4, BACK, 12.4), (s * 17.4, FAR, 12.4), (s * 10, FAR, 12.4)], [(0, 1, 2, 3)], wall, smooth=False)
    # A bronze lamp stands between the columns, far enough apart to count.
    for y in rows[::2]:
        tube("stem", [(s * (X - 1.9), y + half, 0), (s * (X - 1.9), y + half, 2.5)], 0.035, bronze)
        tube("foot", [(s * (X - 1.9), y + half, 0.0), (s * (X - 1.9), y + half, 0.10)], (0.24, 0.20), bronze, k=24)
        o = mesh("globe", *(lambda u, v: ([(s * (X - 1.9) + 0.19 * np.sin(b) * np.cos(a), y + half + 0.19 * np.sin(b) * np.sin(a), 2.68 + 0.19 * np.cos(b)) for b in np.linspace(0.001, np.pi, v) for a in np.linspace(0, TAU, u, endpoint=False)], [(i * u + j, i * u + (j + 1) % u, (i + 1) * u + (j + 1) % u, (i + 1) * u + j) for i in range(v - 1) for j in range(u)]))(20, 12), globe)

# The far wall: one great arched window under the vault, a balcony below it whose face carries the ticker (live).
FW = FAR - 0.3
gw = 13.0
p = arch(0, gw, 9.6, 14.2, 48)
mesh("great window", [(q[0], FW, q[1]) for q in p], [tuple(range(len(p)))], glassm, smooth=False)
tube("great rim", [(q[0] * 1.03, FW - 0.15, q[1] + (0.2 if q[1] > 14.2 else 0)) for q in p], 0.28, bronze, k=10)
for a in np.linspace(0, np.pi, 9)[1:-1]:
    tube("ray", [(1.9 * np.cos(a), FW - 0.1, 14.2 + 1.9 * np.sin(a)), (gw / 2 * np.cos(a), FW - 0.1, 14.2 + gw / 2 * np.sin(a))], 0.05, bronze, k=6)
for r in (1.9, 4.2):
    tube("ring", [(r * np.cos(a), FW - 0.1, 14.2 + r * np.sin(a)) for a in np.linspace(0, np.pi, 40)], 0.06, bronze, k=6)
for x in np.linspace(-gw / 2, gw / 2, 9)[1:-1]:
    box("mullion", (x, FW - 0.1, 11.9), (0.1, 0.1, 4.6), bronze)
box("transom", (0, FW - 0.1, 14.2), (gw, 0.14, 0.16), bronze)
mesh("end wall", [(-30, FAR, 0), (30, FAR, 0), (30, FAR, 40), (-30, FAR, 40)], [(0, 1, 2, 3)], wall, smooth=False)
for x in (-9, 9):
    box("pilaster", (x, FAR - 0.3, 6.6), (1.5, 0.5, 13.2), wall, bevel=0.03)
# The balcony, doors in the dark under it.
box("balcony", (0, FAR - 1.6, 7.35), (20.4, 3.2, 1.5), dark, bevel=0.03)
for z in (6.55, 8.15):
    box("balcony rail", (0, FAR - 3.22, z), (20.6, 0.14, 0.12), gold, bevel=0.02)
box("under light", (0, FAR - 2.6, 6.56), (19.0, 0.08, 0.05), lamp("under", WARM, 2.2 if PASS == "base" else 0))
for x in np.arange(-10, 10.1, 0.42):
    tube("baluster", [(x, FAR - 3.1, 8.2), (x, FAR - 3.1, 9.15)], 0.032, bronze, k=6)
box("handrail", (0, FAR - 3.1, 9.2), (20.6, 0.16, 0.10), gold, bevel=0.03)
for x in (-5.6, 0, 5.6):
    box("door", (x, FAR - 0.25, 2.4), (2.6, 0.2, 4.8), bronze, bevel=0.03)
    for d in (-0.65, 0.65):
        for z in (1.2, 3.4):
            box("panel", (x + d, FAR - 0.38, z), (0.95, 0.08, 1.7), bronze, bevel=0.04)

if PASS == "base":
    # The coves do most of it; a little cool light falls down the middle from the windows.
    for s in (-1, 1):
        area((s * 16.2, -2, 6), (0, 0, 2), (30, 6), (0.45, 0.62, 1.0), 700)
    area((0, FAR - 4, 15), (0, 0, 0), (12, 6), (0.42, 0.6, 1.0), 420)
    sky((0, 0, 0), (0, 0, 0), 0)
else:
    # The chart's own light, white here: the page tints it with the day.
    sky((0, 0, 0), (0, 0, 0), 0)
    for d in (-1, 1):
        area((0.8, 0.05 * d, 4.2), (0.8, 40 * d, 4.2), (16, 6), (1, 1, 1), 2600)

VIEW = dict(
    wide=dict(eye=(6.6, -19.0, 3.0), look=(-2.3, 6.0, 5.4), hfov=66, shift=(0.0, 0.0), size=(2560, 1440)),
    tall=dict(eye=(5.4, -24.0, 3.6), look=(0.2, 2.0, 7.4), hfov=44, shift=(0, 0), size=(1200, 1800)),
)[SHAPE]
if PASS == "sky":
    only_sky("dusk")
render(f"{OUT}/exchange-{PASS}-{SHAPE}", VIEW, [round(v * SCALE) for v in VIEW["size"]], SPP, dict(base=2.1, light=2.2, sky=0)[PASS])
