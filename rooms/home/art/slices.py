"""Cuts the phone's tall picture into the three pieces the page uses (`PHONE` in web/wall/place.ts).
python slices.py <phone-<mood>-tall.webp> <mood> <web dir>"""
import sys
from PIL import Image

src, mood, web = sys.argv[1:]
p = Image.open(src).convert("RGB")
k = p.width / 780
for name, a, b in (("top", 0, 560), ("mid", 560, 1200), ("foot", 1200, 1547)):
    c = p.crop((0, round(a * k), p.width, min(p.height, round(b * k))))
    if name == "mid":  # it is stretched anyway
        c = c.resize((c.width, c.height // 2), Image.LANCZOS)
    c.save(f"{web}/phone-{name}-{mood}.webp", quality=88, method=6)
