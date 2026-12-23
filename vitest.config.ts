import { defineConfig } from "vitest/config";
// @ts-expect-error a plain node script, with no types of its own
import { beat } from "./scripts/foundry-beat.mjs";

// A Claude thread that tests is at work: the Foundry's hall shows it (#1372). Does nothing anywhere else.
beat();

export default defineConfig({
  test: {
    include: ["packages/**/*.test.ts", "rooms/**/*.test.ts", "apps/**/*.test.ts", "api/**/*.test.ts", "azure/src/**/*.test.ts", ".claude/hooks/*.test.mjs", "scripts/*.test.mjs"],
    exclude: ["**/node_modules/**", "tests/e2e/**"],
  },
});
