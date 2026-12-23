import { expect, test, type Page } from "@playwright/test";

/** The Annex from inside the Glasshouse (#1375): the rail, the cards, a job off the tree, the nursery and the Shelf. */

const job = (id: string, title: string, score: number, state: string, hidden: string | null = null) => ({
  id, title, company: "Example Co", location: "Denver, CO", via: "", posted: null, remote: false, schedule: null, salary: null, payMin: null, payMax: null, link: null, apply: [],
  snippet: "A made-up job.", highlights: [], search: "sample", score, why: [], hidden, firstSeen: "2026-12-20T00:00:00Z", lastSeen: "2026-12-23T00:00:00Z", state, stateAt: null,
});
const jobs = {
  profile: { searches: [{ q: "sample", location: "Denver", remote: false }], minSalary: null, prefer: [], avoid: [], companies: [], near: [], big: [], rising: [], daily: true, years: 10, applied: [], name: "" },
  jobs: [job("a", "Second best", 71, "saved"), job("b", "Best of all", 93, "new"), job("c", "Sent already", 99, "applied"), job("d", "Not shown", 98, "new", "too far"), job("e", "Let go", 97, "dismissed")],
  runs: [], month: "2026-12", used: 0, cursor: 0, budget: 240, account: null, configured: true, hasResume: true, nextRun: null, person: "main", people: [{ id: "main", name: "" }],
};

/** The Annex's server, signed in or out, with its record in memory. */
async function serve(page: Page, signedIn: boolean) {
  const popups: Record<string, { status: string; at: null }> = { elections: { status: "live", at: null }, jobs: { status: "live", at: null } };
  let ideas: { id: string; text: string; at: string; issue: number | null }[] = [];
  const record = () => ({ popups, signedIn, ...(signedIn && { follows: {}, ideas }) });
  await page.route(/^http:\/\/[^/]+\/api\//, async (r) => {
    const path = new URL(r.request().url()).pathname;
    if (path === "/api/annex-jobs") return signedIn ? r.fulfill({ json: jobs }) : r.fulfill({ status: 401, json: {} });
    if (path !== "/api/annex") return r.fulfill({ status: 404, json: {} });
    if (r.request().method() === "POST") {
      const body = r.request().postDataJSON() as { popup?: string; status?: string; idea?: { add?: string; remove?: string } };
      if (body.popup && body.status) popups[body.popup] = { status: body.status, at: null };
      if (body.idea?.add) ideas = [...ideas, { id: `i${ideas.length}`, text: body.idea.add, at: "", issue: null }];
      if (body.idea?.remove) ideas = ideas.filter((i) => i.id !== body.idea!.remove);
    }
    return r.fulfill({ json: record() });
  });
}
const rail = (page: Page, name: string) => page.getByRole("navigation", { name: "In the Glasshouse" }).getByRole("button", { name });

test("a pop-up's card shows its real count, and a job off the tree opens first in the Job search", async ({ page }) => {
  await serve(page, true);
  await page.goto("/annex?lite=on");
  await rail(page, "Job search").click();
  const card = page.getByRole("complementary", { name: "Job search" });
  // New, saved and applied hang in the tree; a hidden or dismissed one never does.
  await expect(card).toContainText("3");
  await expect(card.getByRole("list", { name: "Best matches" }).getByRole("button")).toHaveText([/93.*Best of all/, /71.*Second best/]);
  await card.getByRole("button", { name: /Second best/ }).click();
  const pane = page.getByRole("dialog", { name: "Job search" });
  await expect(pane.getByRole("region", { name: "Picked off the tree" })).toContainText("Second best");
  await expect(page).toHaveURL(/#jobs$/);
  // Esc steps back once at a time: out of the pane, then away from the tree.
  await page.keyboard.press("Escape");
  await expect(pane).toBeHidden();
  await expect(card).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(card).toBeHidden();
});

test("an idea is planted in the nursery, and pulled only after asking", async ({ page }) => {
  await serve(page, true);
  await page.goto("/annex?lite=on");
  await rail(page, "Nursery").click();
  const card = page.getByRole("complementary", { name: "The nursery" });
  await card.getByRole("textbox").fill("A made-up pop-up");
  await card.getByRole("button", { name: "Plant it" }).click();
  await expect(card.getByRole("listitem")).toContainText("A made-up pop-up");
  await card.getByRole("button", { name: "Pull", exact: true }).click();
  await card.getByRole("button", { name: "Not yet" }).click();
  await expect(card.getByRole("listitem")).toHaveCount(1);
  await card.getByRole("button", { name: "Pull", exact: true }).click();
  await card.getByRole("button", { name: "Pull it" }).click();
  await expect(card.getByRole("listitem")).toHaveCount(0);
});

test("shelving takes a pop-up off the rail and into the vault, and Re-spin brings it back", async ({ page }) => {
  await serve(page, true);
  await page.goto("/annex?lite=on");
  await rail(page, "Election night").click();
  await page.getByRole("complementary", { name: "Election night" }).getByRole("button", { name: "Shelve" }).click();
  await expect(rail(page, "Election night")).toHaveCount(0);
  const shelf = page.getByRole("complementary", { name: "The Shelf" });
  await expect(shelf).toContainText("Election night");
  await shelf.getByRole("button", { name: "Re-spin" }).click();
  await expect(rail(page, "Election night")).toBeVisible();
});

test("signed out, the lanterns stay dark and nothing private shows", async ({ page }) => {
  await serve(page, false);
  await page.goto("/annex?lite=on");
  await rail(page, "Job search").click();
  await expect(page.getByRole("complementary", { name: "Job search" })).toContainText("Sign in with your passkey");
});

test("without WebGL a picture stands in, with everything still in reach", async ({ page }) => {
  await page.addInitScript(() => {
    HTMLCanvasElement.prototype.getContext = (() => null) as never;
  });
  await serve(page, true);
  await page.goto("/annex");
  await expect.poll(() => page.locator(".an-gh-still").evaluate((i: HTMLImageElement) => i.naturalWidth)).toBe(1800);
  await rail(page, "The Shelf").click();
  await expect(page.getByRole("complementary", { name: "The Shelf" })).toBeVisible();
});

test("on a phone the Desk's own bar opens the Annex's views, with no second bar", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 760 });
  await serve(page, true);
  await page.goto("/annex?lite=on");
  // The room is up and has handed its views over; before that the button opens Rooms.
  await expect(page.locator(".ph-title")).toContainText("The house");
  await page.locator(".ph-bar").getByRole("button", { name: "Annex" }).click();
  const menu = page.getByRole("menu", { name: "Tabs" });
  await expect(menu.getByRole("menuitem")).toContainText(["The house", "Job search", "Election night", "Nursery", "The Shelf", "Rooms"]);
  await menu.getByRole("menuitem", { name: "The Shelf" }).click();
  await expect(page.getByRole("complementary", { name: "The Shelf" })).toBeVisible();
  await expect(page.locator(".an-rail")).toHaveCount(0);
});
