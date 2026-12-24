"""
Where each floor's picture shows open air: <scene>-<shape>-air.webp, white where the sky or the sea of cloud is seen
through the glass, dark where a frame, a lamp or furniture stands in front. The page's weather (web/weather.ts) needs it.

    python3 glass.py <repo>/apps/world/public/desk/spire

A ray that meets the outer glass before the floor or the ceiling (WALLS, the same shells as scenes.py) is open air if
its colour is the sky's own for that direction in all three moods at once: nothing in a room is.
"""
import json
import sys
from multiprocessing import Pool

import numpy as np
from PIL import Image

WEB = sys.argv[1]
PI = np.pi
WALLS = dict(boardroom=(15.0, 0.55, PI / 6 - 0.1, 1), ideas=(6.4, 0.24, PI / 6 + PI + 0.62, 0), show=(6.6, 0.24, PI / 6 + PI, 0), invoices=(7.0, 0.24, PI / 6 + PI, 0), costs=(7.4, 0.24, PI / 6 + PI - 0.75, 0))
views = json.load(open(f"{WEB}/views.json"))


def rays(v, k=1):
    W, H = (n // k for n in v["size"])
    x = (2 * (np.arange(W) + 0.5) / W - 1 + 2 * v["shift"][0]) * v["tan"]
    y = ((1 - 2 * (np.arange(H) + 0.5) / H) * H / W + 2 * v["shift"][1]) * v["tan"]
    d = x[None, :, None] * np.array(v["right"]) + y[:, None, None] * np.array(v["up"]) - np.array(v["back"])
    return (d / np.linalg.norm(d, axis=2, keepdims=True)).astype(np.float32)


def reaches(scene, eye, d):
    """Whether each ray gets to the glass above the sill before it meets the floor or the ceiling."""
    high, twist, turn, dome = WALLS[scene]
    done = np.zeros(d.shape[:2], bool)
    hit = np.zeros(d.shape[:2], bool)
    for t in np.arange(3.0, 40, 0.1, dtype=np.float32):
        x, y, z = (eye[i] + d[..., i] * t for i in range(3))
        s = np.clip(z / high, 0, 1.1)
        if dome:
            s = np.clip((np.sqrt(1 + 0.4 * np.maximum(z, 0) / high) - 1) / 0.2, 0, 1)
        r = 17 * (1 - (0.93 * s ** 2.3 if dome else 0)) * (1 + 0.085 * np.cos(3 * (np.arctan2(y, x) - twist * s - turn)))
        out = ~done & (np.hypot(x, y) >= r)
        hit |= out & (z > 0.09) & ((z < high - 0.05) | bool(dome))
        done |= out | (z < 0) | (~np.bool_(dome) & (z > high))
    return hit


def clear_of(name, v, d):
    """The points the coarse relief already puts on the glass, with nothing near them: these show what the sky looks like."""
    gw, gh = v["grid"]
    far = np.fromfile(f"{WEB}/{name}.bin", "<f2").reshape(gh, gw).astype(np.float32)
    far = np.asarray(Image.fromarray(far).resize(v["size"], Image.BILINEAR))
    p = np.array(v["eye"], np.float32) + d * (far / -(d @ np.array(v["back"], np.float32)))[..., None]
    high, twist, turn, dome = WALLS[name.split("-")[0]]
    s = np.clip(p[..., 2] / high, 0, 1) if not dome else np.clip((np.sqrt(1 + 0.4 * np.maximum(p[..., 2], 0) / high) - 1) / 0.2, 0, 1)
    r = 17 * (1 - (0.93 * s ** 2.3 if dome else 0)) * (1 + 0.085 * np.cos(3 * (np.arctan2(p[..., 1], p[..., 0]) - twist * s - turn)))
    return (r - np.hypot(p[..., 0], p[..., 1]) < 0.35) & (p[..., 2] > 0.2)


def filled(t):
    """Gaps in the table take the nearest direction that has a colour: along the horizon first, then up or down."""
    for axis in (1, 0):
        n = t.shape[axis]
        t = np.moveaxis(t, axis, 0)
        for row in range(t.shape[1]):
            have = np.flatnonzero(~np.isnan(t[:, row, 0]))
            if len(have):
                t[:, row] = np.stack([np.interp(np.arange(n), have, t[have, row, c]) for c in range(3)], 1)
        t = np.moveaxis(t, 0, axis)
    return t


def air_of(name):
    scene, shape = name.split("-")
    v = views[name]
    d = rays(v)
    # The walls are smooth, so a quarter of the size is plenty for them.
    rough = Image.fromarray((reaches(scene, v["eye"], rays(v, 4)) * 255).astype(np.uint8))
    edge = np.asarray(rough.resize(v["size"], Image.BICUBIC)).astype(np.float32) / 255
    ok = edge > 0.05
    clear = clear_of(name, v, d) & ok
    air = np.ones(d.shape[:2])
    el, az = d[..., 2], np.arctan2(d[..., 0], d[..., 1])
    for mood in ("day", "dusk", "night"):
        im = np.asarray(Image.open(f"{WEB}/{scene}-{mood}-{shape}.webp").convert("RGB").resize(v["size"], Image.BILINEAR)).astype(np.float32) / 255
        # The sky's own colour by direction: the middle one of each small patch of directions, taken from all windows.
        eb, ab = np.clip(((el + 0.3) / 0.012).astype(int), 0, 120), np.clip(((az + 2) / 0.08).astype(int), 0, 49)
        want = np.zeros_like(im)
        key = eb * 50 + ab
        flat, order = key[clear], np.argsort(key[clear], kind="stable")
        px, cut = im[clear][order], np.flatnonzero(np.diff(flat[order])) + 1
        table = np.full((121 * 50, 3), np.nan, np.float32)
        for g, k in zip(np.split(px, cut), flat[order][np.r_[0, cut]]):
            if len(g) > 400:
                table[k] = np.percentile(g, 62, axis=0)
        table = table.reshape(121, 50, 3)
        # A patch much darker than the rest of its row is part of the frame.
        lit = table.sum(2)
        with np.errstate(invalid="ignore"):
            table[lit < 0.6 * np.nanmedian(np.where(np.isnan(lit).all(1, keepdims=True), 0, lit), axis=1, keepdims=True)] = np.nan
        table = filled(table).reshape(-1, 3)
        want[ok] = table[key[ok]]
        # Cloud is lumpy, so low down it may be a good deal lighter or darker than its patch.
        lum, wl = im @ (0.3, 0.55, 0.15), want @ (0.3, 0.55, 0.15)
        slack = np.interp(el, (0.02, 0.09), (0.45, 0.16))
        # The boardroom's glass is seen at a slant high up and dims toward the big blade; its frames are plain black.
        slack = np.where(bool(WALLS[scene][3]) & (el > 0.09), 0.62, slack)
        low = np.clip((lum / np.maximum(wl, 0.01) - (1 - slack) + 0.35) / 0.35, 0, 1)
        high = np.clip((1 + slack * 1.4 + 0.3 - lum / np.maximum(wl, 0.01)) / 0.3, 0, 1)
        # Only by day is something brighter than the sky surely not a star.
        air = np.minimum(air, low * (high if mood == "day" else 1))
    air = np.clip((air - 0.45) / 0.4, 0, 1) * np.clip(edge * 2 - 0.5, 0, 1)
    Image.fromarray((air * 255 + 0.5).astype(np.uint8)).save(f"{WEB}/{name}-air.webp", quality=70, method=6)
    print(name, round(float(air.mean()), 3), flush=True)


if __name__ == "__main__":
    with Pool(3) as pool:
        pool.map(air_of, [n for n in views if not n.startswith("tower")], 1)
