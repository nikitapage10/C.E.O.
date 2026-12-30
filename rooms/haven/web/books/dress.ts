import type { Element } from "./element.ts";
import { PI, Sheet, cos, oval, round, sin, type P } from "./felt.ts";
import type { Dress } from "./scene.ts";

/**
 * What the felt monkeys are cut from and what they wear (#1393). Everything is measured on a puppet one unit tall, y up from its hem.
 */

const FUR0 = "#7d4a26", SKIN = "#e0ac7a", WOOD = "#6d4424", STEEL = "#8d99a8", GOLD = "#cf9d3c";
/** What the shared worlds' monkeys wear. */
export const DRESS: Record<Element, Dress> = {
  sand: { body: "wrap", cloth: "#b08d62", sleeve: "#a27e54", trim: "#94744c", hood: "#b08d62", cape: "#9c3b1e", face: "goggles", prop: "crook" },
  storm: { body: "armor", cloth: STEEL, sleeve: "#5c6b80", cape: "#23539f", legs: "#4a3526", hat: "helm", hatColor: "#2a63c4", prop: "spear" },
  sea: { body: "sailor", cloth: "#ece4d2", sleeve: "#ece4d2", trim: "#1c3a6b", hat: "sailor", prop: "paddle", boat: "#8a5428" },
  stars: { body: "space", cloth: "#e4e1da", sleeve: "#e4e1da", legs: "#d8d4cb", trim: "#d8622a", hat: "bubble" },
  fire: { body: "armor", cloth: STEEL, sleeve: "#6b5446", cape: "#a02316", hat: "helm", hatColor: "#c22e1c", prop: "banana" },
  frost: { body: "coat", cloth: "#bb3d26", sleeve: "#ad3520", hood: "#bb3d26", trim: "#f3ece0", prop: "flag" },
  wild: { body: "coat", cloth: "#3f6136", sleeve: "#37562f", hood: "#3f6136", prop: "lantern" },
  arcane: { body: "robe", cloth: "#51308f", sleeve: "#472a80", trim: "#f0c64a", hat: "wizard", prop: "staff" },
  beast: { body: "shirt", cloth: "#e9e6df", sleeve: "#e9e6df", legs: "#2c3547", trim: "#1f9c8c", hat: "band", prop: "sword", tie: "#c22a20" },
  fleet: { body: "marine", cloth: "#5b6842", sleeve: "#dcd9d0", legs: "#d3cfc4", trim: "#3f4a2c", hat: "marine", prop: "blaster" },
};

const HEM: P[] = [[-0.11, 0.66], [0, 0.69], [0.11, 0.66], [0.17, 0.52], [0.19, 0.34], [0.235, 0.14], [0.25, 0.0], [0.16, 0.035], [0.08, -0.01], [0, 0.03], [-0.09, -0.012], [-0.17, 0.03], [-0.25, 0.0], [-0.235, 0.16], [-0.19, 0.34], [-0.17, 0.52]];
const TRUNK: P[] = [[-0.1, 0.66], [0, 0.685], [0.1, 0.66], [0.165, 0.55], [0.18, 0.4], [0.165, 0.25], [0.08, 0.215], [-0.08, 0.215], [-0.165, 0.25], [-0.18, 0.4], [-0.165, 0.55]];

export function bodyOf(d: Dress): Sheet {
  const s = new Sheet([-0.33, -0.05, 0.33, 0.76]), e = d.body, trim = d.trim ?? "#5b3a20", trunk = Boolean(d.legs) || e === "sailor", own = round(trunk ? TRUNK : HEM);
  if (e === "armor") {
    s.felt(round([[-0.15, 0.4], [0.15, 0.4], [0.2, 0.2], [0.21, 0.06], [0.1, 0.09], [0, 0.05], [-0.1, 0.09], [-0.21, 0.06], [-0.2, 0.2]]), "#5a3822", { stitch: "#c9a36c" });
    s.felt(round(TRUNK.map(([x, y]) => [x * 1.02, Math.max(y, 0.3)] as const)), d.cloth, { shine: 0.75 });
    s.sew([[0, 0.65], [0.005, 0.5], [0, 0.33]], "#e8c27a", false);
    for (const k of [-1, 1]) s.felt(oval(k * 0.155, 0.6, 0.08, 0.06), d.cloth, { shine: 0.8 });
    s.button(0, 0.56, 0.022, trim === "#5b3a20" ? GOLD : trim);
    return s;
  }
  if (e === "bare") {
    // Its own fur, and a paler belly.
    s.felt(own, d.fur ?? FUR0, { fur: 0.03 });
    s.felt(round([[-0.075, 0.6], [0.075, 0.6], [0.11, 0.42], [0.08, 0.27], [-0.08, 0.27], [-0.11, 0.42]]), SKIN, { flat: true, fur: 0.02 });
    return s;
  }
  s.felt(own, d.cloth, { stitch: trunk ? undefined : "rgba(255,240,210,.55)" });
  if (e === "wrap") {
    // Wrapped cloth: folds, a belt, a pouch.
    s.felt(round([[-0.13, 0.65], [0.03, 0.66], [0.17, 0.42], [0.2, 0.3], [0.08, 0.33], [-0.03, 0.46]]), trim, { stitch: "rgba(255,235,200,.5)" });
    s.felt(round([[-0.195, 0.36], [0, 0.33], [0.195, 0.36], [0.2, 0.3], [0, 0.265], [-0.2, 0.3]]), "#5b3a20", { stitch: "#d8a862" });
    s.felt(round([[0.05, 0.31], [0.14, 0.32], [0.15, 0.22], [0.1, 0.19], [0.05, 0.22]]), "#7a4c28", { stitch: "#d8a862" });
    for (const [x0, k] of [[-0.12, 0.02], [-0.02, -0.01], [0.09, 0.03]] as const) s.line([[x0, 0.26], [x0 + k, 0.14], [x0 + k * 2, 0.02]], "rgba(50,28,12,.35)", 0.012);
  } else if (e === "sailor") {
    s.x.save();
    s.trace(own);
    s.x.clip();
    for (let i = 0; i < 7; i++) s.felt(round([[-0.22, 0.27 + i * 0.062], [0, 0.255 + i * 0.062], [0.22, 0.27 + i * 0.062], [0.22, 0.298 + i * 0.062], [0, 0.283 + i * 0.062], [-0.22, 0.298 + i * 0.062]]), trim, { flat: true });
    s.x.restore();
    s.felt(round([[-0.1, 0.67], [0.1, 0.67], [0.04, 0.55], [0.0, 0.5], [-0.04, 0.55]]), "#b8321f", { stitch: "#ffd9b0" });
  } else if (e === "space" || e === "marine") {
    if (e === "marine") for (const k of [-1, 1]) s.felt(oval(k * 0.155, 0.6, 0.085, 0.062), trim, { stitch: "#a9b586" });
    s.felt(round([[-0.105, 0.55], [0.105, 0.55], [0.115, 0.4], [-0.115, 0.4]]), e === "space" ? "#bfc4ca" : trim, { stitch: "rgba(255,255,255,.5)" });
    for (const [i, c] of ["#e8463a", "#f2b632", "#4fb7e8"].entries()) s.button(-0.06 + i * 0.06, 0.5, 0.017, c);
    s.felt(round([[-0.175, 0.31], [0.175, 0.31], [0.17, 0.26], [-0.17, 0.26]]), trim, { stitch: "rgba(255,255,255,.4)" });
  } else if (e === "shirt") {
    // The shirt it wore to work.
    s.sew([[0.012, 0.6], [0.018, 0.45], [0.012, 0.28]], "rgba(120,115,105,.9)", false);
    s.felt(round([[0.05, 0.53], [0.125, 0.53], [0.12, 0.44], [0.055, 0.44]]), "#dcd8ce", { stitch: "#8d887c" });
    for (const [i, c] of ["#2359b8", "#b3261e"].entries()) s.line([[0.075 + i * 0.022, 0.5], [0.073 + i * 0.022, 0.565]], c, 0.011);
    s.felt(round([[-0.17, 0.285], [0.17, 0.285], [0.165, 0.235], [-0.165, 0.235]]), "#3a2417", { stitch: "#b98c57" });
    s.felt(round([[-0.026, 0.29], [0.026, 0.29], [0.024, 0.235], [-0.024, 0.235]]), GOLD, { shine: 0.7 });
    for (const k of [-1, 1]) s.felt(round([[0, 0.665], [k * 0.095, 0.675], [k * 0.075, 0.585], [k * 0.02, 0.61]]), "#f4f2ec", { stitch: "#a7a294" });
  } else if (e === "robe") {
    for (let i = 0; i < 9; i++) { const x0 = -0.15 + ((i * 0.37) % 0.3), y0 = 0.06 + ((i * 0.61) % 0.45); s.felt(Array.from({ length: 10 }, (_, k) => { const a = (k / 10) * PI * 2 + 1.57, r = k % 2 ? 0.009 : 0.022; return [x0 + cos(a) * r, y0 + sin(a) * r] as const; }), d.trim ?? "#f0c64a"); }
    s.felt(round([[-0.19, 0.35], [0.19, 0.35], [0.195, 0.3], [-0.195, 0.3]]), d.trim ?? GOLD, { stitch: "#fff0c0" });
  } else if (e === "tee") {
    // A shirt with a mark on its chest, and a belt.
    s.felt(round([[-0.07, 0.665], [0, 0.69], [0.07, 0.665], [0.04, 0.63], [0, 0.615], [-0.04, 0.63]]), SKIN, { flat: true });
    s.felt(Array.from({ length: 10 }, (_, k) => { const a = (k / 10) * PI * 2 + 1.57, r = k % 2 ? 0.035 : 0.072; return [cos(a) * r, 0.45 + sin(a) * r] as const; }), trim, { stitch: "rgba(255,255,255,.5)" });
    s.felt(round([[-0.17, 0.285], [0.17, 0.285], [0.165, 0.245], [-0.165, 0.245]]), "#3a2417", { stitch: "#b98c57" });
  } else if (e === "gown") {
    // Laced to the waist, with a skirt that catches the light in long folds.
    s.felt(round([[-0.1, 0.66], [0, 0.6], [0.1, 0.66], [0.15, 0.5], [0.12, 0.37], [0, 0.35], [-0.12, 0.37], [-0.15, 0.5]]), trim, { stitch: "rgba(255,240,210,.7)" });
    for (let i = 0; i < 4; i++) s.sew([[-0.04, 0.57 - i * 0.05], [0.04, 0.545 - i * 0.05]], "#f4e6c4", false, 0.006);
    for (const k of [-0.16, -0.08, 0.01, 0.09, 0.17]) s.line([[k * 0.6, 0.34], [k * 0.9, 0.2], [k * 1.2, 0.03]], "rgba(20,6,20,.3)", 0.014);
    s.felt(round([[-0.25, 0.05], [0, 0.075], [0.25, 0.05], [0.25, -0.005], [0, 0.015], [-0.25, -0.005]]), trim, { stitch: "rgba(255,240,210,.5)" });
  } else if (e === "tux") {
    s.felt(round([[-0.055, 0.67], [0.055, 0.67], [0.045, 0.42], [0, 0.34], [-0.045, 0.42]]), "#f4f2ec");
    for (const k of [-1, 1]) s.felt(round([[k * 0.03, 0.67], [k * 0.11, 0.665], [k * 0.1, 0.52], [k * 0.02, 0.36], [k * 0.05, 0.53]]), trim, { stitch: "rgba(255,255,255,.25)" });
    s.felt(round([[0, 0.65], [-0.06, 0.685], [-0.06, 0.62], [0, 0.645], [0.06, 0.62], [0.06, 0.685]]), d.tie ?? "#b3261e");
  } else if (e === "leather") {
    // Straps across, buckles, and stitched panels.
    s.felt(round([[-0.17, 0.62], [-0.12, 0.66], [0.17, 0.33], [0.14, 0.28]]), trim, { stitch: "#e0b878" });
    s.felt(round([[-0.18, 0.33], [0.18, 0.33], [0.175, 0.27], [-0.175, 0.27]]), trim, { stitch: "#e0b878" });
    s.felt(round([[-0.03, 0.34], [0.03, 0.34], [0.028, 0.262], [-0.028, 0.262]]), STEEL, { shine: 0.8 });
    s.button(-0.03, 0.525, 0.02, GOLD);
  } else {
    s.sew([[0, 0.64], [0.006, 0.4], [0, 0.06]], "rgba(255,235,200,.7)", false, 0.007);
    for (let i = 0; i < 3; i++) s.felt(round([[-0.035, 0.52 - i * 0.12], [0.035, 0.528 - i * 0.12], [0.035, 0.505 - i * 0.12], [-0.035, 0.497 - i * 0.12]]), WOOD);
    if (d.trim && !trunk) s.felt(round([[-0.25, 0.035], [0, 0.06], [0.25, 0.035], [0.25, -0.02], [0, 0.005], [-0.25, -0.02]]), d.trim, { fur: 0.03 });
  }
  return s;
}

export function headOf(d: Dress): Sheet {
  const s = new Sheet([-0.36, -0.1, 0.4, 0.86]), hat = d.hat, tint = d.hatColor, FUR = d.fur ?? FUR0, helm = hat === "helm" || hat === "marine";
  if (hat === "mane") s.felt(round([[-0.2, -0.08], [-0.3, 0.05], [-0.29, 0.25], [-0.2, 0.42], [0, 0.5], [0.2, 0.42], [0.29, 0.25], [0.3, 0.05], [0.2, -0.08], [0, -0.02]]), tint ?? "#8c2f1a", { fur: 0.07 });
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
  if (d.face === "goggles") {
    for (const k of [-1, 1]) {
      s.felt(oval(k * 0.074, 0.19, 0.074, 0.07, 0), "#4e3019", { stitch: "#c79a5c" });
      s.felt(oval(k * 0.074, 0.19, 0.05, 0.047, 0), "#2f86ff", { shine: 0.85 });
    }
    s.line([[-0.2, 0.215], [-0.14, 0.2]], "#3a2313", 0.026);
    s.line([[0.14, 0.2], [0.2, 0.215]], "#3a2313", 0.026);
    if (d.cape) s.felt(round([[-0.19, 0.015], [0, 0.045], [0.19, 0.015], [0.2, -0.07], [0, -0.095], [-0.2, -0.07]]), d.cape, { stitch: "#f0b072" });
  }
  if (d.face === "beard") s.felt(round([[-0.14, 0.06], [-0.06, 0.05], [0, 0.03], [0.06, 0.05], [0.14, 0.06], [0.13, -0.06], [0.05, -0.095], [0, -0.075], [-0.05, -0.095], [-0.13, -0.06]]), tint ?? "#d8d2c6", { fur: 0.05 });
  if (d.face === "glasses") { for (const k of [-1, 1]) s.line([...oval(k * 0.072, 0.19, 0.062, 0.06, 0), [k * 0.072 + 0.062, 0.19]], "#1c1a18", 0.013); s.line([[-0.012, 0.2], [0.012, 0.2]], "#1c1a18", 0.012); }
  if (d.face === "mask") s.felt(round([[-0.18, 0.22], [-0.07, 0.262], [0, 0.235], [0.07, 0.262], [0.18, 0.22], [0.15, 0.14], [0.07, 0.125], [0, 0.155], [-0.07, 0.125], [-0.15, 0.14]]), d.trim ?? "#1c1a22", { stitch: "rgba(255,255,255,.4)" });
  if (d.face === "mask") for (const k of [-1, 1]) { s.felt(oval(k * 0.068, 0.192, 0.035, 0.03, 0), "#fbf6ea", { flat: true }); s.button(k * 0.064, 0.19, 0.019); }
  if (d.face === "scar") s.sew([[0.05, 0.28], [0.085, 0.2], [0.1, 0.1]], "#a3342a", false, 0.012);
  if (d.hood) {
    // The hood's rim comes down over the brow.
    const rim: P[] = [];
    for (let i = 0; i <= 22; i++) { const a = -0.5 + (i / 22) * (PI + 1); rim.push([cos(a) * 0.235, 0.15 + sin(a) * 0.225]); }
    for (let i = 22; i >= 0; i--) { const a = -0.5 + (i / 22) * (PI + 1); rim.push([cos(a) * 0.178, 0.145 + sin(a) * 0.168]); }
    s.felt(rim, d.body === "coat" && d.trim ? d.trim : d.hood, d.body === "coat" && d.trim ? { fur: 0.045 } : { stitch: undefined });
  }
  if (helm) {
    const drab = hat === "marine";
    s.felt(round([[-0.225, 0.2], [-0.2, 0.33], [-0.1, 0.42], [0, 0.445], [0.1, 0.42], [0.2, 0.33], [0.225, 0.2], [0.13, 0.268], [0, 0.285], [-0.13, 0.268]]), tint && drab ? tint : drab ? "#5b6842" : d.cloth, drab ? { stitch: "#b8c492" } : { shine: 0.85 });
    if (drab) {
      s.felt(round([[-0.17, 0.25], [0, 0.272], [0.17, 0.25], [0.165, 0.155], [0.05, 0.15], [0, 0.17], [-0.05, 0.15], [-0.165, 0.155]]), "#f0951f", { shine: 0.95 });
      s.line([[0.17, 0.36], [0.21, 0.5]], "#2c321e", 0.012);
      s.button(0.212, 0.51, 0.02, "#e8463a");
    } else s.felt(round([[-0.03, 0.42], [-0.12, 0.52], [-0.04, 0.56], [0.08, 0.57], [0.2, 0.5], [0.09, 0.49], [0.03, 0.42]]), tint ?? "#c22e1c", { fur: 0.05 });
  }
  if (hat === "sailor") {
    s.felt(round([[-0.16, 0.33], [-0.18, 0.43], [-0.05, 0.48], [0.11, 0.47], [0.18, 0.4], [0.15, 0.33]]), "#f7f2e6");
    s.felt(round([[-0.185, 0.355], [0, 0.375], [0.185, 0.35], [0.18, 0.295], [0, 0.312], [-0.18, 0.298]]), "#f7f2e6", { stitch: "#2a4c86" });
  }
  if (hat === "wizard") {
    s.felt(round([[-0.17, 0.32], [-0.09, 0.52], [0.0, 0.68], [0.16, 0.76], [0.27, 0.71], [0.14, 0.67], [0.12, 0.5], [0.17, 0.32], [0, 0.29]]), tint ?? d.cloth);
    s.felt(round([[-0.33, 0.27], [-0.17, 0.35], [0, 0.365], [0.17, 0.35], [0.33, 0.28], [0.18, 0.282], [0, 0.27], [-0.18, 0.278]]), tint ?? d.sleeve, { stitch: "#e9c45a" });
    s.felt(round([[-0.16, 0.4], [0, 0.415], [0.155, 0.395], [0.165, 0.345], [0, 0.36], [-0.172, 0.348]]), GOLD);
    s.button(0.0, 0.385, 0.024, "#b03ff0");
  }
  if (hat === "band" || hat === "bandana") {
    // A band round its brow, tied in a hurry.
    s.felt(round([[-0.205, 0.265], [0, 0.31], [0.205, 0.265], [0.2, 0.315], [0, 0.36], [-0.2, 0.315]]), tint ?? d.trim ?? "#1f9c8c", { stitch: "rgba(255,255,255,.6)" });
    s.felt(round([[0.19, 0.3], [0.31, 0.36], [0.33, 0.31], [0.24, 0.27], [0.32, 0.2], [0.27, 0.17], [0.19, 0.265]]), tint ?? d.trim ?? "#1f9c8c");
  }
  if (hat === "bubble") {
    s.x.fillStyle = "rgba(150,196,255,.13)";
    s.trace(oval(0, 0.16, 0.3, 0.3, 0));
    s.x.fill();
    s.line([...oval(0, 0.16, 0.3, 0.3, 0), [0.3, 0.16]], "rgba(214,232,255,.75)", 0.011);
    s.line(Array.from({ length: 12 }, (_, i) => [cos(2 + i * 0.07) * 0.25, 0.16 + sin(2 + i * 0.07) * 0.25] as const), "rgba(255,255,255,.9)", 0.02);
    s.felt(round([[-0.17, -0.04], [0, -0.01], [0.17, -0.04], [0.165, -0.09], [0, -0.07], [-0.165, -0.09]]), d.trim ?? "#d8622a", { stitch: "#ffe1c4" });
  }
  const top = tint ?? GOLD;
  if (hat === "bandana") s.felt(round([[-0.205, 0.29], [-0.15, 0.4], [0, 0.445], [0.15, 0.4], [0.205, 0.29], [0, 0.33]]), top, { stitch: "rgba(255,255,255,.4)" });
  if (hat === "crown") { s.felt(round([[-0.17, 0.3], [-0.19, 0.44], [-0.1, 0.38], [-0.05, 0.5], [0, 0.39], [0.05, 0.5], [0.1, 0.38], [0.19, 0.44], [0.17, 0.3], [0, 0.33]], 4), top, { shine: 0.8 }); for (const q of [-0.1, 0, 0.1]) s.button(q, 0.355 - Math.abs(q) * 0.15, 0.018, "#c2264a"); }
  if (hat === "cap") { s.felt(round([[-0.2, 0.27], [-0.18, 0.37], [-0.05, 0.45], [0.1, 0.43], [0.19, 0.35], [0.2, 0.27], [0, 0.305]]), top, { stitch: "rgba(255,255,255,.4)" }); s.felt(round([[-0.02, 0.3], [0.2, 0.29], [0.35, 0.25], [0.33, 0.225], [0.17, 0.245], [0, 0.275]]), top); }
  if (hat === "beanie") { s.felt(round([[-0.205, 0.27], [-0.18, 0.39], [0, 0.47], [0.18, 0.39], [0.205, 0.27], [0, 0.3]]), top, { fur: 0.03 }); s.felt(round([[-0.215, 0.3], [0, 0.335], [0.215, 0.3], [0.21, 0.245], [0, 0.275], [-0.21, 0.245]]), d.trim ?? top, { stitch: "rgba(255,255,255,.5)" }); s.felt(oval(0, 0.49, 0.045), d.trim ?? "#f3ece0", { fur: 0.05 }); }
  if (hat === "tophat" || hat === "bowler") { if (hat === "tophat") s.felt(round([[-0.14, 0.32], [-0.155, 0.6], [0, 0.63], [0.155, 0.6], [0.14, 0.32]], 5), top); else s.felt(round([[-0.16, 0.31], [-0.15, 0.42], [0, 0.49], [0.15, 0.42], [0.16, 0.31]]), top); s.felt(round([[-0.27, 0.315], [0, 0.35], [0.27, 0.315], [0.24, 0.275], [0, 0.3], [-0.24, 0.275]]), top, { stitch: "rgba(255,255,255,.3)" }); s.felt(round([[-0.148, 0.38], [0, 0.4], [0.148, 0.38], [0.148, 0.335], [0, 0.352], [-0.148, 0.335]]), d.trim ?? "#8c2f1a"); }
  if (hat === "horns") for (const q of [-1, 1]) { s.felt(round([[q * 0.1, 0.31], [q * 0.19, 0.42], [q * 0.17, 0.56], [q * 0.24, 0.45], [q * 0.2, 0.28]]), tint ?? "#e6dcc2", { shine: 0.4 }); s.line([[q * 0.14, 0.36], [q * 0.19, 0.33]], "rgba(70,40,20,.5)", 0.01); }
  if (hat === "phones") { s.line(Array.from({ length: 16 }, (_, i) => { const a = 0.25 + (i / 15) * (PI - 0.5); return [cos(a) * 0.235, 0.17 + sin(a) * 0.255] as const; }), "#23252b", 0.036); for (const q of [-1, 1]) { s.felt(oval(q * 0.235, 0.17, 0.06, 0.085), "#2b2e36", { shine: 0.3 }); s.felt(oval(q * 0.245, 0.17, 0.034, 0.055), top); } }
  if (hat === "halo") { s.glow(0, 0.56, 0.2, "rgba(255,220,130,.5)"); s.line([...oval(0, 0.56, 0.15, 0.042, 0), [0.15, 0.56]], "#ffdf86", 0.026); }
  if (hat === "bun") { s.felt(oval(0.02, 0.45, 0.085), tint ?? "#3a2114", { fur: 0.03 }); s.felt(round([[-0.2, 0.2], [-0.19, 0.33], [-0.06, 0.4], [0.08, 0.4], [0.19, 0.33], [0.2, 0.2], [0.1, 0.31], [-0.02, 0.335], [-0.12, 0.29]]), tint ?? "#3a2114", { fur: 0.03 }); }
  if (hat === "mane") s.felt(round([[-0.215, 0.12], [-0.21, 0.31], [-0.07, 0.41], [0.09, 0.4], [0.21, 0.3], [0.215, 0.12], [0.15, 0.27], [0.03, 0.325], [-0.12, 0.27]]), tint ?? "#8c2f1a", { fur: 0.05 });
  return s;
}

export const upperOf = (d: Dress, metal: boolean) => { const s = new Sheet([-0.1, -0.27, 0.1, 0.08]); s.felt(round([[-0.045, 0.03], [0.045, 0.03], [0.06, -0.05], [0.052, -0.2], [0, -0.235], [-0.052, -0.2], [-0.06, -0.05]]), d.sleeve, metal ? { shine: 0.4 } : {}); return s; };
export function lowerOf(d: Dress, wide: boolean): Sheet {
  const s = new Sheet([-0.13, -0.33, 0.13, 0.08]);
  // The hand first, then the sleeve over its wrist.
  s.felt(round([[-0.03, -0.17], [0.03, -0.17], [0.05, -0.215], [0.045, -0.262], [0.02, -0.285], [-0.02, -0.285], [-0.045, -0.262], [-0.05, -0.215]]), SKIN);
  for (const k of [-0.016, 0.004, 0.023]) s.line([[k, -0.245], [k * 1.1, -0.279]], "rgba(110,60,30,.6)", 0.005);
  s.felt(round([[-0.04, 0.03], [0.04, 0.03], [0.05, -0.06], [wide ? 0.085 : 0.046, -0.17], [0, wide ? -0.205 : -0.19], [wide ? -0.085 : -0.046, -0.17], [-0.05, -0.06]]), d.sleeve, { stitch: "rgba(255,240,215,.4)" });
  return s;
}
export function legOf(d: Dress): Sheet {
  const s = new Sheet([-0.12, -0.31, 0.14, 0.08]), bare = d.barefoot;
  s.felt(round([[-0.055, 0.04], [0.055, 0.04], [0.055, -0.1], [0.045, -0.23], [-0.045, -0.23], [-0.055, -0.1]]), d.legs!, bare ? { fur: 0.024 } : {});
  if (bare) {
    s.felt(round([[-0.045, -0.215], [0.04, -0.215], [0.11, -0.245], [0.115, -0.275], [0.05, -0.29], [-0.05, -0.285]]), SKIN);
    for (const k of [0.06, 0.08, 0.098]) s.line([[k, -0.262], [k + 0.004, -0.282]], "rgba(110,60,30,.6)", 0.005);
  } else s.felt(round([[-0.055, -0.2], [0.05, -0.2], [0.1, -0.245], [0.1, -0.285], [-0.055, -0.285]]), "#3a2417", { stitch: "#b98c57" });
  for (const p of d.sewn?.leg ?? []) s.lay(p);
  return s;
}
export function tailOf(FUR = FUR0): Sheet {
  const s = new Sheet([-0.1, -0.08, 0.46, 0.5]), mid: P[] = Array.from({ length: 34 }, (_, i) => { const k = i / 33, a = -0.6 + k * 5.4, r = 0.2 * (1 - k * 0.62); return [0.21 - cos(a) * r * 1.05, 0.2 + sin(a) * r * 1.2] as const; }), at = (i: number, off: number): P => { const p = mid[i]!, q = mid[Math.min(33, i + 1)]!, o = mid[Math.max(0, i - 1)]!, dx = q[0] - o[0], dy = q[1] - o[1], l = Math.hypot(dx, dy) || 1; return [p[0] - (dy / l) * off, p[1] + (dx / l) * off]; };
  s.felt([...mid.map((_, i) => at(i, 0.022)), ...mid.map((_, i) => at(33 - i, -0.022))], FUR, { fur: 0.028 });
  return s;
}
export function capeOf(color: string): Sheet {
  const s = new Sheet([-0.62, -0.42, 0.1, 0.1]);
  s.felt(round([[0.04, 0.04], [-0.06, 0.05], [-0.24, 0.02], [-0.42, 0.03], [-0.58, -0.05], [-0.5, -0.12], [-0.57, -0.22], [-0.4, -0.2], [-0.3, -0.3], [-0.17, -0.2], [-0.02, -0.1]]), color, { stitch: "rgba(255,220,180,.5)" });
  for (const k of [0, 0.07, 0.14]) s.line([[-0.05, -k * 0.6], [-0.24, -0.03 - k], [-0.45, -0.06 - k]], "rgba(20,4,2,.28)", 0.014);
  return s;
}

/** What is in its hand, held at (0, 0) and standing up from it. */
export function propOf(d: Dress): Sheet | null {
  const e = d.prop, hue = d.propColor;
  if (!e) return null;
  const s = new Sheet([-0.3, -0.62, 0.3, 0.88]), pole = (long: number, r = 0.015) => s.felt(round([[-r, -long * 0.42], [r, -long * 0.42], [r * 1.25, 0], [r * 0.9, long * 0.58], [-r * 0.9, long * 0.58], [-r * 0.8, 0.05]]), WOOD);
  if (e === "sword") {
    // Light all along the blade, not one round spot in the middle of it.
    for (let y = 0.12; y < 0.72; y += 0.1) s.glow(0, y, 0.15, hue ? `${hue}18` : "rgba(110,255,225,.1)");
    s.felt(round([[-0.03, 0.08], [0.03, 0.08], [0.036, 0.4], [0.022, 0.62], [0, 0.72], [-0.022, 0.62], [-0.036, 0.4]]), hue ?? "#cfeee6", { shine: 0.9 });
    s.line([[0, 0.12], [0.002, 0.4], [0, 0.63]], "rgba(40,150,130,.55)", 0.006);
    s.felt(round([[-0.1, 0.085], [0, 0.065], [0.1, 0.085], [0.105, 0.05], [0, 0.03], [-0.105, 0.05]]), GOLD, { shine: 0.7 });
    s.felt(round([[-0.016, 0.05], [0.016, 0.05], [0.016, -0.075], [-0.016, -0.075]]), "#5b3a20", { stitch: "#d8a862" });
    s.button(0, -0.09, 0.024, "#1fb5a0");
    return s;
  }
  if (e === "blaster") {
    s.felt(round([[-0.045, -0.09], [0.02, -0.09], [0.05, 0.08], [0.05, 0.38], [0.03, 0.46], [-0.03, 0.46], [-0.05, 0.38], [-0.05, 0.06]]), "#8b939c", { shine: 0.6 });
    s.felt(round([[-0.065, 0.14], [0.065, 0.14], [0.065, 0.24], [-0.065, 0.24]]), "#5b6842", { stitch: "#b8c492" });
    s.felt(oval(0, 0.47, 0.034, 0.022), "#ffb02e");
    s.glow(0, 0.5, 0.11, "rgba(150,255,170,.6)");
    return s;
  }
  const bar = (r: number, lo: number, hi: number, c: string, o: { shine?: number; stitch?: string } = {}) => s.felt(round([[-r, lo], [r, lo], [r * 1.05, (lo + hi) / 2], [r * 0.95, hi], [-r * 0.95, hi], [-r * 1.05, (lo + hi) / 2]]), c, o), c = hue ?? "#c9402a";
  switch (e) {
    case "book": for (const q of [-1, 1]) { s.felt(round([[0, -0.09], [q * 0.17, -0.05], [q * 0.18, 0.18], [0, 0.14]], 4), c, { stitch: "rgba(255,235,200,.6)" }); s.felt(round([[0, -0.07], [q * 0.155, -0.035], [q * 0.162, 0.165], [0, 0.13]], 4), "#f4ead2"); for (let i = 0; i < 4; i++) s.line([[q * 0.03, 0.09 - i * 0.035], [q * 0.13, 0.115 - i * 0.035]], "rgba(70,50,30,.5)", 0.006); } return s;
    case "wand": s.glow(0, 0.36, 0.2, `${hue ?? "#ffe08a"}cc`); bar(0.012, -0.08, 0.34, "#3b2415"); s.felt(Array.from({ length: 10 }, (_, k) => { const a = (k / 10) * PI * 2 + 1.57, r = k % 2 ? 0.022 : 0.055; return [cos(a) * r, 0.37 + sin(a) * r] as const; }), hue ?? "#ffe08a", { shine: 0.8 }); return s;
    case "mic": bar(0.02, -0.1, 0.12, "#22242a", { shine: 0.6 }); s.felt(oval(0, 0.16, 0.05), STEEL, { shine: 0.9, stitch: "#444" }); return s;
    case "brush": bar(0.014, -0.14, 0.22, WOOD); bar(0.022, 0.2, 0.26, STEEL, { shine: 0.8 }); s.felt(round([[-0.026, 0.25], [0.026, 0.25], [0.034, 0.33], [0.006, 0.42], [-0.032, 0.34]]), c, { fur: 0.03 }); return s;
    case "hammer": bar(0.018, -0.14, 0.4, WOOD); s.felt(round([[-0.13, 0.37], [0.13, 0.37], [0.14, 0.45], [0.13, 0.53], [-0.13, 0.53], [-0.14, 0.45]], 4), hue ?? STEEL, { shine: 0.7 }); return s;
    case "axe": bar(0.017, -0.2, 0.5, WOOD); s.felt(round([[0, 0.3], [0.13, 0.24], [0.2, 0.38], [0.13, 0.52], [0, 0.46], [-0.05, 0.44], [-0.05, 0.32]]), hue ?? STEEL, { shine: 0.9 }); return s;
    case "bow": s.line(Array.from({ length: 21 }, (_, i) => { const a = -1.25 + i * 0.125; return [-0.12 + cos(a) * 0.2, sin(a) * 0.36] as const; }), hue ?? WOOD, 0.03); s.line([[-0.06, -0.342], [-0.1, 0], [-0.06, 0.342]], "#efe6d2", 0.006); s.line([[-0.2, 0], [0.2, 0.004]], "#c9a36c", 0.012); s.felt([[0.2, 0.025], [0.27, 0.004], [0.2, -0.02]], STEEL, { shine: 0.8 }); return s;
    case "torch": bar(0.02, -0.2, 0.26, WOOD); s.glow(0, 0.38, 0.27, "rgba(255,150,50,.6)"); s.felt(round([[-0.05, 0.25], [0.05, 0.25], [0.075, 0.35], [0.03, 0.43], [0.02, 0.53], [-0.03, 0.45], [-0.075, 0.36]]), "#ff8a2a"); s.felt(round([[-0.026, 0.26], [0.026, 0.26], [0.036, 0.33], [0, 0.42], [-0.036, 0.34]]), "#ffe08a"); return s;
    case "lute": s.felt(round([[-0.03, -0.24], [0.1, -0.2], [0.13, -0.05], [0.05, 0.07], [-0.05, 0.07], [-0.13, -0.05], [-0.1, -0.2]]), hue ?? "#a8622c", { stitch: "#f0cf98", shine: 0.4 }); s.felt(oval(0, -0.07, 0.036), "#2a160c"); bar(0.018, 0.04, 0.46, "#4a2a16"); s.felt(round([[-0.03, 0.44], [0.03, 0.44], [0.04, 0.56], [-0.04, 0.56]]), "#3a2010"); for (const q of [-0.008, 0, 0.008]) s.line([[q, -0.17], [q, 0.48]], "#f4ead2", 0.003); return s;
    case "shield": s.felt(round([[-0.16, 0.16], [0, 0.2], [0.16, 0.16], [0.15, -0.04], [0, -0.22], [-0.15, -0.04]]), hue ?? STEEL, { shine: 0.6, stitch: "#f0d9a0" }); s.felt(oval(0, 0.02, 0.05), GOLD, { shine: 0.8 }); return s;
    case "key": bar(0.018, -0.02, 0.36, hue ?? GOLD, { shine: 0.8 }); s.line([...oval(0, -0.09, 0.07, 0.07, 0), [0.07, -0.09]], hue ?? GOLD, 0.03); for (const y of [0.27, 0.33]) s.felt(round([[0, y], [0.08, y], [0.08, y + 0.035], [0, y + 0.035]], 4), hue ?? GOLD, { shine: 0.8 }); return s;
    case "coin": s.glow(0, 0.1, 0.24, `${hue ?? "#ffcf5a"}80`); s.felt(oval(0, 0.1, 0.13), hue ?? "#f0b53a", { shine: 0.9, stitch: "#fff0c0" }); s.felt(oval(0, 0.1, 0.085), hue ?? "#e2a22a", { shine: 0.6 }); s.line([[-0.03, 0.05], [0.03, 0.15]], "#7a4c10", 0.016); return s;
    case "flower": s.line([[0, -0.14], [0.01, 0.05], [0, 0.2]], "#3f7a35", 0.016); for (let i = 0; i < 6; i++) { const a = (i / 6) * PI * 2; s.felt(oval(cos(a) * 0.052, 0.25 + sin(a) * 0.052, 0.042), hue ?? "#e0567a"); } s.felt(oval(0, 0.25, 0.034), "#f4c545"); return s;
    case "towel": s.felt(round([[-0.12, 0.06], [0, 0.03], [0.13, 0.06], [0.15, -0.2], [0.11, -0.42], [0, -0.38], [-0.1, -0.44], [-0.14, -0.2]]), hue ?? "#d9cfa8", { fur: 0.04, stitch: "#fff" }); for (const y of [-0.3, -0.34]) s.line([[-0.12, y], [0, y + 0.02], [0.13, y]], "#3f7fae", 0.014); return s;
    case "quill": s.felt(round([[0, -0.1], [0.03, 0.05], [0.1, 0.25], [0.06, 0.42], [-0.02, 0.28], [-0.03, 0.08]]), hue ?? "#f4ead2", { fur: 0.03 }); s.line([[0, -0.12], [0.02, 0.1], [0.06, 0.36]], "#8d7a55", 0.008); return s;
    case "dagger": s.felt(round([[-0.024, 0.05], [0.024, 0.05], [0.022, 0.24], [0, 0.36], [-0.022, 0.24]]), hue ?? "#d4dce4", { shine: 0.9 }); bar(0.06, 0.03, 0.06, GOLD); bar(0.016, -0.08, 0.04, "#3a2417"); return s;
    case "orb": s.glow(0, 0.13, 0.28, `${hue ?? "#8fd8ff"}b0`); s.felt(oval(0, 0.13, 0.09), hue ?? "#8fd8ff", { shine: 1 }); return s;
    case "stick": bar(0.011, -0.1, 0.36, "#d9b27a"); s.felt(oval(0, 0.37, 0.02, 0.028), "#e8c99a"); return s;
    case "bomb": s.felt(oval(0, 0.07, 0.12), hue ?? "#23252b", { shine: 0.8 }); s.line([[0.03, 0.18], [0.07, 0.25], [0.13, 0.27]], "#d6b27a", 0.014); s.glow(0.14, 0.28, 0.12, "rgba(255,190,80,.9)"); s.felt(oval(0.14, 0.28, 0.02), "#fff0b0"); return s;
    case "controller": s.felt(round([[-0.15, 0.08], [0, 0.07], [0.15, 0.08], [0.19, -0.06], [0.13, -0.1], [0.07, -0.03], [-0.07, -0.03], [-0.13, -0.1], [-0.19, -0.06]]), hue ?? "#3a3f4d", { shine: 0.4 }); for (const [i, k] of ["#e8463a", "#4fb7e8", "#f2b632"].entries()) s.button(0.07 + (i % 2) * 0.035, 0.025 + (i > 1 ? 0.03 : 0), 0.013, k); s.button(-0.09, 0.025, 0.026); return s;
    case "cup": s.felt(round([[-0.07, 0.12], [0.07, 0.12], [0.055, -0.06], [-0.055, -0.06]], 4), hue ?? "#f1ece0", { stitch: "#b9a88a" }); s.line([[0.07, 0.09], [0.12, 0.05], [0.06, -0.01]], hue ?? "#f1ece0", 0.02); return s;
  }
  pole(e === "banana" ? 0.95 : 1.2);
  if (e === "crook") {
    s.line(Array.from({ length: 16 }, (_, i) => { const a = 3.3 - i * 0.24; return [0.075 + cos(a) * 0.08, 0.66 + sin(a) * 0.09] as const; }), "#3d444d", 0.026);
    s.line(Array.from({ length: 12 }, (_, i) => { const a = 3.1 - i * 0.24; return [0.074 + cos(a) * 0.08, 0.664 + sin(a) * 0.09] as const; }), "#b9c4cf", 0.007);
    for (let i = 0; i < 5; i++) s.line([[-0.02, 0.5 + i * 0.022], [0.02, 0.51 + i * 0.022]], "#d6b27a", 0.012);
  } else if (e === "spear") s.felt(round([[0, 0.86], [0.05, 0.74], [0.018, 0.66], [-0.018, 0.66], [-0.05, 0.74]]), STEEL, { shine: 0.9 });
  else if (e === "banana") s.felt(round([[-0.1, 0.66], [-0.05, 0.55], [0.05, 0.5], [0.15, 0.53], [0.17, 0.57], [0.07, 0.585], [-0.01, 0.63], [-0.07, 0.71]]), "#f3c52e", { shine: 0.35 });
  else if (e === "paddle") s.felt(round([[-0.05, 0.72], [0, 0.8], [0.05, 0.72], [0.045, 0.56], [0, 0.5], [-0.045, 0.56]]), "#a8713c", { stitch: "#f0cf98" });
  else if (e === "flag") s.felt(round([[0.0, 0.7], [0.1, 0.72], [0.2, 0.68], [0.28, 0.71], [0.27, 0.53], [0.18, 0.51], [0.09, 0.55], [0.0, 0.53]]), hue ?? "#f3c52e", { stitch: "#8f5a12" });
  else if (e === "lantern") { s.glow(0.06, 0.6, 0.23, "rgba(255,190,80,.55)"); s.felt(oval(0.06, 0.6, 0.045, 0.06), "#ffce63"); s.felt(round([[0.02, 0.655], [0.1, 0.655], [0.085, 0.69], [0.035, 0.69]]), GOLD); }
  else if (e === "staff") { s.glow(0, 0.75, 0.13, hue ? `${hue}cc` : "rgba(205,120,255,.8)"); s.felt(oval(0, 0.75, 0.05), hue ?? "#d9a0ff", { shine: 0.8 }); }
  return s;
}
export const boatOf = (color: string) => { const s = new Sheet([-0.42, -0.14, 0.42, 0.32]); s.felt(round([[-0.39, 0.27], [-0.2, 0.2], [0, 0.18], [0.2, 0.2], [0.39, 0.27], [0.32, 0.05], [0.18, -0.08], [-0.18, -0.08], [-0.32, 0.05]]), color, { stitch: "#e6bd80" }); s.sew([[-0.34, 0.12], [0, 0.06], [0.34, 0.12]], "#e6bd80", false); s.felt(round([[-0.4, 0.28], [-0.2, 0.215], [0, 0.195], [0.2, 0.215], [0.4, 0.28], [0.38, 0.23], [0.2, 0.17], [0, 0.15], [-0.2, 0.17], [-0.38, 0.23]]), "#b3432a"); return s; };
export const tieOf = (color: string) => { const s = new Sheet([-0.07, -0.33, 0.07, 0.05]); s.felt(round([[-0.026, 0.02], [0.026, 0.02], [0.022, -0.035], [-0.022, -0.035]]), color); s.felt(round([[-0.02, -0.035], [0.02, -0.035], [0.048, -0.24], [0, -0.3], [-0.048, -0.24]]), color, { stitch: "#ffd0b8" }); return s; };
/** A wing, spread out to the left of its root. */
export function wingOf(color: string): Sheet {
  const s = new Sheet([-0.8, -0.5, 0.08, 0.5]);
  s.felt(round([[0.03, 0.05], [-0.18, 0.28], [-0.45, 0.42], [-0.74, 0.36], [-0.62, 0.16], [-0.68, -0.06], [-0.48, -0.08], [-0.46, -0.28], [-0.27, -0.18], [-0.12, -0.3], [0.02, -0.08]]), color, { stitch: "rgba(255,235,210,.4)" });
  for (const [x, y] of [[-0.72, 0.34], [-0.64, -0.03], [-0.43, -0.25], [-0.13, -0.26]] as const) s.line([[0, 0], [x * 0.5, y * 0.55 + 0.1], [x, y]], "rgba(20,6,6,.4)", 0.013);
  return s;
}
export const lidsOf = () => { const s = new Sheet([-0.16, 0.1, 0.16, 0.28]); for (const k of [-1, 1]) { s.felt(oval(k * 0.068, 0.19, 0.054, 0.062, 0), SKIN); s.line([[k * 0.022, 0.18], [k * 0.068, 0.158], [k * 0.112, 0.18]], "#5a2d18", 0.009); } return s; };

