import { useEffect, useRef, useState } from "react";
import { plural, tint } from "./bits.tsx";
import { ROLE_IDS, ROLES, type Role } from "./intake.ts";
import { MarkIcon } from "./marks.tsx";
import { find, type Found } from "./outside.ts";
import { CATS, miles, type Place } from "./places.ts";

/**
 * The first survey of his world (#1381; Nikita, 2026-12-24: "there should be like an onboarding kind of assessment and
 * interface"). The map is the answer sheet: the real groceries, clubs or parks round his home light up, he taps his, and
 * it is built there and joined to home. The row of lights is how far along he is, and any light can be gone back to.
 */

export interface Near {
  name: string;
  kind?: string;
  line?: string;
  lat: number;
  lng: number;
  d?: number;
}

export function Survey({ role, near, looking, places, passed, home, onRole, onPick, onDrop, onNext, onSkip, onLater, onDone }: {
  /** Which question, "start" before the first and "end" after the last. */
  role: Role | "start" | "end";
  near: Near[]; looking: boolean; places: Place[]; passed: readonly unknown[]; home: { lat: number; lng: number };
  onRole: (r: Role) => void; onPick: (x: Near) => void; onDrop: (p: Place) => void; onNext: () => void; onSkip: () => void; onLater: () => void; onDone: () => void;
}) {
  const head = useRef<HTMLHeadingElement>(null);
  const [typed, setTyped] = useState(""), [list, setList] = useState<Found[] | null | false | "wait">(null);
  useEffect(() => {
    setTyped("");
    setList(null);
    head.current?.focus({ preventScroll: true });
  }, [role]);
  const answered = (r: Role) => places.some((p) => p.k === r);
  const yours = places.filter((p) => p.k);
  if (role === "start")
    return (
      <div className="fr-survey" role="dialog" aria-label="Survey your world">
        <div className="fr-sv-in">
          <h2 ref={head} tabIndex={-1}>Make this map yours</h2>
          <p>You'll see the real stores, clubs and parks near you light up. Tap the ones you go to, and pass on whatever you like.</p>
          <div className="fr-acts"><button type="button" className="fr-b fr-main" onClick={onNext}>Start</button><button type="button" className="fr-b" onClick={onLater}>Later</button></div>
        </div>
      </div>
    );
  if (role === "end")
    return (
      <div className="fr-survey" role="dialog" aria-label="Survey your world">
        <div className="fr-sv-in">
          <Lights role={null} answered={answered} passed={passed} onRole={onRole} />
          <h2 ref={head} tabIndex={-1}>{yours.length ? "This is your city" : "Nothing charted this time"}</h2>
          <p>{yours.length ? `${plural(yours.length, "place")} joined to home. Your errands know where to go now, and any light above can be changed.` : "Any light above opens its question again."}</p>
          <div className="fr-acts"><button type="button" className="fr-b fr-main" onClick={onDone}>Open the map</button></div>
        </div>
      </div>
    );
  const r = ROLES[role], mine = places.filter((p) => p.k === role), has = (x: Near) => mine.some((p) => p.n === x.name && Math.abs(p.lat - x.lat) < 0.001);
  const words = typed.trim().toLowerCase();
  const shown: Near[] = Array.isArray(list) ? list : near.filter((x) => !words || x.name.toLowerCase().includes(words));
  const look = async () => {
    if (!words) return;
    setList("wait");
    setList((await find(typed, { ...home, zoom: 12 })) ?? false);
  };
  return (
    <div className="fr-survey" role="dialog" aria-label="Survey your world" style={tint(CATS[r.c].c)}>
      <div className="fr-sv-in" key={role}>
        <Lights role={role} answered={answered} passed={passed} onRole={onRole} />
        <h2 ref={head} tabIndex={-1}>{r.q}</h2>
        {r.s && <p>{r.s}</p>}
        {mine.length > 0 && (
          <ul className="fr-sv-mine">
            {mine.map((p) => <li key={p.id}><MarkIcon m={p.c} /><b>{p.n}</b><button type="button" aria-label={`Take ${p.n} off`} onClick={() => onDrop(p)}><svg viewBox="0 0 16 16" aria-hidden="true"><path d="m4 4 8 8M12 4l-8 8" /></svg></button></li>)}
          </ul>
        )}
        <form className="fr-sv-find" role="search" onSubmit={(e) => (e.preventDefault(), void look())}>
          <input type="search" value={typed} placeholder={r.eg} aria-label={r.q} enterKeyHint="search" autoComplete="off" onChange={(e) => (setTyped(e.target.value), setList(null))} />
          {words && <button type="submit">Search</button>}
        </form>
        <div className="fr-sv-near" aria-live="polite">
          {list === "wait" ? <p>Looking…</p> : list === false ? <p>The search didn't answer. Try again in a moment.</p> : shown.length ? shown.filter((x) => !has(x)).slice(0, 9).map((x, i) => (
            <button key={`${x.name}${x.lat}${i}`} type="button" onClick={() => onPick(x)}><b>{x.name}</b><small>{x.d !== undefined ? miles(x.d) : x.line}</small></button>
          )) : list ? <p>Nothing by that name. Try adding the town.</p> : words ? <p>Not in view. Press Search to look further.</p> : looking ? <p>Lighting up what's near you…</p> : <p>Type its name and press Enter.</p>}
        </div>
        <div className="fr-acts">
          {mine.length ? <button type="button" className="fr-b fr-main" onClick={onNext}>Next</button> : <button type="button" className="fr-b" onClick={onSkip}>Pass</button>}
          <button type="button" className="fr-b fr-bare" onClick={onLater}>Finish later</button>
        </div>
      </div>
    </div>
  );
}
function Lights({ role, answered, passed, onRole }: { role: Role | null; answered: (r: Role) => boolean; passed: readonly unknown[]; onRole: (r: Role) => void }) {
  return (
    <ol className="fr-lights" aria-label={role ? `Question ${ROLE_IDS.indexOf(role) + 1} of ${ROLE_IDS.length}` : "The questions"}>
      {ROLE_IDS.map((r) => <li key={r}><button type="button" style={tint(CATS[ROLES[r].c].c)} data-on={answered(r) || undefined} data-passed={passed.includes(r) || undefined} aria-current={r === role ? "step" : undefined} title={ROLES[r].n} aria-label={ROLES[r].q} onClick={() => onRole(r)} /></li>)}
    </ol>
  );
}
