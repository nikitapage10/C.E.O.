"""Writes the page's places from the scene's own corners and lines, in stage pixels.
python place.py <scene>.quads.json <scene>.lines.json [the parcel's quads.json] <out.json>"""
import json, sys

quads, lines, out = (json.load(open(sys.argv[1])), json.load(open(sys.argv[2])), sys.argv[-1])
if len(sys.argv) > 4:
    quads["label"] = json.load(open(sys.argv[3]))["label"]
phone = "long" in quads
W, H, left, right = (780, 1547, 0, 1) if phone else (1728, 972, .29, .66)  # the ridge is cut to the window
at = lambda p: [round(p[0] * W, 1), round(p[1] * H, 1)]
place = {"quads": {k: [at(p) for p in v] for k, v in quads.items()}, "lines": {k: [at(p) for p in v if k != "ridge" or left < p[0] < right] for k, v in lines.items()}}
place["lines"]["ridge"].sort()
json.dump(place, open(out, "w"), separators=(",", ":"))
