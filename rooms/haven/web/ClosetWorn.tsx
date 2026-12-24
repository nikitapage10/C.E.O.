import { type CSSProperties, useMemo, useState } from "react";
import { Private } from "@ceo/engine/web/Private.tsx";
import { CATEGORIES, type ClosetItem, type Look } from "./closet.ts";
import { monthBy, wearSum, weeksOf, wornOn } from "./closetWorn.ts";

/**
 * What was worn and when, and the outfits he saved (#1348): the same two pieces on the phone and in the shop. A day holds
 * a small picture of what was worn; tapping one opens it to add or take off pieces, so a missed day can be filled in.
 */

type Src = (i: ClosetItem) => string;

/** An outfit in small, laid out as it's worn. */
export function LookPic({ pieces, src }: { pieces: ClosetItem[]; src: Src }) {
  return (
    <span className="cw-pic" data-coat={pieces.some((p) => p.category === "outer") ? "" : undefined} aria-hidden="true">
      {pieces.map((p) => (
        <img key={p.id} className={`is-${p.category}`} src={src(p)} alt="" loading="lazy" />
      ))}
    </span>
  );
}

const say = (day: string, opts: Intl.DateTimeFormatOptions) => new Date(`${day}T12:00:00`).toLocaleDateString("en-US", opts);
const waits = (n: number | null) => (n === null ? "Never worn" : n > 59 ? `${Math.round(n / 30)} months ago` : `${n} days ago`);

export function ClosetWorn({ items, src, today, laid, onWear, onWash, onOpen }: { items: ClosetItem[]; src: Src; today: string; /** Outfits laid out for a day ahead. */ laid: Look[]; onWear: (ids: string[], undo: boolean, day: string) => Promise<void>; onWash: (ids: string[], on: boolean) => Promise<void>; onOpen: (id: string) => void }) {
  const [month, setMonth] = useState(today.slice(0, 7));
  const [day, setDay] = useState(today);
  const [adding, setAdding] = useState(false);
  const sum = useMemo(() => wearSum(items, today), [items, today]);
  const worn = wornOn(items, day);
  const washing = items.filter((i) => i.wash);
  /** A coat, shoes or a belt isn't washed after a wear. */
  const toWash = worn.filter((i) => !i.wash && ["top", "bottom", "dress"].includes(i.category)).map((i) => i.id);
  const plan = (d: string) => (d > today ? (laid.find((l) => l.day === d)?.items ?? []).flatMap((id) => items.filter((i) => i.id === id)) : []);
  const all = useMemo(() => items.toSorted((a, b) => CATEGORIES.indexOf(a.category) - CATEGORIES.indexOf(b.category)), [items]);
  const row = (i: ClosetItem, note: string) => (
    <li key={i.id}>
      <button type="button" onClick={() => onOpen(i.id)}>
        <img src={src(i)} alt="" loading="lazy" />
        <Private>{i.name}</Private>
        <span className="cw-note">{note}</span>
      </button>
    </li>
  );
  return (
    <section className="cw" aria-label="What you wore">
      <div className="cw-month">
        <header>
          <h3>{say(`${month}-15`, { month: "long", year: "numeric" })}</h3>
          <button type="button" onClick={() => setMonth(monthBy(month, -1))}>
            Earlier
          </button>
          <button type="button" disabled={month >= today.slice(0, 7)} onClick={() => setMonth(monthBy(month, 1))}>
            Later
          </button>
        </header>
        <div className="cw-days">
          {["S", "M", "T", "W", "T", "F", "S"].map((d, i) => (
            <span key={i} aria-hidden="true">
              {d}
            </span>
          ))}
          {weeksOf(month)
            .flat()
            .map((d, i) => {
              if (!d) return <span key={i} />;
              const next = plan(d);
              const had = next.length ? next : wornOn(items, d);
              return (
                <button key={d} type="button" style={{ "--n": i } as CSSProperties} disabled={d > today} aria-pressed={d === day} aria-label={`${say(d, { month: "long", day: "numeric" })}, ${next.length ? "laid out" : had.length ? `${had.length} worn` : "nothing logged"}`} onClick={() => (setDay(d), setAdding(false))}>
                  <i>{Number(d.slice(8))}</i>
                  {had.length > 0 && <LookPic pieces={had} src={src} />}
                </button>
              );
            })}
        </div>
      </div>
      <div className="cw-day">
        <h4>{day === today ? "Today" : say(day, { weekday: "long", month: "long", day: "numeric" })}</h4>
        {!worn.length && !adding && <p className="cw-note">Nothing logged.</p>}
        <ul className="cw-pieces">
          {(adding ? all : worn).map((i) => (
            <li key={i.id}>
              <button type="button" aria-pressed={worn.includes(i)} aria-label={adding ? i.name : `Open ${i.name}`} onClick={() => (adding ? void onWear([i.id], worn.includes(i), day) : onOpen(i.id))}>
                <img src={src(i)} alt="" loading="lazy" />
              </button>
            </li>
          ))}
        </ul>
        <button type="button" className="cl-btn" onClick={() => setAdding(!adding)}>
          {adding ? "Done" : worn.length ? "Change" : "Add what you wore"}
        </button>
        {!adding && toWash.length > 0 && (
          <button type="button" className="cl-btn is-quiet" onClick={() => void onWash(toWash, true)}>
            Put in the wash
          </button>
        )}
      </div>
      <div className="cw-sums">
        {washing.length > 0 && (
          <div>
            <h4>In the wash</h4>
            <p className="cw-note">Kept off your outfits. They come back by themselves after three days.</p>
            <ul className="cw-pieces">
              {washing.map((i) => (
                <li key={i.id}>
                  <button type="button" aria-label={`${i.name} is clean`} onClick={() => void onWash([i.id], false)}>
                    <img src={src(i)} alt="" loading="lazy" />
                  </button>
                </li>
              ))}
            </ul>
            <button type="button" className="cl-btn" onClick={() => void onWash(washing.map((i) => i.id), false)}>
              All clean
            </button>
          </div>
        )}
        <div>
          <h4>
            {sum.used} of {items.length}
          </h4>
          <p className="cw-note">pieces worn in the last 90 days</p>
          <span className="cw-bar" style={{ transform: `scaleX(${items.length ? sum.used / items.length : 0})` }} />
        </div>
        {sum.most.length > 0 && (
          <div>
            <h4>Worn most</h4>
            <ul className="cw-list">{sum.most.map((i) => row(i, `${i.worn.length} times`))}</ul>
          </div>
        )}
        {/* Until something has been logged, everything is unworn and the list says nothing. */}
        {sum.used > 0 && sum.waiting.length > 0 && (
          <div>
            <h4>Waiting longest</h4>
            <ul className="cw-list">{sum.waiting.map(({ item, days }) => row(item, waits(days)))}</ul>
          </div>
        )}
      </div>
    </section>
  );
}

export interface Saved {
  looks: Look[];
  byId: Map<string, ClosetItem>;
  src: Src;
  /** What's on now. */
  now: string[];
  onSave: () => void;
  onDrop: (id: string) => void;
  onPick: (ids: string[]) => void;
}
const isOn = (l: Look, now: string[]) => l.items.length === now.length && l.items.every((id) => now.includes(id));

/** Keep what's on now, or let it go again. */
export function SaveLook({ looks, now, onSave, onDrop, className }: Saved & { className: string }) {
  const on = looks.find((l) => isOn(l, now));
  return (
    <button type="button" className={className} disabled={now.length < 2} aria-pressed={!!on} aria-label={on ? "Saved. Tap to remove it" : "Save this outfit"} onClick={() => (on ? onDrop(on.id) : onSave())}>
      {on ? "Saved" : "Save"}
    </button>
  );
}

/** The outfits he kept: tap one to put it on. */
export function SavedLooks({ looks, byId, src, now, onPick }: Saved) {
  // One whose piece has left the closet can't be worn, so it isn't offered.
  const list = looks.flatMap((l) => {
    const pieces = l.items.flatMap((id) => byId.get(id) ?? []);
    return pieces.length === l.items.length ? [{ ...l, pieces }] : [];
  });
  if (!list.length) return null;
  return (
    <ul className="cw-looks" aria-label="Saved outfits">
      {list.map((l) => (
        <li key={l.id}>
          <button type="button" aria-pressed={isOn(l, now)} aria-label={`Put on ${l.pieces.map((p) => p.name).join(", ")}`} onClick={() => onPick(l.items)}>
            <LookPic pieces={l.pieces} src={src} />
          </button>
        </li>
      ))}
    </ul>
  );
}
