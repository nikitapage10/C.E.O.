import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { SKIPPY_MODEL } from "../council/live.ts";

const PUBLIC = new URL("../../../world/public/", import.meta.url);

// The Senate's gallery shows a picture of Skippy cut from his model (silhouette() in rotundaScene.ts), shipped so no
// browser spends seconds cutting it. When this fails the model has changed: open the built Senate, save the canvas
// silhouette() returns (`toDataURL("image/png")`) under the new name, and delete the old file.
test("the gallery's picture is there for the model we ship", () => {
  const hash = createHash("sha256").update(readFileSync(new URL(`models/${SKIPPY_MODEL}`, PUBLIC))).digest("hex").slice(0, 10);
  expect(existsSync(new URL(`desk/skippy-shade-${hash}.png`, PUBLIC)), `desk/skippy-shade-${hash}.png`).toBe(true);
});
