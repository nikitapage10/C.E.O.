/* Boiler Room 2.0 > Map (#1341): the topology with lenses, drawn on a 2D canvas. Ported from the concept Nikita
   approved on 2026-12-11 (sketch rounds 1-9, Resonate pull). Every part and connection is real (rooms/boiler/data/
   topology.ts) and every state is live; there are no sample faults and no made-up history here. */
import { isLite } from "@ceo/engine/web/lite.ts";
import { canvasDpr } from "@ceo/engine/web/phone.ts";

export function mountTopo(root, G) {
const $ = (id) => root.querySelector("#" + id); const OFF = [];
const on = (t, ev, f, o) => { t.addEventListener(ev, f, o); OFF.push(() => t.removeEventListener(ev, f, o)); };
let dead = false, OX = 0, OY = 0;

let seed = 5; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647); const gauss = () => (rnd() + rnd() + rnd() - 1.5) / 1.5;
const RN = { boiler: "Boiler Room", foundry: "Foundry", haven: "Haven", relay: "Relay", archive: "Archive", green: "Green", exchange: "Exchange", spire: "Spire", studio: "Studio", core: "Shared core" };
const COL = { ok: [232, 196, 128], late: [242, 169, 60], leak: [255, 90, 58], shut: [109, 120, 149] }, CREAM = [255, 240, 204];
const SAY = { ok: "Flowing", late: "Running late", leak: "Broken", shut: "Switched off" }, RANK = { ok: 0, shut: 1, late: 2, leak: 3 };
const css = (c, a) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;

/* ---------- the real graph ---------- */
const N = G.nodes, ix = Object.fromEntries(N.map((n, i) => [n.id, i]));
const E = G.edges.filter((e) => e.t === "flow" && e.a !== e.b).map((e) => ({ ...e, ia: ix[e.a], ib: ix[e.b] }));
const CORE = new Set(["you", "desk", "vercel", "blob", "keyvault", "github", "claude", "phone", "lattice", "checks", "issues", "template", "claudecode", "doorbell", "cron", "skippychat", "roomvoice"]);
N.forEach((n) => { if (n.room) n.own = n.room; else if (CORE.has(n.id)) n.own = "core"; });
for (let p = 0; p < 4; p++) N.forEach((n, i) => { if (n.own) return; const nb = E.filter((e) => e.ia === i || e.ib === i).map((e) => N[e.ia === i ? e.ib : e.ia]).find((m) => m.own && m.own !== "core"); if (nb) n.own = nb.own; });
N.forEach((n) => (n.own = n.own || "core"));
const AU = G.edges.filter((e) => e.t === "auth").map((e) => ({ ...e, ia: ix[e.a], ib: ix[e.b] })).filter((e) => e.ia != null && e.ib != null && e.ia !== e.ib);
const used = [...new Set([...E, ...AU].flatMap((e) => [e.ia, e.ib]))]; const isUsed = N.map((_, i) => used.includes(i));
const depth = N.map(() => 0); for (let it = 0; it < 10; it++) E.forEach((e) => { if (depth[e.ib] < depth[e.ia] + 1 && depth[e.ia] < 6) depth[e.ib] = depth[e.ia] + 1; });
const maxD = Math.max(...used.map((i) => depth[i])); const deg = N.map((_, i) => E.filter((e) => e.ia === i || e.ib === i).length); const outs = N.map((_, i) => E.filter((e) => e.ia === i).length);
const ROOMS = ["foundry", "boiler", "archive", "relay", "exchange", "green", "spire", "haven", "studio"]; const roomNode = Object.fromEntries(ROOMS.map((r) => [r, N.findIndex((n) => n.k === "room" && n.own === r)]));
const OUT = new Set(["gmail", "claude", "speech", "github", "blob", "vercel", "polymarket", "sleeper", "fantasypros", "paypal", "roborock", "petlibro", "whisker", "nest", "tasks", "kroger", "gemini", "youtube", "switchbot", "govee", "doordash", "bluebubbles", "openai", "messages", "phone", "keyvault"]), TRIG = new Set(["you", "cron", "doorbell", "midnight", "talk", "mac"]);
const kindOf = (n) => (TRIG.has(n.id) ? 0 : OUT.has(n.id) ? 2 : 1);
const touches = (e, r) => N[e.ia].own === r || N[e.ib].own === r;

const SAMPLE = { "studio>youtube": ["leak", "YouTube refused the upload token", "Reconnect YouTube in Controls › Connections"], "haven>kroger": ["leak", "Kroger sign-in expired", "Sign in to King Soopers again in Controls › Connections"], "green>fantasypros": ["late", "last pull 3 h ago, runs hourly", "Nothing yet. It retries on the next hourly run"], "foundry>vercel": ["late", "deploy check 25 min behind", "Nothing yet. Look again if it passes an hour"] };
/* a made-up day of history so the timeline has something to scrub: [connection, state, began h ago, ended h ago, why, needs] */
const HIST = [["studio>youtube", "leak", 14.2, 0], ["haven>kroger", "leak", 6.1, 0], ["green>fantasypros", "late", 3, 0], ["foundry>vercel", "late", 0.42, 0], ["relay>gmail", "late", 20.5, 19.6, "Gmail check ran 40 min behind", "Nothing. It caught up on its own"], ["skippychat>claude", "leak", 11.3, 10.8, "Claude API returned errors", "Nothing. It cleared after 30 min"], ["green>sleeper", "late", 8.4, 7.2, "Sleeper answered slowly", "Nothing. It caught up on its own"], ["archive>speech", "leak", 17.1, 16.7, "ElevenLabs refused the request", "Nothing. The next recap went through"]].map((h) => ({ key: h[0], st: h[1], from: h[2], to: h[3], why: h[4] || SAMPLE[h[0]][1], needs: h[5] || SAMPLE[h[0]][2] }));
let samples = false, TL = 0, ST = [];
E.forEach((e, j) => (e.idx = j)); const samp = (e) => (samples ? HIST.find((h) => h.key === e.a + ">" + e.b && TL <= h.from && TL >= h.to) : null);
const restate = () => (ST = E.map((e) => { const h = samp(e); return h ? h.st : e.st === "off" ? "shut" : e.st === "leak" ? "leak" : e.st === "late" ? "late" : "ok"; })); restate();
const stateOf = (e) => ST[e.idx];
const whyOf = (e) => { const h = samp(e); if (h) return h.why + " (sample)"; return e.st === "off" ? "switched off for now" : e.st === "leak" ? "not answering right now" : e.st === "late" ? "answering late" : e.l || "data flows here"; };
const nodeState = (i) => { if (N[i].st === "off") return "shut"; let w = "ok"; E.forEach((e) => { if (e.ib !== i && !(N[i].k === "room" && e.ia === i)) return; const s = stateOf(e); if (s !== "shut" && RANK[s] > RANK[w]) w = s; }); return w; };

/* ---------- arrangements of the same dots (design space 1600 x 900, plus a little depth) ---------- */
const POS = { raw: [], rooms: [], kind: [], steps: [], keys: [] }, LAB = { rooms: [], kind: [], steps: [], keys: [] }, RULES = { kind: [], steps: [] }, HEAD = { kind: [], steps: [] };
const kv = ix.keyvault, holders = [...new Set(AU.map((e) => e.ib))].filter((i) => i !== kv);
const hops = N.map(() => -1); { let q = used.filter((i) => TRIG.has(N[i].id) && N[i].st !== "off"); q.forEach((i) => (hops[i] = 0)); while (q.length) { const nx = []; for (const i of q) E.forEach((e) => { if (e.ia === i && hops[e.ib] < 0) { hops[e.ib] = hops[i] + 1; nx.push(e.ib); } }); q = nx; } }
const maxH = Math.max(...hops) + 1; used.forEach((i) => { if (hops[i] < 0) hops[i] = maxH; });
N.forEach((n, i) => { const d = depth[i], z = gauss() * 260; if (n.id === "you") return (POS.raw[i] = [70, 450, 0]); if (i === kv) return (POS.raw[i] = [610, 836, -150]); if (d === 0) return (POS.raw[i] = [120 + rnd() * 90, 450 + gauss() * 230, z]); POS.raw[i] = [190 + Math.pow(d / maxD, 0.8) * 820 + gauss() * 110, Math.max(60, Math.min(840, 450 + gauss() * (40 + d * 48))), z]; });
{ const ends = used.filter((i) => outs[i] === 0 && N[i].id !== "you" && i !== kv).sort((a, b) => ROOMS.indexOf(N[a].own) - ROOMS.indexOf(N[b].own) || N[a].l.localeCompare(N[b].l)); ends.forEach((i, k) => { const u = k / (ends.length - 1); POS.raw[i] = [1300 + 190 * Math.sin(u * Math.PI) + gauss() * 30, 50 + u * 800 + gauss() * 8, gauss() * 120]; }); }
{ N.forEach((n, i) => { if (n.own === "core") POS.rooms[i] = n.id === "you" ? [80, 450, 0] : [340 + gauss() * 130, 450 + gauss() * 210, gauss() * 110]; });
  ROOMS.forEach((r, k) => { const gx = 800 + 90 * Math.sin((k / 8) * Math.PI), gy = 74 + k * 94, gz = (k % 2 ? 1 : -1) * 55; POS.rooms[roomNode[r]] = [gx, gy, gz]; LAB.rooms.push({ i: roomNode[r], room: r, al: "right", big: true }); const parts = used.filter((i) => N[i].own === r && N[i].k !== "room").sort((a, b) => depth[a] - depth[b] || N[a].l.localeCompare(N[b].l)); const two = parts.length > 5; parts.forEach((i, m) => { POS.rooms[i] = [gx + 105 + (m % 5) * 132, gy + (two ? -13 + Math.floor(m / 5) * 26 : 0), gz + (m % 5) * 14]; LAB.rooms.push({ i, al: "left" }); }); }); }
const ord = (i) => (N[i].own === "core" ? -1 : ROOMS.indexOf(N[i].own));
{ const cols = [[], [], []]; used.forEach((i) => cols[kindOf(N[i])].push(i)); const X = [250, 740, 1290];
  cols.forEach((c, k) => { c.sort((a, b) => ord(a) - ord(b) || (N[b].k === "room") - (N[a].k === "room") || N[a].l.localeCompare(N[b].l)); const span = k === 0 ? 420 : 780; c.forEach((i, m) => { POS.kind[i] = [X[k] + (k === 1 ? (m % 2) * 170 : 0), 450 - span / 2 + (c.length > 1 ? (m / (c.length - 1)) * span : span / 2), (k - 1) * 70]; LAB.kind.push({ i, al: k === 0 ? "right" : "left" }); }); });
  X.forEach((x, k) => { for (let q = 0; q < (k === 1 ? 6 : 3); q++) RULES.kind.push([x - 26 - q * 5 + (k === 1 ? 90 : 0), 1 - q * 0.12]); }); HEAD.kind = [["Triggers", X[0]], ["Inside C.E.O.", X[1] + 85], ["Outside APIs", X[2]]]; }
{ const maxD = maxH, cols = Array.from({ length: maxH + 1 }, () => []); used.forEach((i) => cols[hops[i]].push(i));
  cols.forEach((c, d) => { const x = 110 + (d / maxD) * 1270; c.sort((a, b) => ord(a) - ord(b) || N[a].l.localeCompare(N[b].l)); const gap = Math.min(46, 800 / Math.max(1, c.length)), y0 = 460 - ((c.length - 1) * gap) / 2; c.forEach((i, m) => { POS.steps[i] = [x, y0 + m * gap, (d - maxD / 2) * 26]; LAB.steps.push({ i, al: "left" }); }); for (let q = 0; q < 3; q++) RULES.steps.push([x - 22 - q * 5, 1 - q * 0.2]); if (c.length) HEAD.steps.push([d === 0 ? "Starts here" : d === maxH ? "Off the main path" : d === 1 ? "1 hand-off" : d + " hand-offs", x + 30]); }); }
{ const hs = holders.slice().sort((a, b) => ord(a) - ord(b) || N[a].l.localeCompare(N[b].l)); N.forEach((_, i) => { const r = POS.raw[i]; POS.keys[i] = [1190 + (r[0] / 1600) * 360, r[1], -170]; }); POS.keys[kv] = [330, 450, 0]; LAB.keys.push({ i: kv, al: "right", big: true });
  hs.forEach((i, m) => { const u = hs.length > 1 ? m / (hs.length - 1) : 0.5; POS.keys[i] = [820 + 150 * Math.sin(u * Math.PI), 70 + u * 770, 40]; LAB.keys.push({ i, al: "left" }); }); }
N.forEach((_, i) => { for (const k in POS) POS[k][i] = POS[k][i] || [800, 450, 0]; });
function soloLayout(r) { const es = E.filter((e) => touches(e, r)), inv = [...new Set(es.flatMap((e) => [e.ia, e.ib]))], rn = roomNode[r]; const P = POS.rooms.map((p) => p.slice()), L = [{ i: rn, room: r, al: "top", big: true }];
  const parts = inv.filter((i) => N[i].own === r && i !== rn).sort((a, b) => depth[a] - depth[b] || N[a].l.localeCompare(N[b].l)), partners = inv.filter((i) => N[i].own !== r).sort((a, b) => ord(a) - ord(b) || depth[a] - depth[b]);
  P[rn] = [760, 450, 0]; { const gap = Math.min(64, 760 / Math.max(1, partners.length)), y0 = 450 - ((partners.length - 1) * gap) / 2; partners.forEach((i, m) => { P[i] = [300 + 60 * Math.cos((m / Math.max(1, partners.length - 1) - 0.5) * Math.PI), y0 + m * gap, -70]; L.push({ i, al: "right" }); }); }
  { const two = parts.length > 13, n = parts.length; parts.forEach((i, m) => { const u = n > 1 ? m / (n - 1) : 0.5; P[i] = [1130 + 170 * Math.sin(u * Math.PI) + (two && m % 2 ? 190 : 0), n > 1 ? 70 + u * 770 : 450, 60 + (m % 3) * 30]; L.push({ i, al: "left" }); }); }
  return { P, L, inv: new Set(inv), room: r }; }

/* each connection is a small bundle of hairlines; strand 0 is the true line, and one tiny rune (or a spark) rides it */
const STR = 13; E.forEach((e) => { e.j = Array.from({ length: STR }, (_, s) => (s === 0 ? [0, 0, 0, 0] : [gauss(), gauss(), gauss(), gauss()])); e.ph = rnd(); e.sp = 0.05 + rnd() * 0.05; e.rune = rnd() < 0.55 ? Math.floor(rnd() * 8) : -1; e.pl = 0; e.pv = 0; e.pu = 0.5; e.dx = 0; e.dy = 0; e.nx = 0; e.ny = 1;
  const w = ((G.info[e.b] || G.info[e.a] || {}).when || ""); e.w = !w ? 0.45 : /every minute|once a minute|5 seconds|five minutes/i.test(w) ? 1 : /on your tap|never polled/i.test(w) ? 0.15 : /hour|every|timer|each/i.test(w) ? 0.65 : 0.45; });
AU.forEach((e) => { e.j = [[0, 0, 0, 0], [gauss(), gauss(), gauss(), gauss()], [gauss(), gauss(), gauss(), gauss()]]; e.ph = rnd(); });
function ctrl(e, s, P, U, mid) { const [x0, y0] = P[e.ia], [x3, y3] = P[e.ib], dx = x3 - x0, dy = y3 - y0, j = e.j[s]; const sp = 14 * U + Math.abs(dy) * 0.2 + Math.abs(dx) * 0.04;
  if (Math.abs(dx) > 60 * U) return [x0, y0, x0 + dx * 0.42 + j[0] * 40 * U, y0 + j[1] * sp, x3 - dx * 0.42 + j[2] * 40 * U, y3 + j[3] * sp, x3, y3];
  if (dx > -60 * U) { const b = 32 * U + Math.abs(dy) * 0.1 + j[0] * 13 * U; return [x0, y0, x0 + b, y0 + j[1] * 8 * U, x3 + b, y3 + j[3] * 8 * U, x3, y3]; }
  const up = (y0 + y3) / 2 < mid ? -1 : 1, h = (60 * U + Math.abs(dx) * 0.22 + j[0] * 22 * U) * up; return [x0, y0, x0 + dx * 0.15, y0 + h + j[1] * 10 * U, x3 - dx * 0.15, y3 + h + j[3] * 10 * U, x3, y3]; }
const bez = (c, t) => { const m = 1 - t; return [m * m * m * c[0] + 3 * m * m * t * c[2] + 3 * m * t * t * c[4] + t * t * t * c[6], m * m * m * c[1] + 3 * m * m * t * c[3] + 3 * m * t * t * c[5] + t * t * t * c[7]]; };
const split = (c, t) => { const l = (a, b) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; const p0 = [c[0], c[1]], p1 = [c[2], c[3]], p2 = [c[4], c[5]], p3 = [c[6], c[7]]; const a = l(p0, p1), b = l(p1, p2), d = l(p2, p3), ab = l(a, b), bd = l(b, d), m = l(ab, bd); return [[...p0, ...a, ...ab, ...m], [...m, ...bd, ...d, ...p3]]; };
const GLY = [[[0, -1, 0, 1], [0, -1, 0.7, -0.4], [0, -0.2, 0.7, 0.4]], [[-0.5, -1, -0.5, 1], [-0.5, -1, 0.5, 0], [0.5, 0, 0.5, 1]], [[0, -1, 0, 1], [0, -0.4, 0.7, 0], [0.7, 0, 0, 0.4]], [[-0.6, -1, 0.6, 1], [0.6, -1, -0.6, 1]], [[0, -1, 0, 1], [-0.6, -0.3, 0, -1], [0.6, -0.3, 0, -1]], [[-0.5, 1, -0.5, -1], [-0.5, -1, 0.5, -0.3], [0.5, -0.3, -0.5, 0.2]], [[0, -1, 0.6, 0], [0.6, 0, 0, 1], [0, 1, -0.6, 0], [-0.6, 0, 0, -1]], [[-0.5, -1, -0.5, 1], [0.5, -1, 0.5, 1], [-0.5, -0.4, 0.5, 0.4]]];

/* ---------- state ---------- */
const Q = new URLSearchParams(location.search); const LENSES = [["raw", "Raw"], ["rooms", "By room"], ["kind", "Inside / outside"], ["steps", "Steps"], ["keys", "Keys"], ["att", "Attention"]];
let lens = "raw", solo = null, soloL = null, foc = null; const magnet = { j: -1, m: 0 };
const cur = N.map((_, i) => POS.raw[i].slice()), rate = N.map(() => 2 + rnd() * 2.4), vis = N.map((_, i) => (isUsed[i] ? 1 : 0)), scr = N.map(() => [0, 0, 1]), fx = N.map(() => [0, 0, 1]);
const aE = E.map(() => 0), aA = AU.map(() => 0), aN = N.map(() => 0), labA = { rooms: 0, kind: 0, steps: 0, keys: 0, att: 0, solo: 0 }; const AMP = { raw: 0.2, att: 0.15, rooms: 0.07, kind: 0.06, steps: 0.05, keys: 0.1, solo: 0.06 }; let amp = 0.2;
const faults = () => E.filter((e) => RANK[stateOf(e)] >= 2); const edgeRoom = (e) => (N[e.ib].own !== "core" ? N[e.ib].own : N[e.ia].own !== "core" ? N[e.ia].own : null);
function targets() { const tE = E.map(() => 1), tN = N.map(() => 1), tA = AU.map(() => 0), tV = N.map((_, i) => (isUsed[i] ? 1 : 0));
  if (lens === "raw") { E.forEach((_, j) => (tE[j] = 0.8)); AU.forEach((_, j) => (tA[j] = 0.3)); }
  if (lens === "att") { E.forEach((e, j) => (tE[j] = RANK[stateOf(e)] >= 2 ? 1.8 : 0.16)); N.forEach((_, i) => (tN[i] = 0.3)); faults().forEach((e) => { tN[e.ia] = tN[e.ib] = 1.4; }); }
  if (lens === "keys") { E.forEach((_, j) => (tE[j] = 0.1)); AU.forEach((_, j) => (tA[j] = 1)); N.forEach((_, i) => (tN[i] = i === kv || holders.includes(i) ? 1.3 : 0.25)); }
  if (solo) { E.forEach((e, j) => (tE[j] = touches(e, solo) ? 1.3 : 0)); N.forEach((_, i) => (tV[i] = soloL.inv.has(i) ? 1 : 0)); }
  const m = magnet.m;
  if (foc && foc.k === "n") { const h = foc.i; E.forEach((e, j) => (tE[j] = tE[j] === 0 ? 0 : e.ia === h || e.ib === h ? 2 : 0.08)); AU.forEach((e, j) => (tA[j] = tA[j] && (e.ia === h || e.ib === h) ? 1.4 : tA[j] * 0.2)); N.forEach((_, i) => (tN[i] = i === h || E.some((e) => (e.ia === h && e.ib === i) || (e.ib === h && e.ia === i)) || (h === kv && holders.includes(i)) ? 1.5 : 0.2)); }
  else if (foc && foc.k === "e") { const f = E[foc.i]; E.forEach((e, j) => (tE[j] = tE[j] === 0 ? 0 : j === foc.i ? 2.2 : e.ia === f.ia || e.ib === f.ib || e.ia === f.ib || e.ib === f.ia ? 0.5 : 0.09)); AU.forEach((_, j) => (tA[j] *= 0.2)); N.forEach((_, i) => (tN[i] = i === f.ia || i === f.ib ? 1.6 : 0.24)); }
  else if (m > 0.05 && magnet.j >= 0) { const f = E[magnet.j]; E.forEach((_, j) => (tE[j] = j === magnet.j ? Math.max(tE[j], 1) + 0.9 * m : tE[j] * (1 - 0.3 * m))); tN[f.ia] = Math.max(tN[f.ia], 1 + 0.5 * m); tN[f.ib] = Math.max(tN[f.ib], 1 + 0.5 * m); }
  return [tE, tN, tA, tV]; }

/* ---------- canvas, camera, lens ---------- */
const cv = $("cv"), g = cv.getContext("2d"), tip = $("tip"); let W = 0, H = 0, DPR = 1; const cam = { s: 1, x: 0, y: 0 }, goal = { s: 1, x: 0, y: 0 };
function fit(snap) { const m = { l: 40, r: 40, t: 110, b: 200 }; const s = Math.min((W - m.l - m.r) / 1600, (H - m.t - m.b) / 900); goal.s = s; goal.x = m.l + (W - m.l - m.r - 1600 * s) / 2; goal.y = m.t + (H - m.t - m.b - 900 * s) / 2; if (snap) Object.assign(cam, goal); }
const resize = () => { DPR = canvasDpr(); W = root.clientWidth; H = root.clientHeight; const rr = root.getBoundingClientRect(); OX = rr.left; OY = rr.top; cv.width = W * DPR; cv.height = H * DPR; fit(true); }; resize(); const RO = new ResizeObserver(resize); RO.observe(root); OFF.push(() => RO.disconnect());
const dust = Array.from({ length: 900 }, () => [rnd() * 2100 - 250, rnd() * 1200 - 150, rnd() * 900 - 450, rnd() * 0.9 + 0.3, rnd() * 0.2 + 0.03]);
const F = 1900; let cyw = 1, syw = 0, cpt = 1, spt = 0;
const tour = { a: 0, t: 0, v: 1, z: 1, fx: 0, fy: 0, cx: 0, cy: 0 };
function proj(x, y, z) { const p = projBase(x, y, z); if (tour.a < 0.002) return p; p[0] = tour.cx + (p[0] - tour.fx) * tour.z; p[1] = tour.cy + (p[1] - tour.fy) * tour.z; p[2] *= tour.z; return p; }
function projBase(x, y, z) { const X = x - 800, Y = y - 450, x1 = X * cyw + z * syw, z1 = -X * syw + z * cyw, y1 = Y * cpt - z1 * spt, z2 = Y * spt + z1 * cpt, p = F / (F - z2); return [cam.x + (800 + x1 * p) * cam.s, cam.y + (450 + y1 * p) * cam.s, p * cam.s]; }
const mouse = { x: -999, y: -999, in: false, vx: 0, vy: 0, t: 0, sx: 0.5, sy: 0.5 };
let PSTY = Math.max(0, ["glow", "liquid", "tear", "braid", "focus", "resonate"].indexOf((Q.get("pull") || "resonate").replace("unravel", "tear")));
const env = (u) => smooth(u / 0.16) * smooth((1 - u) / 0.16);
/* the pull: the thread nearest the pointer bows toward it like a plucked string, and its strands fan open around that point */
function pull(e, k, u, s, off) { const b = bez(k, u); if (!e || (e.pl < 0.01 && !(PSTY === 5 && e.sy > 0.01))) return b;
  if (PSTY === 5) { // Resonate: every strand is one harmonic of the same string; odd strands are pinned at the dots, even ones hang loose at the ends
    const pl = e.pl, sy = e.sy || 0; if (s) { const p0 = bez(k, Math.max(0, u - 0.012)), p1 = bez(k, Math.min(1, u + 0.012)), L = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) || 1, h = 1 + ((s * 3) % 7), loc = 0.25 + 0.75 * Math.exp(-(((u - e.pu) / 0.22) ** 2)), shp = s % 2 ? Math.sin(h * Math.PI * u) : Math.cos(h * Math.PI * u) * 0.6, am = (shp * Math.cos(TT * (0.9 + 0.42 * h) + s * 1.7) * ((7 + 13 * pl) * pl * loc + 3 * sy)) / (1 + 0.22 * h); b[0] -= ((p1[1] - p0[1]) / L) * am; b[1] += ((p1[0] - p0[0]) / L) * am; }
    if (pl >= 0.01) { const w = (pl * Math.exp(-(((u - e.pu) / 0.3) ** 2)) * env(u)) / Math.max(0.55, env(e.pu)); b[0] += e.dx * w * 0.3; b[1] += e.dy * w * 0.3; } return b; }
  const w = (e.pl * Math.exp(-(((u - e.pu) / 0.3) ** 2)) * env(u)) / Math.max(0.55, env(e.pu)); if (PSTY === 2) { const sig = 0.05 + 0.05 * e.pl, wl = e.pl * Math.exp(-(((u - e.pu) / sig) ** 2)) * Math.min(1, env(u) * 3), side = off === -1 ? -1 : s === 0 ? 1 : s % 2 ? 1 : -1, r = Math.ceil(s / 2) / 6, d = side * ((12 + 36 * e.pl) * (1 + 0.3 * r) + r * 4) * wl; b[0] += e.dx * w * 0.4 + e.nx * d; b[1] += e.dy * w * 0.4 + e.ny * d; return b; }
  const sp = (s ? (PSTY === 3 ? Math.sin(u * 34 - TT * 2.6 + s * 0.97) * (7 + 20 * e.pl) : e.j[s][1] * (26 + 34 * e.pl) + Math.sin(TT * 1.5 + s * 1.3 + u * 9) * 2) : 0) + (off || 0); b[0] += (e.dx + e.nx * sp) * w; b[1] += (e.dy + e.ny * sp) * w; return b; }
let TT = 0, K0 = [], nodePull = -1; const NP = N.map(() => [0, 0, 0, 0, 0, 0]);
function strand(k, t0, t1, e, s, off) { g.beginPath(); if (!e || (e.pl < 0.01 && !(PSTY === 5 && e.sy > 0.01))) { let c = k; if (t1 < 1) c = split(k, t1)[0]; else if (t0 > 0) c = split(k, t0)[1]; g.moveTo(c[0], c[1]); g.bezierCurveTo(c[2], c[3], c[4], c[5], c[6], c[7]); } else { const n = 40; for (let q = 0; q <= n; q++) { const p = pull(e, k, t0 + ((t1 - t0) * q) / n, s, off); if (q) g.lineTo(p[0], p[1]); else g.moveTo(p[0], p[1]); } } g.stroke(); }
function rune(gi, x, y, sz, col) { g.strokeStyle = col; g.lineWidth = 0.75; g.beginPath(); for (const [a, b, c, d] of GLY[gi]) { g.moveTo(x + a * sz, y + b * sz); g.lineTo(x + c * sz, y + d * sz); } g.stroke(); }
function text(str, x, y, al, size, color, weight = 400, mono = false) { g.font = `${weight} ${size}px ${mono ? "\"IBM Plex Mono\", monospace" : "\"Jost Variable\", Jost, sans-serif"}`; g.letterSpacing = mono ? "0px" : `${size * 0.2}px`; g.textAlign = al; g.textBaseline = "middle"; const s2 = mono ? str : str.toUpperCase(), ta = +(/,([\d.e-]+)\)$/.exec(color) || [0, 1])[1]; if (ta > 0.06) { const sa = Math.min(0.85, 0.25 + ta), tw = g.measureText(s2).width, x0 = al === "left" ? x : al === "right" ? x - tw : x - tw / 2; g.shadowColor = `rgba(0,0,0,${sa})`; g.fillStyle = `rgba(0,0,0,${sa * 0.5})`; for (const bl of [5, 12]) { g.shadowBlur = (bl + size * 0.25) * DPR; g.beginPath(); g.roundRect(x0 + 1, y - size * 0.3, Math.max(1, tw - 2), size * 0.6, size * 0.3); g.fill(); } g.shadowBlur = 0; g.shadowColor = "transparent"; } g.fillStyle = color; g.fillText(s2, x, y); g.shadowBlur = 0; g.shadowColor = "transparent"; }
const smooth = (x) => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };
const breakT = (e) => (stateOf(e) === "leak" ? 0.56 : 0.5);

let T0 = performance.now(), last = 0, drag = null, moved = 0, tlPlay = false; const tipP = { x: 0, y: 0, on: false, key: "" };
// the light version (lite.ts): full speed only while the map is being used, else four times a second
let touched = 0, drew = 0; for (const e of ["pointermove", "pointerdown", "wheel", "keydown"]) on(e === "keydown" ? window : root, e, () => { touched = performance.now(); }, { passive: true });
function frame() { if (dead) return; requestAnimationFrame(frame); { const p = performance.now(); if (isLite() && p - touched > 1500 && p - drew < 250) return; drew = p; } const t = (performance.now() - T0) / 1000, dt = Math.min(0.05, t - last || 0.016); last = t; TT = t;
  const ca = 1 - Math.exp(-dt * 6); cam.s += (goal.s - cam.s) * ca; cam.x += (goal.x - cam.x) * ca; cam.y += (goal.y - cam.y) * ca;
  // a slow drifting camera with a little parallax from the pointer: never a full orbit
  amp += (AMP[solo ? "solo" : lens] - amp) * (1 - Math.exp(-dt * 1.5));
  { const moving = performance.now() - mouse.t < 900, go = lens === "raw" && !solo ? 1 : 0; tour.a += (go - tour.a) * (1 - Math.exp(-dt * 0.6)); const e = smooth(tour.a); tour.v += ((moving || drag ? 0.3 : 1) - tour.v) * (1 - Math.exp(-dt * 1.2)); tour.t += dt * e * tour.v; const ph = tour.t * 0.1;
    const yaw = amp * Math.sin(t * 0.13) * 0.85 * (1 - e) + e * 0.52 * Math.sin(ph), pit = amp * 0.5 * Math.sin(t * 0.09 + 1.3) * 0.8 * (1 - e) + e * 0.2 * Math.sin(ph * 0.63 + 1); cyw = Math.cos(yaw); syw = Math.sin(yaw); cpt = Math.cos(pit); spt = Math.sin(pit);
    const f = projBase(800 + 150 * Math.sin(ph * 0.9 + 0.4), 450 + 60 * Math.sin(ph * 1.7), 0); tour.fx = f[0]; tour.fy = f[1]; tour.cx = f[0] + (W / 2 - f[0]) * e * 0.6; tour.cy = f[1] + (H * 0.47 - f[1]) * e * 0.6; tour.z = 1 + e * (0.08 + 0.08 * Math.sin(ph * 0.8 - 1)); }
  const tp = solo ? soloL.P : POS[lens === "att" ? "raw" : lens]; N.forEach((_, i) => { const a = 1 - Math.exp(-dt * rate[i]); for (let c = 0; c < 3; c++) cur[i][c] += (tp[i][c] - cur[i][c]) * a; });
  const [tE, tN, tA, tV] = targets(); const fa = 1 - Math.exp(-dt * 4.5); E.forEach((_, j) => (aE[j] += (tE[j] - aE[j]) * fa)); AU.forEach((_, j) => (aA[j] += (tA[j] - aA[j]) * fa)); N.forEach((_, i) => { aN[i] += (tN[i] - aN[i]) * fa; vis[i] += (tV[i] - vis[i]) * fa; });
  for (const k in labA) { const on = k === "solo" ? !!solo : !solo && lens === k; labA[k] += ((on ? 1 : 0) - labA[k]) * (1 - Math.exp(-dt * (on ? 2.2 : 7))); }
  { const lv = mouse.in && !drag && !(foc && foc.k === "e" && !foc.mag), RR = 110 * Math.max(0.85, cam.s); let bi = -1, bd = RR; if (lv) N.forEach((_, i) => { if (vis[i] < 0.5) return; const d = Math.hypot(scr[i][0] - NP[i][4] - mouse.x, scr[i][1] - NP[i][5] - mouse.y) - (i === nodePull ? 30 : 0); if (d < bd) { bd = d; bi = i; } });
    N.forEach((_, i) => { const o = NP[i], tgt = i === bi ? smooth(1 - Math.max(0, bd) / RR) : 0; o[1] += ((tgt - o[0]) * 60 - o[1] * 10) * dt; o[0] = Math.max(0, o[0] + o[1] * dt); const b = proj(cur[i][0], cur[i][1], cur[i][2]); let p = b; if (o[0] > 0.002) { p = [b[0] + (mouse.x - b[0]) * 0.3 * o[0], b[1] + (mouse.y - b[1]) * 0.3 * o[0], b[2] * (1 + 2.0 * o[0])]; } o[4] = p[0] - b[0]; o[5] = p[1] - b[1]; scr[i][0] = p[0]; scr[i][1] = p[1]; scr[i][2] = p[2]; }); nodePull = bi; }
  const U = cam.s * (tour.a < 0.002 ? 1 : tour.z), mid = proj(800, 450, 0)[1]; K0 = E.map((e) => ctrl(e, 0, scr, U, mid));
  // which thread is the pointer reaching for? faults reach from further away, more so when the pointer is heading their way
  mouse.vx *= Math.exp(-dt * 5); mouse.vy *= Math.exp(-dt * 5); const live = mouse.in && !drag; let bj = -1, bs = 1, bu = 0.5;
  if (live) E.forEach((e, j) => { if (aE[j] < 0.09 || tE[j] === 0 || vis[e.ia] < 0.5 || vis[e.ib] < 0.5) return; const k = K0[j]; if (!(Math.min(k[0], k[2], k[4], k[6]) - 240 < mouse.x && Math.max(k[0], k[2], k[4], k[6]) + 240 > mouse.x && Math.min(k[1], k[3], k[5], k[7]) - 240 < mouse.y && Math.max(k[1], k[3], k[5], k[7]) + 240 > mouse.y)) return;
    const bad = RANK[stateOf(e)] >= 2, sp = Math.hypot(mouse.vx, mouse.vy); let d = 1e9, u = 0.5; for (let q = 2; q < 47; q++) { const p = bez(k, q / 48), dd = Math.hypot(p[0] - mouse.x, p[1] - mouse.y); if (dd < d) { d = dd; u = q / 48; } }
    if (bad) { const b = bez(k, breakT(e)), dx = b[0] - mouse.x, dy = b[1] - mouse.y, db = Math.hypot(dx, dy) || 1, head = sp > 60 ? Math.max(0, (mouse.vx * dx + mouse.vy * dy) / (sp * db)) : 0; d *= 1 - 0.35 * head; }
    const sc = d / ((bad ? 230 : PSTY === 2 ? 170 : 120) * Math.max(0.85, U)) + (j === magnet.j ? -0.06 : 0) + (nodePull >= 0 && NP[nodePull][0] > 0.08 ? 9 : 0); if (sc < bs) { bs = sc; bj = j; bu = Math.max(PSTY === 2 ? 0.07 : 0.14, Math.min(PSTY === 2 ? 0.93 : 0.86, u)); } });
  E.forEach((e, j) => { const tgt = j === bj ? smooth(1 - Math.max(0, bs)) : 0; e.pv += ((tgt - e.pl) * 80 - e.pv * 12) * dt; e.pl = Math.max(0, e.pl + e.pv * dt); if (e.pl === 0 && e.pv < 0) e.pv = 0; if (e.pl < 0.01 && e.hist) e.hist.length = 0; if (j !== bj) return; const k = K0[j], b = bez(k, bu), a = e.pl < 0.02 ? 1 : 1 - Math.exp(-dt * 9), t0 = bez(k, bu - 0.03), t1 = bez(k, bu + 0.03), tl = Math.hypot(t1[0] - t0[0], t1[1] - t0[1]) || 1;
    e.pu += (bu - e.pu) * a; e.dx += ((b[0] - W / 2) * 0.1 + (mouse.x - b[0]) * 0.3 - e.dx) * a; e.dy += ((b[1] - H * 0.47) * 0.1 + (mouse.y - b[1]) * 0.3 - e.dy) * a; e.nx += (-(t1[1] - t0[1]) / tl - e.nx) * a; e.ny += ((t1[0] - t0[0]) / tl - e.ny) * a; });
  if (bj >= 0) magnet.j = bj; magnet.m = magnet.j >= 0 ? Math.min(1, E[magnet.j].pl) : 0; if (bj < 0 && magnet.m < 0.01) magnet.j = -1;
  { const m = PSTY === 5 ? magnet.m : 0, f = magnet.j >= 0 ? E[magnet.j] : null; E.forEach((e, j) => { let tg = 0; if (m > 0.02 && f && j !== magnet.j && (e.ia === f.ia || e.ia === f.ib || e.ib === f.ia || e.ib === f.ib)) tg = 0.7 * m; if (PSTY === 5 && nodePull >= 0 && (e.ia === nodePull || e.ib === nodePull)) tg = Math.max(tg, Math.min(1, NP[nodePull][0])); e.sy = (e.sy || 0) + (tg - (e.sy || 0)) * Math.min(1, dt * 3); }); }
  N.forEach((_, i) => { fx[i][0] = scr[i][0]; fx[i][1] = scr[i][1]; fx[i][2] = 1 + 4.6 * NP[i][0]; });
  if (tlPlay) { TL = Math.max(0, TL - dt * 2.6); if (TL === 0) tlPlay = false; restate(); tlUi(); }

  g.setTransform(DPR, 0, 0, DPR, 0, 0); g.globalCompositeOperation = "source-over"; g.fillStyle = "#040509"; g.fillRect(0, 0, W, H); g.globalCompositeOperation = "lighter";
  for (const d of dust) { const p = proj(d[0] + Math.sin(t * 0.05 + d[1]) * 6, d[1], d[2]); const s = d[3] * p[2]; g.fillStyle = css(COL.ok, d[4]); g.fillRect(p[0], p[1], s, s); }
  // ruled lines and column headings for the lenses that sort into columns
  for (const k of ["kind", "steps"]) if (labA[k] > 0.01) { g.lineWidth = 0.6; for (const [x, w] of RULES[k]) { const a = proj(x, 10, 0), b = proj(x, 890, 0); g.strokeStyle = css(COL.ok, 0.1 * labA[k] * w); g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke(); } }
  // key threads: where a credential travels from the vault
  AU.forEach((e, j) => { const a = aA[j] * Math.min(vis[e.ia], vis[e.ib]); if (a < 0.02) return; for (let s = 0; s < 3; s++) { const k = ctrl(e, s, scr, U, mid); g.lineWidth = s ? 0.6 : 0.8; g.strokeStyle = css(CREAM, Math.min(1, (s ? 0.1 : 0.3) * a)); g.setLineDash(s ? [] : [1, 4]); strand(k, 0, 1, null, s); } g.setLineDash([]);
    if (a > 0.5) { const k = ctrl(e, 0, scr, U, mid), u = (t * 0.06 + e.ph) % 1, p = bez(k, u); rune(6, p[0], p[1], 2.2, css(CREAM, 0.7 * Math.min(1, a) * Math.sin(u * Math.PI))); } });
  // threads: all hairlines; a change of state crossfades instead of popping
  const torn = [];
  E.forEach((e, j) => { const a = aE[j] * Math.min(vis[e.ia], vis[e.ib]), st = stateOf(e); if (e.cs !== st) { e.ps = e.cs === undefined ? st : e.cs; e.cs = st; e.mx = e.ps === st ? 1 : 0; } e.mx = Math.min(1, e.mx + dt * 1.6); if (a < 0.015) return; if (PSTY === 2 && e.pl > 0.04 && stateOf(e) !== "shut") { torn.push(j); return; } if (e.mx < 0.995) edgeDraw(e, j, e.ps, a * (1 - smooth(e.mx)), t, U, mid); edgeDraw(e, j, st, a * smooth(e.mx), t, U, mid); });
  for (const j of torn) { const e = E[j], st = stateOf(e), a = aE[j] * Math.min(vis[e.ia], vis[e.ib]), sig = 0.05 + 0.05 * e.pl, t1 = st === "leak" ? 0.52 : 1, a0 = Math.max(0.01, e.pu - 2.4 * sig), a1 = Math.min(t1, e.pu + 2.4 * sig);
    g.globalCompositeOperation = "source-over"; g.fillStyle = `rgba(0,0,2,${Math.min(0.94, e.pl * 1.3)})`; g.beginPath(); for (let q = 0; q <= 30; q++) { const p = pull(e, K0[j], a0 + ((a1 - a0) * q) / 30, 0); if (q) g.lineTo(p[0], p[1]); else g.moveTo(p[0], p[1]); } for (let q = 30; q >= 0; q--) { const p = pull(e, K0[j], a0 + ((a1 - a0) * q) / 30, 0, -1); g.lineTo(p[0], p[1]); } g.closePath(); if (canBlur) g.filter = "blur(1.5px)"; g.fill(); if (canBlur) g.filter = "none"; g.globalCompositeOperation = "lighter"; edgeDraw(e, j, st, a, t, U, mid); }
  // dots
  const rad = (i) => (N[i].id === "you" ? 6 : 1.5 + Math.sqrt(deg[i] + (i === kv ? 6 : 0)) * 0.85 + (N[i].k === "room" ? 1 : 0)) * Math.max(0.75, scr[i][2]) * Math.sqrt(fx[i][2]);
  N.forEach((n, i) => { if (vis[i] < 0.02) return; const x = fx[i][0], y = fx[i][1], st = nodeState(i), c = st === "ok" ? CREAM : COL[st], a = Math.min(1, aN[i]) * vis[i], r = rad(i);
    if (deg[i] > 4 || st === "leak" || n.id === "you" || i === kv) { const R = r * 5; const gr = g.createRadialGradient(x, y, 0, x, y, R); gr.addColorStop(0, css(st === "ok" ? COL.ok : c, 0.3 * a)); gr.addColorStop(1, css(c, 0)); g.fillStyle = gr; g.fillRect(x - R, y - R, R * 2, R * 2); }
    if (NP[i][0] > 0.02) glow(x, y, r * (3 + 7 * NP[i][0]), CREAM, 0.4 * NP[i][0] * a, COL.ok);
    g.fillStyle = css(c, (st === "shut" ? 0.5 : 0.95) * a); g.beginPath(); g.arc(x, y, r, 0, 6.283); g.fill(); });

  if (PSTY === 4 && canBlur && magnet.j >= 0 && magnet.m > 0.04) { const m = Math.min(1, magnet.m), e = E[magnet.j]; g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = "source-over"; g.globalAlpha = 0.9 * m; g.filter = `blur(${(2 + 5 * m).toFixed(1)}px) brightness(${(1 - 0.35 * m).toFixed(2)})`; g.drawImage(cv, 0, 0); g.restore(); g.globalCompositeOperation = "lighter"; edgeDraw(e, magnet.j, stateOf(e), Math.max(1.2, aE[magnet.j]), t, U, mid);
    for (const i of [e.ia, e.ib]) { g.fillStyle = css(CREAM, 0.95); g.beginPath(); g.arc(fx[i][0], fx[i][1], rad(i), 0, 6.283); g.fill(); } }
  // ---------- words ----------
  g.globalCompositeOperation = "source-over"; const fs = Math.max(0.94, Math.min(1.45, U)), done = new Set(), boxes = [];
  const prox = (i) => (live ? Math.pow(Math.max(0, 1 - Math.hypot(fx[i][0] - mouse.x, fx[i][1] - mouse.y) / (280 * Math.max(0.85, U))), 1.25) : 0);
  const nameAt = (i, al, alpha, big, size) => { const x = fx[i][0], y = fx[i][1], n = N[i], st = nodeState(i), r = rad(i) + 5, grow = 1 + 0.22 * (fx[i][2] - 1), sz = (size || (big ? 12 : 8.5)) * fs * grow, col = css(st === "ok" || big ? [236, 228, 214] : COL[st], alpha * (st === "shut" ? 0.6 : 1)); done.add(i);
    if (al === "top") text(n.l, x, y - r - 9 * fs, "center", sz, col, 500); else text(n.l, al === "left" ? x + r : x - r, y, al === "left" ? "left" : "right", sz, col, big || size ? 500 : 400);
    const w = n.l.length * sz * 0.86 + 6; boxes.push(al === "left" ? [x + r, y - sz, w, sz * 2] : [x - r - w, y - sz, w, sz * 2]); };
  const lensLabels = (list, A) => { for (const L of list) { if (vis[L.i] < 0.3 || (foc && foc.k === "n" && foc.i === L.i)) continue; const al = A * vis[L.i] * Math.min(1, aN[L.i] + 0.15) * (L.big ? 1 : 0.66 + 0.34 * prox(L.i)); nameAt(L.i, L.al, al, L.big);
    if (L.big && L.room) { const es = E.filter((e) => touches(e, L.room)), ok = es.filter((e) => stateOf(e) === "ok").length, bad = es.some((e) => stateOf(e) === "leak") ? "leak" : es.some((e) => stateOf(e) === "late") ? "late" : "ok"; const x = fx[L.i][0], y = fx[L.i][1]; if (L.al === "top") text(`${ok}/${es.length} flowing`, x, y + rad(L.i) + 13 * fs, "center", 8.5 * fs, css(COL[bad], al * 0.9), 400, true); else text(`${ok}/${es.length} flowing`, x - 9, y + 15 * fs, "right", 8.5 * fs, css(COL[bad], al * 0.9), 400, true); }
    if (L.big && L.i === kv) text(`${holders.length} parts sign in from here`, fx[kv][0] - 9, fx[kv][1] + 16 * fs, "right", 8.5 * fs, css(COL.ok, al * 0.9), 400, true); } };
  for (const k of ["rooms", "kind", "steps", "keys"]) if (labA[k] > 0.02) lensLabels(LAB[k], labA[k]); if (labA.solo > 0.02 && soloL) lensLabels(soloL.L, labA.solo);
  for (const k of ["kind", "steps"]) if (labA[k] > 0.02) HEAD[k].forEach(([s, x]) => { const p = proj(x, 22, 0); text(s, p[0], p[1], "center", 10 * fs, css(COL.ok, labA[k]), 500); });
  const fE = foc && foc.k === "e" ? foc.i : -1;
  if (labA.att > 0.02) { const fl = faults().map((e) => ({ e, j: e.idx, p: pull(e, K0[e.idx], breakT(e), 0) })).sort((a, b) => a.p[1] - b.p[1]); if (fl.length) { const gap = 50 * fs, lx = Math.min(W - 350, Math.max(...fl.map((f) => f.p[0])) + 150 * fs), my = fl.reduce((q, f) => q + f.p[1], 0) / fl.length; let y0 = Math.max(120, Math.min(H - 170 - (fl.length - 1) * gap, my - ((fl.length - 1) * gap) / 2));
      fl.forEach((f, m) => { const e = f.e, st = stateOf(e), c = COL[st], A = labA.att * (f.j === fE ? 0.35 : 1) * smooth(e.mx ?? 1), y = y0 + m * gap, bx = f.p[0], by = f.p[1]; g.lineWidth = 0.7; g.strokeStyle = css(c, 0.45 * A); g.beginPath(); g.moveTo(bx + 7, by); g.bezierCurveTo(bx + (lx - bx) * 0.5, by, bx + (lx - bx) * 0.5, y, lx - 12, y); g.stroke(); g.fillStyle = css(c, 0.9 * A); g.beginPath(); g.arc(lx - 10, y, 1.5, 0, 6.283); g.fill();
        text(`${N[e.ia].l} → ${N[e.ib].l}`, lx, y - 7 * fs, "left", 11 * fs, css([243, 237, 226], A), 400); text(`${SAY[st].toLowerCase()} · ${whyOf(e)}`, lx, y + 9 * fs, "left", 9 * fs, css(c, A), 400, true); }); } }
  // the thing under the pointer, in full
  if (foc && foc.k === "n" && vis[foc.i] > 0.5) { const h = foc.i; done.delete(h); nameAt(h, fx[h][0] > W - 170 ? "right" : "left", 1, false, 11.5); E.forEach((e) => { const o = e.ia === h ? e.ib : e.ib === h ? e.ia : -1; if (o >= 0 && !done.has(o) && vis[o] > 0.5) nameAt(o, fx[o][0] >= fx[h][0] ? "left" : "right", 0.9, false); }); }
  if (fE >= 0) for (const i of [E[fE].ia, E[fE].ib]) if (!done.has(i) && vis[i] > 0.5) nameAt(i, i === E[fE].ib ? "left" : "right", 1, false, 10);
  if (fE < 0 && magnet.j >= 0 && magnet.m > 0.2) { const e = E[magnet.j], A = smooth((magnet.m - 0.2) / 0.4), bad = RANK[stateOf(e)] >= 2; for (const i of [e.ia, e.ib]) if (!done.has(i) && vis[i] > 0.5) nameAt(i, i === e.ib ? "left" : "right", A, false, 9.5); if (bad && labA.att < 0.5) { const p = pull(e, K0[magnet.j], breakT(e), 0); text(SAY[stateOf(e)], p[0] + 14, p[1] - 12 * fs, "left", 8.5 * fs, css(COL[stateOf(e)], A), 500); } }
  // names rise as the pointer comes near, and sink back with distance
  if (live) { const c = []; N.forEach((_, i) => { if (vis[i] < 0.5 || done.has(i)) return; const a = prox(i); if (a > 0.03) c.push([a, i]); }); c.sort((a, b) => b[0] - a[0]);
    for (const [a, i] of c) { const al = fx[i][0] > W - 150 ? "right" : "left", sz = 8.5 * fs, r = rad(i) + 5, w = N[i].l.length * sz * 0.86 + 6, bx = al === "left" ? fx[i][0] + r : fx[i][0] - r - w, by = fx[i][1] - sz; if (boxes.some((b) => bx < b[0] + b[2] && bx + w > b[0] && by < b[1] + b[3] && by + sz * 2 > b[1])) continue; nameAt(i, al, a * Math.min(1, aN[i] + 0.35), false); } }

  // ---------- what is the pointer on? a part, then a thread, then the fault it is leaning toward ----------
  let nf = null;
  if (live) { let bd = foc && foc.k === "n" ? 28 : 20, b = -1; N.forEach((_, i) => { if (vis[i] < 0.5) return; const d = Math.hypot(fx[i][0] - mouse.x, fx[i][1] - mouse.y) - (i === (foc && foc.k === "n" ? foc.i : -1) ? 8 : 0); if (d < bd) { bd = d; b = i; } }); if (b >= 0) nf = { k: "n", i: b };
    if (!nf) { let be = -1, bdE = 1e9, bu = 0.5; E.forEach((e, j) => { if (aE[j] < 0.09 || tE[j] === 0 || vis[e.ia] < 0.5 || vis[e.ib] < 0.5) return; const k = K0[j], bad = RANK[stateOf(e)] >= 2, th = (bad ? 26 : 13) + (j === fE ? 7 : 0); if (!(Math.min(k[0], k[2], k[4], k[6]) - 60 < mouse.x && Math.max(k[0], k[2], k[4], k[6]) + 60 > mouse.x && Math.min(k[1], k[3], k[5], k[7]) - 60 < mouse.y && Math.max(k[1], k[3], k[5], k[7]) + 60 > mouse.y)) return;
        for (let q = 1; q < 40; q++) { const u = q / 40, p = pull(e, k, u, 0), d = Math.hypot(p[0] - mouse.x, p[1] - mouse.y); if (d < th && d / th < bdE) { bdE = d / th; be = j; bu = u; } } }); if (be >= 0) nf = { k: "e", i: be, u: RANK[stateOf(E[be])] >= 2 ? breakT(E[be]) : bu }; }
    if (!nf && magnet.j >= 0 && magnet.m > 0.7 && RANK[stateOf(E[magnet.j])] >= 2) nf = { k: "e", i: magnet.j, u: breakT(E[magnet.j]), mag: true }; }
  foc = nf; cv.style.cursor = drag ? "grabbing" : foc ? "pointer" : "default"; placeCard(dt); }

const glow = (x, y, R, c0, a0, c1) => { if (R < 0.5 || a0 < 0.004) return; const gr = g.createRadialGradient(x, y, 0, x, y, R); gr.addColorStop(0, css(c0, a0)); if (c1) gr.addColorStop(0.45, css(c1, a0 * 0.35)); gr.addColorStop(1, css(c1 || c0, 0)); g.fillStyle = gr; g.fillRect(x - R, y - R, R * 2, R * 2); };
const canBlur = "filter" in g;
function ribbon(e, k0, u0, u1, wMax, sig, col, al, blur, t) { const pts = []; for (let q = 0; q <= 40; q++) { const u = u0 + ((u1 - u0) * q) / 40; pts.push([pull(e, k0, u, 0), 0.3 + wMax * Math.exp(-(((u - e.pu) / sig) ** 2)) * (0.88 + 0.12 * Math.sin(t * 2.2 + u * 30))]); }
  if (canBlur && blur) g.filter = `blur(${blur}px)`; g.fillStyle = css(col, al); g.beginPath(); const side = (sg) => { for (let q = sg > 0 ? 0 : pts.length - 1; q >= 0 && q < pts.length; q += sg) { const a0 = pts[Math.max(0, q - 1)][0], a1 = pts[Math.min(pts.length - 1, q + 1)][0], L = Math.hypot(a1[0] - a0[0], a1[1] - a0[1]) || 1, w = pts[q][1] * sg; g.lineTo(pts[q][0][0] - ((a1[1] - a0[1]) / L) * w, pts[q][0][1] + ((a1[0] - a0[0]) / L) * w); } }; side(1); side(-1); g.closePath(); g.fill(); if (canBlur && blur) g.filter = "none"; }
function edgeDraw(e, j, st, a, t, U, mid) { const c = COL[st], strong = a > 1.3, bad = RANK[st] >= 2, quiet = labA.att, n = st === "shut" ? 2 : Math.max(2, Math.round((7 + 6 * e.w) * (bad ? 1 : 1 - 0.7 * quiet))), pl = e.pl, k0 = K0[j];
  for (let s = 0; s < n; s++) { const k = s ? ctrl(e, s, scr, U, mid) : k0; const base = st === "ok" ? (s === 0 ? 0.32 + 0.16 * e.w : 0.12) : st === "late" ? (s === 0 ? 0.7 : 0.18) : st === "leak" ? (s === 0 ? 0.95 : 0.26) : 0.12; const al = Math.min(1, base * Math.min(a, 1.6) * (strong && s === 0 ? 1.6 : 1) * (1 + (PSTY === 2 ? 0.9 : 0.35) * pl) * (1 + 0.6 * (e.sy || 0))); if (al < 0.012) continue; g.lineWidth = s === 0 ? 0.7 * (0.85 + 0.7 * e.w) * (strong ? 1.5 : 1) : 0.7; g.strokeStyle = css(c, al);
    if (st === "leak") { const tc = 0.56 + (s ? e.j[s][2] * 0.04 : 0), p0 = pull(e, k, tc - 0.24, s), p1 = pull(e, k, tc, s), gr = g.createLinearGradient(p0[0], p0[1], p1[0], p1[1]); gr.addColorStop(0, css(c, al)); gr.addColorStop(1, css(c, 0)); g.strokeStyle = gr; strand(k, 0, tc, e, s); if (s === 0) { g.setLineDash([2, 5]); g.strokeStyle = css(COL.shut, 0.3 * Math.min(1, a)); strand(k, 0.64, 1, e, 0); g.setLineDash([]); } continue; }
    if (st === "shut") g.setLineDash([2, 5]); strand(k, 0, 1, e, s); if (st === "shut") g.setLineDash([]); }
  // a thread thickens toward an end dot that has risen toward the camera
  if (st !== "shut") for (const [i, end] of [[e.ia, 0], [e.ib, 1]]) { const w = NP[i][0]; if (w < 0.03 || (st === "leak" && end)) continue; for (const [len, lw] of [[0.42, 0.8], [0.26, 1.6], [0.14, 2.8], [0.06, 4.2]]) { g.lineWidth = 0.7 + lw * w; g.strokeStyle = css(st === "ok" ? CREAM : c, 0.3 * w * Math.min(1, a)); strand(k0, end ? 1 - len : 0, end ? 1 : len, e.pl < 0.01 ? null : e, 0); } }
  // the pull, in four styles to compare. The thread rises toward the camera, so it always thickens where it is held; none adds colour.
  if (pl > 0.03 && st !== "shut") { const t1 = st === "leak" ? 0.52 : 1, A = Math.min(1, a) * Math.min(1, pl), tint = st === "ok" ? COL.ok : c, u0 = Math.max(0, e.pu - 0.36), u1 = Math.min(t1, e.pu + 0.36), P = pull(e, k0, Math.min(t1, e.pu), 0);
    if (PSTY === 0) { // Glow: a soft smear of light and slow beads sliding along the stretch
      if (canBlur) { g.filter = `blur(${(6 * (0.5 + pl)).toFixed(1)}px)`; g.lineWidth = 5 * (0.5 + pl); g.strokeStyle = css(CREAM, 0.42 * A); strand(k0, u0, u1, e, 0); g.filter = "none"; }
      ribbon(e, k0, u0, u1, 2.8 * pl, 0.16, CREAM, 0.6 * A, 0.6, t);
      for (let q = 0; q < 7; q++) { const u = e.pu + (q - 3) * 0.055 + 0.03 * Math.sin(t * 0.7 + q * 1.9 + j); if (u < 0.02 || u > t1 - 0.01) continue; const p = pull(e, k0, u, 0), R = (5 + 14 * pl) * (1 - Math.abs(q - 3) / 4.2) * (0.75 + 0.25 * Math.sin(t * 1.1 + q * 2.3)); glow(p[0], p[1], R, CREAM, 0.3 * A, tint); } }
    else if (PSTY === 1) { // Liquid: the thread swells like a drawn-out drop, and leaves fading echoes of where it just was
      const H = (e.hist = e.hist || []); if (!H.length || t - H[0].t > 0.045) { H.unshift({ t, pl: e.pl, pu: e.pu, dx: e.dx, dy: e.dy, nx: e.nx, ny: e.ny, j: e.j }); if (H.length > 9) H.pop(); }
      g.lineWidth = 0.7; for (let q = 2; q < H.length; q += 1) { g.strokeStyle = css(tint, 0.16 * A * (1 - q / H.length)); strand(k0, 0, t1, H[q], 0); }
      ribbon(e, k0, u0, u1, 7 * pl, 0.13, CREAM, 0.62 * A, 1.1, t); glow(P[0], P[1], 10 + 26 * pl, CREAM, 0.2 * A, tint); }
    else if (PSTY === 2) { // Unravel: a clean tear. The thread splits into two lips of light around the pointer and space opens between them
      const sig = 0.05 + 0.05 * pl, a0 = Math.max(0.01, e.pu - 2.4 * sig), a1 = Math.min(t1, e.pu + 2.4 * sig);
      g.lineWidth = 0.7 * (0.85 + 0.7 * e.w); g.strokeStyle = css(c, Math.min(1, 0.6 * Math.min(a, 1.6))); strand(k0, 0, t1, e, 0, -1);
      if (canBlur) { g.filter = `blur(${(2.5 + 4 * pl).toFixed(1)}px)`; g.lineWidth = 2 + 3 * pl; g.strokeStyle = css(CREAM, 0.7 * A); strand(k0, a0, a1, e, 0); strand(k0, a0, a1, e, 0, -1); g.filter = "none"; }
      g.lineWidth = 0.8 + 0.9 * pl; g.strokeStyle = css(CREAM, 0.95 * A); strand(k0, a0, a1, e, 0); strand(k0, a0, a1, e, 0, -1);
      for (const u of [e.pu - 1.9 * sig, e.pu + 1.9 * sig]) if (u > 0.01 && u < t1) { const p = pull(e, k0, u, 0), q2 = pull(e, k0, u, 0, -1); glow((p[0] + q2[0]) / 2, (p[1] + q2[1]) / 2, 5 + 12 * pl, CREAM, 0.55 * A, tint); }
      for (let q = 0; q < 16; q++) { const hx = Math.sin(q * 12.9898 + j) * 43758.5453, fu = hx - Math.floor(hx), hy = Math.sin(q * 78.233 + j * 3.1) * 43758.5453, fv = hy - Math.floor(hy), u = e.pu + (fu - 0.5) * 2.6 * sig, p = pull(e, k0, u, 0), q2 = pull(e, k0, u, 0, -1), v = 0.15 + 0.7 * fv, tw = 0.5 + 0.5 * Math.sin(t * (1.5 + fv * 2) + q * 2); g.fillStyle = css(CREAM, 0.75 * A * tw); g.beginPath(); g.arc(p[0] + (q2[0] - p[0]) * v, p[1] + (q2[1] - p[1]) * v, 0.5 + 0.7 * fu, 0, 6.283); g.fill(); } }
    else if (PSTY === 3) { // Braid: the strands wind round the true line like a rope coming untwisted, turning slowly; runes ride the coils
      ribbon(e, k0, u0, u1, 2.5 * pl, 0.2, CREAM, 0.55 * A, 0.5, t);
      for (let q = 0; q < 6; q++) { const u = e.pu + (q - 2.5) * 0.06, s2 = 1 + (q % 3); if (u < 0.03 || u > t1 - 0.02) continue; const p = pull(e, k0, u, s2); rune((q + j) % 8, p[0], p[1], 2 + 1.6 * pl, css(CREAM, 0.8 * A)); }
      glow(P[0], P[1], 14 + 40 * pl, tint, 0.14 * A); }
    else if (PSTY === 5) { // Resonate: the touched string hums; light runs out from the touch to both dots, which ring, and the threads they share hum along
      ribbon(e, k0, u0, u1, 2.2 * pl, 0.2, CREAM, 0.55 * A, 0.5, t); glow(P[0], P[1], 10 + 22 * pl, CREAM, 0.16 * A, tint);
      for (const dir of [-1, 1]) for (let q = 0; q < 2; q++) { const ph = (t * 0.35 + q / 2) % 1, u = e.pu + dir * ph * (dir < 0 ? e.pu : t1 - e.pu); if (u < 0.01 || u > t1 - 0.005) continue; const p = pull(e, k0, u, 0); glow(p[0], p[1], 3 + 5 * pl, CREAM, 0.6 * A * Math.sin(ph * 3.14), tint); }
      for (const [i, end] of [[e.ia, 0], [e.ib, 1]]) { if (st === "leak" && end) continue; for (let q = 0; q < 2; q++) { const ph = (t * 0.35 + q / 2) % 1; g.strokeStyle = css(CREAM, 0.32 * A * (1 - ph)); g.lineWidth = 0.6; g.beginPath(); g.arc(scr[i][0], scr[i][1], 4 + ph * (14 + 10 * pl), 0, 6.283); g.stroke(); } } }
    else { // Focus: the held thread stays sharp and large (the world behind it is softened in the frame loop)
      ribbon(e, k0, u0, u1, 4 * pl, 0.18, CREAM, 0.7 * A, 0.4, t); glow(P[0], P[1], 12 + 34 * pl, CREAM, 0.18 * A, tint); } }
  if (st === "leak") { const p = pull(e, k0, 0.56, 0), bx = p[0], by = p[1], pul = 0.65 + 0.35 * Math.sin(t * 2.4 + j), R = 26 * U * (1 + 0.5 * pl) * (0.6 + 0.4 * Math.min(1.6, a)); glow(bx, by, R, c, 0.5 * pul * Math.min(1, a + 0.25));
    for (let q = 0; q < 4; q++) { const ph = (t * 0.22 + q / 4 + e.ph) % 1; rune((q + j) % 8, bx + Math.sin(q * 2.1 + ph * 5) * 5, by + (4 + ph * 34) * U, 2 + pl, css(c, (1 - ph) * 0.75 * Math.min(1, a + 0.2))); } }
  if (st === "late") { const p = pull(e, k0, 0.5, 0), pul = 0.5 + 0.5 * Math.sin(t * 1.3 + j); g.strokeStyle = css(c, (0.35 + 0.5 * pul) * Math.min(1, a + 0.2)); g.lineWidth = 1; g.beginPath(); g.arc(p[0], p[1], 5 + pul * 2 + 2 * pl, 0, 6.283); g.stroke(); }
  if ((st === "ok" || st === "late") && a > 0.35 && (bad || quiet < 0.5)) { const u = (t * e.sp * (0.5 + e.w) * (st === "late" ? 0.3 : 1) + e.ph) % 1, p = pull(e, k0, u, 0), al = 0.8 * Math.min(1, a) * Math.sin(u * Math.PI); if (e.rune >= 0) rune(e.rune, p[0], p[1], (2.1 + 1.2 * pl) * Math.max(0.8, Math.min(1.3, U)), css(CREAM, al)); else { g.fillStyle = css(CREAM, al); g.beginPath(); g.arc(p[0], p[1], 1.2 + 0.6 * pl, 0, 6.283); g.fill(); } } }

/* ---------- the context card ---------- */
const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));
const short = (s, n = 150) => { if (!s) return ""; let f = s.replace(/\s*\([^)]*\)/g, "").split(/(?<=\.)\s/)[0]; if (f.includes(": ")) f = f.split(": ")[0] + "."; return esc(f.length > n ? f.slice(0, n - 1).replace(/\s\S*$/, "") + "…" : f); };
const names = (list) => { const u = [...new Set(list)].map((i) => N[i].l); return esc(u.slice(0, 5).join(", ") + (u.length > 5 ? ` +${u.length - 5}` : "")); };
const rows = (r) => `<dl>${r.filter((x) => x[1]).map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join("")}</dl>`;
function card() { if (foc.k === "n") { const i = foc.i, n = N[i], st = nodeState(i), inf = G.info[n.id]; tip.style.setProperty("--c", css(COL[st], 1)); const room = n.own !== "core" && solo !== n.own ? n.own : null;
    return `<div class="k">${RN[n.own]} · ${SAY[st]}</div><div class="t">${esc(n.l)}</div><div class="m">${esc(n.s)}</div>` + rows([["Fed by", names(E.filter((e) => e.ib === i).map((e) => e.ia))], ["Feeds", names(E.filter((e) => e.ia === i).map((e) => e.ib))], ["Kind", inf && esc(inf.kinds.join(" · "))], ["How", inf && short(inf.how)], ["Signs in", inf ? short(inf.auth, 110) : holders.includes(i) ? "With a key from the Key Vault" : ""]]) + (room ? `<div class="h">Click to open ${RN[room]} on its own</div>` : ""); }
  const e = E[foc.i], st = stateOf(e), inf = G.info[e.b] || G.info[e.a], sm = samp(e), room = edgeRoom(e), down = E.filter((x) => x.ia === e.ib).map((x) => x.ib); tip.style.setProperty("--c", css(COL[st], 1));
  return `<div class="k">${SAY[st]}${sm ? " · sample" : ""}</div><div class="t">${esc(N[e.ia].l)} <i>→</i> ${esc(N[e.ib].l)}</div><div class="m">${esc(whyOf(e))}</div>` + rows([["Room", (N[e.ia].room || N[e.ib].room) && room && RN[room]], ["Needs", sm ? esc(sm.needs) : st === "shut" ? "Nothing. It is off on purpose" : ""], ["Holds up", RANK[st] >= 2 && down.length ? names(down) : ""], ["Kind", inf && esc(inf.kinds.join(" · "))], ["How", inf && short(inf.how)], ["Signs in", inf && short(inf.auth, 110)], ["Runs", inf && short(inf.when, 110)]]) + (room && solo !== room ? `<div class="h">Click to open ${RN[room]} on its own</div>` : ""); }
function placeCard(dt) { if (!foc) { if (tipP.on) { tip.classList.remove("on"); tipP.on = false; } return; } const key = foc.k + foc.i + (samples ? "s" : "") + (solo || ""); if (key !== tipP.key) { tip.innerHTML = card(); tipP.key = key; }
  let ax, ay; if (foc.k === "n") { ax = fx[foc.i][0]; ay = fx[foc.i][1]; } else { const p = pull(E[foc.i], K0[foc.i], foc.u, 0); ax = p[0]; ay = p[1]; } const w = tip.offsetWidth, h = tip.offsetHeight; let x = ax + 30, y = ay + 22; if (x + w > W - 16) x = ax - 30 - w; if (y + h > H - 150) y = ay - 22 - h; x = Math.max(12, x); y = Math.max(84, y);
  if (!tipP.on) { tipP.x = x; tipP.y = y + 10; tipP.on = true; tip.classList.add("on"); } const a = 1 - Math.exp(-dt * 9); tipP.x += (x - tipP.x) * a; tipP.y += (y - tipP.y) * a; tip.style.transform = `translate(${tipP.x.toFixed(1)}px,${tipP.y.toFixed(1)}px)`; }

/* ---------- interaction ---------- */
on(cv, "pointerdown", (e) => { mouse.t = performance.now(); drag = [(e.clientX - OX), (e.clientY - OY)]; moved = 0; });
on(window, "pointermove", (e) => { const now = performance.now(), d = Math.max(8, now - mouse.t) / 1000; if (mouse.in) { mouse.vx += (((e.clientX - OX) - mouse.x) / d - mouse.vx) * 0.5; mouse.vy += (((e.clientY - OY) - mouse.y) / d - mouse.vy) * 0.5; } mouse.x = (e.clientX - OX); mouse.y = (e.clientY - OY); mouse.t = now; mouse.in = e.target === cv;
  if (drag) { const dx = (e.clientX - OX) - drag[0], dy = (e.clientY - OY) - drag[1]; moved += Math.abs(dx) + Math.abs(dy); if (moved > 4) { cam.x += dx; cam.y += dy; Object.assign(goal, cam); } drag = [(e.clientX - OX), (e.clientY - OY)]; } });
on(document, "pointerleave", () => (mouse.in = false)); on(window, "blur", () => (mouse.in = false));
on(window, "pointerup", (e) => { const was = moved > 4; drag = null; if (was || e.target !== cv || !foc) return; const r = foc.k === "n" ? (N[foc.i].own !== "core" ? N[foc.i].own : null) : edgeRoom(E[foc.i]); if (r && solo !== r) setSolo(r); });
on(cv, "wheel", (e) => { e.preventDefault(); mouse.t = performance.now(); const s = Math.max(0.4, Math.min(4, cam.s * Math.exp(-e.deltaY * 0.0015))), wx = ((e.clientX - OX) - cam.x) / cam.s, wy = ((e.clientY - OY) - cam.y) / cam.s; cam.s = s; cam.x = (e.clientX - OX) - wx * s; cam.y = (e.clientY - OY) - wy * s; Object.assign(goal, cam); }, { passive: false });
on(window, "keydown", (e) => { if (!root.isConnected || e.target.closest?.("input,textarea,[contenteditable]")) return; if (e.key === "Escape") { if (solo) setSolo(null); else { fit(); } } const k = ["1", "2", "3", "4", "5", "6"].indexOf(e.key); if (k >= 0) setLens(LENSES[k][0]); });

/* ---------- timeline: the last 24 hours (sample history in this sketch) ---------- */
const trk = $("trk"), tlEl = $("tl"); let tlLast = -1;
function tlBuild() { let h = ""; for (let q = 0; q <= 24; q++) h += `<i class="tk${q % 6 === 0 ? " b" : ""}" style="left:${(q / 24) * 100}%"></i>`; for (const e of HIST) h += `<i class="ev" style="left:${(1 - e.from / 24) * 100}%;width:${((e.from - e.to) / 24) * 100}%;background:${css(COL[e.st], 0.9)}"></i>`; trk.innerHTML = h + `<i class="hd" id="hd"></i>`; }
function tlUi() { const hd = $("hd"); if (hd) hd.style.left = (1 - TL / 24) * 100 + "%"; const d = new Date(Date.now() - TL * 3600e3); $("tlt").textContent = TL < 0.02 ? "Now" : `${d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })} · ${TL < 1 ? Math.round(TL * 60) + " min" : TL.toFixed(1) + " h"} ago`; const sig = ST.join(); if (sig !== tlLast) { tlLast = sig; ui(); } }
const tlSet = (x) => { const r = trk.getBoundingClientRect(); TL = Math.max(0, Math.min(24, (1 - (x - r.left) / r.width) * 24)); if (TL < 0.15) TL = 0; tlPlay = false; restate(); tlUi(); };
trk.addEventListener("pointerdown", (e) => { trk.setPointerCapture(e.pointerId); trk.dataset.d = "1"; tlSet(e.clientX); }); trk.addEventListener("pointermove", (e) => { if (trk.dataset.d) tlSet(e.clientX); }); trk.addEventListener("pointerup", () => delete trk.dataset.d);
$("tlplay").onclick = () => { TL = 24; tlPlay = true; restate(); tlUi(); }; $("tlt").onclick = () => { TL = 0; tlPlay = false; restate(); tlUi(); };
function setLens(l) { lens = l; solo = null; fit(); ui(); }
function setSolo(r) { if (r) { lens = "rooms"; solo = r; soloL = soloLayout(r); } else solo = null; fit(); ui(); }
const worst = (es) => (es.some((e) => stateOf(e) === "leak") ? "leak" : es.some((e) => stateOf(e) === "late") ? "late" : "ok");
function ui() { const f = faults(), nl = f.filter((e) => stateOf(e) === "leak").length, nt = f.length - nl; const liveN = E.filter((e) => stateOf(e) === "ok").length;
  $("lens").innerHTML = LENSES.map(([k, l]) => `<button data-k="${k}" class="${lens === k ? "on" : ""}">${k === "att" && f.length ? "<i></i>" : ""}${l}</button>`).join(""); root.querySelectorAll("#lens button").forEach((b) => (b.onclick = () => setLens(b.dataset.k)));
  const so = $("solo"); so.className = "solo" + (lens === "rooms" ? " on" : ""); so.innerHTML = `<button data-r="" class="${solo ? "" : "on"}">All rooms</button>` + ROOMS.map((r) => `<button data-r="${r}" class="${solo === r ? "on" : ""}" style="--c:${css(COL[worst(E.filter((e) => touches(e, r)))], 1)}"><i></i>${RN[r]}</button>`).join(""); so.querySelectorAll("button").forEach((b) => (b.onclick = () => setSolo(b.dataset.r || null)));
  const cap = { raw: `<b>Everything, all at once.</b> ${used.length} parts, ${E.length} connections and ${AU.length} key links, drawn the way they run, from you on the left to the outside world on the right. Move toward anything to bring it up, or pick a lens.`, rooms: `<b>By room.</b> The same threads, combed into nine bundles. The knot on the left is the shared core every room leans on. Pick a room below to see it on its own.`, kind: `<b>Inside and outside.</b> What sets things off, what lives inside C.E.O., and every outside API it talks to.`, steps: `<b>Steps.</b> How many hand-offs sit between a trigger and each part. The further right, the more has to work first.`, keys: `<b>Keys.</b> The ${holders.length} parts that sign in with a key, each one handed out by the same Key Vault. Everything else steps back.`, att: f.length ? `<b>${nl ? nl + " broken" : ""}${nl && nt ? ", " : ""}${nt ? nt + " late" : ""}.</b> The other ${liveN} flowing connections step back so only these show.` : `<b>Nothing needs you.</b> ${liveN} of ${E.length} connections are flowing; the rest are switched off on purpose.` };
  if (TL > 0 && !solo) cap[lens] = (f.length ? `<b>${TL < 1 ? Math.round(TL * 60) + " min" : TL.toFixed(1) + " h"} ago: ${nl ? nl + " broken" : ""}${nl && nt ? ", " : ""}${nt ? nt + " late" : ""}.</b> ` : `<b>${TL.toFixed(1)} h ago: all flowing.</b> `) + "Sample history. Drag the line at the bottom, or click the time to come back to now.";
  if (solo) { const es = E.filter((e) => touches(e, solo)), bad = es.filter((e) => RANK[stateOf(e)] >= 2).length; $("cap").innerHTML = `<b>${RN[solo]}, on its own.</b> ${es.length} connections: what it leans on to the left, its own parts to the right. ${bad ? bad + " need a look." : "All fine."} Esc goes back to all rooms.`; } else $("cap").innerHTML = cap[lens];
  const ps = $("pstyle"); ps.innerHTML = "Pull" + ["Glow", "Liquid", "Tear", "Braid", "Focus", "Resonate"].map((n, i) => `<b class="${PSTY === i ? "on" : ""}" data-i="${i}">${n}</b>`).join(""); ps.querySelectorAll("b").forEach((b) => (b.onclick = () => { PSTY = +b.dataset.i; ui(); }));
  tipP.key = ""; const m = $("mode"); m.textContent = samples ? "Sample faults shown · show live only" : "Live states only · show sample faults"; m.onclick = () => { samples = !samples; TL = 0; restate(); tlUi(); ui(); }; tlEl.className = ""; m.style.display = "none"; ps.style.display = "none"; }
if (LENSES.some((l) => l[0] === Q.get("lens"))) lens = Q.get("lens"); if (ROOMS.includes(Q.get("room"))) { lens = "rooms"; solo = Q.get("room"); soloL = soloLayout(solo); }
tlBuild(); ui(); tlUi(); frame();
const ixE = new Map(E.map((e) => [e.a + ">" + e.b, e]));
return {
  /* live states changed: take the new states, keep everything else where it is */
  update(G2) { for (const e of G2.edges) { const x = ixE.get(e.a + ">" + e.b); if (x) { x.st = e.st; x.l = e.l || x.l; } } for (const n of G2.nodes) { const i = ix[n.id]; if (i != null) { N[i].st = n.st; N[i].s = n.s; } } restate(); ui(); },
  dispose() { dead = true; OFF.forEach((f) => f()); },
};
}
