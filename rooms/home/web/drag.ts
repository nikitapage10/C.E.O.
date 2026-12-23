import type { PointerEvent as ReactPointerEvent } from "react";

/**
 * Picking something up on Home: a to-do, an event, a panel. A copy follows the pointer, whatever is under it that
 * matches `over` lights up, and `drop` gets it. Below six pixels it is still a tap. A finger that starts by moving is
 * scrolling, so on touch only things marked for it (`touch`) can be picked up.
 */
export interface DragTo {
  over: string;
  touch?: boolean;
  /** Called as it moves on to another target, or off every one. */
  enter?: (el: HTMLElement | null) => void;
  drop: (el: HTMLElement | null, at: { x: number; y: number; top: number }) => void;
}

export function pickUp(e: ReactPointerEvent<HTMLElement>, el: HTMLElement, o: DragTo) {
  if (e.button || (e.pointerType === "touch" && !o.touch)) return;
  const home = el.closest<HTMLElement>(".hm");
  if (!home) return;
  const x0 = e.clientX, y0 = e.clientY, r = el.getBoundingClientRect();
  let ghost: HTMLElement | null = null, over: HTMLElement | null = null;
  const move = (m: PointerEvent) => {
    if (!ghost) {
      if (Math.hypot(m.clientX - x0, m.clientY - y0) < 6) return;
      ghost = el.cloneNode(true) as HTMLElement;
      ghost.classList.add("gh");
      ghost.style.cssText += `;left:0;top:0;right:auto;bottom:auto;width:${r.width}px;height:${r.height}px;animation:none`;
      home.append(ghost);
      el.classList.add("hole");
    }
    m.preventDefault();
    ghost.style.transform = `translate(${r.left + m.clientX - x0}px,${r.top + m.clientY - y0}px)`;
    const at = document.elementsFromPoint(m.clientX, m.clientY).find((q): q is HTMLElement => q instanceof HTMLElement && q !== el && !ghost!.contains(q) && q.matches(o.over)) ?? null;
    if (at !== over) {
      over?.classList.remove("ov");
      at?.classList.add("ov");
      over = at;
      o.enter?.(at);
    }
    const scroller = home.closest<HTMLElement>(".desk");
    if (scroller && m.clientY > window.innerHeight - 60) scroller.scrollBy(0, 12);
    else if (scroller && m.clientY < 90) scroller.scrollBy(0, -12);
  };
  const end = (u: PointerEvent) => {
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", end);
    window.removeEventListener("pointercancel", end);
    if (!ghost) return;
    ghost.remove();
    el.classList.remove("hole");
    over?.classList.remove("ov");
    // The click that ends a drag isn't a tap on what it was let go over.
    const eat = (c: Event) => {
      c.stopPropagation();
      c.preventDefault();
    };
    window.addEventListener("click", eat, { capture: true, once: true });
    window.setTimeout(() => window.removeEventListener("click", eat, true), 0);
    if (u.type === "pointerup") o.drop(over, { x: u.clientX, y: u.clientY, top: r.top + u.clientY - y0 });
  };
  window.addEventListener("pointermove", move, { passive: false });
  window.addEventListener("pointerup", end);
  window.addEventListener("pointercancel", end);
}

/** The hour a thing let go of at `top` starts at, to the quarter: the column says its first and last hour (`data-a`, `data-b`). */
export function hourAt(col: HTMLElement, top: number, len: number): number {
  const r = col.getBoundingClientRect(), a = Number(col.dataset.a), b = Number(col.dataset.b);
  return Math.max(a, Math.min(b - len, Math.round((a + ((top - r.top) / r.height) * (b - a)) * 4) / 4));
}
