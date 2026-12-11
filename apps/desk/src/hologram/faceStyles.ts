// Concept (2026-12-11, Nikita): each Council member gets a face of light in its own style, all from the Admiral family
// (picked on the face-study page): Skippy is the Admiral; the others wear the Commodore, Pipe & wink, Dapper and kin.
/* eslint-disable */
type Kit = unknown;
type P = { open: number; happy: number; bL: number; bR: number; bY: number; curve: number; lean: number; mw: number; mo: number; lx: number; ly: number; wink: number };
const Z: P = { open: 1, happy: 0, bL: 0, bR: 0, bY: 0, curve: 0.35, lean: 0, mw: 1, mo: 0, lx: 0, ly: 0, wink: 0 };
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const W = 1024, H = 512, EX = [340, 684], EY = 214, MY = 338;
type Pt = [number, number];
function eyePts(cx: number, p: P, side: number, n = 40, scale = 1): Pt[] {
  const shut = side > 0 && p.wink > 0 ? 1 - p.wink : 1;
  const op = Math.max(0.04, p.open * shut);
  const ew = 78 * scale, top = 60 * op * scale, bot = 52 * op * scale * (1 - p.happy * 1.75);
  const out: Pt[] = [];
  for (let i = 0; i < n; i++) {
    const u = (i / n) * Math.PI * 2;
    const s = Math.sin(u);
    out.push([cx + Math.cos(u) * ew + p.lx * 0.25, EY + (s < 0 ? s * top : s * bot) + 4 * (1 - op)]);
  }
  return out;
}
function browPts(cx: number, p: P, side: number, n = 12): Pt[] {
  const a = side < 0 ? p.bL : p.bR, y0 = EY - 90 + p.bY;
  const out: Pt[] = [];
  for (let i = 0; i < n; i++) {
    const u = i / (n - 1) - 0.5;
    const x = u * 132, y = -Math.cos(u * 2.4) * 14;
    const r = a * side;
    out.push([cx + x * Math.cos(r) - y * Math.sin(r), y0 + x * Math.sin(r) + y * Math.cos(r) + (side < 0 ? -1 : 1) * 0]);
  }
  return out;
}
function mouthPts(p: P, n = 24, lower = false): Pt[] {
  const w = 82 * p.mw, out: Pt[] = [];
  for (let i = 0; i < n; i++) {
    const u = i / (n - 1) * 2 - 1;
    const bow = (1 - u * u) * p.curve * 34 * (lower ? 1 : 1);
    const open = lower ? (1 - u * u) * p.mo * 70 : -(1 - u * u) * p.mo * 6;
    out.push([512 + u * w, MY + bow + open - u * p.lean * 12]);
  }
  return out;
}
function poly(g: CanvasRenderingContext2D, pts: Pt[], close = false) {
  g.beginPath();
  pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  if (close) g.closePath();
}
function mouthShape(g: CanvasRenderingContext2D, p: P) {
  const up = mouthPts(p), lo = mouthPts(p, 24, true).reverse();
  poly(g, up.concat(lo), true);
}
const hex = (c: string, k = 1, a = 1) => {
  const n = parseInt(c.slice(1), 16);
  return `rgba(${Math.round(((n >> 16) & 255) * k)},${Math.round(((n >> 8) & 255) * k)},${Math.round((n & 255) * k)},${a})`;
};
const mixW = (c: string, w: number) => {
  const n = parseInt(c.slice(1), 16), f = (v: number) => Math.round(v + (255 - v) * w);
  return `rgb(${f((n >> 16) & 255)},${f((n >> 8) & 255)},${f(n & 255)})`;
};
const mixHex = (c: string, w: number) => {
  const n = parseInt(c.slice(1), 16), f = (v: number) => Math.round(v + (255 - v) * w);
  return "#" + ((f((n >> 16) & 255) << 16) | (f((n >> 8) & 255) << 8) | f(n & 255)).toString(16).padStart(6, "0");
};
function along(pts: Pt[], u: number): Pt {
  const f = (((u % 1) + 1) % 1) * (pts.length - 1), i = Math.floor(f), k = f - i;
  const a = pts[i]!, b = pts[Math.min(pts.length - 1, i + 1)]!;
  return [lerp(a[0], b[0], k), lerp(a[1], b[1], k)];
}

/* ---------------------------------------------------------------- styles: each draws light into `g` (emissive) */
type Ctx = CanvasRenderingContext2D;
type Style = { name: string; note: string; draw: (g: Ctx, p: P, c: string, t: number, k: Kit) => void };

const glowS = (g: Ctx, c: string, blur: number) => { g.shadowColor = c; g.shadowBlur = blur; };

function eyes(p: P, f: (cx: number, side: number, op: number) => void) {
  EX.forEach((cx, i) => { const side = i ? 1 : -1; f(cx, side, Math.max(0.04, p.open * (side > 0 ? 1 - p.wink : 1))); });
}

const pill = (g: Ctx, x: number, y: number, w: number, h: number, a: number, fill: string | CanvasGradient) => { g.save(); g.translate(x, y); g.rotate(a); g.fillStyle = fill; g.beginPath(); g.roundRect(-w / 2, -h / 2, w, h, Math.min(w, h) / 2); g.fill(); g.restore(); };
const pillGrad = (g: Ctx, c: string, h: number) => { const gr = g.createLinearGradient(0, -h / 2, 0, h / 2); gr.addColorStop(0, "#fff"); gr.addColorStop(1, mixW(c, 0.15)); return gr; };
const tache = (g: Ctx, my: number, lift: number, wig: number, span = 150, droop = 0) => {
  for (const s of [-1, 1]) {
    g.beginPath(); g.moveTo(512, my + 4);
    g.bezierCurveTo(512 + s * 40, my - 22 + wig, 512 + s * span * 0.7, my - 6 - lift + droop, 512 + s * span, my - 30 - lift + droop * 2);
    g.bezierCurveTo(512 + s * span * 1.17, my - 52 - lift + droop * 2, 512 + s * span, my - 72 - lift + droop * 2, 512 + s * span * 0.85, my - 56 - lift + droop * 2);
    g.bezierCurveTo(512 + s * span, my - 46 - lift + droop * 2, 512 + s * span, my - 26 - lift + droop, 512 + s * span * 0.75, my + 14 - lift * 0.5 + droop);
    g.bezierCurveTo(512 + s * 80, my + 26, 512 + s * 30, my + 22 + wig, 512, my + 18); g.fill();
  }
};
export const FACE_STYLES: Record<string, Style> = {
  admiral: {
    name: "The Admiral",
    note: "A monocle over one eye, a sly narrow eye on the other, and a curled handlebar moustache of light that lifts when he smiles.",
    draw(g, p, c, t) {
      g.lineCap = "round"; g.lineJoin = "round"; glowS(g, c, 18);
      const [l, r] = EX, opL = Math.max(0.1, p.open), opR = Math.max(0.05, p.open * (1 - p.wink));
      g.strokeStyle = mixW(c, 0.35); g.lineWidth = 6; g.beginPath(); g.arc(l, EY, 70, 0, Math.PI * 2); g.stroke();
      g.lineWidth = 2; g.globalAlpha = 0.6; g.beginPath(); g.moveTo(l + 50, EY + 50); g.quadraticCurveTo(l + 90, EY + 170, l + 40, EY + 260); g.stroke(); g.globalAlpha = 1;
      g.fillStyle = mixW(c, 0.5); g.beginPath(); g.ellipse(l + p.lx, EY + p.ly, 22, 22 * Math.min(1, opL), 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = "#fff"; g.beginPath(); g.arc(l + p.lx + 8, EY + p.ly - 8, 6, 0, Math.PI * 2); g.fill();
      g.strokeStyle = mixW(c, 0.35); g.lineWidth = 9;
      g.beginPath(); g.moveTo(r - 64, EY + 4); g.quadraticCurveTo(r, EY - 46 * opR - 6 + p.happy * 30, r + 64, EY - 2); g.stroke();
      if (opR > 0.3 && p.happy < 0.5) { g.fillStyle = mixW(c, 0.5); g.beginPath(); g.arc(r + p.lx, EY - 8 + p.ly * 0.5, 13, 0, Math.PI * 2); g.fill(); }
      g.lineWidth = 12; g.globalAlpha = 0.8;
      g.beginPath(); g.moveTo(l - 70, EY - 104 + p.bY - p.bL * 60); g.lineTo(l + 60, EY - 112 + p.bY + p.bL * 60); g.stroke();
      g.beginPath(); g.moveTo(r - 60, EY - 112 + p.bY + p.bR * 60); g.lineTo(r + 70, EY - 104 + p.bY - p.bR * 60); g.stroke(); g.globalAlpha = 1;
      const lift = p.curve * 22, wig = p.mo > 0.04 ? Math.sin(t * 14) * p.mo * 8 : 0, my = MY - 26;
      g.fillStyle = mixW(c, 0.35);
      for (const s of [-1, 1]) {
        g.beginPath(); g.moveTo(512, my + 4);
        g.bezierCurveTo(512 + s * 40, my - 22 + wig, 512 + s * 110, my - 6 - lift, 512 + s * 150, my - 30 - lift);
        g.bezierCurveTo(512 + s * 176, my - 52 - lift, 512 + s * 150, my - 72 - lift, 512 + s * 128, my - 56 - lift);
        g.bezierCurveTo(512 + s * 150, my - 46 - lift, 512 + s * 150, my - 26 - lift, 512 + s * 112, my + 14 - lift * 0.5);
        g.bezierCurveTo(512 + s * 80, my + 26, 512 + s * 30, my + 22 + wig, 512, my + 18); g.fill();
      }
      g.strokeStyle = mixW(c, 0.3); g.lineWidth = 6;
      if (p.mo > 0.04) { g.fillStyle = hex(c, 0.7, 0.8); g.beginPath(); g.ellipse(512, my + 56, 30, 8 + p.mo * 26, 0, 0, Math.PI * 2); g.fill(); }
      else { g.beginPath(); g.moveTo(482, my + 50); g.quadraticCurveTo(512, my + 50 + p.curve * 18, 542, my + 50 - p.lean * 8); g.stroke(); }
      g.shadowBlur = 0;
    },
  },
  commodore: {
    name: "The Commodore",
    note: "The Admiral's elder: heavy bushy brows, half-closed wise eyes and a big drooping walrus moustache that hides the mouth and bounces when he speaks.",
    draw(g, p, c, t) {
      g.lineCap = "round"; g.lineJoin = "round"; glowS(g, c, 18);
      eyes(p, (cx, side, op) => {
        const a = (side < 0 ? p.bL : p.bR) * side, lid = Math.min(1, op) * 0.6;
        if (p.happy > 0.5) { g.strokeStyle = mixW(c, 0.5); g.lineWidth = 10; g.beginPath(); g.arc(cx, EY + 30, 32, Math.PI * 1.15, Math.PI * 1.85); g.stroke(); }
        else { g.fillStyle = mixW(c, 0.55); g.beginPath(); g.ellipse(cx + p.lx * 0.6, EY + 10, 30, Math.max(4, 30 * lid), 0, 0, Math.PI); g.fill(); g.strokeStyle = mixW(c, 0.4); g.lineWidth = 6; g.beginPath(); g.moveTo(cx - 40, EY + 10); g.lineTo(cx + 40, EY + 10); g.stroke(); }
        g.fillStyle = hex(c, 1, 0.85);
        for (let k = 0; k < 6; k++) { const u = k / 5 - 0.5; g.beginPath(); g.ellipse(cx + u * 120, EY - 56 + p.bY + u * a * 80 * side * side - Math.cos(u * 3) * 10, 22, 12, u * 0.6 + a, 0, Math.PI * 2); g.fill(); }
      });
      const bounce = p.mo > 0.04 ? Math.sin(t * 14) * p.mo * 14 : 0;
      g.fillStyle = mixW(c, 0.35);
      for (const s of [-1, 1]) {
        g.beginPath(); g.moveTo(512, MY - 50 + bounce * 0.3);
        g.bezierCurveTo(512 + s * 60, MY - 70 + bounce, 512 + s * 150, MY - 40 - p.curve * 16, 512 + s * 170, MY + 50 - p.curve * 20 + bounce);
        g.bezierCurveTo(512 + s * 120, MY + 30 + bounce, 512 + s * 50, MY + 10 + bounce, 512, MY + 20 + bounce); g.fill();
      }
      g.strokeStyle = hex(c, 0.4, 0.9); g.lineWidth = 2;
      for (let k = -4; k <= 4; k++) { if (!k) continue; g.beginPath(); g.moveTo(512 + k * 14, MY - 40); g.quadraticCurveTo(512 + k * 26, MY, 512 + k * 34, MY + 24 + bounce); g.stroke(); }
      g.shadowBlur = 0;
    },
  },
  pipe: {
    name: "Pipe & wink",
    note: "One tall pillar eye and one always-cocked crescent, and a captain's pipe in the corner of his mouth trailing smoke made of nanites.",
    draw(g, p, c, t) {
      g.lineCap = "round"; glowS(g, c, 24);
      const [l, r] = EX, op = Math.max(0.06, p.open);
      if (p.happy > 0.5) { g.strokeStyle = "#fff"; g.lineWidth = 24; g.beginPath(); g.arc(l, EY + 44, 44, Math.PI * 1.2, Math.PI * 1.8); g.stroke(); }
      else { const h = Math.max(14, 132 * Math.min(1.1, op)); pill(g, l + p.lx * 0.5, EY + 10 + p.ly * 0.4, 50, h, p.bL * 0.9, pillGrad(g, c, h)); }
      g.strokeStyle = "#fff"; g.lineWidth = 18; g.beginPath(); g.arc(r, EY + 40 - p.bY * 0.3, 46, Math.PI * 1.15, Math.PI * 1.85); g.stroke();
      g.strokeStyle = mixW(c, 0.35); g.lineWidth = 12; g.beginPath(); g.moveTo(r - 50, EY - 66 + p.bY); g.quadraticCurveTo(r, EY - 100 + p.bY - 10, r + 54, EY - 70 + p.bY); g.stroke();
      g.lineWidth = 8;
      if (p.mo > 0.04) { g.fillStyle = hex(c, 0.75, 0.85); g.beginPath(); g.ellipse(486, MY + 4, 26, 5 + p.mo * 22, 0.1, 0, Math.PI * 2); g.fill(); }
      else { g.beginPath(); g.moveTo(446, MY - 4); g.quadraticCurveTo(500, MY + 10 + p.curve * 16, 560, MY - 2); g.stroke(); }
      g.strokeStyle = mixW(c, 0.3); g.lineWidth = 9; g.beginPath(); g.moveTo(556, MY); g.lineTo(700, MY + 30); g.stroke();
      g.fillStyle = hex(c, 0.9, 0.9); g.beginPath(); g.moveTo(690, MY - 30); g.lineTo(760, MY - 30); g.quadraticCurveTo(760, MY + 44, 724, MY + 44); g.quadraticCurveTo(690, MY + 44, 690, MY - 30); g.fill();
      for (let i = 0; i < 12; i++) { const f = (t * 0.25 + i / 12) % 1; g.globalAlpha = (1 - f) * 0.8; g.fillStyle = "#fff"; g.beginPath(); g.arc(725 + f * 120 + Math.sin(f * 9 + i) * 16 * f, MY - 36 - f * 200, 3 + f * 6, 0, Math.PI * 2); g.fill(); }
      g.globalAlpha = 1; g.shadowBlur = 0;
    },
  },
  dapper: {
    name: "Dapper",
    note: "A monocle on the right, a pencil moustache, a cocked brow and a quick sideways smirk. The Admiral, younger and sharper.",
    draw(g, p, c) {
      g.lineCap = "round"; glowS(g, c, 18);
      const [l, r] = EX;
      g.strokeStyle = mixW(c, 0.35); g.lineWidth = 6; g.beginPath(); g.arc(r, EY, 66, 0, Math.PI * 2); g.stroke();
      g.lineWidth = 2; g.globalAlpha = 0.6; g.beginPath(); g.moveTo(r - 46, EY + 46); g.quadraticCurveTo(r - 100, EY + 170, r - 30, EY + 270); g.stroke(); g.globalAlpha = 1;
      eyes(p, (cx, side, op) => {
        if (p.happy > 0.5) { g.strokeStyle = mixW(c, 0.5); g.lineWidth = 10; g.beginPath(); g.arc(cx, EY + 28, 32, Math.PI * 1.15, Math.PI * 1.85); g.stroke(); return; }
        pill(g, cx + p.lx * 0.6, EY + p.ly * 0.4, 34, Math.max(6, 58 * Math.min(1.2, op)), 0, side > 0 ? "#fff" : mixW(c, 0.5));
      });
      g.strokeStyle = mixW(c, 0.35); g.lineWidth = 10;
      g.beginPath(); g.moveTo(l - 54, EY - 82 + p.bY - p.bL * 60); g.lineTo(l + 50, EY - 84 + p.bY + p.bL * 60); g.stroke();
      g.beginPath(); g.moveTo(r - 50, EY - 100 + p.bY + p.bR * 60 - 10); g.quadraticCurveTo(r, EY - 128 + p.bY, r + 54, EY - 100 + p.bY - p.bR * 60); g.stroke();
      g.lineWidth = 7; g.beginPath(); g.moveTo(438, MY - 30 - p.curve * 6); g.quadraticCurveTo(470, MY - 40, 504, MY - 32); g.moveTo(520, MY - 32); g.quadraticCurveTo(554, MY - 40, 586, MY - 30 - p.curve * 6); g.stroke();
      g.lineWidth = 8;
      if (p.mo > 0.04) { g.fillStyle = hex(c, 0.75, 0.85); g.beginPath(); g.ellipse(526, MY + 4, 30, 5 + p.mo * 24, -0.15, 0, Math.PI * 2); g.fill(); }
      else { g.beginPath(); g.moveTo(474, MY + 2); g.quadraticCurveTo(520, MY + 8 + p.curve * 14, 566, MY - 12 - p.curve * 12); g.stroke(); }
      g.shadowBlur = 0;
    },
  },
  halfmoons: {
    name: "Half-moons",
    note: "Half-moon reading glasses sitting low, heavy-lidded pillar eyes peering over the top, and a thin knowing smirk.",
    draw(g, p, c) {
      g.lineCap = "round"; glowS(g, c, 22);
      eyes(p, (cx, side, op) => {
        const lid = 0.55 + (1 - p.open) * 0.3, h = Math.max(12, 90 * op), x = cx + p.lx * 0.5, y = EY - 6 + p.ly * 0.3;
        if (p.happy > 0.5) { g.strokeStyle = "#fff"; g.lineWidth = 20; g.beginPath(); g.arc(x, y + 30, 40, Math.PI * 1.2, Math.PI * 1.8); g.stroke(); return; }
        g.save(); g.beginPath(); g.rect(x - 60, y - h / 2 + h * (lid - 0.5) * 0.6, 120, h); g.clip(); pill(g, x, y, 54, h, 0, pillGrad(g, c, h)); g.restore();
        g.strokeStyle = mixW(c, 0.35); g.lineWidth = 7; g.beginPath(); g.moveTo(x - 36, y - h / 2 + h * (lid - 0.5) * 0.6 - 4 + (side < 0 ? p.bL : p.bR) * side * 20); g.lineTo(x + 36, y - h / 2 + h * (lid - 0.5) * 0.6 - 4 - (side < 0 ? p.bL : p.bR) * side * 20); g.stroke();
      });
      g.strokeStyle = mixW(c, 0.3); g.lineWidth = 5; g.fillStyle = hex(c, 1, 0.1);
      for (const cx of EX) { g.beginPath(); g.moveTo(cx - 76, EY + 62); g.lineTo(cx + 76, EY + 62); g.quadraticCurveTo(cx + 76, EY + 140, cx, EY + 140); g.quadraticCurveTo(cx - 76, EY + 140, cx - 76, EY + 62); g.fill(); g.stroke(); }
      g.beginPath(); g.moveTo(EX[0]! + 76, EY + 70); g.quadraticCurveTo(512, EY + 50, EX[1]! - 76, EY + 70); g.stroke();
      g.lineWidth = 7; g.strokeStyle = mixW(c, 0.4);
      if (p.mo > 0.04) { g.fillStyle = hex(c, 0.7, 0.8); g.beginPath(); g.ellipse(530, MY + 30, 34, 6 + p.mo * 22, -0.1, 0, Math.PI * 2); g.fill(); }
      else { g.beginPath(); g.moveTo(470, MY + 30); g.quadraticCurveTo(530, MY + 34 + p.curve * 10, 580, MY + 18 - p.curve * 14); g.stroke(); }
      g.shadowBlur = 0;
    },
  },
  aviator: {
    name: "Aviator",
    note: "Thick round aviator goggles with glints and a strap, slit eyes inside that widen and squint, and a small confident smile.",
    draw(g, p, c) {
      g.lineCap = "round"; glowS(g, c, 18);
      g.strokeStyle = mixW(c, 0.25); g.lineWidth = 16; for (const cx of EX) { g.beginPath(); g.arc(cx, EY, 82, 0, Math.PI * 2); g.stroke(); }
      g.lineWidth = 10; g.globalAlpha = 0.6; g.beginPath(); g.moveTo(EX[0]! - 90, EY); g.lineTo(80, EY - 20); g.moveTo(EX[1]! + 90, EY); g.lineTo(944, EY - 20); g.moveTo(EX[0]! + 84, EY - 10); g.lineTo(EX[1]! - 84, EY - 10); g.stroke(); g.globalAlpha = 1;
      g.fillStyle = hex(c, 1, 0.1); for (const cx of EX) { g.beginPath(); g.arc(cx, EY, 72, 0, Math.PI * 2); g.fill(); }
      g.strokeStyle = "rgba(255,255,255,.6)"; g.lineWidth = 6; for (const cx of EX) { g.beginPath(); g.arc(cx, EY, 58, Math.PI * 1.1, Math.PI * 1.35); g.stroke(); }
      eyes(p, (cx, side, op) => {
        const a = (side < 0 ? p.bL : p.bR) * side;
        if (p.happy > 0.5) { g.strokeStyle = "#fff"; g.lineWidth = 12; g.beginPath(); g.arc(cx, EY + 26, 34, Math.PI * 1.2, Math.PI * 1.8); g.stroke(); return; }
        pill(g, cx + p.lx * 0.6, EY + p.ly * 0.4, 84, Math.max(6, 30 * Math.min(1.3, op)), a * 0.6, mixW(c, 0.55));
      });
      g.strokeStyle = mixW(c, 0.4); g.lineWidth = 8;
      if (p.mo > 0.04) { g.fillStyle = hex(c, 0.8, 0.85); g.beginPath(); g.moveTo(470, MY); g.quadraticCurveTo(512, MY + 8, 560, MY - 10); g.quadraticCurveTo(520, MY + 30 + p.mo * 50, 470, MY); g.fill(); g.stroke(); }
      else { g.beginPath(); g.moveTo(466, MY + 4); g.quadraticCurveTo(512, MY + 10 + p.curve * 22, 562, MY - 8 - p.curve * 6); g.stroke(); }
      g.shadowBlur = 0;
    },
  },
  chops: {
    name: "Mutton chops",
    note: "Big curved sideburns of light framing the face, small oval eyes, and a wide laugh. Jolly old sea dog.",
    draw(g, p, c, t) {
      g.lineCap = "round"; g.lineJoin = "round"; glowS(g, c, 18);
      g.fillStyle = hex(c, 0.9, 0.7); g.strokeStyle = mixW(c, 0.3); g.lineWidth = 3;
      for (const s of [-1, 1]) {
        const x0 = 512 + s * 330;
        g.beginPath(); g.moveTo(x0, EY - 70); g.bezierCurveTo(x0 + s * 20, EY + 60, x0 - s * 10, MY + 30, x0 - s * 120, MY + 70 + Math.sin(t * 2) * 2);
        g.bezierCurveTo(x0 - s * 80, MY + 10, x0 - s * 60, EY + 60, x0 - s * 50, EY - 60); g.closePath(); g.fill(); g.stroke();
        for (let k = 0; k < 4; k++) { g.globalAlpha = 0.6; g.beginPath(); g.moveTo(x0 - s * (10 + k * 12), EY - 40 + k * 30); g.quadraticCurveTo(x0 - s * (20 + k * 14), EY + 40 + k * 30, x0 - s * (40 + k * 20), MY + k * 12); g.stroke(); g.globalAlpha = 1; }
      }
      eyes(p, (cx, side, op) => {
        if (p.happy > 0.5) { g.strokeStyle = mixW(c, 0.5); g.lineWidth = 12; g.beginPath(); g.arc(cx, EY + 30, 34, Math.PI * 1.15, Math.PI * 1.85); g.stroke(); return; }
        g.fillStyle = mixW(c, 0.55); g.beginPath(); g.ellipse(cx + p.lx * 0.6, EY + p.ly * 0.5, 26, Math.max(4, 34 * Math.min(1.2, op)), 0, 0, Math.PI * 2); g.fill();
        g.strokeStyle = mixW(c, 0.35); g.lineWidth = 12; const a = (side < 0 ? p.bL : p.bR) * side;
        g.beginPath(); g.moveTo(cx - 44, EY - 70 + p.bY - a * 40); g.quadraticCurveTo(cx, EY - 90 + p.bY, cx + 44, EY - 70 + p.bY + a * 40); g.stroke();
      });
      g.strokeStyle = mixW(c, 0.4); g.lineWidth = 8; g.fillStyle = hex(c, 0.75, 0.85);
      const w = 90 * p.mw, open = Math.max(p.mo, p.curve > 0.8 ? 0.4 : 0);
      if (open > 0.04) { g.beginPath(); g.moveTo(512 - w, MY - 4); g.quadraticCurveTo(512, MY + 6, 512 + w, MY - 4); g.quadraticCurveTo(512, MY + 30 + open * 80, 512 - w, MY - 4); g.fill(); g.stroke(); }
      else { g.beginPath(); g.moveTo(512 - w, MY - 4); g.quadraticCurveTo(512, MY + 6 + p.curve * 40, 512 + w, MY - 4 - p.lean * 14); g.stroke(); }
      g.shadowBlur = 0;
    },
  },
  spectacles: {
    name: "Spectacles",
    note: "Round wire spectacles of light, small bright eyes behind them, a single bushy brow and a pursed mouth. The scholar.",
    draw(g, p, c) {
      g.lineCap = "round"; glowS(g, c, 16);
      g.strokeStyle = mixW(c, 0.3); g.lineWidth = 5;
      for (const cx of EX) { g.beginPath(); g.arc(cx, EY + 6, 74, 0, Math.PI * 2); g.stroke(); }
      g.beginPath(); g.moveTo(EX[0]! + 74, EY - 6); g.quadraticCurveTo(512, EY - 30, EX[1]! - 74, EY - 6); g.stroke();
      g.globalAlpha = 0.5; g.beginPath(); g.moveTo(EX[0]! - 74, EY); g.lineTo(EX[0]! - 210, EY - 30); g.moveTo(EX[1]! + 74, EY); g.lineTo(EX[1]! + 210, EY - 30); g.stroke(); g.globalAlpha = 1;
      g.strokeStyle = "rgba(255,255,255,.5)"; g.lineWidth = 3; for (const cx of EX) { g.beginPath(); g.arc(cx, EY + 6, 60, Math.PI * 1.15, Math.PI * 1.4); g.stroke(); }
      eyes(p, (cx, side, op) => {
        if (p.happy > 0.5) { g.strokeStyle = mixW(c, 0.4); g.lineWidth = 10; g.beginPath(); g.arc(cx, EY + 34, 30, Math.PI * 1.15, Math.PI * 1.85); g.stroke(); return; }
        g.fillStyle = mixW(c, 0.55); g.beginPath(); g.ellipse(cx + p.lx * 0.7, EY + 8 + p.ly * 0.5, 18, Math.max(3, 22 * Math.min(1.2, op)), 0, 0, Math.PI * 2); g.fill();
      });
      g.strokeStyle = mixW(c, 0.35); g.lineWidth = 18;
      g.beginPath(); g.moveTo(EX[0]! - 70, EY - 98 + p.bY - p.bL * 50); g.bezierCurveTo(EX[0]!, EY - 130 + p.bY, 470, EY - 96 + p.bY + p.bL * 30, 512, EY - 104 + p.bY);
      g.bezierCurveTo(554, EY - 96 + p.bY + p.bR * 30, EX[1]!, EY - 130 + p.bY, EX[1]! + 70, EY - 98 + p.bY - p.bR * 50); g.stroke();
      g.lineWidth = 8;
      if (p.mo > 0.04) { g.fillStyle = hex(c, 0.7, 0.8); g.beginPath(); g.ellipse(512, MY + 10, 18 + p.mo * 10, 8 + p.mo * 26, 0, 0, Math.PI * 2); g.fill(); g.stroke(); }
      else { g.beginPath(); g.moveTo(490, MY + 6); g.quadraticCurveTo(512, MY + 6 + p.curve * 20, 534, MY + 6 - p.lean * 10); g.stroke(); }
      g.shadowBlur = 0;
    },
  },
  pillarsBrowed: {
    name: "Pillars, browed",
    note: "The pillar eyes with slanted bar brows and a sliver of a mouth, so the brows carry the mood the pillars can't.",
    draw(g, p, c, t) {
      glowS(g, c, 30); g.lineCap = "round";
      eyes(p, (cx, side, op) => {
        const x = cx + side * 6 + p.lx * 0.5, y = EY + 16 + p.ly * 0.4, a = (side < 0 ? p.bL : p.bR) * side;
        if (p.happy > 0.5) { g.strokeStyle = "#fff"; g.lineWidth = 28; g.beginPath(); g.arc(x, y + 40, 46, Math.PI * 1.2, Math.PI * 1.8); g.stroke(); }
        else { const h = Math.max(14, 130 * Math.min(1.1, op)); pill(g, x, y, 50, h, 0, pillGrad(g, c, h)); }
        g.strokeStyle = mixW(c, 0.35); g.lineWidth = 14;
        g.beginPath(); g.moveTo(x - 50, y - 100 + p.bY - a * 70); g.lineTo(x + 50, y - 100 + p.bY + a * 70); g.stroke();
      });
      g.strokeStyle = mixW(c, 0.4); g.lineWidth = 7;
      if (p.mo > 0.04) { g.fillStyle = hex(c, 0.8, 0.85); g.beginPath(); g.ellipse(512, MY + 12, 34 * p.mw + 6, 5 + p.mo * 26 * (0.6 + 0.4 * Math.sin(t * 14)), 0, 0, Math.PI * 2); g.fill(); }
      else { g.beginPath(); g.moveTo(480, MY + 10); g.quadraticCurveTo(512, MY + 10 + p.curve * 22, 544, MY + 10 - p.lean * 10); g.stroke(); }
      g.shadowBlur = 0;
    },
  },
  nanitePillars: {
    name: "Nanite pillars",
    note: "Pillar eyes built from a stack of glowing nanite dots that stream upward, and a mouth of drifting particles.",
    draw(g, p, c, t) {
      glowS(g, c, 16);
      eyes(p, (cx, side, op) => {
        const x = cx + side * 8 + p.lx * 0.5, y = EY + 12 + p.ly * 0.4, h = Math.max(10, 140 * Math.min(1.1, op)) * (p.happy > 0.5 ? 0.35 : 1);
        const a = (side < 0 ? p.bL : p.bR) * side * -1.0;
        for (let i = 0; i < 26; i++) {
          const f = ((i / 26 + t * 0.25) % 1), yy = (f - 0.5) * h, w = 22 * Math.sqrt(Math.max(0, 1 - Math.pow((f - 0.5) * 2, 6)));
          for (let k = -1; k <= 1; k++) {
            const xx = k * w * 0.7 + Math.sin(t * 2 + i + k) * 3, X = x + xx * Math.cos(a) - yy * Math.sin(a), Y = y + xx * Math.sin(a) + yy * Math.cos(a) + (p.happy > 0.5 ? -Math.abs(xx) * 0.0 + (k === 0 ? -14 : 0) : 0);
            g.fillStyle = k === 0 ? "#fff" : mixW(c, 0.35); g.globalAlpha = 0.5 + 0.5 * Math.sin(f * Math.PI);
            g.beginPath(); g.arc(X, Y, k === 0 ? 7 : 5, 0, Math.PI * 2); g.fill();
          }
        }
        g.globalAlpha = 1;
      });
      const n = 14, w = 110 * p.mw;
      for (let i = 0; i < n; i++) {
        const u = i / (n - 1) * 2 - 1, x = 512 + u * w / 2, y = MY + 10 + (1 - u * u) * p.curve * 26 + (p.mo > 0.04 ? Math.sin(t * 13 + i) * p.mo * 26 : Math.sin(t * 2 + i) * 2);
        g.fillStyle = mixW(c, 0.4); g.globalAlpha = 0.5 + 0.5 * Math.abs(Math.sin(t * 3 + i)); g.beginPath(); g.arc(x, y, 5, 0, Math.PI * 2); g.fill();
      }
      g.globalAlpha = 1; g.shadowBlur = 0;
    },
  },
  oldSalt: {
    name: "Old Salt",
    note: "An eye patch outlined in light with its strap, one tall pillar eye, and a crooked grin. A weathered captain.",
    draw(g, p, c, t) {
      g.lineCap = "round"; g.lineJoin = "round"; glowS(g, c, 20);
      const [l, r] = EX;
      g.strokeStyle = mixW(c, 0.35); g.lineWidth = 4; g.fillStyle = hex(c, 0.6, 0.25);
      g.beginPath(); g.moveTo(l - 70, EY - 50); g.quadraticCurveTo(l, EY - 70 + p.bY, l + 70, EY - 46); g.quadraticCurveTo(l + 70, EY + 60, l, EY + 70); g.quadraticCurveTo(l - 70, EY + 60, l - 70, EY - 50); g.fill(); g.stroke();
      g.lineWidth = 3; g.beginPath(); g.moveTo(l - 70, EY - 40); g.lineTo(l - 230, EY - 120); g.moveTo(l + 70, EY - 44); g.quadraticCurveTo(512, EY - 150, r + 260, EY - 160); g.stroke();
      const op = Math.max(0.06, p.open), a = -p.bR * 1.1;
      if (p.happy > 0.5) { g.strokeStyle = "#fff"; g.lineWidth = 26; g.beginPath(); g.arc(r, EY + 46, 46, Math.PI * 1.2, Math.PI * 1.8); g.stroke(); }
      else { const h = Math.max(14, 140 * Math.min(1.1, op * (1 - p.wink))); pill(g, r + p.lx * 0.5, EY + 6 + p.ly * 0.4, 52, h, a, pillGrad(g, c, h)); }
      g.strokeStyle = mixW(c, 0.4); g.lineWidth = 9;
      if (p.mo > 0.04) { g.fillStyle = hex(c, 0.75, 0.8); g.beginPath(); g.moveTo(430, MY - 8); g.quadraticCurveTo(512, MY + 10 + p.curve * 20, 600, MY - 22); g.quadraticCurveTo(530, MY + 40 + p.mo * 60, 430, MY - 8); g.fill(); g.stroke(); }
      else { g.beginPath(); g.moveTo(430, MY - 4 + p.curve * 6); g.quadraticCurveTo(512, MY + 10 + p.curve * 26, 600, MY - 20 - p.curve * 10); g.stroke(); }
      g.shadowBlur = 0; void t;
    },
  },
  pillars: {
    name: "Pillar eyes",
    note: "Two tall capsules of light that lean together to scowl, bow into arches to smile and squash to blink. No mouth until he talks, then a row of pulsing dots.",
    draw(g, p, c, t) {
      glowS(g, c, 34); g.lineCap = "round";
      eyes(p, (cx, side, op) => {
        const a = (side < 0 ? p.bL : p.bR) * side * -1.1, x = cx + side * 10 + p.lx * 0.5;
        g.save(); g.translate(x, EY + 10 + p.ly * 0.4); g.rotate(a);
        if (p.happy > 0.5) { g.strokeStyle = "#fff"; g.lineWidth = 30; g.beginPath(); g.arc(0, 40, 50, Math.PI * 1.2, Math.PI * 1.8); g.stroke(); g.restore(); return; }
        const h = Math.max(14, 150 * Math.min(1.1, op)), gr = g.createLinearGradient(0, -h / 2, 0, h / 2); gr.addColorStop(0, "#fff"); gr.addColorStop(1, mixW(c, 0.15));
        g.fillStyle = gr; g.beginPath(); g.roundRect(-27, -h / 2, 54, h, 27); g.fill();
        g.restore();
      });
      if (p.mo > 0.04) { g.fillStyle = mixW(c, 0.4); g.shadowBlur = 18; for (let i = 0; i < 5; i++) { const r = 5 + Math.abs(Math.sin(t * 12 + i * 1.3)) * p.mo * 14; g.beginPath(); g.arc(512 + (i - 2) * 34, MY + 10, r, 0, Math.PI * 2); g.fill(); } }
      else if (p.curve > 0.6) { g.strokeStyle = hex(c, 1, 0.6); g.lineWidth = 6; g.beginPath(); g.arc(512, MY - 20, 30, 0.25 * Math.PI, 0.75 * Math.PI); g.stroke(); }
      g.shadowBlur = 0;
    },
  },
  visor: {
    name: "Visor bar",
    note: "One sweeping band of light instead of two eyes, with two bright points gliding inside it. It bends up to smile and pinches to frown.",
    draw(g, p, c, t) {
      const op = Math.max(0.08, p.open), bend = -p.happy * 60 + (p.bL - p.bR) * 40, tl = p.bL * 120, tr = -p.bR * 120;
      const P0: Pt = [222, EY + 6 - tl], P2: Pt = [802, EY + 6 - tr], C1: Pt = [512, EY - 20 + bend];
      const q = (u: number): Pt => [(1 - u) ** 2 * P0[0] + 2 * (1 - u) * u * C1[0] + u * u * P2[0], (1 - u) ** 2 * P0[1] + 2 * (1 - u) * u * C1[1] + u * u * P2[1]];
      g.lineCap = "round"; glowS(g, c, 26);
      g.strokeStyle = hex(c, 1, 0.3); g.lineWidth = 70 * op; g.beginPath(); g.moveTo(...P0); g.quadraticCurveTo(...C1, ...P2); g.stroke();
      g.strokeStyle = mixW(c, 0.2); g.lineWidth = 3; g.stroke();
      g.fillStyle = "#fff"; g.shadowBlur = 34;
      for (const [k, u0] of [0.24, 0.76].entries()) {
        if (k === 1 && p.wink > 0.5) continue;
        const [x, y] = q(u0 + p.lx * 0.004 + Math.sin(t * 0.5) * 0.01);
        g.beginPath(); g.ellipse(x, y, 26, Math.max(4, 26 * op), 0, 0, Math.PI * 2); g.fill();
      }
      g.shadowBlur = 18;
      const n = 7, w = 120 * p.mw;
      for (let i = 0; i < n; i++) {
        const u = i / (n - 1) * 2 - 1, x = 512 + u * w / 2, y = MY + 10 + (1 - u * u) * p.curve * 26;
        const h = 8 + (p.mo > 0.04 ? Math.abs(Math.sin(t * 13 + i * 1.7)) * p.mo * 80 : 0);
        g.fillStyle = mixW(c, 0.4); g.beginPath(); g.roundRect(x - 6, y - h / 2, 12, h, 6); g.fill();
      }
      g.shadowBlur = 0;
    },
  },
};
/** Which face each member wears (by personality): the Admiral for Skippy, his family for the Council. */
export const STYLE_OF: Record<string, keyof typeof FACE_STYLES> = {
  kernel: "admiral", boiler: "commodore", breakroom: "pipe", exchange: "dapper", archive: "halfmoons", foundry: "aviator",
  green: "chops", spire: "spectacles", relay: "pillarsBrowed", workshop: "nanitePillars", studio: "oldSalt", annex: "visor", haven: "pillars",
};
/** Styles with motion of their own (smoke, streaming nanites), redrawn on a slow clock even when the face holds. */
export const ANIMATED = new Set<string>(["pipe", "nanitePillars", "visor"]);
const MOOD: Record<string, Partial<P>> = {
  listening: {}, thinking: { lx: 18, ly: -14, bL: 0.08, bR: -0.24, bY: -6, curve: 0.05, lean: 0.6, mw: 0.7 },
  smug: { open: 0.62, bL: -0.04, bR: 0.22, curve: 0.55, lean: 0.7, lx: -8 }, laughing: { happy: 1, curve: 1, mo: 0.4, bY: -8 },
  annoyed: { open: 0.55, bL: 0.22, bR: -0.22, bY: 6, curve: -0.35, mw: 0.8 }, unimpressed: { open: 0.5, bL: 0.05, bR: -0.05, curve: -0.1, mw: 0.6 },
  grin: { curve: 1, mw: 1.2, happy: 0.2 }, sly: { open: 0.6, lx: 14, curve: 0.4, lean: 0.8, bR: 0.2 }, attentive: { open: 1.1, bY: -10, curve: 0.2 },
  focused: { open: 0.75, bL: 0.12, bR: -0.12, curve: 0, mw: 0.6 }, poised: { open: 0.85, curve: 0.3, bY: -2 },
  pedant: { open: 0.8, bL: -0.05, bR: 0.25, bY: -6, curve: 0.1, lean: 0.3 }, dreamy: { open: 0.6, ly: -10, lx: 10, curve: 0.45, happy: 0.2 },
  wink: { wink: 1, curve: 0.75, lean: 0.4, bR: 0.1 }, squint: { open: 0.4, curve: 0.3 }, warm: { open: 0.85, happy: 0.45, curve: 0.85, bY: -4 },
  deadpan: { open: 0.7, curve: 0, mw: 0.7 },
};
const VEIL = "#646a75";
/**
 * Draws one member's face in its style into two canvases the same size as the face cap's: `base` (the cap's map: a
 * veil in the head's own tone that hides the painted face and fades at its edge, with the features' shapes) and `glow`
 * (its emissive map: the features as light, on black). `open` is the mouth (0 to 1), `blink` 0 open to 1 shut, and
 * `lx`/`ly` where the eyes slide to, in the face's 1024 × 512 pixels.
 */
const work: { c?: HTMLCanvasElement } = {};
export function drawStyled(base: Ctx, glow: Ctx, style: string, face: string, open: number, blink: number, lx: number, ly: number, colour: string, t: number) {
  const W2 = base.canvas.width, H2 = base.canvas.height;
  const c = (work.c ??= document.createElement("canvas"));
  if (c.width !== W) { c.width = W; c.height = H; }
  const g = c.getContext("2d")!;
  g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, W, H); g.globalAlpha = 1; g.globalCompositeOperation = "source-over"; g.shadowBlur = 0; g.filter = "none";
  const p = { ...Z, ...(MOOD[face] ?? {}) } as P;
  p.mo = Math.max(p.mo * 0.6, Math.min(1, open));
  p.open *= 1 - Math.min(1, blink) * 0.96;
  p.lx += lx * 0.5; p.ly += ly * 0.5;
  // round 10: features in a near-white of the member's colour, so they stand out against its nebula
  (FACE_STYLES[style] ?? FACE_STYLES.admiral!).draw(g, p, mixHex(colour, 0.85), t, null);
  g.shadowBlur = 0; g.globalAlpha = 1;
  glow.save(); glow.setTransform(1, 0, 0, 1, 0, 0); glow.globalCompositeOperation = "source-over"; glow.fillStyle = "#000"; glow.fillRect(0, 0, W2, H2);
  // round 9 (Nikita: the face read as "a white mask on an opaque wireframe head ... disconnected"): no veil at all. The
  // face is only light, added onto the glass head, with a sparse scatter of nanite dots around it that fades out
  // toward the cap's edge, so the features sit IN the head's own nanite skin rather than on a disc over it.
  glow.save(); glow.globalCompositeOperation = "lighter";
  // round 10 (Nikita: faces hard to see; "some kind of glowing nebula ... in the colour of whatever they're supposed to
  // be ... like a neuron, or something gaseous"): a soft cloud of the member's own colour behind the features, a few
  // lobes drifting about a bright soma, with fine dendrites reaching out into the head, so the light face reads
  // against it. Each member's lobes sit differently (seeded by its colour).
  { let sd = 3 + parseInt(colour.slice(1), 16) % 9973; const rr = () => ((sd = (sd * 16807) % 2147483647), (sd - 1) / 2147483646);
    const cx = W2 / 2, cy = H2 * 0.42, tt = t * 0.00025;
    glow.filter = `blur(${Math.max(3, Math.round(W2 / 40))}px)`;
    for (let i = 0; i < 7; i++) { const a = rr() * 6.28 + Math.sin(tt + i) * 0.4, d = (0.16 + rr() * 0.2) * W2, r = (0.12 + rr() * 0.14) * W2;
      const x = cx + Math.cos(a) * d, y = cy + Math.sin(a) * d * 0.55;
      const gg = glow.createRadialGradient(x, y, 0, x, y, r); gg.addColorStop(0, hex(colour, 1, 0.4)); gg.addColorStop(0.5, hex(colour, 1, 0.16)); gg.addColorStop(1, hex(colour, 1, 0));
      glow.fillStyle = gg; glow.fillRect(0, 0, W2, H2); }
    glow.filter = "none";
    glow.strokeStyle = hex(colour, 1, 0.22); glow.lineWidth = Math.max(1, W2 / 400);
    for (let i = 0; i < 9; i++) { let x = cx + (rr() - 0.5) * W2 * 0.2, y = cy + (rr() - 0.5) * H2 * 0.2, a = rr() * 6.28;
      glow.beginPath(); glow.moveTo(x, y);
      for (let s = 0; s < 6; s++) { a += (rr() - 0.5) * 0.9; x += Math.cos(a) * W2 * 0.06; y += Math.sin(a) * H2 * 0.08; glow.lineTo(x, y); }
      glow.stroke(); } }
  { let sd = 7; const rr = () => ((sd = (sd * 16807) % 2147483647), (sd - 1) / 2147483646);
    for (let i = 0; i < 260; i++) { const x = rr(), y = rr(); const dx = (x - 0.5) / 0.5, dy = (y - 0.36) / 0.55; const f = 1 - Math.min(1, Math.hypot(dx, dy));
      if (f <= 0) continue; const tw = 0.55 + 0.45 * Math.sin(t * 0.0012 + i * 1.7);
      glow.fillStyle = hex(colour, 1, 0.22 * f * tw); glow.beginPath(); glow.arc(x * W2, y * H2, Math.max(1, W2 / 360) * (0.6 + rr()), 0, Math.PI * 2); glow.fill(); } }
  glow.restore();
  // the Senate sees these faces small (a head is ~100px across), so the thin lines of light would average away to grey
  // in the texture's mipmaps: a wide soft bloom under them keeps the face reading as light at any size
  glow.globalCompositeOperation = "lighter";
  glow.filter = `blur(${Math.max(2, Math.round(W2 / 70))}px)`; glow.globalAlpha = 0.5; glow.drawImage(c, 0, 0, W2, H2);
  glow.filter = `blur(${Math.max(1, Math.round(W2 / 200))}px)`; glow.globalAlpha = 1; glow.drawImage(c, 0, 0, W2, H2);
  glow.filter = "none"; glow.drawImage(c, 0, 0, W2, H2); glow.restore();
  if (base === glow) return;
  base.save(); base.setTransform(1, 0, 0, 1, 0, 0); base.clearRect(0, 0, W2, H2);
  base.translate(W2 / 2, H2 * 0.36); base.scale(1.25, 1);
  const gr = base.createRadialGradient(0, 0, H2 * 0.25, 0, 0, H2 * 0.85);
  gr.addColorStop(0, hex(VEIL, 1, 1)); gr.addColorStop(0.7, hex(VEIL, 1, 0.96)); gr.addColorStop(1, hex(VEIL, 1, 0));
  base.fillStyle = gr; base.fillRect(-W2, -H2, W2 * 2, H2 * 2);
  base.setTransform(1, 0, 0, 1, 0, 0); base.globalAlpha = 1;
  base.globalCompositeOperation = "lighter";
  base.filter = `blur(${Math.max(2, Math.round(W2 / 70))}px)`; base.globalAlpha = 0.8; base.drawImage(c, 0, 0, W2, H2);
  base.filter = "none"; base.globalAlpha = 1; base.globalCompositeOperation = "source-over"; base.drawImage(c, 0, 0, W2, H2); base.restore();
}
