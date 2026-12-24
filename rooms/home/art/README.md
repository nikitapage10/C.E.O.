# Home's pictures

On a computer Home is a wall (#1360): dark stone with lit alcoves, a window on the mountains, and gold threads between
them. Finished pictures, rendered in Blender, carry the look; the page lays live text on them and adds only the weather,
the nanites and what glows, so an old laptop shows the same quality as a fast PC. It borrows the Spire's modelling kit
(`rooms/spire/art/`: read its README first, for the tools and the sky files).

| File | What it does |
|---|---|
| `wall.py` | the wall, the mountains and the parcel, by day, at dusk and at night |
| `slices.py` | cuts the phone's tall picture into the window, the stretching middle and the foot |
| `place.py` | writes `web/wall/place.json`: where each alcove, bar, lamp and thread stands, in stage pixels (1728 x 972), and `phone.json` (780 x 1547) |

About 10 minutes a mood on four cores; render one at a time, or memory runs out. In the Spire's work folder:

```sh
A=<repo>/rooms/home/art; S=<repo>/rooms/spire/art; P=<repo>/apps/world/public/desk/home; export SPIRE_SKY=$PWD/sky
v/bin/python $A/wall.py lines dusk wide out 1 48 && v/bin/python $S/develop.py out lines dusk wide out 92
cp out/lines-dusk-wide.webp $P/wall-dusk.webp
# the parcel is its own small picture, shown only when one waits
mkdir -p box && BOXED=1 BORDER=.66,.82,.20,.50 v/bin/python $A/wall.py lines dusk wide box 1 40 && v/bin/python $S/develop.py box lines dusk wide box 92
python3 $A/place.py out/lines.quads.json out/lines.lines.json box/lines.quads.json <repo>/rooms/home/web/wall/place.json
```

`parcel-<mood>.webp` is that second picture cut to left 66%, top 50%, width 16%, height 30%, its edge faded over about 14
pixels so no seam shows. After changing any picture, raise `V` in `web/wall/Wall.tsx`.

The phone has its own narrow scene, `phone`, whose long alcove grows with the day:

```sh
v/bin/python $A/wall.py phone dusk tall out 1 48 && v/bin/python $S/develop.py out phone dusk tall out 92
v/bin/python $A/slices.py out/phone-dusk-tall.webp dusk $P
python3 $A/place.py out/phone.quads.json out/phone.lines.json <repo>/rooms/home/web/wall/phone.json
```
