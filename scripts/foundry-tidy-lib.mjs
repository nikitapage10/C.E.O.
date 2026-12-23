/**
 * Which Foundry issues still say `foundry:working` after their work landed on main (#1372). Work Nikita asks for in chat
 * is pushed straight to main, so no pull request closes its issue, and a thread that forgets leaves it "being built" for
 * good. An issue has shipped when a commit on main names it and neither the issue nor main has said a word about it for
 * QUIET_MS. Run hourly by .github/workflows/foundry-tidy.yml; the Foundry's hall reads the same thing sooner by itself
 * (rooms/foundry/data/hall.ts).
 */

export const QUIET_MS = 6 * 3_600_000;
/** How far back main is read. */
export const BACK_MS = 14 * 86_400_000;

/** States that mean someone still has to do or decide something: never closed here. */
const HELD = ["foundry:shipped", "foundry:ready", "foundry:stuck", "foundry:blocked", "foundry:paused", "foundry:undo", "foundry:revise", "foundry:question"];

const names = (text, number) => new RegExp(`#${number}(?!\\d)`).test(text ?? "");

/** The issues to close, each with the newest commit that names it. All three lists are as GitHub's REST API gives them. */
export function landed(issues, commits, pulls, now) {
  return issues.flatMap((issue) => {
    const labels = issue.labels.map((l) => (typeof l === "string" ? l : l.name));
    if (issue.pull_request || issue.state !== "open" || !labels.includes("foundry:working") || labels.some((l) => HELD.includes(l))) return [];
    if (pulls.some((p) => names(`${p.title}\n${p.body ?? ""}`, issue.number) || p.head.ref.includes(`/${issue.number}-`))) return [];
    const commit = commits.find((c) => !/^(?:Merge |Undo #|Revert ")/.test(c.commit.message) && names(c.commit.message, issue.number));
    if (!commit) return [];
    const heard = Math.max(Date.parse(issue.updated_at), Date.parse(commit.commit.committer.date));
    return now - heard >= QUIET_MS ? [{ number: issue.number, sha: commit.sha }] : [];
  });
}
