# Pictures of rooms

Some rooms are real places: a finished picture, rendered once, with only the live things drawn over it
(`packages/engine/src/web/plate.ts`). The picture looks the same on every machine and costs it one texture. These scripts
model the places in code and render them in Blender's Cycles; there is no .blend file and nothing is downloaded.

| File | What it is |
| --- | --- |
| `kit.py` | Materials, shapes, lights, the sky and `render()`, shared by every place |
| `exchange.py` | The Exchange's trading floor, and `exchange-screens.json`: where each screen on its desks is |
| `green.py` | The Green's stadium |
| `develop.py` | Turns a render into the page's files |

## Rendering

```sh
python3 -m venv v && v/bin/pip install bpy numpy pillow openexr   # Blender as a Python module, about 400 MB
v/bin/python scripts/room-art/green.py wide base out 0.4 16        # a quick look: 0.4 of the size, 16 samples
v/bin/python scripts/room-art/green.py wide base out 1 48          # the real one: 15 to 40 minutes on four cores
v/bin/python scripts/room-art/develop.py out green-base-wide apps/world/public/desk/places
```

Every place has two views, `wide` (a computer) and `tall` (a phone), and these passes:

- `base`: the place, lit. `develop.py` also writes how far off everything is (`<place>-<shape>.bin`) and the camera (`views.json`).
- `sky`: a mask, white where the sky shows, green on far hills (or a city: the greener, the paler and farther), blue on live screens. The page draws the sky there itself, so it can follow the
  hour and the weather (`plateAir.ts`).
- `light` (the Exchange): only what the live chart lights, in white. The page tints it with the day.

Render every pass of a view again when its camera or anything in it moves, then raise `PICTURES` in the room's scene
module so nobody keeps an old picture. Coordinates are metres, z up, the camera looking along +y.
