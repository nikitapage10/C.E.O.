/**
 * The edge light (the Boiler Room 2.0 GlowCard, lent to every page; ink.css draws it). When the cursor is over a console
 * panel, or just outside one, light gathers on that panel's edges nearest the cursor and slides along them as it moves;
 * nothing glows across the panel itself. It is drawn by a few fixed overlays laid over the panel's outline, so no room's
 * markup or CSS changes and React never sees the extra elements. A panel opts in by its selector in PANELS.
 */

/** Console panels that get the edge light, by room. The Haven's plate is its one piece. */
export const PANELS = [
  ".xc-panel", // Exchange: the market list
  ".sp-agenda", // Spire: the agenda
  ".wt-sheet", // Archive: the open sheet
  ".gd-bug", // Green: the score bug
  ".hv-plate", // Haven: the side plate
  ".fo-bn-row", // Foundry: what is being built now
  ".fl-panel", // any page on the flow kit
  ".hm .pg:not([data-edit]) .c:not(.hm-hero)", // Home: its panels
  ".hm .hm-rail", // and its rail
  ".wv-panel", // any page on the Desk's own panels
].join(",");

/** How far outside a panel (px) the light still finds its edge. */
const REACH = 70;
/** At most this many panels lit at once (the one under the cursor and its near neighbours). */
const POOL = 3;

export function installEdgeGlow(root: HTMLElement): () => void {
  if (typeof window === "undefined" || !window.matchMedia("(hover:hover)").matches) return () => {};
  const pool = Array.from({ length: POOL }, () => {
    const el = document.createElement("div");
    el.className = "ink-glow";
    el.setAttribute("aria-hidden", "true");
    el.appendChild(document.createElement("i"));
    root.appendChild(el);
    return el;
  });
  let x = -1e4;
  let y = -1e4;
  let frame = 0;

  const hide = () => pool.forEach((el) => el.classList.remove("is-on"));

  const draw = () => {
    frame = 0;
    const room = root.querySelector<HTMLElement>(".desk__main:not([hidden])");
    const top = document.elementFromPoint(x, y);
    // Over a menu, a dialog or the nav, the panels underneath stay dark.
    if (!room || !top || top.closest(".wv-nav,.wv-drop,[role=dialog],dialog")) return hide();
    const lit: { el: HTMLElement; r: DOMRect }[] = [];
    for (const el of room.querySelectorAll<HTMLElement>(PANELS)) {
      const r = el.getBoundingClientRect();
      if (r.width < 40 || r.height < 30) continue;
      if (x < r.left - REACH || x > r.right + REACH || y < r.top - REACH || y > r.bottom + REACH) continue;
      lit.push({ el, r });
      if (lit.length === POOL) break;
    }
    pool.forEach((g, i) => {
      const hit = lit[i];
      if (!hit) return void g.classList.remove("is-on");
      const { el, r } = hit;
      const cs = getComputedStyle(el);
      g.style.width = `${r.width}px`;
      g.style.height = `${r.height}px`;
      g.style.transform = `translate(${r.left}px,${r.top}px)`;
      g.style.borderRadius = cs.borderRadius;
      g.style.setProperty("--lx", `${x - r.left}px`);
      g.style.setProperty("--ly", `${y - r.top}px`);
      g.style.setProperty("--ink-c", cs.getPropertyValue("--rc").trim() || "#e8c480");
      g.classList.add("is-on");
    });
  };

  const move = (e: PointerEvent) => {
    if (e.pointerType === "touch") return;
    x = e.clientX;
    y = e.clientY;
    if (!frame) frame = requestAnimationFrame(draw);
  };
  const leave = () => {
    x = y = -1e4;
    hide();
  };
  // A scroll moves the panels out from under the light: drop it until the cursor moves again.
  const scroll = () => hide();

  window.addEventListener("pointermove", move, { passive: true });
  document.documentElement.addEventListener("pointerleave", leave);
  window.addEventListener("scroll", scroll, { passive: true, capture: true });
  return () => {
    window.removeEventListener("pointermove", move);
    document.documentElement.removeEventListener("pointerleave", leave);
    window.removeEventListener("scroll", scroll, { capture: true });
    if (frame) cancelAnimationFrame(frame);
    pool.forEach((el) => el.remove());
  };
}
