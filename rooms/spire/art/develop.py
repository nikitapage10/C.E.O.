"""
Develops a render (scenes.py) into the page's picture: the light's own falloff, a little bloom, and the outside's clouds.

  python develop.py <render dir> <scene> <mood> <shape> <web dir> [quality]

Writes <scene>-<mood>-<shape>.webp, and once for each shape <scene>-<shape>.bin: how far off each point of a
coarse grid is, as 16-bit floats, rows from the top, with the camera beside it in views.json.
"""
import json, os, subprocess, sys
import numpy as np
import OpenEXR
from PIL import Image

DIR, SCENE, MOOD, SHAPE, WEB = sys.argv[1:6]
Q = int(sys.argv[6]) if len(sys.argv) > 6 else 90
GRID = dict(wide=(192, 108), tall=(120, 120))[SHAPE]
name = f"{DIR}/{SCENE}-{MOOD}-{SHAPE}"
cam = json.load(open(name + ".cam.json"))


def read(p):
    ch = {}
    for part in OpenEXR.File(p, separate_channels=True).parts:
        ch.update({k: c.pixels for k, c in part.channels.items()})
    pick = lambda end: next(v for k, v in ch.items() if k.endswith(end))
    comb = "Combined"
    rgb = np.dstack([pick(f"{comb}.{c}") for c in "RGB"]).astype(np.float32)
    z = next(v for k, v in ch.items() if ".Depth." in k or k.endswith(".Z") or ".Z." in k)
    a = pick(f"{comb}.A")
    return rgb, np.asarray(a, np.float32), np.asarray(z, np.float32)


def small(x, w, h):
    return np.dstack([np.asarray(Image.fromarray(x[..., i]).resize((w, h), Image.BOX)) for i in range(x.shape[2])])


def big(x, w, h):
    return np.dstack([np.asarray(Image.fromarray(x[..., i]).resize((w, h), Image.BICUBIC)) for i in range(x.shape[2])])


def blur(x, s):
    r = int(s * 3); k = np.exp(-0.5 * (np.arange(-r, r + 1) / s) ** 2); k /= k.sum()
    for ax in (0, 1):
        p = np.pad(x, [(r, r) if i == ax else (0, 0) for i in range(3)], "edge")
        x = np.apply_along_axis(lambda v: np.convolve(v, k, "valid"), ax, p)
    return x.astype(np.float32)


def agx(x):
    """The AgX curve (Troy Sobotka's, in Benjamin Wrensch's fit), a touch more contrast and colour than its base look."""
    a = np.array([[0.842479062253094, 0.0784335999999992, 0.0792237451477643], [0.0423282422610123, 0.878468636469772, 0.0791661274605434], [0.0423756549057051, 0.0784336, 0.879142973793104]])
    b = np.array([[1.19687900512017, -0.0980208811401368, -0.0990297440797205], [-0.0528968517574562, 1.15190312990417, -0.0989611768448433], [-0.0529716355144438, -0.0980434501171241, 1.15107367264116]])
    x = np.maximum(x @ a.T, 1e-10)
    x = np.clip((np.log2(x) + 12.47393) / (4.026069 + 12.47393), 0, 1)
    x = 15.5 * x**6 - 40.14 * x**5 + 31.96 * x**4 - 6.868 * x**3 + 0.4298 * x**2 + 0.1191 * x - 0.00232
    x = np.maximum(x, 0)
    l = (x * (0.2126, 0.7152, 0.0722)).sum(-1, keepdims=True)
    x = np.maximum(x, 0) ** 1.32
    x = l**1.32 + 1.30 * (x - l**1.32)
    return np.clip(np.maximum(x @ b.T, 0), 0, 1)


rgb, alpha, z = read(name + ".exr")
H, W, _ = rgb.shape
ray = None
if SCENE == "tower":
    # The pass gives the distance along the camera's axis; the clouds are marched along each ray.
    sx, sy = cam["shift"]
    x = ((np.arange(W) + 0.5) / W * 2 - 1 + 2 * sx) * cam["tan"]
    y = (1 - (np.arange(H) + 0.5) / H * 2) * cam["tan"] * H / W + 2 * sy * cam["tan"]
    far = np.where(z > 1e8, 1e9, z * np.sqrt(1 + x[None] ** 2 + y[:, None] ** 2)).astype(np.float32)
    far.tofile("/tmp/depth.bin")
    R, U, B = (np.array(cam[k]) for k in ("right", "up", "back"))
    f = -B + R * 2 * sx * cam["tan"] + U * 2 * sy * cam["tan"]
    np.savetxt("/tmp/cam.txt", np.concatenate([cam["eye"], R * cam["tan"], U * cam["tan"] * H / W, f])[None])
    subprocess.run([os.environ.get("SPIRE_MARCH", "/tmp/spire-art/march"), "cam", MOOD, str(W), str(H), "/tmp/cam.txt", "/tmp/depth.bin", "/tmp/cloud.bin"], check=True)
    c = np.fromfile("/tmp/cloud.bin", np.float32).reshape(H, W, 4)
    # At the tower's soft edge the sky behind is what the open rays beside it saw.
    hole = alpha < 0.999
    sky = c[..., :3].copy()
    w = (z > 1e8).astype(np.float32)[..., None]
    fill = blur(small(sky * w, W // 4, H // 4), 2.0) / np.maximum(blur(small(w, W // 4, H // 4), 2.0), 1e-4)
    fill = big(fill.astype(np.float32), W, H)
    bg = np.where(w > 0, sky, fill)
    solid = w[..., 0] < 0.5
    front = np.where(solid[..., None], c[..., :3] + rgb * c[..., 3:4], rgb)
    rgb = np.where(solid[..., None], front + bg * (1 - alpha[..., None]), rgb + bg * (1 - alpha[..., None]))
x = rgb * 2.0 ** cam["exposure"]
# Bloom: what is bright spills a little, near and far.
q = small(np.minimum(x, 14), W // 4, H // 4)
hot = q * np.clip((q.max(2, keepdims=True) - 0.75) / 1.5, 0, 1)
s = W / 2560
x = x + big(blur(hot, 3 * s + 0.4), W, H) * 0.10 + big(blur(hot, 14 * s), W, H) * 0.075 + big(blur(hot, 55 * s), W, H) * 0.05
yy, xx = np.mgrid[0:H, 0:W]
v = ((xx / W - 0.45) / 0.9) ** 2 + ((yy / H - 0.5) / 0.95) ** 2
x = x * (1 - 0.42 * np.clip(v, 0, 1))[..., None]
im = agx(x.astype(np.float64))
im = im + (np.random.default_rng(1).random(im.shape[:2])[..., None] - 0.5) / 255 * 1.6
out = Image.fromarray((np.clip(im, 0, 1) * 255 + 0.5).astype(np.uint8))
os.makedirs(WEB, exist_ok=True)
to = f"{WEB}/{SCENE}-{MOOD}-{SHAPE}"
out.save(to + ".webp", quality=Q, method=6)
if MOOD == "dusk" or not os.path.exists(f"{WEB}/{SCENE}-{SHAPE}.bin"):
    gw, gh = GRID
    # A smooth relief, not an outline: thin things keep with what is behind them, and the sky with the glass before it,
    # so nothing tears or wobbles when the camera drifts.
    from PIL import ImageFilter
    ys, xs = (np.clip(((np.arange(n * 4) + 0.5) / 4 - 0.5) / (n - 1) * (m - 1), 0, m - 1).round().astype(int) for n, m in ((gh, H), (gw, W)))
    zz = z[np.ix_(ys, xs)]
    if SCENE == "tower":
        near = np.full((gh, gw), 950.0)
    else:
        zz = np.where(zz > 60, np.nan, zz)
        cell = np.nanmedian(zz.reshape(gh, 4, gw, 4).transpose(0, 2, 1, 3).reshape(gh, gw, 16), axis=2)
        # The glass is a wall of its own: where nothing stands, the depth of the shell round about.
        hole = np.isnan(cell)
        fill, w = np.where(hole, 0, 1 / np.where(hole, 1, cell)), (~hole).astype(np.float64)
        for r in (2, 5, 12, 30, 80):
            a, b = blur(fill[..., None].astype(np.float32), r)[..., 0], blur(w[..., None].astype(np.float32), r)[..., 0]
            ok = hole & (b > 0.02)
            fill, w = np.where(ok, a / np.maximum(b, 1e-6), fill), np.where(ok, 1, w)
            hole &= ~ok
        img = Image.fromarray(fill.astype(np.float32))
        pad = np.pad(fill, 3, "edge")
        med = np.median(np.lib.stride_tricks.sliding_window_view(pad, (7, 7)).reshape(gh, gw, 49), axis=2)
        near = 1 / np.maximum(blur(med[..., None].astype(np.float32), 1.1)[..., 0], 1e-3)
    near.astype("<f2").tofile(f"{WEB}/{SCENE}-{SHAPE}.bin")
    p = f"{WEB}/views.json"
    all_ = json.load(open(p)) if os.path.exists(p) else {}
    all_[f"{SCENE}-{SHAPE}"] = dict(eye=cam["eye"], right=np.round(cam["right"], 5).tolist(), up=np.round(cam["up"], 5).tolist(), back=np.round(cam["back"], 5).tolist(), tan=round(cam["tan"], 5), shift=cam["shift"], size=cam["size"], grid=GRID)
    json.dump(all_, open(p, "w"), indent=1)
print(to, os.path.getsize(to + ".webp") // 1024, "KB")
