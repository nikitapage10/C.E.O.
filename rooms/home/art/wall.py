"""Home's wall: dark stone with lit alcoves, a window on the mountains, gold threads. It borrows the Spire's modelling kit.
v/bin/python wall.py <lines|phone> <dusk|day|night> <wide|tall> <out> [scale] [samples]   (BOXED=1 adds the parcel, BORDER=x0,x1,y0,y1 renders one part)"""
import sys, os
SPIRE = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../spire/art/scenes.py')
src = open(SPIRE).read()
kit, rest = src.split('# ── the floors ──')
__file__ = SPIRE
exec(kit)
QUADS = {}

def noise2(x, y, seed):
    r = np.random.default_rng(seed); G = r.random((256, 256)) * TAU
    xi, yi = np.floor(x).astype(int), np.floor(y).astype(int); xf, yf = x - xi, y - yi
    g = lambda i, j: (lambda a: np.cos(a) * (xf - i) + np.sin(a) * (yf - j))(G[(xi + i) & 255, (yi + j) & 255])
    f = lambda t: t * t * t * (t * (t * 6 - 15) + 10)
    u, v = f(xf), f(yf)
    return (g(0, 0) * (1 - u) + g(1, 0) * u) * (1 - v) + (g(0, 1) * (1 - u) + g(1, 1) * u) * v

def ridges(x, y, seed=1, oct=8, gain=0.5):
    wx, wy = noise2(x * .7, y * .7, 91) * .55, noise2(x * .7 + 9, y * .7, 92) * .55
    s, a, w, f = 0, 0.5, 1.0, 1.0
    for i in range(oct):
        n = 1 - np.abs(noise2((x + wx) * f + i * 7.3, (y + wy) * f - i * 3.1, seed + i)) * 1.9
        n = np.clip(n, 0, 1) ** 2 * w; w = np.clip(n * 1.9, 0, 1); s = s + n * a; a *= gain; f *= 2.03
    return s

HAZE = (.115, .080, .115), 7000
def peaks(x, y, seed=1, oct=10):
    "worn mountains: each finer layer fades where the ground is already steep (after I. Quilez)"
    x, y = x.astype(np.float32), y.astype(np.float32); a, b, dx, dy = 0, 1.0, 0, 0; e = .01
    for i in range(oct):
        n = 1 - 2 * np.abs(noise2(x + i * 3.7, y - i * 5.1, seed + i)) if i < 3 else noise2(x + i * 3.7, y - i * 5.1, seed + i)
        gx = (noise2(x + i * 3.7 + e, y - i * 5.1, seed + i) - noise2(x + i * 3.7, y - i * 5.1, seed + i)) / e; gy = (noise2(x + i * 3.7, y - i * 5.1 + e, seed + i) - noise2(x + i * 3.7, y - i * 5.1, seed + i)) / e
        dx, dy = dx + gx * b * 1.3, dy + gy * b * 1.3; a = a + b * n / (1 + dx * dx + dy * dy); b *= .5
        x, y = (x * .8 - y * .6) * 2.02, (x * .6 + y * .8) * 2.02
    return 1.7 * np.tanh(a / 1.7)

def grid(name, X, Y, Z, col, rough=0.75, bump=0.0):
    air = (1 - np.exp(-np.sqrt(X * X + Y * Y) / HAZE[1]))[..., None]; col = col * (1 - air); air = air * np.array(HAZE[0])
    h, w = X.shape
    me = bpy.data.meshes.new(name); i = np.arange((h - 1) * (w - 1)); r, c = np.divmod(i, w - 1); a = r * w + c
    me.vertices.add(h * w); me.vertices.foreach_set('co', np.dstack([X, Y, Z]).astype(np.float32).ravel())
    F = np.c_[a, a + 1, a + w + 1, a + w].astype(np.int32)
    me.loops.add(F.size); me.loops.foreach_set('vertex_index', F.ravel()); me.polygons.add(len(F)); me.polygons.foreach_set('loop_start', np.arange(0, F.size, 4, dtype=np.int32))
    me.update(calc_edges=True); me.polygons.foreach_set('use_smooth', [True] * len(F))
    at = me.color_attributes.new('col', 'FLOAT_COLOR', 'POINT'); at.data.foreach_set('color', np.dstack([col, np.ones((h, w))]).astype(np.float32).ravel())
    at = me.color_attributes.new('air', 'FLOAT_COLOR', 'POINT'); at.data.foreach_set('color', np.dstack([air, np.ones(X.shape)]).astype(np.float32).ravel())
    m = mat(name, rough=rough); n = m.node_tree.nodes; q = n.new('ShaderNodeAttribute'); q.attribute_name = 'col'; m.node_tree.links.new(q.outputs['Color'], n['Principled BSDF'].inputs['Base Color'])
    q = n.new('ShaderNodeAttribute'); q.attribute_name = 'air'; m.node_tree.links.new(q.outputs['Color'], n['Principled BSDF'].inputs['Emission Color']); n['Principled BSDF'].inputs['Emission Strength'].default_value = 1
    me.materials.append(m); o = bpy.data.objects.new(name, me); C.objects.link(o); return o

def snowrock(X, Y, Z, line=0.0, amt=1.0, seed=5, steep=0.62):
    gy = np.gradient(Z, axis=0) / (np.hypot(np.gradient(Y, axis=0), np.gradient(X, axis=0)) + 1e-6); gx = np.gradient(Z, axis=1) / (np.hypot(np.gradient(X, axis=1), np.gradient(Y, axis=1)) + 1e-6)
    nz = 1 / np.sqrt(1 + gx * gx + gy * gy)
    n = noise2(X * .02, Y * .02, seed) + .5 * noise2(X * .09, Y * .09, seed + 1)
    s = np.clip((nz - steep + n * .16) / .10, 0, 1) * np.clip((Z - line) / 120 + .5, 0, 1) * amt
    rock = np.array([.040, .037, .040])[None, None] * (1 + .8 * n[..., None])
    return np.clip(rock, .008, 1) * (1 - s[..., None]) + np.array([.80, .84, .90]) * s[..., None]

def sun(frm, color, power, ang=2.0):
    d = bpy.data.lights.new('sun', 'SUN'); d.color, d.energy, d.angle = color, power, math.radians(ang)
    o = bpy.data.objects.new('sun', d); C.objects.link(o); o.rotation_euler = aim(frm, (0, 0, 0)); o.visible_glossy = False; return o

def quad(name, a, b, c, d):
    "corners: top left, top right, bottom right, bottom left"
    QUADS[name] = [list(map(float, p)) for p in (a, b, c, d)]


LINES = {}; FULL, BOXED = 'FULL' in os.environ, 'BOXED' in os.environ
def panel(NICHE, outer, M=None, streets=None, threads=(), fine=()):
    from mathutils import Vector
    from mathutils.geometry import tessellate_polygon
    old, oldq = set(bpy.data.objects), set(QUADS)
    T = .72
    outer = list(outer)
    loops = [outer]
    for a, b, c, d in NICHE.values(): loops.append([((a + b) / 2 + p, (c + d) / 2 + q) for p, q in rrect(b - a, d - c, .10, 10)][::-1])
    flat = [(x, 0, z) for lp in loops for x, z in lp]
    mesh('wall', flat, tessellate_polygon([[Vector((x, z, 0)) for x, z in lp] for lp in loops]), wallstone, smooth=False)
    lin = lamp('niche light', WARM, 4)
    inner = rough_noise(mat('inner', (.044, .039, .036), .5), .4, .6, 6)
    for k, (a, b, c, d) in NICHE.items():
        w, h, x, z = b - a, d - c, (a + b) / 2, (c + d) / 2
        r = .10; pr = rrect(w, h, r, 10); deep = T + .2 if k == 'sky' else .52
        ring = lambda y, g=0.0: np.array([(x + p * (1 - g * 2 / w), y, z + q * (1 - g * 2 / h)) for p, q in pr])
        if k == 'sky':
            loft('reveal', [ring(.0, .001), ring(T, .001)], bronze)
        else:
            loft('liner', [ring(.012, .001), ring(deep - .004, .001)], inner); disc('back', ring(deep - .006), inner)
            box('led', (x, .10, d - .012), (w - .26, .018, .008), lin)
            if h > .7: box('led2', (x, deep - .03, c + .008), (w - .26, .012, .006), lamp('n2', WARM, 1.6))
            area((x, .16, d - .03), (x, .34, c), (w - .3, .05), WARM, 6 * w)
        for y, g, rr in ((-.004, -.004, .0065), ): tube('rim', ring(y, g), rr, gold, loop=True, k=8)
        quad(k, (a, -.01 if k != 'todo' else .1, d), (b, -.01 if k != 'todo' else .1, d), (b, -.01 if k != 'todo' else .1, c), (a, -.01 if k != 'todo' else .1, c))
    if 'todo' in NICHE:
        a, b, c, d = NICHE['todo']; smoke = mat('smoke', (.010, .011, .014), .12, 0, .8); lit = lamp('barlit', (1, .74, .42), 3.4)
        for i in range(6):
            z = d - .74 - i * .455
            box('bar', ((a + b) / 2, .13, z), (b - a - .18, .05, .385), smoke, bevel=.012)
            box('bar edge', (a + .098, .102, z), (.010, .012, .33), lit)
            quad(f'todo{i}', (a + .12, .10, z + .19), (b - .10, .10, z + .19), (b - .10, .10, z - .19), (a + .12, .10, z - .19))
    if 'mood' in NICHE:
        a, b, c, d = NICHE['mood']
        for i in range(5):
            x = (a + b) / 2 + (i - 2) * min(.56, (b - a - .47) / 4); e = (.02, .16, .55, 1.6, 4.2)[i]; r = .128
            m = mat(f'orb{i}', (.10 + .1 * i, .085 + .075 * i, .07 + .05 * i), .22, 0, .7, emit=(1, .66, .32), power=e)
            th = np.linspace(-math.pi / 2, math.pi / 2, 40); loft('orb', [oval(max(r * math.cos(t), 1e-4), max(r * math.cos(t), 1e-4), 48, at=(x, .25), z=c + .40 + r * math.sin(t)) for t in th], m)
            loft('cup', [oval(q, q, 40, at=(x, .25), z=c + zz) for q, zz in ((.075, .0), (.075, .012), (.022, .03), (.022, .22), (.07, .285), (.074, .29))], gold, caps=True)
            quad(f'orb{i}', (x - .165, .12, c + .58), (x + .165, .12, c + .58), (x + .165, .12, c + .22), (x - .165, .12, c + .22))
    if 'goals' in NICHE:
        a, b, c, d = NICHE['goals']; clear = pane('tube', (.93, .95, .96), 1.4); liquid = mat('liquid', (.75, .42, .12), .08, .2, 1, emit=(1, .52, .16), power=1.5)
        for i, f in enumerate((.72, .4, .55)):
            x = (a + b) / 2 + (i - 1) * min(.34, (b - a - .48) / 2); r, h, z0 = .098, .60, c + .04
            loft('tube', [oval(r, r, 48, at=(x, .27), z=z0 + q) for q in (0, h)], clear); FULL and loft('fill', [oval(r - .012, r - .012, 48, at=(x, .27), z=z0 + q) for q in (.006, h * f)], liquid, caps=True)
            quad(f'fill{i}', (x - r + .012, .27 - r, z0 + h - .012), (x + r - .012, .27 - r, z0 + h - .012), (x + r - .012, .27 - r, z0 + .012), (x - r + .012, .27 - r, z0 + .012))
            for q in (0, h): loft('cap', [oval(r + .010, r + .010, 48, at=(x, .27), z=z0 + q + t) for t in (-.012, .012)], gold, caps=True)
    if 'day' in NICHE:
        a, b, c, d = NICHE['day']; y = .20
        if d - c > 1.2:  # the hours run down
            x, z0, z1 = a + .50, d - .42, c + .12
            tube('rail', [(x, y, z0), (x, y, z1)], .005, lamp('raillit', (1, .72, .40), 1.5), k=10)
            for i in range(33): tube('tick', [(x, y, z0 + (z1 - z0) * i / 32), (x - (.055 if i % 4 == 0 else .022), y, z0 + (z1 - z0) * i / 32)], .0035 if i % 4 == 0 else .0018, gold if i % 4 == 0 else bronze, k=6)
            quad('hours', (a + .06, y - .02, z0), (b - .10, y - .02, z0), (b - .10, y - .02, z1), (a + .06, y - .02, z1))
        else:  # the hours run along
            z, x0, x1 = c + .24, a + 1.42, b - .18
            tube('rail', [(x0, y, z), (x1, y, z)], .005, lamp('raillit', (1, .72, .40), 1.5), k=10)
            for i in range(33): tube('tick', [(x0 + (x1 - x0) * i / 32, y, z), (x0 + (x1 - x0) * i / 32, y, z - (.05 if i % 4 == 0 else .02))], .0035 if i % 4 == 0 else .0018, gold if i % 4 == 0 else bronze, k=6)
            quad('hours', (x0, y - .02, d - .05), (x1, y - .02, d - .05), (x1, y - .02, z), (x0, y - .02, z))
    if 'box' in NICHE and BOXED:
        a, b, c, d = NICHE['box']; a, b = (a, b) if b - a < 1.2 else (b - 1.0, b - .04); card = rough_noise(mat('card', (.40, .25, .135), .8), .7, .9, 30, bump=.1)
        th = math.radians(17); o = box('carton', ((a + b) / 2, .27, c + .235), (.62, .34, .46), card, bevel=.006, turn=th)
        rot = lambda x, y, z: ((a + b) / 2 + x * math.cos(th) - y * math.sin(th), .27 + x * math.sin(th) + y * math.cos(th), c + .235 + z)
        tape = mat('tape', (.55, .38, .22), .25, 0, .4)
        mesh('tape', [rot(-.04, -.1715, .231), rot(.04, -.1715, .231), rot(.04, -.1715, -.231), rot(-.04, -.1715, -.231), rot(-.04, .171, .2315), rot(.04, .171, .2315)], [(0, 1, 2, 3), (4, 5, 1, 0)], tape, smooth=False)
        quad('label', rot(.075, -.173, .10), rot(.285, -.173, .10), rot(.285, -.173, -.10), rot(.075, -.173, -.10)); mesh('label', QUADS['label'], [(0, 1, 2, 3)], mat('white', (.72, .71, .69), .5), smooth=False)
    if 'food' in NICHE:
        a, b, c, d = NICHE['food']; a, b = (a, b) if b - a < 1.2 else (b - 1.04, b - .04); x = (a + b) / 2
        box('board', (x, .27, c + .018), (.86, .34, .034), rough_noise(mat('walnut', (.10, .045, .022), .4, 0, .3), .3, .5, 5, (1, 12, 12), .05), bevel=.012)
        bowl = [(.10, .035), (.11, .05), (.20, .10), (.265, .18), (.285, .25), (.278, .252), (.255, .185), (.19, .115), (.0005, .08)]
        loft('bowl', [oval(q, q * .56, 64, at=(x, .27), z=c + z) for q, z in bowl], rough_noise(mat('glaze', (.018, .020, .026), .2, 0, .8), .15, .4, 8))
        lem = rough_noise(mat('lemon', (.72, .43, .03), .38, 0, .25), .32, .45, 120, bump=.35)
        for px, py, pz, ro in ((-.13, .25, .22, .4), (.03, .22, .235, -.3), (.16, .27, .215, 1.0), (-.05, .32, .24, 1.6), (.10, .33, .25, .1), (.045, .25, .325, 2.9)):
            k = np.linspace(-1, 1, 26); rad = .077 * np.sqrt(np.clip(1 - k * k, 0, 1)) ** .9 + .010 * np.clip(1 - np.abs(np.abs(k) - .97) / .1, 0, 1)
            o = loft('lemon', [[(1.42 * .077 * q * 1.05, v * math.cos(t), v * math.sin(t)) for t in np.linspace(0, TAU, 32, endpoint=False)] for q, v in zip(k, np.maximum(rad, 1e-4))], lem); o.location = (x + px, py, c + pz); o.rotation_euler = (.2, ro * .3, ro)

    inlay(NICHE, outer, streets, threads)
    dim = lamp('hairline', (1, .68, .36), .62)
    for k, pts in enumerate(fine):
        q = soft([(x, -.004, z) for x, z in pts]); tube('hairline', q, .0021, dim, k=5); LINES[f'f{k}'] = [list(map(float, v)) for v in q]
    if M is not None:
        for o in set(bpy.data.objects) - old: o.matrix_basis = M @ o.matrix_basis
        for k in set(QUADS) - oldq: QUADS[k] = [list(M @ Vector(p)) for p in QUADS[k]]
        for n, _ in threads: LINES[n] = [list(M @ Vector(p)) for p in LINES[n]]

def soft(pts, r=.09, k=6):
    "a bent line with its corners rounded"
    p = [np.array(q, float) for q in pts]; o = [p[0]]
    for a, b, c in zip(p, p[1:], p[2:]):
        u, v = a - b, c - b; m = min(r, np.linalg.norm(u) / 2, np.linalg.norm(v) / 2); s, e = b + u / np.linalg.norm(u) * m, b + v / np.linalg.norm(v) * m
        o += [(1 - t) ** 2 * s + 2 * t * (1 - t) * b + t * t * e for t in np.linspace(0, 1, k)]
    return o + [p[-1]]

def SEG(P, x, z):
    a, b = P[:-1], P[1:]; d = b - a; t = np.clip(((x - a[:, 0]) * d[:, 0] + (z - a[:, 1]) * d[:, 1]) / (np.einsum('ij,ij->i', d, d) + 1e-9), 0, 1)
    return np.hypot(a[:, 0] + d[:, 0] * t - x, a[:, 1] + d[:, 1] * t - z).min()

def inlay(NICHE, outer, streets, threads):
    "fine gold let into the stone: a street plan, and the few bright threads that join one alcove to the next"
    P_ = np.array([q for _, pts in threads for q in soft(pts)]) if threads else np.zeros((1, 2)); wob = lambda x, z: .16 + .14 * math.sin(x * 2.1 + 1) * math.sin(z * 2.7 + x)
    clear = lambda x, z, g: min(np.hypot(P_[:, 0] - x, P_[:, 1] - z).min(), SEG(P_, x, z)) < wob(x, z) + .12 and not any(a - g < x < b + g and c - g < z < d + g for a, b, c, d in NICHE.values()) and z > .86
    fine, wide = lamp('fine', (1, .66, .34), .13), lamp('fine2', (1, .68, .36), .34)
    if streets:
        r = np.random.default_rng(streets['seed']); xs = [p[0] for p in outer]; zs = [p[1] for p in outer]; lo, hi = max(min(xs), -5.2), min(max(xs), 5.2); mz, Mz = .86, min(max(zs), 5.0)
        an = streets['angle']; ca, sa = math.cos(an), math.sin(an)
        for fam in range(2):
            dx, dz = (ca, sa) if fam == 0 else (-sa, ca); nx, nz = -dz, dx
            o = -7.0
            while o < 7:
                o += r.uniform(.10, .30) if fam else r.uniform(.12, .36)
                main = r.random() < .13
                t = -8.0
                while t < 8:
                    L = r.uniform(.5, 2.6) * (2 if main else 1); run = []
                    for q in np.arange(t, t + L, .02):
                        x, z = nx * o + dx * q, nz * o + dz * q + 2.6
                        if lo < x < hi and mz < z < Mz and clear(x, z, .035): run.append((x, -.0025, z))
                        else:
                            if len(run) > 5: tube('street', [run[0], run[-1]], .0032 if main else .0017, wide if main else fine, k=4)
                            run = []
                    if len(run) > 5: tube('street', [run[0], run[-1]], .0032 if main else .0017, wide if main else fine, k=4)
                    t += L + r.uniform(.05, .5) * (0 if main else 1)
    bright = lamp('thread', (1, .70, .38), 1.7)
    for n, pts in threads:
        p = soft([(x, -.006, z) for x, z in pts]); tube('thread', p, .0040, bright, k=6); LINES[n] = [list(map(float, q)) for q in p]
        for q in (pts[0], pts[-1]): loft('node', [[(q[0] + rr * math.cos(t), y, q[1] + rr * math.sin(t)) for t in np.linspace(0, TAU, 24, endpoint=False)] for rr, y in ((.020, 0), (.020, -.010), (.0001, -.012))], bright)

def facets(name, X, Y, Z, tris):
    "the same land in far fewer, larger faces: small ones where it is sharp"
    ny, nx = X.shape; i = np.arange(ny * nx).reshape(ny, nx); q = np.stack([i[:-1, :-1], i[:-1, 1:], i[1:, 1:], i[1:, :-1]], -1).reshape(-1, 4)
    me = bpy.data.meshes.new(name); me.from_pydata(np.stack([X, Y, Z], -1).reshape(-1, 3).tolist(), [], q.tolist()); o = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(o)
    m = o.modifiers.new('d', 'DECIMATE'); m.ratio = tris / (2 * len(q)); dg = bpy.context.evaluated_depsgraph_get(); e = bpy.data.meshes.new_from_object(o.evaluated_get(dg)); bpy.data.objects.remove(o)
    v = np.empty(len(e.vertices) * 3); e.vertices.foreach_get('co', v); ed = np.empty(len(e.edges) * 2, int); e.edges.foreach_get('vertices', ed)
    return v.reshape(-1, 3), ed.reshape(-1, 2), [tuple(p.vertices) for p in e.polygons]

def wires(name, V, E, w, lit, eye, power, lift=.004):
    "every edge as a thin gold line, its brightness from lit (0 to 1 at each corner), in eight steps"
    eye = np.array(eye, float); d = np.linalg.norm(V - eye, axis=1, keepdims=True); P = V + (eye - V) * lift
    a, b = P[E[:, 0]], P[E[:, 1]]; D = b - a; view = eye - (a + b) / 2; s_ = np.cross(D, view); s_ /= np.linalg.norm(s_, axis=1, keepdims=True) + 1e-9
    wa, wb = w * d[E[:, 0]], w * d[E[:, 1]]; L = (lit[E[:, 0]] + lit[E[:, 1]]) / 2; k = np.clip((L * 8).astype(int), 0, 7)
    for g in range(8):
        m = (k == g) & (L > .02)
        if not m.any(): continue
        q = np.stack([a[m] - s_[m] * wa[m], a[m] + s_[m] * wa[m], b[m] + s_[m] * wb[m], b[m] - s_[m] * wb[m]], 1).reshape(-1, 3)
        mesh(name, [tuple(p) for p in q], [tuple(range(i, i + 4)) for i in range(0, len(q), 4)], lamp(name + str(g), (1, .68, .34), power * (g + .5) / 8), smooth=False)

def skyline(name, X, Y, Z, eye, n=260):
    t = (Z - eye[2]) / np.hypot(X - eye[0], Y - eye[1]); i = t.argmax(0); j = np.linspace(0, X.shape[1] - 1, n).astype(int)
    LINES[name] = [[float(X[i[k], k]), float(Y[i[k], k]), float(Z[i[k], k])] for k in j]

GILT, VIEW = (.0, .8, -.08), (0, -7.3, 2.45)
def outside():
    shade = mesh('shade', [(-14, -9.5, -6), (14, -9.5, -6), (14, -9.5, 14), (-14, -9.5, 14)], [(0, 1, 2, 3)], steel, smooth=False)
    for k in ('camera', 'glossy', 'diffuse', 'transmission'): setattr(shade, 'visible_' + k, False)
    sun((-.9, -1, .33), (1, .74, .62), 2.0); v = np.linspace(-1, 1, 1500); yy = np.geomspace(300, 9000, 2400); Y, X = np.meshgrid(yy, v, indexing='ij'); X = X * (900 + Y * .9)
    Z = np.clip((Y - 900) / 3600, 0, 1) ** 1.2 * np.clip(ridges(X / 2900 + 2.6, Y / 2900 + 4.2, 13) - .20, 0, 1) * 1350 + peaks(X / 400, Y / 400, 55, 7) * 30 - 110
    grid('range', X, Y, Z, snowrock(X, Y, Z, -200, .97, steep=.56), .7); skyline('ridge', X, Y, Z, VIEW)
    k = max(1, X.shape[1] // 420); V, E, F = facets('wire', X[::k, ::k], Y[::k, ::k], Z[::k, ::k], 8500); u = V[:, 0] / V[:, 1]
    far = np.clip((V[:, 1] - V[:, 1].min()) / 900, 0, 1); lit = GILT[0] + GILT[1] * np.clip((u - GILT[2]) / .20, 0, 1) ** 1.2; wires('gilt', V, E, .00010 if SHAPE == 'tall' else .00019, np.clip(lit, 0, 1), VIEW, 1.5)

def hall(z=.80, w=8.3):
    disc('floor', [(-14, -14, 0), (14, -14, 0), (14, 4, 0), (-14, 4, 0)], stone)
    for x in (-3.4, 0, 3.4): spot((x, -3.4, 6.3), (x, 0, 2.6), SOFT, 120, .95, 1, .3)
    area((0, -6, 6), (0, 0, 2), (9, 1), (.75, .82, 1), 130)
def ledge(x, z, w):
    box('ledge', (x, -.06, z), (w, .16, .035), gold, bevel=.008); box('ledge light', (x, -.05, z - .025), (w - .1, .05, .008), glow)
wallstone = veined(rough_noise(mat('wallstone', (.02, .02, .022), .3, ior=1.6), .20, .42, 1.2), (.030, .029, .031), (.075, .062, .050), .20)
EDGE = [(-9, -.2), (9, -.2), (9, 7), (-9, 7)]


def lines():
    global VIEW, GILT
    N = dict(todo=(-3.90, -1.85, 1.02, 4.30), sky=(-1.67, 1.30, 2.42, 4.30), mood=(-1.67, .02, 1.02, 2.24), goals=(.20, 1.30, 1.02, 2.24), day=(1.48, 3.90, 2.42, 4.30), box=(1.48, 2.60, 1.02, 2.24), food=(2.78, 3.90, 1.02, 2.24)); VIEW = (-.35, -7.3, 2.45); GILT = (.20, .75, -.16)
    panel(N, EDGE, None, None, [('a', [(-1.85, 3.2), (-1.76, 3.2), (-1.76, 2.33), (1.39, 2.33), (1.39, 3.3), (1.48, 3.3)]), ('b', [(-.85, 2.24), (-.85, 2.33), (1.39, 2.33), (2.05, 2.33), (2.05, 2.24)]), ('c', [(-2.9, 1.02), (-2.9, .90), (.72, .90), (.72, 1.02)]),
        ('d', [(2.05, 2.33), (3.34, 2.33), (3.34, 2.24)]), ('e', [(2.69, 2.33), (2.69, .90), (.72, .90)])],
        # finer ones beside them, that part from the main line and run on
        [[(-1.79, 4.75), (-1.79, 2.30), (.11, 2.30), (.11, .84)], [(-1.73, 4.75), (-1.73, 2.36), (1.36, 2.36), (1.36, 4.75)], [(1.42, 4.75), (1.42, 2.36), (4.02, 2.36), (4.02, .84)], [(-5.4, .93), (-2.86, .93), (.11, .93)], [(.75, .87), (4.05, .87), (4.05, 2.5), (4.4, 2.85), (4.4, 4.75)], [(-5.4, 3.0), (-4.12, 3.0), (-4.02, 2.9), (-4.02, .87), (-2.94, .87)]])
    ledge(0, .80, 8.3); hall(); outside()
    return dict(eye=VIEW, look=(0, 0, 2.30), hfov=60, shift=(0, 0), exposure=dict(dusk=.9, night=.85, day=.35))

def phone():
    "the same stone, narrow: a window with the lamps on its sill, one long alcove whose middle the page stretches, and four small ones"
    global VIEW, GILT
    VIEW = (0, -6.5, 3.18); GILT = (.30, .55, -.16); a = -1.10; N = dict(sky=(a, 1.10, 3.36, 4.60), long=(a, 1.10, .80, 3.24), **{f'q{i}': (a + i * .5725, a + i * .5725 + .4825, .10, .68) for i in range(4)})
    panel(N, [(-7, -.6), (7, -.6), (7, 9), (-7, 9)], None, None, [('a', [(a, 3.9), (-1.16, 3.9), (-1.16, .39), (a, .39)]), ('b', [(1.10, 3.6), (1.16, 3.6), (1.16, .30), (1.10, .30)]), ('c', [(0, 3.36), (0, 3.24)])],
        [[(-1.185, 6), (-1.185, -.5)], [(1.185, 6), (1.185, -.5)], [(-1.13, 6), (-1.13, .74), (0, .74), (0, -.5)]])
    for i in range(5):
        x, e, r = -.10 + i * .27, (.02, .16, .55, 1.6, 4.2)[i], .076
        th = np.linspace(-math.pi / 2, math.pi / 2, 32); loft('orb', [oval(max(r * math.cos(t), 1e-4), max(r * math.cos(t), 1e-4), 40, at=(x, .12), z=3.36 + .235 + r * math.sin(t)) for t in th], mat(f'orb{i}', (.10 + .1 * i, .085 + .075 * i, .07 + .05 * i), .22, 0, .7, emit=(1, .66, .32), power=e))
        loft('cup', [oval(q, q, 32, at=(x, .12), z=3.36 + zz) for q, zz in ((.045, .0), (.045, .007), (.013, .018), (.013, .13), (.041, .168), (.044, .171))], gold, caps=True)
        quad(f'orb{i}', (x - .13, .04, 3.69), (x + .13, .04, 3.69), (x + .13, .04, 3.37), (x - .13, .04, 3.37))
    hall(); outside()
    return dict(eye=VIEW, look=(0, 0, 3.18), hfov=math.degrees(2 * math.atan(1.2 / 6.5)), shift=(0, (2.38 - 3.18) / 2.4), exposure=dict(dusk=.9, night=.85, day=.35), tall={})

rest = 'SIZES' + rest.split('SIZES', 1)[1]
rest = rest.replace('\nmain()\n', '\n').replace('tall=(1200, 1200)', 'tall=(1170, 2321)')
exec(rest)
if os.environ.get('BORDER'):
    S.render.use_border = True; S.render.border_min_x, S.render.border_max_x, S.render.border_min_y, S.render.border_max_y = map(float, os.environ['BORDER'].split(','))
main()
cam = S.camera
from bpy_extras.object_utils import world_to_camera_view as wv
from mathutils import Vector
json.dump({k: [[round(p.x, 5), round(1 - p.y, 5)] for p in (wv(S, cam, Vector(q)) for q in v)] for k, v in QUADS.items()}, open(f'{OUT}/{SCENE}.quads.json', 'w'))
json.dump({k: [[round(p.x, 5), round(1 - p.y, 5)] for p in (wv(S, cam, Vector(q)) for q in v)] for k, v in LINES.items()}, open(f'{OUT}/{SCENE}.lines.json', 'w'))
print('done', SCENE)
