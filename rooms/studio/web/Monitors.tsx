import { useEffect, useMemo, useRef, useState } from "react";
import { clock, epLabel, isExperiment, isPosted, slotText, STAGE_LINE, versionsOf, youtubeLine, youtubeOf, whenText, OUT_TEXT, isEpisode, type DeskAction, type DeskView, type Episode, type Stage } from "../data/desk.ts";
import { Carousels, openCarousels, YoutubeQueue } from "./Carousels.tsx";
import { Schedule } from "./Schedule.tsx";
import { usePlayUrl } from "./playUrl.ts";
import type { Player } from "./screens.tsx";

/**
 * The edit desk's side monitors and the analytics corner's schedule (#1299; Nikita, 2026-12-01: "the main screen is
 * obviously the editor. The side monitor will be like the reference monitor… you come up with a better idea"):
 *
 * - Reference, the left monitor: a second player that follows the program's playhead, set to an earlier version, an
 *   experiment, or the script. A and B flip the monitor (and what's heard) between the program and the reference at
 *   the same moment.
 * - Publish, the right monitor: the cut's readiness, where it goes, the standing slot, Publish and the YouTube
 *   upload, and the YouTube queue.
 * - Up next, in the analytics corner: the posting schedule by day (Schedule.tsx), any carousel still waiting for Publish
 *   and the YouTube schedule.
 *
 * Everything here is the desk's real state (GET /api/studio-desk); nothing posts without his tap.
 */

type Run = (body: DeskAction, done: string, after?: () => void) => Promise<void>;
const isVideo = (url: string) => /\.(mp4|mov|webm|m4v)(\?|$)/i.test(url);
const lines = (text: string) =>
  text
    .split(/\n+/)
    .map((l) => l.trim())
    .filter(Boolean);

/** What the reference monitor shows: an earlier version of this stage, an experiment's cut, or the script. */
export type RefSource = { k: "version"; v: number } | { k: "x"; id: string } | { k: "script" };

export interface RefOption {
  key: string;
  label: string;
  src: RefSource;
  media?: string;
}

/** The reference monitor's choices for this episode and stage: earlier versions newest first, the script, then the
 * experiments' newest cuts at the same stage. */
export function refOptions(desk: Pick<DeskView, "episodes">, ep: Episode | undefined, stage: Stage, version: number): RefOption[] {
  if (!ep) return [];
  const out: RefOption[] = [];
  for (const v of [...versionsOf(ep.stages[stage])].reverse())
    if (v.v !== version)
      out.push({
        key: `v${v.v}`,
        label: `v${v.v}${v.label ? ` · ${v.label}` : ""}`,
        src: { k: "version", v: v.v },
        media: v.media,
      });
  const script = ep.stages.mix?.text ?? ep.stages.pitch?.text;
  if (script) out.push({ key: "script", label: "The script", src: { k: "script" } });
  for (const x of desk.episodes) {
    if (!isExperiment(x) || x.id === ep.id) continue;
    const m = versionsOf(x.stages[stage]).at(-1)?.media;
    if (m)
      out.push({
        key: `x:${x.id}`,
        label: `${x.group ?? "Experiment"} · ${x.title}`,
        src: { k: "x", id: x.id },
        media: m,
      });
  }
  return out;
}

/** The script line at this moment, by its share of the runtime (the script has no timings of its own). */
export function lineAt(count: number, t: number, dur: number): number {
  if (count <= 0) return -1;
  if (!(dur > 0)) return 0;
  return Math.max(0, Math.min(count - 1, Math.floor((t / dur) * count)));
}

/** Keep a muted second player on the program's playhead: same moment, playing when it plays. */
function useFollow(el: HTMLVideoElement | null, player: Player, on: boolean) {
  useEffect(() => {
    if (!el || !on) return;
    const d = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : Infinity;
    const want = Math.max(0, Math.min(player.t, d - 0.05));
    if (el.readyState >= 1 && Math.abs(el.currentTime - want) > (player.playing ? 0.35 : 0.04)) el.currentTime = want;
    if (player.playing && el.paused && player.t < d) void el.play().catch(() => undefined);
    if ((!player.playing || player.t >= d) && !el.paused) el.pause();
  }, [el, on, player.t, player.playing]);
  useEffect(() => {
    if (el && !on && !el.paused) el.pause();
  }, [el, on]);
}

export interface RefProps {
  desk: DeskView;
  ep: Episode | undefined;
  stage: Stage;
  version: number;
  /** The program's media: the cut on the centre monitor. */
  program: string | undefined;
  player: Player;
  /** B is heard instead of the program while it's showing. */
  muteProgram: (muted: boolean) => void;
  /** Whether the monitor is in use; off, its players rest. */
  live: boolean;
  phone?: boolean;
}

export function RefScreen({ desk, ep, stage, version, program, player, muteProgram, live, phone }: RefProps) {
  // The script and post stages have no cut of their own: they compare against the render.
  const cmp: Stage = stage === "mix" ? "mix" : "render";
  const opts = useMemo(() => refOptions(desk, ep, cmp, stage === cmp ? version : 0), [desk, ep, cmp, stage, version]);
  const [key, setKey] = useState<string | null>(null);
  const [ab, setAb] = useState<"A" | "B">("B");
  // A new episode or stage opens on the newest earlier version, else the script.
  useEffect(() => {
    setKey(null);
    setAb("B");
  }, [ep?.id, stage]);
  const pick = opts.find((o) => o.key === key) ?? opts[0];
  const refMedia = pick?.media;
  const refPlay = usePlayUrl(refMedia);
  const progPlay = usePlayUrl(ab === "A" ? program : undefined);
  const [bEl, setBEl] = useState<HTMLVideoElement | null>(null);
  const [aEl, setAEl] = useState<HTMLVideoElement | null>(null);
  const isScript = pick?.src.k === "script";
  const hearB = live && ab === "B" && !!refMedia && !isScript;
  useFollow(bEl, player, live && !!refMedia && ab === "B");
  useFollow(aEl, player, live && ab === "A");
  useEffect(() => {
    if (bEl) bEl.muted = !hearB;
    muteProgram(hearB);
  }, [bEl, hearB, muteProgram]);
  useEffect(() => () => muteProgram(false), [muteProgram]);

  const script = isScript ? lines(ep?.stages.mix?.text ?? ep?.stages.pitch?.text ?? "") : [];
  const at = lineAt(script.length, player.t, player.dur);
  const box = useRef<HTMLOListElement>(null);
  useEffect(() => {
    const ol = box.current;
    const li = ol?.children[at] as HTMLElement | undefined;
    // Scroll the list itself, never the page (it sits on a monitor in 3D).
    if (ol && li) ol.scrollTop = Math.max(0, li.offsetTop - ol.clientHeight / 3);
  }, [at]);

  const stageT = STAGE_LINE.find((s) => s.id === cmp)?.t ?? cmp;
  return (
    <div className={`sx sx-ref${phone ? " is-phone" : ""}`}>
      <header className="sx-bar">
        <b className="sx-k">Reference</b>
        <span className="sx-title">{ep ? `${epLabel(ep)} · ${stageT}` : "Nothing open"}</span>
        {!isScript && refMedia && (
          <span className="sx-ab" role="group" aria-label="A or B">
            <button type="button" aria-pressed={ab === "A"} onClick={() => setAb("A")} title={`A: the program, v${version}`}>
              A
            </button>
            <button type="button" aria-pressed={ab === "B"} onClick={() => setAb("B")} title={`B: ${pick?.label ?? "the reference"}`}>
              B
            </button>
          </span>
        )}
      </header>
      {!ep || opts.length === 0 ? (
        <p className="sx-empty">{ep ? "Nothing to compare yet: no earlier version, experiment or script for this stage." : "Open an episode on the edit screen."}</p>
      ) : (
        <div className="sx-ref-grid">
          <aside className="sx-ref-src">
            <label>
              <span>Compare with</span>
              <select value={pick?.key} onChange={(e) => setKey(e.target.value)}>
                {opts.map((o) => (
                  <option key={o.key} value={o.key}>
                    {o.label}
                  </option>
                ))}
              </select>
            </label>
            <dl>
              <div>
                <dt>A</dt>
                <dd>Program · v{version || "–"}</dd>
              </div>
              <div>
                <dt>B</dt>
                <dd>{pick?.label}</dd>
              </div>
              <div>
                <dt>At</dt>
                <dd>
                  {clock(player.t)} <small>/ {clock(player.dur)}</small>
                </dd>
              </div>
            </dl>
            <p className="sx-hint">
              {isScript ? "The line follows the playhead by its share of the runtime." : "B follows the program's playhead. A and B flip the picture and the sound at the same moment."}
            </p>
          </aside>
          {isScript ? (
            <ol ref={box} className="sx-ref-script" aria-label="The script">
              {script.map((l, i) => (
                <li key={i} data-on={i === at || undefined}>
                  {l}
                </li>
              ))}
            </ol>
          ) : (
            <div className="sx-ref-pic" data-ab={ab}>
              {refMedia && isVideo(refMedia) ? (
                <video ref={setBEl} src={refPlay} crossOrigin="anonymous" playsInline muted preload="metadata" data-show={ab === "B" || undefined} />
              ) : refMedia ? (
                <>
                  <video ref={setBEl} className="is-audio" src={refPlay} crossOrigin="anonymous" playsInline muted preload="metadata" data-show={ab === "B" || undefined} />
                  {ab === "B" && <p className="sx-ref-audio">Sound only · {pick?.label}</p>}
                </>
              ) : null}
              {ab === "A" &&
                program &&
                (isVideo(program) ? (
                  <video ref={setAEl} src={progPlay} crossOrigin="anonymous" playsInline muted preload="metadata" data-show />
                ) : (
                  <p className="sx-ref-audio">Sound only · the program, v{version}</p>
                ))}
              <span className="sx-ref-tag">{ab === "A" ? `A · v${version}` : `B · ${pick?.label ?? ""}`}</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/* ───────────────────────────── Publish ───────────────────────────── */

/** The standing daily slot for a chapter (the Director's cadence: 10 AM Mountain), as the next time it comes round. */
export const CHAPTER_HOUR = 10;
export function nextSlot(now: number, hour = CHAPTER_HOUR, tz = "America/Denver"): number {
  const f = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    hour: "numeric",
    hourCycle: "h23",
  });
  let t = Math.ceil(now / 3_600_000) * 3_600_000;
  for (let i = 0; i < 49; i++, t += 3_600_000) if (Number(f.format(t)) % 24 === hour) return t;
  return t;
}

const ok = (s: { status: string } | undefined) => s?.status === "approved" || s?.status === "done";

/** What a cut needs before it can go: each line with whether it's there. */
export function readiness(ep: Episode): { t: string; ok: boolean; note: string }[] {
  // On the schedule, the files are what counts: the thread that made it posts it at its time.
  const o = ep.out;
  if (o)
    return [
      { t: "The cut", ok: !!o.video, note: o.video ? "Final file kept" : "None yet" },
      { t: "Cover", ok: !!o.cover, note: o.cover ? "Set" : "None yet" },
      { t: "Caption", ok: !!o.caption, note: o.caption ? "Written" : "None yet" },
      ...(isEpisode(ep) ? [{ t: "YouTube title and text", ok: o.youtube, note: o.youtube ? "Written" : "None yet" }] : []),
      { t: "Your OK", ok: o.state === "approved" || o.state === "sent", note: o.state === "approved" || o.state === "sent" ? "You called this cut done" : "Not yet. Tell the Director when it's done" },
    ];
  const post = ep.stages.post;
  const render = ep.stages.render;
  return [
    {
      t: "Script",
      ok: ok(ep.stages.pitch),
      note: ok(ep.stages.pitch) ? "Approved" : "Not approved yet",
    },
    {
      t: "Voice and mix",
      ok: ok(ep.stages.mix),
      note: ok(ep.stages.mix) ? "Approved" : "Not approved yet",
    },
    {
      t: "The cut",
      ok: ok(render) && !!(render?.media ?? post?.media),
      note: ok(render) ? `Approved · v${versionsOf(render).at(-1)?.v ?? 1}` : render?.media ? "Rendered, not approved" : "Not rendered yet",
    },
    {
      t: "Captions",
      ok: !!post?.captions?.length,
      note: post?.captions?.length ? `${post.captions.length} option${post.captions.length === 1 ? "" : "s"}` : "None yet",
    },
    { t: "Cover", ok: !!post?.cover, note: post?.cover ? "Set" : "None yet" },
    {
      t: "Post draft",
      ok: !!post?.draft,
      note: post?.draft ? "Ready to send" : "Waiting on the Director",
    },
  ];
}

/** Whether the YouTube upload can start for this episode (the same rule as the edit screen's, #1261). */
export function canYoutubeFor(desk: Pick<DeskView, "youtube">, ep: Episode | undefined): boolean {
  if (!ep || ep.bare) return false;
  const st = ep.stages.post;
  const yt = youtubeOf(desk, ep.id);
  return !!st && ["ready", "approved", "done"].includes(st.status) && !!(st.media ?? ep.stages.render?.media) && (!yt || yt.state === "failed");
}

const HOSTS: { id: string; t: string; re: RegExp }[] = [
  { id: "instagram", t: "Instagram", re: /instagram\.com/i },
  { id: "tiktok", t: "TikTok", re: /tiktok\.com/i },
];

export function PublishScreen({ desk, ep, run, busy, now = Date.now(), phone }: { desk: DeskView; ep: Episode | undefined; run: Run; busy: boolean; now?: number; phone?: boolean }) {
  if (!ep)
    return (
      <div className="sx sx-pub">
        <p className="sx-empty">Open an episode on the edit screen.</p>
      </div>
    );
  const post = ep.stages.post;
  const posted = isPosted(ep);
  const checks = readiness(ep);
  const yt = youtubeOf(desk, ep.id);
  const canPublish = post?.status === "ready" && !!post.draft;
  const canYt = canYoutubeFor(desk, ep);
  const episode = isEpisode(ep);
  const out = ep.out;
  const slot = nextSlot(now);
  return (
    <div className={`sx sx-pub${phone ? " is-phone" : ""}`}>
      <header className="sx-bar">
        <b className="sx-k">Publish</b>
        <span className="sx-title">
          {epLabel(ep)} · {ep.title}
        </span>
      </header>
      <div className="sx-pub-grid">
        <section aria-label="Ready to go">
          <h4>
            Ready to go <small>{`${checks.filter((c) => c.ok).length}/${checks.length}`}</small>
          </h4>
          <ul className="sx-checks">
            {checks.map((c) => (
              <li key={c.t} data-ok={c.ok || undefined}>
                <i aria-hidden="true">{c.ok ? "✓" : "○"}</i>
                <b>{c.t}</b>
                <em>{c.note}</em>
              </li>
            ))}
          </ul>
        </section>
        <section aria-label="Where it goes">
          <h4>Where it goes</h4>
          <ul className="sx-plats">
            {HOSTS.map((h) => {
              const link = post?.links?.find((l) => h.re.test(l));
              return (
                <li key={h.id} data-ok={!!link || undefined}>
                  <b>{h.t}</b>
                  {link ? (
                    <a href={link} target="_blank" rel="noreferrer">
                      Live
                    </a>
                  ) : (
                    <em>{posted ? "Posted" : out ? whenText(out.at, now) : post?.draft ? "Goes with Publish" : "Waiting on the draft"}</em>
                  )}
                </li>
              );
            })}
            <li data-ok={yt?.state === "up" || undefined}>
              <b>YouTube Shorts</b>
              <em>{youtubeLine(yt, now) || (out?.youtube && !posted ? "Goes up right after the others" : "Not uploaded yet")}</em>
            </li>
          </ul>
          {out && !posted && (
            <p className="sx-slot">
              <span>Goes out</span> <b>{whenText(out.at, now)}</b> <small>MT · {OUT_TEXT[out.state].toLowerCase()}</small>
            </p>
          )}
          {episode && !posted && !out && (
            <p className="sx-slot">
              <span>Standing slot</span> <b>{slotText(new Date(slot).toISOString())}</b> <small>MT · a chapter a day</small>
            </p>
          )}
          {!!post?.captions?.length && (
            <details className="sx-pubcap">
              <summary>Caption options</summary>
              <ol>
                {post.captions.map((c) => (
                  <li key={c}>{c}</li>
                ))}
              </ol>
            </details>
          )}
        </section>
      </div>
      {out && !posted && !post?.draft ? (
        <p className="sx-hint">It posts by itself at its time. Leave notes on the Program monitor to change it first.</p>
      ) : (
        <div className="sx-acts sx-pub-acts">
          <button type="button" className="sx-go" disabled={busy || !canPublish} onClick={() => void run({ action: "publish", episode: ep.id }, "Publishing in a minute, to Instagram and TikTok.")}>
            {posted ? "Published" : "Publish"}
          </button>
          <button
            type="button"
            className="sx-go"
            disabled={busy || !canYt}
            onClick={() => void run({ action: "youtube", episode: ep.id }, "Uploading to YouTube as a Short. This takes a few minutes.")}
            title={youtubeLine(yt, now) || "Upload to YouTube as a Short"}
          >
            Publish to YouTube
          </button>
          <small role="status">{posted ? "Posted." : canPublish ? "Publish sends it to Instagram and TikTok a minute out." : "Publish opens once the post draft is ready."}</small>
        </div>
      )}
      <YoutubeQueue list={desk.youtube ?? []} episodes={desk.episodes} now={now} />
    </div>
  );
}

/* ───────────────────────────── Up next (the analytics corner) ───────────────────────────── */

export function QueueScreen({ desk, run, busy, openEp }: { desk: DeskView; run: Run; busy: boolean; openEp: (id: string) => void }) {
  const now = Date.now();
  const yt = (desk.youtube ?? []).some((y) => y.publishAt && Date.parse(y.publishAt) > now && y.state !== "failed");
  const cars = openCarousels(desk, now);
  return (
    <div className="sx sx-queue">
      <header className="sx-bar">
        <b className="sx-k">Up next</b>
        <span className="sx-title">What's going out</span>
      </header>
      <div className="sx-queue-body">
        <Schedule desk={desk} openEp={openEp} />
        <YoutubeQueue list={desk.youtube ?? []} episodes={desk.episodes} now={now} />
        <Carousels list={cars} run={run} busy={busy} />
        {!yt && !cars.length && !desk.schedule?.length && <p className="sx-empty">Nothing waiting: no post on the schedule, no carousel to publish and no YouTube upload set.</p>}
      </div>
    </div>
  );
}
