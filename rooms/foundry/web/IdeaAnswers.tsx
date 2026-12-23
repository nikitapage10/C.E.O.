import { FOUNDRY_THREAD } from "@ceo/desk/deskData.ts";
import { Mic, soon, useIdeaChoice, type Setup } from "@ceo/desk/IdeaCard.tsx";
import { usePictureLinks } from "@ceo/desk/ideaImages.ts";
import { DeskSignIn } from "@ceo/engine/web/SignIn.tsx";
import type { Crate } from "../../../apps/world/src/foundry.ts";

/** An idea waiting for Nikita's pick: what it is, Rivet's question, its pictures, and the buttons that decide it. */
export function IdeaBody({ crate, setup }: { crate: Crate; setup: Setup }) {
  const c = useIdeaChoice(crate, setup);
  const pictures = usePictureLinks(crate.images);
  return (
    <div className="fo-card" data-asking={crate.asking || undefined}>
      {crate.pitch && <p className="fo-card-p">{crate.pitch}</p>}
      {crate.asking && crate.question && <p className="fo-card-q">“{crate.question}”</p>}
      {pictures.length > 0 && (
        <ul className="fo-card-pics">
          {pictures.map((u, n) => (
            <li key={u}>
              <a href={u} target="_blank" rel="noreferrer" title="Open the picture">
                <img src={u} alt={`Picture ${n + 1}`} loading="lazy" />
              </a>
            </li>
          ))}
        </ul>
      )}
      <IdeaAnswers c={c} crate={crate} setup={setup} />
    </div>
  );
}

/** Build, Not this one, Revise and (for a question) the answer box; the sign-in step when it's needed. */
function IdeaAnswers({ c, crate, setup }: { c: ReturnType<typeof useIdeaChoice>; crate: Crate; setup: Setup }) {
  if (crate.number < 0 && !crate.revising) return <p className="fo-note">Shaped. Saving it to GitHub…</p>;
  if (crate.revising) return <p className="fo-note">{`Waiting for Rivet: she picks up your notes ${soon()}.`}</p>;
  if (c.mode === "done") return <p className="fo-ok">{c.result}</p>;
  if (c.mode === "failed")
    return (
      <p className="fo-note">
        That didn't go through. Try again, or pick in the{" "}
        <a href={FOUNDRY_THREAD} target="_blank" rel="noreferrer">
          Foundry thread
        </a>
        .
      </p>
    );
  if (c.mode === "signin") return <DeskSignIn compact onDone={c.resume} onCancel={c.cancelSignIn} />;
  const busy = c.mode === "busy";
  return (
    <>
      <div className="fo-card-do" title={!c.ready ? (setup ? "Set the Key Vault secrets to pick from here" : "Checking…") : undefined}>
        <button className="fl-btn is-pri" type="button" disabled={!c.ready || busy} onClick={() => void c.go("build")}>
          {c.asking ? "Build as is" : "Build"}
        </button>
        {c.asking ? (
          <button className="fl-btn" type="button" disabled={!c.ready || busy} onClick={() => c.setMode(c.mode === "answer" ? "idle" : "answer")}>
            Answer Rivet
          </button>
        ) : (
          <button className="fl-btn" type="button" disabled={!c.ready || busy} onClick={() => c.setMode(c.mode === "revise" ? "idle" : "revise")}>
            Revise
          </button>
        )}
        <button className="fl-btn is-ghost" type="button" disabled={!c.ready || busy} onClick={() => void c.go("pass")}>
          Not this one
        </button>
      </div>
      {(c.mode === "answer" || c.mode === "revise") && (
        <form
          className="fo-reply"
          onSubmit={(e) => {
            e.preventDefault();
            if (c.note.trim()) void c.go(c.mode === "answer" ? "answer" : "revise");
          }}
        >
          <input className="wv-input" type="text" value={c.note} onChange={(e) => c.setNote(e.target.value)} placeholder={c.dictation.listening ? "Listening…" : c.mode === "answer" ? "Your answer for Rivet" : "What should change?"} aria-label={c.mode === "answer" ? "Answer Rivet" : "Revise the idea"} autoFocus maxLength={2000} />
          {c.mode === "answer" && <Mic dictation={c.dictation} onToggle={c.toggleMic} label="Say your answer" />}
          <button type="submit" className="fl-btn is-pri" disabled={!c.note.trim()}>
            Send
          </button>
        </form>
      )}
      {c.held && (
        <p className="fo-note" role="alert">
          {c.held}
        </p>
      )}
    </>
  );
}
