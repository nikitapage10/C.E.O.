/**
 * Two fingers on the house move its camera, never the whole page. A canvas can refuse the browser's pinch for touches that
 * start on it, but a finger that lands on a button or a label over the house still zoomed the page, and then the canvas
 * refused the pinch back out: Nikita's iPhone sat at a huge zoom with the buttons off the screen (2026-12-23). So the
 * house's whole box refuses it, scrolling still works, and a page that is zoomed anyway can always be pinched back.
 */
export function holdPageZoom(box: HTMLElement, canvas: HTMLElement): () => void {
  const view = typeof window === "undefined" ? null : window.visualViewport;
  const zoomed = () => (view?.scale ?? 1) > 1.02;
  const was = box.style.touchAction;
  const set = () => {
    box.style.touchAction = zoomed() ? "auto" : "pan-x pan-y";
    canvas.style.touchAction = zoomed() ? "auto" : "none";
  };
  const stop = (e: Event) => {
    if (zoomed() || !e.cancelable) return;
    if ("touches" in e && (e as TouchEvent).touches.length < 2) return;
    e.preventDefault();
  };
  set();
  view?.addEventListener("resize", set);
  // Safari's own pinch events, and two moving fingers anywhere in the box.
  const kinds = ["gesturestart", "gesturechange", "touchmove"] as const;
  for (const k of kinds) box.addEventListener(k, stop, { passive: false });
  return () => {
    view?.removeEventListener("resize", set);
    for (const k of kinds) box.removeEventListener(k, stop);
    box.style.touchAction = was;
  };
}
