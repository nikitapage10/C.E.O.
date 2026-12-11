/**
 * Figures count up once (the Boiler Room 2.0's Corbel-style motion): the first time a room's readout figure is on
 * screen it runs from zero to its value in under a second, then never again. Only the text of a figure's own text node
 * changes, and it always ends on exactly the text React put there; if React changes the figure mid-run, the run stops
 * and React's text stands.
 */

/** Readout figures, by room (the <dd>s ink.css dresses). */
export const FIGURES = [".an-stats dd", ".wt-ledger dd", ".xc-ledger dd", ".fo-stats dd", ".sp-counts dd", ".st-stats dd", ".ws-stats dd", ".gd-ledger dd"].join(",");

const RUN_MS = 900;
const NUM = /^(\D*?)(\d[\d,]*(?:\.\d+)?)(.*)$/s;

/** The text a count-up shows at progress t (0..1) for a figure's final text; null when it isn't a figure. */
export function countFrame(text: string, t: number): string | null {
  const m = NUM.exec(text);
  if (!m) return null;
  const [, pre, raw, post] = m;
  const target = Number(raw!.replace(/,/g, ""));
  if (!Number.isFinite(target)) return null;
  if (t >= 1) return text;
  const decimals = raw!.includes(".") ? raw!.split(".")[1]!.length : 0;
  const v = target * (1 - Math.pow(1 - t, 3));
  let s = v.toFixed(decimals);
  if (raw!.includes(",")) s = Number(s).toLocaleString("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
  return `${pre}${s}${post}`;
}

const seen = new WeakSet<Text>();

function run(node: Text) {
  const final = node.nodeValue ?? "";
  if (countFrame(final, 0) === null) return;
  const start = performance.now();
  let wrote = countFrame(final, 0)!;
  node.nodeValue = wrote;
  const step = (now: number) => {
    if (node.nodeValue !== wrote) return; // React has written something new: leave it.
    const t = Math.min(1, (now - start) / RUN_MS);
    wrote = countFrame(final, t)!;
    node.nodeValue = wrote;
    if (t < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

/** Counts up every readout figure in the shown room that hasn't counted yet. */
export function countUpShown(root: HTMLElement) {
  if (window.matchMedia("(prefers-reduced-motion:reduce)").matches) return;
  const room = root.querySelector<HTMLElement>(".desk__main:not([hidden])");
  if (!room) return;
  for (const dd of room.querySelectorAll<HTMLElement>(FIGURES)) {
    const node = [...dd.childNodes].find((n): n is Text => n.nodeType === 3 && /\d/.test(n.nodeValue ?? ""));
    if (!node || seen.has(node)) continue;
    const r = dd.getBoundingClientRect();
    if (r.width === 0 || r.bottom < 0 || r.top > window.innerHeight) continue;
    seen.add(node);
    run(node);
  }
}
