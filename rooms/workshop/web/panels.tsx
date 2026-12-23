import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Private } from "@ceo/engine/web/Private.tsx";
import { coverSrc, isBusy, lengthText, pictureSrc, smallJpeg, spoolLow, STAGES, type BenchAct, type BenchSent, type BenchView, type Job, type JobStage, type PrinterModel, type Spool } from "./bench.ts";
import { grownOf, leftText, spoolName, STATE_WORDS, totals, whenWas } from "./words.ts";

/** What is written beside each part of the bench (#1366): the printer, the filament, the list and the finished prints. */

export type Send = (b: BenchAct) => Promise<BenchSent>;
interface Props {
  view: BenchView;
  now: number;
  send: Send;
}

const WHY: Record<string, string> = {
  email: "Bambu Lab doesn't know that email. Check it and try again.",
  code: "That code didn't work. Ask for a new one.",
  late: "That code ran out. Ask for a new one.",
  wait: "A code is already on its way. Give it a minute.",
  "two-step": "Your account uses an authenticator app, which this can't answer yet. Nothing was kept.",
  unreachable: "Bambu Lab didn't answer. Try again in a minute.",
  "not-set-up": "The private store isn't set up on this copy of the Desk.",
};
const why = (e: string) => WHY[e] ?? "That didn't go through. Try again.";

function Connect({ send, again, printer }: { send: Send; again: boolean; printer: PrinterModel }) {
  const [step, setStep] = useState<"email" | "code">("email");
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const ask = async (e?: FormEvent) => {
    e?.preventDefault();
    setBusy(true);
    setNote(null);
    const r = await send({ action: "code", email: email.trim() });
    setBusy(false);
    if (r.ok || r.error === "wait") setStep("code");
    if (!r.ok) setNote(why(r.error));
  };
  const enter = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const code = String(new FormData(e.currentTarget).get("code") ?? "");
    setBusy(true);
    setNote(null);
    const r = await send({ action: "signin", code });
    setBusy(false);
    if (!r.ok) setNote(why(r.error));
  };
  return (
    <>
      <h2>{again ? "Sign in to Bambu Lab again" : `Connect your ${printer.name}`}</h2>
      <p>{again ? "Its sign-in ran out, as it does every few months." : "Sign in to Bambu Lab once, and the live print, your filament and every past print show up here."}</p>
      {step === "email" ? (
        <form onSubmit={(e) => void ask(e)}>
          <label className="ws-field">
            Your Bambu Lab email
            <input type="email" required maxLength={200} autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
          <button type="submit" className="ws-btn is-main" disabled={busy}>
            {busy ? "Asking…" : "Email me a code"}
          </button>
        </form>
      ) : (
        <form onSubmit={(e) => void enter(e)}>
          <label className="ws-field">
            The code Bambu Lab emailed you
            <input name="code" inputMode="numeric" autoComplete="one-time-code" required pattern="[0-9 ]{4,9}" maxLength={9} autoFocus />
          </label>
          <div className="ws-acts">
            <button type="submit" className="ws-btn is-main" disabled={busy}>
              {busy ? "Connecting…" : "Connect"}
            </button>
            <button type="button" className="ws-btn is-quiet" disabled={busy} onClick={() => void ask()}>
              Send another
            </button>
            <button type="button" className="ws-btn is-quiet" disabled={busy} onClick={() => setStep("email")}>
              Change email
            </button>
          </div>
        </form>
      )}
      {note && (
        <p role="alert" className="ws-bad">
          {note}
        </p>
      )}
      <p className="ws-small">No password. It only reads: nothing here can start, stop or change a print.</p>
    </>
  );
}

export function PrinterPanel({ view, now, send, printer, onQueue }: Props & { printer: PrinterModel; onQueue: () => void }) {
  const [busy, setBusy] = useState(false);
  const { account, live } = view;
  if (account.state === "none" || account.state === "expired") return <Connect send={send} again={account.state === "expired"} printer={printer} />;
  const next = view.jobs.find((j) => j.stage === "sliced") ?? null;
  const last = view.prints.find((p) => p.result === "done" || p.result === "failed") ?? null;
  const on = live && isBusy(live.state);
  return (
    <>
      {live ? (
        <>
          <p className="ws-over" data-tone={live.state === "paused" || live.state === "failed" ? "bad" : undefined}>
            {STATE_WORDS[live.state]}
          </p>
          <h2>{on || live.state === "finished" || live.state === "failed" ? <Private>{live.title || "A print"}</Private> : live.name}</h2>
          {on && (
            <>
              <p className="ws-big">
                {live.percent === null ? "…" : Math.round(live.percent)}
                <small>%</small>
              </p>
              <div className="ws-bar" role="progressbar" aria-label="Printed so far" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(live.percent ?? grownOf(live) * 100)}>
                <i style={{ width: `${live.percent ?? grownOf(live) * 100}%` }} />
              </div>
              <p>{leftText(live, now)}</p>
            </>
          )}
          {live.state === "paused" && <p>It's waiting for you at the printer.</p>}
          {!on && last && (
            <p>
              Last print: <Private>{last.title}</Private>, {last.result === "done" ? "finished" : "stopped"} {whenWas(last.endedAt ?? last.startedAt, now)}.
            </p>
          )}
          <dl className="ws-facts">
            {on && live.layer !== null && live.layers && (
              <div>
                <dt>Layer</dt>
                <dd>
                  {live.layer} of {live.layers}
                </dd>
              </div>
            )}
            {live.nozzle !== null && (
              <div>
                <dt>Nozzle</dt>
                <dd>{live.nozzle}°C</dd>
              </div>
            )}
            {live.bed !== null && (
              <div>
                <dt>Bed</dt>
                <dd>{live.bed}°C</dd>
              </div>
            )}
          </dl>
          {live.trays.length > 0 && (
            <>
              <h3>In the AMS</h3>
              <ul className="ws-trays">
                {live.trays.map((t) => (
                  <li key={t.slot} data-now={t.now || undefined}>
                    <i style={{ background: t.color }} />
                    <b>{t.type}</b>
                    <span>{t.now ? "in use" : t.left === null ? t.slot : `${t.left}% left`}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      ) : (
        <>
          <h2>{view.reading ? "Reading your printer…" : "No printer on that account"}</h2>
          <p>{view.reading ? "The first read takes a few seconds." : "Bambu Lab lists no printer for this sign-in. Add it in the Bambu Handy app, then refresh."}</p>
        </>
      )}
      {next && !on && (
        <p>
          Next up:{" "}
          <button type="button" className="ws-link" onClick={onQueue}>
            <Private>{next.title}</Private>
          </button>
        </p>
      )}
      <p className="ws-small">
        {account.state === "failing" ? "Bambu Lab isn't answering right now. " : ""}
        {account.okAt !== null ? `Read ${whenWas(account.okAt, now)}. ` : ""}
        {on && live.deepAt === null ? "The printer itself hasn't sent its layers and heat yet. " : ""}
        {on ? "The shape on the plate is a stand-in unless you checked the model here first. " : ""}
      </p>
      <div className="ws-acts">
        <button
          type="button"
          className="ws-btn is-quiet"
          disabled={busy}
          onClick={() => {
            setBusy(true);
            void send({ action: "refresh" }).finally(() => setBusy(false));
          }}
        >
          {busy ? "Reading…" : "Refresh"}
        </button>
        <button type="button" className="ws-btn is-quiet" onClick={() => void send({ action: "signout" })}>
          Sign out of Bambu Lab
        </button>
      </div>
    </>
  );
}

/* ── filament ── */

function SpoolForm({ spool, send, onDone }: { spool: Spool | null; send: Send; onDone: () => void }) {
  const [bad, setBad] = useState(false);
  const save = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const d = new FormData(e.currentTarget), s = (k: string) => String(d.get(k) ?? "").trim();
    const fields = { brand: s("brand"), type: s("type"), name: s("name"), color: s("color"), left: Number(s("left")), full: Number(s("full")) };
    const r = await send(spool ? { action: "spool-edit", id: spool.id, spool: fields } : { action: "spool-add", spool: fields });
    if (r.ok) onDone();
    else setBad(true);
  };
  return (
    <form className="ws-form" onSubmit={(e) => void save(e)}>
      <label className="ws-field is-half">
        Type
        <input name="type" list="ws-types" required maxLength={16} defaultValue={spool?.type ?? "PLA"} />
      </label>
      <datalist id="ws-types">
        {["PLA", "PLA Matte", "PLA Silk", "PETG", "ABS", "ASA", "TPU", "PC", "PA"].map((t) => (
          <option key={t} value={t} />
        ))}
      </datalist>
      <label className="ws-field is-half">
        Color
        <input name="color" type="color" defaultValue={spool?.color ?? "#e3c98d"} />
      </label>
      <label className="ws-field is-half">
        Brand
        <input name="brand" maxLength={30} defaultValue={spool?.brand ?? "Bambu Lab"} />
      </label>
      <label className="ws-field is-half">
        Name
        <input name="name" maxLength={40} placeholder="Jade White" defaultValue={spool?.name ?? ""} />
      </label>
      <label className="ws-field is-half">
        Grams left
        <input name="left" type="number" inputMode="numeric" required min={0} max={20000} defaultValue={spool?.left ?? 1000} />
      </label>
      <label className="ws-field is-half">
        Grams when new
        <input name="full" type="number" inputMode="numeric" required min={10} max={20000} defaultValue={spool?.full ?? 1000} />
      </label>
      {bad && (
        <p role="alert" className="ws-bad">
          That didn't save. Try again.
        </p>
      )}
      <div className="ws-acts">
        <button type="submit" className="ws-btn is-main">
          Save
        </button>
        <button type="button" className="ws-btn is-quiet" onClick={onDone}>
          Cancel
        </button>
        {spool && (
          <button type="button" className="ws-btn is-quiet" onClick={() => void send({ action: "spool-remove", id: spool.id }).then((r) => (r.ok ? onDone() : setBad(true)))}>
            Remove it
          </button>
        )}
      </div>
    </form>
  );
}

export function FilamentPanel({ view, send, pick }: Props & { pick: string | null }) {
  const [edit, setEdit] = useState<string | null>(null);
  const spools = [...view.spools].sort((a, b) => Number(b.loaded) - Number(a.loaded) || Number(spoolLow(b)) - Number(spoolLow(a)) || a.type.localeCompare(b.type));
  const low = spools.filter(spoolLow).length;
  const list = useRef<HTMLUListElement>(null);
  useEffect(() => {
    if (pick) list.current?.querySelector(`[data-id="${pick}"]`)?.scrollIntoView({ block: "nearest" });
  }, [pick]);
  return (
    <>
      <h2>{!spools.length ? "No filament listed" : low ? `${low} ${low === 1 ? "spool is" : "spools are"} running low` : `${spools.length} ${spools.length === 1 ? "spool" : "spools"}, all good`}</h2>
      {!spools.length && <p>{view.account.state === "none" ? "Connect Bambu Lab at the printer to bring in your filament library, or add a spool here." : "Your Bambu Lab filament library is empty. Add your spools there or here."}</p>}
      <ul className="ws-rows" ref={list}>
        {spools.map((s) => (
          <li key={s.id} data-id={s.id} data-on={s.id === pick || undefined}>
            {edit === s.id ? (
              <SpoolForm spool={s} send={send} onDone={() => setEdit(null)} />
            ) : (
              <div className="ws-row">
                <i className="ws-dot" style={{ background: s.color }} />
                <div>
                  <b>{spoolName(s)}</b>
                  <span data-tone={spoolLow(s) ? "bad" : undefined}>
                    {Math.round(s.left)} g left{s.loaded ? ", in the AMS" : ""}
                  </span>
                  <div className="ws-bar is-thin" aria-hidden="true">
                    <i style={{ width: `${(s.left / s.full) * 100}%`, background: s.color }} />
                  </div>
                </div>
                {s.from === "hand" && (
                  <button type="button" className="ws-btn is-quiet" onClick={() => setEdit(s.id)}>
                    Edit
                  </button>
                )}
              </div>
            )}
          </li>
        ))}
      </ul>
      {edit === "new" ? (
        <SpoolForm spool={null} send={send} onDone={() => setEdit(null)} />
      ) : (
        <button type="button" className="ws-btn" onClick={() => setEdit("new")}>
          Add a spool
        </button>
      )}
    </>
  );
}

/* ── to print ── */

const STAGE_WORDS: Record<JobStage, string> = { idea: "Idea", model: "Model", sliced: "Sliced", printed: "Printed" };
const NEXT: Partial<Record<JobStage, string>> = { idea: "Have the model", model: "Sliced it", sliced: "Printed it" };

function JobCard({ job, send, open, onOpen }: { job: Job; send: Send; open: boolean; onOpen: (id: string | null) => void }) {
  const file = useRef<HTMLInputElement>(null);
  const [bad, setBad] = useState(false);
  const tell = (r: BenchSent) => (setBad(!r.ok), r.ok);
  const next = STAGES[STAGES.indexOf(job.stage) + 1];
  return (
    <>
      <div className="ws-row">
        {job.picture ? (
          <Private block as="div" className="ws-thumb">
            <img src={pictureSrc(job.id, job.movedAt)} alt="" loading="lazy" />
          </Private>
        ) : null}
        <button type="button" className="ws-name" aria-expanded={open} onClick={() => onOpen(open ? null : job.id)}>
          <b>
            <Private>{job.title}</Private>
          </b>
          <span>{[STAGE_WORDS[job.stage], job.grams ? `${Math.round(job.grams)} g` : ""].filter(Boolean).join(", ")}</span>
        </button>
        {next && (
          <button type="button" className="ws-btn is-quiet" onClick={() => void send({ action: "job-edit", id: job.id, job: { stage: next } }).then(tell)}>
            {NEXT[job.stage]}
          </button>
        )}
      </div>
      {open && (
        <form
          className="ws-form"
          onSubmit={(e) => {
            e.preventDefault();
            const d = new FormData(e.currentTarget), s = (k: string) => String(d.get(k) ?? "").trim();
            void send({ action: "job-edit", id: job.id, job: { title: s("title"), link: s("link"), note: s("note"), stage: s("stage") as JobStage } }).then((r) => tell(r) && onOpen(null));
          }}
        >
          <label className="ws-field">
            What it is
            <input name="title" required maxLength={90} defaultValue={job.title} />
          </label>
          <label className="ws-field">
            Link
            <input name="link" type="url" maxLength={500} placeholder="https://makerworld.com/…" defaultValue={job.link} />
          </label>
          <label className="ws-field">
            Note
            <input name="note" maxLength={300} placeholder="Color, size, who it's for" defaultValue={job.note} />
          </label>
          <label className="ws-field">
            Where it is
            <select name="stage" defaultValue={job.stage}>
              {STAGES.map((s) => (
                <option key={s} value={s}>
                  {STAGE_WORDS[s]}
                </option>
              ))}
            </select>
          </label>
          {bad && (
            <p role="alert" className="ws-bad">
              That didn't save. Links start with https.
            </p>
          )}
          <div className="ws-acts">
            <button type="submit" className="ws-btn is-main">
              Save
            </button>
            {job.link && (
              <a className="ws-btn" href={job.link} target="_blank" rel="noreferrer noopener">
                Open the link
              </a>
            )}
            <button type="button" className="ws-btn is-quiet" onClick={() => file.current?.click()}>
              {job.picture ? "Change picture" : "Add a picture"}
            </button>
            <button type="button" className="ws-btn is-quiet" onClick={() => void send({ action: "job-remove", id: job.id }).then(tell)}>
              Remove
            </button>
          </div>
          <input
            ref={file}
            type="file"
            accept="image/*"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void smallJpeg(f).then((picture) => send({ action: "job-picture", id: job.id, picture })).then(tell, () => setBad(true));
              e.target.value = "";
            }}
          />
        </form>
      )}
    </>
  );
}

export function QueuePanel({ view, send, open, onOpen }: Props & { open: string | null; onOpen: (id: string | null) => void }) {
  const [busy, setBusy] = useState(false);
  const [bad, setBad] = useState(false);
  const add = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget, text = String(new FormData(form).get("what") ?? "").trim();
    if (!text) return;
    setBusy(true);
    const link = /https?:\/\/\S+/.exec(text)?.[0] ?? "";
    // A bare link is named after its page: "…/models/12345-cable-clip" is a cable clip.
    const title = text.replace(link, "").trim() || (link.split(/[?#]/)[0]!.split("/").filter(Boolean).pop() ?? "").replace(/^\d+-?/, "").replace(/[-_]+/g, " ").trim() || "Something to print";
    const r = await send({ action: "job-add", job: { title: title.slice(0, 90), link } });
    setBusy(false);
    setBad(!r.ok);
    if (r.ok) form.reset();
  };
  const ahead = view.jobs.filter((j) => j.stage !== "printed"), order = [...STAGES].reverse().slice(1);
  const done = view.jobs.filter((j) => j.stage === "printed");
  const row = (j: Job) => (
    <li key={j.id}>
      <JobCard job={j} send={send} open={open === j.id} onOpen={onOpen} />
    </li>
  );
  return (
    <>
      <h2>{ahead.length ? `${ahead.length} to print` : "What's next?"}</h2>
      <form className="ws-add" onSubmit={(e) => void add(e)}>
        <input name="what" aria-label="What to print" placeholder="An idea, or a MakerWorld link" maxLength={600} required />
        <button type="submit" className="ws-btn is-main" disabled={busy}>
          Add
        </button>
      </form>
      {bad && (
        <p role="alert" className="ws-bad">
          That didn't save. Try again.
        </p>
      )}
      <ul className="ws-rows">{order.flatMap((s) => view.jobs.filter((j) => j.stage === s)).map(row)}</ul>
      {done.length > 0 && (
        <details className="ws-done">
          <summary>Printed ({done.length})</summary>
          <ul className="ws-rows">{done.map(row)}</ul>
        </details>
      )}
    </>
  );
}

/* ── finished ── */

const RESULT = { done: "", failed: "stopped early", running: "printing now", unknown: "" } as const;

export function PrintsPanel({ view, now, pick }: Props & { pick: string | null }): ReactNode {
  const [all, setAll] = useState(false);
  const t = totals(view.prints), list = all ? view.prints : view.prints.slice(0, 20);
  const box = useRef<HTMLUListElement>(null);
  useEffect(() => {
    if (pick) box.current?.querySelector(`[data-id="${pick}"]`)?.scrollIntoView({ block: "nearest" });
  }, [pick]);
  if (!view.prints.length) {
    return (
      <>
        <h2>No prints yet</h2>
        <p>{view.account.state === "none" ? "Connect Bambu Lab at the printer, and a picture of every print you've made goes up on this wall." : "The first one you finish goes up on the wall."}</p>
      </>
    );
  }
  return (
    <>
      <h2>
        {t.done} finished{t.stopped ? `, ${t.stopped} stopped` : ""}
      </h2>
      <p>
        {t.hours} hours of printing and {t.grams >= 1000 ? `${(t.grams / 1000).toFixed(1)} kg` : `${t.grams} g`} of filament, by the slicer's estimates.
      </p>
      <ul className="ws-rows" ref={box}>
        {list.map((p) => (
          <li key={p.id} data-id={p.id} data-on={p.id === pick || undefined}>
            <div className="ws-row">
              <Private block as="div" className="ws-thumb">
                {p.cover ? <img src={coverSrc(p.id)} alt="" loading="lazy" onError={(e) => (e.currentTarget.style.visibility = "hidden")} /> : null}
              </Private>
              <div>
                <b>
                  <Private>{p.title}</Private>
                </b>
                <span data-tone={p.result === "failed" ? "bad" : undefined}>{[RESULT[p.result], whenWas(p.startedAt, now)].filter(Boolean).join(", ")}</span>
                <span>{[p.seconds && lengthText(p.seconds * 1000), p.grams && `${Math.round(p.grams)} g`, p.type].filter(Boolean).join(", ")}</span>
              </div>
              <div className="ws-dots" aria-hidden="true">
                {p.colors.map((c) => (
                  <i key={c} style={{ background: c }} />
                ))}
              </div>
            </div>
          </li>
        ))}
      </ul>
      {view.prints.length > list.length && (
        <button type="button" className="ws-btn is-quiet" onClick={() => setAll(true)}>
          Show all {view.prints.length}
        </button>
      )}
    </>
  );
}
