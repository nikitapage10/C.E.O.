import { defineRoom } from "@ceo/engine/manifest";
import { nav } from "./nav.ts";
import { TOOLS } from "./tools.ts";

/** The Spire: a tower with the business on five floors (#1374): the boardroom, ideas, the show, invoices (docs/PAYPAL.md) and costs. Data only (docs/ROOMS.md). */
export default defineRoom({
  id: "spire",
  ...nav,
  path: "/spire",
  navKey: "0",
  accent: "--room-spire",
  submind: "gilt",
  live: false,
  auth: { invoices: ["site", "passkey"], "spire-ideas": ["passkey"] },
  keys: ["PAYPAL_CLIENT_ID", "PAYPAL_CLIENT_SECRET"],
  usesClaude: false,
  threat: ["TB1"],
  tools: [...TOOLS],
  budgetKb: 40,
  purpose: {
    goal: "The small business on five floors: a boardroom of decisions, ideas, the show's audience, invoices and AI costs. An agent drafts PayPal invoices, and only Nikita presses Send.",
    agents: [{ name: "PayPal", use: "draft, send and track invoices" }],
    measure: "invoices open, paid and overdue",
  },
  lore: { submind: "gilt", agents: ["ledger", "memo"], house: ["gepetti", "unforked"], section: "The ledger by PayPal", lines: "spire" },
});
