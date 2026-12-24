import { flashAt, outsideNow, type SkyKind } from "@ceo/engine/web/home/outside.ts";
import { asksStill, liteStep } from "@ceo/engine/web/lite.ts";
import { WALL, type Lines, type Point, type Stage } from "./place.ts";

/**
 * What moves on the wall (#1360), on two flat canvases over the finished picture: the weather in the window, following
 * the real sky where he is, and the gold lines' grains of light. A few of them are runes and scraps of code up close.
 * About thirty small sprites a frame a line, never more than thirty frames a second; still when the device asks for it.
 */

type Line = keyof Lines;
/** Something he did, and the lines that light up for it: `1` runs the way the line is drawn, `-1` back. */
const RUSH = { done: [["c", 1], ["f3", 1]], mood: [["b", 1], ["a", -1]], add: [["c", -1], ["a", 1]], plan: [["a", 1], ["d", 1]] } as const satisfies Record<string, ReadonlyArray<readonly [Line, 1 | -1]>>;
export type Rush = keyof typeof RUSH;
export interface Light {
  rush: (r: Rush) => void;
  /** The sky changed. */
  sky: () => void;
  stop: () => void;
}

const canvas = (w: number, h: number) => Object.assign(document.createElement("canvas"), { width: w, height: h });
let sprites: { dot: HTMLCanvasElement; runes: HTMLCanvasElement[]; puff: HTMLCanvasElement } | null = null;
function draw() {
  const dot = canvas(32, 32), g = dot.getContext("2d")!, r = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  for (const [at, c] of [[0, "#fff6dd"], [0.16, "#ffd68c"], [0.45, "rgba(240,165,70,.28)"], [1, "rgba(240,150,60,0)"]] as const) r.addColorStop(at, c);
  g.fillStyle = r;
  g.fillRect(0, 0, 32, 32);
  const runes = [..."ᚠᛟᛉλ{}ᚱ;∴ᛞ"].map((ch) => {
    const c = canvas(32, 32), x = c.getContext("2d")!;
    x.font = '20px "Noto Sans Runic","Segoe UI Historic",ui-monospace,monospace';
    x.textAlign = "center";
    x.textBaseline = "middle";
    x.shadowColor = "#f0a84a";
    x.shadowBlur = 6;
    x.fillStyle = "#ffe2a6";
    x.fillText(ch, 16, 17);
    return c;
  });
  const puff = canvas(256, 96), p = puff.getContext("2d")!;
  for (let i = 0; i < 46; i++) {
    const x = 40 + Math.random() * 176, y = 34 + Math.random() * 30, s = 14 + Math.random() * 24, q = p.createRadialGradient(x, y, 0, x, y, s);
    q.addColorStop(0, "rgba(255,255,255,.13)");
    q.addColorStop(1, "rgba(255,255,255,0)");
    p.fillStyle = q;
    p.fillRect(0, 0, 256, 96);
  }
  return { dot, runes, puff };
}

interface Path {
  p: readonly Point[];
  at: number[];
  len: number;
}
const pathOf = (p: readonly Point[]): Path => {
  let len = 0;
  const at = p.map((a, i) => (i ? (len += Math.hypot(a[0] - p[i - 1]![0], a[1] - p[i - 1]![1])) : 0));
  return { p, at, len };
};
function along({ p, at }: Path, s: number): Point {
  let i = 1;
  while (i < at.length - 1 && at[i]! < s) i++;
  const k = Math.max(0, Math.min(1, (s - at[i - 1]!) / (at[i]! - at[i - 1]! || 1))), a = p[i - 1]!, b = p[i]!;
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
}
interface Grain {
  k: Line;
  dir: 1 | -1;
  s: number;
  v: number;
  /** Its own phase, how far off the line it wanders, its size, and which rune it is (0 is a dot). */
  o: number;
  e: number;
  z: number;
  r: number;
  once: boolean;
}
interface Fleck {
  x: number;
  y: number;
  z: number;
  o: number;
  gold: boolean;
  r: number;
}
const FRAME = 31;

/** Starts both canvases: `air` over the window, `lines` over the whole picture. */
export function startLight(air: HTMLCanvasElement, lines: HTMLCanvasElement, { W, H, AIR, LINES, dim }: Stage = WALL): Light {
  const { dot, runes, puff } = (sprites ??= draw());
  const [ax, ay, w, h] = AIR, R = Math.random, still = asksStill();
  air.width = w;
  air.height = h;
  lines.width = W;
  lines.height = H;
  const A = air.getContext("2d")!, T = lines.getContext("2d")!;
  const spot = (g: CanvasRenderingContext2D, r: number, x: number, y: number, size: number, a: number) => {
    const s = size * (r ? 3.6 : 2.3);
    g.globalAlpha = a;
    g.drawImage(r ? runes[r - 1]! : dot, x - s / 2, y - s / 2, s, s);
  };
  const rune = (odds: number) => (R() < odds ? 1 + Math.floor(R() * runes.length) : 0);

  /* ── the window ── */
  const ridge = LINES.ridge.map(([x, y]) => [x - ax, y - ay] as const).filter(([x]) => x > -40 && x < w + 40);
  const crest = Float32Array.from({ length: w + 1 }, (_, x) => {
    const i = Math.max(1, ridge.findIndex((q) => q[0] >= x)), a = ridge[i - 1]!, b = ridge[i] ?? a;
    return a[1] + (b[1] - a[1]) * Math.max(0, Math.min(1, (x - a[0]) / (b[0] - a[0] || 1)));
  });
  const top = (x: number) => crest[Math.max(0, Math.min(w, Math.round(x)))]!;
  let now = outsideNow(), kind: SkyKind | "wind" = "clear", flecks: Fleck[] = [], puffs: Array<{ x: number; y: number; s: number; v: number }> = [], wash = "", drift = 0;
  const haze = A.createLinearGradient(0, 0, 0, h);
  const sky = () => {
    now = outsideNow();
    const { look, day } = now;
    drift = Math.max(-3, Math.min(3, look.drift[0]));
    kind = now.kind === "clear" || now.kind === "cloud" ? (now.sky && now.sky.wind >= 22 ? "wind" : now.kind) : now.kind;
    const n = kind === "snow" ? 50 + 80 * now.much : kind === "rain" || kind === "storm" ? 60 + 90 * now.much : kind === "wind" ? 110 : 34;
    if (Math.round(n) !== flecks.length) flecks = Array.from({ length: Math.round(n) }, (_, i) => ({ x: R() * w, y: R() * h, z: R(), o: R() * 7, gold: kind !== "snow" || i % 5 === 0, r: rune(0.05) }));
    const c = Math.round(Math.max(look.cloud, look.fog) * 9);
    if (c !== puffs.length) puffs = Array.from({ length: c }, () => ({ x: R() * w, y: R(), s: 0.8 + R() * 1.6, v: 3 + R() * 6 }));
    // Cloud takes the colour out of the sky; at noon it is a pale grey, at night a dark one.
    const grey = [38 + 112 * day, 36 + 120 * day, 52 + 116 * day].map(Math.round).join();
    wash = `rgba(${grey},${(0.42 * look.cloud ** 2 + 0.4 * look.fog + look.gloom * 0.5).toFixed(3)})`;
  };
  // Dark enough at the top and the foot for the words, more so by day.
  haze.addColorStop(0, "rgba(12,8,20,.46)");
  haze.addColorStop(0.34, "rgba(12,8,20,.04)");
  haze.addColorStop(0.58, "rgba(12,8,20,.04)");
  haze.addColorStop(1, `rgba(12,8,20,${dim})`);
  const weather = (t: number, d: number) => {
    A.clearRect(0, 0, w, h);
    A.globalAlpha = 1;
    A.fillStyle = wash;
    A.fillRect(0, 0, w, h);
    const way = drift < 0 ? -1 : 1;
    for (const b of puffs) {
      b.x += d * b.v * way * (1 + Math.abs(drift));
      if (b.x > w + 200) b.x = -260 * b.s;
      else if (b.x < -260 * b.s) b.x = w + 200;
      A.globalAlpha = 0.5;
      A.drawImage(puff, b.x, top(b.x + 120 * b.s) - 30 * b.s + b.y * h * 0.3, 256 * b.s, 80 * b.s);
    }
    const flash = now.look.storm ? flashAt(Date.now() / 1000) : 0;
    if (flash > 0) {
      A.globalAlpha = flash * 0.22;
      A.fillStyle = "#dfe4ff";
      A.fillRect(0, 0, w, h);
    }
    A.globalAlpha = 1;
    A.fillStyle = haze;
    A.fillRect(0, 0, w, h);
    A.strokeStyle = "#cfd8f2";
    A.fillStyle = "#eef2ff";
    for (const p of flecks) {
      if (kind === "snow") {
        p.y += d * (16 + 26 * p.z);
        p.x += d * (drift * 14 + 6 * Math.sin(t / 900 + p.o));
        if (p.y > h) p.y = -6;
        if (p.x > w + 6) p.x = -6;
        else if (p.x < -6) p.x = w + 6;
        if (p.gold) spot(A, p.r, p.x, p.y, 3 + 3.4 * p.z, 0.42 + 0.33 * p.z);
        else {
          A.globalAlpha = 0.3 + 0.5 * p.z;
          A.beginPath();
          A.arc(p.x, p.y, 0.8 + 1.4 * p.z, 0, 7);
          A.fill();
        }
      } else if (kind === "rain" || kind === "storm") {
        const lean = drift * 26;
        p.y += d * (330 + 240 * p.z);
        p.x += d * lean;
        if (p.y > h) {
          p.y = -20;
          p.x = R() * w;
        }
        if (p.o < 1.1) spot(A, 0, p.x, p.y, 3.4, 0.7);
        A.globalAlpha = 0.16 + 0.26 * p.z;
        const len = 15 + 9 * p.z;
        A.beginPath();
        A.moveTo(p.x, p.y);
        A.lineTo(p.x - (lean / 400) * len, p.y - len);
        A.stroke();
      } else {
        // Dust along the ridge: slow on a calm day, streaming off the peaks in a wind.
        const gale = kind === "wind";
        p.x += d * way * (gale ? 70 + 110 * p.z : 9 + 10 * p.z);
        if (p.x > w + 10) p.x = -10;
        else if (p.x < -10) p.x = w + 10;
        const lift = gale ? -8 - 46 * p.z * p.z - 7 * Math.sin(p.x / 70 + p.o + t / 700) : -2 - 5 * p.z;
        if (gale) for (let i = 1; i < 5; i++) spot(A, 0, p.x - way * i * (3 + 3 * p.z), top(p.x - way * i * 6) + lift, 2.4, 0.16);
        spot(A, p.r, p.x, top(p.x) + lift, 2.6 + 3 * p.z, (0.35 + 0.5 * p.z) * (gale ? 0.9 : 0.75 + 0.25 * Math.sin(t / 800 + p.o)));
      }
    }
  };

  /* ── the lines ── */
  const paths = Object.fromEntries(Object.entries(LINES).filter(([k]) => k !== "ridge").map(([k, p]) => [k, pathOf(p)])) as Record<Line, Path>;
  const grain = (k: Line, dir: 1 | -1, s: number, once: boolean): Grain => ({ k, dir, s, v: (once ? 210 : k.startsWith("f") ? 22 : 34) * (0.6 + R() * 0.8), o: R() * 7, e: (R() - 0.5) * (once ? 13 : 9), r: rune(once ? 0.16 : 0.1), z: R(), once });
  // The hairlines carry a few, the lines that join the alcoves more.
  let grains = (Object.keys(paths) as Line[]).flatMap((k) => Array.from({ length: Math.max(2, Math.round(paths[k].len / (k.startsWith("f") ? 170 : 58))) }, () => grain(k, 1, R() * paths[k].len, false)));
  const threads = (t: number, d: number) => {
    T.clearRect(0, 0, W, H);
    grains = grains.filter((n) => {
      const P = paths[n.k];
      n.s += d * n.v;
      if (n.s > P.len) {
        if (n.once) return false;
        n.s = 0;
      }
      if (n.s < 0) return true;
      const [x, y] = along(P, n.dir > 0 ? n.s : P.len - n.s), fade = Math.max(0, Math.min(1, n.s / 40, (P.len - n.s) / 40 + 0.1));
      spot(T, n.r, x + n.e * Math.sin(t / 600 + n.o) * 0.6, y + n.e * Math.cos(t / 750 + n.o) - (n.r ? 9 : 0), (n.once ? 5 : n.k.startsWith("f") ? 2.6 : 3.4) + 3 * n.z, fade * (n.r ? 0.95 : 0.85));
      return true;
    });
  };

  let last = 0, id = 0;
  const frame = (t: number) => {
    // A slow computer gets fewer frames, at the same speed.
    const d = Math.min(0.24, (t - last) / 1000 || 0.03);
    last = t;
    weather(t, d);
    threads(t, d);
  };
  // Where the screen itself can't keep up, the wall is the first to slow down, and it stays slow until he comes back.
  let gap = 16, was = 0, since = 0, step = FRAME;
  const tick = (t: number) => {
    id = requestAnimationFrame(tick);
    if (was) gap += (Math.min(250, t - was) - gap) * 0.08;
    since ||= t;
    was = t;
    if (t - since > 1200 && gap > 26) step = Math.max(step, gap > 45 ? 220 : 80);
    if (t - last >= Math.max(step, Math.min(110, liteStep()))) frame(t);
  };
  const go = () => {
    was = since = 0;
    gap = 16;
    step = FRAME;
    cancelAnimationFrame(id);
    if (!still && seen && !document.hidden) id = requestAnimationFrame(tick);
  };
  let seen = true;
  // Scrolled past, it rests.
  const eye = new IntersectionObserver((e) => {
    seen = e.at(-1)!.isIntersecting;
    go();
  });
  eye.observe(lines);
  document.addEventListener("visibilitychange", go);
  sky();
  frame(performance.now());
  go();
  return {
    rush: (r) => {
      if (still) return;
      for (const [k, dir] of RUSH[r]) if (paths[k]) for (let i = 0; i < 22; i++) grains.push(grain(k, dir, -R() * 120, true));
    },
    sky: () => {
      sky();
      if (still) frame(performance.now());
    },
    stop: () => {
      cancelAnimationFrame(id);
      eye.disconnect();
      document.removeEventListener("visibilitychange", go);
    },
  };
}
