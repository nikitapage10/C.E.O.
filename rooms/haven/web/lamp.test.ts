import { expect, test } from "vitest";
import { dimTo } from "./Lamp.tsx";

test("a drag along a lamp dims it by how far it went, from where it was, never to nothing", () => {
  expect(dimTo(80, -60, 120)).toBe(30);
  expect(dimTo(0, 60, 120)).toBe(50);
  expect(dimTo(80, 400, 120)).toBe(100);
  expect(dimTo(20, -400, 120)).toBe(1);
});
