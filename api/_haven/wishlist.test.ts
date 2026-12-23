import { describe, expect, it } from "vitest";
import { BlobPreconditionError, type BlobBackend } from "../_blob.ts";
import { callTool } from "../_skippy/agent/tools.ts";
import type { ToolHost } from "../_skippy/agent/tools.ts";
import { addWishes, readWishes, removeWish, wishWords } from "./wishlist.ts";

/** A store in memory. Every wish here is made up. */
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

const NOW = Date.parse("2026-12-23T04:00:00Z");

describe("the closet's wish list", () => {
  it("adds in his words, never twice, and takes one off by name", async () => {
    const blob = memoryBlob();
    expect(wishWords(await readWishes(blob))).toBe("The closet's wish list is empty.");
    const first = await addWishes(blob, ["a rain jacket", "  white  sneakers "], NOW);
    expect(first.added.map((w) => w.text)).toEqual(["a rain jacket", "white sneakers"]);
    expect((await addWishes(blob, ["Rain jacket"], NOW)).had).toEqual(["Rain jacket"]);
    expect(wishWords(await readWishes(blob))).toBe("On the closet's wish list (2): a rain jacket; white sneakers.");
    expect(await removeWish(blob, "something else")).toBeNull();
    expect((await removeWish(blob, "the sneakers"))?.text).toBe("white sneakers");
    expect((await readWishes(blob)).map((w) => w.text)).toEqual(["a rain jacket"]);
    expect((await removeWish(blob, first.added[0]!.id))?.text).toBe("a rain jacket");
  });

  it("is what Skippy's closet_wish and closet_wishes tools read and change", async () => {
    const blob = memoryBlob();
    const host = {
      wishes: {
        read: async () => wishWords(await readWishes(blob)),
        add: async (items: string[]) => addWishes(blob, items, NOW).then((r) => ({ added: r.added.map((w) => w.text), had: r.had, full: r.full })),
        remove: async (which: string) => (await removeWish(blob, which))?.text ?? null,
      },
    } as unknown as ToolHost;
    const opts = { pending: null, surface: "spoken" as const, said: "add a rain jacket and a wool scarf to my closet wish list" };
    expect(await callTool("closet_wish", { action: "add", item: "a rain jacket; a wool scarf" }, host, opts)).toMatchObject({ ok: true, did: "Added to the closet's wish list" });
    expect(await callTool("closet_wishes", {}, host, opts)).toMatchObject({ ok: true, text: "On the closet's wish list (2): a rain jacket; a wool scarf." });
    expect(await callTool("closet_wish", { action: "remove", item: "scarf" }, host, opts)).toMatchObject({ ok: true });
    expect((await readWishes(blob)).map((w) => w.text)).toEqual(["a rain jacket"]);
  });
});
