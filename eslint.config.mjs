import js from "@eslint/js";
import tseslint from "typescript-eslint";
import reactHooks from "eslint-plugin-react-hooks";
import globals from "globals";
import rooms from "./scripts/eslint-rooms.mjs";

export default tseslint.config(
  { ignores: ["**/node_modules/**", "**/dist/**", "playwright-report/**", "test-results/**", "apps/world/public/train/three.js", ".claude/*", "!.claude/hooks/"] },
  // The builder guard's hooks (#119): Node.
  { files: [".claude/hooks/*.mjs"], languageOptions: { globals: { ...globals.node } } },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  // The Desk's service worker (#135): a plain script with the service worker's globals.
  { files: ["apps/world/public/sw.js"], languageOptions: { sourceType: "script", globals: { ...globals.serviceworker } } },
  // Monkey Bars (#1379), ported from the approved mockup: plain browser modules, written short.
  {
    files: ["apps/world/public/train/*.js"],
    languageOptions: { globals: { ...globals.browser } },
    rules: { "@typescript-eslint/no-unused-vars": "off", "@typescript-eslint/no-unused-expressions": "off", "no-cond-assign": "off" },
  },
  // Node scripts (the others declare their globals inline); the browser-side code inside page.evaluate reaches the page through globalThis.
  { files: ["scripts/desk-icons.mjs", "scripts/desk-images.mjs", "scripts/portraits.mjs", "scripts/change-card.mjs", "scripts/room-tour.mjs", "scripts/boot-check.mjs", "scripts/visual-qa.mjs", "scripts/seed-azure-pull.mjs", "scripts/seed-azure-public.mjs", "scripts/stack-facts.mjs", "scripts/stack-facts-lib.mjs", "scripts/desk-library.mjs", "scripts/desk-library-lib.mjs", "scripts/security-alerts.mjs", "scripts/skippy-probe.mjs", "scripts/usage-sync.mjs", "scripts/foundry-line.mjs"], languageOptions: { globals: { ...globals.node } } },
  // The Lattice perf probe: Node, plus functions that run inside the page.
  { files: ["scripts/perf-lattice.mjs"], languageOptions: { globals: { ...globals.node, ...globals.browser } } },
  {
    files: ["**/*.{ts,tsx}"],
    languageOptions: { globals: { ...globals.browser, ...globals.node } },
    plugins: { "react-hooks": reactHooks },
    rules: {
      // Only the classic hook rules: the React Compiler rules fight three.js's mutable-object style.
      "react-hooks/rules-of-hooks": "error",
      "react-hooks/exhaustive-deps": "warn",
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }],
    },
  },
  // Boiler Room 2.0's two canvas engines (#1341, rooms/boiler/web/b3): plain browser modules ported from the approved
  // concepts, typed through their .d.ts files.
  { files: ["rooms/boiler/web/b3/*.js"], languageOptions: { globals: { ...globals.browser } } },
  // The kitchen's recipes and its 3D dish (#1357), ported the same way from the approved mockup.
  {
    files: ["rooms/haven/web/kitchen/*.js"],
    languageOptions: { globals: { ...globals.browser } },
    // Every action takes the same arguments whether it uses them all or not, and the drawing code is written short.
    rules: { "@typescript-eslint/no-unused-vars": "off", "@typescript-eslint/no-unused-expressions": "off" },
  },
  // Frontier's map engine (#1381): plain browser modules, two of them workers, typed through world.d.ts.
  {
    files: ["rooms/frontier/web/engine/*.js"],
    languageOptions: { globals: { ...globals.browser, ...globals.worker } },
    rules: { "@typescript-eslint/no-unused-vars": "off", "@typescript-eslint/no-unused-expressions": "off" },
  },
  // ESLint 10's new no-useless-assignment flags the guard's `let reason = null` default. The guard is Nikita's to
  // change (never-list, docs/FOUNDRY.md), so the rule stays off for that one file rather than editing it.
  { files: [".claude/hooks/guard-hook.mjs"], rules: { "no-useless-assignment": "off" } },
  // The room contract's boundaries (#617, docs/ROOMS.md; scripts/eslint-rooms.mjs). Errors in the new layout: no room
  // imports another, the engine imports no rooms, room web reaches lore only via @ceo/engine/lore. The contract test
  // is the one engine file that loads the rooms, to check their manifests.
  {
    files: ["rooms/**/*.{ts,tsx}", "packages/engine/**/*.{ts,tsx}"],
    ignores: ["packages/engine/src/contract.test.ts"],
    plugins: { ceo: rooms },
    rules: { "ceo/room-boundary": "error" },
  },
  // A room's api reads its keys through the engine (`readKey`, for names in its manifest's `keys`), never process.env.
  {
    files: ["rooms/*/api/**/*.{ts,tsx}"],
    rules: { "no-restricted-properties": ["error", { object: "process", property: "env", message: "Read keys through the engine (readKey), for names in the room's manifest keys (docs/ROOMS.md)." }] },
  },
  // The Desk's shared kits (flow, skippy, confluence, hologram, hero) import no rooms; the rooms plug in (desk/roomHooks.ts).
  { files: ["apps/desk/src/**/*.{ts,tsx}"], plugins: { ceo: rooms }, rules: { "ceo/desk-boundary": "error" } },
  // The Desk's package (@ceo/desk, apps/desk): another app only for the files in WORLD_SHARED (scripts/eslint-rooms.mjs).
  { files: ["apps/desk/**/*.{ts,tsx}"], plugins: { ceo: rooms }, rules: { "ceo/desk-package": "error" } },
  // Everything else reaches the Desk through @ceo/desk, never by a relative path into apps/desk.
  { files: ["**/*.{ts,tsx,mts,mjs,js}"], ignores: ["apps/desk/**"], plugins: { ceo: rooms }, rules: { "ceo/desk-entry": "error" } },
);
