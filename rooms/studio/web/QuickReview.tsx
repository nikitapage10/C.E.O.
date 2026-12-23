import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { useDeskAuth } from "@ceo/engine/web/signin.ts";
import { act, clock, loadDesk, NOTE_STATE_TEXT, versionsOf, whenText, type DeskAction, type DeskView } from "../data/desk.ts";
import { draftsOf, epLabel, toReview } from "../data/review.ts";
import { usePlayUrl } from "./playUrl.ts";
import "./quickReview.css";

/**
 * A cut to review on a phone (@ceo/desk/quick; Nikita, 2026-12-23: in the Studio on his phone he'd "just review and
 * comment on and improve on edits of the videos"). The cut that waits on him, as big as the phone allows; a note lands
 * on the moment he started writing it, and the cut keeps playing while he does. Send hands the notes to the Director.
 * The desk's own data and actions (../data/desk.ts); versions side by side, the script and publishing stay on the page.
 */

export function QuickReview() {
  const [desk, setDesk] = useState<DeskView | null>(null);
  const [down, setDown] = useState(false);
  const [pick, setPick] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [at, setAt] = useState<number | null>(null);
  const [t, setT] = useState(0);
  const [dur, setDur] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const [sure, setSure] = useState(false);
  const video = useRef<HTMLVideoElement>(null);

  const read = useCallback(async () => {
    const l = await loadDesk();
    if (l.state === "out") return useDeskAuth.getState().lost();
    setDown(l.state === "down");
    if (l.state === "ready") setDesk(l.view);
  }, []);
  useEffect(() => void read(), [read]);

  const cuts = desk ? toReview(desk.episodes) : [];
  const ep = cuts.find((e) => e.id === pick) ?? cuts[0];
  const versions = versionsOf(ep?.stages.render);
  const cut = versions[versions.length - 1];
  const src = usePlayUrl(cut?.media);
  useEffect(() => {
    setAt(null);
    setText("");
    setT(0);
    setDur(0);
    setPlaying(false);
    setSure(false);
  }, [ep?.id]);

  if (!desk) return <p className="qr-say">{down ? "The Studio didn't answer. Shut this and try again." : "Fetching the cuts…"}</p>;
  if (!ep || !cut) return <p className="qr-say">No cut is waiting on you. The next one shows up here when it is ready to watch.</p>;

  const notes = desk.notes.filter((n) => n.episode === ep.id && n.stage === "render" && (n.version === undefined || n.version === cut.v)).sort((a, b) => (a.t ?? -1) - (b.t ?? -1));
  const drafts = draftsOf(desk, ep.id);
  const run = async (body: DeskAction, done: string): Promise<boolean> => {
    setBusy(true);
    setSaid(null);
    const why = await act(body);
    if (!why) await read();
    setBusy(false);
    setSaid(why ?? done);
    return !why;
  };
  const toggle = () => {
    const v = video.current;
    if (!v) return;
    if (v.paused) void v.play().catch(() => setSaid("The cut didn't start. Tap it once more."));
    else v.pause();
  };
  const seek = (to: number) => {
    if (video.current) video.current.currentTime = to;
    setT(to);
  };
  const write = (s: string) => {
    // The moment is where he started writing, not where the cut has run on to by the end.
    if (s && at === null) setAt(Math.round((video.current?.currentTime ?? 0) * 10) / 10);
    if (!s) setAt(null);
    setText(s);
  };
  const add = async (e: FormEvent) => {
    e.preventDefault();
    const words = text.trim();
    if (!words || busy) return;
    const when = at ?? 0;
    if (await run({ action: "note", text: words, episode: ep.id, stage: "render", via: "typed", version: cut.v, t: when }, `Noted at ${clock(when)}.`)) {
      setText("");
      setAt(null);
    }
  };

  return (
    <div className="qr">
      {cuts.length > 1 && (
        <div className="qr-cuts" role="group" aria-label="Cuts">
          {cuts.map((e) => (
            <button key={e.id} type="button" aria-pressed={e.id === ep.id} onClick={() => setPick(e.id)}>
              {epLabel(e)}
            </button>
          ))}
        </div>
      )}
      <div className="qr-watch">
        <div className="qr-frame">
          <video key={cut.media} ref={video} src={src} playsInline preload="metadata" onClick={toggle} onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onTimeUpdate={(e) => setT(e.currentTarget.currentTime)} onLoadedMetadata={(e) => setDur(Number.isFinite(e.currentTarget.duration) ? e.currentTarget.duration : 0)} />
          {!playing && (
            <span className="qr-big" aria-hidden="true">
              <svg viewBox="0 0 24 24">
                <path d="M8 5l12 7-12 7z" />
              </svg>
            </span>
          )}
        </div>
        <div className="qr-bar">
          <button type="button" className="qr-play" onClick={toggle} aria-label={playing ? "Pause" : "Play"}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d={playing ? "M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" : "M8 5l12 7-12 7z"} />
            </svg>
          </button>
          <div className="qr-scrub">
            {dur > 0 && notes.map((n) => n.t !== undefined && <i key={n.id} style={{ left: `${Math.min(100, (n.t / dur) * 100)}%` }} aria-hidden="true" />)}
            <input type="range" min={0} max={dur || 1} step={0.1} value={Math.min(t, dur || 1)} disabled={!dur} onChange={(e) => seek(Number(e.target.value))} aria-label="Where in the cut" aria-valuetext={clock(t)} />
          </div>
          <span className="qr-t">
            {clock(t)} / {clock(dur)}
          </span>
        </div>
      </div>
      <div className="qr-notes">
        <h3>
          {epLabel(ep)}: {ep.title}
        </h3>
        <small>
          Version {cut.v}
          {cut.label ? `, ${cut.label}` : ""}
          {ep.out ? `. Goes out ${whenText(ep.out.at).replace(/^To/, "to")}` : ""}
        </small>
        {notes.length > 0 && (
          <ul>
            {notes.map((n) => (
              <li key={n.id}>
                <button type="button" className="qr-go" onClick={() => n.t !== undefined && seek(n.t)} disabled={n.t === undefined}>
                  <b>{n.t !== undefined ? clock(n.t) : "All"}</b>
                  <span>
                    {n.text}
                    {n.state !== "draft" && <small>{NOTE_STATE_TEXT[n.state ?? "sent"]}</small>}
                  </span>
                </button>
                {n.state === "draft" && (
                  <button type="button" className="qr-drop" disabled={busy} aria-label={`Drop the note: ${n.text}`} onClick={() => void run({ action: "unnote", id: n.id }, "Note dropped.")}>
                    <svg viewBox="0 0 16 16" aria-hidden="true">
                      <path d="M4 4l8 8M12 4l-8 8" />
                    </svg>
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="qr-dock">
        {said && (
          <p role="status" className="qr-said">
            {said}
          </p>
        )}
        <form onSubmit={(e) => void add(e)}>
          <input type="text" value={text} maxLength={2000} onChange={(e) => write(e.target.value)} placeholder="Say what to change here" aria-label="Note" autoComplete="off" enterKeyHint="send" />
          <button type="submit" className="qk-btn" disabled={busy || !text.trim()}>
            {at !== null ? `Note at ${clock(at)}` : "Note"}
          </button>
        </form>
        <div className="qr-acts">
          {drafts.length > 0 ? (
            <button type="button" className="qk-btn is-pri" disabled={busy} onClick={() => void run({ action: "send", episode: ep.id, stage: "render" }, "Sent. The Director takes it from here.")}>
              Send {drafts.length === 1 ? "1 note" : `${drafts.length} notes`}
            </button>
          ) : sure ? (
            <>
              <button type="button" className="qk-btn is-pri" disabled={busy} onClick={() => void run({ action: "approve", episode: ep.id, stage: "render" }, `${epLabel(ep)} approved.`).then(() => setSure(false))}>
                Yes, approve this cut
              </button>
              <button type="button" className="qk-btn" onClick={() => setSure(false)}>
                Not yet
              </button>
            </>
          ) : (
            <button type="button" className="qk-btn" disabled={busy} onClick={() => setSure(true)}>
              Looks good
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
