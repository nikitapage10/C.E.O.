import { useEffect, useRef, useState } from "react";
import { clockAp } from "@ceo/desk/frontier/feed.ts";
import { ago, Back, plural, Row, tint, whenOf, yearly } from "./bits.tsx";
import { ROLES, type Role } from "./intake.ts";
import { MemoryForm, tripWhen, type Told } from "./journal.tsx";
import { MarkIcon, type Mark } from "./marks.tsx";
import type { Found, Weather } from "./outside.ts";
import { CAT_IDS, CATS, colorOf, HOME_COLOR, HOME_ID, kmBetween, MEMORY_COLOR, miles, minutes, momentIn, QUESTS, TRIP_COLOR, type Cat, type Memory, type Place, type Quest, type QuestKind, type Stop, type TripPin } from "./places.ts";
import type { Way } from "./Frontier.tsx";

/** The words beside Frontier's map (#1381): his places and quests, and the card of whatever is open. His journal is journal.tsx. */

export type Picked = { type: "place" | "memory" | "trip" | "quest"; id: string } | { type: "spot"; lat: number; lng: number; name: string; line?: string };
const kindOf = (p: Place) => (p.k ? ROLES[p.k].n : CATS[p.c].n);

/* ── His places ── */

export function PlacesPanel({ places, ready, today, me, left, onOpen, onSurvey }: { left: number; onSurvey: () => void; places: Place[]; ready: boolean; today: string; me: { lat: number; lng: number } | null; onOpen: (id: string) => void }) {
  const [only, setOnly] = useState<Cat | "">("");
  if (!ready) return <p className="fr-quiet">Lighting the map…</p>;
  const real = places.filter((p) => !p.trip), own = real.filter((p) => p.id !== HOME_ID);
  if (!real.length) return <div className="fr-words"><h2>Nothing charted yet</h2><p>Search for your address, or tap your building, and say it's home. The rest starts from there.</p></div>;
  const cats = CAT_IDS.filter((c) => own.some((p) => p.c === c)), shown = own.filter((p) => !only || p.c === only);
  return (
    <>
      {real.some((p) => p.id === HOME_ID) && left > 0 && (
        <button type="button" className="fr-chart" onClick={onSurvey}>
          <b>{own.length ? "Chart more of your city" : "Make this map yours"}</b>
          <small>{own.length ? `${plural(left, "question")} left about where you go` : "Where you shop, eat, go out and train"}</small>
        </button>
      )}
      {cats.length > 1 && (
        <div className="fr-chips" role="group" aria-label="Kinds of place">
          {cats.map((c) => <button key={c} type="button" aria-pressed={only === c} style={tint(CATS[c].c)} onClick={() => setOnly(only === c ? "" : c)}><MarkIcon m={c} />{CATS[c].n}</button>)}
        </div>
      )}
      {real.filter((p) => p.id === HOME_ID && !only).map((p) => <Row key={p.id} color={HOME_COLOR} mark="home" on name={p.n} line="Your Haven" onClick={() => onOpen(p.id)} />)}
      {shown.map((p) => (
        <Row
          key={p.id} color={colorOf(p)} mark={p.c} on={p.been.length > 0} name={p.n} onClick={() => onOpen(p.id)}
          line={[kindOf(p), p.been.length > 0 && `${plural(p.been.length, "visit")}, last ${ago(p.been.at(-1)!, today)}`].filter(Boolean).join(", ")}
          {...(me && { end: miles(kmBetween(me, p)) })}
        />
      ))}
    </>
  );
}

/* ── Quests ── */

export function QuestsPanel({ round, onRound, quests, today, onOpen, onPlace, onKeep, onDrop, onTick, onFind, onRole, onIn, home: atHome, ...way }: WayProps & {
  round: Stop[]; onRound: () => void; quests: Quest[]; today: string; onOpen: (q: Quest) => void; onPlace: (id: string) => void; onKeep: (q: Quest) => void; onDrop: (q: Quest) => void; onTick: (q: Quest) => void; onFind: (q: Quest) => void;
  onRole: (r: Role) => void; onIn: (q: Quest) => void; home: number;
}) {
  const stops = way.way?.round, asks = quests.filter((q) => q.ask);
  return (
    <>
      {!quests.length && <div className="fr-words"><h2>All quiet out there</h2><p>What your calendar has somewhere to be for, and the errands that happen out in the world, show up here by themselves.</p></div>}
      {stops ? (
        <div className="fr-round">
          <h3>Today's round</h3>
          <ol>{stops.map((s) => <li key={s.place.id} style={tint(colorOf(s.place))}><b>{s.place.n}</b><small>{s.quests.map((q) => (q.kind === "charter" && q.a !== undefined ? `${q.n}, ${clockAp(q.a)}` : q.n)).join(", ")}</small></li>)}</ol>
          <WayWords {...way} />
        </div>
      ) : round.length > 1 && <button type="button" className="fr-b fr-main fr-round" onClick={onRound}>One round through all {round.length}</button>}
      {(Object.keys(QUESTS) as QuestKind[]).map((kind) => {
        const mine = quests.filter((q) => q.kind === kind && !q.ask);
        return mine.length ? (
          <section key={kind} className="fr-quests">
            <h3>{QUESTS[kind].n} <small>{QUESTS[kind].s}</small></h3>
            {mine.map((q) => {
              if (kind === "rumour") return <Row key={q.key} color={colorOf(q.guess!.place)} mark={q.guess!.place.c} name={q.n} line={kindOf(q.guess!.place)} onClick={() => onPlace(q.guess!.place.id)} />;
              const p = q.guess?.place, sure = q.guess?.sure;
              return (
                <div key={q.key} className="fr-quest" style={tint(p ? colorOf(p) : q.need ? CATS[ROLES[q.need].c].c : HOME_COLOR)} data-maybe={(p && !sure) || undefined}>
                  {q.todo && <button type="button" className="fr-tick" aria-label={`Done: ${q.n}`} onClick={() => onTick(q)} />}
                  <button type="button" className="fr-go" onClick={() => onOpen(q)}>
                    <b>{q.n}</b>
                    <small>{[whenOf(q, today), p ? (sure ? p.n : `Maybe at ${p.n}?`) : q.need ? "Needs a place" : q.where].filter(Boolean).join(", ")}</small>
                  </button>
                  {p ? !sure && (
                    <span className="fr-pair">
                      <button type="button" className="fr-mini" onClick={() => onKeep(q)}>Yes, there</button>
                      <button type="button" className="fr-mini" onClick={() => onDrop(q)}>Not there</button>
                    </span>
                  ) : q.need ? (
                    <button type="button" className="fr-mini" onClick={() => onRole(q.need!)}>Say where</button>
                  ) : (
                    <button type="button" className="fr-mini" onClick={() => onFind(q)}>Find it</button>
                  )}
                </div>
              );
            })}
          </section>
        ) : null;
      })}
      {asks.length > 0 && (
        <section className="fr-quests">
          <h3>Out in the world? <small>Asked once each</small></h3>
          {asks.map((q) => (
            <div key={q.key} className="fr-quest" data-maybe>
              <span className="fr-go"><b>{q.n}</b></span>
              <span className="fr-pair"><button type="button" className="fr-mini" onClick={() => onFind(q)}>Yes, find it</button><button type="button" className="fr-mini" onClick={() => onIn(q)}>No, at home</button></span>
            </div>
          ))}
        </section>
      )}
      {atHome > 0 && <p className="fr-quiet fr-foot">{atHome === 1 ? "1 to-do needs" : `${atHome} to-dos need`} no trip, and {atHome === 1 ? "waits" : "wait"} on Home.</p>}
    </>
  );
}

/** One quest, and everything there is to do about it. */
export function QuestCard({ q, quests, today, onBack, onRoute, onPlace, onOpen, onDone, onStory, onKeep, onDrop, onFind, onRole, ...way }: WayProps & {
  q: Quest; quests: Quest[]; today: string; onBack: () => void; onRoute: () => void; onPlace: (id: string) => void; onOpen: (q: Quest) => void; onDone: () => void; onStory: () => void; onKeep: () => void; onDrop: () => void; onFind: () => void; onRole: (r: Role) => void;
}) {
  const p = q.guess?.place, sure = !!q.guess?.sure, soon = q.d === undefined || q.d <= today;
  const beside = p ? quests.filter((x) => x.key !== q.key && x.kind !== "rumour" && x.guess?.sure && (x.kind === "errand" || x.d === q.d) && kmBetween(x.guess.place, p) < 3) : [];
  return (
    <div className="fr-card" style={tint(p ? colorOf(p) : HOME_COLOR)}>
      <Back onClick={onBack} />
      <p className="fr-kind">{[QUESTS[q.kind].n.replace(/s$/, ""), whenOf({ ...(q.d && { d: q.d }), ...(q.a !== undefined && { a: q.a }), ...(q.there && { there: true }) }, today)].filter(Boolean).join(", ")}</p>
      <h2>{q.n}</h2>
      {q.leave !== undefined && <p className="fr-leave">Leave at <b>{clockAp(q.leave)}</b></p>}
      {p && sure ? (
        <>
          <Row color={colorOf(p)} mark={p.c} on={p.been.length > 0} name={p.n} line={q.where && q.where !== p.n ? q.where : kindOf(p)} onClick={() => onPlace(p.id)} />
          <GoThere to={p} name={q.n} go={momentIn(p.id) ? `memory.${momentIn(p.id)}` : `place.${p.id}`} />
          <WayWords {...way} />
          <div className="fr-acts">
            {!way.way && <button type="button" className="fr-b" onClick={onRoute}>Show the way</button>}
            {(soon || q.todo) && <button type="button" className="fr-b" onClick={onDone}>Done</button>}
            {soon && !momentIn(p.id) && <button type="button" className="fr-b" onClick={onStory}>Done, and keep the memory</button>}
          </div>
          {beside.length > 0 && <section><h3>While you're out there</h3>{beside.map((x) => <Row key={x.key} color={colorOf(x.guess!.place)} mark={x.guess!.place.c} name={x.n} line={`${x.guess!.place.n}, ${miles(kmBetween(x.guess!.place, p))} away`} onClick={() => onOpen(x)} />)}</section>}
        </>
      ) : p ? (
        <>
          <p>Is this at {p.n}?</p>
          <div className="fr-acts"><button type="button" className="fr-b fr-main" onClick={onKeep}>Yes, there</button><button type="button" className="fr-b" onClick={onDrop}>Not there</button></div>
        </>
      ) : (
        <>
          <p>{q.need ? ROLES[q.need].s ?? ROLES[q.need].q : q.where ?? "It has no place yet."}</p>
          <div className="fr-acts">
            {q.need ? <button type="button" className="fr-b fr-main" onClick={() => onRole(q.need!)}>Say where</button> : <button type="button" className="fr-b fr-main" onClick={onFind}>Find it</button>}
            {q.todo && <button type="button" className="fr-b" onClick={onDone}>Done</button>}
          </div>
        </>
      )}
    </div>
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

/** The maps app the phone in his hand has. Only a tap or a scan tells that app where he is going. */
const phoneHere = () => /iPhone|iPad|Android/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
const mapsAt = (to: { lat: number; lng: number }) => {
  const at = `${to.lat.toFixed(5)},${to.lng.toFixed(5)}`;
  return /Android/.test(navigator.userAgent) ? `https://www.google.com/maps/dir/?api=1&destination=${at}` : `https://maps.apple.com/?daddr=${at}&dirflg=d`;
};
/** On the phone, the turns. At a computer, the route goes to the phone: as a ping, or read off the screen by its camera. */
export function GoThere({ to, name, go }: { to: { lat: number; lng: number }; name?: string; go?: string }) {
  const [at, setAt] = useState<"" | "wait" | "sent" | "none" | "failed" | "scan">(""), [code, setCode] = useState("");
  const url = mapsAt(to), scan = at === "scan" || at === "none" || at === "failed";
  useEffect(() => {
    if (!scan) return;
    let gone = false;
    void import("./qr.ts").then(({ qr }) => {
      const g = qr(url);
      if (!gone && g) setCode(g.map((row, y) => row.map((on, x) => (on ? `M${x} ${y}h1v1h-1z` : "")).join("")).join(""));
    });
    return () => void (gone = true);
  }, [scan, url]);
  if (phoneHere()) return <div className="fr-acts"><a className="fr-b fr-main fr-wide" href={url} target="_blank" rel="noreferrer">Start in Maps</a></div>;
  const send = async () => {
    setAt("wait");
    try {
      const { pushEndpoint } = await import("@ceo/engine/web/pings.ts");
      const here = await pushEndpoint();
      const res = await fetch("/api/frontier-phone", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ go, name, ...(here && { here }) }) });
      setAt(res.ok ? (((await res.json()) as { sent?: number }).sent ? "sent" : "none") : "failed");
    } catch {
      setAt("failed");
    }
  };
  return (
    <div className="fr-send">
      <div className="fr-acts">
        {go && <button type="button" className="fr-b fr-main" disabled={at === "wait" || at === "sent"} onClick={() => void send()}>{at === "wait" ? "Sending…" : at === "sent" ? "On your phone" : "Send to my phone"}</button>}
        {!scan && <button type="button" className={go ? "fr-b" : "fr-b fr-main"} onClick={() => setAt("scan")}>{go ? "Scan instead" : "Get it on my phone"}</button>}
      </div>
      {at === "sent" && <p role="status">Tap the alert and it opens with a button for Maps.</p>}
      {at === "none" && <p role="status">No phone of yours has alerts on yet. Point its camera at this instead. To turn them on, open the Desk on your phone, then Boiler Room, Controls.</p>}
      {at === "failed" && <p role="status">That didn't go through. Point your phone's camera at this instead.</p>}
      {scan && code && <a className="fr-qr" href={url} target="_blank" rel="noreferrer" aria-label="Directions in Maps, as a code for your phone's camera"><svg viewBox={`-3 -3 ${size(code) + 6} ${size(code) + 6}`}><rect x="-3" y="-3" width="100%" height="100%" fill="#fff6e2" /><path d={code} fill="#0a0b11" /></svg><span>Point your phone's camera here and Maps opens with the route.</span></a>}
    </div>
  );
}
const size = (code: string) => Math.max(...[...code.matchAll(/M(\d+) /g)].map((m) => Number(m[1]))) + 1;

export function PlaceCard({ place: p, today, quests, memories, onBack, onSave, onVisit, onRoute, onDive, onQuest, onRemove, onMemory, onOpenMemory, ...way }: WayProps & {
  place: Place; today: string; quests: Quest[]; memories: Memory[]; onBack: () => void; onSave: (p: Place, say?: string) => void; onVisit: (day?: string) => void; onRoute: () => void; onDive: () => void;
  onQuest: (q: Quest) => void; onRemove: () => void; onMemory: (m: Told) => void; onOpenMemory: (id: string) => void;
}) {
  const [note, setNote] = useState(p.t), [name, setName] = useState(p.n), [mem, setMem] = useState(false);
  const isHome = p.id === HOME_ID, here = p.been.includes(today);
  return (
    <div className="fr-card" style={tint(colorOf(p))}>
      <Back onClick={onBack} />
      <p className="fr-kind"><MarkIcon m={isHome ? "home" : p.c} />{isHome ? "Home" : kindOf(p)}</p>
      <h2>{p.n}</h2>
      {!isHome && <p>{p.been.length ? `${plural(p.been.length, "visit")}, last ${ago(p.been.at(-1)!, today)}.` : "Check in when you're there, and the city finishes itself around it."}</p>}
      {!isHome && <GoThere to={p} name={p.n} go={`place.${p.id}`} />}
      <div className="fr-acts">
        {isHome ? <button type="button" className="fr-b fr-main" onClick={onDive}>Step inside the Haven</button> : <button type="button" className="fr-b" disabled={here} onClick={() => onVisit()}>{here ? "You were here today" : "I'm here"}</button>}
        {(!isHome || way.way) && <button type="button" className="fr-b" onClick={onRoute}>Show the way</button>}
        {!mem && <button type="button" className="fr-b" onClick={() => setMem(true)}>Add a memory</button>}
      </div>
      <WayWords {...way} />
      {mem && <MemoryForm today={today} start={{ at: p.n }} near={p} onSave={onMemory} onCancel={() => setMem(false)} />}
      {quests.length > 0 && <section><h3>Waiting here</h3>{quests.map((q) => <Row key={q.key} color={colorOf(p)} mark={q.kind === "charter" ? "moment" : p.c} name={q.n} line={[whenOf(q, today), !q.guess?.sure && "a guess"].filter(Boolean).join(", ")} onClick={() => onQuest(q)} />)}</section>}
      {memories.length > 0 && <section><h3>Memories</h3>{memories.map((m) => <Row key={m.id} color={MEMORY_COLOR} mark="moment" on name={m.n} end={yearly(m.d, today)} onClick={() => onOpenMemory(m.id)} />)}</section>}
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
    </div>
  );
}

export function SpotCard({ spot, today, home, locked, onBack, onAdd, onHome, onRoute, onMemory, ...way }: WayProps & { spot: Extract<Picked, { type: "spot" }>; today: string; home: Place | null; locked: boolean; onBack: () => void; onAdd: (name: string, c: Cat) => void; onHome: () => void; onRoute: () => void; onMemory: (m: Told) => void }) {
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
        <MemoryForm today={today} near={spot} onSave={onMemory} onCancel={() => setMem(false)} />
      ) : (
        <div className="fr-acts">
          <button type="button" className="fr-b fr-main" onClick={() => setAdding(true)}>Save this place</button>
          {home ? <button type="button" className="fr-b" onClick={onRoute}>Route</button> : <button type="button" className="fr-b" onClick={onHome}>This is home</button>}
          <button type="button" className="fr-b" onClick={() => setMem(true)}>Add a memory</button>
        </div>
      )}
      <WayWords {...way} />
      {!locked && !adding && !mem && <GoThere to={spot} />}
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
      {s.list === null ? <p className="fr-quiet" role="status">Looking…</p> : s.list === false ? <p>The search didn't answer. Try again in a moment.</p> : !s.list.length ? <p>Nothing by that name. Try fewer words, or add the town.</p> : s.list.map((f, i) => <Row key={i} color={HOME_COLOR} name={f.name} line={f.line} onClick={() => onPick(f)} />)}
    </div>
  );
}

/* ── What the map shows, and what its colours mean ── */

export const LENSES = [
  { id: "food", n: "Food", c: CATS.food.c, m: "food" },
  { id: "night", n: "Nights out", c: CATS.fun.c, m: "fun" },
  { id: "shop", n: "Shops", c: CATS.shop.c, m: "shop" },
  { id: "air", n: "Parks and sport", c: CATS.sport.c, m: "sport" },
  { id: "ride", n: "Trains and buses", c: CATS.travel.c, m: "travel" },
] as const satisfies ReadonlyArray<{ id: string; n: string; c: string; m: Mark }>;
const KEY: Array<[kind: string, color: string, words: string]> = [
  ["place", CATS.food.c, "A place of yours. Full once you've been"],
  ["moment", MEMORY_COLOR, "Something that happened there"],
  ["coming", CATS.fun.c, "Something coming up"],
  ["trip", TRIP_COLOR, "A trip"],
  ["jam", "#ff5a36", "Live traffic, red where it's slow"],
];
export function KeyPanel({ lens, traffic, fog, onLens, onFog }: { lens: string | null; traffic: boolean; fog: boolean; onLens: (id: string | null) => void; onFog: () => void }) {
  return (
    <div className="fr-key" role="group" aria-label="What the map shows">
      <h3>Light up</h3>
      <div className="fr-chips">{LENSES.map((l) => <button key={l.id} type="button" aria-pressed={lens === l.id} style={tint(l.c)} onClick={() => onLens(lens === l.id ? null : l.id)}><MarkIcon m={l.m} />{l.n}</button>)}</div>
      <h3>What the marks mean</h3>
      <ul>{KEY.filter((k) => k[0] !== "jam" || traffic).map(([kind, c, words]) => <li key={kind} style={tint(c)}><u data-kind={kind} />{words}</li>)}</ul>
      <button type="button" className="fr-more" aria-pressed={fog} onClick={onFog}>{fog ? "Lift the fog from where you haven't been" : "Bring the fog of war back"}</button>
    </div>
  );
}

/* ── The hour and the weather there ── */

/** On a phone the map stands alone, so what comes next is one line on it: the soonest quest or trip, and the way to the rest. */
export function NextUp({ quests, pins, today, onQuests, onQuest, onTrip }: { onQuest: (q: Quest) => void; quests: Quest[]; pins: TripPin[]; today: string; onQuests: () => void; onTrip: (id: string) => void }) {
  const q = quests.find((x) => x.kind === "charter" && x.d), t = pins.filter((p) => p.trip.from && p.trip.st === "Booked" && (p.trip.to ?? p.trip.from) >= today).sort((a, b) => a.trip.from!.localeCompare(b.trip.from!))[0];
  if (!q && !t) return null;
  const trip = t && (!q || t.trip.from! < q.d!) && t.trip.from! > today ? t : null, on = trip ?? (q ? null : t!);
  return (
    <button type="button" className="fr-next" onClick={() => (on ? onTrip(on.trip.id) : q!.guess ? onQuest(q!) : onQuests())}>
      <small>{on ? tripWhen(on, today) : whenOf(q!, today)}</small>
      <b>{on ? on.trip.n : q!.n}</b>
    </button>
  );
}

export function SkyChip({ weather, hour, real, close, day, onHour }: { weather: Weather | null; hour: number; real: boolean; close: boolean; day: { day: number; dusk: number }; onHour: (h: number | null) => void }) {
  const [open, setOpen] = useState(false);
  if (!close && !open) return null;
  return (
    <div className="fr-sky" data-open={open || undefined}>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}>
        <i className="fr-sun" style={{ "--day": Math.min(1, day.day * 1.2) } as React.CSSProperties} data-dusk={day.dusk > 0.35 || undefined} /><b>{clockAp(hour)}</b> <span>{day.dusk > 0.35 ? "low sun" : day.day > 0.12 ? "daylight" : "night"}{real ? " there now" : ", not the real time"}</span>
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
