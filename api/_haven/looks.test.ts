import { describe, expect, it } from "vitest";
import { BlobPreconditionError, type BlobBackend } from "../_blob.ts";
import { addLook, dropLook, lookOf, savedLooks } from "./looks.ts";

/** A store in memory. Every id here is made up. */
function memoryBlob(): BlobBackend {
  const files = new Map<string, string>();
  const tags = new Map<string, number>();
  let n = 1;
  return {
    kind: "azureblob",
    get: async (path) => (files.has(path) ? { stream: new Response(files.get(path)!).body!, etag: String(tags.get(path)), contentType: "application/json" } : null),
    etag: async (path) => (files.has(path) ? String(tags.get(path)) : null),
    put: async (path, body, opts) => {
      if (opts.ifMatch && opts.ifMatch !== String(tags.get(path))) throw new BlobPreconditionError("changed");
      files.set(path, String(body));
      tags.set(path, n++);
      return { pathname: path };
    },
    del: async (path) => void files.delete(path),
  } as BlobBackend;
}

const [A, B, C] = ["a", "b", "c"].map((x) => x.repeat(16)) as [string, string, string];

describe("saved outfits", () => {
  it("takes two to eight real pieces and nothing else", () => {
    expect(lookOf([A, B, A])).toEqual([A, B]);
    for (const bad of [[A], [A, "../x"], "ab", null, Array.from({ length: 9 }, (_, i) => String(i).repeat(16))]) expect(lookOf(bad)).toBeNull();
  });

  it("keeps an outfit once, newest first, and lets it go", async () => {
    const blob = memoryBlob();
    await addLook(blob, [A, B], 0);
    await addLook(blob, [B, C], 1);
    await addLook(blob, [B, A], 2);
    const list = await savedLooks(blob);
    expect(list.map((l) => l.items)).toEqual([[B, C], [A, B]]);
    expect(await dropLook(blob, list[0]!.id)).toHaveLength(1);
    expect((await savedLooks(blob)).map((l) => l.items)).toEqual([[A, B]]);
  });

  it("lays one outfit out for a day, beside the ones he keeps, and lets old days go", async () => {
    const blob = memoryBlob();
    const now = Date.parse("2026-12-23T20:00:00Z");
    await addLook(blob, [A, B], now);
    await addLook(blob, [A, B], now, "2026-12-24");
    await addLook(blob, [B, C], now, "2026-12-24");
    expect((await savedLooks(blob)).map((l) => [l.day, l.items])).toEqual([["2026-12-24", [B, C]], [undefined, [A, B]]]);
    await addLook(blob, [A, C], now + 9 * 86_400_000);
    expect((await savedLooks(blob)).some((l) => l.day)).toBe(false);
  });
});
