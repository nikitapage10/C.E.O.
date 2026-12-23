import { useState } from "react";
import { ideaTitle, send, type Setup } from "@ceo/desk/IdeaCard.tsx";
import { ChangePictures } from "@ceo/desk/ChangePictures.tsx";
import { PORTRAITS } from "@ceo/desk/portraits.ts";
import { ensureSignedIn } from "@ceo/engine/web/signin.ts";
import type { Remark } from "../../../apps/world/src/chronicle.ts";
import { expectChange, type Change, type Crate, type Origin } from "../../../apps/world/src/foundry.ts";

/** "Today", "Yesterday", or "Mon 12 Oct". */
function dayLabel(at: number, now: number): string {
  const day = (t: number) => new Date(t).setHours(0, 0, 0, 0);
  const d = (day(now) - day(at)) / 86_400_000;
  if (d < 1) return "Today";
  if (d < 2) return "Yesterday";
  return new Date(at).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
}

/** Said beside the time only where it isn't the usual: work asked for in chat needs no word. */
const SOURCE: Partial<Record<Origin, string>> = { nikita: "your idea", builder: "a morning idea", upkeep: "upkeep", fix: "a fix" };

/**
 * Every shipped change, newest first, grouped by day. Each entry: what it was, when, where it came from when that isn't
 * chat, links to its issue and code, Undo, and its pictures when its issue has a Pictures step.
 */
export function Changelog({ changes, now, remarks, setup }: { changes: Change[]; now: number; remarks: Map<number, Remark>; setup: Setup }) {
  const [all, setAll] = useState(false);
  const days: { label: string; items: Change[] }[] = [];
  for (const c of changes) {
    const label = dayLabel(c.at, now);
    const last = days.at(-1);
    if (last?.label === label) last.items.push(c);
    else days.push({ label, items: [c] });
  }
  const shown = all ? days : days.slice(0, 3);
  return (
    <>
      <div className="wv-log-in changelog">
        {shown.map((d) => (
          <div key={d.label} className="changelog__day">
            <p className="wv-log-day">
              <b>{d.label}</b>
              <span>{d.items.length} shipped</span>
            </p>
            {d.items.map((c, k) => {
              // The builder's own word on it, from the living Lattice's hourly step (docs/WORLD.md).
              const said = c.issue ? remarks.get(c.issue.number) : undefined;
              return (
                <div key={c.key} className={`wv-log-i cl-entry cl-origin--${c.origin}${c.pictures?.length ? " cl-entry--pics" : ""}${c.undo ? ` cl-entry--undo-${c.undo}` : ""}`} data-c={d.label === "Today" ? "ok" : undefined} style={{ "--i": Math.min(k, 12) } as React.CSSProperties}>
                  {c.pictures?.length ? <ChangePictures pictures={c.pictures} title={ideaTitle(c.title)} /> : null}
                  <b>
                    <a className="cl-entry__title" href={c.issue?.url ?? c.landed?.url} target="_blank" rel="noreferrer">
                      {ideaTitle(c.title)}
                    </a>
                  </b>
                  <span className="wv-log-when">
                    {new Date(c.at).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}
                    {SOURCE[c.origin] && `, ${SOURCE[c.origin]}`}
                    {c.approval === "auto" && ", approved on its own"}
                  </span>
                  <div className="wv-log-meta cl-entry__meta">
                    {c.issue && (
                      <a className="cl-entry__link" href={c.issue.url} target="_blank" rel="noreferrer">
                        #{c.issue.number}
                      </a>
                    )}
                    {c.landed && (
                      <a className="cl-entry__link" href={c.landed.url} target="_blank" rel="noreferrer">
                        {c.landed.label}
                      </a>
                    )}
                    {c.undo ? <UndoMark change={c} /> : c.issue && <UndoChange issue={c.issue.number} setup={setup} />}
                  </div>
                  {said && (
                    <p className="wv-log-said">
                      <img src={`/desk/agent-${said.who}.webp`} alt="" />
                      <b>{PORTRAITS[said.who]?.name ?? said.who}</b> “{said.text}”
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        ))}
      </div>
      {days.length > 3 && (
        <button type="button" className="wv-link wv-log-all" onClick={() => setAll((v) => !v)}>
          {all ? "Just the last three days" : `Every day, ${changes.length} changes`}
        </button>
      )}
    </>
  );
}

/** Where an Undo stands, from the issue's labels: the Builder is reverting it, or the revert has shipped. */
export function UndoMark({ change }: { change: Change }) {
  const done = change.undo === "done";
  return (
    <span className={`cl-undo cl-undo--${change.undo}`} title={done ? "Taken back: the revert shipped through the fix lane." : "The Builder reverts it through the fix lane and ships the revert once its checks are green."}>
      {done ? "Undone" : "Undo requested"}
      {done && change.reverted && (
        <a className="cl-entry__link" href={change.reverted.url} target="_blank" rel="noreferrer">
          {change.reverted.label}
        </a>
      )}
    </span>
  );
}

/**
 * Take back a change that shipped (docs/FOUNDRY.md, "Undo"): two taps, like Stop, so a stray one undoes nothing. The
 * issue opens again in the fix lane and the Builder ships a revert once its checks are green. Signed-in Desk only.
 */
export function UndoChange({ issue, setup }: { issue: number; setup: Setup }) {
  const [mode, setMode] = useState<"idle" | "confirm" | "busy" | "done" | "failed" | "signin">("idle");
  if (!setup?.buttons) return null;
  const undo = async () => {
    setMode("busy");
    if ((await ensureSignedIn()) !== "ok") return setMode("signin");
    const r = await send(issue, "undo");
    if (r === "signed-out") return setMode("signin");
    if (r === "failed" || r === "held") return setMode("failed");
    setMode("done");
    expectChange();
  };
  if (mode === "done") return <span className="cl-undo cl-undo--requested">Undo requested</span>;
  if (mode === "failed") return <span className="fy-stop__note cl-undo__note">That didn't go through. Try again in a moment.</span>;
  if (mode === "signin") return <span className="fy-stop__note cl-undo__note">Sign in at the top of the page, then undo it.</span>;
  return mode === "confirm" || mode === "busy" ? (
    <span className="fy-stop cl-undo__ask">
      <button type="button" className="wv-btn is-sm" disabled={mode === "busy"} onClick={() => void undo()}>
        {mode === "busy" ? "Asking…" : "Yes, undo it"}
      </button>
      <button type="button" className="wv-btn is-sm is-ghost" disabled={mode === "busy"} onClick={() => setMode("idle")}>
        Keep it
      </button>
    </span>
  ) : (
    <button type="button" className="wv-btn is-sm is-ghost fy-stop__btn cl-undo__btn" onClick={() => setMode("confirm")} title={`Take back #${issue}: the Builder reverts it through the fix lane and ships the revert once its checks are green.`}>
      Undo
    </button>
  );
}

/**
 * Stop a build the Builder auto-approved (docs/FOUNDRY.md, "Auto-approval"): two taps, so a stray one never stops
 * anything. It goes back to an idea card waiting for Nikita's pick.
 */
export function StopAuto({ crate, setup }: { crate: Crate; setup: Setup }) {
  const [mode, setMode] = useState<"idle" | "confirm" | "busy" | "done" | "failed" | "signin">("idle");
  if (!setup?.buttons) return null;
  const stop = async () => {
    setMode("busy");
    if ((await ensureSignedIn()) !== "ok") return setMode("signin");
    const r = await send(crate.number, "stop");
    if (r === "signed-out") return setMode("signin");
    if (r === "failed" || r === "held") return setMode("failed");
    setMode("done");
    expectChange();
  };
  if (mode === "done") return <span className="fy-stop__note">Stopped. It's back with the ideas for your pick.</span>;
  if (mode === "failed") return <span className="fy-stop__note">That didn't go through. Try again in a moment.</span>;
  if (mode === "signin") return <span className="fy-stop__note">Sign in at the top of the page, then stop it.</span>;
  return mode === "confirm" || mode === "busy" ? (
    <span className="fy-stop">
      <button type="button" className="wv-btn is-sm" disabled={mode === "busy"} onClick={() => void stop()}>
        {mode === "busy" ? "Stopping…" : "Yes, stop it"}
      </button>
      <button type="button" className="wv-btn is-sm is-ghost" disabled={mode === "busy"} onClick={() => setMode("idle")}>
        Keep going
      </button>
    </span>
  ) : (
    <button type="button" className="wv-btn is-sm fy-stop__btn" onClick={() => setMode("confirm")} title="Auto-approved by the Builder. Stop it and send it back to you as an idea.">
      Stop
    </button>
  );
}
