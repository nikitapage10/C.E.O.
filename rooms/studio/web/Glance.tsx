import { useState } from "react";
import { epLabel, isAd, isEpisode, nextOut, scheduleDays, short, versionsOf, whenText, dayText, type DeskView, type Episode, type Outgoing } from "../data/desk.ts";
import type { ScreenId } from "./soundstage.ts";

/**
 * What a monitor says from across the room (#1376): one thing, big enough to read from the stage. The full page takes
 * its place once the camera is in front of it. All of it is the desk's own state; a monitor with nothing to report
 * shows its name.
 */

/** A picture that leaves no broken mark when its file is gone (old covers expire). */
export function Pic({ src, alt = "", className }: { src: string | undefined; alt?: string; className?: string }) {
  const [bad, setBad] = useState<string | null>(null);
  return src && bad !== src ? <img className={className} src={src} alt={alt} loading="lazy" onError={() => setBad(src)} /> : null;
}

/** A post's own picture: its cover, or a carousel's first slide. */
export const faceOf = (o: Outgoing | undefined) => o?.cover ?? o?.images?.[0];

/** What's still to go out, soonest first. */
export const aheadOf = (desk: DeskView) => scheduleDays(desk.schedule ?? []).flatMap((d) => d.items).filter((o) => o.state === "approved" || o.state === "open");

function parts(id: ScreenId, desk: DeskView, ep: Episode | undefined): { k: string; big: string; foot?: string; pics?: (string | undefined)[]; num?: boolean } {
  const ahead = aheadOf(desk);
  switch (id) {
    case "edit":
      return ep
        ? { k: nextOut(desk.episodes)?.id === ep.id ? `${epLabel(ep)} · next out` : epLabel(ep), big: ep.title, foot: ep.out ? whenText(ep.out.at) : undefined, pics: [ep.stages.post?.cover] }
        : { k: "Program", big: "Nothing in production" };
    case "ref": {
      const n = Math.max(0, versionsOf(ep?.stages.render).length - 1);
      return { k: "Reference", big: n ? String(n) : "Compare", num: n > 0, foot: n ? `earlier cut${n === 1 ? "" : "s"} to compare` : "No earlier cut yet" };
    }
    case "publish": {
      const o = ep?.out ?? ahead[0];
      return o ? { k: "Publish", big: dayText(o.at), foot: `${whenText(o.at).replace(/^.*\s(\d+:\d+ [AP]M)$/, "$1")} Mountain` } : { k: "Publish", big: "Nothing set" };
    }
    case "writers":
      return { k: "Writer's desk", big: "Script", foot: "Takes, rulebook, backlog" };
    case "pitch": {
      const n = desk.ideas.filter((i) => i.status === "new").length;
      return { k: "Ideas", big: n ? String(n) : "Pitch one", num: n > 0 };
    }
    case "mix":
      return { k: "Mix board", big: "Sound", foot: "Voice, music, effects" };
    case "stats": {
      const f = desk.social?.profiles.reduce((n, p) => n + p.followers, 0);
      return f === undefined ? { k: "Analytics", big: "Feed" } : { k: "Followers", big: short(f), num: true };
    }
    case "queue":
      return { k: "Up next", big: `${ahead.length}`, num: true, foot: "lined up", pics: ahead.slice(0, 2).map(faceOf) };
  }
}

export function Glance({ id, name, desk, ep, onOpen }: { id: ScreenId; name: string; desk: DeskView | null; ep: Episode | undefined; onOpen: () => void }) {
  const g = desk ? parts(id, desk, ep) : { k: name, big: "" };
  return (
    <button type="button" className="stg" data-screen={id} onClick={onOpen} aria-label={`Open the ${name} screen`}>
      {g.pics?.some(Boolean) && (
        <span className="stg-pics">
          {g.pics.map((p, i) => (
            <Pic key={i} src={p} />
          ))}
        </span>
      )}
      <span className="stg-text">
        <small>{g.k}</small>
        <b data-num={g.num || undefined}>{g.big}</b>
        {g.foot && <em>{g.foot}</em>}
      </span>
    </button>
  );
}

/** Which folder of the desk an episode sits in. */
export const folderOf = (e: Episode): "chapters" | "ads" | "experiments" => (isEpisode(e) ? "chapters" : e.id.startsWith("x-") && !isAd(e) ? "experiments" : "ads");
