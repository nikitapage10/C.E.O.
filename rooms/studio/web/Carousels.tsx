import { epLabel, slotText, youtubeLine, type Carousel, type DeskAction, type DeskView, type Episode, type YoutubePost } from "../data/desk.ts";

type Run = (body: DeskAction, done: string, after?: () => void) => Promise<void>;

const PLATFORM: Record<string, string> = { instagram: "Instagram", tiktok: "TikTok" };

/** The carousels still to publish by hand: not the ones whose slot passed more than two days ago, or that the schedule sends. */
export function openCarousels(desk: Pick<DeskView, "carousels" | "schedule">, now = Date.now()): Carousel[] {
  const slots = new Set((desk.schedule ?? []).map((o) => o.id));
  return (desk.carousels ?? []).filter((c) => c.status === "ready" && !slots.has(c.id) && !(c.slot && Date.parse(c.slot) < now - 2 * 86_400_000));
}

/**
 * The carousels between chapters (#1265), at the top of the Feed: each one's slides to swipe through, its caption,
 * where it goes and its slot, and Publish, which schedules the Director's Zernio draft for that slot (a minute out when
 * the slot has passed). Nothing goes out until he taps it. Lays out the same on a phone: the slides scroll sideways.
 */
export function Carousels({ list, run, busy }: { list: Carousel[]; run: Run; busy: boolean }) {
  const open = list.filter((c) => c.status === "ready").sort((a, b) => Date.parse(a.slot ?? "") - Date.parse(b.slot ?? "") || 0);
  if (open.length === 0) return null;
  return (
    <section className="sx-cars" aria-label="Carousels">
      <h4>
        Carousels <small>{open.length}</small>
      </h4>
      {open.map((c) => {
        const line = c.scheduledFor ? `Scheduled for ${slotText(c.scheduledFor)}` : !c.draft ? "Waiting on the Director's draft" : c.slot ? `Slot: ${slotText(c.slot)}` : "No slot set: Publish sends it a minute out";
        return (
          <article key={c.id} className="sx-car">
            <header>
              <b>{c.title}</b>
              <span>
                {c.platforms.map((p) => PLATFORM[p] ?? p).join(" + ")} · {c.slides.length} slides
              </span>
            </header>
            <div className="sx-car-strip" tabIndex={0} aria-label={`${c.title}, ${c.slides.length} slides`}>
              {c.slides.map((s, i) => (
                <img key={s + i} src={s} alt={`Slide ${i + 1}`} loading="lazy" />
              ))}
            </div>
            <p className="sx-car-cap">{c.caption}</p>
            <footer>
              <small role="status">{line}</small>
              <button type="button" className="sx-go" disabled={busy || !c.draft || !!c.scheduledFor} onClick={() => void run({ action: "carousel-publish", id: c.id }, c.slot ? `Scheduled for ${slotText(c.slot)}.` : "It goes out in a minute.")}>
                {c.scheduledFor ? "Scheduled" : "Publish"}
              </button>
            </footer>
          </article>
        );
      })}
    </section>
  );
}

/** The YouTube catch-up queue (#1274): episodes uploaded private, each going public at its slot, soonest first. */
export function YoutubeQueue({ list, episodes, now = Date.now() }: { list: YoutubePost[]; episodes: Episode[]; now?: number }) {
  const ahead = list.filter((y) => y.publishAt && Date.parse(y.publishAt) > now && y.state !== "failed").sort((a, b) => Date.parse(a.publishAt!) - Date.parse(b.publishAt!));
  if (ahead.length === 0) return null;
  return (
    <section className="sx-cars sx-ytq" aria-label="YouTube schedule">
      <h4>
        YouTube schedule <small>{ahead.length}</small>
      </h4>
      <ol>
        {ahead.map((y) => {
          const e = episodes.find((x) => x.id === y.episode);
          return (
            <li key={y.episode + y.at}>
              <b>{slotText(y.publishAt)}</b>
              <span>{e ? `${epLabel(e)} · ${e.title}` : y.episode}</span>
              <em>{y.state === "uploading" ? "Uploading" : youtubeLine(y, now).startsWith("On YouTube, private") ? "Uploaded" : ""}</em>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
