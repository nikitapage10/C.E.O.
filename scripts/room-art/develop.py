"""
Develops a render (kit.render) into the page's picture: exposure, a little bloom and the AgX curve, as the Spire's are.

  python develop.py <render dir> <place>-<pass>-<shape> <web dir> [quality]

Writes <name>.webp. For the `base` pass also <place>-<shape>.bin, how far off each point of a coarse grid is (16-bit floats,
rows from the top), and the camera, in views.json. The `light` pass comes out grey: the page gives it its colour.
The `sky` pass is a mask: where the page draws the sky itself.
"""
import json, os, sys
import numpy as np
import OpenEXR
from PIL import Image

DIR, NAME, WEB = sys.argv[1:4]
Q = int(sys.argv[4]) if len(sys.argv) > 4 else 88
PLACE, PASS, SHAPE = NAME.split("-")
GRID = dict(wide=(192, 108), tall=(100, 150))[SHAPE]
cam = json.load(open(f"{DIR}/{NAME}.cam.json"))
ch = {}
for part in OpenEXR.File(f"{DIR}/{NAME}.exr", separate_channels=True).parts:
    ch.update({k: c.pixels for k, c in part.channels.items()})
pick = lambda end: next(v for k, v in ch.items() if k.endswith(end))
rgb = np.dstack([pick(f"Combined.{c}") for c in "RGB"]).astype(np.float32)
z = np.asarray(next(v for k, v in ch.items() if ".Depth." in k or k.endswith(".Z") or ".Z." in k), np.float32)
H, W, _ = rgb.shape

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


x = rgb * 2.0 ** cam["exposure"]
q = small(np.minimum(x, 14), W // 4, H // 4)
hot = q * np.clip((q.max(2, keepdims=True) - 0.75) / 1.5, 0, 1)
s = W / 2560
x = x + big(blur(hot, 3 * s + 0.4), W, H) * 0.10 + big(blur(hot, 14 * s), W, H) * 0.075 + big(blur(hot, 55 * s), W, H) * 0.05
os.makedirs(WEB, exist_ok=True)
if PASS == "sky":
    im = np.clip(rgb, 0, 1)
elif PASS == "light":
    g = np.clip(x @ np.array([0.2126, 0.7152, 0.0722]), 0, None)
    im = np.repeat((g / (1 + g))[..., None] ** (1 / 2.2), 3, 2)
else:
    im = agx(x.astype(np.float64))
if PASS == "sky":
    # Flat tones pack small, kept exact so no edge smears.
    im = np.round(im * 24) / 24
else:
    im = im + (np.random.default_rng(1).random(im.shape[:2])[..., None] - 0.5) / 255 * 1.6
to = f"{WEB}/{NAME}.webp"
Image.fromarray((np.clip(im, 0, 1) * 255 + 0.5).astype(np.uint8)).save(to, **(dict(lossless=True) if PASS == "sky" else dict(quality=Q)), method=6)
if PASS == "base":
    gw, gh = GRID
    # A smooth relief, not an outline: thin things keep with what is behind them, so nothing tears when the camera drifts.
    ys, xs = (np.clip(((np.arange(n * 4) + 0.5) / 4 - 0.5) / (n - 1) * (m - 1), 0, m - 1).round().astype(int) for n, m in ((gh, H), (gw, W)))
    cell = np.median(np.minimum(z[np.ix_(ys, xs)], 400).reshape(gh, 4, gw, 4).transpose(0, 2, 1, 3).reshape(gh, gw, 16), axis=2)
    pad = np.pad(1 / cell, 3, "edge")
    med = np.median(np.lib.stride_tricks.sliding_window_view(pad, (7, 7)).reshape(gh, gw, 49), axis=2)
    (1 / np.maximum(blur(med[..., None].astype(np.float32), 1.1)[..., 0], 1e-3)).astype("<f2").tofile(f"{WEB}/{PLACE}-{SHAPE}.bin")
    p = f"{WEB}/views.json"
    views = json.load(open(p)) if os.path.exists(p) else {}
    views[f"{PLACE}-{SHAPE}"] = {**{k: np.round(cam[k], 5).tolist() for k in ("eye", "right", "up", "back", "tan")}, "shift": cam["shift"], "size": cam["size"], "grid": GRID}
    json.dump(views, open(p, "w"), indent=1)
print(to, os.path.getsize(to) // 1024, "KB")
