# The Spire's pictures

The Spire's page shows finished pictures (#1374): the tower above the clouds and its five floors, modelled in code and
rendered in Blender. The page adds only what is alive in them, so an old laptop shows the same quality as a fast PC.

| File | What it does |
|---|---|
| `sky.c` | the sky and the sea of cloud, by day, at dusk and at night: as light for the rooms, and as the clouds round the tower |
| `scenes.py` | the tower, boardroom, ideas studio, screening room, invoice gallery and the pool |
| `develop.py` | turns a render into the page's `.webp`, and writes how far off everything is (`.bin`) and the cameras (`views.json`) |
| `glass.py` | finds where each floor's picture shows open air (`-air.webp`), so the page can put weather outside the windows (`web/weather.ts`) |

To render one again (about 6 minutes a picture on four cores, no graphics card needed):

```sh
mkdir -p /tmp/spire-art/{sky,out} && cd /tmp/spire-art
python3 -m venv v && v/bin/pip install bpy numpy pillow openexr
A=<repo>/rooms/spire/art
gcc -O3 -march=native -ffast-math -fopenmp $A/sky.c -o march -lm
for m in dusk night day; do ./march pano $m 8192 sky/$m.pfm; done
v/bin/python $A/scenes.py boardroom dusk wide out 1 72
v/bin/python $A/develop.py out boardroom dusk wide <repo>/apps/world/public/desk/spire
```

Moods are `dusk`, `night` and `day`; shapes are `wide` (computers) and `tall` (phones). The `.bin` files come from the
dusk render only, so do that one first. After changing any picture, raise `V` in `web/stage.ts`, and in the address in
`web/spire.css`, so browsers fetch it again. If a wall, screen or stop moves, `web/places.ts` and `web/live.ts` hold the
same numbers. After rendering a floor again in all three moods, run `python3 $A/glass.py <repo>/apps/world/public/desk/spire`
(about 10 seconds; needs only numpy and pillow).
