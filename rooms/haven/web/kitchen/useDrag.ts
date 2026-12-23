import { useEffect, useRef, type RefObject } from "react";
import type { Course } from "../meals.ts";
import { isStill } from "./Plate.tsx";

/**
 * Picking plates up: one gesture for the rack and the table. A plate pulled up out of the rack, or off a day, follows
 * the finger with a little lag and tilt, and lands where it's let go. Sideways on the rack scrolls it instead. On a
 * touch screen a plate on the table lifts after a short hold, so the page still scrolls.
 *
 * What it reads off the page: `.ri[data-d]` (a dish in the rack), `.slot[data-i][data-m]` (a place; `data-d` when a
 * dish on it can be picked up, `.shut` when the day is over).
 */

export interface PlaceAt {
  i: number;
  course: Course;
}

interface Grip {
  id: number;
  el: HTMLElement;
  d?: string;
  from?: PlaceAt;
  rack: boolean;
  touch: boolean;
  x: number;
  y: number;
  sx: number;
  sy: number;
  vx: number;
  scroll: number;
  on?: boolean;
  slide?: boolean;
  hold?: number;
  raf?: number;
  over?: HTMLElement | null;
  w: number;
  gx: number;
  gy: number;
  px: number;
  scale: number;
  tilt: number;
}

const placeOf = (el: HTMLElement): PlaceAt => ({ i: Number(el.dataset.i), course: el.dataset.m === "lun" ? "lunch" : "dinner" });

export function useDrag(root: RefObject<HTMLElement | null>, drop: (meal: string, to: PlaceAt | null, from: PlaceAt | undefined) => void): void {
  const land = useRef(drop);
  useEffect(() => {
    land.current = drop;
  }, [drop]);
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const rack = () => el.querySelector<HTMLElement>(".rack");
    const still = isStill();
    let P: Grip | null = null;
    let ghost: HTMLElement | null = null;
    let moved = false;
    // On the phone's list a whole day is the target: letting go beside a plate still means that day.
    const rowSlot = (e: Element) => e.closest("[data-row]")?.querySelector<HTMLElement>(P?.from?.course === "lunch" ? ".slot.lun" : ".slot.din") ?? null;
    const hit = (x: number, y: number) => document.elementsFromPoint(x, y).map((e) => e.closest<HTMLElement>(".slot") ?? rowSlot(e)).find((e) => e && el.contains(e) && !e.classList.contains("shut")) ?? null;

    const float = () => {
      if (!ghost || !P) return;
      const p = P;
      p.gx += (p.x - p.gx) * (still ? 1 : 0.32);
      p.gy += (p.y - (p.touch ? 46 : 0) - p.gy) * (still ? 1 : 0.32);
      p.scale += (1.06 - p.scale) * 0.2;
      p.tilt += (Math.max(-16, Math.min(16, (p.x - p.px) * 1.1)) - p.tilt) * 0.2;
      p.px += (p.x - p.px) * 0.4;
      ghost.style.transform = `translate(${p.gx - p.w / 2}px,${p.gy - p.w / 2}px) rotate(${p.tilt}deg) scale(${p.scale})`;
      // Near the top or bottom of a list that scrolls, it scrolls along.
      if (p.touch && el.scrollHeight > el.clientHeight + 4) {
        const b = el.getBoundingClientRect();
        el.scrollTop += p.y < b.top + 80 ? -7 : p.y > b.bottom - 80 ? 7 : 0;
      }
      const o = hit(p.x, p.y - (p.touch ? 30 : 0));
      if (o !== p.over) {
        p.over?.classList.remove("over");
        o?.classList.add("over");
        p.over = o;
      }
      p.raf = requestAnimationFrame(float);
    };
    const lift = (p: Grip) => {
      const src = p.el.querySelector<HTMLElement>(".pl") ?? p.el;
      const b = src.getBoundingClientRect();
      p.on = moved = true;
      p.w = p.rack ? (el.clientWidth > 860 ? 172 : 104) : Math.max(p.el.offsetWidth, 84);
      ghost = document.createElement("div");
      ghost.className = "kt-ghost";
      ghost.style.width = `${p.w}px`;
      ghost.append(src.cloneNode(true));
      (ghost.firstChild as HTMLElement).removeAttribute("style");
      el.append(ghost);
      Object.assign(p, { gx: b.left + b.width / 2, gy: b.top + b.height / 2, px: b.left + b.width / 2, scale: Math.min(1, b.height / p.w), tilt: 0 });
      p.el.classList.add("lift");
      el.classList.add("can");
      navigator.vibrate?.(8);
      p.raf = requestAnimationFrame(float);
    };
    const down = (e: PointerEvent) => {
      moved = false;
      const at = e.target as HTMLElement;
      if (e.button || P) return;
      const ri = at.closest<HTMLElement>(".ri");
      const sl = at.closest<HTMLElement>(".slot");
      const rk = at.closest<HTMLElement>(".rack");
      if (!ri && !sl && !rk) return;
      const p: Grip = { id: e.pointerId, el: (ri ?? sl ?? rk)!, rack: !!rk, touch: e.pointerType === "touch", x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, vx: 0, scroll: rack()?.scrollLeft ?? 0, w: 0, gx: 0, gy: 0, px: 0, scale: 1, tilt: 0 };
      P = p;
      if (ri) p.d = ri.dataset.d;
      else if (sl?.dataset.d) {
        p.d = sl.dataset.d;
        p.from = placeOf(sl);
        if (p.touch) p.hold = window.setTimeout(() => P === p && !p.on && lift(p), 260);
      }
    };
    const move = (e: PointerEvent) => {
      const p = P;
      if (!p || e.pointerId !== p.id) return;
      const dx = e.clientX - p.sx;
      const dy = e.clientY - p.sy;
      p.vx = e.clientX - p.x;
      p.x = e.clientX;
      p.y = e.clientY;
      if (p.on) return;
      if (p.slide && p.d && dy < -36) {
        p.slide = false;
        return lift(p);
      }
      if (p.slide) {
        const r = rack();
        if (r) r.scrollLeft = p.scroll - dx;
        return;
      }
      if (Math.hypot(dx, dy) < 7) return;
      if (p.rack) {
        if (p.d && dy < -7 && Math.abs(dy) > Math.abs(dx) * (p.touch ? 0.8 : 0.45)) lift(p);
        else if (!p.touch) p.slide = moved = true;
      } else if (p.d) {
        if (!p.touch) return lift(p);
        window.clearTimeout(p.hold);
        P = null;
      }
    };
    const end = (e: PointerEvent) => {
      const p = P;
      if (!p || e.pointerId !== p.id) return;
      window.clearTimeout(p.hold);
      P = null;
      if (p.raf) cancelAnimationFrame(p.raf);
      if (p.slide) {
        let v = -p.vx * 1.4;
        const go = () => {
          const r = rack();
          if (!r || P) return;
          r.scrollLeft += v;
          v *= 0.94;
          if (Math.abs(v) > 0.6) requestAnimationFrame(go);
        };
        return go();
      }
      if (!p.on) return;
      el.classList.remove("can");
      p.el.classList.remove("lift");
      p.over?.classList.remove("over");
      const g = ghost!;
      ghost = null;
      if (p.over && e.type !== "pointercancel") {
        g.remove();
        return land.current(p.d!, placeOf(p.over), p.from);
      }
      if (p.from && e.type !== "pointercancel") land.current(p.d!, null, p.from);
      g.style.transition = "transform .42s cubic-bezier(.16,1,.3,1),opacity .3s";
      g.style.transform += " translateY(90px) scale(.6)";
      g.style.opacity = "0";
      window.setTimeout(() => g.remove(), 420);
    };
    // A finger that's holding a plate mustn't scroll the page, and a drag mustn't end as a tap.
    const hold = (e: TouchEvent) => void (P?.on && e.preventDefault());
    const tap = (e: MouseEvent) => {
      if (!moved) return;
      e.stopPropagation();
      e.preventDefault();
      moved = false;
    };
    el.addEventListener("pointerdown", down);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
    el.addEventListener("touchmove", hold, { passive: false });
    el.addEventListener("click", tap, true);
    return () => {
      el.removeEventListener("pointerdown", down);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
      el.removeEventListener("touchmove", hold);
      el.removeEventListener("click", tap, true);
      if (P?.raf) cancelAnimationFrame(P.raf);
      window.clearTimeout(P?.hold);
      ghost?.remove();
    };
  }, [root]);
}
