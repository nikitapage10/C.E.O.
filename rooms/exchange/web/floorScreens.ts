import { BufferAttribute, CanvasTexture, DoubleSide, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, PlaneGeometry, ShaderMaterial, SRGBColorSpace } from "three";
import { ON_PICTURE, type Plate } from "@ceo/engine/web/plate.ts";
import type { HallView, Quote } from "../data/hall.ts";

/**
 * The screens on the trading desks (hallScene.ts): every one shows something real. A sheet of small pictures is drawn
 * from the board (each market's day as a line, its odds in large, the whole list, the chart in the middle of the room),
 * and each screen of the rendered floor takes one, only where the picture says that screen is in sight.
 */

const COLS = 5;
const ROWS = 5;
const TILE = { w: 264, h: 152 };
const INK = { up: "#45ad8f", down: "#b8627a", flat: "#8290aa" };
const SANS = `"Jost Variable","Jost",system-ui,sans-serif`;

const VERT = `attribute vec3 at; attribute vec2 side; attribute float tile; uniform vec2 size; varying vec2 vU; varying vec3 vAt;
void main(){ vec3 p = at + vec3(side * position.x * size.x, position.y * size.y); vAt = p;
  vU = (vec2(mod(tile, ${COLS}.), ${ROWS - 1}. - floor(tile / ${COLS}.)) + uv) / vec2(${COLS}., ${ROWS}.);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); }`;
const FRAG = `precision highp float; uniform sampler2D sheet; ${ON_PICTURE} varying vec2 vU; varying vec3 vAt;
void main(){ float k = onScreen(vAt); if (k < .02) discard; gl_FragColor = vec4(texture2D(sheet, vU).rgb * 1.3, k); }`;

function line(g: CanvasRenderingContext2D, q: Quote, x: number, y: number, w: number, h: number, fill: boolean) {
  const [lo, hi] = [Math.min(...q.spark), Math.max(...q.spark)];
  const at = (i: number): [number, number] => [x + (i / Math.max(1, q.spark.length - 1)) * w, y + h - ((q.spark[i]! - lo) / (hi - lo || 1)) * h];
  g.beginPath();
  q.spark.forEach((_, i) => (i ? g.lineTo(...at(i)) : g.moveTo(...at(i))));
  g.strokeStyle = INK[q.tone];
  g.lineWidth = 3;
  g.stroke();
  if (!fill) return;
  g.lineTo(x + w, y + h);
  g.lineTo(x, y + h);
  g.globalAlpha = 0.16;
  g.fillStyle = INK[q.tone];
  g.fill();
  g.globalAlpha = 1;
}

/** Draws the sheet; returns how many of its tiles have something on them. */
function paint(g: CanvasRenderingContext2D, view: HallView): number {
  g.globalAlpha = 1;
  g.fillStyle = "#0d1626";
  g.fillRect(0, 0, COLS * TILE.w, ROWS * TILE.h);
  const draws: ((x: number, y: number) => void)[] = [];
  const { quotes } = view;
  const text = (s: string, x: number, y: number, font: string, ink: string, room: number) => {
    g.font = `${font} ${SANS}`;
    g.fillStyle = ink;
    g.fillText(s, x, y, room);
  };
  for (const q of quotes) if (q.spark.length > 1) draws.push((x, y) => (text(q.name, x + 14, y + 28, "400 19px", "#7885a0", TILE.w - 28), line(g, q, x + 14, y + 44, TILE.w - 28, TILE.h - 60, true)));
  for (const q of quotes)
    draws.push((x, y) => {
      text(q.name, x + 14, y + 30, "400 20px", "#8f9ab0", TILE.w - 28);
      text(q.odds, x + 14, y + 118, "300 84px", INK[q.tone], TILE.w - 28);
    });
  if (quotes.length > 2)
    draws.push((x, y) =>
      quotes.slice(0, 6).forEach((q, i) => {
        text(q.name, x + 12, y + 26 + i * 22, "400 16px", "#8f9ab0", TILE.w - 80);
        text(q.odds, x + TILE.w - 54, y + 26 + i * 22, "500 17px", INK[q.tone], 46);
      }),
    );
  const bars = view.chart.bars;
  if (bars.length > 1) {
    const [lo, hi] = [Math.min(...bars.map((b) => b[2])), Math.max(...bars.map((b) => b[1]))];
    const up = (p: number) => TILE.h - 16 - ((p - lo) / (hi - lo || 1)) * (TILE.h - 32);
    const w = (TILE.w - 28) / bars.length;
    draws.push((x, y) =>
      bars.forEach(([o, h, l, c], i) => {
        g.fillStyle = INK[Math.abs(c - o) < 0.0004 ? "flat" : c > o ? "up" : "down"];
        g.fillRect(x + 14 + (i + 0.45) * w, y + up(h), 1.5, up(l) - up(h));
        g.fillRect(x + 14 + (i + 0.15) * w, y + up(Math.max(o, c)), w * 0.7, Math.max(2, Math.abs(up(o) - up(c))));
      }),
    );
  }
  const n = Math.min(draws.length, COLS * ROWS);
  draws.slice(0, n).forEach((d, i) => d((i % COLS) * TILE.w, Math.floor(i / COLS) * TILE.h));
  return n;
}

export interface Screens {
  mesh: Mesh;
  set: (view: HallView) => void;
  /** The picture under them, when it changes. */
  on: (plate: Plate) => void;
  dispose: () => void;
}

export async function floorScreens(src: string, plate: Plate): Promise<Screens> {
  const r = await fetch(src);
  if (!r.ok) throw new Error("no screens");
  const { size, at } = (await r.json()) as { size: [number, number]; at: number[][] };
  // The far ones first, so a near one covers what is behind it.
  at.sort((a, b) => b[1]! - a[1]!);
  const n = at.length;
  const flat = new PlaneGeometry(1, 1);
  const geo = new InstancedBufferGeometry();
  geo.index = flat.index;
  geo.setAttribute("position", flat.getAttribute("position"));
  geo.setAttribute("uv", flat.getAttribute("uv"));
  geo.setAttribute("at", new InstancedBufferAttribute(Float32Array.from(at.flatMap((s) => s.slice(0, 3))), 3));
  geo.setAttribute("side", new InstancedBufferAttribute(Float32Array.from(at.flatMap((s) => s.slice(3, 5))), 2));
  const tiles = new InstancedBufferAttribute(new Float32Array(n), 1);
  geo.setAttribute("tile", tiles as BufferAttribute);
  geo.instanceCount = n;
  const cv = document.createElement("canvas");
  cv.width = COLS * TILE.w;
  cv.height = ROWS * TILE.h;
  const g = cv.getContext("2d")!;
  const sheet = new CanvasTexture(cv);
  sheet.colorSpace = SRGBColorSpace;
  sheet.anisotropy = 4;
  const mat = new ShaderMaterial({ uniforms: { sheet: { value: sheet }, size: { value: size }, ...plate.mask }, vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthTest: false, depthWrite: false, side: DoubleSide });
  const mesh = new Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -60;
  let sig = "";
  return {
    mesh,
    set(view) {
      const now = JSON.stringify([view.quotes, view.chart.bars]);
      if (now === sig) return;
      sig = now;
      const k = paint(g, view);
      sheet.needsUpdate = true;
      mesh.visible = k > 0;
      // Neighbours never show the same thing.
      for (let i = 0; i < n; i++) tiles.setX(i, k ? (i * 7 + Math.floor(i / 5) * 3) % k : 0);
      tiles.needsUpdate = true;
    },
    on(next) {
      Object.assign(mat.uniforms, next.mask);
      mat.uniformsNeedUpdate = true;
    },
    dispose() {
      geo.dispose();
      flat.dispose();
      mat.dispose();
      sheet.dispose();
    },
  };
}
