/**
 * An answer's card, browser side (api/_skippy/show.ts builds it): a list, options side by side, the state of a few
 * things, or a note, beside the short line Skippy says. The chat (ShowCard.tsx) and the Listen page both read it here.
 */
export interface Show {
  kind: "list" | "compare" | "status" | "note";
  title: string;
  rows: { label: string; value: string }[];
}

/** The card as the server sent it, read again here so nothing unexpected is drawn. */
export function readShow(v: unknown): Show | undefined {
  const o = (v ?? {}) as { kind?: unknown; title?: unknown; rows?: unknown };
  if (!["list", "compare", "status", "note"].includes(o.kind as string) || !Array.isArray(o.rows)) return undefined;
  const rows = o.rows
    .slice(0, 8)
    .map((r) => r as { label?: unknown; value?: unknown })
    .filter((r) => typeof r?.label === "string" && r.label)
    .map((r) => ({ label: String(r.label).slice(0, 80), value: typeof r.value === "string" ? r.value.slice(0, 120) : "" }));
  return rows.length ? { kind: o.kind as Show["kind"], title: typeof o.title === "string" ? o.title.slice(0, 60) : "", rows } : undefined;
}
