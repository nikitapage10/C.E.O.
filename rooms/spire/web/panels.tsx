import { useEffect, useRef, useState, type FormEvent } from "react";
import { IDEA_STAGES, type Idea, type IdeaStage } from "../../../api/_spire/shape.ts";
import { navigateTo } from "../../../apps/world/src/route.ts";
import { Private } from "@ceo/engine/web/Private.tsx";
import type { UsageReport } from "../../../api/_usage/aggregate.ts";
import { dollars, FLOORS, followersOf, gaugesOf, latest, lineOf, platformName, postKey, postTitle, typical, useFloors, type Floor, type Read, type Show, type Told } from "../data/floors.ts";

/** What is written beside the tower (#1374): the whole of it, the ideas, the show and the costs. Invoices are in InvoicesSection.tsx. */

const n = (v: number) => v.toLocaleString("en-US");

/** A floor that has nothing to show yet, and why. */
export function Quiet({ read }: { read: Read<unknown> }) {
  return <p>{read.state === "wait" ? "Reading…" : read.state === "off" ? "This floor runs on the live Desk only." : "It didn't answer. It tries again by itself in a minute."}</p>;
}

/** The row that was tapped in the tower comes into view. */
function usePicked(pick: string | null) {
  const ref = useRef<HTMLLIElement>(null);
  useEffect(() => ref.current?.scrollIntoView({ block: "nearest" }), [pick]);
  return (id: string) => (id === pick ? { ref, "data-on": true } : {});
}

export function TowerPanel({ told, locked, onGo }: { told: Told; locked: boolean; onGo: (f: Floor) => void }) {
  const rows = FLOORS.flatMap((f) => (f.id === "tower" ? [] : [{ id: f.id, name: f.name, ...lineOf(f.id, told) }]));
  const need = rows.filter((r) => r.needs);
  const reading = !locked && rows.some((r) => r.line === "Reading…");
  return (
    <>
      <h2>{need.length ? (need.length === 1 ? "One floor needs you" : `${need.length} floors need you`) : reading || locked ? "The Spire" : "Nothing needs you"}</h2>
      <ul className="sp-rows sp-floors">
        {rows.map((r) => (
          <li key={r.id}>
            <button type="button" className="sp-name" data-needs={r.needs || undefined} onClick={() => onGo(r.id)}>
              <b>{r.name}</b>
              <span>{locked && r.id !== "invoices" ? "Locked" : <Private>{r.line}</Private>}</span>
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}

/* ── ideas ── */

const STAGE_WORDS: Record<IdeaStage, string> = { spark: "Idea", test: "Trying it", run: "Running", shelf: "Set aside" };
const ASKS = [
  ["pitch", "What it is, and who pays", 500],
  ["cost", "What does it cost to find out?", 240],
  ["first", "What's the first step?", 240],
  ["kill", "What would end it?", 240],
] as const;
const RANK: Record<IdeaStage, number> = { run: 0, test: 1, spark: 2, shelf: 3 };
export const inOrder = (ideas: readonly Idea[]) => [...ideas].sort((a, b) => RANK[a.stage] - RANK[b.stage] || b.addedAt - a.addedAt);

function OneIdea({ idea, onBack }: { idea: Idea; onBack: () => void }) {
  const act = useFloors((s) => s.act);
  const [busy, setBusy] = useState(false);
  const [sure, setSure] = useState(false);
  const [note, setNote] = useState<{ bad: boolean; text: string } | null>(null);
  const [dirty, setDirty] = useState(false);
  const run = async (b: Parameters<typeof act>[0]) => {
    setBusy(true);
    const bad = await act(b);
    setBusy(false);
    setNote(bad ? { bad: true, text: bad } : null);
    return !bad;
  };
  const save = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget), v = (k: string) => String(f.get(k) ?? "").trim();
    if (await run({ action: "edit", id: idea.id, idea: { title: v("title"), pitch: v("pitch"), cost: v("cost"), first: v("first"), kill: v("kill") } })) {
      setDirty(false);
      setNote({ bad: false, text: "Saved." });
    }
  };
  return (
    <>
      <button type="button" className="sp-link" onClick={onBack}>
        All ideas
      </button>
      <h2>
        <Private>{idea.title}</Private>
      </h2>
      <div className="sp-chips" role="group" aria-label="How far it has come">
        {IDEA_STAGES.map((s) => (
          <button key={s} type="button" className="sp-chip" aria-pressed={idea.stage === s} disabled={busy} onClick={() => idea.stage !== s && void run({ action: "edit", id: idea.id, idea: { stage: s } })}>
            {STAGE_WORDS[s]}
          </button>
        ))}
      </div>
      <form onSubmit={(e) => void save(e)} onChange={() => (setDirty(true), setNote(null))} data-private="">
        <label className="sp-field">
          Name
          <input name="title" required maxLength={80} defaultValue={idea.title} autoComplete="off" />
        </label>
        {ASKS.map(([k, ask, max]) => (
          <label key={k} className="sp-field">
            {ask}
            <textarea name={k} rows={2} maxLength={max} defaultValue={idea[k]} />
          </label>
        ))}
        <div className="sp-acts">
          <button type="submit" className="sp-btn is-main" disabled={busy || !dirty}>
            {busy ? "Saving…" : "Save"}
          </button>
          {sure ? (
            <>
              <button type="button" className="sp-btn" disabled={busy} onClick={() => void run({ action: "remove", id: idea.id }).then((ok) => ok && onBack())}>
                Yes, remove it
              </button>
              <button type="button" className="sp-btn is-quiet" onClick={() => setSure(false)}>
                Keep it
              </button>
            </>
          ) : (
            <button type="button" className="sp-btn is-quiet" disabled={busy} onClick={() => setSure(true)}>
              Remove
            </button>
          )}
        </div>
      </form>
      {note && (
        <p role={note.bad ? "alert" : "status"} className={note.bad ? "sp-bad" : "sp-small"}>
          {note.text}
        </p>
      )}
      {!idea.cost && !idea.first && !idea.kill && <p className="sp-small">Each answer builds a storey of its model in the tower.</p>}
    </>
  );
}

export function IdeasPanel({ read, open, onOpen }: { read: Read<Idea[]>; open: string | null; onOpen: (id: string | null) => void }) {
  const act = useFloors((s) => s.act);
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false);
  const [bad, setBad] = useState<string | null>(null);
  if (read.state !== "ready") return <><h2>Ideas</h2><Quiet read={read} /></>;
  const one = open ? read.data.find((i) => i.id === open) : undefined;
  if (one) return <OneIdea key={one.id} idea={one} onBack={() => onOpen(null)} />;
  const all = inOrder(read.data), live = all.filter((i) => i.stage !== "shelf"), aside = all.filter((i) => i.stage === "shelf");
  const add = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setBusy(true);
    const wrong = await act({ action: "add", idea: { title: title.trim() } });
    setBusy(false);
    setBad(wrong);
    if (!wrong) setTitle("");
  };
  const row = (i: Idea) => (
    <li key={i.id} className="sp-row">
      <button type="button" className="sp-name" onClick={() => onOpen(i.id)}>
        <b>
          <Private>{i.title}</Private>
        </b>
        {i.pitch && (
          <span>
            <Private>{i.pitch}</Private>
          </span>
        )}
      </button>
      {(i.stage === "run" || i.stage === "test") && <span className="sp-num">{STAGE_WORDS[i.stage]}</span>}
    </li>
  );
  return (
    <>
      <h2>{live.length ? `${live.length} ${live.length === 1 ? "idea" : "ideas"} standing` : "No ideas yet"}</h2>
      <form className="sp-add" onSubmit={(e) => void add(e)}>
        <input aria-label="A new idea" placeholder="A new idea" maxLength={80} value={title} onChange={(e) => setTitle(e.target.value)} autoComplete="off" />
        <button type="submit" className="sp-btn is-main" disabled={busy || !title.trim()}>
          Add
        </button>
      </form>
      {bad && (
        <p role="alert" className="sp-bad">
          {bad}
        </p>
      )}
      <ul className="sp-rows">{live.map(row)}</ul>
      {aside.length > 0 && (
        <details className="sp-done">
          <summary>{aside.length} set aside</summary>
          <ul className="sp-rows">{aside.map(row)}</ul>
        </details>
      )}
    </>
  );
}

/* ── the show ── */

const when = (at: string) => new Date(at).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "America/Denver" });

export function ShowPanel({ read, pick }: { read: Read<Show>; pick: string | null }) {
  const on = usePicked(pick);
  if (read.state !== "ready") return <><h2>The show</h2><Quiet read={read} /></>;
  const { profiles, posts } = read.data, seen = latest(posts), mid = typical(seen);
  return (
    <>
      <h2>
        <Private>{n(followersOf(profiles))}</Private> followers
      </h2>
      <dl className="sp-facts">
        {profiles.map((p) => (
          <div key={p.platform}>
            <dt>{platformName(p.platform)}</dt>
            <dd>
              <Private>{n(p.followers)}</Private>
            </dd>
          </div>
        ))}
        {mid !== null && (
          <div>
            <dt>Views, a usual post</dt>
            <dd>
              <Private>{n(mid)}</Private>
            </dd>
          </div>
        )}
      </dl>
      {seen.length > 0 && <h3>Latest posts</h3>}
      <ul className="sp-rows">
        {seen.map((p) => {
          const words = (
            <>
              <b>{postTitle(p)}</b>
              <span>
                {platformName(p.platform)}, {when(p.at)}
              </span>
            </>
          );
          return (
            <li key={postKey(p)} className="sp-row" {...on(postKey(p))}>
              <div className="sp-thumb">{p.thumb && <img src={p.thumb} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={(e) => e.currentTarget.remove()} />}</div>
              {p.url ? (
                <a className="sp-name" href={p.url} target="_blank" rel="noopener noreferrer">
                  {words}
                </a>
              ) : (
                <div className="sp-name">{words}</div>
              )}
              <span className="sp-num">
                <Private>{n(p.views)}</Private> {p.views === 1 ? "view" : "views"}
              </span>
            </li>
          );
        })}
      </ul>
      <button type="button" className="sp-btn sp-end" onClick={() => navigateTo("/studio")}>
        Open the Studio
      </button>
    </>
  );
}

/* ── the costs ── */

export function CostsPanel({ read, pick }: { read: Read<UsageReport>; pick: string | null }) {
  const on = usePicked(pick);
  if (read.state !== "ready") return <><h2>Costs</h2><Quiet read={read} /></>;
  const gauges = gaugesOf(read.data);
  return (
    <>
      <h2>
        <Private>{dollars(read.data.month.usd)}</Private> on AI this month
      </h2>
      <p>{gauges.some((g) => g.used >= 0.9) ? "One limit is nearly used up." : "Every limit has room left."}</p>
      <ul className="sp-rows">
        {gauges.map((g) => (
          <li key={g.id} {...on(g.id)}>
            <div className="sp-row">
              <b>{g.label}</b>
              <span className="sp-num">
                <Private>{g.says}</Private>
              </span>
            </div>
            <div className="sp-bar is-thin" data-hot={g.used >= 0.9 || undefined}>
              <i style={{ width: `${Math.min(1, g.used) * 100}%` }} />
            </div>
          </li>
        ))}
      </ul>
      <button type="button" className="sp-btn sp-end" onClick={() => navigateTo("/boiler/tokenomics")}>
        Open Tokenomics
      </button>
    </>
  );
}
