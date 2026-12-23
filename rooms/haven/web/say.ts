/** The words the Haven's device pages share. */

/** "just now", "12 min ago", "5 h ago", "3 d ago", or "not yet". */
export function ago(iso: string | null | undefined): string {
  if (!iso) return "not yet";
  const m = Math.round((Date.now() - Date.parse(iso)) / 60_000);
  if (!Number.isFinite(m)) return "not yet";
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  return h < 36 ? `${h} h ago` : `${Math.round(h / 24)} d ago`;
}
export const pct = (n: number | null | undefined) => (typeof n === "number" ? `${n}` : "–");

/** A device with no reading yet: waiting for its vendor, or its vendor isn't answering. */
export const waitFor = (vendor: string, state: string) => (state === "down" ? `${vendor} isn't answering. It tries again on the next read.` : `Waiting for ${vendor}.`);
