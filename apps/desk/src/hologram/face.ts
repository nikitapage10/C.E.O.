import type { Face } from "./persona.ts";

/**
 * Skippy's face on a call (#481), drawn on a 1024×512 canvas that wraps the front of his head (holoScene.ts). The
 * model's own face is painted into its texture, so this redraws it in the same style (almond eyes under a heavy lash
 * line, big dark irises, thick brows) and lets it move: the brows, lids and mouth follow his expression and the mouth
 * opens with his voice (`open`, 0 to 1).
 */
export const FACE_W = 1024;
export const FACE_H = 512;

const SKIN = "#e3e7ee";
const INK = "#11141c";
const EX = [340, 684] as const;
const EY = 212;

type Ctx = CanvasRenderingContext2D;

function base(g: Ctx) {
  g.clearRect(0, 0, FACE_W, FACE_H);
  // Opaque in the middle to cover the painted face, fading out at the edges so the seam never shows.
  const gr = g.createRadialGradient(512, 256, 120, 512, 256, 470);
  gr.addColorStop(0, SKIN);
  gr.addColorStop(0.78, SKIN);
  gr.addColorStop(1, "rgba(227,231,238,0)");
  g.fillStyle = gr;
  g.fillRect(0, 0, FACE_W, FACE_H);
}

/** The modifiers drawFace was given (the Senate's blinks and eye-rolls, #775): set per draw, read by eye(). */
const mod = { blink: 0, lx: 0, ly: 0 };

function eye(g: Ctx, x: number, look0: readonly [number, number], lid0: number, sy = 1) {
  const lx = look0[0] + mod.lx;
  const ly = look0[1] + mod.ly;
  const lid = lid0 + (1 - lid0) * mod.blink;
  g.save();
  g.translate(x, EY);
  g.scale(1.55, 1.45 * sy);
  const almond = () => {
    g.beginPath();
    g.moveTo(-58, 4);
    g.bezierCurveTo(-40, -52, 40, -52, 58, 0);
    g.bezierCurveTo(40, 46, -40, 46, -58, 4);
    g.closePath();
  };
  almond();
  g.fillStyle = "#fbfcff";
  g.fill();
  g.save();
  almond();
  g.clip();
  g.fillStyle = "#0d1018";
  g.beginPath();
  g.ellipse(lx, ly + 2, 30, 34, 0, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = "#fff";
  g.beginPath();
  g.arc(lx + 11, ly - 12, 8, 0, Math.PI * 2);
  g.fill();
  g.beginPath();
  g.arc(lx - 10, ly + 12, 3.5, 0, Math.PI * 2);
  g.fill();
  if (lid > 0) {
    g.fillStyle = SKIN;
    g.fillRect(-70, -60, 140, 100 * lid);
  }
  g.restore();
  g.strokeStyle = INK;
  g.lineCap = "round";
  g.lineWidth = 11;
  g.beginPath();
  g.moveTo(-62, 6 + lid * 20);
  g.quadraticCurveTo(0, -52 + 82 * lid, 62, lid * 18);
  g.stroke();
  g.lineWidth = 4;
  g.beginPath();
  g.moveTo(-50, 14);
  g.bezierCurveTo(-30, 42, 30, 42, 52, 8);
  g.stroke();
  g.restore();
}

/** A closed, happy eye: ^ */
function arcEye(g: Ctx, x: number) {
  g.save();
  g.strokeStyle = INK;
  g.lineWidth = 24;
  g.lineCap = "round";
  g.beginPath();
  g.arc(x, EY + 44, 78, Math.PI * 1.18, Math.PI * 1.82);
  g.stroke();
  g.restore();
}

/** A thick brow, heavier toward the middle like the painted ones. */
function brow(g: Ctx, x: number, angle: number, dy: number, w = 70) {
  const side = x < 512 ? -1 : 1;
  g.save();
  g.translate(x, EY - 112 + dy);
  g.rotate(angle);
  g.scale(1.6 * side, 1.3);
  g.fillStyle = "#151821";
  g.beginPath();
  g.moveTo(-w / 2, 2);
  g.quadraticCurveTo(0, -20, w / 2, -10);
  g.lineTo(w / 2 - 2, 6);
  g.quadraticCurveTo(0, 2, -w / 2, 26);
  g.closePath();
  g.fill();
  g.restore();
}

function mouth(g: Ctx, draw: () => void) {
  g.save();
  g.translate(512, 330);
  g.scale(1.35, 1.35);
  g.strokeStyle = "#151821";
  g.fillStyle = "#2a1d24";
  g.lineWidth = 13;
  g.lineCap = "round";
  g.lineJoin = "round";
  draw();
  g.restore();
}

/** An open mouth, `h` tall, leaning `lean` toward his right for the smirk. */
function openMouth(g: Ctx, w: number, h: number, lean = 0) {
  g.beginPath();
  g.moveTo(-w, -lean);
  g.quadraticCurveTo(0, -h * 0.35, w, lean - 4);
  g.quadraticCurveTo(w * 0.8, h, 0, h);
  g.quadraticCurveTo(-w * 0.8, h, -w, -lean);
  g.closePath();
  g.fill();
  g.stroke();
}

/**
 * Draws a face (his moods and the subminds' own, persona.ts) with the mouth `open` (0 shut, 1 wide). The Senate also
 * passes `blink` (0 open, 1 shut) and where the eyes slide to, `lx` and `ly`, in the face's pixels (an eye-roll looks up).
 */
function drawFaceRaw(g: Ctx, expr: Face, open: number, blink = 0, lx = 0, ly = 0) {
  const o = Math.max(0, Math.min(1, open));
  mod.blink = Math.max(0, Math.min(1, blink));
  mod.lx = lx;
  mod.ly = ly;
  base(g);
  const [l, r] = EX;
  switch (expr) {
    case "listening":
      eye(g, l, [0, -4], 0);
      eye(g, r, [0, -4], 0);
      brow(g, l, -0.08, -14);
      brow(g, r, 0.08, -14);
      mouth(g, () => {
        g.beginPath();
        g.moveTo(-40, 0);
        g.quadraticCurveTo(0, 14, 40, 0);
        g.stroke();
      });
      break;
    case "thinking":
      eye(g, l, [16, -14], 0);
      eye(g, r, [16, -14], 0);
      brow(g, l, 0.1, 6);
      brow(g, r, -0.25, -26);
      mouth(g, () => {
        g.beginPath();
        g.moveTo(-10, 4);
        g.quadraticCurveTo(25, -8, 44, 2);
        g.stroke();
      });
      break;
    case "smug":
      eye(g, l, [-8, 6], 0.45);
      eye(g, r, [-8, 6], 0.45);
      brow(g, l, 0.18, 8);
      brow(g, r, -0.28, -22);
      mouth(g, () => {
        if (o < 0.12) {
          g.beginPath();
          g.moveTo(-46, 4);
          g.quadraticCurveTo(10, 14, 50, -22);
          g.stroke();
        } else openMouth(g, 42, 12 + 40 * o, 14);
      });
      break;
    case "laughing":
      arcEye(g, l);
      arcEye(g, r);
      brow(g, l, -0.15, -26);
      brow(g, r, 0.15, -26);
      mouth(g, () => {
        const h = 50 + 34 * o;
        g.beginPath();
        g.moveTo(-62, -12);
        g.quadraticCurveTo(0, -4, 62, -12);
        g.quadraticCurveTo(52, h, 0, h + 2);
        g.quadraticCurveTo(-52, h, -62, -12);
        g.closePath();
        g.fill();
        g.stroke();
        g.fillStyle = "#c95a6a";
        g.beginPath();
        g.ellipse(0, h - 26, 26, 14, 0, 0, Math.PI * 2);
        g.fill();
      });
      break;
    case "annoyed":
      eye(g, l, [8, 4], 0.3, 0.9);
      eye(g, r, [-8, 4], 0.3, 0.9);
      brow(g, l, 0.42, 18, 80);
      brow(g, r, -0.42, 18, 80);
      mouth(g, () => {
        if (o < 0.12) {
          g.beginPath();
          g.moveTo(-42, 10);
          g.lineTo(-14, -2);
          g.lineTo(14, 4);
          g.lineTo(42, -4);
          g.stroke();
        } else openMouth(g, 36, 8 + 26 * o, -4);
      });
      break;
    // The Pessimist: heavy lids, flat brows, a flat line of a mouth that barely opens.
    case "unimpressed":
      eye(g, l, [0, 10], 0.58, 0.92);
      eye(g, r, [0, 10], 0.58, 0.92);
      brow(g, l, 0.02, 14, 78);
      brow(g, r, -0.02, 14, 78);
      mouth(g, () => {
        if (o < 0.12) {
          g.beginPath();
          g.moveTo(-40, 6);
          g.lineTo(40, 6);
          g.stroke();
        } else openMouth(g, 30, 6 + 16 * o, 0);
      });
      break;
    // The Commentator: eyes wide, brows high, the biggest grin on the call, open even when he isn't talking.
    case "grin":
      eye(g, l, [0, -6], 0, 1.12);
      eye(g, r, [0, -6], 0, 1.12);
      brow(g, l, -0.2, -40);
      brow(g, r, 0.2, -40);
      mouth(g, () => {
        const h = 34 + 40 * o;
        g.beginPath();
        g.moveTo(-74, -18);
        g.quadraticCurveTo(0, -2, 74, -18);
        g.quadraticCurveTo(60, h, 0, h + 4);
        g.quadraticCurveTo(-60, h, -74, -18);
        g.closePath();
        g.fill();
        g.stroke();
        g.fillStyle = "#f4f6fb";
        g.fillRect(-52, -12, 104, 12);
      });
      break;
    // The Bookie: one eye narrowed, both sliding to the side, one brow cocked, a thin calculating smirk.
    case "sly":
      eye(g, l, [-22, 4], 0.5, 0.88);
      eye(g, r, [-22, 4], 0.26);
      brow(g, l, 0.3, 10);
      brow(g, r, -0.34, -30);
      mouth(g, () => {
        if (o < 0.12) {
          g.beginPath();
          g.moveTo(-36, 6);
          g.quadraticCurveTo(0, 8, 46, -14);
          g.stroke();
        } else openMouth(g, 34, 8 + 30 * o, 10);
      });
      break;
    // The Messenger: wide, forward, all ears; a small round mouth.
    case "attentive":
      eye(g, l, [0, -10], 0, 1.08);
      eye(g, r, [0, -10], 0, 1.08);
      brow(g, l, -0.1, -30);
      brow(g, r, 0.1, -30);
      mouth(g, () => {
        g.beginPath();
        g.ellipse(0, 8, 14 + 14 * o, 10 + 30 * o, 0, 0, Math.PI * 2);
        g.fill();
        g.stroke();
      });
      break;
    // The Builder: eyes down on the work, brows knit, mouth set.
    case "focused":
      eye(g, l, [4, 18], 0.36);
      eye(g, r, [-4, 18], 0.36);
      brow(g, l, 0.34, 12, 80);
      brow(g, r, -0.34, 12, 80);
      mouth(g, () => {
        if (o < 0.12) {
          g.beginPath();
          g.moveTo(-30, 4);
          g.quadraticCurveTo(0, -2, 30, 4);
          g.stroke();
        } else openMouth(g, 32, 6 + 26 * o, 2);
      });
      break;
    // The Senate's own faces (#775, rotunda/senators.ts).
    // The Executive: level, a touch lidded, a closed confident smile that opens into a pitch.
    case "poised":
      eye(g, l, [0, 0], 0.22);
      eye(g, r, [0, 0], 0.22);
      brow(g, l, -0.06, -20);
      brow(g, r, 0.06, -20);
      mouth(g, () => {
        if (o < 0.12) {
          g.beginPath();
          g.moveTo(-52, -6);
          g.quadraticCurveTo(0, 24, 52, -6);
          g.stroke();
        } else openMouth(g, 44, 10 + 32 * o, 0);
      });
      break;
    // The Historian: looking down its nose, one brow up, lips pursed round a correction.
    case "pedant":
      eye(g, l, [0, 14], 0.44);
      eye(g, r, [0, 14], 0.36);
      brow(g, l, 0.06, 2);
      brow(g, r, -0.32, -36);
      mouth(g, () => {
        if (o < 0.12) {
          g.beginPath();
          g.moveTo(-22, 6);
          g.quadraticCurveTo(0, -2, 22, 6);
          g.stroke();
        } else {
          g.beginPath();
          g.ellipse(0, 8, 12 + 8 * o, 8 + 20 * o, 0, 0, Math.PI * 2);
          g.fill();
          g.stroke();
        }
      });
      break;
    // The Artiste: eyes half shut and up and away at the next idea, brows lifted in the middle, a wistful mouth.
    case "dreamy":
      eye(g, l, [-14, -16], 0.4);
      eye(g, r, [-14, -16], 0.4);
      brow(g, l, -0.24, -30);
      brow(g, r, 0.24, -30);
      mouth(g, () => {
        if (o < 0.12) {
          g.beginPath();
          g.moveTo(-34, 4);
          g.quadraticCurveTo(0, 16, 36, -8);
          g.stroke();
        } else openMouth(g, 30, 8 + 34 * o, 6);
      });
      break;
    // The Life of the Party: a wink and the grin that goes with it.
    case "wink":
      arcEye(g, l);
      eye(g, r, [0, -6], 0, 1.1);
      brow(g, l, -0.1, -18);
      brow(g, r, 0.22, -42);
      mouth(g, () => {
        const h = 28 + 40 * o;
        g.beginPath();
        g.moveTo(-66, -10);
        g.quadraticCurveTo(0, 0, 66, -22);
        g.quadraticCurveTo(54, h, 0, h + 2);
        g.quadraticCurveTo(-54, h, -66, -10);
        g.closePath();
        g.fill();
        g.stroke();
      });
      break;
    // The Director: one eye screwed shut down the lens, the other wide, a mouth that opens all the way for its call.
    case "squint":
      eye(g, l, [8, 0], 0.74, 0.9);
      eye(g, r, [8, -6], 0, 1.1);
      brow(g, l, 0.4, 14, 80);
      brow(g, r, 0.2, -38);
      mouth(g, () => {
        if (o < 0.12) {
          g.beginPath();
          g.moveTo(-36, 4);
          g.lineTo(36, -2);
          g.stroke();
        } else openMouth(g, 44, 10 + 46 * o, 6);
      });
      break;
    // The Steward: soft eyes and a quiet, kind smile.
    case "warm":
      eye(g, l, [0, 2], 0.26);
      eye(g, r, [0, 2], 0.26);
      brow(g, l, -0.14, -22);
      brow(g, r, 0.14, -22);
      mouth(g, () => {
        if (o < 0.12) {
          g.beginPath();
          g.moveTo(-40, 0);
          g.quadraticCurveTo(0, 22, 40, 0);
          g.stroke();
        } else openMouth(g, 34, 8 + 28 * o, 0);
      });
      break;
    // The Stagehand: level and unbothered, a short flat mouth that calls a cue and shuts.
    case "deadpan":
      eye(g, l, [0, 0], 0.3, 0.95);
      eye(g, r, [0, 0], 0.3, 0.95);
      brow(g, l, 0, -6);
      brow(g, r, 0, -6);
      mouth(g, () => {
        if (o < 0.12) {
          g.beginPath();
          g.moveTo(-28, 4);
          g.lineTo(28, 4);
          g.stroke();
        } else openMouth(g, 28, 6 + 22 * o, 0);
      });
      break;
  }
}

/*
 * Concept (2026-12-11, Nikita: "less cartoony… more light based… more neural network"): the same faces, drawn as light.
 * The painted face is drawn off-screen as before, then turned inside out: its ink becomes light, laid down as a dark
 * glass visor with three passes on top, a wide soft bloom, a faint continuous stroke and a grid of bright nanite points,
 * so each feature reads as a line of lit neurons rather than a drawn cartoon. Every expression, blink and glance keeps
 * working, since the shapes themselves don't change.
 */
let LIGHT = "#ffd58f";
/** The colour the face's light takes (a member's room colour, or Skippy's gold). */
export function setFaceLight(c: string) { LIGHT = c; }
const work: { o?: HTMLCanvasElement; l?: HTMLCanvasElement; d?: HTMLCanvasElement; dots?: CanvasPattern | null } = {};
const sized = (c: HTMLCanvasElement | undefined, w: number, h: number) => { const k = c ?? document.createElement("canvas"); if (k.width !== w || k.height !== h) { k.width = w; k.height = h; } return k; };
export function drawFace(g: Ctx, expr: Face, open: number, blink = 0, lx = 0, ly = 0) {
  if (typeof document === "undefined" || typeof (g as { filter?: string }).filter !== "string") return drawFaceRaw(g, expr, open, blink, lx, ly);
  // round 6 (Nikita: the dark visor read "demon-like"): the friendly face stays, pale and soft; only its ink turns to
  // light: each line becomes the member's colour, deep at its core, with a soft halo and a run of bright nanite points
  // along it, so the eyes and smile read as lit neurons rather than marker strokes.
  const W = g.canvas.width, H = g.canvas.height, T = g.getTransform();
  const o = (work.o = sized(work.o, W, H)), l = (work.l = sized(work.l, W, H)), d = (work.d = sized(work.d, W, H));
  const oc = o.getContext("2d")!, lc = l.getContext("2d")!, dc = d.getContext("2d")!;
  oc.setTransform(T); drawFaceRaw(oc, expr, open, blink, lx, ly);
  // the ink, as a mask: white where the lines are, black elsewhere (skin, eye whites and highlights drop out)
  lc.setTransform(1, 0, 0, 1, 0, 0); lc.globalCompositeOperation = "source-over"; lc.fillStyle = "#000"; lc.fillRect(0, 0, W, H);
  lc.filter = "invert(1) grayscale(1) contrast(5) brightness(0.9)"; lc.drawImage(o, 0, 0); lc.filter = "none";
  if (!work.dots) { const p = document.createElement("canvas"); const s2 = Math.max(5, Math.round(W / 70)); p.width = p.height = s2; const pc = p.getContext("2d")!; pc.fillStyle = "#fff"; pc.beginPath(); pc.arc(s2 / 2, s2 / 2, s2 * 0.2, 0, Math.PI * 2); pc.fill(); work.dots = dc.createPattern(p, "repeat"); }
  // the nanite points, in the bright colour
  dc.setTransform(1, 0, 0, 1, 0, 0); dc.globalCompositeOperation = "source-over"; dc.clearRect(0, 0, W, H); dc.drawImage(l, 0, 0);
  dc.globalCompositeOperation = "multiply"; dc.fillStyle = LIGHT; dc.fillRect(0, 0, W, H);
  dc.globalCompositeOperation = "destination-in"; dc.fillStyle = work.dots!; dc.fillRect(0, 0, W, H);
  g.save(); g.setTransform(T); g.globalCompositeOperation = "source-over"; g.drawImage(o, 0, 0, FACE_W, FACE_H);
  g.setTransform(1, 0, 0, 1, 0, 0);
  // the lines' core: the member's colour, deepened so it still reads on the pale face
  lc.globalCompositeOperation = "multiply"; lc.fillStyle = DEEP(); lc.fillRect(0, 0, W, H);
  g.globalCompositeOperation = "screen"; g.drawImage(l, 0, 0);
  g.globalAlpha = 0.55; g.filter = `blur(${Math.round(W / 90)}px)`; g.drawImage(l, 0, 0); g.filter = "none"; g.globalAlpha = 1;
  g.globalCompositeOperation = "lighter"; g.globalAlpha = 0.8; g.drawImage(d, 0, 0); g.globalAlpha = 1;
  // keep it all on the face: nothing past the skin's soft edge
  g.globalCompositeOperation = "destination-in"; g.drawImage(o, 0, 0);
  g.restore();
}
const DEEP = () => { const n = parseInt(LIGHT.slice(1), 16); const r = (n >> 16) & 255, gg = (n >> 8) & 255, b = n & 255; const k = 0.5; return `rgb(${Math.round(r * k)},${Math.round(gg * k)},${Math.round(b * k)})`; };
