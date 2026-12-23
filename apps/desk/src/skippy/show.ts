/**
 * An answer's card, browser side (api/_skippy/show.ts builds it): a list, options side by side, the state of a few
 * things, or a note, beside the short line Skippy says. The chat (ShowCard.tsx) and the Listen page both read it here.
 */
export interface Show {
  kind: "list" | "compare" | "status" | "note";
  title: string;
  rows: { label: string; value: string }[];
  /** One thing to tap: a page of the Desk (a path) or an https page the server allowed. */
  link?: { label: string; url: string };
}

/** A card's link as the server allows it (api/_skippy/show.ts), checked again: the Desk's own pages, or https. */
const linkOf = (v: unknown): Show["link"] => {
  const l = (v ?? {}) as { label?: unknown; url?: unknown };
  if (typeof l.url !== "string" || !/^(?:\/[A-Za-z0-9][A-Za-z0-9/_-]*|https:\/\/[a-z0-9.-]+\/[^\s<>"'`\\]*)$/.test(l.url)) return undefined;
  return { label: typeof l.label === "string" && l.label ? l.label.slice(0, 40) : "Open", url: l.url };
};

/** The card as the server sent it, read again here so nothing unexpected is drawn. */
export function readShow(v: unknown): Show | undefined {
  const o = (v ?? {}) as { kind?: unknown; title?: unknown; rows?: unknown };
  if (!["list", "compare", "status", "note"].includes(o.kind as string) || !Array.isArray(o.rows)) return undefined;
  const rows = o.rows
    .slice(0, 8)
    .map((r) => r as { label?: unknown; value?: unknown })
    .filter((r) => typeof r?.label === "string" && r.label)
    .map((r) => ({ label: String(r.label).slice(0, 80), value: typeof r.value === "string" ? r.value.slice(0, 120) : "" }));
  const link = linkOf((v as { link?: unknown } | null)?.link);
  return rows.length ? { kind: o.kind as Show["kind"], title: typeof o.title === "string" ? o.title.slice(0, 60) : "", rows, ...(link && { link }) } : undefined;
}
