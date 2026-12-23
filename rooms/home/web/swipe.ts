import type { PointerEvent as ReactPointerEvent } from "react";

/**
 * A finger drawn sideways across a to-do on a phone: to the right it is done, to the left it waits until tomorrow.
 * The row follows the finger, the word for what will happen shows behind it, and past `FAR` it turns bright: let go
 * there and it happens. Up and down stays a scroll (`touch-action: pan-y` on the row, phone.css). The class names on
 * the row's holder: `hm-sw` while it moves, `hm-left` for that side, `hm-far` past the point.
 */
export const FAR = 120;
/** A pull gets heavier past the point, so the row never leaves the finger behind. */
export const pull = (dx: number): number => {
  const d = Math.abs(dx);
  return Math.sign(dx) * (d <= FAR ? d : FAR + (d - FAR) * 0.35);
};

export function swipe(e: ReactPointerEvent<HTMLElement>, o: { right: () => void; left: () => void }) {
  if (e.pointerType !== "touch" || !e.isPrimary) return;
  const row = e.currentTarget, holder = row.parentElement!, x0 = e.clientX, y0 = e.clientY, id = e.pointerId;
  let going = false, dx = 0;
  const move = (m: PointerEvent) => {
    if (m.pointerId !== id) return;
    dx = m.clientX - x0;
    if (!going) {
      const dy = Math.abs(m.clientY - y0);
      if (dy > 10) return stop();
      // A slanted scroll is not a swipe.
      if (Math.abs(dx) < 14 || Math.abs(dx) < dy * 2) return;
      going = true;
      holder.classList.add("hm-sw");
    }
    row.style.transform = `translateX(${pull(dx)}px)`;
    holder.classList.toggle("hm-left", dx < 0);
    holder.classList.toggle("hm-far", Math.abs(dx) >= FAR);
  };
  const stop = () => {
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", end);
    window.removeEventListener("pointercancel", end);
  };
  const end = (u: PointerEvent) => {
    if (u.pointerId !== id) return;
    stop();
    if (!going) return;
    // The tap that a browser may add at the end of it opens nothing.
    const eat = (c: Event) => {
      c.stopPropagation();
      c.preventDefault();
    };
    window.addEventListener("click", eat, { capture: true, once: true });
    window.setTimeout(() => window.removeEventListener("click", eat, true), 60);
    holder.classList.remove("hm-sw", "hm-left", "hm-far");
    row.style.transform = "";
    if (u.type === "pointerup" && Math.abs(dx) >= FAR) (dx > 0 ? o.right : o.left)();
  };
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", end);
  window.addEventListener("pointercancel", end);
}
