import { beforeEach, describe, expect, it } from "vitest";
import type { HomeVault } from "../devices/vault.ts";
import { findFiles, findText, nameOut, readFile, readText, type DriveDeps } from "./drive.ts";
import { forgetTokens, type HavenClient } from "./oauth.ts";

/** His Drive, for Skippy: read only. Google is mocked; every file, token and key here is made up. */

const CLIENT: HavenClient = { clientId: "test-client", clientSecret: "test-secret", redirectUri: "https://ceo.test/api/haven/google-callback" };
const DOC = "application/vnd.google-apps.document";
const FILES = [
  { id: "file_sample_0001", name: "Sample trip checklist", mimeType: DOC, modifiedTime: "2026-12-20T10:00:00Z" },
  { id: "file_sample_0002", name: "Sample taxes 2026", mimeType: DOC, modifiedTime: "2026-12-21T10:00:00Z" },
  { id: "file_sample_0003", name: "Sample scan", mimeType: "application/pdf", modifiedTime: "2026-12-22T10:00:00Z" },
  { id: "file_sample_0004", name: "Sample notes", mimeType: DOC, modifiedTime: "2026-12-19T10:00:00Z" },
];
const TEXT: Record<string, string> = { file_sample_0001: "Pack the tent.\n\n\n\nBring water.", file_sample_0004: "The deposit was $1,250 to the sample account." };

function world(grant: object | null = { refresh: "test-refresh", connectedAt: 1 }) {
  const calls: { method: string; url: URL }[] = [];
  const deps: DriveDeps = {
    now: Date.parse("2026-12-23T18:00:00Z"),
    client: CLIENT,
    vault: { read: async () => grant, write: async () => undefined } as unknown as HomeVault,
    fetch: async (url, init) => {
      const u = new URL(String(url));
      if (u.hostname === "oauth2.googleapis.com") return Response.json({ access_token: "test-access", expires_in: 3599 });
      calls.push({ method: init?.method ?? "GET", url: u });
      const id = u.pathname.split("/")[4];
      if (!id) return Response.json({ files: FILES });
      const file = FILES.find((f) => f.id === id);
      if (!file) return new Response("{}", { status: 404 });
      return u.pathname.endsWith("/export") || u.searchParams.get("alt") === "media" ? new Response(TEXT[id] ?? "") : Response.json(file);
    },
  };
  return { deps, calls };
}

beforeEach(() => forgetTokens());

describe("Skippy's Drive, read only", () => {
  it("finds files, newest first, and keeps money and the like out of sight", async () => {
    const w = world();
    const got = await findFiles(w.deps, "sample's");
    expect(got).toMatchObject({ ok: true, hidden: 1 });
    expect(got.ok && got.files.map((f) => f.name)).toEqual(["Sample scan", "Sample trip checklist", "Sample notes"]);
    expect(w.calls[0]!.url.searchParams.get("q")).toContain("name contains 'sample s'");
    expect((await findText(w.deps, "")).text).toMatch(/1 more is kept out/);
    expect(nameOut("Sample lease agreement")).toBe(true);
    expect(nameOut("Sample trip checklist")).toBe(false);
    expect(nameOut("Sample plan", ["plan"])).toBe(true);
  });

  it("reads a doc as text and refuses what should stay out", async () => {
    const w = world();
    expect(await readFile(w.deps, "file_sample_0001")).toEqual({ ok: true, name: "Sample trip checklist", kind: "Google Doc", text: "Pack the tent.\n\nBring water.", cut: false });
    expect(await readFile(w.deps, "file_sample_0002")).toEqual({ ok: false, why: "kept-out" });
    expect(await readFile(w.deps, "file_sample_0003")).toEqual({ ok: false, why: "not-text" });
    expect(await readFile(w.deps, "file_sample_0004")).toEqual({ ok: false, why: "kept-out" });
    expect(await readFile(w.deps, "../etc")).toEqual({ ok: false, why: "bad-id" });
    expect((await readText(w.deps, "file_sample_0002")).text).toMatch(/stays out of your sight/);
    // Nothing but GET ever goes to Drive.
    expect(w.calls.every((c) => c.method === "GET")).toBe(true);
  });

  it("says how to connect when it isn't", async () => {
    expect((await findText(world(null).deps, "x")).text).toMatch(/isn't connected yet.*\/connect/);
  });
});
