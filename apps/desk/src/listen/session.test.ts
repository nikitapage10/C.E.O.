import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cutsIn, FIRST_EMPTY_MS, READY_MAX_MS, QUIET_MS, SPEAK_MAX_MS, THINKING_MS, hear, isGoodbye, press, reset, setVoice, start, stop, setDeps, useListen, type ListenDeps } from "./session.ts";
import type { Heard } from "../roomvoice/roomVoice.ts";
import { tidySaid } from "../tidySaid.ts";

/** A fake browser: words come from the test, answers from `answers`. Everything said is made up. */
function world() {
  const listens: { say: (words: string) => void; over: () => void; open: () => void; end: Heard; cancelled: boolean }[] = [];
  const sent: Record<string, unknown>[] = [];
  const played: string[] = [];
  const w = {
    listens,
    sent,
    played,
    blockSound: false,
    woken: 0,
    hushed: 0,
    status: 200,
    answer: { say: "Two eggs left.", voice: "haven", audio: "A".repeat(120) } as Record<string, unknown>,
    deps: {
      listen: (onWords, onOver, onReady) => {
        const l = { say: (t: string) => ((l.end = { text: t }), onWords(t)), over: onOver, open: () => onReady?.(), end: { none: true } as Heard, cancelled: false };
        listens.push(l);
        return { finish: async () => l.end, cancel: () => void (l.cancelled = true) };
      },
      fetch: (async (_u: unknown, init?: RequestInit) => {
        sent.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
        return new Response(JSON.stringify(w.answer), { status: w.status });
      }) as typeof fetch,
      play: async (a) => {
        if (w.blockSound) throw new Error("NotAllowedError");
        played.push(a);
      },
      unlock: () => undefined,
      wake: async () => void w.woken++,
      hush: () => void w.hushed++,
    } satisfies ListenDeps as ListenDeps,
  };
  setDeps(w.deps);
  return w;
}
const flush = () => vi.advanceTimersByTimeAsync(0);

beforeEach(() => vi.useFakeTimers());
afterEach(() => (reset(), vi.useRealTimers()));

describe("the Listen page", () => {
  it("opens listening, sends on a pause, says the answer, and listens again with the talk so far", async () => {
    const w = world();
    start();
    expect(useListen.getState().phase).toBe("listening");
    w.listens[0]!.say("how many eggs");
    w.listens[0]!.say("how many eggs are left");
    await vi.advanceTimersByTimeAsync(QUIET_MS - 1);
    expect(w.sent).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(1);
    expect(w.sent[0]).toEqual({ room: "listen", text: "how many eggs are left", history: [] });
    expect(useListen.getState().lines.map((l) => [l.who, l.text, l.voice])).toEqual([
      ["nikita", tidySaid("how many eggs are left", true), undefined],
      ["skippy", "Two eggs left.", "haven"],
    ]);
    expect(w.played).toHaveLength(1);
    expect(useListen.getState().phase).toBe("listening");
    w.listens[1]!.say("add a dozen");
    await vi.advanceTimersByTimeAsync(QUIET_MS);
    expect(w.sent[1]!.history).toEqual([
      { who: "nikita", text: tidySaid("how many eggs are left", true) },
      { who: "skippy", text: "Two eggs left." },
    ]);
  });

  it("answers out loud by default, and in words only once the voice is off", async () => {
    const w = world();
    start();
    w.listens[0]!.say("how many eggs are left");
    await vi.advanceTimersByTimeAsync(QUIET_MS);
    // The sound is made ready while the answer is on its way, so it plays with no tap.
    expect([w.woken, w.played.length]).toEqual([1, 1]);
    setVoice(false);
    w.listens[1]!.say("and milk");
    await vi.advanceTimersByTimeAsync(QUIET_MS);
    expect(w.sent[1]).toMatchObject({ text: "and milk", mute: true });
    expect([w.woken, w.played.length, useListen.getState().phase]).toEqual([1, 1, "listening"]);
    setVoice(true);
    w.listens[2]!.say("and bread");
    await vi.advanceTimersByTimeAsync(QUIET_MS);
    expect(w.played).toHaveLength(2);
  });

  it("goes quiet after a stretch of nothing, and on a goodbye, without asking anything", async () => {
    const w = world();
    start();
    await vi.advanceTimersByTimeAsync(FIRST_EMPTY_MS);
    expect(useListen.getState().phase).toBe("idle");
    press();
    w.listens[1]!.say("okay that's all, Skippy");
    await vi.advanceTimersByTimeAsync(QUIET_MS);
    expect(useListen.getState().phase).toBe("idle");
    expect(w.sent).toHaveLength(0);
    expect(isGoodbye("stop the vacuum")).toBe(false);
    expect(isGoodbye("never mind the milk, get oat")).toBe(false);
  });

  it("asks for one tap when the browser refuses the mic without one, and says how to allow it after one", async () => {
    const w = world();
    start();
    w.listens[0]!.end = { error: "The browser blocked the microphone." };
    w.listens[0]!.over();
    await flush();
    expect(useListen.getState()).toMatchObject({ phase: "idle", note: "Tap to talk." });
    press();
    w.listens[1]!.end = { error: "The browser blocked the microphone." };
    w.listens[1]!.over();
    await flush();
    expect(useListen.getState().note).toMatch(/Allow it for this site/);
  });

  it("shows the answer when the sound is held back, and plays it on one tap", async () => {
    const w = world();
    w.blockSound = true;
    start();
    w.listens[0]!.say("how many eggs");
    await vi.advanceTimersByTimeAsync(QUIET_MS);
    expect(useListen.getState()).toMatchObject({ soundTap: true, phase: "listening" });
    w.blockSound = false;
    await hear();
    expect(w.played).toHaveLength(1);
    expect(useListen.getState().soundTap).toBe(false);
  });

  it("drops an answer still on its way when the page is left, and says so when signed out", async () => {
    const w = world();
    start();
    w.listens[0]!.say("how many eggs");
    vi.advanceTimersByTime(QUIET_MS);
    stop();
    await flush();
    expect(useListen.getState().lines.filter((l) => l.who === "skippy")).toEqual([]);
    w.status = 401;
    start();
    w.listens.at(-1)!.say("hello");
    await vi.advanceTimersByTimeAsync(QUIET_MS);
    expect(useListen.getState().signedOut).toBe(true);
  });

  it("gives him longer when the words trail off mid-thought", async () => {
    const w = world();
    start();
    w.listens[0]!.say("add milk and");
    await vi.advanceTimersByTimeAsync(QUIET_MS);
    expect(w.sent).toHaveLength(0);
    w.listens[0]!.say("add milk and some basil");
    await vi.advanceTimersByTimeAsync(QUIET_MS);
    expect(w.sent[0]).toMatchObject({ text: "add milk and some basil" });
    expect(THINKING_MS).toBeGreaterThan(QUIET_MS);
  });

  it("keeps going, turn after turn, when the browser's listen or the sound never says it finished", async () => {
    const w = world();
    // A listen that never settles, and a sound that never ends: neither may hold the page.
    const listen = w.deps.listen;
    w.deps.listen = (onWords, onOver) => ({ ...listen(onWords, onOver), finish: () => new Promise<Heard>(() => undefined) });
    w.deps.play = () => new Promise<void>(() => undefined);
    start();
    for (const words of ["how many eggs", "and the milk situation", "what about bread"]) {
      w.listens.at(-1)!.say(words);
      await vi.advanceTimersByTimeAsync(QUIET_MS + 3_100);
      expect(useListen.getState().phase).toBe("speaking");
      await vi.advanceTimersByTimeAsync(SPEAK_MAX_MS);
      expect(useListen.getState().phase).toBe("listening");
    }
    expect(w.sent.map((x) => x.text)).toEqual(["how many eggs", "and the milk situation", "what about bread"]);
    expect(w.hushed).toBeGreaterThanOrEqual(3);
  });

  it("lets him talk over the answer: his words stop it and become the next ask, Skippy's own echo doesn't", async () => {
    const w = world();
    let end: (() => void) | null = null;
    w.deps.play = (a) => new Promise<void>((r) => (w.played.push(a), (end = r)));
    w.deps.hush = () => (w.hushed++, end?.());
    w.deps.overhear = (a, b) => w.deps.listen(a, b);
    start();
    w.listens[0]!.say("how many eggs are left");
    await vi.advanceTimersByTimeAsync(QUIET_MS);
    expect(useListen.getState().phase).toBe("speaking");
    const ear = w.listens.at(-1)!;
    // The speaker's own words coming back are not him.
    ear.say("two eggs left");
    expect(useListen.getState().phase).toBe("speaking");
    const hushed = w.hushed;
    ear.say("two eggs left no wait add a dozen");
    expect(w.hushed).toBe(hushed + 1);
    expect(useListen.getState()).toMatchObject({ phase: "listening", heard: "two eggs left no wait add a dozen" });
    ear.say("no wait add a dozen more");
    await vi.advanceTimersByTimeAsync(QUIET_MS);
    expect(w.sent.at(-1)).toMatchObject({ text: "no wait add a dozen more" });
    expect(cutsIn("stop", "Two eggs left.")).toBe(true);
    expect(cutsIn("eggs left", "Two eggs left.")).toBe(false);
    expect(cutsIn("to eggs left", "Two eggs left.")).toBe(false);
  });

  it("says it is getting ready until the microphone is really open", async () => {
    const w = world();
    start();
    expect(useListen.getState()).toMatchObject({ phase: "listening", ready: false });
    w.listens[0]!.open();
    expect(useListen.getState().ready).toBe(true);
    stop();
    start();
    expect(useListen.getState().ready).toBe(false);
    // A microphone that never says so is taken as open after a few seconds.
    await vi.advanceTimersByTimeAsync(READY_MAX_MS);
    expect(useListen.getState().ready).toBe(true);
  });
});
