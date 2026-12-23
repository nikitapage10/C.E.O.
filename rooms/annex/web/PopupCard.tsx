import { useState } from "react";
import { ensureSignedIn } from "@ceo/engine/web/signin.ts";
import { RESULT_LINE } from "@ceo/engine/web/SignIn.tsx";
import { useAnnex, type Growth, type Popup, type PopupStatus } from "../data/annex.ts";
import { LANTERN_COLOUR, LANTERNS, lanternJobs, matchOf, since, useJobs, type JobState } from "../data/jobs.ts";
import { PARTY_COLOUR, type PartyKey } from "../data/model.ts";
import { GlassCard } from "./GlassCard.tsx";

const LANTERN_WORD: Record<(typeof LANTERNS)[number], string> = { new: "New", saved: "Saved", applied: "Applied" };
const PARTY_WORD: Record<PartyKey, string> = { D: "Democratic", R: "Republican", I: "Independent", O: "Other" };

function Split({ parts, label }: { parts: { name: string; colour: string; n: number }[]; label: string }) {
  return (
    <div className="an-split">
      <div aria-hidden="true">
        {parts
          .filter((p) => p.n > 0)
          .map((p) => (
            <i key={p.name} style={{ flexGrow: p.n, background: p.colour }} />
          ))}
      </div>
      <ul aria-label={label}>
        {parts.map((p) => (
          <li key={p.name}>
            <i style={{ background: p.colour }} />
            <b>{p.n.toLocaleString("en-US")}</b> {p.name}
          </li>
        ))}
      </ul>
    </div>
  );
}

function Jobs({ onOpen }: { onOpen: (job: string | null) => void }) {
  const { load, view } = useJobs();
  const [said, setSaid] = useState("");
  if (load === "signed-out")
    return (
      <>
        <p className="an-say">The Job search is private, so its lanterns stay dark until you sign in.</p>
        <button
          type="button"
          className="an-btn"
          onClick={async () => {
            const r = await ensureSignedIn();
            if (r !== "ok") return setSaid(RESULT_LINE[r]);
            setSaid("");
            void useAnnex.getState().refresh();
            void useJobs.getState().refresh();
          }}
        >
          Sign in with your passkey
        </button>
        {said && <p className="an-say">{said}</p>}
      </>
    );
  if (!view) return <p className="an-say">{load === "failed" ? "The Job search isn't reachable right now." : "Lighting the lanterns…"}</p>;
  const lit = lanternJobs(view);
  const n = (s: JobState) => lit.filter((j) => j.state === s).length;
  const best = lit.filter((j) => j.state !== "applied").slice(0, 3);
  const last = view.runs[0];
  return (
    <>
      <Split label="The lanterns" parts={LANTERNS.map((s) => ({ name: LANTERN_WORD[s], colour: LANTERN_COLOUR[s], n: n(s) }))} />
      {best.length > 0 && (
        <ol className="an-best" aria-label="Best matches">
          {best.map((j) => (
            <li key={j.id}>
              <button type="button" onClick={() => onOpen(j.id)}>
                <em style={{ color: LANTERN_COLOUR[j.state as "new" | "saved"] }}>{matchOf(j)}</em>
                <span>
                  <b>{j.title}</b>
                  <small>
                    {j.company}
                    {j.location && ` · ${j.location}`}
                  </small>
                </span>
              </button>
            </li>
          ))}
        </ol>
      )}
      <p className="an-say">
        {last ? `Last searched ${since(Date.now() - Date.parse(last.at))}. ` : ""}
        The brighter and lower a lantern hangs, the better the match.
      </p>
    </>
  );
}

const past = (until: string) => !!until && Date.parse(`${until} 23:59`) < Date.now();

export function PopupCard({ popup, status, growth, onOpen, onShelve, onClose }: { popup: Popup; status: PopupStatus; growth?: Growth; onOpen: (job: string | null) => void; onShelve: () => void; onClose: () => void }) {
  const jobs = useJobs((s) => s.view);
  const isJobs = popup.id === "jobs";
  const n = isJobs ? (jobs ? lanternJobs(jobs).length : null) : growth ? growth.parts.reduce((t, p) => t + p.n, 0) : null;
  const over = past(popup.until);
  return (
    <GlassCard
      label={popup.name}
      figure={n === null ? "–" : n.toLocaleString("en-US")}
      unit={isJobs ? "jobs on the tree" : "races called"}
      onClose={onClose}
      foot={
        <>
          <button type="button" className="an-btn an-btn--go" onClick={() => onOpen(null)}>
            Open {popup.name}
          </button>
          <button type="button" className="an-btn" onClick={onShelve} title={`Pauses ${popup.pauses}. Its keys, code and settings are kept, and Re-spin brings it back.`}>
            Shelve
          </button>
        </>
      }
    >
      {isJobs ? (
        <Jobs onOpen={onOpen} />
      ) : (
        <>
          {growth && growth.parts.length > 0 && (
            <Split label="Races called" parts={(Object.keys(PARTY_COLOUR) as PartyKey[]).flatMap((k) => growth.parts.filter((p) => p.colour === PARTY_COLOUR[k]).map((p) => ({ name: PARTY_WORD[k], colour: p.colour, n: p.n })))} />
          )}
          <p className="an-say">{growth ? `${growth.note}. The bed splits the way the calls did, in each winner's colour.` : "No results to show right now."}</p>
          <p className="an-say">{popup.line}.</p>
        </>
      )}
      {popup.until && <p className={`an-say${over ? " is-due" : ""}`}>{over && status === "live" ? `Its run ended ${popup.until}. It can go on the Shelf.` : `Runs to ${popup.until}.`}</p>}
    </GlassCard>
  );
}
