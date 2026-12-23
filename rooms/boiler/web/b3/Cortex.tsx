import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { Private } from "@ceo/engine/web/Private.tsx";
import { useDeskAuth } from "@ceo/engine/web/signin.ts";
import { listen, type Listener } from "@ceo/desk/roomvoice/roomVoice.ts";
import { dayLabel, historyMonths, loadConversation, loadHistory, timeLabel, viaLabel, type ChatConversation, type ChatSummary } from "@ceo/desk/skippy/callHistory.ts";
import { DESK_SUBMINDS, SUBMINDS } from "@ceo/engine/lore";
import { addNote, forget, kindOf, loadCortex, readPage, removeNote, saveCore, secs, setNoteState, settleFact, sparRound, timeline, typicalMs, useCortex, type Mind, type MindFact, type MindNote, type MindPage, type MindStep, type MindTrace, type SparRound } from "../../data/cortex.ts";
import { usd } from "../../data/tokenomics.ts";
import { scrub, useShowcase } from "../b2/showcase.ts";
import { Al, Dash, HBars, Kpi, Legend, Meter, PAL, Pnl, RED, Row2, Seg } from "./ui.tsx";
import "./cortex.css";

/**
 * The Cortex (2026-12-23): the inside of Skippy's head. What Nikita told him to do, how his last answers came together and
 * how long each part took, what he knows and what he only thinks he knows, the conversations, and everything he can do.
 * All of it is behind the passkey, and Showcase shows the abilities and the times only.
 */

const ACCENT = PAL.violet;
const STEP_COL: Record<MindStep["kind"], string> = { prep: PAL.slate, model: PAL.violet, tool: PAL.gold, web: PAL.sky };
const VIA: Record<MindTrace["via"], string> = { desk: "Typed", phone: "Phone", room: "Out loud", call: "Call" };
const whoOf = (room: string | undefined) => SUBMINDS.find((m) => m.room === room) ?? DESK_SUBMINDS.find((m) => m.room === room);
const ROOM: Record<string, string> = { today: "Everywhere", boiler: "Boiler Room" };
const roomName = (id: string) => ROOM[id] ?? id.charAt(0).toUpperCase() + id.slice(1);
const when = (iso: string) => `${dayLabel(iso)}, ${new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`;

export function CortexDash() {
  const { status, mind, said } = useCortex();
  const auth = useDeskAuth((s) => s.auth.status);
  const signIn = useDeskAuth((s) => s.signIn);
  const showcase = useShowcase((s) => s.on);
  useEffect(() => {
    if (auth === "in") void loadCortex();
  }, [auth]);

  if (!mind || auth !== "in") {
    const out = auth === "out" || status === "signed-out";
    return (
      <Dash name="Cortex" accent={ACCENT} h="Skippy's mind." em={out ? "Locked." : status === "failed" ? "Not answering." : "Opening."} sub="What he knows, how he thinks, and what you've told him to do." kpis={[]}>
        <Pnl title={out ? "Behind your passkey" : status === "failed" ? "Couldn't read it" : "Reading"} a={ACCENT}>
          <p className="note big">{out ? "Sign in to look inside." : status === "failed" ? "The private store didn't answer." : "One moment."}</p>
          {out ? <button type="button" className="fx cx-go" onClick={() => void signIn()}>Sign in</button> : status === "failed" ? <button type="button" className="fx cx-go" onClick={() => void loadCortex()}>Try again</button> : null}
        </Pnl>
      </Dash>
    );
  }
  return <Inside mind={mind} said={said} showcase={showcase} />;
}

function Inside({ mind, said, showcase }: { mind: Mind; said: string; showcase: boolean }) {
  const { facts, notes, traces, tools, spend } = mind;
  const unsure = facts.filter((f) => !f.sure);
  const rules = notes.filter((n) => n.kind === "rule");
  const waiting = notes.filter((n) => n.kind === "request" && n.state !== "done");
  const typical = typicalMs(traces);
  const lessons = notes.filter((n) => n.kind === "lesson");
  return (
    <Dash
      name="Cortex"
      accent={ACCENT}
      h="Skippy's mind."
      em={unsure.length ? `${unsure.length} ${unsure.length === 1 ? "thing" : "things"} to confirm.` : "Nothing to confirm."}
      sub="What he knows, how he thinks, and what you've told him to do."
      kpis={[
        <Kpi key="f" i={0} label="To confirm" value={String(unsure.length + lessons.length)} sub={unsure.length + lessons.length ? "his questions for you, just below" : "nothing waiting on you"} c={PAL.amber} />,
        <Kpi key="r" i={1} label="Your rules" value={String(rules.length)} sub="followed in every answer" c={PAL.teal} />,
        <Kpi key="t" i={2} label="Typical answer" value={typical === null ? "–" : secs(typical)} sub={traces.length ? `middle of the last ${traces.length}` : "no answers recorded yet"} c={PAL.violet} mv={traces.length ? <Speeds traces={traces} /> : null} what="How long an answer takes, from your words reaching Skippy to his words coming back. The time to say it out loud isn't in it." />,
        <Kpi key="s" i={3} label="This month" value={showcase ? "$ —" : spend ? usd(spend.spentUsd) : "–"} sub={spend ? `${spend.calls} calls` : "not read"} c={PAL.mint} tone={spend?.state === "capped" ? "red" : spend?.state === "warn" ? "amber" : ""} mv={spend && !showcase ? <Meter n={spend.spentUsd} max={spend.capUsd} c={PAL.mint} lo="$0" hi={`$${spend.capUsd} cap`} mark={spend.warnUsd} /> : null} />,
      ]}
    >
      {/* Three things, in the order he uses them (Nikita, 2026-12-23: "it should be pretty intuitive for me to be able to
          improve his model"): what Skippy needs from him, teaching him, and the log of what he did. The rest is folded. */}
      {showcase ? (
        <Pnl title="Personal" a={ACCENT}>
          <p className="note big">What he knows, the conversations and the rules are hidden in Showcase.</p>
        </Pnl>
      ) : (
        <>
          {unsure.length + lessons.length ? (
            <>
              <Head n="1" title="He needs you" sub="Things he worked out by himself. Say yes, fix them, or throw them out." />
              <Lessons lessons={lessons} />
              {unsure.length ? <Knows facts={unsure} title="Did he get these right?" sub="confirm, correct or forget each one" /> : null}
            </>
          ) : null}
          <Head n={unsure.length + lessons.length ? "2" : "1"} title="Teach him" sub="Say a rule and he follows it from the next answer on. Ask for something he can't do and it gets built." />
          <Tell rules={rules} requests={notes.filter((n) => n.kind === "request")} said={said} />
          <Spar />
          <Head n={unsure.length + lessons.length ? "3" : "2"} title="What he did" sub="Every answer, step by step, and every conversation, kept for good." />
        </>
      )}
      <Answers traces={traces} hidden={showcase} />
      {showcase ? null : <Conversations />}
      <details className="cx-more">
        <summary>
          <b>Under the hood</b>
          <small>his notebook, everything he knows, and what he can do</small>
        </summary>
        {showcase ? null : (
          <Row2>
            <Knows facts={facts} />
            <Card core={mind.core} pages={mind.pages} recent={mind.recent} tidiedAt={mind.tidiedAt} />
          </Row2>
        )}
        <Abilities mind={mind} showcase={showcase} />
      </details>
    </Dash>
  );
}

/** A numbered heading over one of the page's three parts. */
function Head({ n, title, sub }: { n: string; title: string; sub: string }) {
  return (
    <div className="cx-head">
      <i>{n}</i>
      <div>
        <h3>{title}</h3>
        <p>{sub}</p>
      </div>
    </div>
  );
}

/** The last answers as bars, oldest to newest, so a slow stretch shows. */
function Speeds({ traces }: { traces: MindTrace[] }) {
  const last = traces.slice(0, 28).reverse();
  const top = Math.max(...last.map((t) => t.ms));
  return (
    <div className="cx-speeds" aria-hidden="true">
      {last.map((t, i) => (
        <i key={i} style={{ height: `${Math.max(8, (t.ms / top) * 100)}%` }} />
      ))}
    </div>
  );
}

/* ── Telling him ── */

const QUIET_MS = 2_200;

function Tell({ rules, requests, said }: { rules: MindNote[]; requests: MindNote[]; said: string }) {
  const [text, setText] = useState("");
  const [kind, setKind] = useState<MindNote["kind"]>("rule");
  const [hearing, setHearing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [miss, setMiss] = useState("");
  const ear = useRef<Listener | null>(null);
  const quiet = useRef<ReturnType<typeof setTimeout>>(undefined);
  const words = (w: string) => {
    setText(w);
    setKind(kindOf(w));
  };
  const finish = async () => {
    clearTimeout(quiet.current);
    const l = ear.current;
    ear.current = null;
    if (!l) return;
    const got = await l.finish();
    setHearing(false);
    if ("text" in got) words(got.text);
    else setMiss("clip" in got ? "This browser can't write down speech. Type it instead." : "none" in got ? "I didn't catch anything." : "The microphone didn't start. Check it's allowed for this site.");
  };
  const talk = () => {
    if (ear.current) return void finish();
    setMiss("");
    setHearing(true);
    ear.current = listen(
      (w) => {
        words(w);
        clearTimeout(quiet.current);
        quiet.current = setTimeout(() => void finish(), QUIET_MS);
      },
      () => void finish(),
    );
  };
  useEffect(
    () => () => {
      clearTimeout(quiet.current);
      ear.current?.cancel();
    },
    [],
  );
  const save = async () => {
    if (!text.trim() || busy) return;
    setBusy(true);
    if (await addNote(kind, text.trim())) setText("");
    setBusy(false);
  };
  const open = requests.filter((r) => r.state !== "done");
  const done = requests.length - open.length;
  return (
    <Pnl title="Tell Skippy" sub="a rule he follows from now on, or something you want him to be able to do" a={PAL.teal}>
      <form
        className="cx-tell"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <button type="button" className="cx-mic" data-on={hearing || undefined} onClick={talk} aria-pressed={hearing} aria-label={hearing ? "Stop listening" : "Say it"}>
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true">
            <path d="M12 4a2.5 2.5 0 0 0-2.5 2.5v5a2.5 2.5 0 0 0 5 0v-5A2.5 2.5 0 0 0 12 4zM6.5 11.5a5.5 5.5 0 0 0 11 0M12 17v3" />
          </svg>
        </button>
        <input value={text} maxLength={280} onChange={(e) => setText(e.target.value)} placeholder={hearing ? "Listening" : "Keep it to one sentence in the morning"} aria-label="What to tell Skippy" />
        <div className="chips" role="group" aria-label="What it is">
          <button type="button" className={kind === "rule" ? "on" : ""} aria-pressed={kind === "rule"} onClick={() => setKind("rule")}>
            Rule
          </button>
          <button type="button" className={kind === "request" ? "on" : ""} aria-pressed={kind === "request"} onClick={() => setKind("request")}>
            Request
          </button>
        </div>
        <button type="submit" className="fx" disabled={!text.trim() || busy}>
          Save
        </button>
      </form>
      {said || miss ? (
        <p className="cx-said" role="status">
          {said || miss}
        </p>
      ) : null}
      <div className="cx-two">
        <div>
          <div className="sub2">Rules</div>
          {rules.length ? rules.map((r) => <Al key={r.id} c={PAL.teal} title={r.text} line={`since ${dayLabel(r.at).toLowerCase()}`} right={<Drop onDrop={() => removeNote(r.id)} what="rule" />} />) : <p className="note big">None yet. Say one here, or tell Skippy "from now on" anywhere.</p>}
        </div>
        <div>
          <div className="sub2">Requests</div>
          {open.length ? (
            open.map((r) => (
              <Al
                key={r.id}
                c={r.state === "building" ? PAL.amber : PAL.sky}
                title={r.text}
                line={r.state === "building" ? "being built" : `waiting since ${dayLabel(r.at).toLowerCase()}`}
                right={
                  <span className="cx-acts">
                    <button type="button" className="ghost" onClick={() => void setNoteState(r.id, "done")}>
                      Done
                    </button>
                    <Drop onDrop={() => removeNote(r.id)} what="request" />
                  </span>
                }
              />
            ))
          ) : (
            <p className="note big">Nothing waiting.</p>
          )}
          {done ? <p className="note">{done} done</p> : null}
        </div>
      </div>
    </Pnl>
  );
}

/** Taking something off asks once, in place. */
function Drop({ onDrop, what, word = "Remove" }: { onDrop: () => Promise<boolean>; what: string; word?: string }) {
  const [sure, setSure] = useState(false);
  useEffect(() => {
    if (!sure) return;
    const t = setTimeout(() => setSure(false), 4_000);
    return () => clearTimeout(t);
  }, [sure]);
  return (
    <button type="button" className="ghost cx-drop" data-sure={sure || undefined} onClick={() => (sure ? void onDrop() : setSure(true))} aria-label={sure ? `Yes, ${word.toLowerCase()} this ${what}` : `${word} this ${what}`}>
      {sure ? "Sure?" : word}
    </button>
  );
}

/* ── How he answered ── */

function Answers({ traces, hidden }: { traces: MindTrace[]; hidden: boolean }) {
  const [at, setAt] = useState(0);
  const t = traces[Math.min(at, traces.length - 1)];
  // Where the time goes across them all, by kind of step.
  const by = useMemo(() => {
    const sum = { model: 0, tool: 0, web: 0, prep: 0 };
    for (const x of traces) for (const s of x.steps) sum[s.kind] += s.ms;
    return sum;
  }, [traces]);
  if (!t)
    return (
      <Pnl title="How he answered" a={ACCENT}>
        <p className="note big">Ask Skippy anything, and the steps of his answer show here.</p>
      </Pnl>
    );
  const who = whoOf(t.room);
  const slowest = Math.max(...t.steps.map((s) => s.ms));
  const n = traces.length;
  return (
    <Row2>
      <Pnl
        title="How he answered"
        sub={`${when(t.at)} · ${VIA[t.via]}${who ? ` · ${who.name}` : ""}`}
        a={ACCENT}
        cls="grow"
        right={
          <div className="cx-total">
            <b>{secs(t.ms)}</b>
            {hidden ? null : <small>{t.usd >= 0.005 ? usd(t.usd) : t.usd > 0 ? "under 1¢" : "free"}</small>}
          </div>
        }
      >
        <p className="cx-q">{hidden ? "Hidden in Showcase" : t.q ? <Private>{t.q}</Private> : "Your words weren't kept for this one."}</p>
        <div className="cx-flow">
          {timeline(t).map(({ step, from, share }, i) => (
            <div key={i} data-slow={step.ms === slowest || undefined}>
              <span>{step.kind === "prep" ? "Getting ready" : scrub(step.name, hidden)}{step.ok ? "" : " (didn't work)"}</span>
              <em>
                <b style={{ left: `${from * 100}%`, width: `${Math.max(0.6, share * 100)}%`, "--c": step.ok ? STEP_COL[step.kind] : RED, "--d": `${i * 0.07}s` } as CSSProperties} />
              </em>
              <small>{secs(step.ms)}</small>
            </div>
          ))}
        </div>
        <Legend items={[[PAL.slate, "Getting ready"], [PAL.violet, "Thinking"], [PAL.gold, "Using a tool"], [PAL.sky, "Searching the web"]]} />
      </Pnl>
      <Pnl title="Recent answers" sub="pick one to see its steps" a={ACCENT} cls="side2">
        <div className="cx-list">
          {traces.slice(0, 30).map((x, i) => (
            <button type="button" key={`${x.at}${i}`} aria-pressed={x === t} onClick={() => setAt(i)}>
              <span>{hidden ? VIA[x.via] : x.q ? <Private>{x.q}</Private> : "Words not kept"}</span>
              <small>{secs(x.ms)}</small>
            </button>
          ))}
        </div>
        <div className="sub2">Where the time goes, on average</div>
        <HBars items={[["Thinking", by.model / n, PAL.violet], ["Using tools", by.tool / n, PAL.gold], ["Searching", by.web / n, PAL.sky], ["Getting ready", by.prep / n, PAL.slate]]} fmt={(ms) => (ms ? secs(ms) : "none")} />
      </Pnl>
    </Row2>
  );
}

/* ── What he knows ── */

const SHOWN = 8;

function Knows({ facts, title = "What he knows", sub = "the ones he worked out himself come first, for you to confirm" }: { facts: MindFact[]; title?: string; sub?: string }) {
  const [find, setFind] = useState("");
  const [all, setAll] = useState(false);
  const newest = useMemo(() => [...facts].sort((a, b) => Number(a.sure) - Number(b.sure) || Date.parse(b.at) - Date.parse(a.at)), [facts]);
  const want = find.trim().toLowerCase();
  const hits = want ? newest.filter((f) => `${f.text} ${f.topic}`.toLowerCase().includes(want)) : newest;
  const shown = all || want ? hits : hits.slice(0, SHOWN);
  return (
    <Pnl title={title} sub={sub} a={PAL.gold} cls="grow" right={facts.length > SHOWN ? <input className="cx-find" type="search" value={find} onChange={(e) => setFind(e.target.value)} placeholder="Find" aria-label="Find a fact" /> : null}>
      <Private as="div" block>
        {shown.map((f) => (
          <FactRow key={f.id} f={f} />
        ))}
        {!facts.length ? <p className="note big">Nothing yet. Tell Skippy "remember that" and it lands here.</p> : !hits.length ? <p className="note big">Nothing matches.</p> : null}
      </Private>
      {!want && hits.length > SHOWN ? (
        <button type="button" className="op" onClick={() => setAll(!all)}>
          {all ? "Show fewer" : `Show all ${hits.length}`}
        </button>
      ) : null}
    </Pnl>
  );
}

function FactRow({ f }: { f: MindFact }) {
  const [text, setText] = useState<string | null>(null);
  if (text !== null)
    return (
      <form
        className="cx-edit"
        onSubmit={(e) => {
          e.preventDefault();
          void settleFact(f.id, text).then((ok) => ok && setText(null));
        }}
      >
        <input autoFocus value={text} maxLength={400} onChange={(e) => setText(e.target.value)} aria-label="The fact, corrected" />
        <button type="submit" className="fx" disabled={!text.trim()}>
          Save
        </button>
        <button type="button" className="ghost" onClick={() => setText(null)}>
          Cancel
        </button>
      </form>
    );
  return (
    <Al
      c={f.sure ? PAL.gold : PAL.amber}
      title={f.text}
      line={`${f.topic} · ${dayLabel(f.at).toLowerCase()}${f.sure ? "" : " · he thinks so"}`}
      right={
        <span className="cx-acts">
          {f.sure ? null : (
            <button type="button" className="fx" onClick={() => void settleFact(f.id)}>
              Right
            </button>
          )}
          <button type="button" className="ghost" onClick={() => setText(f.text)}>
            Fix
          </button>
          <Drop onDrop={() => forget(f.id)} what="fact" word="Forget" />
        </span>
      }
    />
  );
}

/** Lessons: rules the upkeep pass drew from his conversations. Nothing changes until he keeps one. */
function Lessons({ lessons }: { lessons: MindNote[] }) {
  const [busy, setBusy] = useState("");
  if (!lessons.length) return null;
  const keep = async (l: MindNote) => {
    setBusy(l.id);
    if (await addNote("rule", l.text)) await removeNote(l.id);
    setBusy("");
  };
  return (
    <Pnl title="Lessons from your conversations" sub="what he thinks he should do differently; keep one and it becomes a rule" a={PAL.gold}>
      <Private as="div" block className="cx-lessons">
        {lessons.map((l) => (
          <div key={l.id}>
            <p>{l.text}</p>
            <span>
              <button type="button" className="op" disabled={busy === l.id} onClick={() => void keep(l)}>
                Keep as a rule
              </button>
              <button type="button" className="op" disabled={busy === l.id} onClick={() => void removeNote(l.id)}>
                Not this
              </button>
            </span>
          </div>
        ))}
      </Private>
    </Pnl>
  );
}

/** Sparring: one ask, two ways he could answer it, and the one Nikita taps becomes a rule. */
function Spar() {
  const [ask, setAsk] = useState("");
  const [round, setRound] = useState<SparRound | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [score, setScore] = useState({ rounds: 0, kept: 0 });
  const go = async () => {
    setBusy(true);
    setNote("");
    const got = await sparRound(ask);
    setBusy(false);
    if (typeof got === "string") return setNote(got);
    setRound(got);
    setAsk("");
    setScore((s) => ({ ...s, rounds: s.rounds + 1 }));
  };
  const pick = async (side: SparRound["a"]) => {
    setBusy(true);
    const ok = await addNote("rule", side.rule);
    setBusy(false);
    if (!ok) return setNote("That one didn't save.");
    setScore((s) => ({ ...s, kept: s.kept + 1 }));
    setNote(`Lesson learned: ${side.rule}`);
    setRound(null);
  };
  return (
    <Pnl title="Sparring" sub="throw him a line, he answers it two ways, and the one you tap becomes how he talks" a={PAL.sand}>
      <form
        className="cx-tell"
        onSubmit={(e) => {
          e.preventDefault();
          void go();
        }}
      >
        <input value={ask} maxLength={200} onChange={(e) => setAsk(e.target.value)} placeholder="Throw your own line, or leave it empty for a surprise" aria-label="A line to throw at Skippy" />
        <button type="submit" className="fx" disabled={busy}>
          {busy && !round ? "Winding up" : round ? "Next round" : "Spar"}
        </button>
      </form>
      {score.rounds ? (
        <p className="cx-score">
          Round {score.rounds} · {score.kept} {score.kept === 1 ? "lesson" : "lessons"} learned
        </p>
      ) : null}
      {round ? (
        <div className="cx-spar">
          <p className="cx-ask">
            <small>You · this round is about {round.about}</small>
            {round.ask}
          </p>
          <div className="cx-ring">
            {[round.a, round.b].map((side, i) => (
              <button key={i} type="button" disabled={busy} onClick={() => void pick(side)}>
                <small>{i ? "B" : "A"}</small>
                <span>{side.text}</span>
                <em>{side.rule}</em>
              </button>
            ))}
          </div>
          <button type="button" className="ghost" disabled={busy} onClick={() => void go()}>
            Neither, go again
          </button>
        </div>
      ) : null}
      {note ? (
        <p className="cx-said" role="status">
          {note}
        </p>
      ) : null}
    </Pnl>
  );
}

function Card({ core, pages, recent, tidiedAt }: { core: string; pages: MindPage[]; recent: string; tidiedAt: string | null }) {
  const [text, setText] = useState(core);
  const [open, setOpen] = useState<{ id: string; body: string | null } | null>(null);
  useEffect(() => setText(core), [core]);
  const show = async (id: string) => {
    if (open?.id === id) return setOpen(null);
    setOpen({ id, body: null });
    const body = (await readPage(id)) ?? "This page didn't open.";
    setOpen((o) => (o?.id === id ? { id, body } : o));
  };
  return (
    <Pnl title="Notebook" sub={tidiedAt ? `the card he reads before every answer, the last few days, then his pages · tidied ${when(tidiedAt).toLowerCase()}` : "the card he reads before every answer, then his pages"} a={PAL.sand} cls="side2">
      <Private as="div" block>
        <textarea className="cx-card" value={text} rows={7} maxLength={1500} onChange={(e) => setText(e.target.value)} aria-label="The card he reads before every answer" />
        {text !== core ? (
          <span className="cx-acts">
            <button type="button" className="fx" onClick={() => void saveCore(text)}>
              Save card
            </button>
            <button type="button" className="ghost" onClick={() => setText(core)}>
              Undo
            </button>
          </span>
        ) : null}
        {recent ? (
          <div className="cx-lately">
            <b>The last few days</b>
            <p>{recent}</p>
          </div>
        ) : null}
        <div className="cx-pages" tabIndex={0} aria-label="His pages">
          {pages.map((p) => (
            <div key={p.id}>
              <button type="button" aria-expanded={open?.id === p.id} onClick={() => void show(p.id)}>
                <b>
                  {p.title} <i>{p.topic}</i>
                </b>
                <small>{p.summary}</small>
              </button>
              {open?.id === p.id ? (
                <>
                  <p>{open.body ?? "Opening."}</p>
                  <span className="cx-acts">
                    <button type="button" className="ghost" onClick={() => void forget(p.id)}>
                      Forget this page
                    </button>
                  </span>
                </>
              ) : null}
            </div>
          ))}
          {!pages.length ? <p className="note big">No pages yet.</p> : null}
        </div>
      </Private>
    </Pnl>
  );
}

/* ── Conversations ── */

const monthLabel = (m: string) => new Date(`${m}-15T12:00:00Z`).toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" });

function Conversations() {
  const [list, setList] = useState<ChatSummary[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState<ChatConversation | null>(null);
  const [more, setMore] = useState(false);
  // "" is the recent days; a month ("2026-11") reads that month of the archive that is never trimmed.
  const [month, setMonth] = useState("");
  const [months, setMonths] = useState<string[]>([]);
  useEffect(() => {
    let on = true;
    setList(null);
    setOpen(null);
    setFailed(false);
    void loadHistory(fetch, month || undefined).then((got) => {
      if (!on) return;
      if (got.ok) setList(got.value);
      else setFailed(true);
      if (!month) setMonths(historyMonths());
    });
    return () => {
      on = false;
    };
  }, [month]);
  const show = async (c: ChatSummary) => {
    if (open?.id === c.id) return setOpen(null);
    const got = await loadConversation(c.id, fetch, month || undefined);
    if (got.ok) setOpen(got.value);
  };
  const shown = more ? list : list?.slice(0, 9);
  return (
    <Pnl title="Conversations" sub="every way you've talked to him, newest first" a={PAL.sky}>
      {months.length > 0 ? (
        <div className="cx-months" role="group" aria-label="Which conversations">
          <button type="button" className="op" aria-pressed={!month} onClick={() => setMonth("")}>
            Recent
          </button>
          {months.map((m) => (
            <button key={m} type="button" className="op" aria-pressed={month === m} onClick={() => setMonth(m)}>
              {monthLabel(m)}
            </button>
          ))}
        </div>
      ) : null}
      {failed ? <p className="note big">The conversations didn't load.</p> : !list ? <p className="note big">Reading.</p> : !list.length ? <p className="note big">None yet.</p> : null}
      <Private as="div" block className="cx-convs">
        {shown?.map((c) => (
          <div key={c.id} data-open={open?.id === c.id || undefined}>
            <button type="button" aria-expanded={open?.id === c.id} onClick={() => void show(c)}>
              <small>
                {dayLabel(c.at)} {timeLabel(c.at)} · {viaLabel(c)} · {c.turns} {c.turns === 1 ? "turn" : "turns"}
              </small>
              <b>{c.first || "A call"}</b>
            </button>
            {open?.id === c.id ? (
              <div className="cx-lines">
                {open.lines.map((l, i) => (
                  <div key={i}>
                    {l.q ? <p className="is-you">{l.q}</p> : null}
                    {l.a ? <p>{l.a}</p> : null}
                  </div>
                ))}
              </div>
            ) : null}
          </div>
        ))}
      </Private>
      {list && list.length > 9 ? (
        <button type="button" className="op" onClick={() => setMore(!more)}>
          {more ? "Show fewer" : `Show all ${list.length}`}
        </button>
      ) : null}
    </Pnl>
  );
}

/* ── What he can do ── */

function Abilities({ mind, showcase }: { mind: Mind; showcase: boolean }) {
  const rooms = useMemo(() => {
    const by = new Map<string, Mind["tools"]>();
    for (const t of mind.tools) by.set(t.room, [...(by.get(t.room) ?? []), t]);
    return [...by].sort((a, b) => b[1].length - a[1].length);
  }, [mind.tools]);
  return (
    <Pnl title="Abilities" sub="everything he can look at or do, by room" a={PAL.sand} right={<Legend items={[[PAL.sky, "Looks"], [PAL.gold, "Does"], [PAL.amber, "Asks you first"]]} />}>
      <div className="cx-abil">
        {rooms.map(([room, tools]) => (
          <div key={room} style={{ "--c": whoOf(room)?.colour ?? PAL.gold } as CSSProperties}>
            <b>
              {roomName(room)}
              <small>{tools.length}</small>
            </b>
            <ul>
              {tools.map((t) => (
                <li key={t.name} style={{ "--c": t.tap ? PAL.amber : t.effect === "read" ? PAL.sky : PAL.gold } as CSSProperties}>
                  {scrub(t.title, showcase)}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </Pnl>
  );
}
