import { useMemo, useRef } from "react";
import { DECK_FONT, DECK_GLYPHS, useDeckCanvas, type DeckFrame } from "@ceo/engine/sigils/deckCanvas.ts";

/**
 * The Overview's focal point (#1341; Nikita 2026-12-10: "use the design principles for CEO… the little nanites"): the
 * ecosystem as a constellation of sigil swarms. The Kernel sits in the middle under a slow halo of runes; each room is
 * a swarm of code-and-rune nanites whose size is its count on the chosen layer (agents, tools, pipes or boundaries);
 * gold threads run from the Kernel to every room with pulses travelling out along them. A room with something broken
 * flickers red and its thread runs red; one running late runs amber. Nothing moves that isn't real: the pulses stand
 * for the live pipes, a quiet room swarms slowly. Plain canvas on the engine's deck loop (30 fps, on screen only,
 * still under reduced motion), with a real button over each swarm for keyboard and screen readers.
 */

export interface Cluster {
  id: string;
  name: string;
  /** The count on the chosen layer. */
  n: number;
  /** The worst state among the room's pipes. */
  tone: "ok" | "warn" | "bad" | "off";
  /** The room's own colour (rooms.ts), used faintly. */
  colour: string;
  meta: string;
}

const GOLD = "201,182,142";
const VW = 640;
const VH = 460;
const TONE_RGB = { ok: "111,174,140", warn: "211,166,84", bad: "217,113,95", off: "107,106,102" } as const;

function rgbOf(hex: string): string {
  const h = hex.replace("#", "");
  const n = parseInt(h.length === 3 ? h.replace(/./g, (c) => c + c) : h, 16);
  return `${(n >> 16) & 255},${(n >> 8) & 255},${n & 255}`;
}

interface Mote {
  a: number;
  r: number;
  w: number;
  g: string;
  ph: number;
  red: boolean;
}

/** Where each room sits: an ellipse around the centre, alternating two radii so neighbours don't touch. */
export function layout(count: number, w: number, h: number) {
  const cx = w / 2;
  const cy = h / 2 - 4;
  return Array.from({ length: count }, (_, i) => {
    const t = (i / count) * Math.PI * 2 - Math.PI / 2;
    const k = i % 2 ? 0.84 : 1;
    return { x: cx + Math.cos(t) * (w / 2 - 56) * k, y: cy + Math.sin(t) * (h / 2 - 64) * k };
  });
}

export const radiusOf = (n: number, max: number) => 12 + 20 * Math.sqrt(Math.max(0, n) / Math.max(1, max));

export function Ecosystem({ clusters, onPick, label }: { clusters: Cluster[]; onPick: (id: string) => void; label: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const key = clusters.map((c) => `${c.id}:${c.n}:${c.tone}`).join("|");
  const max = Math.max(1, ...clusters.map((c) => c.n));
  // Each swarm's nanites, seeded once per layer so a switch re-forms them.
  const motes = useMemo(() => {
    let seed = 11;
    const rnd = () => ((seed = (seed * 9301 + 49297) % 233280), seed / 233280);
    return clusters.map((c) => {
      const count = Math.min(70, 6 + Math.round(c.n * 2.2));
      return Array.from({ length: count }, (_, i): Mote => ({ a: rnd() * Math.PI * 2, r: 0.15 + 0.85 * Math.sqrt(rnd()), w: (rnd() - 0.5) * 0.9, g: DECK_GLYPHS[Math.floor(rnd() * DECK_GLYPHS.length)]!, ph: rnd() * 6.28, red: c.tone === "bad" && i % 3 === 0 }));
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  const halo = useMemo(() => Array.from({ length: 22 }, (_, i) => DECK_GLYPHS[(i * 7) % DECK_GLYPHS.length]!), []);

  useDeckCanvas(ref, (f: DeckFrame) => {
    const { c, t } = f;
    // Drawn in a fixed 1000 x 620 space, scaled to the box (which keeps that aspect), so the buttons line up.
    const w = VW;
    const h = VH;
    c.save();
    c.scale(f.w / VW, f.h / VH);
    const pts = layout(clusters.length, w, h);
    const cx = w / 2;
    const cy = h / 2 - 4;
    // rings
    c.lineWidth = 1;
    c.strokeStyle = "rgba(255,255,255,0.045)";
    for (const r of [0.28, 0.52]) {
      c.beginPath();
      c.ellipse(cx, cy, (w / 2) * r * 1.5, (h / 2) * r * 1.5, 0, 0, Math.PI * 2);
      c.stroke();
    }
    // threads and their pulses
    clusters.forEach((cl, i) => {
      const p = pts[i]!;
      const mx = (cx + p.x) / 2 + (p.y - cy) * 0.16;
      const my = (cy + p.y) / 2 - (p.x - cx) * 0.16;
      const rgb = cl.tone === "bad" ? TONE_RGB.bad : cl.tone === "warn" ? TONE_RGB.warn : GOLD;
      c.strokeStyle = `rgba(${rgb},0.22)`;
      c.beginPath();
      c.moveTo(cx, cy);
      c.quadraticCurveTo(mx, my, p.x, p.y);
      c.stroke();
      if (cl.tone === "off") return;
      const pulses = cl.tone === "bad" ? 1 : 2;
      for (let k = 0; k < pulses; k++) {
        const u = (t * (0.18 + (i % 3) * 0.03) + k / pulses + i * 0.13) % 1;
        const x = (1 - u) * (1 - u) * cx + 2 * (1 - u) * u * mx + u * u * p.x;
        const y = (1 - u) * (1 - u) * cy + 2 * (1 - u) * u * my + u * u * p.y;
        c.fillStyle = `rgba(${rgb},${0.85 * Math.sin(u * Math.PI)})`;
        c.beginPath();
        c.arc(x, y, 1.8, 0, Math.PI * 2);
        c.fill();
      }
    });
    // the Kernel
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.font = `11px ${DECK_FONT}`;
    halo.forEach((g, k) => {
      const a = (k / halo.length) * Math.PI * 2 + t * 0.08;
      c.fillStyle = `rgba(${GOLD},${0.35 + 0.3 * Math.sin(t * 1.3 + k)})`;
      c.fillText(g, cx + Math.cos(a) * 44, cy + Math.sin(a) * 44);
    });
    c.fillStyle = "#141416";
    c.strokeStyle = `rgba(${GOLD},0.65)`;
    c.beginPath();
    c.arc(cx, cy, 30, 0, Math.PI * 2);
    c.fill();
    c.stroke();
    c.fillStyle = "#ece8e1";
    c.font = `500 13px "Inter Variable", Inter, system-ui, sans-serif`;
    c.fillText("Kernel", cx, cy - 6);
    c.fillStyle = "#8f8b84";
    c.font = `10px "Geist Mono Variable", ui-monospace, monospace`;
    c.fillText("Skippy", cx, cy + 10);
    // the swarms
    clusters.forEach((cl, i) => {
      const p = pts[i]!;
      const R = radiusOf(cl.n, max);
      const own = rgbOf(cl.colour);
      const ring = cl.tone === "ok" ? `rgba(255,255,255,0.08)` : `rgba(${TONE_RGB[cl.tone]},0.55)`;
      c.fillStyle = "rgba(17,18,20,0.9)";
      c.strokeStyle = ring;
      c.beginPath();
      c.arc(p.x, p.y, R, 0, Math.PI * 2);
      c.fill();
      c.stroke();
      c.font = `9px ${DECK_FONT}`;
      const speed = cl.tone === "off" ? 0.15 : 0.5;
      const flick = cl.tone === "bad" ? (Math.sin(t * 9) > 0 ? 1 : 0.35) : 1;
      for (const m of motes[i] ?? []) {
        const a = m.a + t * m.w * speed;
        const rr = (R - 6) * m.r * (0.92 + 0.08 * Math.sin(t + m.ph));
        const alpha = 0.35 + 0.5 * (0.5 + 0.5 * Math.sin(t * 1.4 + m.ph));
        c.fillStyle = m.red ? `rgba(${TONE_RGB.bad},${alpha * flick})` : `rgba(${own},${alpha * 0.85})`;
        c.fillText(m.g, p.x + Math.cos(a) * rr, p.y + Math.sin(a) * rr);
      }
      c.fillStyle = "#cfcbc3";
      c.font = `12px "Inter Variable", Inter, system-ui, sans-serif`;
      c.fillText(cl.name, p.x, p.y + R + 14);
      c.fillStyle = cl.tone === "ok" ? "#8f8b84" : `rgb(${TONE_RGB[cl.tone]})`;
      c.font = `10px "Geist Mono Variable", ui-monospace, monospace`;
      c.fillText(cl.meta, p.x, p.y + R + 28);
    });
    c.restore();
  });

  // Buttons over the swarms, placed from the same layout as the canvas, in percent of the box.
  const W = VW;
  const H = VH;
  const pts = layout(clusters.length, W, H);
  return (
    <div ref={box} className="b2-eco" role="group" aria-label={label}>
      <canvas ref={ref} className="b2-eco-cv" aria-hidden="true" />
      {clusters.map((cl, i) => {
        const p = pts[i]!;
        const R = radiusOf(cl.n, max);
        return (
          <button key={cl.id} type="button" className="b2-eco-hit" style={{ left: `${(p.x / W) * 100}%`, top: `${(p.y / H) * 100}%`, width: `${((R * 2 + 20) / W) * 100}%`, height: `${((R * 2 + 40) / H) * 100}%` }} onClick={() => onPick(cl.id)} aria-label={`${cl.name}: ${cl.meta}${cl.tone === "bad" ? ", something is broken" : cl.tone === "warn" ? ", something is late" : ""}`} />
        );
      })}
    </div>
  );
}
