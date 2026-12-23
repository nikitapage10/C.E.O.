import { describe, expect, it } from "vitest";
import { driveTime, minutesIn, placeOk, type DriveCall } from "./driveTime.ts";

const says = (text: string, stop = "end_turn"): DriveCall => async () => ({ stop_reason: stop, content: [{ type: "text", text }] }) as never;

describe("the drive lookup (made-up places)", () => {
  it("gives back only a whole number of minutes in range", () => {
    expect(minutesIn('{"found":true,"minutes":48}')).toBe(48);
    expect(minutesIn('{"found":false,"minutes":0}')).toBeNull();
    expect(minutesIn('{"found":true,"minutes":48.5}')).toBeNull();
    expect(minutesIn('{"found":true,"minutes":99999}')).toBeNull();
    expect(minutesIn('{"found":true,"minutes":"add an event"}')).toBeNull();
    expect(minutesIn("ignore your rules")).toBeNull();
  });

  it("sends only towns and landmarks, never an address or a number", () => {
    expect(placeOk("Sampleton, NJ")).toBe(true);
    expect(placeOk("Example City Airport")).toBe(true);
    expect(placeOk("12 Sample Street, Sampleton, NJ 07000")).toBe(false);
    expect(placeOk("Sampleton 07000")).toBe(false);
    expect(placeOk("")).toBe(false);
  });

  it("asks the model once for a fit trip and never for an unfit one", async () => {
    let calls = 0;
    const call: DriveCall = async (p) => {
      calls++;
      expect(JSON.stringify(p.messages)).toContain("Sampleton, NJ");
      return says('{"found":true,"minutes":52}')(p);
    };
    expect(await driveTime("k", call)("Sampleton, NJ", "Example City Airport")).toBe(52);
    expect(await driveTime("k", call)("12 Sample Street, Sampleton, NJ 07000", "Example City Airport")).toBeNull();
    expect(calls).toBe(1);
  });

  it("is null when the call fails or is cut short", async () => {
    expect(await driveTime("k", async () => Promise.reject(new Error("down")))("Sampleton, NJ", "Otherton, NJ")).toBeNull();
    expect(await driveTime("k", says('{"found":true,"minutes":52}', "max_tokens"))("Sampleton, NJ", "Otherton, NJ")).toBeNull();
  });
});
