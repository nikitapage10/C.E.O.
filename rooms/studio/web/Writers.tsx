import { Fragment, useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { DOC_TABS, inline, lineParts, loadWriters, mark, mixLength, pickDrifted, pickedOf, pickTag, rowsOf, sceneOptions, sections, when, type Block, type DocId, type Inline, type Row, type Script, type WriterMark, type WritersView } from "../data/writers.ts";

/**
 * The Writer's Desk (#1297): its own corner of the Studio, apart from the edit desk, where a chapter is workshopped
 * before it's voiced (Nikita, 2026-12-01: "a writer's desk… where we workshop… the planning ideas, the writing, the
 * script"). Takes lays each chapter's takes side by side, one row per beat: tap a take to pick it, lock a line you're
 * sure of, ask for a rewrite of a row, leave a note, and pick the A/B/C staging of each scene; the Mix reads the picks
 * back in order. Rulebook, Backlog and Schedule are the Director's own files, read-only, folded by section. On a phone
 * each beat is a card with a chip per take. Everything is the server's: a mark shows once it's kept.
 */

type Tab = "takes" | DocId;
const TABS: { id: Tab; t: string }[] = [{ id: "takes", t: "Takes" }, ...DOC_TABS];

export function Writers({ phone, ideas }: { phone: boolean; ideas?: ReactNode }) {
  const [view, setView] = useState<WritersView | null>(null);
  const [down, setDown] = useState(false);
  const [tab, setTab] = useState<Tab | "ideas">("takes");
  const [ep, setEp] = useState<string | null>(null);
  const [said, setSaid] = useState<string | null>(null);

  const read = useCallback(() => {
    void loadWriters().then((l) => {
      if (l.state !== "ready") return setDown(true);
      setDown(false);
      setView(l.view);
    });
  }, []);
  useEffect(() => {
    read();
    const t = window.setInterval(read, 90_000);
    return () => window.clearInterval(t);
  }, [read]);
  useEffect(() => {
    if (!said) return;
    const t = window.setTimeout(() => setSaid(null), 6_000);
    return () => window.clearTimeout(t);
  }, [said]);

  // The newest chapter opens first.
  const scripts = useMemo(() => [...(view?.scripts ?? [])].sort((a, b) => chapterOf(b) - chapterOf(a) || b.at - a.at), [view]);
  const script = scripts.find((s) => s.episode === ep) ?? scripts[0];

  const send = async (m: WriterMark) => {
    const got = await mark(m);
    if ("why" in got) {
      setSaid(got.why);
      read();
      return;
    }
    setView((v) => (v ? { ...v, scripts: v.scripts.map((s) => (s.episode === got.script.episode ? got.script : s)) } : v));
  };

  const tabs = ideas ? [...TABS.slice(0, 1), { id: "ideas" as const, t: "Ideas" }, ...TABS.slice(1)] : TABS;
  const doc = tab !== "takes" && tab !== "ideas" ? view?.docs.find((d) => d.id === tab) : undefined;

  return (
    <div className="sx wd" data-phone={phone || undefined}>
      <header className="sx-bar wd-bar">
        <b className="sx-k">Writer's desk</b>
        <nav className="wd-tabs" role="tablist" aria-label="Writer's desk">
          {tabs.map((t) => (
            <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}>
              {t.t}
            </button>
          ))}
        </nav>
      </header>
      {said && (
        <p className="wd-said" role="status">
          {said}
        </p>
      )}
      <div className="wd-body">
        {tab === "ideas" ? (
          ideas
        ) : !view ? (
          <p className="sx-empty">{down ? "The writer's desk is out of reach right now. It'll try again shortly." : "Opening the writer's desk…"}</p>
        ) : tab === "takes" ? (
          script ? (
            <Takes key={script.episode} script={script} scripts={scripts} setEp={setEp} phone={phone} send={send} />
          ) : (
            <p className="sx-empty">No takes on the desk yet. The Director puts each chapter's takes here as it writes them.</p>
          )
        ) : doc ? (
          <Doc markdown={doc.markdown} at={doc.at} />
        ) : (
          <p className="sx-empty">The Director hasn't put this one on the desk yet.</p>
        )}
      </div>
    </div>
  );
}

const chapterOf = (s: Script) => Number(/\d+/.exec(s.episode)?.[0] ?? 0);

function Takes({ script: s, scripts, setEp, phone, send }: { script: Script; scripts: Script[]; setEp: (id: string) => void; phone: boolean; send: (m: WriterMark) => Promise<void> }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ key: string; kind: "note" | "revise" } | null>(null);
  const [showMix, setShowMix] = useState(false);
  const rows = useMemo(() => rowsOf(s), [s]);
  const takes = s.takes.filter((t) => !s.off.includes(t.n));
  const { picked, of } = pickedOf(s);
  const len = mixLength(s);

  const go = async (key: string, m: WriterMark) => {
    setBusy(key);
    await send(m);
    setBusy(null);
  };
  const pick = (key: string, n: number) => void go(key, { action: "script-pick", episode: s.episode, key, n: typeof s.picks[key]?.n === "number" && s.picks[key]!.n === n ? null : n });
  const toggleTake = (n: number) => {
    const off = s.off.includes(n) ? s.off.filter((x) => x !== n) : [...s.off, n];
    if (off.length < s.takes.length) void go("off", { action: "script-off", episode: s.episode, off });
  };
  const tools = (key: string) => <RowTools s={s} k={key} busy={busy === key} editing={editing?.key === key ? editing.kind : null} setEditing={(kind) => setEditing(kind ? { key, kind } : null)} go={go} />;

  return (
    <div className="wd-takes">
      <div className="wd-head">
        {scripts.length > 1 && (
          <div className="sx-eps wd-eps" role="group" aria-label="Chapters">
            {scripts.map((x) => (
              <button key={x.episode} type="button" aria-pressed={x.episode === s.episode} onClick={() => setEp(x.episode)}>
                {chapterOf(x) ? `Ch ${chapterOf(x)}` : x.title}
              </button>
            ))}
          </div>
        )}
        <h3 className="wd-title">
          {s.title}
          <small>
            Round {s.v} · {when(s.at)}
          </small>
        </h3>
        <p className="wd-count">
          <b>
            {picked}/{of}
          </b>{" "}
          lines picked{len.words ? ` · about ${Math.floor(len.secs / 60)}:${String(len.secs % 60).padStart(2, "0")} read` : ""}
          {s.runtime ? <span> · Aim: {s.runtime}</span> : null}
        </p>
        <div className="wd-chips" role="group" aria-label="Takes shown">
          {s.takes.map((t) => (
            <button key={t.n} type="button" aria-pressed={!s.off.includes(t.n)} title={t.note} onClick={() => toggleTake(t.n)}>
              Take {t.n}
              {t.note && !phone ? <small>{t.note}</small> : null}
            </button>
          ))}
          <button type="button" className="wd-mixbtn" aria-pressed={showMix} onClick={() => setShowMix((x) => !x)}>
            {showMix ? "Back to the takes" : "Read the mix"}
          </button>
        </div>
      </div>

      {showMix ? (
        <MixView s={s} />
      ) : phone ? (
        <ol className="wd-cards">
          {rows.map((r) => (
            <BeatCard key={r.key} s={s} r={r} takes={takes} busy={busy === r.key} pick={pick} tools={tools(r.key)} />
          ))}
        </ol>
      ) : (
        <div className="wd-scroll">
          <table className="wd-table" style={{ ["--n" as string]: takes.length }}>
            <thead>
              <tr>
                <th className="wd-beat">Line</th>
                {takes.map((t) => (
                  <th key={t.n}>
                    Take {t.n}
                    {t.note ? <small>{t.note}</small> : null}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const p = s.picks[r.key];
                const locked = s.locks.includes(r.key);
                const head = (
                  <th className="wd-beat" data-locked={locked || undefined}>
                    <b>{r.kind === "beat" ? r.i + 1 : "🎬"}</b>
                    <span>{r.kind === "beat" ? r.key : r.scene.label}</span>
                    {p ? <em className="wd-tag">{locked ? "🔒 " : "✓ "}{pickTag(r.key, p)}</em> : null}
                    {tools(r.key)}
                  </th>
                );
                if (r.kind === "scene") {
                  const opts = sceneOptions(r.scene);
                  return (
                    <tr key={r.key} className="wd-scene">
                      {head}
                      <td colSpan={takes.length}>
                        <div className="wd-opts">
                          {opts.map((o, j) => (
                            <button key={j} type="button" className="wd-opt" aria-pressed={p?.n === j + 1} disabled={locked || busy === r.key} onClick={() => pick(r.key, j + 1)}>
                              {opts.length > 1 && <b>{String.fromCharCode(65 + j)}</b>} {o}
                            </button>
                          ))}
                        </div>
                        <Kept s={s} k={r.key} />
                      </td>
                    </tr>
                  );
                }
                return (
                  <tr key={r.key}>
                    {head}
                    {takes.map((t) => {
                      const text = t.lines[r.i] ?? "";
                      return (
                        <td key={t.n} aria-pressed={p?.n === t.n} data-locked={locked || undefined}>
                          <button type="button" className="wd-cell" disabled={locked || busy === r.key || !text} onClick={() => pick(r.key, t.n)}>
                            <Line text={text} />
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
              {rows.some((r) => r.kind === "beat" && pickDrifted(s, r.key)) && (
                <tr className="wd-keptrow">
                  <th className="wd-beat">Kept</th>
                  <td colSpan={takes.length}>Lines marked "your pick, kept" were rewritten in a newer round. Your words stay picked until you pick again.</td>
                </tr>
              )}
            </tbody>
          </table>
          {rows.filter((r) => r.kind === "beat" && pickDrifted(s, r.key)).map((r) => (
            <Kept key={r.key} s={s} k={r.key} label />
          ))}
        </div>
      )}

      {s.facts.length > 0 && (
        <details className="wd-facts">
          <summary>Fact notes ({s.facts.length})</summary>
          <ul>
            {s.facts.map((f, i) => (
              <li key={i}>{f}</li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

/** A picked line whose words a newer round changed: his words, kept. */
function Kept({ s, k, label }: { s: Script; k: string; label?: boolean }) {
  const p = s.picks[k];
  if (!p || !pickDrifted(s, k)) return null;
  return (
    <p className="wd-kept">
      <b>{label ? `${k}: ` : ""}Your pick ({pickTag(k, p)}), kept:</b> {p.text}
    </p>
  );
}

function Line({ text }: { text: string }) {
  const p = lineParts(text);
  return (
    <>
      {p.head && <b className="wd-oh">{p.head}</b>}
      {p.screen && <span className="wd-screen">On screen: {p.screen}</span>}
      {p.radio && <span className="wd-radio">📻 Radio loop: {p.radio}</span>}
      <span className="wd-narr">{p.head || p.radio ? `Narrator: ${p.narr}` : p.narr}</span>
    </>
  );
}

function RowTools({ s, k, busy, editing, setEditing, go }: { s: Script; k: string; busy: boolean; editing: "note" | "revise" | null; setEditing: (kind: "note" | "revise" | null) => void; go: (key: string, m: WriterMark) => Promise<void> }) {
  const [draft, setDraft] = useState("");
  const locked = s.locks.includes(k);
  const rev = s.revise[k];
  const note = s.notes[k];
  const open = (kind: "note" | "revise") => {
    setDraft(kind === "note" ? (note ?? "") : (rev?.text ?? ""));
    setEditing(kind);
  };
  return (
    <div className="wd-tools">
      <div className="wd-toolrow">
        <button type="button" aria-pressed={locked} disabled={busy || (!locked && !s.picks[k])} title={s.picks[k] ? (locked ? "Unlock this line" : "Lock this pick") : "Pick a take first"} onClick={() => void go(k, { action: "script-lock", episode: s.episode, key: k, on: !locked })}>
          {locked ? "Unlock" : "Lock"}
        </button>
        <button type="button" aria-pressed={!!rev} disabled={busy} onClick={() => (rev ? void go(k, { action: "script-revise", episode: s.episode, key: k, on: false }) : open("revise"))}>
          {rev ? "Cancel rewrite" : "Rewrite"}
        </button>
        <button type="button" aria-pressed={!!note} disabled={busy} onClick={() => open("note")}>
          {note ? "Edit note" : "Note"}
        </button>
      </div>
      {rev && editing !== "revise" && <p className="wd-rev">Rewrite asked{rev.text ? `: ${rev.text}` : ""}</p>}
      {note && editing !== "note" && <p className="wd-note">{note}</p>}
      {editing && (
        <form
          className="wd-form"
          onSubmit={(e) => {
            e.preventDefault();
            const text = draft.trim();
            setEditing(null);
            if (editing === "note") void go(k, { action: "script-note", episode: s.episode, key: k, text });
            else void go(k, { action: "script-revise", episode: s.episode, key: k, on: true, ...(text ? { text } : {}) });
          }}
        >
          <textarea rows={3} maxLength={editing === "note" ? 2000 : 1000} value={draft} onChange={(e) => setDraft(e.target.value)} placeholder={editing === "note" ? "Your note on this line" : "What should change? (optional)"} aria-label={editing === "note" ? "Your note" : "What to rewrite"} autoFocus />
          <span>
            <button type="submit">{editing === "note" ? "Keep note" : "Ask for a rewrite"}</button>
            <button type="button" onClick={() => setEditing(null)}>
              Cancel
            </button>
          </span>
        </form>
      )}
    </div>
  );
}

/** On a phone: one beat a card, a chip for each take; the chip shows that take, the button under it picks it. */
function BeatCard({ s, r, takes, busy, pick, tools }: { s: Script; r: Row; takes: Script["takes"]; busy: boolean; pick: (key: string, n: number) => void; tools: ReactNode }) {
  const p = s.picks[r.key];
  const locked = s.locks.includes(r.key);
  const opts = r.kind === "scene" ? sceneOptions(r.scene).map((text, j) => ({ n: j + 1, tag: String.fromCharCode(65 + j), text })) : takes.map((t) => ({ n: t.n, tag: `T${t.n}`, text: t.lines[r.i] ?? "" }));
  const first = typeof p?.n === "number" && opts.some((o) => o.n === p.n) ? (p.n as number) : (opts[0]?.n ?? 1);
  const [seen, setSeen] = useState(first);
  const cur = opts.find((o) => o.n === seen) ?? opts[0];
  const on = p?.n === cur?.n;
  return (
    <li className="wd-card" data-kind={r.kind} data-locked={locked || undefined}>
      <header>
        <b>{r.kind === "beat" ? r.i + 1 : "🎬"}</b>
        <span>{r.kind === "beat" ? r.key : r.scene.label}</span>
        {p ? <em className="wd-tag">{locked ? "🔒 " : "✓ "}{pickTag(r.key, p)}</em> : null}
      </header>
      {opts.length > 1 && (
        <div className="wd-cardchips" role="tablist" aria-label={r.kind === "scene" ? "Stagings" : "Takes"}>
          {opts.map((o) => (
            <button key={o.n} type="button" role="tab" aria-selected={o.n === seen} data-picked={p?.n === o.n || undefined} onClick={() => setSeen(o.n)}>
              {o.tag}
            </button>
          ))}
        </div>
      )}
      {cur && (
        <div className="wd-cardtext">
          <Line text={cur.text} />
        </div>
      )}
      {cur && (
        <button type="button" className="wd-pick" aria-pressed={on} disabled={locked || busy || !cur.text} onClick={() => pick(r.key, cur.n)}>
          {locked ? "Locked" : on ? `Picked ${cur.tag} · tap to clear` : `Pick ${cur.tag}`}
        </button>
      )}
      <Kept s={s} k={r.key} />
      {tools}
    </li>
  );
}

function MixView({ s }: { s: Script }) {
  const [copied, setCopied] = useState<string | null>(null);
  const rows = rowsOf(s);
  const text = rows
    .map((r) => {
      const p = s.picks[r.key];
      if (r.kind === "scene") return p ? `[${r.scene.label}: ${pickTag(r.key, p)}] ${p.text}` : `[${r.scene.label}: not picked]`;
      return `${r.i + 1}. ${p ? p.text : "(not picked yet)"}`;
    })
    .join("\n");
  return (
    <div className="wd-mix">
      <ol>
        {rows.map((r) => {
          const p = s.picks[r.key];
          if (r.kind === "scene")
            return (
              <li key={r.key} className="wd-mixscene" data-empty={!p || undefined}>
                <b>🎬 {r.scene.label}</b> {p ? `${pickTag(r.key, p)}: ${p.text}` : "not picked yet"}
              </li>
            );
          return (
            <li key={r.key} data-empty={!p || undefined}>
              <i>{r.i + 1}</i>
              <span>{p ? <Line text={p.text} /> : `${r.key}: not picked yet`}</span>
              {p && <em className="wd-tag">{s.locks.includes(r.key) ? "🔒 " : ""}{pickTag(r.key, p)}</em>}
            </li>
          );
        })}
      </ol>
      <p className="wd-mixfoot">
        The Director reads this mix straight from the desk.
        <button
          type="button"
          onClick={() =>
            void navigator.clipboard
              ?.writeText(text)
              .then(() => setCopied("Copied."))
              .catch(() => setCopied("Copy was blocked."))
          }
        >
          Copy the mix
        </button>
        {copied}
      </p>
    </div>
  );
}

/* ── The Director's files ── */

function Doc({ markdown, at }: { markdown: string; at: number }) {
  const doc = useMemo(() => sections(markdown), [markdown]);
  const [all, setAll] = useState<boolean | null>(null);
  return (
    <article className="wd-doc">
      <header className="wd-dochead">
        {doc.title && (
          <h3>
            <Text parts={doc.title} />
          </h3>
        )}
        <p>
          The Director's copy, read-only · saved {when(at)}
          {doc.parts.length > 1 && (
            <button type="button" onClick={() => setAll((x) => !x)}>
              {all ? "Fold all" : "Open all"}
            </button>
          )}
        </p>
      </header>
      <Blocks list={doc.intro} />
      {doc.parts.map((p, i) => (
        <details key={`${i}-${all}`} className="wd-sec" open={all ?? false}>
          <summary>
            <Text parts={p.title} />
          </summary>
          <Blocks list={p.blocks} />
        </details>
      ))}
    </article>
  );
}

function Blocks({ list }: { list: Block[] }) {
  return (
    <>
      {list.map((b, i) => {
        if (b.t === "h")
          return (
            <h5 key={i} data-level={b.level}>
              <Text parts={b.text} />
            </h5>
          );
        if (b.t === "p")
          return (
            <p key={i}>
              <Text parts={b.text} />
            </p>
          );
        if (b.t === "quote")
          return (
            <blockquote key={i}>
              <Text parts={b.text} />
            </blockquote>
          );
        if (b.t === "code") return <pre key={i}>{b.s}</pre>;
        if (b.t === "hr") return <hr key={i} />;
        if (b.t === "table")
          return (
            <div key={i} className="wd-tablewrap">
              <table>
                <thead>
                  <tr>
                    {b.head.map((c, j) => (
                      <th key={j}>
                        <Text parts={c} />
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {b.rows.map((r, j) => (
                    <tr key={j}>
                      {r.map((c, k) => (
                        <td key={k}>
                          <Text parts={c} />
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        const L = b.t === "ol" ? "ol" : "ul";
        return (
          <L key={i} className="wd-list">
            {b.items.map((it, j) => (
              <li key={j}>
                <Text parts={it} />
              </li>
            ))}
          </L>
        );
      })}
    </>
  );
}

function Text({ parts }: { parts: Inline[] }) {
  return (
    <>
      {parts.map((p, i) => (
        <Fragment key={i}>
          {p.t === "b" ? (
            <strong>
              <Text parts={inline(p.s)} />
            </strong>
          ) : p.t === "i" ? (
            <em>
              <Text parts={inline(p.s)} />
            </em>
          ) : p.t === "code" ? (
            <code>{p.s}</code>
          ) : p.t === "a" ? (
            <a href={p.href} target="_blank" rel="noreferrer noopener">
              {p.s}
            </a>
          ) : (
            p.s
          )}
        </Fragment>
      ))}
    </>
  );
}
