import * as THREE from "three";
import type { Element } from "./element.ts";
import { WORM } from "./own.ts";
import { Sheet, clamp, cos, ease, oval, PI, round, sin, type FeltLight, type P } from "./felt.ts";
import { heightAt } from "./world.ts";

/**
 * The monkeys in each little world (#1393; Nikita: "It'd be funny if the humans in the animation were monkeys too"), as felt puppets
 * like the ones in his show: flat pieces, each painted whole, laid over one another and turning at the shoulder, the elbow
 * and the neck, standing up off the page on a hinge (2026-12-30: "the characters and stuff maybe shouldn't be 3D"). The puppets are
 * our own, dressed for the kind of story. Never a likeness of anybody in a book.
 *
 * Everything is measured on a puppet one unit tall, y up from its hem.
 */

/* ── wardrobe ── */

const FUR = "#7d4a26", SKIN = "#e0ac7a", WOOD = "#6d4424", STEEL = "#8d99a8", GOLD = "#cf9d3c";
interface Dress { cloth: string; sleeve: string; under?: string; legs?: string; hood?: string; cape?: string }
const DRESS: Record<Element, Dress> = {
  sand: { cloth: "#b08d62", sleeve: "#a27e54", hood: "#b08d62", cape: "#9c3b1e" },
  storm: { cloth: STEEL, sleeve: "#5c6b80", cape: "#23539f", legs: "#4a3526" },
  sea: { cloth: "#ece4d2", sleeve: "#ece4d2" },
  stars: { cloth: "#e4e1da", sleeve: "#e4e1da", legs: "#d8d4cb" },
  fire: { cloth: STEEL, sleeve: "#6b5446", cape: "#a02316" },
  frost: { cloth: "#bb3d26", sleeve: "#ad3520", hood: "#bb3d26" },
  wild: { cloth: "#3f6136", sleeve: "#37562f", hood: "#3f6136" },
  arcane: { cloth: "#51308f", sleeve: "#472a80" },
  beast: { cloth: "#e9e6df", sleeve: "#e9e6df", legs: "#2c3547" },
  fleet: { cloth: "#5b6842", sleeve: "#dcd9d0", legs: "#d3cfc4" },
};

const HEM: P[] = [[-0.11, 0.66], [0, 0.69], [0.11, 0.66], [0.17, 0.52], [0.19, 0.34], [0.235, 0.14], [0.25, 0.0], [0.16, 0.035], [0.08, -0.01], [0, 0.03], [-0.09, -0.012], [-0.17, 0.03], [-0.25, 0.0], [-0.235, 0.16], [-0.19, 0.34], [-0.17, 0.52]];
const TRUNK: P[] = [[-0.1, 0.66], [0, 0.685], [0.1, 0.66], [0.165, 0.55], [0.18, 0.4], [0.165, 0.25], [0.08, 0.215], [-0.08, 0.215], [-0.165, 0.25], [-0.18, 0.4], [-0.165, 0.55]];

function bodyOf(e: Element, d: Dress): Sheet {
  const s = new Sheet([-0.33, -0.05, 0.33, 0.76]), trunk = Boolean(d.legs) || e === "sea", own = round(trunk ? TRUNK : HEM);
  if (e === "storm" || e === "fire") {
    s.felt(round([[-0.15, 0.4], [0.15, 0.4], [0.2, 0.2], [0.21, 0.06], [0.1, 0.09], [0, 0.05], [-0.1, 0.09], [-0.21, 0.06], [-0.2, 0.2]]), "#5a3822", { stitch: "#c9a36c" });
    s.felt(round(TRUNK.map(([x, y]) => [x * 1.02, Math.max(y, 0.3)] as const)), STEEL, { shine: 0.75 });
    s.sew([[0, 0.65], [0.005, 0.5], [0, 0.33]], "#e8c27a", false);
    for (const k of [-1, 1]) s.felt(oval(k * 0.155, 0.6, 0.08, 0.06), STEEL, { shine: 0.8 });
    s.button(0, 0.56, 0.022, GOLD);
    return s;
  }
  s.felt(own, d.cloth, { stitch: trunk ? undefined : "rgba(255,240,210,.55)" });
  if (e === "sand") {
    // Wrapped cloth: folds, a belt, a pouch.
    s.felt(round([[-0.13, 0.65], [0.03, 0.66], [0.17, 0.42], [0.2, 0.3], [0.08, 0.33], [-0.03, 0.46]]), "#94744c", { stitch: "rgba(255,235,200,.5)" });
    s.felt(round([[-0.195, 0.36], [0, 0.33], [0.195, 0.36], [0.2, 0.3], [0, 0.265], [-0.2, 0.3]]), "#5b3a20", { stitch: "#d8a862" });
    s.felt(round([[0.05, 0.31], [0.14, 0.32], [0.15, 0.22], [0.1, 0.19], [0.05, 0.22]]), "#7a4c28", { stitch: "#d8a862" });
    for (const [x0, k] of [[-0.12, 0.02], [-0.02, -0.01], [0.09, 0.03]] as const) s.line([[x0, 0.26], [x0 + k, 0.14], [x0 + k * 2, 0.02]], "rgba(50,28,12,.35)", 0.012);
  } else if (e === "sea") {
    s.x.save();
    s.trace(own);
    s.x.clip();
    for (let i = 0; i < 7; i++) s.felt(round([[-0.22, 0.27 + i * 0.062], [0, 0.255 + i * 0.062], [0.22, 0.27 + i * 0.062], [0.22, 0.298 + i * 0.062], [0, 0.283 + i * 0.062], [-0.22, 0.298 + i * 0.062]]), "#1c3a6b", { flat: true });
    s.x.restore();
    s.felt(round([[-0.1, 0.67], [0.1, 0.67], [0.04, 0.55], [0.0, 0.5], [-0.04, 0.55]]), "#b8321f", { stitch: "#ffd9b0" });
  } else if (e === "stars" || e === "fleet") {
    const trim = e === "stars" ? "#d8622a" : "#3f4a2c";
    if (e === "fleet") for (const k of [-1, 1]) s.felt(oval(k * 0.155, 0.6, 0.085, 0.062), trim, { stitch: "#a9b586" });
    s.felt(round([[-0.105, 0.55], [0.105, 0.55], [0.115, 0.4], [-0.115, 0.4]]), e === "stars" ? "#bfc4ca" : "#48542f", { stitch: "rgba(255,255,255,.5)" });
    for (const [i, c] of ["#e8463a", "#f2b632", "#4fb7e8"].entries()) s.button(-0.06 + i * 0.06, 0.5, 0.017, c);
    s.felt(round([[-0.175, 0.31], [0.175, 0.31], [0.17, 0.26], [-0.17, 0.26]]), trim, { stitch: "rgba(255,255,255,.4)" });
  } else if (e === "beast") {
    // The shirt it wore to work.
    s.sew([[0.012, 0.6], [0.018, 0.45], [0.012, 0.28]], "rgba(120,115,105,.9)", false);
    s.felt(round([[0.05, 0.53], [0.125, 0.53], [0.12, 0.44], [0.055, 0.44]]), "#dcd8ce", { stitch: "#8d887c" });
    for (const [i, c] of ["#2359b8", "#b3261e"].entries()) s.line([[0.075 + i * 0.022, 0.5], [0.073 + i * 0.022, 0.565]], c, 0.011);
    s.felt(round([[-0.17, 0.285], [0.17, 0.285], [0.165, 0.235], [-0.165, 0.235]]), "#3a2417", { stitch: "#b98c57" });
    s.felt(round([[-0.026, 0.29], [0.026, 0.29], [0.024, 0.235], [-0.024, 0.235]]), GOLD, { shine: 0.7 });
    for (const k of [-1, 1]) s.felt(round([[0, 0.665], [k * 0.095, 0.675], [k * 0.075, 0.585], [k * 0.02, 0.61]]), "#f4f2ec", { stitch: "#a7a294" });
  } else if (e === "arcane") {
    for (let i = 0; i < 9; i++) { const x0 = -0.15 + ((i * 0.37) % 0.3), y0 = 0.06 + ((i * 0.61) % 0.45); s.felt(Array.from({ length: 10 }, (_, k) => { const a = (k / 10) * PI * 2 + 1.57, r = k % 2 ? 0.009 : 0.022; return [x0 + cos(a) * r, y0 + sin(a) * r] as const; }), "#f0c64a"); }
    s.felt(round([[-0.19, 0.35], [0.19, 0.35], [0.195, 0.3], [-0.195, 0.3]]), GOLD, { stitch: "#fff0c0" });
  } else {
    s.sew([[0, 0.64], [0.006, 0.4], [0, 0.06]], "rgba(255,235,200,.7)", false, 0.007);
    for (let i = 0; i < 3; i++) s.felt(round([[-0.035, 0.52 - i * 0.12], [0.035, 0.528 - i * 0.12], [0.035, 0.505 - i * 0.12], [-0.035, 0.497 - i * 0.12]]), WOOD);
    if (e === "frost") s.felt(round([[-0.25, 0.035], [0, 0.06], [0.25, 0.035], [0.25, -0.02], [0, 0.005], [-0.25, -0.02]]), "#f3ece0", { fur: 0.03 });
  }
  return s;
}

function headOf(e: Element, d: Dress): Sheet {
  const s = new Sheet([-0.36, -0.1, 0.4, 0.86]), helm = e === "storm" || e === "fire" || e === "fleet";
  if (d.hood) s.felt(round([[-0.17, -0.06], [0.17, -0.06], [0.245, 0.08], [0.255, 0.24], [0.17, 0.41], [0.03, 0.5], [-0.09, 0.45], [-0.21, 0.33], [-0.26, 0.17], [-0.235, 0.03]]), d.hood, { stitch: "rgba(255,240,210,.45)" });
  else for (const k of [-1, 1]) {
    s.felt(oval(k * 0.215, 0.17, 0.078, 0.086), FUR, { fur: 0.024 });
    s.felt(oval(k * 0.218, 0.168, 0.046, 0.054), SKIN);
  }
  s.felt(round([[-0.1, -0.02], [0.1, -0.02], [0.19, 0.08], [0.205, 0.2], [0.14, 0.33], [0.05, 0.372], [0.0, 0.405], [-0.045, 0.365], [-0.14, 0.33], [-0.205, 0.2], [-0.19, 0.08]]), FUR, { fur: 0.034 });
  // One face, cut from one piece: two rounds for the eyes and a wide muzzle.
  s.felt(round([[0, 0.262], [0.07, 0.285], [0.145, 0.245], [0.15, 0.165], [0.125, 0.12], [0.135, 0.06], [0.08, -0.005], [0, -0.022], [-0.08, -0.005], [-0.135, 0.06], [-0.125, 0.12], [-0.15, 0.165], [-0.145, 0.245], [-0.07, 0.285]]), SKIN);
  s.felt(round([[-0.1, 0.085], [0, 0.125], [0.1, 0.085], [0.11, 0.035], [0.05, -0.008], [-0.05, -0.008], [-0.11, 0.035]]), "#edc496");
  for (const k of [-1, 1]) {
    s.x.fillStyle = "rgba(214,84,60,.28)";
    s.x.beginPath();
    s.x.ellipse(k * 0.115, 0.115, 0.03, 0.022, 0, 0, 7);
    s.x.fill();
    s.felt(oval(k * 0.068, 0.19, 0.05, 0.058, 0), "#fbf6ea");
    s.button(k * 0.062, 0.186, 0.03);
    s.line([[k * 0.03, 0.262], [k * 0.07, 0.282], [k * 0.108, 0.264]], "#4a2915", 0.014);
    s.line([[k * 0.013, 0.097], [k * 0.022, 0.092]], "#5a2d18", 0.011);
  }
  // A grin sewn on, with the tongue showing.
  s.felt(round([[-0.058, 0.057], [0, 0.043], [0.058, 0.057], [0.036, 0.016], [0, 0.004], [-0.036, 0.016]]), "#571412", { flat: true });
  s.felt(oval(0, 0.017, 0.025, 0.011), "#d9635c", { flat: true });
  if (e === "sand") {
    for (const k of [-1, 1]) {
      s.felt(oval(k * 0.074, 0.19, 0.074, 0.07, 0), "#4e3019", { stitch: "#c79a5c" });
      s.felt(oval(k * 0.074, 0.19, 0.05, 0.047, 0), "#2f86ff", { shine: 0.85 });
    }
    s.line([[-0.2, 0.215], [-0.14, 0.2]], "#3a2313", 0.026);
    s.line([[0.14, 0.2], [0.2, 0.215]], "#3a2313", 0.026);
    s.felt(round([[-0.19, 0.015], [0, 0.045], [0.19, 0.015], [0.2, -0.07], [0, -0.095], [-0.2, -0.07]]), "#9c3b1e", { stitch: "#f0b072" });
  }
  if (d.hood) {
    // The hood's rim comes down over the brow.
    const rim: P[] = [];
    for (let i = 0; i <= 22; i++) { const a = -0.5 + (i / 22) * (PI + 1); rim.push([cos(a) * 0.235, 0.15 + sin(a) * 0.225]); }
    for (let i = 22; i >= 0; i--) { const a = -0.5 + (i / 22) * (PI + 1); rim.push([cos(a) * 0.178, 0.145 + sin(a) * 0.168]); }
    s.felt(rim, e === "frost" ? "#f6efe3" : d.hood, e === "frost" ? { fur: 0.045 } : { stitch: undefined });
  }
  if (helm) {
    const drab = e === "fleet";
    s.felt(round([[-0.225, 0.2], [-0.2, 0.33], [-0.1, 0.42], [0, 0.445], [0.1, 0.42], [0.2, 0.33], [0.225, 0.2], [0.13, 0.268], [0, 0.285], [-0.13, 0.268]]), drab ? "#5b6842" : STEEL, drab ? { stitch: "#b8c492" } : { shine: 0.85 });
    if (drab) {
      s.felt(round([[-0.17, 0.25], [0, 0.272], [0.17, 0.25], [0.165, 0.155], [0.05, 0.15], [0, 0.17], [-0.05, 0.15], [-0.165, 0.155]]), "#f0951f", { shine: 0.95 });
      s.line([[0.17, 0.36], [0.21, 0.5]], "#2c321e", 0.012);
      s.button(0.212, 0.51, 0.02, "#e8463a");
    } else s.felt(round([[-0.03, 0.42], [-0.12, 0.52], [-0.04, 0.56], [0.08, 0.57], [0.2, 0.5], [0.09, 0.49], [0.03, 0.42]]), e === "storm" ? "#2a63c4" : "#c22e1c", { fur: 0.05 });
  }
  if (e === "sea") {
    s.felt(round([[-0.16, 0.33], [-0.18, 0.43], [-0.05, 0.48], [0.11, 0.47], [0.18, 0.4], [0.15, 0.33]]), "#f7f2e6");
    s.felt(round([[-0.185, 0.355], [0, 0.375], [0.185, 0.35], [0.18, 0.295], [0, 0.312], [-0.18, 0.298]]), "#f7f2e6", { stitch: "#2a4c86" });
  }
  if (e === "arcane") {
    s.felt(round([[-0.17, 0.32], [-0.09, 0.52], [0.0, 0.68], [0.16, 0.76], [0.27, 0.71], [0.14, 0.67], [0.12, 0.5], [0.17, 0.32], [0, 0.29]]), "#51308f");
    s.felt(round([[-0.33, 0.27], [-0.17, 0.35], [0, 0.365], [0.17, 0.35], [0.33, 0.28], [0.18, 0.282], [0, 0.27], [-0.18, 0.278]]), "#472a80", { stitch: "#e9c45a" });
    s.felt(round([[-0.16, 0.4], [0, 0.415], [0.155, 0.395], [0.165, 0.345], [0, 0.36], [-0.172, 0.348]]), GOLD);
    s.button(0.0, 0.385, 0.024, "#b03ff0");
  }
  if (e === "beast") {
    // A band round its brow, tied in a hurry.
    s.felt(round([[-0.205, 0.265], [0, 0.31], [0.205, 0.265], [0.2, 0.315], [0, 0.36], [-0.2, 0.315]]), "#1f9c8c", { stitch: "#c8fff2" });
    s.felt(round([[0.19, 0.3], [0.31, 0.36], [0.33, 0.31], [0.24, 0.27], [0.32, 0.2], [0.27, 0.17], [0.19, 0.265]]), "#1f9c8c");
  }
  if (e === "stars") {
    s.x.fillStyle = "rgba(150,196,255,.13)";
    s.trace(oval(0, 0.16, 0.3, 0.3, 0));
    s.x.fill();
    s.line([...oval(0, 0.16, 0.3, 0.3, 0), [0.3, 0.16]], "rgba(214,232,255,.75)", 0.011);
    s.line(Array.from({ length: 12 }, (_, i) => [cos(2 + i * 0.07) * 0.25, 0.16 + sin(2 + i * 0.07) * 0.25] as const), "rgba(255,255,255,.9)", 0.02);
    s.felt(round([[-0.17, -0.04], [0, -0.01], [0.17, -0.04], [0.165, -0.09], [0, -0.07], [-0.165, -0.09]]), "#d8622a", { stitch: "#ffe1c4" });
  }
  return s;
}

const upperOf = (d: Dress, metal: boolean) => { const s = new Sheet([-0.1, -0.27, 0.1, 0.08]); s.felt(round([[-0.045, 0.03], [0.045, 0.03], [0.06, -0.05], [0.052, -0.2], [0, -0.235], [-0.052, -0.2], [-0.06, -0.05]]), d.sleeve, metal ? { shine: 0.4 } : {}); return s; };
function lowerOf(d: Dress, wide: boolean): Sheet {
  const s = new Sheet([-0.13, -0.33, 0.13, 0.08]);
  // The hand first, then the sleeve over its wrist.
  s.felt(round([[-0.03, -0.17], [0.03, -0.17], [0.05, -0.215], [0.045, -0.262], [0.02, -0.285], [-0.02, -0.285], [-0.045, -0.262], [-0.05, -0.215]]), SKIN);
  for (const k of [-0.016, 0.004, 0.023]) s.line([[k, -0.245], [k * 1.1, -0.279]], "rgba(110,60,30,.6)", 0.005);
  s.felt(round([[-0.04, 0.03], [0.04, 0.03], [0.05, -0.06], [wide ? 0.085 : 0.046, -0.17], [0, wide ? -0.205 : -0.19], [wide ? -0.085 : -0.046, -0.17], [-0.05, -0.06]]), d.sleeve, { stitch: "rgba(255,240,215,.4)" });
  return s;
}
const legOf = (color: string) => { const s = new Sheet([-0.12, -0.31, 0.14, 0.08]); s.felt(round([[-0.055, 0.04], [0.055, 0.04], [0.055, -0.1], [0.045, -0.23], [-0.045, -0.23], [-0.055, -0.1]]), color); s.felt(round([[-0.055, -0.2], [0.05, -0.2], [0.1, -0.245], [0.1, -0.285], [-0.055, -0.285]]), "#3a2417", { stitch: "#b98c57" }); return s; };
function tailOf(): Sheet {
  const s = new Sheet([-0.1, -0.08, 0.46, 0.5]), mid: P[] = Array.from({ length: 34 }, (_, i) => { const k = i / 33, a = -0.6 + k * 5.4, r = 0.2 * (1 - k * 0.62); return [0.21 - cos(a) * r * 1.05, 0.2 + sin(a) * r * 1.2] as const; }), at = (i: number, off: number): P => { const p = mid[i]!, q = mid[Math.min(33, i + 1)]!, o = mid[Math.max(0, i - 1)]!, dx = q[0] - o[0], dy = q[1] - o[1], l = Math.hypot(dx, dy) || 1; return [p[0] - (dy / l) * off, p[1] + (dx / l) * off]; };
  s.felt([...mid.map((_, i) => at(i, 0.022)), ...mid.map((_, i) => at(33 - i, -0.022))], FUR, { fur: 0.028 });
  return s;
}
function capeOf(color: string): Sheet {
  const s = new Sheet([-0.62, -0.42, 0.1, 0.1]);
  s.felt(round([[0.04, 0.04], [-0.06, 0.05], [-0.24, 0.02], [-0.42, 0.03], [-0.58, -0.05], [-0.5, -0.12], [-0.57, -0.22], [-0.4, -0.2], [-0.3, -0.3], [-0.17, -0.2], [-0.02, -0.1]]), color, { stitch: "rgba(255,220,180,.5)" });
  for (const k of [0, 0.07, 0.14]) s.line([[-0.05, -k * 0.6], [-0.24, -0.03 - k], [-0.45, -0.06 - k]], "rgba(20,4,2,.28)", 0.014);
  return s;
}

/** What is in its hand, held at (0, 0) and standing up from it. */
function propOf(e: Element): Sheet | null {
  if (e === "stars") return null;
  const s = new Sheet([-0.3, -0.62, 0.3, 0.88]), pole = (long: number, r = 0.015) => s.felt(round([[-r, -long * 0.42], [r, -long * 0.42], [r * 1.25, 0], [r * 0.9, long * 0.58], [-r * 0.9, long * 0.58], [-r * 0.8, 0.05]]), WOOD);
  if (e === "beast") {
    s.glow(0, 0.4, 0.28, "rgba(110,255,225,.35)");
    s.felt(round([[-0.03, 0.08], [0.03, 0.08], [0.036, 0.4], [0.022, 0.62], [0, 0.72], [-0.022, 0.62], [-0.036, 0.4]]), "#cfeee6", { shine: 0.9 });
    s.line([[0, 0.12], [0.002, 0.4], [0, 0.63]], "rgba(40,150,130,.55)", 0.006);
    s.felt(round([[-0.1, 0.085], [0, 0.065], [0.1, 0.085], [0.105, 0.05], [0, 0.03], [-0.105, 0.05]]), GOLD, { shine: 0.7 });
    s.felt(round([[-0.016, 0.05], [0.016, 0.05], [0.016, -0.075], [-0.016, -0.075]]), "#5b3a20", { stitch: "#d8a862" });
    s.button(0, -0.09, 0.024, "#1fb5a0");
    return s;
  }
  if (e === "fleet") {
    s.felt(round([[-0.045, -0.09], [0.02, -0.09], [0.05, 0.08], [0.05, 0.38], [0.03, 0.46], [-0.03, 0.46], [-0.05, 0.38], [-0.05, 0.06]]), "#8b939c", { shine: 0.6 });
    s.felt(round([[-0.065, 0.14], [0.065, 0.14], [0.065, 0.24], [-0.065, 0.24]]), "#5b6842", { stitch: "#b8c492" });
    s.felt(oval(0, 0.47, 0.034, 0.022), "#ffb02e");
    s.glow(0, 0.5, 0.11, "rgba(150,255,170,.6)");
    return s;
  }
  pole(e === "fire" ? 0.95 : 1.2);
  if (e === "sand") {
    s.line(Array.from({ length: 16 }, (_, i) => { const a = 3.3 - i * 0.24; return [0.075 + cos(a) * 0.08, 0.66 + sin(a) * 0.09] as const; }), "#3d444d", 0.026);
    s.line(Array.from({ length: 12 }, (_, i) => { const a = 3.1 - i * 0.24; return [0.074 + cos(a) * 0.08, 0.664 + sin(a) * 0.09] as const; }), "#b9c4cf", 0.007);
    for (let i = 0; i < 5; i++) s.line([[-0.02, 0.5 + i * 0.022], [0.02, 0.51 + i * 0.022]], "#d6b27a", 0.012);
  } else if (e === "storm") s.felt(round([[0, 0.86], [0.05, 0.74], [0.018, 0.66], [-0.018, 0.66], [-0.05, 0.74]]), STEEL, { shine: 0.9 });
  else if (e === "fire") s.felt(round([[-0.1, 0.66], [-0.05, 0.55], [0.05, 0.5], [0.15, 0.53], [0.17, 0.57], [0.07, 0.585], [-0.01, 0.63], [-0.07, 0.71]]), "#f3c52e", { shine: 0.35 });
  else if (e === "sea") s.felt(round([[-0.05, 0.72], [0, 0.8], [0.05, 0.72], [0.045, 0.56], [0, 0.5], [-0.045, 0.56]]), "#a8713c", { stitch: "#f0cf98" });
  else if (e === "frost") s.felt(round([[0.0, 0.7], [0.1, 0.72], [0.2, 0.68], [0.28, 0.71], [0.27, 0.53], [0.18, 0.51], [0.09, 0.55], [0.0, 0.53]]), "#f3c52e", { stitch: "#8f5a12" });
  else if (e === "wild") { s.glow(0.06, 0.6, 0.23, "rgba(255,190,80,.55)"); s.felt(oval(0.06, 0.6, 0.045, 0.06), "#ffce63"); s.felt(round([[0.02, 0.655], [0.1, 0.655], [0.085, 0.69], [0.035, 0.69]]), GOLD); }
  else if (e === "arcane") { s.glow(0, 0.75, 0.13, "rgba(205,120,255,.8)"); s.felt(oval(0, 0.75, 0.05), "#d9a0ff", { shine: 0.8 }); }
  return s;
}
const boatOf = () => { const s = new Sheet([-0.42, -0.14, 0.42, 0.32]); s.felt(round([[-0.39, 0.27], [-0.2, 0.2], [0, 0.18], [0.2, 0.2], [0.39, 0.27], [0.32, 0.05], [0.18, -0.08], [-0.18, -0.08], [-0.32, 0.05]]), "#8a5428", { stitch: "#e6bd80" }); s.sew([[-0.34, 0.12], [0, 0.06], [0.34, 0.12]], "#e6bd80", false); s.felt(round([[-0.4, 0.28], [-0.2, 0.215], [0, 0.195], [0.2, 0.215], [0.4, 0.28], [0.38, 0.23], [0.2, 0.17], [0, 0.15], [-0.2, 0.17], [-0.38, 0.23]]), "#b3432a"); return s; };
const tieOf = () => { const s = new Sheet([-0.07, -0.33, 0.07, 0.05]); s.felt(round([[-0.026, 0.02], [0.026, 0.02], [0.022, -0.035], [-0.022, -0.035]]), "#c22a20"); s.felt(round([[-0.02, -0.035], [0.02, -0.035], [0.048, -0.24], [0, -0.3], [-0.048, -0.24]]), "#c22a20", { stitch: "#ffd0b8" }); return s; };
const lidsOf = () => { const s = new Sheet([-0.16, 0.1, 0.16, 0.28]); for (const k of [-1, 1]) { s.felt(oval(k * 0.068, 0.19, 0.054, 0.062, 0), SKIN); s.line([[k * 0.022, 0.18], [k * 0.068, 0.158], [k * 0.112, 0.18]], "#5a2d18", 0.009); } return s; };

/** Angles from hanging straight down, out to its own side; the elbow bends on from there. */
interface Pose { a: number; b: number; ea: number; eb: number; head: number; lean: number; prop: number; la: number; lb: number; cape: number }
const REST: Pose = { a: 0.25, b: 0.25, ea: 0.2, eb: 0.2, head: 0, lean: 0, prop: 0, la: 0, lb: 0, cape: 0 };

/** One puppet. */
class Figure {
  readonly group = new THREE.Group();
  private hip = new THREE.Group();
  private neck = new THREE.Group();
  private arm: { up: THREE.Group; low: THREE.Group }[] = [];
  private hand = new THREE.Group();
  private legs: THREE.Group[] = [];
  private cape: THREE.Mesh | null = null;
  private tie: THREE.Mesh | null = null;
  private lids: THREE.Mesh | null = null;
  readonly skins: THREE.MeshBasicMaterial[] = [];

  constructor(e: Element, private seed: number, light: FeltLight) {
    const d = DRESS[e], metal = e === "storm" || e === "fire", put = (s: Sheet, at: number, to: THREE.Object3D) => { const m = s.mesh(at, light); this.skins.push(m.material); to.add(m); return m; };
    const pivot = (to: THREE.Object3D, x: number, y: number) => { const g = new THREE.Group(); g.position.set(x, y, 0); to.add(g); return g; };
    this.group.add(this.hip);
    put(tailOf(), 1, pivot(this.hip, 0.1, 0.18));
    if (d.cape) this.cape = put(capeOf(d.cape), 2, pivot(this.hip, -0.02, 0.62));
    if (d.legs) for (const k of [-1, 1]) { const l = pivot(this.hip, k * 0.085, 0.27); put(legOf(d.legs), 3, l); this.legs.push(l); }
    // The far arm holds the thing and goes behind; the near one is over everything.
    const wide = !d.legs && !metal && e !== "sea";
    [1, -1].forEach((k, i) => {
      const up = pivot(this.hip, k * 0.15, 0.585), low = pivot(up, 0, -0.19), at = i ? 12 : 4;
      put(upperOf(d, metal), at, up);
      if (!i) {
        this.hand = pivot(low, 0, -0.235);
        const prop = propOf(e);
        if (prop) put(prop, at + 1, this.hand);
      }
      put(lowerOf(d, wide), at + 2, low);
      this.arm.push({ up, low });
    });
    put(bodyOf(e, d), 8, this.hip);
    if (e === "beast") this.tie = put(tieOf(), 9, pivot(this.hip, 0, 0.62));
    this.neck.position.set(0, 0.65, 0);
    this.hip.add(this.neck);
    put(headOf(e, d), 10, this.neck);
    if (e !== "sand" && e !== "fleet") this.lids = put(lidsOf(), 11, this.neck);
    if (e === "sea") put(boatOf(), 16, this.hip);
  }
  pose(t: number, p: Partial<Pose>) {
    const q = { ...REST, ...p }, [far, near] = this.arm;
    this.hip.rotation.z = q.lean;
    far!.up.rotation.z = q.b;
    far!.low.rotation.z = q.eb;
    near!.up.rotation.z = -q.a;
    near!.low.rotation.z = -q.ea;
    // What it holds keeps its own angle, however the arm turns.
    this.hand.rotation.z = -(q.b + q.eb + q.lean) + q.prop;
    this.neck.rotation.z = q.head + 0.03 * sin(t * 1.7 + this.seed);
    // Turned a little to either side as it acts, so its layers slide over each other.
    this.neck.rotation.y = 0.34 * sin(t * 0.83 + this.seed);
    this.neck.rotation.x = 0.1 * sin(t * 1.21 + this.seed);
    this.hip.rotation.y = 0.24 * sin(t * 0.61 + this.seed * 2);
    far!.up.rotation.y = -0.35;
    near!.up.rotation.y = 0.3;
    this.legs[0]?.rotation.set(0, 0, -q.la);
    this.legs[1]?.rotation.set(0, 0, q.lb);
    if (this.cape) { this.cape.rotation.z = q.cape + 0.12 * sin(t * 6.1 + this.seed) + 0.06 * sin(t * 13.7); this.cape.scale.set(1 + 0.05 * sin(t * 8.3), 1 + 0.12 * sin(t * 9.1 + 1), 1); }
    if (this.tie) this.tie.rotation.z = -q.lean * 1.3 + 0.16 * sin(t * 3.1);
    if (this.lids) this.lids.visible = (t * 0.31 + this.seed * 0.37) % 1 < 0.035;
  }
  dispose() {
    this.group.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
    for (const m of this.skins) { m.map?.dispose(); m.dispose(); }
  }
}

export class Monkey {
  readonly group = new THREE.Group();
  private made = new Map<Element, Figure[]>();
  private cast: Figure[] = [];
  private e: Element = "sand";
  private light: FeltLight = { uFrom: { value: new THREE.Vector3(-0.5, 0.7, 0.6) }, uGlow: { value: new THREE.Color() } };

  wear(e: Element, light: THREE.Color) {
    this.e = e;
    for (const f of this.cast) f.group.removeFromParent();
    // Dune's rider has two friends watching, and cheering.
    if (!this.made.has(e)) this.made.set(e, Array.from({ length: e === "sand" ? 3 : 1 }, (_, i) => new Figure(e, i * 2.3, this.light)));
    this.cast = this.made.get(e)!;
    this.light.uGlow.value.copy(light);
    const tint = new THREE.Color(1, 1, 1).lerp(light, 0.22);
    for (const f of this.cast) {
      for (const m of f.skins) m.color.copy(tint);
      this.group.add(f.group);
    }
  }
  dispose() {
    for (const l of this.made.values()) for (const f of l) f.dispose();
    this.made.clear();
  }

  /** `up`, 0 to 1: how far the world has come out. */
  step(t: number, up: number) {
    const e = this.e, at = (x: number, z: number) => heightAt(e, x, z) + 0.0175, main = this.cast[0];
    this.group.visible = up > 0.35;
    if (!main || !this.group.visible) return;
    this.light.uFrom.value.set(-0.55 + 0.25 * sin(t * 0.5), 0.7, 0.6);
    // Each stands up off the page on its fold, a little too far, and settles.
    const rise = clamp((up - 0.4) / 0.5), fold = -(PI / 2) * (1 - rise) + 0.3 * sin(rise * PI * 2) * (1 - rise);
    const stand = (f: Figure, x: number, y: number, z: number, size: number, turn = 0) => { f.group.position.set(x, y, z); f.group.scale.setScalar(size); f.group.rotation.set(fold - 0.12, turn, 0); };
    if (e === "sand") {
      // It beats the sand with its staff until something answers, leaps as that breaks out, and rides on its back.
      const out = Math.max(WORM.out(t), 0.2), k = clamp((t - WORM.at - 0.35) / 1.4), go = ease(k), seat = 0.62, [x, y, z] = WORM.spine(seat * out, t), [x1, y1] = WORM.spine(seat * out + 0.05, t);
      const X = 0.052, Z = 0.092, Y = at(X, Z) - 0.004, beat = Math.max(0, sin(t * 5.2)) ** 2, fear = ease((t - WORM.at + 1.5) / 0.7) * (1 - go), tilt = Math.atan2(y1 - y, x1 - x);
      stand(main, X + (x - X) * go, Y + (y + 0.0345 + 0.0175 - Y) * go + 0.07 * sin(PI * k), Z + (z + 0.012 - Z) * go, 0.074, 0.2 * sin(t * 0.7));
      if (k <= 0) main.pose(t, { b: 0.95 + 0.5 * beat * (1 - fear), eb: 0.9 + 0.3 * beat, prop: PI + 0.08, a: 0.5 + 1.9 * fear, ea: 0.7, head: -0.1 + 0.28 * fear, lean: 0.08 - 0.2 * fear - 0.05 * beat, cape: 0.1 });
      else if (k < 1) main.pose(t, { b: 2.2, eb: 0.4, prop: -0.5, a: 2.3, ea: 0.3, lean: 0.5 * sin(PI * k * 2), head: 0.15, cape: -0.6 });
      else main.pose(t, { b: 0.85 + 0.08 * sin(t * 3.1), eb: 0.75, prop: -0.35 + 0.05 * sin(t * 3.1), a: 2.25 + 0.4 * sin(t * 2.7), ea: 0.35 + 0.3 * sin(t * 2.7 + 0.6), lean: tilt * 0.35 + 0.1 * sin(t * 2.1), head: 0.1 * sin(t * 1.3), cape: 0.15 + 0.1 * sin(t * 1.9) });
      const cheer = ease((t - WORM.at - 1.9) / 0.8), duck = ease((t - WORM.at + 0.4) / 0.5) * (1 - cheer);
      ([[0.118, 0.082, 0.05], [0.142, 0.045, 0.044]] as const).forEach(([x2, z2, size], i) => {
        const f = this.cast[i + 1]!, hop = cheer * Math.abs(sin(t * 4.4 + i * 1.3));
        stand(f, x2, at(x2, z2) - 0.003 + 0.006 * hop - 0.008 * duck, z2, size, -0.25);
        f.pose(t, { a: 0.4 + cheer * (2.0 + 0.4 * sin(t * 7 + i)) + duck * 1.7, ea: 0.3 + duck, b: 0.6 + cheer * 1.5, eb: 0.5 + duck * 0.6, prop: 0.1 - 0.3 * cheer * sin(t * 4.4 + i), lean: 0.1 * sin(t * 2.2 + i) * cheer + 0.15 * duck, head: 0.16 });
      });
    } else if (e === "storm") {
      const a = -t * 1.3, r = 0.085 + 0.012 * sin(t * 0.7);
      stand(main, cos(a) * r, 0.085 + 0.022 * sin(t * 1.1), 0.02 + sin(a) * r * 0.72, 0.074);
      main.pose(t, { lean: 0.5 * sin(t * 1.3), a: 2.3 + 0.6 * sin(t * 9), ea: 0.5, b: 1.5, eb: 0.4, prop: -0.5, la: 0.5 * sin(t * 10), lb: -0.5 * sin(t * 10), head: 0.2, cape: 0.3 });
    } else if (e === "sea") {
      const a = -t * 0.62, r = 0.09, row = t * 5;
      stand(main, cos(a) * r, 0.012 + 0.004 * sin(t * 3), 0.012 + sin(a) * r * 0.74, 0.076);
      main.pose(t, { lean: 0.16 * sin(t * 2.2), b: 0.9 + 0.35 * sin(row), eb: 0.8 + 0.4 * cos(row), prop: 2.6 + 0.3 * sin(row), a: 0.6 + 0.4 * sin(row), ea: -0.9, head: 0.12 * sin(t * 1.4) });
    } else if (e === "stars") {
      stand(main, -0.085 + 0.012 * sin(t * 0.31), 0.075 + 0.012 * sin(t * 0.47), 0.085, 0.08);
      main.pose(t, { lean: 0.25 + 0.25 * sin(t * 0.36), a: 2.4 + 0.4 * sin(t * 2.6), ea: 0.3 + 0.4 * sin(t * 2.6), b: 0.9 + 0.2 * sin(t * 0.8), la: 0.3 + 0.2 * sin(t * 0.8), lb: 0.2 + 0.2 * cos(t * 0.7) });
    } else if (e === "fire") {
      const jump = Math.max(0, sin(t * 1.1) - 0.9) * 10;
      stand(main, -0.098, at(-0.098, 0.062) - 0.004 + 0.012 * Math.abs(sin(t * 9)) * jump, 0.066, 0.08);
      main.pose(t, { b: 0.95 + 0.06 * sin(t * 1.9), eb: 0.6, prop: -0.85, a: 0.4 + 1.9 * jump, ea: 0.4, head: -0.1 + 0.08 * sin(t * 1.4) });
    } else if (e === "frost") {
      const w = t * 3;
      stand(main, 0.035, at(0.035, 0.09) - 0.004, 0.094, 0.08);
      main.pose(t, { lean: -0.12 + 0.05 * sin(w), b: 0.9 + 0.06 * sin(w), eb: 0.7, prop: -0.12, a: 0.9 + 0.5 * sin(w), ea: 0.7, head: 0.08 });
    } else if (e === "wild") {
      const w = t * 0.2, x = 0.115 * sin(w), z = 0.104, step = t * 5;
      stand(main, x, at(x, z) - 0.004 + 0.002 * Math.abs(sin(step)), z, 0.078, 0.15 * sin(t));
      main.pose(t, { lean: 0.06 * sin(step), b: 0.8 + 0.1 * sin(step), eb: 0.8, prop: -0.08, a: 0.3 + 0.3 * sin(step), ea: 0.4, head: 0.2 * sin(t * 0.9) });
    } else if (e === "beast") {
      // Standing its ground, more or less: it hops back as the thing comes down, and swings.
      const k = (0.5 + 0.5 * sin(t * 0.95)) ** 5, x = -0.06 - 0.02 * k, z = 0.08 + 0.016 * k;
      stand(main, x, at(x, z) - 0.002 + 0.02 * sin(PI * k), z, 0.082, 0.25);
      main.pose(t, { lean: 0.05 + 0.28 * k, b: 1.0 + 1.3 * k + 0.1 * sin(t * 3), eb: 0.6 - 0.2 * k, prop: -0.75 + 0.9 * k, a: 0.6 + 1.3 * k, ea: 0.9, la: 0.22 + 0.3 * k, lb: 0.25, head: -0.12 - 0.1 * k });
    } else if (e === "fleet") {
      // On the back of our ship; own.ts moves it the same way.
      const kick = Math.max(0, sin(t * 2.2)) * Math.max(0, sin(t * 26));
      stand(main, -0.041 + 0.04 * sin(t * 0.3), 0.118 + 0.006 * sin(t * 0.8) + 0.0125 + 0.0175, 0.052, 0.074, 0.15);
      main.pose(t, { b: 1.35 + 0.1 * kick, eb: 0.75, prop: -0.75 - 0.15 * sin(t * 0.7), a: 0.9 + 0.3 * sin(t * 1.7), ea: 1.1, la: 0.2, lb: 0.22, lean: 0.05 * sin(t * 1.6) + 0.05 * kick, head: -0.1 });
    } else {
      stand(main, -0.092 + 0.006 * sin(t * 0.6), 0.072 + 0.01 * sin(t * 1.3), 0.075, 0.08);
      main.pose(t, { b: 1.7 + 0.2 * sin(t * 1.7), eb: 0.5, prop: -0.4, a: 1.7 + 0.35 * sin(t * 1.7 + 1), ea: 0.6, lean: 0.07 * sin(t * 0.9), head: 0.1 });
    }
  }
}
