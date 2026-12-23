import { useRef, useState } from "react";
import { propose, soon, type Setup } from "@ceo/desk/IdeaCard.tsx";
import { FOUNDRY_THREAD } from "@ceo/desk/deskData.ts";
import { useDictation } from "@ceo/desk/dictate.ts";
import { MAX_IMAGES, isImage, uploadImage } from "@ceo/desk/ideaImages.ts";
import { DeskSignIn } from "@ceo/engine/web/SignIn.tsx";
import { ensureSignedIn, useDeskAuth } from "@ceo/engine/web/signin.ts";
import { expectChange, pendingIdea, useFoundry } from "../../../apps/world/src/foundry.ts";

/** Shown until the Foundry function can reach GitHub: what unlocks the buttons, in one place. */
export function SetupNote() {
  return (
    <aside className="fy-setup" aria-label="One-time setup">
      <strong>One-time setup, then everything happens here.</strong>
      <p>
        The buttons go through the Azure functions, which need two Key Vault secrets (Key vaults → the C.E.O. vault → Secrets, then restart the Function App; docs/AZURE.md): <code>foundry-desk-key</code>, a long passphrase you invent and type once per device to enrol its passkey, and{" "}
        <code>foundry-github-token</code>, a GitHub token for this repo with Issues read and write. The private store (Azure Blob) comes with the template. A click then changes GitHub at once.
      </p>
    </aside>
  );
}

/** Nikita's own idea: say it or type it, and it is shaped into a card like the morning ones. */
type Pic = { id: string; file: File; preview: string; status: "wait" | "up" | "done" | "failed"; url?: string };

export function Propose({ setup }: { setup: Setup }) {
  const [note, setNote] = useState("");
  const [state, setState] = useState<"idle" | "busy" | "done" | "shaping" | "failed" | "signed-out" | "held">("idle");
  // What was typed before the mic started; dictation appends to it.
  const typed = useRef("");
  const dictation = useDictation((finished, tail) => setNote(`${typed.current}${typed.current && (finished || tail) ? " " : ""}${finished}${finished && tail ? " " : ""}${tail}`));
  const ready = setup?.buttons ?? false;
  const canPic = ready && (setup?.images ?? false);
  const [pics, setPics] = useState<Pic[]>([]);
  const [picNote, setPicNote] = useState("");
  const [held, setHeld] = useState("");
  const [dragging, setDragging] = useState(false);
  const pickFiles = useRef<HTMLInputElement>(null);
  const uploading = pics.some((p) => p.status === "up");
  // Pictures go up as soon as they are added while signed in; otherwise when the idea is sent.
  const known = useDeskAuth((s) => s.auth.status === "in");
  const upload = async (pic: Pic) => {
    setPics((l) => l.map((p) => (p.id === pic.id ? { ...p, status: "up" } : p)));
    const url = await uploadImage(pic.file);
    setPics((l) => l.map((p) => (p.id === pic.id ? { ...p, status: url ? "done" : "failed", url: url ?? undefined } : p)));
    return url;
  };
  const addFiles = (files: File[]) => {
    const found = files.filter(isImage);
    if (!canPic || !found.length) return;
    const room = Math.max(0, MAX_IMAGES - pics.length);
    setPicNote(found.length > room ? `Up to ${MAX_IMAGES} pictures on an idea.` : "");
    const fresh: Pic[] = found.slice(0, room).map((file) => ({ id: Math.random().toString(36).slice(2), file, preview: URL.createObjectURL(file), status: known ? "up" : "wait" }));
    if (!fresh.length) return;
    setPics((l) => [...l, ...fresh]);
    if (known) for (const p of fresh) void upload(p).then((u) => !u && setPicNote("That picture didn't upload. Try again."));
  };
  const dropPic = (id: string) => {
    setPicNote("");
    setPics((l) => {
      const gone = l.find((p) => p.id === id);
      if (gone) URL.revokeObjectURL(gone.preview);
      return l.filter((p) => p.id !== id);
    });
  };
  const submit = async () => {
    dictation.stop();
    setState("busy");
    // Signed in already, or one passkey tap now; otherwise the sign-in step shows under the idea.
    if ((await ensureSignedIn()) !== "ok") {
      setState("signed-out");
      return;
    }
    // Pictures not uploaded yet (added while signed out) go up now.
    const urls: string[] = [];
    for (const p of pics) {
      const url = p.status === "done" ? p.url! : await upload(p);
      if (!url) {
        setPicNote("That picture didn't upload. Try again.");
        setState("idle");
        return;
      }
      urls.push(url);
    }
    // The card goes on the board at once, in Nikita's words; GitHub's copy replaces it when the feed brings it.
    const card = pendingIdea(note, Date.now(), urls);
    const { addPending, settlePending, shapePending } = useFoundry.getState();
    addPending(card);
    const words = note;
    const kept = pics;
    setNote("");
    setPics([]);
    let number = card.number;
    const r = await propose(
      words,
      urls,
      (shape) => shapePending(number, shape),
      (issue) => {
        settlePending(number, issue);
        number = issue;
        expectChange();
      },
      setHeld,
    );
    if (r === "ok" || r === "shaping") {
      setState(r === "shaping" ? "shaping" : "done");
      expectChange();
    } else {
      settlePending(number, null);
      setNote(words);
      setPics(kept.map((p, n) => ({ ...p, status: "done" as const, url: urls[n] })));
      setState(r);
    }
  };
  const toggleMic = () => {
    if (dictation.listening) dictation.stop();
    else {
      typed.current = note.trim();
      dictation.start();
    }
  };
  // Until the Key Vault secrets are set, the Desk can't write to GitHub: the idea gets copied, and the Foundry
  // thread opens to paste it in.
  const handOver = async () => {
    dictation.stop();
    try {
      await navigator.clipboard.writeText(note.trim());
    } catch {
      // No clipboard (an http page, or denied): the text stays in the box to copy by hand.
    }
    window.open(FOUNDRY_THREAD, "_blank", "noopener");
    setState("done");
  };
  const status =
    state === "busy" ? "In the hall. Sending it to GitHub…" : state === "shaping" ? "In the hall. It is being shaped now." : state === "done" ? (ready ? `Sent. It turns into a card ${soon()}.` : "Copied. Paste it in the Foundry thread.") : "";
  return (
    <section className={`fo-suggest${dragging ? " is-drop" : ""}`} aria-label="Suggest an idea">
      <h2>What should be built next?</h2>
      <form
        className="wv-sug-form"
        onDragOver={(e) => {
          if (!canPic || !Array.from(e.dataTransfer.types).includes("Files")) return;
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setDragging(false)}
        onDrop={(e) => {
          setDragging(false);
          if (!canPic) return;
          e.preventDefault();
          addFiles(Array.from(e.dataTransfer.files));
        }}
        onSubmit={(e) => {
          e.preventDefault();
          if (!note.trim()) return;
          if (!ready) void handOver();
          else void submit();
        }}
      >
        <div className="wv-sug-box">
          <textarea
            className="wv-input"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            onPaste={(e) => {
              // Pictures on the clipboard become attachments; plain text pastes as usual.
              const files = Array.from(e.clipboardData.files).filter(isImage);
              if (!canPic || !files.length) return;
              if (!e.clipboardData.getData("text/plain")) e.preventDefault();
              addFiles(files);
            }}
            maxLength={2000}
            aria-label="Your idea"
            placeholder={dictation.listening ? "Listening… say the idea, then press the mic again." : canPic ? "Say it however it comes out, or paste and drop pictures." : "Say it however it comes out."}
          />
          {pics.length > 0 && (
            <ul className="fy-pics wv-sug-pics">
              {pics.map((p) => (
                <li key={p.id} className={`fy-pics__item${p.status === "up" ? " fy-pics__item--up" : ""}${p.status === "failed" ? " fy-pics__item--failed" : ""}`}>
                  <img src={p.preview} alt="" />
                  {p.status === "up" && <span className="fy-pics__state">Uploading…</span>}
                  {p.status === "failed" && <span className="fy-pics__state">Not sent</span>}
                  <button type="button" className="fy-pics__x" onClick={() => dropPic(p.id)} aria-label="Remove picture">
                    ×
                  </button>
                </li>
              ))}
            </ul>
          )}
          <div className="wv-sug-row">
            {dictation.supported && (
              <button type="button" className={`wv-mic${dictation.listening ? " is-on" : ""}`} onClick={toggleMic} aria-pressed={dictation.listening} aria-label={dictation.listening ? "Stop listening" : "Say the idea"} title={dictation.listening ? "Stop listening" : "Say the idea"}>
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor" />
                  <path d="M6 11a6 6 0 0 0 12 0M12 17v4M9 21h6" stroke="currentColor" strokeWidth="1.8" fill="none" strokeLinecap="round" />
                </svg>
              </button>
            )}
            {canPic && (
              <>
                <input ref={pickFiles} type="file" accept="image/*" multiple hidden onChange={(e) => (addFiles(Array.from(e.target.files ?? [])), (e.target.value = ""))} />
                <button type="button" className="wv-btn is-ic" onClick={() => pickFiles.current?.click()} disabled={pics.length >= MAX_IMAGES} aria-label="Add pictures" title="Add pictures">
                  <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" aria-hidden="true">
                    <rect x="1.5" y="2.5" width="13" height="11" rx="2" />
                    <circle cx="5.5" cy="6.5" r="1.3" />
                    <path d="m2 12 4-3.5 3 2.5 2-1.5 3 2.5" />
                  </svg>
                </button>
              </>
            )}
            <span className="wv-sug-sp" />
            <button type="submit" className="wv-btn is-pri" disabled={!note.trim() || state === "busy" || state === "signed-out" || uploading || setup === null}>
              {ready ? "Send it" : "Copy and open the thread"}
            </button>
          </div>
        </div>
      </form>
      {dictation.error && <p className="wv-act-note">{dictation.error}</p>}
      {picNote && <p className="wv-act-note">{picNote}</p>}
      {state === "failed" && <p className="wv-act-note">That didn't go through. Try again.</p>}
      {state === "held" && held && (
        <p className="wv-act-note" role="alert">
          {held}
        </p>
      )}
      {status && (
        <p className="wv-act-ok" role="status">
          {status}
        </p>
      )}
      {!ready && setup !== null && <p className="wv-act-note">Sending straight from here needs the Key Vault secrets. Until then this copies your idea and opens the Foundry thread to paste it.</p>}
      {/* Outside the form: the sign-in step has a form of its own. */}
      {ready && state === "signed-out" && <DeskSignIn compact onDone={() => void submit()} onCancel={() => setState("idle")} />}
      <p className="fh-small">It is read within a minute, comes back with a question if something is unclear, and joins Asked with a size and a plan.</p>
    </section>
  );
}
