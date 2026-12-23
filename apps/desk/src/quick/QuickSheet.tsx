import { Component, lazy, Suspense, useCallback, useEffect, useRef, type ComponentType, type MouseEvent, type ReactNode, type TouchEvent } from "react";
import { ensureSignedIn, useDeskAuth } from "@ceo/engine/web/signin.ts";
import { navigateTo, usePathname } from "../../../world/src/route.ts";
import { closeQuick, moved, useQuick, type QuickId } from "./quick.ts";
import "./quick.css";

/**
 * The sheet a quick view opens in (quick.ts), drawn by the phone's frame. Its head drags down to shut it; Escape, the
 * scrim, the X and a swipe back do too. Each view is its room's own file, loaded when first opened.
 */

interface View {
  title: string;
  /** The full page behind it. */
  full: { label: string; path: string };
  /** The room whose rules its parts wear. */
  room: string;
  /** Keeps its own height, for a view that lays out its whole box. */
  tall?: boolean;
  load: () => Promise<{ default: ComponentType }>;
}

const VIEWS: Record<QuickId, View> = {
  packages: { title: "Packages", full: { label: "Package room", path: "/haven/packages" }, room: "haven", tall: true, load: () => import("../../../../rooms/haven/web/PackagesTab.tsx").then((m) => ({ default: m.PackagesTab as ComponentType })) },
  lights: { title: "Lights", full: { label: "The Haven", path: "/haven" }, room: "haven", load: () => import("../../../../rooms/haven/web/quick/LightsQuick.tsx").then((m) => ({ default: m.LightsQuick })) },
  review: { title: "Review a cut", full: { label: "The Studio", path: "/studio" }, room: "studio", tall: true, load: () => import("../../../../rooms/studio/web/QuickReview.tsx").then((m) => ({ default: m.QuickReview })) },
};
const PARTS: Record<QuickId, ComponentType> = { packages: lazy(VIEWS.packages.load), lights: lazy(VIEWS.lights.load), review: lazy(VIEWS.review.load) };

/** Fetches a view's code ahead of the tap. */
export const warmQuick = (id: QuickId) => void VIEWS[id].load().catch(() => undefined);

/** A view that breaks says so in its sheet, and the page behind it stays as it was. */
class Guard extends Component<{ children: ReactNode }, { broke: boolean }> {
  override state = { broke: false };
  static getDerivedStateFromError = () => ({ broke: true });
  override render() {
    return this.state.broke ? <p className="qk-say">This didn't load. Shut it and try again, or open the full page.</p> : this.props.children;
  }
}

export function QuickSheet() {
  const id = useQuick();
  const pathname = usePathname();
  useEffect(() => moved(), [pathname]);
  return id ? <Sheet key={id} id={id} /> : null;
}

function Sheet({ id }: { id: QuickId }) {
  const v = VIEWS[id];
  const View = PARTS[id];
  const auth = useDeskAuth((s) => s.auth.status);
  const box = useRef<HTMLDivElement>(null);
  const shut = useCallback(() => closeQuick(), []);
  useEffect(() => {
    const was = document.activeElement as HTMLElement | null;
    box.current?.focus({ preventScroll: true });
    // Not captured: a view's own dialog (the pickup pass) takes Escape first.
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented) shut();
    };
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("keydown", key);
      was?.focus?.({ preventScroll: true });
    };
  }, [shut]);

  // The head pulls the sheet down with the finger: past a quarter of it, or flicked, it shuts.
  const drag = useRef<{ y: number; t: number; dy: number } | null>(null);
  const start = (e: TouchEvent) => void (drag.current = e.touches.length === 1 ? { y: e.touches[0]!.clientY, t: performance.now(), dy: 0 } : null);
  const move = (e: TouchEvent) => {
    const d = drag.current, el = box.current;
    if (!d || !el) return;
    d.dy = Math.max(0, e.touches[0]!.clientY - d.y);
    el.style.transition = "none";
    el.style.transform = `translateY(${d.dy}px)`;
  };
  const end = () => {
    const d = drag.current, el = box.current;
    drag.current = null;
    if (!d || !el) return;
    const fast = d.dy / Math.max(1, performance.now() - d.t) > 0.6;
    if (d.dy > el.offsetHeight / 4 || (fast && d.dy > 40)) return shut();
    el.style.transition = "transform 0.2s var(--wv-ease)";
    el.style.transform = "";
  };
  const full = (e: MouseEvent) => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    if (window.location.pathname === v.full.path) shut();
    else navigateTo(v.full.path);
  };

  return (
    <div className="qk-wrap">
      <div className="qk-scrim" onClick={shut} aria-hidden="true" />
      <div className="qk-sheet" data-tall={v.tall || undefined} role="dialog" aria-modal="true" aria-label={v.title} tabIndex={-1} ref={box}>
        <header className="qk-head" onTouchStart={start} onTouchMove={move} onTouchEnd={end} onTouchCancel={end}>
          <i className="qk-grab" aria-hidden="true" />
          <h2>{v.title}</h2>
          <a href={v.full.path} onClick={full}>
            {v.full.label}
          </a>
          <button type="button" className="qk-x" onClick={shut} aria-label="Close">
            <svg viewBox="0 0 16 16" aria-hidden="true">
              <path d="M4 4l8 8M12 4l-8 8" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            </svg>
          </button>
        </header>
        <div className="qk-body" data-room={v.room}>
          {auth === "in" ? (
            <Guard>
              <Suspense fallback={<p className="qk-say">Opening…</p>}>
                <View />
              </Suspense>
            </Guard>
          ) : auth === "checking" ? (
            <p className="qk-say">Opening…</p>
          ) : (
            <div className="qk-say">
              <p>{auth === "off" ? "The Desk is out of reach right now." : "This opens with your passkey."}</p>
              <button type="button" className="qk-btn is-pri" onClick={() => void ensureSignedIn()}>
                {auth === "off" ? "Try again" : "Sign in"}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
