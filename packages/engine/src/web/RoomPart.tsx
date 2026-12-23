import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { reducedMotion } from "../sigils/wvCanvas.ts";
import { useIsPhone } from "./phone.ts";
import { partOf } from "./roomPart.ts";
import "./roomPart.css";

/**
 * A room that is one page (Nikita, 2026-12-23: "I don't like how you split up the Green and Exchange into multiple
 * rooms"): its scene on top, and everything else under it on the same page, each part with a name and one line that says
 * how it stands. On a computer every part is open, in two columns. On a phone each is a row that opens in place, so the
 * page is short until something is opened. No bar, no menu, no second page.
 */

export interface RoomParts<P extends string> {
  open: ReadonlySet<P>;
  toggle: (p: P) => void;
  /** Opens a part, if it was closed, and brings it on screen. */
  show: (p: P) => void;
}

/** Which parts are open on a phone, and the old addresses: "/green/lineup" opens the page at its lineup once `ready`. */
export function useRoomParts<P extends string>(room: string, parts: readonly P[], pathname: string, ready: boolean): RoomParts<P> {
  const [open, setOpen] = useState<ReadonlySet<P>>(new Set());
  const [to, setTo] = useState<{ part: P; smooth: boolean } | null>(null);
  const named = partOf(pathname, room, parts);
  const show = useCallback((part: P, smooth = true) => {
    setOpen((s) => (s.has(part) ? s : new Set(s).add(part)));
    setTo({ part, smooth });
  }, []);
  useEffect(() => {
    if (ready && named) show(named, false);
  }, [ready, named, show]);
  // After the part has opened and the Desk has settled the page where it left it.
  useEffect(() => {
    if (!to) return;
    const t = window.setTimeout(() => document.getElementById(`${room}-${to.part}`)?.scrollIntoView({ block: "start", behavior: to.smooth && !reducedMotion() ? "smooth" : "auto" }), to.smooth ? 40 : 160);
    return () => window.clearTimeout(t);
  }, [to, room]);
  const toggle = useCallback((p: P) => {
    setOpen((s) => {
      const next = new Set(s);
      if (!next.delete(p)) next.add(p);
      return next;
    });
  }, []);
  return { open, toggle, show };
}

export function RoomPart<P extends string>({ room, id, label, says, order, parts, children }: { room: string; id: P; label: string; says: ReactNode; /** Its place on a phone, where the two columns are one. */ order: number; parts: RoomParts<P>; children: ReactNode }) {
  const phone = useIsPhone();
  const open = !phone || parts.open.has(id);
  const el = useRef<HTMLElement>(null);
  const press = () => {
    parts.toggle(id);
    // Closing a long part from its pinned end would leave the page far below it.
    if (open && el.current && el.current.getBoundingClientRect().top < 0) el.current.scrollIntoView({ block: "start" });
  };
  const words = (
    <>
      <span className="rp-label">{label}</span>
      <span className="rp-says">{says}</span>
    </>
  );
  return (
    <section ref={el} id={`${room}-${id}`} className="rp" data-open={open || undefined} style={{ order }} aria-label={label}>
      <h2 className="rp-head">
        {phone ? (
          <button type="button" aria-expanded={open} onClick={press}>
            {words}
            <svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M3.5 6 8 10.5 12.5 6" />
            </svg>
          </button>
        ) : (
          words
        )}
      </h2>
      {open && <div className="rp-body">{children}</div>}
    </section>
  );
}
