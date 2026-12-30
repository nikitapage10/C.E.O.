import { describe, expect, it } from "vitest";
import { patterns, wordy, type Job } from "./paint.ts";
import type { Dress } from "./scene.ts";

const plain: Dress = { body: "coat", cloth: "#3f6136", sleeve: "#37562f" };
const names = (d: Dress) => patterns(d).map(([n]) => n);

describe("painting felt beside the page (#1393)", () => {
  it("cuts only what a puppet wears, and each cloth once", () => {
    expect(names(plain)).toEqual(["tail", "upper", "lower", "body", "head", "lids"]);
    const all = names({ ...plain, legs: "#222", cape: "#900", wings: "#fff", prop: "sword", tie: "#c22", boat: "#852" });
    expect(all).toEqual(["tail", "wing", "cape", "leg", "upper", "prop", "lower", "body", "tie", "head", "lids", "boat"]);
    expect(new Set(all).size).toBe(all.length);
  });
  it("leaves out a tie under a tuxedo and lids behind goggles", () => {
    expect(names({ ...plain, body: "tux", tie: "#c22" })).not.toContain("tie");
    expect(names({ ...plain, face: "goggles" })).not.toContain("lids");
  });
  it("keeps anything with words on the page, which has the fonts", () => {
    const job = (say?: string): Job => ({ kind: "cut", box: [0, 0, 1, 1], px: 300, layers: [[{ p: [[0, 0]], c: "#fff", ...(say && { say }) }]] });
    expect(wordy(job("OPEN"))).toBe(true);
    expect(wordy(job())).toBe(false);
  });
});
