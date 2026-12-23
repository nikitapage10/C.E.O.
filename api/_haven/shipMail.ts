/**
 * Reads the shops' own shipping mail (#1353), so the package room can say what is on its way with nothing typed in. By
 * rule only: exact senders and exact subjects, never a model, never a log. The mail goes on to Relay like any other.
 *
 * Fields it can't find stay empty. A shipment going to another town is left out: it will never be in these lockers.
 *
 * Underscore folder: Vercel never serves it as a function.
 */

import { createHash } from "node:crypto";
import { fromAddressOf } from "./packageMail.js";
import { HOME_ZONE, homeDay, type ShipMail, type Stage } from "./packageShape.js";

const AMAZON = ["shipment-tracking@amazon.com", "order-update@amazon.com"];
const EBAY = "ebay@ebay.com";
const SENDERS = `{${[...AMAZON, EBAY].map((s) => `from:${s}`).join(" ")}}`;
/** The two searches that fill the list once: what is still moving, and the month's deliveries, to name what came. */
export const SHIP_QUERIES = [`${SENDERS} subject:delivered newer_than:31d`, `${SENDERS} subject:(shipped OR "out for delivery" OR "with its carrier") newer_than:10d`];

const STAGE: Readonly<Record<string, Stage>> = { shipped: "shipped", "out for delivery": "out", delivered: "delivered" };
/** The home time zone is named after the town. */
const TOWN = HOME_ZONE.split("/").pop()!.replace(/_/g, " ").toLowerCase();

const tidy = (s: string) => s.replace(/\s+/g, " ").replace(/\s*(?:\.{2,}|…)$/, "…").trim().slice(0, 90);

/** What the subject says: which shop, how far along, how many and of what. Null for any other mail. */
export function readShipSubject(from: string, subject: string): Pick<ShipMail, "shop" | "stage" | "count" | "what"> | null {
  const who = fromAddressOf(from);
  const s = subject.trim();
  if (AMAZON.includes(who)) {
    const m = /^(shipped|out for delivery|delivered) (\d{1,3}) items?: (.+)$/i.exec(s);
    return m ? { shop: "Amazon", stage: STAGE[m[1]!.toLowerCase()]!, count: Number(m[2]), what: tidy(m[3]!) } : null;
  }
  if (who !== EBAY) return null;
  if (/^your package is now with its carrier!?$/i.test(s)) return { shop: "eBay", stage: "shipped", count: 1, what: "" };
  const m = /^\P{L}*(out for delivery|package delivered): (.+)$/iu.exec(s);
  return m ? { shop: "eBay", stage: /^out/i.test(m[1]!) ? "out" : "delivered", count: 1, what: tidy(m[2]!) } : null;
}

const DAY = 86_400_000;
const WEEK = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/** "today", "Monday" or "Dec 26 - Dec 28" as the mail of `at` meant it: a day at home, the last one of a range. */
export function readDue(words: string, at: number): string | null {
  const w = words.toLowerCase();
  const months = [...w.matchAll(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.? (\d{1,2})\b/g)].at(-1);
  if (months) {
    const today = homeDay(at);
    const on = (year: number) => `${year}-${String(MONTHS.indexOf(months[1]!) + 1).padStart(2, "0")}-${months[2]!.padStart(2, "0")}`;
    const year = Number(today.slice(0, 4));
    // A January day in a December mail is next year's.
    return Date.parse(on(year)) < Date.parse(today) - 60 * DAY ? on(year + 1) : on(year);
  }
  if (/\btoday\b/.test(w)) return homeDay(at);
  if (/\btomorrow\b/.test(w)) return homeDay(at + DAY);
  const day = WEEK.findIndex((d) => w.includes(d));
  if (day < 0) return null;
  for (let i = 1; i <= 7; i++) if (new Date(`${homeDay(at + i * DAY)}T12:00:00Z`).getUTCDay() === day) return homeDay(at + i * DAY);
  return null;
}

/**
 * One shipping mail → where that shipment stands. `text` is the mail in plain words (fullBody), `raw` the same with its
 * links, which carry the shipment's own number; only a hash of that is kept. Null when it isn't one, has no number, or
 * is going to another town.
 */
export function readShipMail(mail: { at: number; from: string; subject: string }, text: string, raw: string): ShipMail | null {
  const got = readShipSubject(mail.from, mail.subject);
  if (!got) return null;
  const links = raw.replace(/&amp;/gi, "&");
  const amazon = got.shop === "Amazon";
  const id = amazon ? /[?&]orderId=([\w-]{8,30})[^\s"]*?[?&]shipmentId=(\w{4,30})/.exec(links) : /[?&]itemId=(\d{6,20})[^\s"]*?[?&]transactionId=(\d{4,20})/.exec(links);
  if (!id) return null;
  const town = amazon ? /^.{0,60} - (\p{L}[\p{L} .'-]{1,40}), [A-Z]{2}\s*$/mu.exec(text)?.[1] : /delivered to:([\s\S]{1,300}?)estimated delivery/i.exec(text)?.[1];
  if (town && !town.toLowerCase().includes(TOWN)) return null;
  const line = amazon ? (/^arriving (.{3,60})$/im.exec(text)?.[1] ?? "") : (/estimated delivery:?\s*(.{3,60})/i.exec(text)?.[1] ?? "");
  const hours = /(\d{1,2}(?::\d\d)? ?[AP]M) ?[-–] ?(\d{1,2}(?::\d\d)? ?[AP]M)/i.exec(line);
  return {
    ...got,
    key: createHash("sha256").update(`${got.shop}|${id[1]}|${id[2]}`).digest("hex").slice(0, 12),
    at: mail.at,
    due: got.stage === "delivered" ? null : (readDue(line, mail.at) ?? (got.stage === "out" ? homeDay(mail.at) : null)),
    hours: hours ? `${hours[1]} to ${hours[2]}` : "",
  };
}
