import { useSyncExternalStore } from "react";
import "./lite.css";

/**
 * The light version of the Desk (Nikita, 2026-12-23: "if it's struggling on any page, it should have a lighter version
 * that kind of like, removes some of the heavy animations that focus mostly on functionality"). Everything still works;
 * what goes is the moving and the see-through: scenes hold still until something changes, and draw at the window's own
 * size instead of a Retina screen's four times as many pixels; CSS animations, blurs and drifting haze stop.
 *
 * It leans on what every page already has for people who ask their computer for less motion. While the light version is
 * on, `prefers-reduced-motion` reads true to the pages' scripts (`matchMedia`) and to their stylesheets, so a new page
 * that honours reduced motion has a light version for free, and nothing else needs to know about it. A scene that also
 * wants a smaller canvas asks `sceneDpr` or `canvasDpr` (phone.ts).
 *
 * When it is on: chosen on this device (Boiler Room > Controls > Settings), else by itself on an Intel Mac, whose
 * graphics can't fill a Retina screen with these scenes, or once a page has really struggled there (`struggle`).
 * **Never by itself on Windows:** the main desktop always gets the whole show.
 */

export type LiteChoice = "auto" | "on" | "off";

const CHOICE = "ceo.lite";
const SLOW = "ceo.lite.slow";
/** Frames averaging longer than this (under 25 a second) for `STRUGGLE_MS` are a page that can't keep up. */
export const STRUGGLE_FRAME_MS = 40;
export const STRUGGLE_MS = 4000;
/** A new page may stutter while it loads: nothing is counted this long after it opens. */
const SETTLE_MS = 4000;

let on = false;
let choice: LiteChoice = "auto";
const listeners = new Set<() => void>();

const read = (k: string): string | null => {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
};
const write = (k: string, v: string | null) => {
  try {
    if (v === null) localStorage.removeItem(k);
    else localStorage.setItem(k, v);
  } catch {
    /* private window: it holds for this page view */
  }
};

/** Whether the light version is on right now. */
export const isLite = (): boolean => on;
export const liteChoice = (): LiteChoice => choice;

const subscribe = (f: () => void) => {
  listeners.add(f);
  return () => void listeners.delete(f);
};
export const useLite = (): boolean => useSyncExternalStore(subscribe, isLite, () => false);
export const useLiteChoice = (): LiteChoice => useSyncExternalStore(subscribe, liteChoice, () => "auto" as const);

/** What this machine is, from the browser: only what the decision needs. */
export interface Machine {
  platform: string;
  /** Compressed-texture formats Apple's own chips have and an Intel Mac's graphics doesn't (Safari hides the chip's name). */
  appleTextures: boolean;
}

/** Whether the light version may ever come on by itself here: on a Mac, an iPhone or an iPad, and nowhere else. */
export const mayAuto = (platform: string): boolean => /^(mac|iphone|ipad|ipod)/i.test(platform);
/** A Mac with an Intel processor: right from the first page. */
export const intelMac = (m: Machine): boolean => /^mac/i.test(m.platform) && !m.appleTextures;

/** Whether it is on, from the choice made here, the machine, and whether a page has struggled on it before. */
export function decide(c: LiteChoice, platform: string, intel: () => boolean, struggled: boolean): boolean {
  if (c !== "auto") return c === "on";
  return mayAuto(platform) && (struggled || intel());
}

/**
 * Watches frame times for a page that can't keep up. `frame(now)` every frame; true once, when frames have averaged over
 * `STRUGGLE_FRAME_MS` for `STRUGGLE_MS` on end. `reset(now)` when a page opens or the tab comes back.
 */
export function struggle(): { frame(now: number): boolean; reset(now: number): void } {
  let from = 0, last = 0, avg = 0, slow = 0;
  return {
    reset(now) {
      from = now + SETTLE_MS;
      last = avg = slow = 0;
    },
    frame(now) {
      if (now < from) return false;
      const dt = last ? now - last : 0;
      last = now;
      // One long stop is a page loading something, not a page that is slow.
      if (!(dt > 0) || dt > 1500) {
        avg = slow = 0;
        return false;
      }
      avg = avg ? avg * 0.9 + dt * 0.1 : dt;
      slow = avg > STRUGGLE_FRAME_MS ? slow + dt : 0;
      if (slow < STRUGGLE_MS) return false;
      avg = slow = 0;
      return true;
    },
  };
}

/* ── reduced motion, as the pages see it ── */

const REDUCE = /\(\s*prefers-reduced-motion\s*(?::\s*reduce\s*)?\)/gi;
const MOVES = /\(\s*prefers-reduced-motion\s*:\s*no-preference\s*\)/gi;
/** A media query as it reads while the light version is on: less motion is asked for. */
export const stillQuery = (q: string): string => q.replace(MOVES, "(max-width: 0px)").replace(REDUCE, "(min-width: 0px)");

let realMedia: typeof window.matchMedia | null = null;

/** Whether the person's own computer asks for less motion, whatever the light version says. */
export const asksStill = (): boolean => (realMedia ?? window.matchMedia.bind(window))("(prefers-reduced-motion: reduce)").matches;

function patchMedia() {
  if (realMedia || typeof window.matchMedia !== "function") return;
  const real = (realMedia = window.matchMedia.bind(window));
  window.matchMedia = (q: string) => {
    if (!/prefers-reduced-motion/i.test(q)) return real(q);
    const plain = real(q), still = real(stillQuery(q));
    const heard = new Map<unknown, () => void>();
    const target = {
      media: q,
      onchange: null,
      get matches() {
        return on ? still.matches : plain.matches;
      },
      addEventListener(_: string, f: ((e: Event) => void) | { handleEvent(e: Event): void }) {
        if (!f || heard.has(f)) return;
        const tell = () => (typeof f === "function" ? f : f.handleEvent.bind(f)).call(target as unknown as EventTarget, Object.assign(new Event("change"), { matches: target.matches, media: q }));
        plain.addEventListener?.("change", tell);
        listeners.add(tell);
        heard.set(f, () => {
          plain.removeEventListener?.("change", tell);
          listeners.delete(tell);
        });
      },
      removeEventListener(_: string, f: unknown) {
        heard.get(f)?.();
        heard.delete(f);
      },
      addListener: (f: (e: Event) => void) => target.addEventListener("change", f),
      removeListener: (f: unknown) => target.removeEventListener("change", f),
      dispatchEvent: () => true,
    };
    return target as unknown as MediaQueryList;
  };
}

// Each stylesheet rule's own words, so switching the light version off puts them back.
const words = new WeakMap<CSSMediaRule, string>();

function restyle(rules: CSSRuleList) {
  for (const r of Array.from(rules)) {
    if (!("cssRules" in r)) continue;
    if (r instanceof CSSMediaRule) {
      const own = words.get(r) ?? r.media.mediaText;
      if (/prefers-reduced-motion/i.test(own)) {
        words.set(r, own);
        const want = on ? stillQuery(own) : own;
        if (r.media.mediaText !== want) r.media.mediaText = want;
      }
    }
    restyle((r as CSSGroupingRule).cssRules);
  }
}

function sheets() {
  for (const s of Array.from(document.styleSheets)) {
    try {
      restyle(s.cssRules);
    } catch {
      /* another site's stylesheet, or one still loading: its load brings us back */
    }
  }
}

let watching = false;
/** A room's stylesheet arrives with the room: give it the same treatment as it lands. */
function watchSheets() {
  if (watching) return;
  watching = true;
  new MutationObserver((all) => {
    if (!on) return;
    for (const m of all)
      for (const n of Array.from(m.addedNodes)) {
        if (n instanceof HTMLStyleElement) sheets();
        else if (n instanceof HTMLLinkElement && n.rel === "stylesheet") n.addEventListener("load", sheets, { once: true });
      }
  }).observe(document.head, { childList: true });
}

function set(next: boolean) {
  if (next === on) return;
  on = next;
  document.documentElement.toggleAttribute("data-lite", on);
  if (on) watchSheets();
  sheets();
  for (const f of [...listeners]) f();
}

/* ── a scene's own pace ── */

/** Between frames in the light version: something being used, the pointer only passing over, a scene in the middle of something, at rest. */
export const LITE_STEP = { used: 32, over: 80, busy: 110, rest: 250 } as const;
const USED_MS = 2500, OVER_MS = 600;
let used = -Infinity, over = -Infinity;

/** The pace from how long ago the page was used and pointed at. */
export const paceOf = (sinceUsed: number, sinceOver: number, busy: boolean): number =>
  sinceUsed < USED_MS ? LITE_STEP.used : sinceOver < OVER_MS ? LITE_STEP.over : busy ? LITE_STEP.busy : LITE_STEP.rest;

/**
 * The least time a scene leaves between two frames: 0 as usual, and in the light version a few frames a second while
 * nothing is being used, so the machine is free for the page itself. `busy`: something is happening in the scene that
 * the visitor follows, such as a member of the Senate speaking.
 */
export function liteStep(busy = false): number {
  if (!on) return 0;
  const t = performance.now();
  return paceOf(t - used, t - over, busy);
}

function watchHands() {
  const o = { capture: true, passive: true } as const;
  const hit = () => void (used = performance.now());
  for (const e of ["pointerdown", "wheel", "keydown", "touchmove", "popstate"]) window.addEventListener(e, hit, o);
  window.addEventListener("pointermove", (e) => (e.buttons ? hit() : void (over = performance.now())), o);
}

/* ── deciding ── */

function appleTextures(): boolean {
  try {
    const gl = document.createElement("canvas").getContext("webgl");
    if (!gl) return false;
    const has = !!gl.getExtension("WEBGL_compressed_texture_astc") || !!gl.getExtension("WEBGL_compressed_texture_etc");
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return has;
  } catch {
    return true;
  }
}

const platform = () => navigator.platform || "";
const now = () => decide(choice, platform(), () => intelMac({ platform: platform(), appleTextures: appleTextures() }), read(SLOW) === "1");

/** This device's choice, kept here only. "auto" also forgets that a page struggled. */
export function setLiteChoice(c: LiteChoice) {
  choice = c;
  write(CHOICE, c === "auto" ? null : c);
  if (c === "auto") write(SLOW, null);
  const next = now();
  if (next === on) for (const f of [...listeners]) f();
  else set(next);
}

/** Once, before anything draws (main.tsx). `?lite=on|off|auto` in the address makes the choice, for a page too slow to use. */
export function installLite() {
  if (typeof window === "undefined" || realMedia) return;
  const asked = new URLSearchParams(window.location.search).get("lite");
  if (asked === "on" || asked === "off" || asked === "auto") write(CHOICE, asked === "auto" ? null : asked);
  const kept = read(CHOICE);
  choice = kept === "on" || kept === "off" ? kept : "auto";
  patchMedia();
  watchHands();
  set(now());
  if (!mayAuto(platform())) return;
  // Watch for a page that struggles, only while the light version could still help.
  const s = struggle();
  let path = window.location.pathname;
  s.reset(performance.now());
  document.addEventListener("visibilitychange", () => s.reset(performance.now()));
  const tick = (t: number) => {
    if (on || choice !== "auto") return void window.setTimeout(() => requestAnimationFrame(tick), 2000);
    if (window.location.pathname !== path) {
      path = window.location.pathname;
      s.reset(t);
    }
    if (s.frame(t)) {
      write(SLOW, "1");
      set(true);
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}
