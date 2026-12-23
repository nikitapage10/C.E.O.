import { describe, expect, it } from "vitest";
import { landed, QUIET_MS } from "./foundry-tidy-lib.mjs";

/** Closing work that shipped with no pull request (#1372). Every issue and commit is made up. */
const NOW = Date.parse("2026-12-23T12:00:00Z");
const ago = (ms) => new Date(NOW - ms).toISOString();
const issue = (number, o = {}) => ({ number, state: "open", labels: [{ name: "foundry" }, { name: "foundry:chat" }, { name: "foundry:working" }], updated_at: ago(QUIET_MS + 1), ...o });
const commit = (message, when = ago(QUIET_MS + 1)) => ({ sha: "abc1234def", commit: { message, committer: { date: when } } });
const run = (i, c, p = []) => landed([i], c, p, NOW).map((x) => x.number);

describe("which working issues have shipped", () => {
  it("closes one whose work is on main and has gone quiet", () => {
    expect(landed([issue(12)], [commit("Shed: painted (#12)")], [], NOW)).toEqual([{ number: 12, sha: "abc1234def" }]);
  });
  it("leaves one with no commit, a fresh word, a longer number, or only a merge or a revert", () => {
    expect(run(issue(12), [])).toEqual([]);
    expect(run(issue(12), [commit("Shed: painted (#12)", ago(1000))])).toEqual([]);
    expect(run(issue(12, { updated_at: ago(1000) }), [commit("Shed: painted (#12)")])).toEqual([]);
    expect(run(issue(12), [commit("Shed: painted (#123)")])).toEqual([]);
    expect(run(issue(12), [commit("Merge pull request #12"), commit('Revert "Shed (#12)"')])).toEqual([]);
  });
  it("leaves one nobody has started, one held for a decision, and one with a pull request open", () => {
    const c = [commit("Shed: painted (#12)")];
    expect(run(issue(12, { labels: [{ name: "foundry" }] }), c)).toEqual([]);
    expect(run(issue(12, { labels: ["foundry:working", "foundry:blocked"] }), c)).toEqual([]);
    expect(run(issue(12), c, [{ title: "Shed", body: "Closes #12", head: { ref: "x" } }])).toEqual([]);
    expect(run(issue(12), c, [{ title: "Shed", body: null, head: { ref: "chat/12-shed" } }])).toEqual([]);
  });
});
