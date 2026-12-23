import { describe, expect, it } from "vitest";
import { addShip, homeDay, HOUR, MINUTE, nameInside, onWay, pruneTrips, type Package, type ShipMail, type Trip } from "./packageShape.js";
import { readDue, readShipMail, readShipSubject } from "./shipMail.js";

/** What the shops say is on its way (#1353). Every order, item and time here is made up. */

const AMZ = "Amazon.com <shipment-tracking@amazon.com>";
const EBAY = "eBay <ebay@ebay.com>";
/** A Thursday, noon at home. */
const T0 = Date.parse("2026-11-12T19:00:00Z");
const DAY = 24 * HOUR;

const amazon = (o: { line?: string; town?: string; ship?: string } = {}) => {
  const link = `https://www.amazon.com/progress-tracker/package?_encoding=UTF8&orderId=111-0000000-0000000&packageIndex=0&shipmentId=${o.ship ?? "AbC123xyz"}&vt=N`;
  const text = `Sam, your package was shipped!\nOrdered\n${o.line ?? "Arriving Saturday"}\nSam - ${o.town ?? "DENVER, CO"}\nOrder #\n111-0000000-0000000\nTrack package\n`;
  return [`${text}[link]`, `${text}${link}`] as const;
};
const read = (subject: string, o: Parameters<typeof amazon>[0] = {}, at = T0) => readShipMail({ at, from: AMZ, subject }, ...amazon(o));

describe("reading the shops' shipping mail", () => {
  it("knows the shops' own subjects and nothing else", () => {
    expect(readShipSubject(AMZ, "Shipped 2 items: Adhesives, Fasteners")).toEqual({ shop: "Amazon", stage: "shipped", count: 2, what: "Adhesives, Fasteners" });
    expect(readShipSubject("order-update@amazon.com", "Delivered 1 item: Desk Lamps")).toMatchObject({ stage: "delivered", count: 1 });
    expect(readShipSubject(EBAY, "OUT FOR DELIVERY: Brass desk clo...")).toEqual({ shop: "eBay", stage: "out", count: 1, what: "Brass desk clo…" });
    expect(readShipSubject(EBAY, "📦PACKAGE DELIVERED: Brass desk clo...")).toMatchObject({ stage: "delivered" });
    expect(readShipSubject(EBAY, "Your package is now with its carrier!")).toMatchObject({ stage: "shipped", what: "" });
    expect(readShipSubject("tickets@example.com", "Shipped 2 items: Tickets")).toBeNull();
    expect(readShipSubject('"shipment-tracking@amazon.com" <x@evil.example>', "Shipped 1 item: Lamps")).toBeNull();
    expect(readShipSubject(AMZ, "Your refund was issued")).toBeNull();
  });

  it("reads the day and the hours, and keeps only a hash of the shop's number", () => {
    const m = read("Out for delivery 1 item: Desk Lamps", { line: "Arriving today 1:45 PM - 5:45 PM" })!;
    expect(m).toMatchObject({ stage: "out", due: "2026-11-12", hours: "1:45 PM to 5:45 PM" });
    expect(m.key).toMatch(/^[0-9a-f]{12}$/);
    expect(JSON.stringify(m)).not.toMatch(/111-0000000|AbC123/);
    expect(read("Shipped 1 item: Desk Lamps")!.key).toBe(m.key);
    expect(read("Shipped 1 item: Desk Lamps", { ship: "Other9999" })!.key).not.toBe(m.key);
  });

  it("leaves out a shipment to another town, and one with no number", () => {
    expect(read("Shipped 1 item: Desk Lamps", { town: "SPRINGFIELD, IL" })).toBeNull();
    expect(readShipMail({ at: T0, from: AMZ, subject: "Shipped 1 item: Desk Lamps" }, "Arriving Saturday", "no links")).toBeNull();
  });

  it("reads eBay's from its HTML", () => {
    const text = "Your order is out for delivery.\nYour order will be delivered to:\nSam Example\n1 Example St\nDenver, 80000 CO\nEstimated delivery:\nSat, Nov 14\nCarrier:\nUSPS";
    const raw = `<a href="https://www.ebay.com/vod/FetchOrderDetails?itemId=100000000001&amp;transactionId=2000000002&amp;x=1">Track</a>`;
    expect(readShipMail({ at: T0, from: EBAY, subject: "OUT FOR DELIVERY: Brass desk clo..." }, text, raw)).toMatchObject({ shop: "eBay", due: "2026-11-14" });
    expect(readShipMail({ at: T0, from: EBAY, subject: "OUT FOR DELIVERY: Brass desk clo..." }, text.replace("Denver", "Springfield"), raw)).toBeNull();
  });

  it("turns the mail's words into a day at home", () => {
    expect(readDue("today", T0)).toBe("2026-11-12");
    // Eleven at night at home is already tomorrow in UTC.
    expect(readDue("today", Date.parse("2026-11-13T06:00:00Z"))).toBe("2026-11-12");
    expect(readDue("tomorrow by 10 PM", T0)).toBe("2026-11-13");
    expect(readDue("Monday", T0)).toBe("2026-11-16");
    expect(readDue("Thursday", T0)).toBe("2026-11-19");
    expect(readDue("Nov 14 - Nov 17", T0)).toBe("2026-11-17");
    expect(readDue("January 3", Date.parse("2026-12-28T19:00:00Z"))).toBe("2027-01-03");
    expect(readDue("soon", T0)).toBeNull();
  });
});

const trip = (o: Partial<ShipMail> = {}): Trip => ({ key: "a", shop: "Amazon", stage: "shipped", count: 1, what: "Lamps", due: null, hours: "", at: T0, ...o });
const parcel = (id: string, at: number, carrier = "Amazon") => ({ id, carrier, deliveredAt: at, kiosk: "A", spot: null, code: null, freeDays: 2, cleared: null }) as unknown as Package;

describe("the shipments on their way", () => {
  it("only move forward, and keep what a later mail leaves out", () => {
    const out = addShip([trip({ due: "2026-11-12" })], trip({ stage: "out", what: "", at: T0 + HOUR }));
    expect(out).toEqual([trip({ stage: "out", due: "2026-11-12", at: T0 + HOUR })]);
    expect(addShip(out, trip({ at: T0 + 2 * HOUR }))).toEqual(out);
  });

  it("drop off when nobody has said a word for long enough", () => {
    const all = [trip(), trip({ key: "b", stage: "out" })];
    expect(pruneTrips(all, T0 + 3 * DAY).map((t) => t.key)).toEqual(["a"]);
    expect(pruneTrips(all, T0 + 13 * DAY)).toEqual([]);
  });

  it("name the parcel that came at that time, several shipments to one drop", () => {
    const got = nameInside([parcel("1", T0), parcel("2", T0 - 5 * HOUR), parcel("3", T0, "USPS")], [trip({ stage: "delivered", at: T0 + 2 * MINUTE }), trip({ key: "b", stage: "delivered", count: 2, what: "Glue, Lamps, and more", at: T0 + 3 * MINUTE })]);
    expect(got.map((p) => p.inside)).toEqual([{ count: 3, what: "Lamps, Glue" }, undefined, undefined]);
  });

  it("name neither of two parcels it could be", () => {
    const got = nameInside([parcel("1", T0), parcel("2", T0 + 10 * MINUTE)], [trip({ stage: "delivered", at: T0 + 12 * MINUTE })]);
    expect(got.every((p) => !p.inside)).toBe(true);
  });

  it("list the soonest first, and a delivery with no locker notice only once the notice had time to come", () => {
    const trips = [trip({ key: "late", due: "2026-11-15" }), trip({ key: "soon", due: homeDay(T0) }), trip({ key: "box", shop: "eBay", stage: "delivered" }), trip({ key: "here", stage: "delivered", at: T0 })];
    const s = { packages: [parcel("1", T0)], trips };
    expect(onWay(s, T0 + 30 * MINUTE).map((t) => t.key)).toEqual(["soon", "late"]);
    expect(onWay(s, T0 + 2 * HOUR).map((t) => t.key)).toEqual(["box", "soon", "late"]);
  });
});
