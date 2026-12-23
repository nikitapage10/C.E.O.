import type { HallScene } from "./hall/scene.ts";

/** One name over a job in the hall: its element, whether it should show, and whether another is being pointed at. */
export interface Tag { id: string; el: HTMLElement; show: boolean; dim: boolean }

const sizes = new WeakMap<HTMLElement, { w: number; h: number; text: string }>();
const sizeOf = (el: HTMLElement) => {
  const words = el.lastElementChild as HTMLElement, text = words.textContent + el.className;
  let s = sizes.get(el);
  if (!s || s.text !== text || !s.w) sizes.set(el, (s = { w: words.offsetWidth, h: words.offsetHeight, text }));
  return s;
};

/**
 * Names on thin leader lines, never on top of each other or outside the picture: each starts just over its job and
 * climbs until it has room. `overview` fills from the bottom of the picture up; a station reads left to right.
 */
export function layTags(scene: HallScene, tags: readonly Tag[], w: number, h: number, overview: boolean, right: number) {
  const at: { t: Tag; x: number; y: number; under: boolean }[] = [];
  for (const t of tags) {
    const a = t.show ? scene.anchor(t.id) : null;
    if (a && a.x < w - right + 20) at.push({ t, ...a });
    else if (t.el.style.opacity !== "0") Object.assign(t.el.style, { opacity: "0", pointerEvents: "none", visibility: "hidden" });
  }
  at.sort((a, b) => (overview ? b.y - a.y : a.x - b.x));
  const put: { x: number; w: number; top: number; foot: number }[] = [];
  for (const { t, x, y, under } of at) {
    const s = sizeOf(t.el), tw = Math.max(40, s.w) + 12, th = s.h + 6;
    const X = Math.max(tw / 2 + 14, Math.min(w - right - tw / 2 - 14, x));
    let line = under ? -1 : overview ? 34 : 26;
    const clear = () => put.every((p) => Math.abs(p.x - X) > (p.w + tw) / 2 || y - line - th > p.foot || y - line < p.top);
    if (!under) while (!clear() && line < h * 0.55) line += 8;
    put.push({ x: X, w: tw, top: y - line - th, foot: y - line });
    Object.assign(t.el.style, { opacity: t.dim ? "0.3" : "1", pointerEvents: "auto", visibility: "visible", transform: `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)` });
    t.el.toggleAttribute("data-under", under);
    t.el.style.setProperty("--x", `${(X - x).toFixed(0)}px`);
    t.el.style.setProperty("--l", `${Math.max(0, line).toFixed(0)}px`);
  }
}
