import { useState } from "react";
import { OUT_TEXT, scheduleDays, type DeskView, type Outgoing } from "../data/desk.ts";
import { faceOf, Pic } from "./Glance.tsx";

/**
 * What's going out, day by day (#1376): each day's chapter, carousel and ad with its picture, its time and where it
 * stands, from the posting schedule itself (api/_studio/slots.ts, read only: the threads that post own it). A chapter
 * or an ad opens on the Program monitor; a carousel opens here, to swipe through.
 */

const KIND: Record<Outgoing["kind"], string> = { chapter: "Chapter", carousel: "Carousel", ad: "Ad" };
const timeOf = (iso: string) => new Date(iso).toLocaleString("en-US", { timeZone: "America/Denver", hour: "numeric", minute: "2-digit" });

export function Schedule({ desk, openEp }: { desk: DeskView; openEp: (id: string) => void }) {
  const [open, setOpen] = useState<string | null>(null);
  const days = scheduleDays(desk.schedule ?? []);
  if (!days.length) return null;
  const shown = days.flatMap((d) => d.items).find((o) => o.id === open && o.images);
  if (shown)
    return (
      <section className="st-sch-car" aria-label="Carousel">
        <header>
          <button type="button" onClick={() => setOpen(null)}>
            ← The schedule
          </button>
          <span>
            {shown.images!.length} slides · {timeOf(shown.at)}
          </span>
        </header>
        <div className="st-sch-strip" tabIndex={0} aria-label="Slides">
          {shown.images!.map((s, i) => (
            <Pic key={s} src={s} alt={`Slide ${i + 1}`} />
          ))}
        </div>
        <p>{shown.caption}</p>
      </section>
    );
  return (
    <ol className="st-sch">
      {days.map((d) => (
        <li key={d.day}>
          <h4>{d.day}</h4>
          <ul>
            {d.items.map((o) => (
              <li key={o.id}>
                <button type="button" className="st-sch-post" data-state={o.state} onClick={() => (o.images ? setOpen(o.id) : openEp(o.id))}>
                  <span className="st-sch-face">
                    <Pic src={faceOf(o)} />
                  </span>
                  <span className="st-sch-text">
                    <small>
                      {timeOf(o.at)} · {o.n ? `Ch ${o.n}` : KIND[o.kind]}
                    </small>
                    <b>{o.title}</b>
                    <em>{OUT_TEXT[o.state]}</em>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </li>
      ))}
    </ol>
  );
}
