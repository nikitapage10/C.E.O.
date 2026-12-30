/* How a recipe bends: what can stand in for what, amounts for any number of bowls, and the steps written from what's really going in. */
import { RECIPES as FIRST } from "./recipes.js";
import { METHOD as FIRST_METHOD, CARB as CARB_STEPS, COOK } from "./method.js";
import { MORE, MORE_METHOD } from "./more.js";
export { MORE };
export const RECIPES = [...FIRST, ...MORE];
const METHOD = { ...FIRST_METHOD, ...MORE_METHOD };
export const BY = Object.fromEntries(RECIPES.map((r) => [r.id, r]));

/* [stand-in, how much of the original amount, unit if it changes, note, grams of protein against the original for one] */
const MEAT = [["Ground beef", 1, "lb", "Browns in 8 min"], ["Sirloin", 1, "lb", "Sear 3 to 4 min a side"], ["Chicken thighs", 1, "lb", "6 min a side, to 165°F"], ["Shrimp", 0.9, "lb", "Fastest: 2 min a side"]];
const CARB = [["Jasmine rice", 0.5, "cup", "15 min, hands off"], ["Brown rice", 0.5, "cup", "Takes 40 min"], ["Noodles", 4, "oz", "Boil 4 min"], ["Romaine hearts", 1, "each", "No carbs"]];
const SIDE = [["Kimchi", 0.5, "cup", "Straight from the jar"], ["Cucumber", 0.5, "each", "Raw, sliced"], ["Snow peas", 3, "oz", "Raw, crunchy"], ["Cabbage", 1, "cup", "Raw, shredded"]];
const PASTA = [["Rigatoni", 4, "oz", ""], ["Spaghetti", 4, "oz", ""], ["Linguine", 4, "oz", ""], ["Protein pasta", 4, "oz", "10 g more protein"]];
const BREAD = [["Burger buns", 2, "each", "Toast them cut side down"], ["Hoagie roll", 1, "each", ""], ["Naan", 1, "each", ""], ["Pita", 1, "each", ""], ["Flour tortillas", 2, "each", "Rolled, not stacked"], ["Romaine hearts", 0.5, "each", "No carbs"]];
const SPUD = [["Potatoes", 0.6, "lb", "35 min in the oven"], ["Fries", 0.4, "bag", "22 min in the oven"], ["Jasmine rice", 0.5, "cup", "15 min, hands off"], ["Romaine hearts", 0.5, "each", "No carbs"]];
const BUN = /bun|roll|naan|baguette/i;
const SAUCE = {
  Gochujang: [["Sriracha and honey", 1, null, "Sharper, a little sweeter"], ["Tomato paste and chili flakes", 1, null, "Milder, less sweet"]],
  "Soy sauce": [["Tamari", 1, null, "Same taste, no wheat"], ["Worcestershire", 0.5, null, "Half as much, plus a pinch of salt"]],
  Garlic: [["Garlic powder", 0.25, "tsp", "Add it with the sauce so it can't burn"], ["Shallot", 0.33, "each", "Sweeter, cook 1 min longer"]],
  "Green onions": [["Chives", 1, null, "Same look, milder"], ["Red onion", 0.5, "each", "Slice it paper thin"]],
  "Sesame seeds": [["Crushed peanuts", 1, "tbsp", "More crunch"]],
  "Sesame oil": [["Olive oil", 1, null, "Loses the nutty smell"]],
  "Asian pear": [["Brown sugar", 1, "tbsp", "Does the same job on the crust"], ["Apple", 0.5, "each", "Grate it the same way"]],
  "Teriyaki sauce": [["Soy sauce and honey", 1, null, "Half and half, simmer until sticky"]],
  Lime: [["Lemon", 1, null, "A straight swap"]], Lemon: [["Lime", 1, null, "A straight swap"], ["Red wine vinegar", 1, "tbsp", "For the sour"]],
  "Heavy cream": [["Milk and butter", 1, null, "Thinner, so simmer 2 min longer"], ["Greek yogurt", 1, null, "Stir in off the heat or it splits"]],
  Parmesan: [["Pecorino", 0.8, null, "Saltier, so use less"], ["Shredded cheese", 1, null, "Milder"]],
  "Greek yogurt": [["Sour cream", 1, null, "A straight swap"]], "Fish sauce": [["Soy sauce", 1, null, "Less funk, same salt"]],
  "Oyster sauce": [["Hoisin", 0.75, null, "Sweeter, so use less"]], "Thai basil": [["Cilantro", 1, null, "Fresh in a different way"]],
  "Thai chilies": [["Chili flakes", 0.5, "tsp", "Dry heat, add it early"]], "Pico de gallo": [["Tomatoes", 1, "each", "Dice with salt and lime"]],
  "Shredded cheese": [["Parmesan", 0.7, null, "Sharper"]], Cumin: [["Chili powder", 1, null, "Warmer, a little hot"]],
  "Black beans": [["Kidney beans", 1, null, "Bigger, same job"]], Panko: [["Crushed tortilla chips", 1, null, "Crunchier, already salted"]],
  Eggs: [], Butter: [["Olive oil", 0.75, null, "Won't foam, watch the heat"]], Vodka: [["Pasta water", 1, null, "Loses the bite, keeps the gloss"]],
  "Coconut milk": [["Heavy cream", 0.5, "cup", "Richer, no coconut"]], Honey: [["Brown sugar", 1, null, "Same sweetness"]], "Brown sugar": [["Honey", 0.75, null, "A little sweeter"]], "Peanut butter": [["Tahini", 1, null, "More bitter, less sweet"]],
  "Chicken broth": [["Water", 1, null, "Add a good pinch of salt"]], "Beef broth": [["Chicken broth", 1, null, "Lighter, same job"]], "White wine": [["Chicken broth", 1, null, "Add a squeeze of lemon"]], "Creme fraiche": [["Sour cream", 1, null, "A little sharper"]],
  Mozzarella: [["Provolone", 1, null, "Sharper, melts the same"]], Provolone: [["American cheese", 1, null, "Creamier"], ["Mozzarella", 1, null, "Milder"]], Cilantro: [["Parsley", 1, null, "Fresh in a different way"]], Sriracha: [["Gochujang", 1, null, "Thicker and sweeter"]],
  Mayonnaise: [["Greek yogurt", 1, null, "Lighter and sharper"]], Shallot: [["Onion", 0.33, "each", "Stronger, cook it longer"]], Capers: [["Green olives", 1, null, "Chop them small"]], Peanuts: [["Sesame seeds", 1, "tbsp", "Less crunch"]],
};
export const HOTTEN = new Set(["Gochujang", "Thai chilies", "Chili flakes", "Chipotles in adobo", "Cajun seasoning", "Sriracha", "Cayenne", "Harissa", "Green curry paste", "Chili oil", "Jerk seasoning", "Dried red chilies", "Buffalo sauce"]);

export function standIns(name, role) {
  const list = role === "protein" ? MEAT : role === "carb" ? (PASTA.some((p) => p[0] === name) || name === "Ziti" ? PASTA : BUN.test(name) ? BREAD : /fries|potato/i.test(name) ? SPUD : /tortilla|pita/i.test(name) ? [["Pita", 1, "each", ""], ["Flour tortillas", 1, "each", ""], ["Corn tortillas", 2, "each", ""], ["Romaine hearts", 0.5, "each", "No carbs"]] : CARB) : role === "side" && SIDE.some((s) => s[0] === name) ? SIDE : null;
  if (list) return list.filter((s) => s[0] !== name).map(([to, qty, unit, note]) => ({ to, qty: role === "protein" ? null : qty, k: role === "protein" ? qty : null, unit, note }));
  return (SAUCE[name] || []).map(([to, q, unit, note]) => ({ to, qty: unit ? q : null, k: unit ? null : q, unit, note }));
}
const GRAMS = { "Ground beef": 68, Sirloin: 72, "Skirt steak": 72, "Chicken thighs": 68, "Chicken breast": 84, Shrimp: 62, "Italian sausage": 40, Ribeye: 72, "Strip steak": 74, Picanha: 72, "Ground lamb": 54, "Lobster meat": 28, "Jasmine rice": 6, "Brown rice": 7, Noodles: 14, "Romaine hearts": 2, Rigatoni: 14, Spaghetti: 14, Linguine: 14, "Protein pasta": 24, Kimchi: 1, "Snow peas": 2, Cabbage: 1, Eggs: 6, "Black beans": 7, "Beef short ribs": 65, "Chuck roast": 88, "Lobster tail": 81, "Sea scallops": 58, "Lump crab meat": 62, "Egg noodles": 16, "Udon noodles": 6, "Rice noodles": 7, Ziti: 14, Couscous: 11, "Burger buns": 9, "Hot dog buns": 8, "Hoagie roll": 10, Naan: 9, Pita: 6, Baguette: 12, "Flour tortillas": 8, "Corn tortillas": 6, Fries: 4, Potatoes: 5 };
const CARBS = { "Jasmine rice": 78, "Brown rice": 72, Noodles: 82, "Romaine hearts": 4, Rigatoni: 84, Spaghetti: 84, Linguine: 84, "Protein pasta": 70, "Black beans": 20, "Egg noodles": 80, "Udon noodles": 56, "Rice noodles": 92, Ziti: 84, Couscous: 67, "Burger buns": 52, "Hot dog buns": 46, "Hoagie roll": 58, Naan: 48, Pita: 33, Baguette: 70, "Flour tortillas": 50, "Corn tortillas": 44, Fries: 48, Potatoes: 47 };

const FR = [[0, ""], [0.25, "¼"], [0.33, "⅓"], [0.5, "½"], [0.67, "⅔"], [0.75, "¾"], [1, ""]];
export function amount(q, unit) {
  if (unit === "lb" && q < 1) { unit = "oz"; q *= 16; }
  if (unit === "tsp" && q >= 3) { q /= 3; unit = "tbsp"; }
  if (unit === "tbsp" && q >= 8) { q /= 16; unit = "cup"; }
  if (unit === "oz" || (unit === "lb" && q > 3)) q = Math.round(q * 2) / 2;
  let w = Math.floor(q + 0.04), r = q - w, f = FR.reduce((a, b) => (Math.abs(b[0] - r) < Math.abs(a[0] - r) ? b : a)); if (f[0] === 1) w++;
  if (!w && !f[1]) f = FR[1];
  const n = `${w || ""}${f[1]}`, many = q > 1.04;
  return unit === "each" ? n : `${n} ${unit}${many && /clove|cup|bunch|can|jar|tub|slice|bag/.test(unit) ? (unit === "bunch" ? "es" : "s") : ""}`;
}
/* "6 cloves of garlic", "2 limes", "1 egg" */
export const low = (s) => (/^(Asian|Thai|Greek|Cajun|Italian|Worcestershire|Parmesan|Pecorino|American|Dijon|Spanish|Old Bay|BBQ|Arborio|Sriracha|Panko$)/.test(s) && s !== "Panko" ? s : s[0].toLowerCase() + s.slice(1));
export function say(l) {
  let n = low(l.now); const one = l.qty <= 1.04;
  if (l.unit === "each") { if (one) n = n.replace(/tomatoes$/, "tomato").replace(/chilies$/, "chili").replace(/(egg|heart|tortilla|bun|chile)s$/, "$1").replace(/potatoes$/, "potato").replace(/leaves$/, "leaf"); else if (!/s$/.test(n)) n += "s"; return `${l.text} ${n}`; }
  return `${l.text}${/clove|cup|bunch|can|jar|tub|slice|bag/.test(l.unit) ? " of" : ""} ${n}`;
}
/* What goes in the pan tonight. plan: { n, size, heat, sub: { [name]: {to,…} | "out" } } */
export function lines(r, plan) {
  return r.ing.map(([name, q, unit, role]) => {
    const s = plan.sub[name], out = s === "out", hot = HOTTEN.has(name) ? [0.4, 1, 1.5, 2][plan.heat] / [0.4, 1, 1.5, 2][Math.max(r.heat, 1)] : 1;
    const base = s && !out && s.qty != null ? s.qty : q * (s && !out && s.k ? s.k : 1), u = s && !out && s.unit ? s.unit : unit;
    const qty = base * plan.n * (role === "protein" || role === "carb" ? plan.size : 1 + (plan.size - 1) * 0.5) * hot;
    return { name, now: s && !out ? s.to : name, role, out, was: s ? name : null, qty, unit: u, text: amount(qty, u) };
  });
}
export function macros(r, plan) {
  let p = r.p, c = r.c, k = r.k;
  for (const l of lines(r, plan)) if (l.was) { const dp = (l.out ? 0 : GRAMS[l.now] || 0) - (GRAMS[l.name] || 0), dc = (l.out ? 0 : CARBS[l.now] || 0) - (CARBS[l.name] || 0); p += dp; c += dc; k += dp * 4 + dc * 4; }
  const s = plan.size; return { p: Math.round(p * s), c: Math.max(0, Math.round(c * s)), k: Math.round((k * s) / 10) * 10 };
}

/* ── the bowls that can be drawn ── */
const MODEL = { "Ground beef": "beef", Sirloin: "steak", "Skirt steak": "steak", "Chicken thighs": "chicken", "Chicken breast": "chicken", Shrimp: "shrimp", "Jasmine rice": "rice", "Brown rice": "brown", Noodles: "noodles", "Romaine hearts": "romaine", Kimchi: "kimchi", Cucumber: "cucumber", "Snow peas": "peas", Cabbage: "cabbage", "Black beans": "beans", "Kidney beans": "beans", "Pico de gallo": "pico", Tomatoes: "pico", "Shredded cheese": "cheese", Parmesan: "parmesan" };
const BOWL = {
  "gochujang-beef": { glaze: "gochujang", sides: ["Kimchi"], egg: "jammy", gar: { "Green onions": "scallion", "Sesame seeds": "sesame" } },
  "teriyaki-chicken": { glaze: "teriyaki", sides: ["Snow peas"], gar: { "Sesame seeds": "sesame" } },
  "chicken-rice-prep": { glaze: "plain", sides: ["Snow peas"], gar: {} },
  "garlic-beef-rice": { glaze: "plain", sides: [], gar: {} },
  "steak-burrito-bowl": { glaze: "plain", sides: ["Black beans", "Pico de gallo", "Shredded cheese"], gar: {} },
  "thai-basil-beef": { glaze: "basil", sides: ["Snow peas"], egg: "fried", gar: { "Thai basil": "basil" } },
};
export const drawn = (id) => !!BOWL[id];
export function bowlOf(r, plan, show, steam) {
  const b = BOWL[r.id], L = Object.fromEntries(lines(r, plan).map((l) => [l.name, l])), now = (n) => (L[n] && !L[n].out ? MODEL[L[n].now] || null : null), role = (x) => r.ing.find((i) => i[3] === x)?.[0];
  const p = now(role("protein")), hot = Object.values(L).some((l) => !l.out && HOTTEN.has(l.name));
  return { base: now(role("carb")) || "none", prot: p, glaze: b.glaze, sides: b.sides.map(now), egg: b.egg && !L.Eggs?.out ? b.egg : null, gar: Object.entries(b.gar).filter(([n]) => !L[n]?.out).map((x) => x[1]), heat: hot ? plan.heat : 0, size: plan.size, bowls: Math.min(4, plan.n), show, steam };
}

/* ── steps: METHOD's lines with tonight's amounts and stand-ins, plus what the picture needs to act each one out ── */
const PLACE = { rinse: "bowl2", water: "pot", boil: "pot", lid: "pot", lower: "pot", potadd: "pot", potstir: "pot", drain: "pot", add: "bowl", stir: "bowl", heat: "pan", sear: "pan", flip: "pan", crumble: "pan", panadd: "pan", panstir: "pan", simmer: "pan", baste: "pan", fry: "pan", fryegg: "pan" };
const KIND = (n) => (/fries/i.test(n) ? "fries" : /potato/i.test(n) ? "potato" : BUN.test(n) && !/naan/i.test(n) ? "bun" : /couscous/i.test(n) ? "couscous" : /rice noodle/i.test(n) ? "ricenoodle" : /udon/i.test(n) ? "udon" : /egg noodle/i.test(n) ? "eggnoodle" : /brown rice/i.test(n) ? "brown" : /rice/i.test(n) ? "rice" : /noodle/i.test(n) ? "noodles" : /tortilla|pita|naan/i.test(n) ? "flat" : /romaine/i.test(n) ? "leaf" : "pasta");
const many = (l) => /s$|shrimp/i.test(l.now) && !/peas|asparagus/i.test(l.now) && (l.unit !== "each" || l.qty > 1.04) || (l.unit === "each" && l.qty > 1.04);
const cap = (s) => s[0].toUpperCase() + s.slice(1);
export function stepsOf(r, plan) {
  const L = lines(r, plan), get = (n) => L.find((l) => l.name === n), prot = L.find((l) => l.role === "protein"), carb = L.find((l) => l.role === "carb"), live = (l) => l && !l.out, who = (n) => (n === "P" ? prot : n === "C" ? carb : get(n));
  const orig = live(prot) && prot.now === prot.name, own = METHOD[r.id].some((x) => x[0] === "*"), src = [];
  for (const x of METHOD[r.id]) {
    if (x === "@C") { if (live(carb)) { const was = src.filter((y) => y[0] === "#").at(-1); src.push(...CARB_STEPS[KIND(carb.now)], ...(was ? [was] : [])); } }
    else if (x === "@P") { if (live(prot) && !(own && orig)) src.push(...COOK[MODEL[prot.now] || "chicken"]); }
    else if (x === "@B") src.push(...bowlLines(r, plan, get, live, prot, carb));
    else if (x[0] === "*") { if (orig) src.push(x.slice(1)); }
    else src.push(x);
  }
  const has = { bowl: [], pot: [], pan: [], bowl2: [] }, out = []; let part = "", cooked = false; const told = new Set();
  for (const x of src) {
    if (x[0] === "#") { part = x.slice(2); continue; }
    let [head, text, tm, cue] = x.split("|"); const chop = /^(mince|slice|grate|halve|peel)[!]?(\/|$)/.test(head) && get(/\{([^}~]+)\}/.exec(text)?.[1]);
    if (chop && live(chop) && chop.was) { if (/powder|sugar|flakes|sauce|sesame|vinegar|paste/i.test(chop.now)) continue; if (/kimchi|peas|beans|shredded cheese/i.test(chop.now) && !/^slice|^grate/.test(head) === false) { head = "add!"; text = `Set out {${chop.name}}.`; } }
    const [act, opt] = head.split(/\/(?=[a-z]+$)/), [a0, list] = act.split(":"), a = a0.replace("!", ""), place = PLACE[a];
    const flags = opt || "", raw = /\/raw/.test(head) , names = [...text.matchAll(/\{([^}~]+)(~?)\}/g)], shown = names.filter((m) => !m[2]).map((m) => m[1]), extra = (list || "").replace(/\/[a-z]+/g, "").split(",").filter(Boolean);
    // a line about something that's been left out has nothing to say
    const about = [...new Set([...extra, ...shown])].filter((n) => who(n)); if (about.length && !about.some((n) => live(who(n)))) continue;
    const them = { it: prot, "it's": prot, Eggs: get("Eggs"), C: carb };
    let s = text.replace(/<(it's|it|Eggs|C)>/g, (_, k) => { const l = them[k], m = l && many(l); return k === "it's" ? (m ? "they're" : "it's") : k === "Eggs" ? (m ? "the eggs" : "the egg") : m ? "them" : "it"; });
    s = s.replace(/\[C\*([\d.]+)\]/g, (_, k) => amount(carb.qty * +k, carb.unit === "cup" ? "cup" : "cup"));
    // a stand-in that skipped its own step brings its amount to the first line that uses it, and anything left out is dropped from the sentence
    if (extra.length && shown[0] === extra[0] && who(extra[0])?.out) continue;
    let lost = false;
    for (const m of names) { const l = who(m[1]); if (!l) continue; if (!l.out) { if (!m[2]) told.add(l.name); else if (l.was && l.role === "more" && !told.has(l.name)) { s = s.replace(new RegExp(`(the )?\\{${m[1]}~\\}`), `{${m[1]}}`); told.add(l.name); } continue; }
      const X = `\\{${m[1]}~?\\}`, tries = [[`(over|on) the ${X}`, "$1 the plate"], [`Over the ${X}`, "On a plate"], [`(the )?${X}, then `, ""], [`, (then )?${X}`, ""], [`,? and (the )?${X}`, ""], [`${X}(, | and )`, ""], [` with ${X}`, ""], [` in ${X}`, ""]].find((t) => new RegExp(t[0]).test(s)); if (tries) s = s.replace(new RegExp(tries[0]), tries[1]); else lost = true; }
    if (lost) continue;
    if (/vinegar/i.test(names.map((m) => who(m[1])?.now).join())) s = s.replace(/^Squeeze/, "Pour"); if (/oil/i.test(names.map((m) => who(m[1])?.now).join())) s = s.replace(/^Melt/, "Warm");
    s = cap(s).replace(/\{([PC])(~?)\}/g, (_, k, q) => `{${who(k)?.name}${q}}`);
    if (/!/.test(a0) && place) has[place] = [];
    const now = (n) => who(n)?.now || n, of = [...new Set((extra.length ? extra : shown).filter((n) => !who(n) || live(who(n))).map(now))], before = place ? [...has[place]] : [];
    const first = L.find((l) => l.now === of[0]), needP = ["sear", "flip", "crumble", "fry"].includes(a);
    if (place) for (const n of of) if (!has[place].includes(n)) has[place].push(n); if (needP && !of.length && live(prot) && !has.pan.includes(prot.now)) has.pan.push(prot.now);
    const breaded = /fry|breaded/.test(a + flags) || (a === "slice" && false), act_ = { a: a === "cube" ? "mince" : a, of: needP && !of.length && live(prot) ? [prot.now] : of, has: a === "drain" || a === "boil" ? has.pot.slice() : before, n: Math.min(4, plan.n), P: a === "sear" || a === "flip" ? of[0] || prot?.now : prot?.now, count: first && /each|clove/.test(first.unit) ? Math.max(1, Math.round(first.qty)) : plan.n };
    if (a === "cube") act_.style = "cube"; if (raw) act_.cooked = 0; else if (a === "slice" || a === "season") act_.cooked = a === "slice" || cooked ? 1 : 0; else if (/cooked/.test(flags)) act_.cooked = 1; if (breaded) act_.breaded = true;
    if (/whisk/.test(flags)) act_.whisk = true; if (/patty/.test(flags)) act_.patty = true; if (/cake/.test(flags)) act_.breaded = "cake"; if (/bits/.test(flags)) act_.has = ["bits"]; if (/skewers/.test(flags)) act_.skewers = true; if (/lobster/.test(flags)) act_.kind = "lobster"; if ((a === "bake" || a === "warm") && carb && /^(Fries|Potatoes)$|bun|roll|baguette/i.test(of[0] || "") && !flags) act_.kind = /fries/i.test(of[0]) ? "fries" : /potato/i.test(of[0]) ? "potato" : "bun";
    if (/cheese/.test(flags)) { act_.kind = "cheese"; act_.breaded = true; } if (/dish/.test(flags)) act_.dish = of;
    if (["flip", "crumble", "bake", "rest"].includes(a)) cooked = true;
    const t = /^(.*) ([\d.]+)$/.exec(tm || "");
    out.push({ t: s, part, timers: t ? [[t[1], +t[2]]] : [], cue: cue || "", act: a === "plate" ? null : act_, plate: a === "plate", show: a === "plate" && extra.length ? extra : null });
  }
  const press = out.find((x) => x.act?.a === "sear"); if (press && plan.n * plan.size > 2.4) press.cue = `Do it in ${Math.ceil((plan.n * plan.size) / 2)} batches, so it browns instead of steaming.`;
  const s = out.at(-1); if (s) { s.last = true; s.cue ||= plan.n > 1 ? "The extra keeps 3 days in the fridge." : ""; }
  return out;
}
const SHOWN = { base: ["base"], prot: ["base", "prot"], all: ["base", "prot", "sides", "egg", "gar"] };
export const showOf = (s) => SHOWN[s?.show?.[0]] || SHOWN.all;
/* the last lines of a bowl dish: fill, lay on, finish */
function bowlLines(r, plan, get, live, prot, carb) {
  const b = BOWL[r.id], tops = [...b.sides, ...Object.keys(b.gar)].filter((n) => live(get(n))), out = ["# Bowl"], egg = b.egg && live(get("Eggs"));
  if (tops.includes("Green onions")) out.push("slice|Slice {Green onions}.");
  if (live(carb)) out.push(`plate:base|${plan.n > 1 ? `Split the {C~} between ${plan.n} bowls` : "Fill a bowl with the {C~}"}.`);
  if (live(prot)) out.push(`plate:prot|Lay the {P~} on top.`);
  const rest = [...b.sides.filter((n) => tops.includes(n)).map((n) => `{${n}}`), ...(egg ? ["the egg"] : []), ...Object.keys(b.gar).filter((n) => tops.includes(n) && n !== "Thai basil").map((n) => (n === "Green onions" ? "the green onions" : `{${n}}`))];
  if (rest.length) out.push(`plate:all|Finish with ${rest.join(", ").replace(/, ([^,]*)$/, " and $1")}.`);
  return out;
}

/* One step on screen is a short list of lines you'd do in one go: pat, salt, get the pan hot. A part of the recipe is one
   step unless it's long, and then it splits where the cooking starts. A lone line joins the part next to it. */
const minutesIn = (t) => { const m = /(\d+)(?:\s*(?:to|–|-)\s*(\d+))?\s*min/.exec(t); return m ? [["Timer", +(m[2] || m[1])]] : []; };
const MOST = 5, HOT = new Set(["sear", "fry", "bake", "simmer", "fryegg"]);
export function groupsOf(r, plan) {
  if (r.written) return r.written.map((t) => ({ title: "", lines: t.split(/(?<=[.!?])\s+(?=[A-Z])|;\s+/).map((x) => x.trim()).filter(Boolean).map((x) => ({ t: /[.!?]$/.test(x) ? cap(x) : `${cap(x)}.`, part: "", timers: minutesIn(x), cue: "", act: null, plate: true, show: null })) }));
  const parts = []; for (const s of stepsOf(r, plan)) { if (parts.at(-1)?.title !== s.part) parts.push({ title: s.part, lines: [] }); parts.at(-1).lines.push(s); }
  const cut = (p) => {
    const L = p.lines; if (L.length <= MOST) return [p];
    const near = (ok) => L.map((s, i) => i).filter((i) => i > 1 && i < L.length - 1 && ok(L[i])).sort((a, b) => Math.abs(a - L.length / 2) - Math.abs(b - L.length / 2))[0];
    const hot = L.findIndex((s, i) => i > 1 && s.act && HOT.has(s.act.a)), at = hot > 1 && hot < L.length - 1 ? hot : near((s) => s.act?.a === "rest") ?? Math.ceil(L.length / 2);
    const first = L.slice(0, at), cooks = first.some((s) => s.act && HOT.has(s.act.a));
    return [{ title: cooks || /^Get/.test(p.title) ? p.title : `Get the ${low(p.title)} ready`, lines: first }, { title: cooks ? `Finish the ${low(p.title)}` : p.title, lines: L.slice(at) }];
  };
  const out = parts.flatMap(cut);
  for (let i = 0; i < out.length; i++) if (out[i].lines.length === 1 && out.length > 1) {
    const next = out[i + 1], prev = out[i - 1], into = next && next.lines.length < MOST + 1 ? next : prev && prev.lines.length < MOST + 1 ? prev : null; if (!into) continue;
    into === next ? next.lines.unshift(...out[i].lines) : prev.lines.push(...out[i].lines); out.splice(i--, 1);
  }
  for (let i = 1; i < out.length; i++) if (out[i].title === out[i - 1].title && out[i].lines.length + out[i - 1].lines.length <= MOST) { out[i - 1].lines.push(...out[i].lines); out.splice(i--, 1); }
  return out.map((g) => ({ ...g, title: cap(g.title) }));
}

/* The pictures for one step, three at most, and every line has its place in one: neighbours share a picture, the ones done
   in the same pan or pot first, and it plays them in turn. So the numbers on the pictures never skip one. */
const SPOT = { ...PLACE, season: "board", mince: "board", slice: "board", grate: "board", halve: "board", peel: "board", pound: "board" };
export function picsOf(g) {
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  let out = g.lines.map((s, i) => ({ on: [i], plays: [{ on: [i], act: s.act }] }));
  const pull = (a, b) => {
    const x = a.plays.at(-1).act, y = b.plays[0].act, n = a.plays.length + b.plays.length; if (same(x, y)) return 9;
    return (x && y && SPOT[x.a] && SPOT[x.a] === SPOT[y.a] ? 2 : 0) + (x && !y ? -2 : 0) + (["heat", "rest", "boil"].includes(x?.a) || ["heat", "rest", "boil"].includes(y?.a) ? 1 : 0) - (n - 2) * 3;
  };
  const join = (k) => { const a = out[k], b = out[k + 1], twin = same(a.plays.at(-1).act, b.plays[0].act); if (twin) { a.plays.at(-1).on.push(...b.plays[0].on); a.plays.push(...b.plays.slice(1)); } else a.plays.push(...b.plays); a.on.push(...b.on); out.splice(k + 1, 1); };
  for (let k = 0; k < out.length - 1; ) if (pull(out[k], out[k + 1]) === 9) join(k); else k++;
  while (out.length > 3) { let best = 0; for (let k = 1; k < out.length - 1; k++) if (pull(out[k], out[k + 1]) >= pull(out[best], out[best + 1])) best = k; join(best); }
  return out;
}
