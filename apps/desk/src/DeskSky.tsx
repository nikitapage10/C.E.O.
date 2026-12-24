import { useEffect, useMemo, useRef } from "react";
import { flashAt, useHomeSky, useOutside, type SkyLook } from "@ceo/engine/web/home/outside.ts";
import { clamp, RC, reducedMotion, useViz, WHITE, type VizSpec } from "@ceo/engine/sigils/wvCanvas.ts";

/**
 * The sky behind every Desk page (the approved Weave, 81-sky-fx.js): a fine dust drifting on a slow flow field, mostly
 * white with a few motes in the rooms' colours, parting around the pointer. One small canvas, drawn by the Desk's one
 * shared loop (wvCanvas.ts) in the same frames as the page's own canvases, so the two never ask the browser for frames
 * of their own (#417); it stops when the tab is hidden and holds one still frame with reduced motion.
 *
 * The weather where Nikita is falls through it (#1386), so a page with no window of its own is under the same sky as the
 * rest: a few faint streaks of rain or flakes of snow behind the words, and a soft far flash in a storm. Dry, nothing.
 *
 * Performance (#417, Nikita: "still kind of laggy"): the motes are filled in runs of one colour and one alpha (the
 * alpha in 48 steps, finer than the eye can tell on dust this faint), so a frame sets the canvas's colour and alpha a
 * few dozen times instead of twice per mote, and the canvas batches each run.
 */

const ROOMS = Object.keys(RC);
/** The dust's colours: white first, then each room's. */
const COLS = [WHITE, ...ROOMS.map((r) => RC[r]!)];
const FILLS = COLS.map((c) => `rgb(${c})`);
/** Alpha steps for the runs. */
const LV = 48;
/**
 * The most backing pixels the dust draws into (#417). It is faint motes a pixel or two across over the whole window:
 * on a laptop's Retina screen it draws at about the window's own size and lets the browser scale it up, about a third of the pixels
 * to clear and lay down every frame, and the dust looks the same.
 */
const BACKING_PX = 1_600_000;

interface Mote {
  x: number;
  y: number;
  vx: number;
  vy: number;
  a: number;
  amb: number;
  s: number;
  sz: number;
  col: number;
}

/** How many drops or flakes a heavy fall has, on a phone and on a big window. */
const FALLS = [60, 170] as const;
interface Drop {
  x: number;
  y: number;
  /** Its own depth, 0 far to 1 near: size, speed and light. */
  z: number;
}

function skySpec(mouse: { x: number; y: number }, sky: { look: SkyLook }): VizSpec {
  const D: Drop[] = [];
  const fall = (c: CanvasRenderingContext2D, t: number, dt: number) => {
    const l = sky.look, much = Math.max(l.rain, l.snow), want = much > 0.02 ? Math.round(clamp((W * H) / 9000, ...FALLS) * (0.35 + 0.65 * much)) : 0;
    while (D.length < want) D.push({ x: Math.random() * W, y: Math.random() * H, z: Math.random() });
    if (D.length > want) D.length = want;
    if (want) {
      const snows = Math.round((want * l.snow) / (l.rain + l.snow)), wind = clamp(l.drift[0] / 4, -0.35, 0.35);
      c.fillStyle = "rgb(226,234,246)";
      c.strokeStyle = "rgb(150,176,220)";
      for (let i = 0; i < want; i++) {
        const p = D[i]!, snow = i < snows, v = snow ? 26 + 34 * p.z : 620 + 480 * p.z;
        p.y += v * dt;
        p.x += (v * wind + (snow ? 14 * Math.sin(t * 0.8 + p.z * 40) : 0)) * dt;
        if (p.y > H + 30) {
          p.y = -30;
          p.x = Math.random() * W;
        }
        p.x = ((p.x % W) + W) % W;
        if (snow) {
          const r = 0.8 + 1.3 * p.z;
          c.globalAlpha = 0.1 + 0.24 * p.z;
          c.beginPath();
          c.arc(p.x, p.y, r, 0, 6.283);
          c.fill();
        }
      }
      // The rain in one stroke for each of three depths.
      for (let d = 0; d < 3 && snows < want; d++) {
        c.globalAlpha = 0.08 + 0.05 * d;
        c.lineWidth = 0.8 + 0.2 * d;
        c.beginPath();
        for (let i = snows; i < want; i++) {
          const p = D[i]!, len = 12 + 16 * p.z;
          if (Math.min(2, (p.z * 3) | 0) !== d) continue;
          c.moveTo(p.x, p.y);
          c.lineTo(p.x - len * wind, p.y - len);
        }
        c.stroke();
      }
    }
    const flash = l.storm ? flashAt(Date.now() / 1000) : 0;
    if (flash > 0.01) {
      const g = c.createLinearGradient(0, 0, 0, H * 0.8);
      g.addColorStop(0, `rgba(170,190,255,${(0.13 * flash).toFixed(3)})`);
      g.addColorStop(1, "rgba(170,190,255,0)");
      c.globalAlpha = 1;
      c.fillStyle = g;
      c.fillRect(0, 0, W, H);
    }
    c.globalAlpha = 1;
  };

  let W = 0;
  let H = 0;
  const P: Mote[] = [];
  // The runs, rebuilt each frame: how many motes per colour and alpha step, and the motes in that order.
  const count = new Int32Array(COLS.length * (LV + 1));
  const at = new Int32Array(COLS.length * (LV + 1));
  let order = new Int32Array(0);
  let lv = new Int32Array(0);
  const mk = (): Mote => ({
    x: Math.random() * W,
    y: Math.random() * H,
    vx: 0,
    vy: 0,
    a: 0,
    amb: 0.04 + Math.random() * 0.14,
    s: Math.random(),
    sz: Math.random() < 0.12 ? 1.7 : 1.1,
    col: Math.random() < 0.8 ? 0 : 1 + ((Math.random() * ROOMS.length) | 0),
  });
  const ang = (x: number, y: number, t: number) => Math.sin(x * 0.0043 + t * 0.24) * 2.1 + Math.cos(y * 0.0051 - t * 0.18) * 2.1 + Math.sin((x + y) * 0.002 + t * 0.1) * 1.4;
  const step = (t: number, dt: number) => {
    const f = dt * 60;
    const R = 90;
    const R2 = R * R;
    for (const p of P) {
      const a = ang(p.x, p.y, t);
      p.vx = p.vx * 0.965 + Math.cos(a) * 0.018 * f;
      p.vy = p.vy * 0.965 + Math.sin(a) * 0.018 * f;
      const ex = p.x - mouse.x;
      const ey = p.y - mouse.y;
      const e2 = ex * ex + ey * ey;
      let ta = p.amb;
      if (e2 < R2) {
        const ed = Math.sqrt(e2) + 0.01;
        let k = 1 - ed / R;
        k = k * k * 1.4 * f;
        p.vx += (ex / ed) * k;
        p.vy += (ey / ed) * k;
        ta = Math.min(0.55, ta + 0.22);
      }
      p.x += p.vx * f;
      p.y += p.vy * f;
      if (p.x < -10) p.x = W + 10;
      else if (p.x > W + 10) p.x = -10;
      if (p.y < -10) p.y = H + 10;
      else if (p.y > H + 10) p.y = -10;
      p.a += (ta - p.a) * Math.min(1, 0.04 * f);
    }
  };
  return {
    blend: "source-over",
    scale: (w, h, dpr) => Math.min(dpr, Math.max(1, Math.sqrt(BACKING_PX / Math.max(1, w * h)))),
    lay(V) {
      if (V.W === W && V.H === H) return;
      const ow = W;
      const oh = H;
      W = V.W;
      H = V.H;
      const n = Math.round(clamp((W * H) / 2000, 180, 560));
      while (P.length < n) P.push(mk());
      if (P.length > n) P.length = n;
      if (ow && oh)
        for (const p of P) {
          p.x *= W / ow;
          p.y *= H / oh;
        }
      else for (const p of P) p.a = p.amb;
      order = new Int32Array(n);
      lv = new Int32Array(n);
    },
    draw(_V, c, t, dt) {
      if (dt) step(t, dt);
      if (!reducedMotion()) fall(c, t, dt);
      count.fill(0);
      const n = P.length;
      for (let i = 0; i < n; i++) {
        const q = P[i]!;
        const l = q.a < 0.01 ? -1 : Math.round(q.a * (0.75 + 0.25 * Math.sin(t * 3 + q.s * 60)) * LV);
        lv[i] = l;
        if (l > 0) count[q.col * (LV + 1) + Math.min(LV, l)]!++;
      }
      let o = 0;
      for (let k = 0; k < count.length; k++) {
        at[k] = o;
        o += count[k]!;
      }
      for (let i = 0; i < n; i++) {
        const l = lv[i]!;
        if (l > 0) order[at[P[i]!.col * (LV + 1) + Math.min(LV, l)]!++] = i;
      }
      let i = 0;
      for (let k = 0; k < count.length; k++) {
        const m = count[k]!;
        if (!m) continue;
        c.fillStyle = FILLS[(k / (LV + 1)) | 0]!;
        c.globalAlpha = (k % (LV + 1)) / LV;
        for (const end = i + m; i < end; i++) {
          const q = P[order[i]!]!;
          c.fillRect(q.x - q.sz / 2, q.y - q.sz / 2, q.sz, q.sz);
        }
      }
      c.globalAlpha = 1;
    },
  };
}

/** `home`: behind the Haven, which stands under his home's own sky. */
export function DeskSky({ home }: { home: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const mouse = useRef({ x: -1e4, y: -1e4 }).current;
  // The Desk's one asker for the sky: every page's own `useOutside` shares its answer.
  const away = useOutside().look, at = useHomeSky().look, look = home ? at : away;
  const sky = useRef({ look }).current;
  sky.look = look;
  const spec = useMemo(() => skySpec(mouse, sky), [mouse, sky]);
  useViz(ref, spec);
  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      mouse.x = e.clientX;
      mouse.y = e.clientY;
    };
    const onLeave = () => (mouse.x = mouse.y = -1e4);
    window.addEventListener("pointermove", onMove, { passive: true });
    document.addEventListener("pointerleave", onLeave);
    return () => {
      window.removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerleave", onLeave);
    };
  }, [mouse]);
  return <canvas ref={ref} className="desk__dust" aria-hidden="true" />;
}
