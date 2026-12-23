/**
 * Clothes from a video (#1348; Nikita, 2026-12-23: "I have a lot of clothes, one at a time would take forever"). The
 * video is read here in the browser and never leaves the device: it's stepped through, the moments where something is
 * held still are found, and the sharpest frame of each becomes one photo for the usual upload.
 */

/** One look at the video. */
export interface Sample {
  t: number;
  /** How much the picture changed since the look before (mean grey difference, 0-255). */
  move: number;
  sharp: number;
  /** The picture in 12 by 12 blocks of colour. */
  sig: Float32Array;
}
export interface Pick {
  t: number;
  /** Seen again and again, so most likely the bare door or wall between pieces. */
  bare: boolean;
}

/** How different two looks are where they differ most: a garment fills only part of the frame. */
export function unlike(a: Float32Array, b: Float32Array): number {
  const cells: number[] = [];
  for (let i = 0; i < a.length; i += 3) cells.push((Math.abs(a[i]! - b[i]!) + Math.abs(a[i + 1]! - b[i + 1]!) + Math.abs(a[i + 2]! - b[i + 2]!)) / 3);
  cells.sort((x, y) => y - x);
  const n = Math.max(1, Math.round(cells.length / 5));
  return cells.slice(0, n).reduce((s, v) => s + v, 0) / n;
}

const SAME = 12;

/** The still moments, one pick each. A piece too many is one tap to drop; a missed one has to be looked for, so it leans to more. */
export function picksOf(looks: Sample[]): Pick[] {
  if (!looks.length) return [];
  const moves = looks.slice(1).map((l) => l.move).sort((a, b) => a - b);
  const at = (q: number) => moves[Math.floor(q * (moves.length - 1))] ?? 0;
  // Still means still for this video: a hand-held phone never stops moving entirely.
  const still = Math.max(4, at(0.25) + (at(0.92) - at(0.25)) * 0.35);
  const runs: Sample[][] = [];
  let run: Sample[] = [];
  const close = () => {
    if (run.length >= 2) runs.push(run);
    run = [];
  };
  looks.forEach((l, i) => {
    if (i > 0 && l.move > still) close();
    // A slow swap never moves fast; the picture just stops being the one the run began with.
    else if (run.length && unlike(run[0]!.sig, l.sig) > SAME * 2.2) close();
    run.push(l);
  });
  close();
  const best = (r: Sample[]) => r.reduce((a, b) => (b.sharp > a.sharp ? b : a));
  const joined: Sample[][] = [];
  for (const r of runs) {
    const had = joined.at(-1);
    if (had && r[0]!.t - had.at(-1)!.t <= 1.5 && unlike(best(had).sig, best(r).sig) < SAME) had.push(...r);
    else joined.push([...r]);
  }
  const tops = joined.map(best);
  return tops.map((p) => ({ t: p.t, bare: tops.filter((q) => unlike(p.sig, q.sig) < SAME / 2).length >= 3 }));
}

/* ── reading the video ── */

const once = (v: HTMLVideoElement, ok: string, ms: number) =>
  new Promise<void>((res, rej) => {
    const done = (f: () => void) => () => {
      window.clearTimeout(timer);
      v.removeEventListener(ok, good);
      v.removeEventListener("error", bad);
      f();
    };
    const good = done(res);
    const bad = done(() => rej(new Error("video")));
    const timer = window.setTimeout(bad, ms);
    v.addEventListener(ok, good);
    v.addEventListener("error", bad);
  });

export async function openFilm(v: HTMLVideoElement): Promise<void> {
  if (v.readyState < 2) await once(v, "loadeddata", 30_000);
  // An iPhone draws nothing from a video that has never played.
  await v.play().then(() => v.pause(), () => undefined);
  if (!Number.isFinite(v.duration) || !v.videoWidth) throw new Error("video");
}

async function seek(v: HTMLVideoElement, t: number) {
  if (Math.abs(v.currentTime - t) < 0.001) return;
  const there = once(v, "seeked", 10_000);
  v.currentTime = t;
  await there;
}

const sheet = (w: number, h: number) => {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d", { willReadFrequently: true });
  if (!g) throw new Error("no canvas");
  return { c, g };
};

/** Steps through the whole video, four looks a second (fewer for one over seven minutes). */
export async function readFilm(v: HTMLVideoElement, tell: (part: number) => void, stop: () => boolean): Promise<Sample[]> {
  const W = 192;
  const H = Math.max(12, Math.round((W * v.videoHeight) / v.videoWidth));
  const { g } = sheet(W, H);
  const step = Math.max(0.25, v.duration / 1700);
  const out: Sample[] = [];
  let was: Uint8Array | null = null;
  for (let t = 0; t < v.duration - 0.05 && !stop(); t += step) {
    await seek(v, t);
    g.drawImage(v, 0, 0, W, H);
    const px = g.getImageData(0, 0, W, H).data;
    const grey = new Uint8Array(W * H);
    const sig = new Float32Array(12 * 12 * 3);
    const count = new Uint16Array(144);
    for (let y = 0, i = 0; y < H; y++)
      for (let x = 0; x < W; x++, i++) {
        const [r, gr, b] = [px[i * 4]!, px[i * 4 + 1]!, px[i * 4 + 2]!];
        grey[i] = (r * 3 + gr * 6 + b) / 10;
        const cell = Math.floor((y * 12) / H) * 12 + Math.floor((x * 12) / W);
        sig[cell * 3]! += r;
        sig[cell * 3 + 1]! += gr;
        sig[cell * 3 + 2]! += b;
        count[cell]!++;
      }
    for (let i = 0; i < sig.length; i++) sig[i]! /= count[Math.floor(i / 3)] || 1;
    let move = 0;
    let sharp = 0;
    for (let y = 1; y < H - 1; y++)
      for (let x = 1; x < W - 1; x++) {
        const i = y * W + x;
        if (was) move += Math.abs(grey[i]! - was[i]!);
        const edge = 4 * grey[i]! - grey[i - 1]! - grey[i + 1]! - grey[i - W]! - grey[i + W]!;
        sharp += edge * edge;
      }
    out.push({ t, move: move / (W * H), sharp: sharp / (W * H), sig });
    was = grey;
    tell(Math.min(1, t / v.duration));
  }
  return out;
}

/** The frame at `t`, as a photo ready for the upload. */
export async function frameAt(v: HTMLVideoElement, t: number, side = 1600): Promise<File> {
  await seek(v, t);
  const k = Math.min(1, side / Math.max(v.videoWidth, v.videoHeight));
  const { c, g } = sheet(Math.round(v.videoWidth * k), Math.round(v.videoHeight * k));
  g.drawImage(v, 0, 0, c.width, c.height);
  const blob = await new Promise<Blob | null>((r) => c.toBlob(r, "image/jpeg", 0.9));
  if (!blob) throw new Error("no frame");
  return new File([blob], `piece-${t.toFixed(2)}.jpg`, { type: "image/jpeg" });
}
