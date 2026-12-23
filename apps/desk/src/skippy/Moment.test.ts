import { describe, expect, it } from "vitest";
import { isMoment, momentIn } from "./moments.ts";

describe("a little moment over an answer", () => {
  it("is read from the plain cases only", () => {
    expect(momentIn("Happy birthday to her, then.")).toBe("birthday");
    expect(momentIn("Happy 30th birthday!")).toBe("birthday");
    expect(momentIn("Congratulations, monkey. You did a thing.")).toBe("congrats");
    expect(momentIn("Her birthday is on the calendar for Friday.")).toBeNull();
    expect(momentIn("Two eggs left.")).toBeNull();
    expect(isMoment("cheers")).toBe(true);
    expect(isMoment("fireworks")).toBe(false);
  });
});
