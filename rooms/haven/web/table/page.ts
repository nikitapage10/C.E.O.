import "./page.css";
import { ISLAND_IN } from "../islandSize.ts";
import { keepFit, mirrored, onIsland, plainFit, readFit, screenToIsland, sound, turned, type Fit, type Spot } from "./fit.ts";
import { sceneOf, TABLE_SCENES, type TableScene } from "./scenes.ts";
import { Table } from "./table.ts";

/**
 * The island, full screen (#1367): `/island/koi` and the rest, one link a scene, for whatever is plugged into the
 * projector. No sign-in, no Desk, no words on the picture: the page is the picture. `/island` alone is the last one
 * shown. Moving a mouse (or a tap) brings up its few buttons for a moment; Fit drags the corners onto the real island.
 *
 * Keys: left and right for the next scene, F for the fit, Enter for full screen.
 */

const ASPECT = ISLAND_IN.long / ISLAND_IN.deep, INCH = 1 / ISLAND_IN.deep;
const LAST = "ceo:island-scene";
/** What share of the screen's own pixels to draw: down a rung while frames run slow. */
const RUNGS = [1, 0.8, 0.62, 0.5];
const CORNERS = ["Near left", "Near right", "Far right", "Far left"];

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...kids: (Node | string)[]) => {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...kids);
  return e;
};

const last = () => {
  try {
    return localStorage.getItem(LAST);
  } catch {
    return null;
  }
};

export function openIsland(root: HTMLElement) {
  const still = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
  const canvas = el("canvas", { className: "tb-gl" });
  canvas.setAttribute("role", "img");
  root.append(canvas);
  let table: Table;
  try {
    table = new Table(canvas, { aspect: ASPECT, inch: INCH, still });
  } catch {
    root.append(el("p", { className: "tb-none", textContent: "This browser can't draw the island's scenes." }));
    return;
  }

  /* ── the scene, and its link ── */
  let scene: TableScene = sceneOf(location.pathname.split("/")[2]) ?? sceneOf(last()) ?? TABLE_SCENES[0]!;
  const name = el("output", { className: "tb-name" });
  const show = (s: TableScene) => {
    scene = s;
    table.show(s);
    history.replaceState(null, "", `/island/${s.key}`);
    document.title = s.name;
    name.textContent = s.name;
    canvas.setAttribute("aria-label", `${s.name}. ${s.says}.`);
    try {
      localStorage.setItem(LAST, s.key);
    } catch {
      // Private browsing: the link still says which.
    }
    wake();
  };
  const step = (by: number) => show(TABLE_SCENES[(TABLE_SCENES.indexOf(scene) + by + TABLE_SCENES.length) % TABLE_SCENES.length]!);

  /* ── the fit ── */
  let kept = readFit(), fit: Fit = kept ?? plainFit(ASPECT, innerWidth, innerHeight), map = screenToIsland(fit), fitting = false;
  const lay = (f: Fit, keep = true) => {
    if (!sound(f)) return;
    fit = f;
    map = screenToIsland(f);
    table.fit = map;
    if (keep) keepFit((kept = f));
    handles.forEach((h, i) => {
      h.style.left = `${f[i]![0] * 100}%`;
      h.style.top = `${f[i]![1] * 100}%`;
      // Inside its corner, so the number is on the screen when the corner is at its edge.
      const far = f[(i + 2) % 4]!;
      h.style.translate = `${Math.sign(far[0] - f[i]![0]) * 36}px ${Math.sign(far[1] - f[i]![1]) * 36}px`;
    });
    wake();
  };
  const move = (i: number, to: Spot) => lay(fit.map((p, k) => (k === i ? [Math.max(-0.4, Math.min(1.4, to[0])), Math.max(-0.4, Math.min(1.4, to[1]))] : p)) as unknown as Fit);
  const handles = CORNERS.map((label, i) => {
    const h = el("button", { type: "button", className: "tb-corner", textContent: String(i + 1) });
    h.setAttribute("aria-label", `${label} corner: drag it, or use the arrow keys`);
    let grip: Spot = [0, 0];
    h.addEventListener("pointerdown", (e) => {
      grip = [fit[i]![0] - e.clientX / innerWidth, fit[i]![1] - e.clientY / innerHeight];
      h.setPointerCapture(e.pointerId);
      h.focus();
    });
    h.addEventListener("pointermove", (e) => h.hasPointerCapture(e.pointerId) && move(i, [grip[0] + e.clientX / innerWidth, grip[1] + e.clientY / innerHeight]));
    h.addEventListener("keydown", (e) => {
      const by = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key], k = e.shiftKey ? 10 : 1;
      if (!by) return;
      e.preventDefault();
      e.stopPropagation();
      move(i, [fit[i]![0] + (by[0]! * k) / innerWidth, fit[i]![1] + (by[1]! * k) / innerHeight]);
    });
    return h;
  });
  const setFitting = (on: boolean) => {
    fitting = on;
    table.card = on;
    root.dataset.fit = on ? "1" : "0";
    fitBtn.setAttribute("aria-pressed", String(on));
    wake();
  };

  /* ── its few buttons ── */
  const button = (label: string, does: () => void, className = "") => {
    const b = el("button", { type: "button", textContent: label, className });
    b.addEventListener("click", does);
    return b;
  };
  const arrow = (label: string, d: string, does: () => void) => {
    const b = button("", does, "tb-arrow");
    b.setAttribute("aria-label", label);
    b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
    return b;
  };
  const full = () => (document.fullscreenElement ? document.exitFullscreen() : root.requestFullscreen?.())?.catch(() => undefined);
  const fitBtn = button("Fit", () => setFitting(!fitting));
  const bar = el("div", { className: "tb-bar" },
    el("div", { className: "tb-pick" }, arrow("The scene before", "M15 5 8 12l7 7", () => step(-1)), name, arrow("The next scene", "m9 5 7 7-7 7", () => step(1))),
    fitBtn,
    button("Turn", () => lay(turned(fit)), "tb-onfit"),
    button("Mirror", () => lay(mirrored(fit)), "tb-onfit"),
    button("Start over", () => {
      keepFit((kept = null));
      lay(plainFit(ASPECT, innerWidth, innerHeight), false);
    }, "tb-onfit"),
  );
  if (document.fullscreenEnabled) bar.append(button("Full screen", () => void full(), "tb-offfit"));
  const say = el("p", { className: "tb-say", textContent: "Drag each number until the picture's corner sits on the island's. The side from 1 to 2 is the stools'. The circle should look round." });
  root.append(...handles, say, bar);

  let hush = 0;
  const stir = () => {
    root.dataset.awake = "1";
    clearTimeout(hush);
    hush = window.setTimeout(() => {
      if (!fitting && !bar.matches(":focus-within:has(:focus-visible)")) root.dataset.awake = "0";
    }, 3500);
  };
  for (const k of ["pointermove", "pointerdown", "focusin", "keydown"] as const) root.addEventListener(k, stir);
  window.addEventListener("keydown", (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === "ArrowRight") step(1);
    else if (e.key === "ArrowLeft") step(-1);
    else if (e.key === "f" || e.key === "F") setFitting(!fitting);
    else if (e.key === "Escape" && fitting) setFitting(false);
    else if (e.key === "Enter" && !(e.target instanceof HTMLButtonElement)) void full();
    else return;
    stir();
  });

  /* ── hands ── */
  const down = new Map<number, Spot>();
  const touch = (e: PointerEvent, force: number) => {
    const [u, v] = onIsland(map, e.clientX / innerWidth, e.clientY / innerHeight);
    if (u < 0 || u > 1 || v < 0 || v > 1) return;
    down.set(e.pointerId, [e.clientX, e.clientY]);
    table.touch(u * ASPECT, v, force);
    wake();
  };
  canvas.addEventListener("pointerdown", (e) => touch(e, 1));
  canvas.addEventListener("pointermove", (e) => {
    const was = down.get(e.pointerId);
    if (was && Math.hypot(e.clientX - was[0], e.clientY - was[1]) > 34) touch(e, 0.5);
  });
  for (const k of ["pointerup", "pointercancel"] as const) window.addEventListener(k, (e) => down.delete(e.pointerId));

  /* ── frames ── */
  let raf = 0, was = 0, rung = 0, slow = 0, frames = 0, minute = 0;
  const size = () => {
    const k = Math.min(2, devicePixelRatio || 1) * RUNGS[rung]!;
    // Never more than a 1080p projector's worth of pixels: the sharpest thing here is lit by one.
    const cap = Math.min(k, Math.sqrt((1920 * 1200) / Math.max(1, innerWidth * innerHeight)));
    canvas.width = Math.max(1, Math.round(innerWidth * cap));
    canvas.height = Math.max(1, Math.round(innerHeight * cap));
  };
  const loop = (now: number) => {
    raf = 0;
    if (document.hidden) return;
    const ms = now - was, dt = Math.min(0.05, ms / 1000);
    was = now;
    table.frame(dt);
    if (still && !table.busy && !fitting) return;
    // Two seconds of slow frames, not one stutter.
    if (ms < 250) {
      frames++;
      slow += ms;
      if (slow > 2000) {
        if (slow / frames > 24 && rung < RUNGS.length - 1) {
          rung++;
          size();
        }
        slow = frames = 0;
      }
    }
    raf = requestAnimationFrame(loop);
  };
  function wake() {
    if (raf) return;
    was = performance.now();
    raf = requestAnimationFrame(loop);
  }
  window.addEventListener("resize", () => {
    size();
    if (!kept) lay(plainFit(ASPECT, innerWidth, innerHeight), false);
    wake();
  });
  // A still clock keeps time a minute at a time.
  if (still) minute = window.setInterval(() => scene.key === "clock" && wake(), 20_000);
  // The screen stays on while a scene is up, where the browser can hold it.
  const hold = () => void navigator.wakeLock?.request("screen").catch(() => undefined);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) return;
    hold();
    wake();
  });
  canvas.addEventListener("webglcontextlost", (e) => {
    e.preventDefault();
    clearInterval(minute);
  });
  // The graphics card comes back after a sleep with nothing on it: start clean on the same link.
  canvas.addEventListener("webglcontextrestored", () => location.reload());

  size();
  lay(fit, false);
  show(scene);
  hold();
}
