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

/** The click a browser adds at the end of a drag opens nothing. */
function eatClick() {
  const eat = (c: Event) => {
    c.stopPropagation();
    c.preventDefault();
  };
  window.addEventListener("click", eat, { capture: true, once: true });
  window.setTimeout(() => window.removeEventListener("click", eat, true), 60);
}
/** Follows one pointer until it is let go; `move` says whether it counts as a drag yet. */
function follow(e: ReactPointerEvent<HTMLElement>, move: (m: PointerEvent) => boolean, end: (dragged: boolean) => void) {
  let going = false;
  const id = e.pointerId;
  const on = (m: PointerEvent) => {
    if (m.pointerId === id) going = move(m) || going;
  };
  const off = (u: PointerEvent) => {
    if (u.pointerId !== id) return;
    window.removeEventListener("pointermove", on);
    window.removeEventListener("pointerup", off);
    window.removeEventListener("pointercancel", off);
    if (going) eatClick();
    end(going && u.type === "pointerup");
  };
  window.addEventListener("pointermove", on);
  window.addEventListener("pointerup", off);
  window.addEventListener("pointercancel", off);
}
const quarter = (col: HTMLElement, y: number) => {
  const r = col.getBoundingClientRect(), a = Number(col.dataset.a), b = Number(col.dataset.b);
  return Math.max(a, Math.min(b, Math.round((a + ((y - r.top) / r.height) * (b - a)) * 4) / 4));
};

/** The foot of an event pulled down or up: it ends there, a quarter of an hour at least after it starts. */
export function stretch(e: ReactPointerEvent<HTMLElement>, col: HTMLElement, from: number, done: (end: number) => void) {
  if (e.button || e.pointerType === "touch") return;
  e.stopPropagation();
  const box = e.currentTarget.parentElement!, was = box.style.height, y0 = e.clientY, top = box.getBoundingClientRect().top;
  let end = from;
  follow(
    e,
    (m) => {
      if (Math.abs(m.clientY - y0) < 4) return false;
      end = Math.max(from + 0.25, quarter(col, m.clientY));
      box.style.height = `${Math.max(12, m.clientY - top)}px`;
      return true;
    },
    (ok) => {
      box.style.height = was;
      if (ok && end > from) done(end);
    },
  );
}

/** Drawn down an empty stretch of a day with a mouse: from where it was pressed to where it was let go. */
export function draw(e: ReactPointerEvent<HTMLElement>, done: (a: number, b: number) => void) {
  const col = e.currentTarget;
  if (e.button || e.pointerType === "touch" || e.target !== col) return;
  const from = quarter(col, e.clientY), y0 = e.clientY, r = col.getBoundingClientRect();
  let mark: HTMLElement | null = null, a = from, b = from;
  follow(
    e,
    (m) => {
      if (!mark && Math.abs(m.clientY - y0) < 6) return false;
      if (!mark) {
        mark = document.createElement("div");
        mark.className = "hm-new";
        col.append(mark);
      }
      const to = quarter(col, m.clientY), px = r.height / (Number(col.dataset.b) - Number(col.dataset.a));
      [a, b] = to < from ? [to, from] : [from, to];
      mark.style.top = `${(a - Number(col.dataset.a)) * px}px`;
      mark.style.height = `${Math.max(4, (b - a) * px)}px`;
      return true;
    },
    (ok) => {
      mark?.remove();
      if (ok && b - a >= 0.25) done(a, b);
    },
  );
}
/** The half hour a tap in a day's column fell in. */
export const halfAt = (col: HTMLElement, y: number): number => Math.min(23, Math.floor(quarter(col, y) * 2) / 2);

/** A finger drawn sideways across the days: on to the next, or back. Up and down stays a scroll. */
export function across(e: ReactPointerEvent<HTMLElement>, go: (n: 1 | -1) => void) {
  if (e.pointerType !== "touch" || !e.isPrimary) return;
  const x0 = e.clientX, y0 = e.clientY;
  let dx = 0, off = false;
  follow(
    e,
    (m) => {
      dx = m.clientX - x0;
      const dy = Math.abs(m.clientY - y0);
      if (Math.abs(dx) < 14 && dy > 10) off = true;
      return !off && Math.abs(dx) > 14 && Math.abs(dx) > dy * 1.5;
    },
    (ok) => ok && !off && Math.abs(dx) > 56 && go(dx < 0 ? 1 : -1),
  );
}
