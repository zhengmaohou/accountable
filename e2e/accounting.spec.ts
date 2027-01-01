import type { APIRequestContext, Page } from "@playwright/test";

import { expect, test } from "./fixtures";
import {
  API,
  addBill,
  addIssuedInvoice,
  addLinkedDeal,
  addOrganization,
  addProduct,
  isoDay,
  resetToSampleData,
  saveDraft,
  startInvoice,
} from "./helpers";

// A fresh copy each time, with the sample data, its books and the sample company's opening balance.
test.beforeEach(resetToSampleData);

const PAGES = [
  ["Profit and loss", "/accounting/profit-and-loss", "It will show revenue, expenses by category"],
  ["Balance sheet", "/accounting/balance-sheet", "It will show what the business owns"],
  ["Journal", "/accounting/journal", "It will list every journal entry"],
];
// Aged balances is built, so it shows its figures rather than saying they're coming.
const NAMES = [...PAGES.map(([name]) => name), "Aged balances"];

// The spec's Color tokens, as the browser reports them.
const COLORS = {
  Light: { page: "rgb(240, 244, 245)", panel: "rgb(255, 255, 255)", ink: "rgb(7, 59, 76)" },
  Dark: { page: "rgb(4, 35, 46)", panel: "rgb(11, 50, 64)", ink: "rgb(205, 216, 219)" },
};
const MUTED = { Light: "rgb(74, 107, 118)", Dark: "rgb(154, 177, 184)" };

const sectionLink = (page: Page) =>
  page.getByRole("navigation", { name: "Sections" }).getByRole("link", { name: "Accounting" });
const reports = (page: Page) => page.getByRole("navigation", { name: "Reports" });

/** An account's balance today, in cents, from the API. */
async function balance(request: APIRequestContext, account: string) {
  const reply = await (await request.get(`${API}/accounting/balances`)).json();
  const found = reply.accounts.find((each: { account: string }) => each.account === account);
  return Number(found.balance_cents);
}

/** Cash today as the dashboard shows it, in cents. */
async function cashToday(page: Page) {
  await page.goto("/");
  const figure = page
    .getByRole("region", { name: "Cash flow" })
    .locator("span.block")
    .filter({ hasText: /^Cash today$/ })
    .locator("xpath=..");
  await expect(figure).toContainText("$");
  const [, sign, dollars, rest] = /(-?)\$([\d,]+)\.(\d\d)/.exec((await figure.textContent()) ?? "")!;
  const cents = Number(dollars.replaceAll(",", "")) * 100 + Number(rest);
  return sign ? -cents : cents;
}

test("the top bar's Accounting opens Profit and loss, and each link shows its page, which a refresh keeps", async ({
  page,
}) => {
  await page.goto("/");
  await sectionLink(page).click();
  await expect(page).toHaveURL(/\/accounting\/profit-and-loss$/);

  for (const [name, path, says] of PAGES) {
    await reports(page).getByRole("link", { name }).click();
    await expect(page).toHaveURL(new RegExp(`${path}$`));
    await page.reload();
    await expect(page.getByRole("heading", { level: 2, name })).toBeVisible();
    await expect(page.getByText(says)).toBeVisible();
    await expect(page).toHaveTitle(`${name} | Accountable`);
    await expect(reports(page).getByRole("link", { name })).toHaveAttribute("aria-current", "page");
    await expect(sectionLink(page)).toHaveAttribute("aria-current", "page");
  }

  await reports(page).getByRole("link", { name: "Aged balances" }).click();
  await expect(page).toHaveURL(/\/accounting\/aged-balances$/);
  await page.reload();
  await expect(page.getByLabel("Balances on")).toBeVisible();
  await expect(page).toHaveTitle("Aged balances | Accountable");
  await expect(reports(page).getByRole("link", { name: "Aged balances" })).toHaveAttribute("aria-current", "page");
  await expect(sectionLink(page)).toHaveAttribute("aria-current", "page");
});

test("the keyboard reaches the four links, each with a focus ring", async ({ page }) => {
  await page.goto("/accounting/profit-and-loss");
  await expect(reports(page)).toBeVisible();
  await sectionLink(page).focus();
  // Past the search box and the menu.
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  for (const name of NAMES) {
    await page.keyboard.press("Tab");
    const link = reports(page).getByRole("link", { name });
    await expect(link).toBeFocused();
    await expect(link).toHaveCSS("outline-style", "solid");
  }
  await page.keyboard.press("Enter");
  await expect(page.getByLabel("Balances on")).toBeVisible();
});

test("the pages follow light and dark mode", async ({ page }) => {
  await page.goto("/accounting/journal");
  for (const mode of ["Dark", "Light"] as const) {
    await page.getByRole("button", { name: /^Menu( for .+)?$/ }).click();
    await page.getByRole("menuitemradio", { name: mode }).click();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("menu")).toHaveCount(0);
    const panel = page.getByRole("region", { name: "Journal" });
    await expect(page.locator("body")).toHaveCSS("background-color", COLORS[mode].page);
    await expect(panel).toHaveCSS("background-color", COLORS[mode].panel);
    await expect(panel.getByRole("heading")).toHaveCSS("color", COLORS[mode].ink);
    await expect(panel.locator("p")).toHaveCSS("color", MUTED[mode]);
    await expect(reports(page).getByRole("link", { name: "Journal" })).toHaveCSS(
      "background-color",
      COLORS[mode].panel,
    );
  }
});

test("Cash in the books is the dashboard's Cash today, before and after money moves", async ({ page, request }) => {
  const supplier = await addOrganization(request, "Books Supplies");
  await addBill(request, { organization_id: supplier.id, bill_number: "BOOKS-1" });
  expect(await balance(request, "cash")).toBe(await cashToday(page));
  const before = await balance(request, "cash");

  const { invoice } = await addIssuedInvoice(request, "Paid into the books");
  await page.goto(`/invoices/${invoice.id}`);
  await page.getByRole("button", { name: "Record payment" }).click();
  const payment = page.getByRole("dialog", { name: "Record payment" });
  await payment.getByLabel("Amount").fill("12.34");
  await payment.getByRole("button", { name: "Record payment" }).click();
  await expect(payment).toHaveCount(0);
  expect(await balance(request, "cash")).toBe(before + 1234);

  await page.goto("/bills");
  await page.getByRole("button", { name: "Mark paid bill BOOKS-1 from Books Supplies" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Mark paid" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect.poll(() => balance(request, "cash")).toBeLessThan(before + 1234);
  expect(await balance(request, "cash")).toBe(await cashToday(page));
});

test("an invoice issued and then voided leaves Receivable where it started, with both entries linking to it", async ({
  page,
  request,
}) => {
  const { deal } = await addLinkedDeal(request, "Voided in the books", { stage: "won", close_date: isoDay() });
  const product = await addProduct(request, "Books license");
  const draft = await startInvoice(request, deal.id);
  await saveDraft(request, draft.id, { lines: [{ product_id: product.id }] });
  const before = await balance(request, "receivable");

  await page.goto(`/invoices/${draft.id}`);
  await page.getByRole("button", { name: "Issue invoice" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Issue invoice" }).click();
  await expect(page.getByRole("button", { name: "Void" })).toBeVisible();
  expect(await balance(request, "receivable")).toBeGreaterThan(before);

  await page.getByRole("button", { name: "Void" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Void" }).click();
  await expect(page.getByRole("button", { name: "Void" })).toHaveCount(0);
  expect(await balance(request, "receivable")).toBe(before);

  const { entries } = await (await request.get(`${API}/accounting/entries?account=receivable`)).json();
  const linked = entries.filter(
    (entry: { record: { type: string; id: number } }) =>
      entry.record.type === "invoice" && entry.record.id === draft.id,
  );
  expect(linked.map((entry: { event: string }) => entry.event)).toEqual(["issued", "voided"]);
});
