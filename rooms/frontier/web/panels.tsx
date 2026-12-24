import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { clockAp, dayWord, daysTo, shortDate } from "@ceo/desk/frontier/feed.ts";
import { daysAt, weatherAt, type DayAhead, type Found, type Weather } from "./outside.ts";
import { CAT_IDS, CATS, colorOf, HOME_ID, kmBetween, miles, minutes, offeredOf, QUESTS, type Cat, type Memory, type Place, type Quest, type QuestKind, type Stop, type TripPin } from "./places.ts";
import type { Way } from "./Frontier.tsx";

/** The words beside Frontier's map (#1381): its four lists, and the card of whatever is open. */

export type Picked = { type: "place" | "memory" | "trip"; id: string } | { type: "spot"; lat: number; lng: number; name: string; line?: string };

const tint = (c: string) => ({ "--c": c }) as React.CSSProperties;
const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
/** "Tomorrow, 3:00 PM" */
const whenOf = (q: { d?: string; a?: number; there?: boolean; leave?: number }, today: string) => (q.d ? `${dayWord(q.d, today)}${q.a !== undefined ? `, ${clockAp(q.a)}${q.there ? " there" : ""}` : ""}${q.leave !== undefined ? `, leave at ${clockAp(q.leave)}` : ""}` : "");
const ago = (day: string, today: string) => {
  const n = daysTo(day, today);
  return n <= 0 ? "today" : n === 1 ? "yesterday" : n < 14 ? `${n} days ago` : n < 60 ? `${Math.round(n / 7)} weeks ago` : shortDate(day);
};
const yearly = (day: string, today: string) => (day.slice(0, 4) === today.slice(0, 4) ? shortDate(day) : `${shortDate(day)}, ${day.slice(0, 4)}`);

function Row({ color, on, maybe, name, line, end, onClick }: { color: string; on?: boolean; maybe?: boolean; name: string; line?: ReactNode; end?: string; onClick?: () => void }) {
  const inner = (
    <>
      <i className="fr-dot" data-on={on || undefined} data-maybe={maybe || undefined} />
      <span><b>{name}</b>{line && <small>{line}</small>}</span>
      {end && <em>{end}</em>}
    </>
  );
  return onClick ? <button type="button" className="fr-row" style={tint(color)} onClick={onClick}>{inner}</button> : <div className="fr-row" style={tint(color)}>{inner}</div>;
}
/** Something found for him: open it to look, or answer right here. */
function Offer({ color, name, line, end, onOpen, onKeep, onDrop }: { color: string; name: string; line: string; end?: string; onOpen: () => void; onKeep: () => void; onDrop: () => void }) {
  return (
    <div className="fr-offer" style={tint(color)}>
      <Row color={color} maybe name={name} line={line} {...(end && { end })} onClick={onOpen} />
      <button type="button" title="Keep" aria-label={`Keep ${name}`} onClick={onKeep}><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 10.5 8.2 15 16 5.5" /></svg></button>
      <button type="button" title="Not mine" aria-label={`Not mine: ${name}`} onClick={onDrop}><svg viewBox="0 0 20 20" aria-hidden="true"><path d="m5 5 10 10M15 5 5 15" /></svg></button>
    </div>
  );
}
const Back = ({ onClick }: { onClick: () => void }) => <button type="button" className="fr-back" onClick={onClick}>Back</button>;

/* ── The four lists ── */

export function PlacesPanel({ onKeepAll, places, ready, today, me, onOpen, onKeep, onDrop }: { onKeepAll: (list: Place[]) => void; onKeep: (p: Place) => void; onDrop: (p: Place) => void; places: Place[]; ready: boolean; today: string; me: { lat: number; lng: number } | null; onOpen: (id: string) => void }) {
  const [only, setOnly] = useState<Cat | "">("");
  if (!ready) return <p className="fr-quiet">Lighting the map…</p>;
  const real = places.filter((p) => !p.from && !p.trip), offered = offeredOf(places, today).filter((p) => !p.offer);
  if (!real.length && !offered.length) return <div className="fr-words"><h2>Nothing charted yet</h2><p>Search for a place or tap a building, then save it. The first one to save is your home.</p></div>;
  const cats = CAT_IDS.filter((c) => real.some((p) => p.c === c && p.id !== HOME_ID));
  const list = only ? real.filter((p) => p.c === only && p.id !== HOME_ID) : real;
  const charted = real.filter((p) => p.been.length && p.id !== HOME_ID).length;
  const row = (p: Place) => (
    <Row
      key={p.id} color={colorOf(p)} on={p.id === HOME_ID || p.been.length > 0} name={p.n} onClick={() => onOpen(p.id)}
      line={p.id === HOME_ID ? "Your Haven" : p.been.length ? `${plural(p.been.length, "visit")}, last ${ago(p.been.at(-1)!, today)}` : "Not visited yet"}
      {...(me && p.id !== HOME_ID && { end: miles(kmBetween(me, p)) })}
    />
  );
  return (
    <>
      {real.length > 1 && <p className="fr-quiet">{charted ? `${plural(charted, "place")} charted. The rest of the world is still in the fog.` : "Check in somewhere and the city finishes itself around it."}</p>}
      {cats.length > 1 && (
        <div className="fr-chips" role="group" aria-label="Kinds of place">
          {cats.map((c) => <button key={c} type="button" aria-pressed={only === c} style={tint(CATS[c].c)} onClick={() => setOnly(only === c ? "" : c)}>{CATS[c].n}</button>)}
        </div>
      )}
      {list.map(row)}
      {!only && offered.length > 0 && <><h3>Are these yours?{offered.length > 2 && <button type="button" className="fr-every" onClick={() => onKeepAll(offered)}>Keep all {offered.length}</button>}</h3>{offered.map((p) => (
        <Offer
          key={p.id} color={colorOf(p)} name={p.n} onOpen={() => onOpen(p.id)} onKeep={() => onKeep(p)} onDrop={() => onDrop(p)}
          line={p.when ? `${p.when.n}, ${dayWord(p.when.d, today)}` : `Found in your ${p.from === "skippy" ? "chat with Skippy" : p.from}`}
        />
      ))}</>}
    </>
  );
}

export function QuestsPanel({ round, onRound, quests, today, onOpen, onKeep, onDrop, onTick, onFind, ...way }: WayProps & { round: Stop[]; onRound: () => void; quests: Quest[]; today: string; onOpen: (q: Quest) => void; onKeep: (q: Quest) => void; onDrop: (q: Quest) => void; onTick: (q: Quest) => void; onFind: (q: Quest) => void }) {
  const [all, setAll] = useState(false);
  if (!quests.length) return <div className="fr-words"><h2>All quiet out there</h2><p>Calendar entries with a place, and your to-dos, show up here by themselves.</p></div>;
  const stops = way.way?.round;
  return (
    <>
      {stops ? (
        <div className="fr-round">
          <h3>Today's round</h3>
          <ol>{stops.map((s) => <li key={s.place.id} style={tint(colorOf(s.place))}><b>{s.place.n}</b><small>{s.quests.map((q) => (q.kind === "charter" && q.a !== undefined ? `${q.n}, ${clockAp(q.a)}` : q.n)).join(", ")}</small></li>)}</ol>
          <WayWords {...way} />
        </div>
      ) : round.length > 1 && <button type="button" className="fr-b fr-main fr-round" onClick={onRound}>One round through all {round.length}</button>}
      {(Object.keys(QUESTS) as QuestKind[]).map((kind) => {
        const mine = quests.filter((q) => q.kind === kind), put = mine.filter((q) => q.guess), loose = mine.filter((q) => !q.guess);
        if (!mine.length) return null;
        const open = all ? loose : loose.filter((q) => kind !== "errand" || q.out);
        return (
          <section key={kind} className="fr-quests">
            <h3>{QUESTS[kind].n} <small>{QUESTS[kind].s}</small></h3>
            {put.map((q) => <QuestRow key={q.key} q={q} today={today} onOpen={() => onOpen(q)} onKeep={() => onKeep(q)} onDrop={() => onDrop(q)} onTick={() => onTick(q)} />)}
            {open.map((q) => (
              <div key={q.key} className="fr-quest">
                {q.todo && <button type="button" className="fr-tick" aria-label={`Done: ${q.n}`} onClick={() => onTick(q)} />}
                <span><b>{q.n}</b><small>{[whenOf(q, today), q.where].filter(Boolean).join(", ") || "No place yet"}</small></span>
                <button type="button" className="fr-mini" onClick={() => onFind(q)}>Find it</button>
              </div>
            ))}
            {loose.length > open.length && <button type="button" className="fr-more" onClick={() => setAll(true)}>{loose.length - open.length === 1 ? "1 more to-do" : `${loose.length - open.length} more to-dos`} without a place</button>}
          </section>
        );
      })}
    </>
  );
}
function QuestRow({ q, today, onOpen, onKeep, onDrop, onTick }: { q: Quest; today: string; onOpen: () => void; onKeep: () => void; onDrop: () => void; onTick: () => void }) {
  const p = q.guess!.place, sure = q.guess!.sure;
  return (
    <div className="fr-quest" style={tint(colorOf(p))} data-maybe={!sure || undefined}>
      {q.todo && <button type="button" className="fr-tick" aria-label={`Done: ${q.n}`} onClick={onTick} />}
      <button type="button" className="fr-go" onClick={onOpen}>
        <b>{q.n}</b>
        <small>{[whenOf(q, today), q.kind === "rumour" ? CATS[p.c].n : sure ? p.n : `Maybe at ${p.n}?`].filter(Boolean).join(", ")}</small>
      </button>
      {!sure && (
        <span className="fr-pair">
          <button type="button" className="fr-mini" onClick={onKeep}>Keep</button>
          <button type="button" className="fr-mini" onClick={onDrop}>Not there</button>
        </span>
      )}
    </div>
  );
}

const tripWhen = (p: TripPin, today: string) => {
  const { from, to } = p.trip;
  if (!from) return "No dates yet";
  const n = daysTo(today, from), span = to && to !== from ? `${shortDate(from)} to ${shortDate(to)}` : shortDate(from);
  return n > 1 ? `${span}, in ${n} days` : n === 1 ? `${span}, tomorrow` : n === 0 ? `${span}, today` : (to ?? from) >= today ? `${span}, you're on it` : span;
};
const span = (o: { from: string; to: string }) => (o.from === o.to ? shortDate(o.from) : `${shortDate(o.from)} to ${shortDate(o.to)}`);

export function TripsPanel({ pins, offers, today, onOpen, onOffer, onKeep, onDrop, onFind, onHome }: { onKeep: (p: Place) => void; onDrop: (p: Place) => void; pins: TripPin[]; offers: Place[]; today: string; onOpen: (id: string) => void; onOffer: (id: string) => void; onFind: (t: TripPin["trip"]) => void; onHome: () => void }) {
  if (!pins.length && !offers.length) return <div className="fr-words"><h2>No trips yet</h2><p>Plan one on Home and it draws a line from your door to wherever it goes.</p><button type="button" className="fr-b" onClick={onHome}>Plan a trip</button></div>;
  return (
    <>
      {(["Booked", "Idea", "Past"] as const).map((st) => {
        const list = pins.filter((p) => p.trip.st === st);
        return list.length ? (
          <section key={st}>
            <h3>{st === "Idea" ? "Ideas" : st}</h3>
            {list.map((p) =>
              p.place ? (
                <Row key={p.trip.id} color={st === "Idea" ? "#9fb4e8" : "#f2c879"} on={st === "Past"} name={p.trip.n} line={tripWhen(p, today)} onClick={() => onOpen(p.trip.id)} />
              ) : (
                <div key={p.trip.id} className="fr-quest">
                  <button type="button" className="fr-go" onClick={() => onOpen(p.trip.id)}><b>{p.trip.n}</b><small>{tripWhen(p, today)}</small></button>
                  <button type="button" className="fr-mini" onClick={() => onFind(p.trip)}>Put it on the map</button>
                </div>
              ),
            )}
          </section>
        ) : null;
      })}
      {offers.length > 0 && (
        <section>
          <h3>Are these trips yours?</h3>
          {offeredOf(offers, today).map((p) => <Offer key={p.id} color="#9fb4e8" name={p.offer!.n} line={span(p.offer!)} onOpen={() => onOffer(p.id)} onKeep={() => onKeep(p)} onDrop={() => onDrop(p)} />)}
        </section>
      )}
      <button type="button" className="fr-more" onClick={onHome}>Plan trips on Home</button>
    </>
  );
}

export function MemoriesPanel({ memories, today, onOpen }: { memories: Memory[]; today: string; onOpen: (id: string) => void }) {
  if (!memories.length) return <div className="fr-words"><h2>No memories pinned yet</h2><p>Open any place, or tap anywhere on the map, and write down what happened there.</p></div>;
  const years = [...new Set(memories.map((m) => m.d.slice(0, 4)))];
  return (
    <>
      {years.map((y) => (
        <section key={y}>
          <h3>{y}</h3>
          {memories.filter((m) => m.d.startsWith(y)).map((m) => <Row key={m.id} color="#e9d3f4" on name={m.n} line={m.t.split("\n")[0]!.slice(0, 90)} end={ago(m.d, today)} onClick={() => onOpen(m.id)} />)}
        </section>
      ))}
    </>
  );
}

/* ── What is open ── */

interface WayProps {
  way: Way | null;
  ride: number | null;
  onRide: () => void;
  onStop: () => void;
  onClear: () => void;
}
const soon = (min: number): number => {
  const t = new Date(Date.now() + min * 60_000);
  return t.getHours() + t.getMinutes() / 60;
};
function WayWords({ way, ride, onRide, onStop, onClear }: WayProps) {
  const box = useRef<HTMLDivElement>(null), got = way?.got;
  // On a phone the answer comes below the fold.
  useEffect(() => void box.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }), [got]);
  if (!way) return null;
  const g = way.got;
  const empty = Math.max(1, Math.round((g && g !== "wait" && g.min) || 0));
  const now = Math.max(empty, Math.round(empty * ((g && g !== "wait" && g.times) || 1)));
  return (
    <div className="fr-way" role="status" ref={box}>
      {g === "wait" ? (
        <p>Working out the {way.round ? `round from ${way.from} and back` : `drive from ${way.from}`}…</p>
      ) : !g ? (
        <p>{way.round ? "The map can't find a road to one of these places." : `There's no road between here and ${way.from} that the map knows of.`}</p>
      ) : g.far ? (
        <p><b>{miles(g.km)}</b> from {way.from}, in a straight line. Too far for a drive.</p>
      ) : (
        <>
          <p><b>{minutes(now)}</b> and {miles(g.km)} {way.round ? `of driving from ${way.from} and back` : `from ${way.from}`}. {g.times === undefined ? "An estimate, without traffic." : now > empty ? `An estimate with live traffic, which adds ${minutes(now - empty)}.` : "An estimate, and the streets are clear right now."}{!way.round && ` Leave now and you're there about ${clockAp(soon(now))}.`}</p>
          <button type="button" className="fr-b" onClick={ride === null ? onRide : onStop}>{ride === null ? "Ride along" : "Stop the ride"}</button>
        </>
      )}
      <button type="button" className="fr-more" onClick={onClear}>Clear the route</button>
    </div>
  );
}

/** The turns, in the maps app this device has. Only a tap on it tells that app where he is going. */
function Directions({ to, where }: { to: { lat: number; lng: number }; where?: string | undefined }) {
  const end = encodeURIComponent(where ?? `${to.lat.toFixed(5)},${to.lng.toFixed(5)}`);
  const apple = /iPhone|iPad|Macintosh/.test(navigator.userAgent);
  return <a className="fr-b" target="_blank" rel="noreferrer" href={apple ? `https://maps.apple.com/?daddr=${end}&dirflg=d` : `https://www.google.com/maps/dir/?api=1&destination=${end}`}>Directions</a>;
}

function MemoryForm({ today, start, onSave, onCancel }: { today: string; start?: Memory; onSave: (m: { n: string; t: string; d: string }) => void; onCancel: () => void }) {
  const [n, setN] = useState(start?.n ?? ""), [d, setD] = useState(start?.d ?? today), [t, setT] = useState(start?.t ?? "");
  const send = (e: FormEvent) => {
    e.preventDefault();
    if (n.trim() && d) onSave({ n: n.trim(), d, t: t.trim() });
  };
  return (
    <form className="fr-form" onSubmit={send}>
      <label>What happened<input value={n} maxLength={90} autoFocus onChange={(e) => setN(e.target.value)} /></label>
      <label>When<input type="date" value={d} max={today} onChange={(e) => setD(e.target.value)} /></label>
      <label>The story<textarea value={t} rows={4} maxLength={3000} onChange={(e) => setT(e.target.value)} /></label>
      <div className="fr-acts"><button type="submit" className="fr-b fr-main" disabled={!n.trim()}>Keep it</button><button type="button" className="fr-b" onClick={onCancel}>Cancel</button></div>
    </form>
  );
}

export function PlaceCard({ all, places, onFly, onOpen, place: p, today, quests, memories, onBack, onSave, onVisit, onRoute, onDive, onTick, onRemove, onKeep, onMemory, onOpenMemory, ...way }: WayProps & {
  all: Quest[]; places: Place[]; onFly?: () => void; onOpen: (id: string) => void; place: Place; today: string; quests: Quest[]; memories: Memory[]; onBack: () => void; onSave: (p: Place, say?: string) => void; onVisit: (day?: string) => void; onRoute: () => void; onDive: () => void;
  onTick: (q: Quest) => void; onRemove: () => void; onKeep: () => void; onMemory: (m: { n: string; t: string; d: string }) => void; onOpenMemory: (id: string) => void;
}) {
  const [note, setNote] = useState(p.t), [name, setName] = useState(p.n), [mem, setMem] = useState(false);
  const isHome = p.id === HOME_ID, here = p.been.includes(today);
  // Today's entry often names the very door.
  const where = quests.find((q) => q.d === today && q.where)?.where;
  return (
    <div className="fr-card" style={tint(colorOf(p))}>
      <Back onClick={onBack} />
      <p className="fr-kind">{isHome ? "Home" : p.offer ? "A suggested trip" : p.from ? "A suggestion" : CATS[p.c].n}</p>
      <h2>{p.offer?.n ?? p.n}</h2>
      {!isHome && !p.from && <p>{p.been.length ? `${plural(p.been.length, "visit")}, last ${ago(p.been.at(-1)!, today)}.` : "You haven't been here yet, so it stands in the fog."}</p>}
      {p.from && (
        <>
          <p>{p.when ? `${p.when.n}, ${whenOf(p.when, today)}. ` : p.offer ? `${span(p.offer)}. ` : ""}Found in your {p.from === "skippy" ? "chat with Skippy" : p.from}. {p.offer ? "Keep it and it joins your trips here and on Home." : "Is it one of your places?"}</p>
          <div className="fr-acts"><button type="button" className="fr-b fr-main" onClick={onKeep}>Keep it</button><button type="button" className="fr-b" onClick={onRemove}>Not mine</button>{p.offer && onFly && <button type="button" className="fr-b" onClick={onFly}>Fly there</button>}</div>
          {!p.offer && <div className="fr-acts"><button type="button" className="fr-b" onClick={onRoute}>Route</button><Directions to={p} where={where} /></div>}
          {p.offer && <TripThere place={p} from={p.offer.from} to={p.offer.to} today={today} quests={all} places={places} onOpen={onOpen} />}
        </>
      )}
      {!p.from && (
        <div className="fr-acts">
          {isHome ? <button type="button" className="fr-b fr-main" onClick={onDive}>Step inside the Haven</button> : <button type="button" className="fr-b fr-main" disabled={here} onClick={() => onVisit()}>{here ? "You were here today" : "I'm here"}</button>}
          {(!isHome || way.way) && <button type="button" className="fr-b" onClick={onRoute}>Route</button>}
          {!isHome && <Directions to={p} where={where} />}
          {!mem && <button type="button" className="fr-b" onClick={() => setMem(true)}>Add a memory</button>}
        </div>
      )}
      <WayWords {...way} />
      {mem && <MemoryForm today={today} onSave={onMemory} onCancel={() => setMem(false)} />}
      {quests.length > 0 && (
        <section>
          <h3>Waiting here</h3>
          {quests.map((q) => (
            <div key={q.key} className="fr-quest">
              {q.todo && <button type="button" className="fr-tick" aria-label={`Done: ${q.n}`} onClick={() => onTick(q)} />}
              <span><b>{q.n}</b><small>{[whenOf(q, today), !q.guess?.sure && "a guess"].filter(Boolean).join(", ")}</small></span>
            </div>
          ))}
        </section>
      )}
      {memories.length > 0 && <section><h3>Memories</h3>{memories.map((m) => <Row key={m.id} color="#e9d3f4" on name={m.n} end={yearly(m.d, today)} onClick={() => onOpenMemory(m.id)} />)}</section>}
      {!p.from && (
        <>
          <label className="fr-note">Note<textarea value={note} rows={2} maxLength={1200} placeholder="Door code, best table, what to order" onChange={(e) => setNote(e.target.value)} onBlur={() => note.trim() !== p.t && onSave({ ...p, t: note.trim() })} /></label>
          <details className="fr-edit">
            <summary>Change this place</summary>
            <div className="fr-form">
              <label>Name<input value={name} maxLength={80} onChange={(e) => setName(e.target.value)} onBlur={() => name.trim() && name.trim() !== p.n && onSave({ ...p, n: name.trim() })} /></label>
              {!isHome && (
                <>
                  <label>Kind<select value={p.c} onChange={(e) => onSave({ ...p, c: e.target.value as Cat })}>{CAT_IDS.map((c) => <option key={c} value={c}>{CATS[c].n}</option>)}</select></label>
                  <label>I was also here on<input type="date" max={today} onChange={(e) => e.target.value.length === 10 && e.target.value <= today && e.target.value > "1980" && onVisit(e.target.value)} /></label>
                </>
              )}
              <button type="button" className="fr-more" onClick={onRemove}>Take it off the map</button>
            </div>
          </details>
        </>
      )}
    </div>
  );
}

export function SpotCard({ spot, today, home, locked, onBack, onAdd, onHome, onRoute, onMemory, ...way }: WayProps & { spot: Extract<Picked, { type: "spot" }>; today: string; home: Place | null; locked: boolean; onBack: () => void; onAdd: (name: string, c: Cat) => void; onHome: () => void; onRoute: () => void; onMemory: (m: { n: string; t: string; d: string }) => void }) {
  const bare = spot.name === "This spot";
  const [adding, setAdding] = useState(false), [mem, setMem] = useState(false), [name, setName] = useState(bare ? "" : spot.name), [c, setC] = useState<Cat>("other");
  return (
    <div className="fr-card" style={tint("#f2c879")}>
      <Back onClick={onBack} />
      {spot.line && <p className="fr-kind">{spot.line}</p>}
      <h2>{spot.name}</h2>
      {home && <p>{miles(kmBetween(home, spot))} from home.</p>}
      {locked ? (
        <p>Sign in to keep places on your map.</p>
      ) : adding ? (
        <form
          className="fr-form"
          onSubmit={(e) => {
            e.preventDefault();
            if (name.trim()) onAdd(name.trim(), c);
          }}
        >
          <label>Name<input value={name} maxLength={80} autoFocus onChange={(e) => setName(e.target.value)} /></label>
          <label>Kind<select value={c} onChange={(e) => setC(e.target.value as Cat)}>{CAT_IDS.map((x) => <option key={x} value={x}>{CATS[x].n}</option>)}</select></label>
          <div className="fr-acts"><button type="submit" className="fr-b fr-main" disabled={!name.trim()}>Save</button><button type="button" className="fr-b" onClick={() => setAdding(false)}>Cancel</button></div>
        </form>
      ) : mem ? (
        <MemoryForm today={today} onSave={onMemory} onCancel={() => setMem(false)} />
      ) : (
        <div className="fr-acts">
          <button type="button" className="fr-b fr-main" onClick={() => setAdding(true)}>Save this place</button>
          {home ? <button type="button" className="fr-b" onClick={onRoute}>Route</button> : <button type="button" className="fr-b" onClick={onHome}>This is home</button>}
          <Directions to={spot} />
          <button type="button" className="fr-b" onClick={() => setMem(true)}>Add a memory</button>
        </div>
      )}
      <WayWords {...way} />
    </div>
  );
}

export function MemoryCard({ memory: m, today, onBack, onSave, onRemove }: { memory: Memory; today: string; onBack: () => void; onSave: (m: Memory) => void; onRemove: () => void }) {
  const [edit, setEdit] = useState(false);
  return (
    <div className="fr-card" style={tint("#e9d3f4")}>
      <Back onClick={onBack} />
      <p className="fr-kind">{yearly(m.d, today)}</p>
      <h2>{m.n}</h2>
      {edit ? (
        <MemoryForm today={today} start={m} onSave={(x) => (setEdit(false), onSave({ ...m, ...x }))} onCancel={() => setEdit(false)} />
      ) : (
        <>
          {m.t && <p className="fr-story">{m.t}</p>}
          <div className="fr-acts"><button type="button" className="fr-b" onClick={() => setEdit(true)}>Edit</button><button type="button" className="fr-b" onClick={onRemove}>Let it go</button></div>
        </>
      )}
    </div>
  );
}

/** What waits in a trip's city: the hour and weather there now, the forecast for its days, and what he has to do there. */
function TripThere({ place, from, to, today, quests, places, onOpen }: { place: Place; from?: string; to?: string; today: string; quests: Quest[]; places: Place[]; onOpen: (id: string) => void }) {
  const { lat, lng } = place, end = to ?? from, ahead = !!end && end >= today;
  const [sky, setSky] = useState<Weather | null>(null), [days, setDays] = useState<DayAhead[]>([]);
  useEffect(() => {
    if (!ahead) return;
    let gone = false;
    void weatherAt(lat, lng).then((x) => gone || setSky(x));
    void daysAt(lat, lng).then((x) => gone || setDays(x)).catch(() => {});
    return () => void (gone = true);
  }, [lat, lng, ahead]);
  const there = (p: Place) => p.id !== HOME_ID && p.id !== place.id && !p.trip && !p.offer && kmBetween(p, place) < 80;
  const doing = quests.filter((q) => q.kind === "charter" && q.guess && there(q.guess.place) && (!from || (q.d! >= from && q.d! <= end!)));
  const near = places.filter((p) => there(p) && !doing.some((q) => q.guess!.place.id === p.id));
  const skies = days.filter((d) => from && d.d >= from && d.d <= end!);
  const plan = [...new Set([...skies.map((k) => k.d), ...doing.map((q) => q.d!)])].sort().map((d) => ({ d, sky: skies.find((k) => k.d === d), list: doing.filter((q) => q.d === d) }));
  const clock = sky && new Date(Date.now() + sky.offset * 1000);
  return (
    <>
      {sky && clock && <p>It's {clockAp(clock.getUTCHours() + clock.getUTCMinutes() / 60)} there now, {sky.temp}° and {sky.words.toLowerCase()}.</p>}
      {plan.length > 0 && (
        <section>
          <h3>Day by day</h3>
          <ol className="fr-days">
            {plan.map(({ d, sky: k, list }) => (
              <li key={d} data-now={d === today || undefined}>
                <p><span>{dayWord(d, today)}</span>{k && <><b>{k.hi}°</b><small>{k.lo}°</small><em>{k.words}</em></>}</p>
                {list.map((q) => <Row key={q.key} color={colorOf(q.guess!.place)} maybe={!q.guess!.sure} name={q.n} line={[q.a !== undefined && clockAp(q.a), q.guess!.place.n, q.leave !== undefined && `leave at ${clockAp(q.leave)}`].filter(Boolean).join(", ")} onClick={() => onOpen(q.guess!.place.id)} />)}
              </li>
            ))}
          </ol>
        </section>
      )}
      {near.length > 0 && <section><h3>Your places there</h3>{near.map((p) => <Row key={p.id} color={colorOf(p)} on={p.been.length > 0} maybe={!!p.from} name={p.n} line={p.when ? `${p.when.n}, ${whenOf(p.when, today)}` : CATS[p.c].n} onClick={() => onOpen(p.id)} />)}</section>}
    </>
  );
}

export function TripCard({ pin, today, places, quests, onFly, onBack, onFind, onSee, onOpen, onHome }: { pin: TripPin; today: string; places: Place[]; quests: Quest[]; onFly?: () => void; onBack: () => void; onFind: (q: string) => void; onSee: () => void; onOpen: (id: string) => void; onHome: () => void }) {
  const { trip: t, place } = pin;
  const [q, setQ] = useState(t.way?.[1] ?? t.n);
  const left = [...t.op, ...t.todo].filter((x) => !x[1]).length;
  return (
    <div className="fr-card" style={tint("#f2c879")}>
      <Back onClick={onBack} />
      <p className="fr-kind">{t.st === "Idea" ? "An idea" : t.st}</p>
      <h2>{t.n}</h2>
      <p>{tripWhen(pin, today)}.</p>
      {place ? (
        <div className="fr-acts">{onFly && <button type="button" className="fr-b fr-main" onClick={onFly}>Fly there</button>}<button type="button" className="fr-b" onClick={onSee}>See the city</button><button type="button" className="fr-b" onClick={onHome}>Open the plan</button></div>
      ) : (
        <form className="fr-form" onSubmit={(e) => (e.preventDefault(), onFind(q))}>
          <label>Where is it?<input value={q} onChange={(e) => setQ(e.target.value)} /></label>
          <div className="fr-acts"><button type="submit" className="fr-b fr-main">Find it</button><button type="button" className="fr-b" onClick={onHome}>Open the plan</button></div>
        </form>
      )}
      {left > 0 && t.st !== "Past" && <p>{plural(left, "thing")} still to sort out in the plan.</p>}
      {place && <TripThere place={place} {...(t.from && { from: t.from })} {...(t.to && { to: t.to })} today={today} quests={quests} places={places} onOpen={onOpen} />}
      {t.it.length > 0 && <section><h3>The days</h3>{t.it.map((d, i) => <div key={i} className="fr-day"><b>{d.d ? `${dayWord(d.d, today)}, ` : ""}{d.n}</b>{d.l.map(([at, what], j) => <small key={j}>{at} {what}</small>)}</div>)}</section>}
    </div>
  );
}

export function Results({ s, onBack, onPick, onAgain }: { s: { list: Found[] | null | false; words: string; quest?: Quest; trip?: { n: string } }; onBack: () => void; onPick: (f: Found) => void; onAgain: (q: string) => void }) {
  const [q, setQ] = useState(s.words);
  return (
    <div className="fr-card" style={tint("#f2c879")}>
      <Back onClick={onBack} />
      <h2>{s.quest ? `Where is “${s.quest.n}”?` : s.trip ? `Where is ${s.trip.n}?` : `“${s.words}”`}</h2>
      {(s.quest || s.trip) && <form className="fr-form" onSubmit={(e) => (e.preventDefault(), onAgain(q))}><label>Look for<input value={q} onChange={(e) => setQ(e.target.value)} enterKeyHint="search" /></label></form>}
      {s.list === null ? <p className="fr-quiet" role="status">Looking…</p> : s.list === false ? <p>The search didn't answer. Try again in a moment.</p> : !s.list.length ? <p>Nothing by that name. Try fewer words, or add the town.</p> : s.list.map((f, i) => <Row key={i} color="#f2c879" name={f.name} line={f.line} onClick={() => onPick(f)} />)}
    </div>
  );
}

/* ── The hour and the weather there ── */

/** On a phone the map stands alone, so what comes next is one line on it: the soonest entry or trip, and the way to the rest. */
export function NextUp({ quests, pins, today, onQuests, onPlace, onTrip }: { onPlace: (id: string) => void; quests: Quest[]; pins: TripPin[]; today: string; onQuests: () => void; onTrip: (id: string) => void }) {
  const q = quests.find((x) => x.kind === "charter" && x.d), t = pins.filter((p) => p.trip.from && p.trip.st === "Booked" && (p.trip.to ?? p.trip.from) >= today).sort((a, b) => a.trip.from!.localeCompare(b.trip.from!))[0];
  if (!q && !t) return null;
  const trip = t && (!q || t.trip.from! < q.d!) ? t : null;
  return (
    <button type="button" className="fr-next" onClick={() => (trip ? onTrip(trip.trip.id) : q!.d === today && q!.guess ? onPlace(q!.guess.place.id) : onQuests())}>
      <small>{trip ? tripWhen(trip, today) : whenOf(q!, today)}</small>
      <b>{trip ? trip.trip.n : q!.n}</b>
    </button>
  );
}

export function SkyChip({ weather, hour, real, close, onHour }: { weather: Weather | null; hour: number; real: boolean; close: boolean; onHour: (h: number | null) => void }) {
  const [open, setOpen] = useState(false);
  if (!close && !open) return null;
  return (
    <div className="fr-sky" data-open={open || undefined}>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}>
        <b>{clockAp(hour)}</b> <span>{real ? "there now" : "not the real time"}</span>
        {weather && <em>{weather.temp}°, {weather.words.toLowerCase()}</em>}
      </button>
      {open && (
        <div>
          <input type="range" min={0} max={23.75} step={0.25} value={Math.min(23.75, hour)} aria-label="Hour of the day there" aria-valuetext={clockAp(hour)} onChange={(e) => onHour(Number(e.target.value))} />
          {!real && <button type="button" className="fr-mini" onClick={() => onHour(null)}>Back to now</button>}
        </div>
      )}
    </div>
  );
}
