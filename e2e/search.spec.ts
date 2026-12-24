import type { Page } from "@playwright/test";

import { expect, test } from "./fixtures";
import { addContact, addDeal, addLinkedDeal, addOrganization } from "./helpers";

// The search box in the top bar. Each test names its records after itself, because
// tests on one worker share a database.

const box = (page: Page) => page.getByRole("banner").getByRole("combobox", { name: "Search" });
const list = (page: Page) => page.getByRole("listbox", { name: "Search results" });
const result = (page: Page, text: string) => list(page).getByRole("option").filter({ hasText: text });
const heading = (page: Page, name: string) => page.getByRole("heading", { level: 1, name, exact: true });

test("an organization, a contact and a deal are found from any screen by part of a name, in the wrong case", async ({
  page,
  request,
}) => {
  const { organization, contact, deal } = await addLinkedDeal(request, "Quayside Lantern");

  for (const [from, name, address] of [
    ["/", organization.name, `/organizations/${organization.id}`],
    ["/organizations", contact.name, `/contacts/${contact.id}`],
    ["/contacts", deal.name, `/deals/${deal.id}`],
    ["/deals", organization.name, `/organizations/${organization.id}`],
    ["/pipeline", contact.name, `/contacts/${contact.id}`],
    [`/deals/${deal.id}`, organization.name, `/organizations/${organization.id}`],
    ["/nothing-here", contact.name, `/contacts/${contact.id}`],
  ]) {
    await page.goto(from);
    await box(page).fill("SIDE lant");
    await expect(list(page).getByRole("option")).toHaveCount(3);
    await list(page).getByText(name, { exact: true }).first().click();

    await expect(page, `From ${from}`).toHaveURL(address);
    await expect(heading(page, name)).toBeVisible();
    await expect(list(page)).toHaveCount(0);
    await expect(box(page)).toHaveValue("");
  }
});

test("two records with one name are told apart", async ({ page, request }) => {
  const mill = await addOrganization(request, "Told Apart Mill");
  const forge = await addOrganization(request, "Told Apart Forge");
  const atMill = await addContact(request, "Robin Twice", mill.id);
  const atForge = await addContact(request, "Robin Twice", forge.id);
  await addDeal(request, "Robin Twice", { organization_id: mill.id, main_contact_id: atMill.id, stage: "proposal" });

  await page.goto("/");
  await box(page).fill("robin twice");
  await expect(result(page, "Told Apart Mill").filter({ hasText: "Proposal" })).toHaveCount(1);
  await expect(result(page, "Told Apart Mill")).toHaveCount(2);

  await result(page, "Told Apart Forge").click();
  await expect(page).toHaveURL(`/contacts/${atForge.id}`);
});

test("more than five matches show five and the full count", async ({ page, request }) => {
  for (let number = 1; number <= 7; number += 1) await addOrganization(request, `Brimming ${number}`);
  await page.goto("/");
  await box(page).fill("brimming");
  await expect(list(page).getByRole("option")).toHaveCount(5);
  await expect(list(page).getByText("5 of 7")).toBeVisible();
});

test("the arrows and Enter open a record and clear the box", async ({ page, request }) => {
  const { contact } = await addLinkedDeal(request, "Arrowed");
  await page.goto("/pipeline");
  await box(page).fill("arrowed");
  await expect(result(page, "Arrowed Ltd").first()).toHaveAttribute("aria-selected", "true");

  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await expect(list(page).getByRole("option").nth(2)).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("ArrowUp");
  await expect(list(page).getByRole("option").nth(1)).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("Enter");

  await expect(page).toHaveURL(`/contacts/${contact.id}`);
  await expect(heading(page, "Arrowed Contact")).toBeVisible();
  await expect(list(page)).toHaveCount(0);
  await expect(box(page)).toHaveValue("");
});

test("Escape, Tab and a click elsewhere each close the list", async ({ page, request }) => {
  await addLinkedDeal(request, "Closing");
  await page.goto("/deals");
  await box(page).fill("closing");
  await expect(list(page)).toBeVisible();

  await page.keyboard.press("Escape");
  await expect(list(page)).toHaveCount(0);
  await expect(box(page)).toHaveValue("closing");
  await expect(box(page)).toBeFocused();

  await page.keyboard.press("ArrowDown");
  await expect(list(page)).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(list(page)).toHaveCount(0);

  await box(page).click();
  await expect(list(page)).toBeVisible();
  await heading(page, "Deals").click();
  await expect(list(page)).toHaveCount(0);
  await expect(page).toHaveURL("/deals");
});

test("a search with no matches says so", async ({ page }) => {
  await page.goto("/");
  await box(page).fill("  no such record ");
  await expect(page.getByText('No matches for "no such record".')).toBeVisible();
  await expect(list(page)).toHaveCount(0);
});

test("a failed search says so, and never shows the results of an earlier one", async ({
  page,
  request,
  expectConsoleError,
}) => {
  expectConsoleError(/500 \(Internal Server Error\).*\/api\/search/);
  await addLinkedDeal(request, "Unlucky");
  await page.goto("/");
  await box(page).fill("unlucky");
  await expect(list(page).getByRole("option")).toHaveCount(3);

  await page.route(
    (url) => url.pathname === "/api/search",
    (route) =>
      route.fulfill({ status: 500, contentType: "application/json", body: '{"detail":"Something went wrong."}' }),
  );
  await box(page).fill("unlucky c");
  await expect(page.getByRole("alert")).toHaveText("Couldn't search. Try again in a moment.");
  await expect(page.getByRole("option")).toHaveCount(0);

  await page.unrouteAll();
  await box(page).fill("unlucky co");
  await expect(list(page).getByRole("option")).toHaveCount(1);
  await expect(page.getByRole("alert")).toHaveCount(0);
});

test("the list floats over the page and scrolls when the window is short", async ({ page, request }) => {
  for (let number = 1; number <= 5; number += 1) await addLinkedDeal(request, `Towering ${number}`);
  await page.setViewportSize({ width: 1280, height: 500 });
  await page.goto("/pipeline");
  await box(page).fill("towering");
  await expect(list(page).getByRole("option")).toHaveCount(15);

  const last = list(page).getByRole("option").last();
  await expect(last).not.toBeInViewport();
  await list(page).hover();
  await page.mouse.wheel(0, 2000);
  await expect(last).toBeInViewport({ ratio: 1 });
  await last.click(); // Fails if anything on the page sits on top of it.
  await expect(heading(page, "Towering 5")).toBeVisible();
});
