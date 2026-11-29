import { useEffect, useState } from "react";

/** A Desk review file (`/api/studio-kit?m=…`), which the player can swap for its direct storage link. */
const KIT_MEDIA = /^(https:\/\/[^/]+)?\/api\/studio-kit\?m=[^&]+$/;

/**
 * The link the Desk's player plays (#1284). It asks once for the file's read-only storage link and plays it directly,
 * so each seek is one range request to Azure instead of a redirect through the Function first (0.6-1.3 s per seek).
 * The storage link lasts six hours; picking the cut again asks anew. Anything else, or a failed ask, plays as given.
 */
export function usePlayUrl(media: string | undefined): string | undefined {
  const [direct, setDirect] = useState<{ for: string; url: string } | null>(null);
  useEffect(() => {
    if (!media || !KIT_MEDIA.test(media)) return;
    let live = true;
    fetch(`${media}&to=1`, { credentials: "same-origin" })
      .then((r) => (r.ok ? (r.json() as Promise<{ url?: string }>) : null))
      .then((j) => { if (live && j?.url) setDirect({ for: media, url: j.url }); })
      .catch(() => undefined);
    return () => { live = false; };
  }, [media]);
  return direct && direct.for === media ? direct.url : media;
}
