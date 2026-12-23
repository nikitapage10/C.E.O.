import { useLayoutEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";

/** A sheet from the bottom of the phone. Close, a tap above it, a pull down on its top, or Escape puts it away. */
export function Sheet({ title, tall, onClose, children }: { title: string; tall?: boolean; onClose: () => void; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const pull = useRef<number | null>(null);
  // Before the first paint: an Escape right after it opens must close this, not the kitchen behind it.
  useLayoutEffect(() => {
    const was = document.activeElement as HTMLElement | null;
    box.current?.focus({ preventScroll: true });
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopImmediatePropagation();
      onClose();
    };
    window.addEventListener("keydown", key, true);
    return () => {
      window.removeEventListener("keydown", key, true);
      was?.focus?.({ preventScroll: true });
    };
  }, [onClose]);
  const letGo = (y: number) => {
    const from = pull.current;
    pull.current = null;
    if (box.current) box.current.style.translate = "";
    if (from !== null && y - from > 90) onClose();
  };
  return createPortal(
    <div data-room="haven" className="kt kt-over kt-sheet" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={box} className={`sheet${tall ? " is-tall" : ""}`} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1}>
        <header
          onTouchStart={(e) => (pull.current = e.touches[0]!.clientY)}
          onTouchMove={(e) => {
            if (pull.current !== null && box.current) box.current.style.translate = `0 ${Math.max(0, e.touches[0]!.clientY - pull.current)}px`;
          }}
          onTouchEnd={(e) => letGo(e.changedTouches[0]!.clientY)}
          onTouchCancel={() => letGo(-Infinity)}
        >
          <h2>{title}</h2>
          <button type="button" className="x" onClick={onClose}>
            Close
          </button>
        </header>
        <div className="in">{children}</div>
      </div>
    </div>,
    document.body,
  );
}
