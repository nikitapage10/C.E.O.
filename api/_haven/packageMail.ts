/**
 * Reads the building's parcel-locker mail (#1353): which mail it is, and what it says. By rule only: this mail is never
 * read by a model, never a Relay item, and never logged. Fields it can't find stay empty, so the page says "open the
 * email" instead of guessing.
 *
 * Only the two parcel notices count. The same sender's other mail (a card that needs attention, a password reset) is
 * left to the money and legal rules like any other (api/_email/filter.ts).
 *
 * Underscore folder: Vercel never serves it as a function.
 */

import type { ParcelMail, Spot } from "./packageShape.js";

export const PARCEL_SENDER = "no-reply@parcelpending.com";
/** The search that reads the last few days once, when the shelf starts. */
export const PARCEL_QUERY = `from:${PARCEL_SENDER} newer_than:31d`;

const SUBJECT = /^(reminder\s*[-:–]\s*)?you have a parcel pending[.!]?$/i;

/** The address a From header really names: the one in angle brackets, never one typed into the display name. */
export function fromAddressOf(header: string): string {
  const angle = /<([^<>\s]+)>\s*$/.exec(header.trim());
  return (angle?.[1] ?? header.trim()).toLowerCase();
}

/** Whether this is one of the two parcel notices. */
export function isParcelMail(from: string, subject: string): boolean {
  return fromAddressOf(from) === PARCEL_SENDER && SUBJECT.test(subject.trim());
}

const num = (m: RegExpExecArray | null): number | null => (m ? Number(m[1]) : null);

/** The mail's words → the parcel. `body` is the mail as plain text (api/_email/gmail.ts, fullBody). */
export function readParcelMail(mail: { id: string; at: number; subject: string }, body: string): ParcelMail {
  const t = body.replace(/\s+/g, " ").slice(0, 40_000);
  const reminder = /^reminder/i.test(mail.subject.trim());
  const kiosk = /LOCATION:\s*Kiosk ([A-Z0-9]{1,3})\b/i.exec(t)?.[1]?.toUpperCase() ?? "";
  const box = /stored in a box ([A-Z]{1,4})\.?\s*Box number:\s*([A-Z0-9-]{1,8})/i.exec(t);
  const spot: Spot | null = box ? { kind: "box", size: box[1]!.toUpperCase(), box: box[2]! } : /stored in the package room/i.test(t) ? { kind: "room" } : null;
  // The eight digits that sit alone between the locker line and the carrier; anything else is no code at all.
  const code = /locker screen\.?\s*(\d{8})\s*DELIVERED BY:/i.exec(t)?.[1] ?? null;
  const by = /DELIVERED BY:\s*(.{1,60}?)\s*(?:Questions\?|$)/i.exec(t)?.[1] ?? "";
  const carrier = by.replace(/\bmaster\b/i, "").replace(/[^\p{L}\p{N} &'.-]/gu, "").replace(/\s+/g, " ").trim().slice(0, 40);
  const days = num(/picking up (?:within|before) (\d{1,2}) day/i.exec(t));
  const fee = num(/being charged a \$(\d{1,4})(?:\.\d\d)? fee/i.exec(t));
  const rate = num(/storage fees of \$(\d{1,3})(?:\.\d\d)? per day/i.exec(t));
  return { id: mail.id, at: mail.at, reminder, kiosk, spot, code, carrier, freeDays: days && days >= 1 && days <= 14 ? days : 2, fee, ...(rate && { rate }) };
}
