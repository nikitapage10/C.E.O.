import type { Setup } from "@ceo/desk/IdeaCard.tsx";
import { ChangePictures } from "@ceo/desk/ChangePictures.tsx";
import type { HallRead } from "../../../api/_foundry/line.ts";
import { askedWords, modelWords, STATIONS, tokenWords, usd, type Job } from "../data/hall.ts";
import { StopAuto, UndoChange, UndoMark } from "./Changelog.tsx";
import { IdeaBody } from "./IdeaAnswers.tsx";

/** One job up close: how far it is, what it has used, its steps, and where it is being worked on. */

const DAY = 86_400_000;
export function when(t: number, now: number): string {
  const time = new Date(t).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  const day = (x: number) => new Date(x).setHours(0, 0, 0, 0), back = Math.round((day(now) - day(t)) / DAY);
  return back === 0 ? time : back === 1 ? `Yesterday, ${time}` : `${new Date(t).toLocaleDateString("en-US", { month: "short", day: "numeric" })}, ${time}`;
}

function leadOf(j: Job): string {
  if (j.needs) return j.needs;
  if (j.stage === 4) return j.change?.undo === "requested" ? "Live, being taken back" : "Live";
  if (j.stage === 0) return "Not started yet";
  return `${STATIONS[j.stage]}${j.on ? ", being worked on now" : ", quiet right now"}`;
}

export function JobPanel({ job: j, days, now, setup, signedIn, onSignIn }: { job: Job; days: HallRead["days"]; now: number; setup: Setup; signedIn: boolean; onSignIn: () => void }) {
  const done = j.steps.filter((s) => s.s === "done").length;
  const id = j.threadUrl?.split("session_")[1], today = id ? days.at(-1)?.by.find((b) => b.id === id)?.usd : undefined;
  const facts: [string, React.ReactNode][] = [];
  if (j.model) facts.push(["Built by", modelWords(j.model)]);
  if (j.tokens) facts.push(["Tokens", tokenWords(j.tokens)]);
  if (today) facts.push([`Used ${new Date(`${days.at(-1)!.day}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" })}`, usd(today)]);
  if (j.thread && j.thread !== j.name) facts.push(["Thread", j.thread]);
  if (j.issue) facts.push(["Issue", <a key="i" href={j.issue.url} target="_blank" rel="noreferrer">#{j.issue.number}</a>]);
  if (j.pr) facts.push(["Pull request", <a key="p" href={j.pr.url} target="_blank" rel="noreferrer">#{j.pr.number}</a>]);
  const from = j.times[0] ?? j.times[1] ?? j.times[2];
  if (j.crate && j.stage < 4) facts.push(["Came from", askedWords(j.crate)]);
  if (from) facts.push([j.stage === 0 ? "Asked" : "Started", when(from, now)]);
  if (j.times[4]) facts.push(["Went live", when(j.times[4], now)]);
  if (j.landed) facts.push(["Code", <a key="c" href={j.landed.url} target="_blank" rel="noreferrer">{j.landed.sha}</a>]);
  if (j.change?.landed) facts.push(["Code", <a key="c" href={j.change.landed.url} target="_blank" rel="noreferrer">{j.change.landed.label}</a>]);
  if (j.stage > 0 && j.stage < 4) facts.push(["Last heard", when(j.heard, now)]);
  const idea = j.crate?.kind === "idea" && j.stage === 0 ? j.crate : null;
  return (
    <>
      <h2>{j.name}</h2>
      <p className="fh-lead" data-needs={j.needs ? "" : undefined}>
        {leadOf(j)}
      </p>
      {(j.steps.length > 0 || j.usd !== null) && (
        <div className="fh-two">
          {j.steps.length > 0 && (
            <div>
              <strong>
                {done}
                <i>/{j.steps.length}</i>
              </strong>
              <span>steps done</span>
            </div>
          )}
          {j.usd !== null && (
            <div title={j.usdAt ? `Read ${when(j.usdAt, now)}. What the tokens would cost at list price; the plan isn't billed for it.` : undefined}>
              <strong>{usd(j.usd)}</strong>
              <span>usage, list price</span>
            </div>
          )}
        </div>
      )}
      {idea ? <IdeaBody key={idea.number} crate={idea} setup={setup} /> : j.crate?.pitch && !j.steps.length ? <p>{j.crate.pitch}</p> : null}
      {j.change?.pictures?.length ? <ChangePictures pictures={j.change.pictures} title={j.name} /> : null}
      {j.steps.length > 0 && (
        <ol className="fh-steps">
          {j.steps.map((s, i) => (
            <li key={i} data-s={s.s} aria-current={s.s === "now" ? "step" : undefined}>
              {s.t}
            </li>
          ))}
        </ol>
      )}
      {j.stepsBy === null && j.on && <p className="fh-small">It is at work in the code; it hasn&apos;t sent its steps.</p>}
      {j.stepsBy === "github" && <p className="fh-small">These are GitHub&apos;s own milestones; the thread hasn&apos;t sent its steps.</p>}
      <dl className="fh-facts">
        {facts.map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
      <div className="fh-do">
        {j.threadUrl && (
          <a className="fh-btn is-pri" href={j.threadUrl} target="_blank" rel="noreferrer">
            Open its thread
          </a>
        )}
        {j.change && (j.change.undo ? <UndoMark change={j.change} /> : <UndoChange issue={j.change.issue!.number} setup={setup} />)}
        {j.crate?.auto && j.stage > 0 && <StopAuto crate={j.crate} setup={setup} />}
      </div>
      {!signedIn && (
        <button type="button" className="fh-btn" onClick={onSignIn}>
          Sign in for its steps and usage
        </button>
      )}
    </>
  );
}
