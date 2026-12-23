import { createPortal } from "react-dom";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { micPress, micRelease } from "@ceo/desk/roomvoice/roomVoice.ts";
import { clock, epLabel, isPosted, OUT_TEXT, whenText, type Episode } from "../data/desk.ts";
import { Pic } from "./Glance.tsx";
import { foldersOf, NoteRow, Scrub, useEdit, type EditProps } from "./screens.tsx";
import type { ScreenId } from "./soundstage.ts";

/** Everything that isn't watching and commenting, one tap away behind the dots. */
const TOOLS: { id: ScreenId; t: string; s: string }[] = [
  { id: "edit", t: "All the edit tools", s: "Stages, versions, stretches, compare, publish" },
  { id: "stats", t: "Schedule and numbers", s: "What goes out when, and how posts are doing" },
  { id: "writers", t: "Writer's desk", s: "Scripts, ideas, the rulebook" },
  { id: "mix", t: "Mix board", s: "Voice, music and effects" },
];

type SheetId = "cuts" | "notes" | "more";

/**
 * The Studio on a phone (Nikita, 2026-12-23: "the mobile version still looks pretty complicated"; on a phone it's for
 * reviewing videos and commenting on them, quickly). One screen that never scrolls and has no 3D: the cut, its scrub
 * bar and one comment box. Tapping the box pauses the cut, so the comment lands on the moment he saw. The other cuts,
 * the comments so far and every other tool are sheets that stay away until he asks.
 */
export function PhoneReview(p: EditProps & { video: ReactNode; openTool: (id: ScreenId) => void }) {
  const { ep, player, run, busy, desk } = p;
  const e = useEdit(p);
  const [sheet, setSheet] = useState<SheetId | null>(null);
  const resume = useRef(false);
  // Approve asks once: a thumb lands there easily.
  const [sure, setSure] = useState(false);
  useEffect(() => setSure(false), [ep?.id, p.version]);
  if (!ep) return <p className="px-empty st-pr-none">No cut to watch yet. The Director puts the next one here.</p>;
  const { timed, text, setText, here, drafts, versions, stage } = e;
  const when = isPosted(ep) ? "Posted" : ep.out ? `${whenText(ep.out.at)} · ${OUT_TEXT[ep.out.state]}` : "Not scheduled yet";
  const pause = () => {
    if (!player.playing) return;
    resume.current = true;
    player.toggle();
  };
  const say = {
    onPointerDown: (ev: React.PointerEvent) => {
      ev.preventDefault();
      micPress("studio");
    },
    onPointerUp: () => micRelease(),
    onPointerCancel: () => micRelease(),
    onContextMenu: (ev: React.MouseEvent) => ev.preventDefault(),
  };

  return (
    <div className="st-pr" aria-label="Review a cut">
      <header className="st-pr-top">
        <button type="button" className="st-pr-pick" onClick={() => setSheet("cuts")} aria-label={`${epLabel(ep)}, ${ep.title}. Choose another cut`}>
          <b>
            {epLabel(ep)} · {ep.title}
          </b>
          <small>{when}</small>
          <i aria-hidden="true">⌄</i>
        </button>
        <button type="button" className="st-pr-dots" onClick={() => setSheet("more")} aria-label="More">
          •••
        </button>
      </header>

      <div className="st-pr-view">
        {timed ? (
          <>
            {p.video}
            <button type="button" className="px-tap" onClick={player.toggle} aria-label={player.playing ? "Pause" : "Play"}>
              <span className="px-bigplay" data-hide={player.playing || undefined} aria-hidden="true">
                ▶
              </span>
            </button>
            <button type="button" className="px-full st-pr-full" onClick={p.fullscreen} aria-label="Full screen">
              ⛶
            </button>
          </>
        ) : (
          <p className="px-empty">No video for this one yet.</p>
        )}
        {here.length > 0 && (
          <button type="button" className="st-pr-count" onClick={() => setSheet("notes")}>
            {here.length} comment{here.length === 1 ? "" : "s"}
          </button>
        )}
      </div>

      <div className="st-pr-dock">
        {timed && (
          <div className="st-pr-line">
            <span>{clock(player.t)}</span>
            <Scrub player={player} notes={here} mark={{}} setMark={() => undefined} />
            <span>{clock(player.dur)}</span>
          </div>
        )}
        <form
          className="px-compose"
          onSubmit={(f) => {
            f.preventDefault();
            e.add();
            // Back to the cut: the keyboard goes, and it plays on if the comment is what stopped it.
            (document.activeElement as HTMLElement | null)?.blur();
            if (resume.current && !player.playing) player.toggle();
            resume.current = false;
          }}
        >
          <input value={text} onFocus={pause} onChange={(x) => setText(x.target.value)} maxLength={2000} placeholder={timed ? `Comment at ${clock(player.t)}` : "Comment"} aria-label={timed ? `Comment at ${clock(player.t)}` : "Comment"} enterKeyHint="done" />
          {text.trim() ? (
            // Pressing Add must not take the focus first: the keyboard would close and move the button from under the finger.
            <button type="submit" className="px-add" disabled={busy} onPointerDown={(ev) => ev.preventDefault()}>
              Add
            </button>
          ) : (
            <button type="button" className="px-mic" aria-label="Hold to say a comment" {...say}>
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M12 15a3 3 0 0 0 3-3V6a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3Zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.9V21h2v-2.1A7 7 0 0 0 19 12h-2Z" fill="currentColor" />
              </svg>
            </button>
          )}
        </form>
        {/* At most one big button: send what he wrote, or say the cut is good. */}
        {e.asking ? (
          <div className="st-pr-ask" role="group" aria-label="A render is under way">
            <button type="button" className="px-send" disabled={busy} onClick={() => e.sendNow(false)}>
              Stop the render, fix now
            </button>
            <button type="button" className="px-send" disabled={busy} onClick={() => e.sendNow(true)}>
              Next version
            </button>
          </div>
        ) : drafts.length > 0 ? (
          <button type="button" className="px-send st-pr-act" disabled={busy} onClick={() => (e.asks ? e.setAsking(true) : e.sendNow(false))}>
            Send {drafts.length} comment{drafts.length === 1 ? "" : "s"} to the Director
          </button>
        ) : e.canApprove && stage.id !== "post" ? (
          sure ? (
            <div className="st-pr-ask" role="group" aria-label="Approve this cut?">
              <button type="button" className="px-go" disabled={busy} onClick={e.approve}>
                Yes, approve it
              </button>
              <button type="button" onClick={() => setSure(false)}>
                Not yet
              </button>
            </div>
          ) : (
            <button type="button" className="px-go st-pr-act" disabled={busy} onClick={() => setSure(true)}>
              Looks good
            </button>
          )
        ) : null}
      </div>

      {sheet === "cuts" && <Cuts episodes={desk.episodes} on={ep} close={() => setSheet(null)} open={p.openEp} />}
      {sheet === "notes" && (
        <Sheet title="Comments" close={() => setSheet(null)}>
          <ul className="sx-notes-list">
            {here.map((n) => (
              <NoteRow
                key={n.id}
                n={n}
                seek={
                  timed
                    ? (t) => {
                        player.seek(t);
                        setSheet(null);
                      }
                    : undefined
                }
                drop={n.state === "draft" ? () => void run({ action: "unnote", id: n.id }, "Comment dropped.") : undefined}
              />
            ))}
          </ul>
        </Sheet>
      )}
      {sheet === "more" && (
        <Sheet title="More" close={() => setSheet(null)}>
          {versions.length > 1 && (
            <label className="st-pr-ver">
              Version
              <select value={p.version} onChange={(x) => p.setVersion(Number(x.target.value))}>
                {[...versions].reverse().map((v, i) => (
                  <option key={v.v} value={v.v}>
                    v{v.v}
                    {i === 0 ? " (latest)" : ""}
                  </option>
                ))}
              </select>
            </label>
          )}
          <ul className="st-pr-tools">
            {TOOLS.map((t) => (
              <li key={t.id}>
                <button type="button" onClick={() => p.openTool(t.id)}>
                  <b>{t.t}</b>
                  <small>{t.s}</small>
                </button>
              </li>
            ))}
          </ul>
        </Sheet>
      )}
    </div>
  );
}

/** Another cut to watch: what's coming up first, then the rest by folder. */
function Cuts({ episodes, on, open, close }: { episodes: readonly Episode[]; on: Episode; open: (id: string) => void; close: () => void }) {
  const folders = useMemo(() => foldersOf(episodes), [episodes]);
  const [id, setId] = useState(() => folders.find((f) => f.groups.some((g) => g.items.some((x) => x.id === on.id)))?.id ?? folders[0]?.id);
  const folder = folders.find((f) => f.id === id);
  return (
    <Sheet title="Choose a cut" close={close}>
      <div className="st-pr-folders" role="tablist" aria-label="Folders">
        {folders.map((f) => (
          <button key={f.id} type="button" role="tab" aria-selected={f.id === id} onClick={() => setId(f.id)}>
            {f.t}
          </button>
        ))}
      </div>
      {folder?.groups.map((g) => (
        <section key={g.t}>
          {g.t && <h3>{g.t}</h3>}
          <ul className="st-pr-cuts">
            {g.items.map((x) => (
              <li key={x.id}>
                <button
                  type="button"
                  aria-current={x.id === on.id || undefined}
                  onClick={() => {
                    open(x.id);
                    close();
                  }}
                >
                  <span className="st-pr-thumb">
                    <Pic src={x.stages.post?.cover} />
                  </span>
                  <span>
                    <b>{x.title}</b>
                    <small>
                      {g.t ? "" : epLabel(x)}
                      {isPosted(x) ? " · Posted" : x.out ? ` · ${whenText(x.out.at)}` : ""}
                    </small>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </Sheet>
  );
}

function Sheet({ title, close, children }: { title: string; close: () => void; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const closeRef = useRef(close);
  closeRef.current = close;
  useEffect(() => {
    const was = document.activeElement as HTMLElement | null;
    box.current?.focus();
    const key = (e: KeyboardEvent) => e.key === "Escape" && closeRef.current();
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("keydown", key);
      was?.focus?.();
    };
  }, []);
  // On the Desk itself: inside the page it would lie under the phone's own bars.
  return createPortal(
    <div className="st-pr-shade" data-room="studio" onClick={(e) => e.target === e.currentTarget && close()}>
      <div className="st-pr-sheet" role="dialog" aria-modal="true" aria-label={title} ref={box} tabIndex={-1}>
        <header>
          <h2>{title}</h2>
          <button type="button" onClick={close} aria-label="Close">
            ×
          </button>
        </header>
        <div className="st-pr-in">{children}</div>
      </div>
    </div>,
    document.querySelector(".desk") ?? document.body,
  );
}
