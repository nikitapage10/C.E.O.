"""When and where each photo in the Photos library on this Mac was taken (Frontier's "Your photo library", #1381).

    osxphotos run scripts/photo-dates.py ~/Desktop/photo-dates.csv

Reads the library's index only, through osxphotos, which works on a copy of it: no picture is opened or downloaded, and
nothing in the library is changed. Writes one line a photo, "date,latitude,longitude", to a file only he can read. He
picks that file in Frontier, which sorts it in the browser; it is never uploaded. Photos with no place, hidden ones,
screenshots, the trash and other people's shared albums are left out. Prints counts alone.
"""

import os
import sys

import osxphotos


def main(out: str) -> None:
    photos = osxphotos.PhotosDB().photos(images=True, movies=True)
    kept = []
    for p in photos:
        lat, lng = p.location or (None, None)
        if lat is None or lng is None or p.hidden or p.intrash or p.shared or p.screenshot:
            continue
        kept.append((p.date, lat, lng))
    kept.sort(key=lambda x: x[0])
    with os.fdopen(os.open(out, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), "w") as f:
        for date, lat, lng in kept:
            f.write(f"{date.isoformat(timespec='seconds')},{lat:.5f},{lng:.5f}\n")
    years = sorted({d.year for d, _, _ in kept})
    print(f"{len(photos)} in the library, {len(kept)} with a date and a place, {years[0] if years else '-'} to {years[-1] if years else '-'}")


main(os.path.expanduser(sys.argv[1] if len(sys.argv) > 1 else "~/Desktop/photo-dates.csv"))
