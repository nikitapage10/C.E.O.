import { describe, expect, it, vi } from "vitest";
import { GO, phoneAnswer, phonesOf, type PhoneDeps } from "./phone.js";
import { photosAnswer, type PhotoDeps } from "./photos.js";

vi.mock("../_desk/session.js", () => ({
  requireSession: async (r: Request) => (r.headers.get("cookie") ? { ok: true } : { ok: false, response: new Response(null, { status: 401 }) }),
  withCookie: (r: Response) => r,
}));
const sub = (n: string) => ({ endpoint: `https://push.test/${n}`, passkey: n, added: "", keys: { p256dh: "", auth: "" } });
const post = (body: unknown, cookie = true) => new Request("https://desk.test/api/x", { method: "POST", body: JSON.stringify(body), headers: cookie ? { cookie: "s=1" } : {} });

describe("a route sent to his phone", () => {
  const deps = (labels: Record<string, string>) => {
    const sent: unknown[] = [];
    const store = { passkeys: async () => Object.entries(labels).map(([id, label]) => ({ id, label })), pings: async () => ({ subs: Object.keys(labels).map(sub) }) };
    return { sent, d: { desk: { store, deskKey: "k", now: 0 }, ready: true, send: async (s: { endpoint: string }, t: unknown) => (sent.push([s.endpoint, t]), "ok") } as unknown as PhoneDeps };
  };
  it("goes to the phones, never back to the computer it came from, and says when there is none", async () => {
    const { d, sent } = deps({ a: "Windows PC", b: "iPhone" });
    expect(await (await phoneAnswer(post({ go: "place.abc", name: "Sample  Airport" }), d)).json()).toEqual({ sent: 1 });
    expect(sent).toEqual([["https://push.test/b", { title: "Sample Airport", body: "Your route from Frontier. Tap for directions.", url: "/frontier?go=place.abc" }]]);
    const none = deps({ a: "Windows PC" });
    expect(await (await phoneAnswer(post({ go: "place.abc", name: "x", here: "https://push.test/a" }), none.d)).json()).toEqual({ sent: 0 });
    expect(phonesOf([sub("a"), sub("b")], new Map(), "https://push.test/a")).toHaveLength(1);
  });
  it("refuses a stranger and an address that isn't one of his items", async () => {
    const { d } = deps({ b: "iPhone" });
    expect((await phoneAnswer(post({ go: "place.a", name: "x" }, false), d)).status).toBe(401);
    for (const go of ["https://evil.test", "place./x", "", "trip.a"]) {
      expect(GO.test(go)).toBe(false);
      expect((await phoneAnswer(post({ go, name: "x" }), d)).status).toBe(400);
    }
  });
});

describe("the photos on his moments", () => {
  it("takes only a photo, from him, and serves only its own names", async () => {
    const d = { desk: {}, blob: { get: async () => null, put: async () => ({}), del: async () => undefined } } as unknown as PhotoDeps;
    expect((await photosAnswer(post({ action: "add", image: "aGVsbG8=" }, false), d)).status).toBe(401);
    expect((await photosAnswer(post({ action: "add", image: "aGVsbG8=" }), d)).status).toBe(400);
    const get = (id: string) => photosAnswer(new Request(`https://desk.test/api/x?id=${encodeURIComponent(id)}`, { headers: { cookie: "s=1" } }), d);
    expect((await get("../closet/closet.json")).status).toBe(400);
    expect((await get("0123456789abcdef")).status).toBe(404);
  });
});
