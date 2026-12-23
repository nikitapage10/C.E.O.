/**
 * Key Vault references that haven't resolved count as unset (docs/AZURE.md, "After the paste").
 *
 * On Azure every secret is an app setting of the form `@Microsoft.KeyVault(VaultName=…;SecretName=…)`, which the
 * platform swaps for the secret's value at start-up. Until the secret exists (or while the Function App can't read
 * the vault) the setting holds that literal text, and the code would take it for a real key: a "Claude key" that is
 * a vault address, a "Desk key" anyone can read in the template. So such values are removed from the environment
 * before any handler runs, and the code behaves as it does on Vercel with the setting missing. The same goes for a
 * secret that exists but is empty (or only whitespace), or holds the role paste's placeholder (#330).
 *
 * Imported first by azure/src/index.ts, so it runs before the api/ modules load.
 */

import { isPlaceholder } from "../../api/_keys/allowlist.js";

export const KEY_VAULT_PREFIX = "@Microsoft.KeyVault(";

/**
 * The app settings that are Key Vault references (infra/resources.bicep, `secrets`; a unit test keeps the two in
 * step). Their resolved values are trimmed, and an empty one counts as unset: a secret pasted in the portal with a
 * stray line break, or made empty to switch something off, must not become a key that is "set" but useless.
 */
export const SECRET_SETTINGS = [
  "FOUNDRY_DESK_KEY",
  "FOUNDRY_APP_ID",
  "FOUNDRY_APP_INSTALLATION_ID",
  "FOUNDRY_APP_PRIVATE_KEY",
  "FOUNDRY_GITHUB_TOKEN",
  "CLAUDE_API_KEY",
  "DESK_VAPID_PUBLIC_KEY",
  "DESK_VAPID_PRIVATE_KEY",
  "DESK_VAPID_SUBJECT",
  "DESK_PINGS_SECRET",
  // The site lock's bypass for the live watch (#313): the workflow reads `site-bypass-token` from the vault too.
  "SITE_BYPASS_TOKEN",
  "FANTASYPROS",
  // The Studio (#311): voice and pictures, each capped at $10 a month.
  "ELEVENLABS_API_KEY",
  "OPENAI_STUDIO_KEY",
  // The Studio desk and posting (#1225, #1227): Zernio, free for two accounts.
  "ZERNIO_API_KEY",
  // Optional (#253): the Exchange's positions wait for them.
  "POLYMARKET_US_KEY_ID",
  "POLYMARKET_US_SECRET_KEY",
  // The email agent (#263): Google's OAuth client and the key that seals the Gmail token at rest.
  "GMAIL_CLIENT_ID",
  "GMAIL_CLIENT_SECRET",
  "GMAIL_TOKEN_KEY",
  // Optional (#323): the email agent's private skip list.
  "EMAIL_SKIP_TERMS",
  // Optional: Nikita's own priority list for Dialtone, several lines (api/_email/sort.ts).
  "EMAIL_PRIORITY",
  // The Spire's invoices (#279): PayPal's REST app. PAYPAL_ENV (sandbox or live) is a plain setting.
  "PAYPAL_CLIENT_ID",
  "PAYPAL_CLIENT_SECRET",
  // The subminds' room keys (#281, #312, api/_site/roomkeys.ts): the read key opens GETs of room data only; the
  // write key opens only POST /api/room-feed and POST /api/skippy-answer (a hand-off's answer coming back).
  "SUBMIND_LOG_TOKEN",
  "SUBMIND_FEED_TOKEN",
  // The Builder's read-only key (#800, api/_site/builderkey.ts): GETs of the Haven plan, meals and photos only.
  "BUILDER_READ_KEY",
  // The Skippy probe's key (#955, api/_skippy/probe.ts): POST /api/skippy-probe only, a dry run; the probe workflow
  // reads `skippy-probe-token` from the vault at run time.
  "SKIPPY_PROBE_TOKEN",
  // The home devices (#632, docs/HOME-DEVICES.md): the key that seals their logins, and the Petlibro and Whisker
  // accounts, typed into the vault by Nikita. Never settable from the Desk.
  "HOME_TOKEN_KEY",
  "PETLIBRO_EMAIL",
  "PETLIBRO_LOGIN_DIGEST",
  "WHISKER_EMAIL",
  "WHISKER_SRP_DIGEST",
  // The Haven's connections (#637, docs/HOME-DEVICES.md): the Google OAuth client and Device Access project for
  // the Nest thermostat and Google Tasks. Never settable from the Desk.
  "HAVEN_GOOGLE_CLIENT_ID",
  "HAVEN_GOOGLE_CLIENT_SECRET",
  "HAVEN_NEST_PROJECT_ID",
  // Send to King Soopers (#664): the Kroger app's id and secret. Never settable from the Desk.
  "KROGER_CLIENT_ID",
  "KROGER_CLIENT_SECRET",
  // The Haven's lights (#931): SwitchBot's token and secret and Govee's key. Settable on the Desk's Keys form.
  "SWITCHBOT_TOKEN",
  "SWITCHBOT_SECRET",
  "GOVEE_API_KEY",
  // The Annex's Job search (#1000): SerpApi's private key, typed into the vault in Cloud Shell. Never settable from the Desk.
  "SERPAPI_KEY",
  // Skippy's world questions (#1124): Gemini with Google Search.
  "GEMINI_API_KEY",
  // The Topside test page (api/_topside/google.ts): Google's free Maps demo key. Never settable from the Desk.
  "GOOGLE_MAPS_DEMO_KEY",
  // Skippy's trips (api/_skippy/agent/trip.ts): live traffic and flight status. Never settable from the Desk. Optional.
  "TOMTOM_API_KEY",
  "GOOGLE_ROUTES_KEY",
  "FLIGHTAWARE_KEY",
  "ECOWITT_CAMERA",
  // The Tokenomics tab's providers' own numbers (#1142, api/_usage/admin.ts): Anthropic's and OpenAI's admin keys, read
  // only by the nightly usage pull. Typed into the vault in Cloud Shell; never settable from the Desk. Optional.
  "ANTHROPIC_ADMIN_KEY",
  "OPENAI_ADMIN_KEY",
  // MealMe's key (#664): set before King Soopers replaced MealMe, kept so a deploy doesn't drop it. Nothing reads it.
  "MEALME_API_KEY",
] as const;

/** Whether a setting's value is an unresolved Key Vault reference (the platform's own spelling, in any case). */
export const isKeyVaultRef = (value: string | undefined): boolean =>
  typeof value === "string" && value.trim().toLowerCase().startsWith(KEY_VAULT_PREFIX.toLowerCase());

/** A setting's value, or undefined when it is missing or still an unresolved Key Vault reference. */
export const envValue = (env: Record<string, string | undefined>, name: string): string | undefined => {
  const v = env[name];
  return isKeyVaultRef(v) ? undefined : v;
};

/**
 * Remove every unresolved Key Vault reference from `env`, and every secret setting that resolved to nothing but
 * whitespace; trim the secret settings that remain. Returns the names removed (never their values).
 */
export function dropKeyVaultRefs(env: Record<string, string | undefined> = process.env): string[] {
  const dropped: string[] = [];
  for (const [name, value] of Object.entries(env)) {
    if (isKeyVaultRef(value)) {
      delete env[name];
      dropped.push(name);
    }
  }
  for (const name of SECRET_SETTINGS) {
    const value = env[name];
    if (typeof value !== "string") continue;
    const trimmed = value.trim();
    // The role paste's placeholder (#330, api/_keys/allowlist.ts) is a secret that exists but holds no key.
    if (trimmed === "" || isPlaceholder(trimmed)) {
      delete env[name];
      dropped.push(name);
    } else if (trimmed !== value) env[name] = trimmed;
  }
  return dropped.sort();
}

const dropped = dropKeyVaultRefs();
if (dropped.length) console.warn(`Unresolved or empty Key Vault settings treated as unset: ${dropped.join(", ")}`);
