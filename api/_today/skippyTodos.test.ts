import { describe, expect, it } from "vitest";
import { MemoryTodoStore } from "./store.js";
import { addTodos, doneTodos, readTodos } from "./skippyTodos.js";

// Everything here is made up.
const NOW = Date.parse("2026-03-03T18:00:00Z");

describe("Skippy's way into the to-do list", () => {
  it("adds each thing as its own to-do, reads a named time, and leaves one already there alone", async () => {
    const store = new MemoryTodoStore();
    const got = await addTodos(store, ["Water the ferns", "call the plumber tomorrow at 3", "  "], NOW);
    expect(got.added).toHaveLength(2);
    expect(got.added[0]).toBe("Water the ferns");
    expect(got.added[1]).toMatch(/plumber.*due/i);
    const state = await store.load(NOW);
    expect(state.todos.map((t) => Boolean(t.due))).toEqual([false, true]);
    expect(await addTodos(store, ["water the ferns!"], NOW)).toEqual({ added: [], already: ["Water the ferns!"] });
    expect((await store.load(NOW)).todos).toHaveLength(2);
  });

  it("reads what is open, the due ones first", async () => {
    const store = new MemoryTodoStore();
    expect(await readTodos(store, NOW)).toBe("Nothing open on his to-do list.");
    await addTodos(store, ["Water the ferns", "call the plumber tomorrow at 3"], NOW);
    const text = await readTodos(store, NOW);
    expect(text).toMatch(/^His open to-dos \(2\):/);
    expect(text.indexOf("plumber")).toBeLessThan(text.indexOf("ferns"));
  });

  it("ticks off by name, asks when two fit, and says what isn't there", async () => {
    const store = new MemoryTodoStore();
    await addTodos(store, ["Water the ferns", "Water the cactus", "Sweep the porch"], NOW);
    expect(await doneTodos(store, ["porch", "water", "paint the fence"], NOW)).toEqual({
      done: ["Sweep the porch"],
      missing: ["paint the fence"],
      ambiguous: [{ said: "water", could: ["Water the ferns", "Water the cactus"] }],
    });
    expect(await doneTodos(store, ["water the cactus"], NOW)).toMatchObject({ done: ["Water the cactus"] });
    expect(await readTodos(store, NOW)).toMatch(/\(1\):\n- Water the ferns$/);
  });
});
