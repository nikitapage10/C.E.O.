import { kmBetween, type Memory } from "./places.ts";

/**
 * Photos on his moments (#1381): shrunk here, kept in the private store (api/_frontier/photos.ts). A phone's photo says when
 * and where it was taken, so a handful of them can find their own places on the map. That is read here in the browser and
 * only the day and the point are kept, on the moment.
 */

const PATH = "/api/frontier-photos";
export const photoUrl = (id: string, small = false): string => `${PATH}?id=${id}${small ? "&v=small" : ""}`;
const post = (body: unknown) => fetch(PATH, { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
export const dropPhoto = (id: string): void => void post({ action: "remove", id }).catch(() => {});

export async function sendPhoto(file: File): Promise<string | null> {
  try {
    const { shrinkPhoto } = await import("@ceo/engine/web/shrinkPhoto.ts");
    const res = await post({ action: "add", image: await shrinkPhoto(file) });
    const id = res.ok ? ((await res.json()) as { id?: unknown }).id : null;
    return typeof id === "string" ? id : null;
  } catch {
    return null;
  }
}

export interface Taken {
  d?: string;
  /** The hour, on the clocks where it was taken. */
  a?: number;
  lat?: number;
  lng?: number;
}
/** When and where a JPEG says it was taken (EXIF). Empty for anything else. */
export function readTaken(buf: ArrayBuffer): Taken {
  const v = new DataView(buf);
  try {
    if (v.getUint16(0) !== 0xffd8) return {};
    let at = 2;
    while (v.getUint16(at) !== 0xffe1 || v.getUint32(at + 4) !== 0x45786966) {
      if (v.getUint8(at) !== 0xff || v.getUint16(at) === 0xffda) return {};
      at += 2 + v.getUint16(at + 2);
    }
    const t = at + 10, le = v.getUint16(t) === 0x4949;
    const u16 = (o: number) => v.getUint16(t + o, le), u32 = (o: number) => v.getUint32(t + o, le);
    const tags = (dir: number) => new Map(Array.from({ length: u16(dir) }, (_, i) => [u16(dir + 2 + i * 12), dir + 2 + i * 12] as const));
    const text = (e: number) => {
      const n = u32(e + 4), from = n > 4 ? u32(e + 8) : e + 8;
      return Array.from({ length: Math.min(n, 40) }, (_, i) => String.fromCharCode(v.getUint8(t + from + i))).join("");
    };
    const degrees = (e: number) => [0, 1, 2].reduce((s, i) => s + u32(u32(e + 8) + i * 8) / (u32(u32(e + 8) + i * 8 + 4) || 1) / 60 ** i, 0);
    const main = tags(u32(4)), out: Taken = {};
    const more = main.get(0x8769), when = more === undefined ? undefined : tags(u32(more + 8)).get(0x9003);
    const m = when === undefined ? null : /^(\d{4}):(\d\d):(\d\d) (\d\d):(\d\d)/.exec(text(when));
    if (m) Object.assign(out, { d: `${m[1]}-${m[2]}-${m[3]}`, a: Number(m[4]) + Number(m[5]) / 60 });
    const gps = main.get(0x8825);
    if (gps !== undefined) {
      const g = tags(u32(gps + 8)), la = g.get(2), ln = g.get(4), ns = g.get(1), ew = g.get(3);
      if (la !== undefined && ln !== undefined) {
        const lat = degrees(la) * (ns !== undefined && text(ns)[0] === "S" ? -1 : 1), lng = degrees(ln) * (ew !== undefined && text(ew)[0] === "W" ? -1 : 1);
        if (Number.isFinite(lat) && Number.isFinite(lng) && (lat || lng) && Math.abs(lat) <= 85 && Math.abs(lng) <= 180) Object.assign(out, { lat, lng });
      }
    }
    return out;
  } catch {
    return {};
  }
}

export interface Pile {
  /** The moment these photos belong to, or null for one that isn't there yet. */
  moment: Memory | null;
  d: string;
  lat: number;
  lng: number;
  a?: number;
  photos: number[];
}
/**
 * Which moment each photo belongs to: one on its day within a kilometre, else the nearest of its trip's that day, else a
 * new one where it was taken. A photo that says nothing goes with the first of `near`, or to `at`.
 */
export function pilesOf(taken: readonly Taken[], moments: readonly Memory[], at: { lat: number; lng: number; d: string }): Pile[] {
  const piles: Pile[] = [];
  taken.forEach((x, i) => {
    const d = x.d ?? at.d, here = x.lat !== undefined && x.lng !== undefined ? { lat: x.lat, lng: x.lng } : null;
    const day = moments.filter((m) => d >= m.d && d <= (m.e ?? m.d));
    const close = here ? day.filter((m) => kmBetween(m, here) < 1).sort((a, b) => kmBetween(a, here) - kmBetween(b, here))[0] : day[0];
    const p = here ?? at;
    const had = piles.find((q) => (close ? q.moment?.id === close.id : !q.moment && q.d === d && kmBetween(q, p) < 0.4));
    if (had) had.photos.push(i);
    else piles.push({ moment: close ?? null, d, lat: p.lat, lng: p.lng, ...(x.a !== undefined && { a: x.a }), photos: [i] });
  });
  return piles.sort((a, b) => a.d.localeCompare(b.d) || (a.a ?? 0) - (b.a ?? 0));
}
