import { useState, type FormEvent } from "react";
import { propose } from "@ceo/desk/IdeaCard.tsx";
import { ensureSignedIn } from "@ceo/engine/web/signin.ts";
import { RESULT_LINE } from "@ceo/engine/web/SignIn.tsx";
import { MAX_IDEA_CHARS, MAX_IDEAS, useAnnex, type Idea } from "../data/annex.ts";
import { GlassCard } from "./GlassCard.tsx";

/**
 * The nursery (#1375): ideas for pop-ups that don't exist yet, each a seedling under its own bell jar. They are private
 * to Nikita's passkey until one is sent to the Foundry, which puts its words up as an issue on GitHub, so that asks once
 * more first.
 */
const ISSUES = "https://github.com/nikitapage10/C.E.O./issues/";

/** Signed in, or signs in now; null when it went through, else why not. */
async function signIn(): Promise<string | null> {
  if (useAnnex.getState().signedIn) return null;
  const r = await ensureSignedIn();
  if (r !== "ok") return RESULT_LINE[r];
  await useAnnex.getState().refresh();
  return null;
}

function Seedling({ idea }: { idea: Idea }) {
  const changeIdea = useAnnex((s) => s.changeIdea);
  const [ask, setAsk] = useState<"send" | "pull" | null>(null);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState("");
  const pull = async () => {
    setBusy(true);
    setSaid((await changeIdea({ remove: idea.id })) ?? "");
    setBusy(false);
  };
  const send = async () => {
    setBusy(true);
    setSaid("");
    let issue: number | null = null;
    let held = "";
    const r = await propose(
      `A new pop-up for the Annex: ${idea.text}`,
      [],
      () => {},
      (n) => (issue = n),
      (m) => (held = m),
    );
    if (issue) setSaid((await changeIdea({ sent: idea.id, issue })) ?? "");
    else setSaid(held || (r === "signed-out" ? "Sign in again, then send it." : "The Foundry didn't take it. Try again."));
    setAsk(null);
    setBusy(false);
  };
  return (
    <li>
      <p className="an-idea">{idea.text}</p>
      {ask ? (
        <div className="an-acts">
          <span className="an-ask">{ask === "send" ? "Its words go up as a public issue." : "Pull it up for good?"}</span>
          <button type="button" className="an-btn an-btn--go" disabled={busy} onClick={() => void (ask === "send" ? send() : pull())}>
            {ask === "send" ? (busy ? "Sending…" : "Send it") : "Pull it"}
          </button>
          <button type="button" className="an-btn" disabled={busy} onClick={() => setAsk(null)}>
            Not yet
          </button>
        </div>
      ) : (
        <div className="an-acts">
          {idea.issue ? (
            <a className="an-btn" href={`${ISSUES}${idea.issue}`} target="_blank" rel="noreferrer noopener">
              At the Foundry, #{idea.issue}
            </a>
          ) : (
            <button type="button" className="an-btn" onClick={() => setAsk("send")}>
              Send to the Foundry
            </button>
          )}
          <button type="button" className="an-btn" onClick={() => setAsk("pull")}>
            Pull
          </button>
        </div>
      )}
      {said && (
        <p className="an-say" role="status">
          {said}
        </p>
      )}
    </li>
  );
}

export function NurseryCard({ onClose }: { onClose: () => void }) {
  const { ideas, signedIn, changeIdea } = useAnnex();
  const [text, setText] = useState("");
  const [said, setSaid] = useState("");
  const [busy, setBusy] = useState(false);
  const full = ideas.length >= MAX_IDEAS;
  const plant = async (e: FormEvent) => {
    e.preventDefault();
    if (!text.trim() || busy) return;
    setBusy(true);
    const wrong = (await signIn()) ?? (await changeIdea({ add: text }));
    if (!wrong) setText("");
    setSaid(wrong ?? "");
    setBusy(false);
  };
  return (
    <GlassCard label="The nursery" figure={ideas.length} unit={ideas.length === 1 ? "idea planted" : "ideas planted"} onClose={onClose}>
      {full ? (
        <p className="an-say">All {MAX_IDEAS} jars are taken. Send one on or pull one to plant another.</p>
      ) : (
        <form className="an-plant" onSubmit={(e) => void plant(e)}>
          <label htmlFor="an-plant-in">What should pop up next?</label>
          <textarea id="an-plant-in" rows={2} maxLength={MAX_IDEA_CHARS} value={text} onChange={(e) => setText(e.target.value)} placeholder="A short project, in a line or two" />
          <button type="submit" className="an-btn an-btn--go" disabled={busy || !text.trim()}>
            {busy ? "Planting…" : "Plant it"}
          </button>
        </form>
      )}
      {said && (
        <p className="an-say" role="status">
          {said}
        </p>
      )}
      {ideas.length > 0 && (
        <ol className="an-seedlings">
          {[...ideas].reverse().map((i) => (
            <Seedling key={i.id} idea={i} />
          ))}
        </ol>
      )}
      <p className="an-say">{signedIn ? "Only you can see these until you send one to the Foundry." : "Ideas are private to your passkey. Planting one asks you to sign in."}</p>
    </GlassCard>
  );
}
