/**
 * The package room's drawn surfaces (#1353): the lockers' gray grain, kraft board, and the lobby's oak, paper, tin, tile
 * border and painted planks. The code below draws each one, and scripts/haven-surfaces.mjs saves them as the picture files
 * the page loads: Safari speckles a texture made from a canvas (docs/ROOMS.md), and a file costs a phone no drawing time.
 * A file that doesn't come is drawn here. Run `node scripts/haven-surfaces.mjs pk-` after changing one.
 */

const rand = (seed: number) => () => ((seed = (seed * 16807) % 2147483647), seed / 2147483647);

/** An empty canvas and its pen. */
export function blank(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return [c, c.getContext("2d")!];
}

/** One strip of oak: its polygon filled, streaked along its own grain, with a dark hairline round it. */
function strip(x: CanvasRenderingContext2D, r: () => number, pts: readonly (readonly [number, number])[], angle: number, tone: number) {
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2, R = Math.hypot(Math.max(...xs) - cx, Math.max(...ys) - cy) + 4;
  x.save();
  x.beginPath();
  pts.forEach(([a, b], i) => (i ? x.lineTo(a, b) : x.moveTo(a, b)));
  x.closePath();
  x.fillStyle = `hsl(${27 + r() * 5} ${20 + r() * 6}% ${tone - 9 + r() * 6}%)`;
  x.fill();
  x.strokeStyle = "rgba(40,24,12,.55)";
  x.lineWidth = 2;
  x.stroke();
  x.clip();
  x.translate(cx, cy);
  x.rotate(angle);
  for (let i = 0; i < R * 1.1; i++) {
    x.fillStyle = r() < 0.6 ? `rgba(58,34,16,${0.05 + r() * 0.13})` : `rgba(240,206,160,${0.04 + r() * 0.1})`;
    x.fillRect(-R + r() * R, -R + r() * 2 * R, R * (0.4 + r() * 1.4), 0.6 + r() * 1.6);
  }
  x.restore();
}

/** Oak parquet: framed squares, crossed corner to corner, with a triangle set in each quarter. Two by two, to repeat. */
function parquet(): HTMLCanvasElement {
  const [c, x] = blank(1024, 1024);
  const r = rand(77), S = 512, F = 40, D = 26;
  for (let py = 0; py < 2; py++)
    for (let px = 0; px < 2; px++) {
      x.save();
      x.translate(px * S + S / 2, py * S + S / 2);
      const h = S / 2, i = h - F;
      for (let q = 0; q < 4; q++) {
        x.save();
        x.rotate((q * Math.PI) / 2);
        strip(x, r, [[-h, -h], [h, -h], [i, -i], [-i, -i]], 0, 40);
        // The quarter: boards along the edge, then the smaller triangle turned against them.
        strip(x, r, [[-i, -i], [i, -i], [i / 2, -i / 2], [-i / 2, -i / 2]], 0, 53);
        strip(x, r, [[-i / 2, -i / 2], [i / 2, -i / 2], [0, 0]], Math.PI / 2, 47);
        x.restore();
      }
      for (const s of [1, -1]) strip(x, r, [[-i, -s * i - D / 2], [-i, -s * i + D / 2], [i, s * i + D / 2], [i, s * i - D / 2]], (s * Math.PI) / 4, 37);
      x.restore();
    }
  return c;
}

/** The black and white diamond border that edges the tile. */
function diamonds(): HTMLCanvasElement {
  const [c, x] = blank(256, 256);
  x.fillStyle = "#1c1d1f";
  x.fillRect(0, 0, 256, 256);
  const d = (w: number, fill: string) => {
    x.fillStyle = fill;
    x.beginPath();
    x.moveTo(128, 128 - w);
    x.lineTo(128 + w, 128);
    x.lineTo(128, 128 + w);
    x.lineTo(128 - w, 128);
    x.fill();
  };
  d(112, "#e8e3d8");
  d(66, "#1c1d1f");
  d(24, "#e8e3d8");
  x.fillStyle = "#e8e3d8";
  x.fillRect(0, 0, 256, 7);
  x.fillRect(0, 249, 256, 7);
  return c;
}

/** Pressed tin: square coffers in steps, as heights (for the bump) and as tarnished bronze. */
function tin(height: boolean): HTMLCanvasElement {
  const [c, x] = blank(256, 256);
  x.fillStyle = height ? "#000" : "#5a4636";
  x.fillRect(0, 0, 256, 256);
  const steps = height ? ["#fff", "#444", "#ddd", "#333", "#bbb", "#222", "#fff"] : ["#8a6d53", "#4c3a2d", "#80654e", "#45352a", "#765c47", "#3d2f26", "#9a7b5e"];
  steps.forEach((s, i) => {
    const m = 8 + i * 16;
    x.fillStyle = s;
    x.fillRect(m, m, 256 - 2 * m, 256 - 2 * m);
  });
  return c;
}

/** The paper over the lockers: ogee lattice, bronze on near-black, quiet. */
function paper(): HTMLCanvasElement {
  const [c, x] = blank(256, 384);
  x.fillStyle = "#292829";
  x.fillRect(0, 0, 256, 384);
  const leaf = (cx: number, cy: number, w: number, h: number, stroke: string, lw: number, fill?: string) => {
    x.beginPath();
    x.moveTo(cx, cy - h);
    x.bezierCurveTo(cx + w * 0.2, cy - h * 0.5, cx + w, cy - h * 0.45, cx + w, cy);
    x.bezierCurveTo(cx + w, cy + h * 0.45, cx + w * 0.2, cy + h * 0.5, cx, cy + h);
    x.bezierCurveTo(cx - w * 0.2, cy + h * 0.5, cx - w, cy + h * 0.45, cx - w, cy);
    x.bezierCurveTo(cx - w, cy - h * 0.45, cx - w * 0.2, cy - h * 0.5, cx, cy - h);
    if (fill) {
      x.fillStyle = fill;
      x.fill();
    }
    x.strokeStyle = stroke;
    x.lineWidth = lw;
    x.stroke();
  };
  for (const [cx, cy] of [[128, 192], [0, 0], [256, 0], [0, 384], [256, 384]] as const) {
    leaf(cx, cy, 124, 188, "#5f503e", 5);
    leaf(cx, cy, 82, 124, "#463c31", 3, "#2e2c2b");
    leaf(cx, cy, 44, 70, "#6d5b45", 3, "#38322d");
  }
  return c;
}

/** The planks' picture, ink on oak: long strands of hair in a wind, drawn fresh. */
function ink(): HTMLCanvasElement {
  const [c, x] = blank(700, 450);
  x.scale(0.5, 0.5);
  const r = rand(63);
  x.fillStyle = "#b08a62";
  x.fillRect(0, 0, 1400, 900);
  for (let i = 0; i < 1500; i++) {
    x.fillStyle = r() < 0.5 ? `rgba(84,54,28,${r() * 0.14})` : `rgba(236,204,160,${r() * 0.14})`;
    x.fillRect(r() * 1400, r() * 900 - 100, 1 + r() * 2, 100 + r() * 400);
  }
  x.lineCap = "round";
  for (let i = 0; i < 420; i++) {
    const t = i / 420, w = r();
    x.strokeStyle = w < 0.72 ? `rgba(26,18,14,${0.25 + r() * 0.5})` : `rgba(222,188,146,${0.2 + r() * 0.4})`;
    x.lineWidth = 1.5 + r() * 9 * (1 - Math.abs(t - 0.5));
    const y = 60 + t * 620 + r() * 60;
    x.beginPath();
    x.moveTo(330 + Math.sin(t * 3.1) * -120 + r() * 60, y * 0.7 + 90);
    x.bezierCurveTo(620 + r() * 90, y * 0.45 - 60 + r() * 60, 760 + t * 260 + r() * 80, y * 1.15 + 130, 1080 + r() * 420, 180 + t * 760 + Math.sin(t * 9 + r()) * 130);
    x.stroke();
  }
  return c;
}

/** Kraft board: a warm brown with fibres and the faint lines of the flutes under it. */
function kraft(): HTMLCanvasElement {
  const [c, x] = blank(512, 512);
  x.fillStyle = "#c39a68";
  x.fillRect(0, 0, 512, 512);
  const r = rand(5);
  for (let i = 0; i < 512; i += 7) {
    x.fillStyle = `rgba(70,40,12,${0.03 + r() * 0.035})`;
    x.fillRect(0, i, 512, 2);
  }
  for (let i = 0; i < 5200; i++) {
    x.strokeStyle = r() < 0.5 ? `rgba(255,228,180,${r() * 0.2})` : `rgba(72,42,14,${r() * 0.2})`;
    const a = r() * Math.PI, px = r() * 512, py = r() * 512, l = 3 + r() * 9;
    x.beginPath();
    x.moveTo(px, py);
    x.lineTo(px + Math.cos(a) * l, py + Math.sin(a) * l);
    x.stroke();
  }
  return c;
}

/** Fine streaks one way over a colour: the doors' gray wood grain. */
function grain(base: string, dark: string, light: string, seed: number): HTMLCanvasElement {
  const [c, x] = blank(256, 512);
  const r = rand(seed);
  x.fillStyle = base;
  x.fillRect(0, 0, 256, 512);
  for (let i = 0; i < 900; i++) {
    x.fillStyle = r() < 0.55 ? dark : light;
    x.globalAlpha = 0.03 + r() * 0.1;
    x.fillRect(r() * 256, r() * 512 - 120, 0.6 + r() * 1.8, 80 + r() * 380);
  }
  x.globalAlpha = 1;
  return c;
}

const DRAW = {
  "pk-door": () => grain("#7b7874", "#3e3c39", "#a5a19b", 11),
  "pk-kraft": kraft,
  "pk-oak": parquet,
  "pk-edge": diamonds,
  "pk-tin": () => tin(false),
  "pk-tinUp": () => tin(true),
  "pk-paper": paper,
  "pk-ink": ink,
};
export type SheetName = keyof typeof DRAW;
export const PACKAGE_SHEETS: Record<SheetName, () => HTMLCanvasElement> = DRAW;

const files = new Map<SheetName, HTMLImageElement>();
/** Fetches the sheets. Wait for it before building the scene; one that fails is drawn instead. */
export async function sheetsReady(): Promise<void> {
  await Promise.all(
    (Object.keys(DRAW) as SheetName[]).map(async (name) => {
      if (files.has(name)) return;
      const img = new Image();
      img.src = `/desk/haven-${name}.webp`;
      await img.decode().then(() => files.set(name, img), () => {});
    }),
  );
}
export const sheet = (name: SheetName): HTMLCanvasElement | HTMLImageElement => files.get(name) ?? DRAW[name]();
