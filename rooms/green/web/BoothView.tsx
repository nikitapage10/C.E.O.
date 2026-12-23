import { useState } from "react";
import { Keeper } from "@ceo/desk/rooms/parts.tsx";
import { SetupAsks } from "@ceo/desk/skippy/SetupAsks.tsx";
import { useGreenAnalysis, waitWords } from "../data/analysis.ts";
import type { GreenBoard } from "../data/league.ts";
import { fmtWhen, SourcesList } from "./bits.tsx";

/** The booth: the Commentator's written call, made when asked for, then where every number on the page came from. */

/** Its sections before "Read the whole call". */
const FIRST = 2;

export function BoothView({ board, now }: { board: GreenBoard | null; now: number }) {
  const status = useGreenAnalysis((s) => s.status);
  const a = useGreenAnalysis((s) => s.analysis);
  const refreshAfter = useGreenAnalysis((s) => s.refreshAfter);
  const busy = useGreenAnalysis((s) => s.busy);
  const note = useGreenAnalysis((s) => s.note);
  const [all, setAll] = useState(false);
  const wait = refreshAfter !== null && refreshAfter > now ? refreshAfter - now : 0;
  const down = (board?.feeds ?? []).filter((f) => f.state === "failed");
  return (
    <>
      <div className="gd-booth-by">
        <img src="/desk/agent-turf.webp" alt="" width={44} height={44} decoding="async" />
        <p>
          <b>The Commentator</b>
          <small>{a ? `Week ${a.week}, written ${fmtWhen(a.at)}` : "Writes when you ask"}</small>
        </p>
        {status !== "off" && status !== "signed-out" && (
          <button type="button" className="gd-btn" onClick={() => void useGreenAnalysis.getState().refresh()} disabled={busy || wait > 0} title={wait > 0 ? `One fresh take a day: next in ${waitWords(wait)}` : "Write a fresh one now (once a day)"}>
            {busy ? "Writing…" : wait > 0 ? `Again in ${waitWords(wait)}` : a ? "Write a fresh one" : "Write one"}
          </button>
        )}
      </div>
      {a ? (
        <>
          <dl className="gd-take">
            {(all ? a.sections : a.sections.slice(0, FIRST)).map((s) => (
              <div key={s.key} data-key={s.key}>
                <dt>{s.title}</dt>
                <dd>{s.text}</dd>
              </div>
            ))}
          </dl>
          <button type="button" className="gd-txt" aria-expanded={all} onClick={() => setAll((o) => !o)}>
            {all ? "Show less" : "Read the whole call"}
          </button>
          {all && (
            <>
              {a.second.length > 0 && (
                <>
                  <h3 className="gd-h3">Second opinion on the splits</h3>
                  <ul className="gd-second">
                    {a.second.map((s) => (
                      <li key={`${s.start}-${s.sit}`}>
                        <b>
                          {s.start} or {s.sit}:
                        </b>{" "}
                        {s.take}
                      </li>
                    ))}
                  </ul>
                </>
              )}
              <h3 className="gd-h3">How I got this</h3>
              <p className="gd-note">
                {a.writer === "claude"
                  ? "Words by Claude Haiku from the board's numbers only; a line carrying a number that isn't in them is swapped for the plain numbers."
                  : a.scripted === "capped"
                    ? "The month's Claude cap is reached, so this is the board's numbers said plainly."
                    : "The board's numbers said plainly; no model wrote these lines."}
              </p>
              <SourcesList feeds={a.sources} now={now} />
            </>
          )}
        </>
      ) : (
        <p className="gd-lead">
          {status === "idle"
            ? "Fetching the latest call…"
            : status === "signed-out"
              ? "Sign in to the Desk to read it; it's for you only."
              : status === "off"
                ? "The Commentator's call isn't set up on this copy."
                : status === "failed"
                  ? "The call didn't load. Try again in a minute."
                  : status === "waiting"
                    ? "Waiting on the league: with no data yet, there is nothing to write from."
                    : "Nothing written yet."}
        </p>
      )}
      {note && (
        <p className="gd-note" role="status">
          {note}
        </p>
      )}
      <SetupAsks room="green" />
      {board?.feeds?.length ? (
        <details className="gd-from">
          <summary data-state={down.length ? "failed" : "live"}>
            <i aria-hidden="true" />
            {down.length ? `${down.map((f) => f.name).join(" and ")} not answering` : `All ${board.feeds.length} sources answering`}
            <span>Show sources</span>
          </summary>
          <SourcesList feeds={board.feeds} now={now} />
        </details>
      ) : (
        <p className="gd-note">Sleeper's public league data.</p>
      )}
      <p className="gd-note">Read-only: the Desk never makes a move in your league. The win and playoff chances are worked out here from both teams' projections.</p>
      <Keeper page="green" className="gd-keeper" />
    </>
  );
}
