import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { initialOf, toneOf } from "./ddtab.ts";

/** What every part of the DoorDash page is made of: its pictures, its placeholders, and the layer its sheets open on. */

/**
 * A sheet or the cart drawer, laid over the whole page (on a phone, over its bottom bar too): rendered at the body's end,
 * still inside the Haven's styles, so the room's open sheet doesn't clip it.
 */
export function Layer({ children }: { children: ReactNode }) {
  if (typeof document === "undefined") return <>{children}</>;
  return createPortal(
    <div data-room="haven" className="kt kt-over dd-layer">
      <div className="dd-root">{children}</div>
    </div>,
    document.body,
  );
}

/* ── Pictures ── */

/** A store's or a dish's picture, or its first letter when there's none. */
export function Art({ src, name, className }: { src: string | null; name: string; className?: string }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [src]);
  if (src && !failed) return <img className={`dd-art ${className ?? ""}`} src={src} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => setFailed(true)} />;
  return (
    <span className={`dd-art dd-ph is-t${toneOf(name)} ${className ?? ""}`} aria-hidden="true">
      <b>{initialOf(name)}</b>
    </span>
  );
}

export function Skel({ className }: { className: string }) {
  return <span className={`dd-skel ${className}`} aria-hidden="true" />;
}

export function CardsSkeleton({ n, rail }: { n: number; rail?: boolean }) {
  return (
    <ul className={rail ? "dd-rail" : "dd-grid"} aria-hidden="true">
      {Array.from({ length: n }, (_, i) => (
        <li key={i} className={rail ? "dd-usual is-skel" : "dd-store is-skel"}>
          <Skel className="is-photo" />
          <Skel className="is-line" />
          <Skel className="is-line is-short" />
        </li>
      ))}
    </ul>
  );
}
