"""
The Exchange's trading floor (#1370): a round room of dark glass high over the financial district, rows of desks with their
screens lit, a ticker running round overhead, and the middle of the floor kept clear. The chart that stands there, the
screens, the ticker and the sky are live and drawn by the page; here they are only the light they throw.

  python exchange.py <wide|tall> <base|light|sky> <out dir> [scale] [samples]

Also writes <out dir>/exchange-screens.json, where every screen is.
"""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *

SHAPE, PASS, OUT = sys.argv[1:4]
SCALE = float(sys.argv[4]) if len(sys.argv) > 4 else 1.0
SPP = int(sys.argv[5]) if len(sys.argv) > 5 else 96
ON = PASS == "base"
COOL = (0.62, 0.78, 1.0)

stone = rough_noise(mat("floor", (0.010, 0.011, 0.014), 0.1, ior=1.6), 0.045, 0.12, 0.6)
carpet = mat("riser", (0.016, 0.018, 0.024), 0.5)
black = mat("black", (0.012, 0.013, 0.017), 0.28, coat=0.4)
metal = rough_noise(mat("metal", (0.12, 0.125, 0.14), 0.3, 1.0), 0.22, 0.4, 3)
top = mat("desk", (0.022, 0.024, 0.030), 0.22, coat=0.6)
seat = mat("seat", (0.018, 0.019, 0.024), 0.55)
ceil = mat("ceiling", (0.012, 0.0135, 0.018), 0.35)
gilt = mat("gilt", (0.72, 0.50, 0.27), 0.28, 1.0)
line = lamp("line", WARM, 4.5 if ON else 0)
soft = lamp("soft", (1.0, 0.86, 0.7), 1.6 if ON else 0)
glow = lamp("screen", COOL, 0.17 if ON else 0)

# ── the floor, with a ring of light let into it where the chart stands ──
mesh("floor", [(-60, -60, 0), (60, -60, 0), (60, 60, 0), (-60, 60, 0)], [(0, 1, 2, 3)], stone, smooth=False)
sweep("ring", oval(10.4, 3.5, 220, at=(1.6, 0.1)), [(-0.02, 0), (0.02, 0), (0.02, 0.006), (-0.02, 0.006)], line, loop=True)
sweep("trim", oval(10.62, 3.72, 220, at=(1.6, 0.1)), [(-0.05, 0), (0.05, 0), (0.05, 0.004), (-0.05, 0.004)], gilt, loop=True)

# ── the desks: three rows on low steps, bent round the middle, everyone facing the city ──
CX, CY = 1.0, -20.0
screens = []


def arc(r, a0, a1, n=90):
    t = np.linspace(a0, a1, n)
    return np.c_[CX + r * np.sin(t), CY + r * np.cos(t)]


W, H, GAP = 0.66, 0.38, 0.035
for row, r in enumerate((29.0, 32.6, 36.2)):
    z = 0.24 * row
    span = 0.60
    if row:
        # The step, with light under its lip.
        p = arc(r - 1.75, -0.9, 0.9)
        sweep("step", p, [(-9.0, z - 0.24), (0, z - 0.24), (0, z), (-9.0, z)], carpet)
        sweep("lip", arc(r - 1.77, -0.9, 0.9), [(0, z - 0.05), (0.02, z - 0.05), (0.02, z - 0.03), (0, z - 0.03)], line)
    # An aisle runs up the middle.
    for s in (-1, 1):
        a0, a1 = sorted((s * 1.0 / r, s * span))
        path = arc(r, a0, a1)
        sweep("desk", path, [(-0.42, z + 0.72), (0.42, z + 0.72), (0.42, z + 0.76), (-0.42, z + 0.76)], top)
        sweep("front", arc(r + 0.3, a0, a1), [(-0.03, z), (0.03, z), (0.03, z + 0.72), (-0.03, z + 0.72)], black)
        step = 2.32 / r
        for a in np.arange(a0 + step / 2, a1 - step / 2 + 1e-6, step):
            u = np.array([math.sin(a), math.cos(a)])      # away from the middle
            v = np.array([math.cos(a), -math.sin(a)])     # along the row
            for j in (0, 1):
                for i in (-1, 0, 1):
                    # Three across, the outer two turned in a little.
                    q = np.array([CX, CY]) + u * (r + 0.14 - 0.06 * abs(i)) + v * i * (W + GAP - 0.01)
                    th = -a - i * 0.17
                    c = (q[0], q[1], z + 1.13 + j * (H + GAP))
                    box("frame", c, (W + 0.022, 0.03, H + 0.022), black, turn=th)
                    d = np.array([math.cos(th), math.sin(th)])
                    f = np.array([math.sin(th), -math.cos(th)])  # out of the glass
                    o = q + f * 0.017
                    x, y = d * W / 2
                    mesh("glass", [(o[0] - x, o[1] - y, c[2] - H / 2), (o[0] + x, o[1] + y, c[2] - H / 2), (o[0] + x, o[1] + y, c[2] + H / 2), (o[0] - x, o[1] - y, c[2] + H / 2)], [(0, 1, 2, 3)], glow, smooth=False)
                    screens.append([round(float(k), 3) for k in (*o, c[2], *d)])
            m = np.array([CX, CY]) + u * (r + 0.2)
            box("arm", (*m, z + 1.05), (0.07, 0.05, 0.66), metal, turn=-a)
            # A chair, pushed back.
            b = np.array([CX, CY]) + u * (r - 0.86) + v * float(rng.uniform(-0.2, 0.2))
            t = -a + float(rng.uniform(-0.5, 0.5))
            fx, fy = math.sin(t), -math.cos(t)
            box("back", (b[0] + fx * 0.2, b[1] + fy * 0.2, z + 0.80), (0.46, 0.06, 0.52), seat, bevel=0.028, turn=t)
            box("cushion", (*b, z + 0.48), (0.48, 0.46, 0.08), seat, bevel=0.03, turn=t)
            tube("post", [(*b, z + 0.08), (*b, z + 0.46)], 0.03, metal)
            for k in range(5):
                e = t + k * TAU / 5
                tube("foot", [(*b, z + 0.09), (b[0] + 0.28 * math.cos(e), b[1] + 0.28 * math.sin(e), z + 0.045)], 0.016, metal, k=6)
json.dump(dict(size=[W, H], at=screens), open(f"{OUT}/exchange-screens.json", "w"), separators=(",", ":"))

# ── the glass wall round the far side, floor to ceiling, and the city through it ──
WX, WY, WR, TOP = 1.0, -8.0, 33.5, 14.0 if SHAPE == "wide" else 16.6
wallpath = lambda r, a0=-1.75, a1=1.75, n=140: np.c_[WX + r * np.sin(np.linspace(a0, a1, n)), WY + r * np.cos(np.linspace(a0, a1, n))]
loft("glass wall", [np.c_[wallpath(WR), np.full(140, h)] for h in (0, TOP)], pane(gloss=0.5), closed=False)
for a in np.arange(-1.72, 1.73, 0.083):
    x, y = WX + (WR - 0.1) * math.sin(a), WY + (WR - 0.1) * math.cos(a)
    box("mullion", (x, y, TOP / 2), (0.055, 0.24, TOP), black, turn=-a)
sweep("sill", wallpath(WR - 0.2), [(-0.25, 0), (0.2, 0), (0.2, 0.9), (-0.25, 0.9)], black)
sweep("rail", wallpath(WR - 0.46), [(-0.012, 0.9), (0.012, 0.9), (0.012, 0.922), (-0.012, 0.922)], line)

# ── the ceiling, and the ring the ticker runs round (its inside face; the letters are live) ──
disc("ceiling", oval(46, 46, 90, at=(WX, WY)), ceil, z=TOP)
# A phone looks up at more of the room, so there the ring hangs higher and the chart has more of it.
RX, RY, RA, RB, Z0, Z1 = 1.2, 3.0, 15.5, 13.0, *((10.2, 12.0) if SHAPE == "wide" else (13.0, 14.7))
ringp = lambda d=0.0: oval(RA + d, RB + d, 240, at=(RX, RY))
sweep("band", ringp(0.12), [(-0.12, Z0), (0.12, Z0), (0.12, Z1), (-0.12, Z1)], black, loop=True)
for z in (Z0 - 0.03, Z1 + 0.03):
    sweep("edge", ringp(0.0), [(-0.03, z - 0.018), (0.03, z - 0.018), (0.03, z + 0.018), (-0.03, z + 0.018)], line, loop=True)
for a in np.linspace(0, TAU, 18, endpoint=False):
    x, y = RX + (RA + 0.1) * math.cos(a), RY + (RB + 0.1) * math.sin(a)
    tube("hanger", [(x, y, Z1), (x, y, TOP)], 0.012, metal, k=6)
if SHAPE == "wide":
    k = 0.62
    sweep("cove", oval(RA * k, RB * k, 200, at=(RX, RY)), [(-0.035, TOP - 0.03), (0.035, TOP - 0.03), (0.035, TOP - 0.01), (-0.035, TOP - 0.01)], soft, loop=True)


# ── downtown at dusk: towers cut back as they climb, some with a mast, their windows lit ──
def windows(name, base, share, power):
    """A dark wall of windows, a share of them lit; for the page's own daylight it also tells the wall's tone."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    n, l = m.node_tree.nodes, m.node_tree.links
    b = n["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*base, 1); b.inputs["Roughness"].default_value = 0.4
    geo, nr = n.new("ShaderNodeNewGeometry"), n.new("ShaderNodeSeparateXYZ")
    sep = n.new("ShaderNodeSeparateXYZ")
    l.new(geo.outputs["Position"], sep.inputs[0]); l.new(geo.outputs["Normal"], nr.inputs[0])
    def mth(op, a, b=None, c=None):
        k = n.new("ShaderNodeMath"); k.operation = op
        for i, v in enumerate((a, b, c)):
            if v is None: continue
            if isinstance(v, (int, float)): k.inputs[i].default_value = v
            else: l.new(v, k.inputs[i])
        return k.outputs[0]
    along = mth("ADD", mth("MULTIPLY", sep.outputs[0], mth("ABSOLUTE", nr.outputs[1])), mth("MULTIPLY", sep.outputs[1], mth("ABSOLUTE", nr.outputs[0])))
    u, v = mth("DIVIDE", along, 1.7), mth("DIVIDE", sep.outputs[2], 3.4)
    cell = n.new("ShaderNodeCombineXYZ")
    l.new(mth("FLOOR", u), cell.inputs[0]); l.new(mth("FLOOR", v), cell.inputs[1])
    ob = n.new("ShaderNodeObjectInfo"); l.new(ob.outputs["Random"], cell.inputs[2])
    wn = n.new("ShaderNodeTexWhiteNoise"); l.new(cell.outputs[0], wn.inputs["Vector"])
    fu, fv = mth("FRACT", u), mth("FRACT", v)
    inside = mth("MULTIPLY", mth("MULTIPLY", mth("GREATER_THAN", fu, 0.2), mth("LESS_THAN", fu, 0.8)), mth("MULTIPLY", mth("GREATER_THAN", fv, 0.25), mth("LESS_THAN", fv, 0.8)))
    side = mth("LESS_THAN", mth("ABSOLUTE", nr.outputs[2]), 0.5)
    lit = mth("MULTIPLY", mth("MULTIPLY", mth("LESS_THAN", wn.outputs["Value"], share), inside), side)
    ra = n.new("ShaderNodeValToRGB"); l.new(wn.outputs["Color"], ra.inputs[0])
    ra.color_ramp.elements[0].color, ra.color_ramp.elements[1].color = (1, 0.62, 0.3, 1), (0.85, 0.92, 1, 1)
    if PASS == "sky":
        cam = n.new("ShaderNodeCameraData")
        haze = mth("MULTIPLY", cam.outputs["View Distance"], 0.00065)
        face = mth("ADD", 0.16, mth("MULTIPLY", mth("MAXIMUM", nr.outputs[0], 0), 0.2))
        tone_ = mth("MINIMUM", mth("ADD", mth("ADD", face, mth("MULTIPLY", mth("MULTIPLY", inside, side), -0.07)), haze), 0.95)
        rgb = n.new("ShaderNodeCombineColor"); l.new(tone_, rgb.inputs[1])
        e = n.new("ShaderNodeEmission"); l.new(rgb.outputs[0], e.inputs[0])
        l.new(e.outputs[0], n["Material Output"].inputs[0])
    else:
        l.new(ra.outputs[0], b.inputs["Emission Color"]); l.new(mth("MULTIPLY", lit, power if ON else 0), b.inputs["Emission Strength"])
    return m


city = [windows(f"city{i}", c, s, p) for i, (c, s, p) in enumerate((((0.030, 0.034, 0.048), 0.12, 0.5), ((0.045, 0.042, 0.046), 0.07, 0.6), ((0.022, 0.028, 0.044), 0.16, 0.36)))]
crown = lamp("crown", WARM, 2.2 if ON else 0)
c = np.random.default_rng(23)
GROUND = -170
def tower(x, y, w, d, h, kind, m, turn):
    """`kind` 0 is a plain glass block, 1 steps back three times, 2 steps back to a crown and a mast."""
    if kind == 0:
        box("tower", (x, y, (GROUND + h) / 2), (w, d, h - GROUND), m, turn=turn); return
    z0, ww, dd = GROUND, w, d
    cuts = (0.62, 0.8, 0.92, 1.0) if kind == 2 else (0.7, 0.88, 1.0)
    for q in cuts:
        z1 = GROUND + (h - GROUND) * q
        box("tower", (x, y, (z0 + z1) / 2), (ww, dd, z1 - z0), m, turn=turn)
        z0 = z1; ww *= 0.72; dd *= 0.72
    if kind == 2:
        t = h
        for q in range(4):
            box("crown", (x, y, t + 1.2), (ww * 1.2, dd * 1.2, 0.5), crown, turn=turn)
            box("cap", (x, y, t + 3), (ww * 1.15, dd * 1.15, 6), m, turn=turn)
            t += 6; ww *= 0.68; dd *= 0.68
        tube("mast", [(x, y, t), (x, y, t + 34)], np.array([0.9, 0.15]), metal, k=6)

for ring_, (dist, count, lo, hi) in enumerate(((170, 12, -80, -22), (270, 20, -60, 26), (400, 32, -40, 62), (600, 46, -40, 84), (900, 62, -60, 90))):
    for k in range(count):
        a = -1.5 + 3.0 * (k + c.uniform(0.15, 0.85)) / count
        rr = dist * c.uniform(0.9, 1.25)
        w = c.uniform(20, 36) * (1 + ring_ * 0.12)
        h = c.uniform(lo, hi)
        kind = int(c.choice([0, 0, 1, 1, 2] if ring_ in (1, 2, 3) else [0, 0, 1]))
        if kind == 2: h += 22
        tower(WX + rr * math.sin(a), rr * math.cos(a), w, w * c.uniform(0.7, 1.2), h, kind, city[int(c.integers(3))], c.uniform(-0.12, 0.12))

if ON:
    # The last of the day through the glass, and a little light on the desks from the ceiling's rings.
    area((1, 23, 7), (0, 0, 1), (40, 9), (0.42, 0.55, 1.0), 900)
    area((1.2, 3, TOP - 0.6), (1.2, 3, 0), (20, 16), (1.0, 0.86, 0.7), 220)
    sky((0.02, 0.03, 0.07), (0.06, 0.07, 0.12), 0.5)
else:
    # The chart's own light, white here: the page tints it with the day.
    sky((0, 0, 0), (0, 0, 0), 0)
    for d in (-1, 1):
        area((0.8, 0.05 * d, 5.0), (0.8, 40 * d, 4.0), (16, 6), (1, 1, 1), 2600)

VIEW = dict(
    wide=dict(eye=(6.4, -20.0, 4.3), look=(-2.4, 6.0, 5.3), hfov=66, shift=(0.0, 0.0), size=(2560, 1440)),
    tall=dict(eye=(4.6, -25.0, 4.9), look=(0.6, 2.0, 6.7), hfov=44, shift=(0, 0), size=(1200, 1800)),
)[SHAPE]
if PASS == "sky":
    only_sky(screens=("screen",), keep=[m.name for m in city])
render(f"{OUT}/exchange-{PASS}-{SHAPE}", VIEW, [round(v * SCALE) for v in VIEW["size"]], SPP, dict(base=1.6, light=2.2, sky=0)[PASS])
