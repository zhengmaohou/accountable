import type { Locator, Page } from "@playwright/test";

import { expect, test } from "./fixtures";
import { isoDay, resetToSampleData } from "./helpers";

// Accounting's Aged balances page (J1 to J15), on the sample data, which nothing here changes.
test.beforeAll(resetToSampleData);

const ADDRESS = "/accounting/aged-balances";
const PARTS = ["Not yet due", "1 to 30 days", "31 to 60 days", "61 to 90 days", "Over 90 days"];
const VIEWS = [
  { view: "Customers owe us", column: "Customer", figure: /^Owed to us\$/ },
  { view: "We owe suppliers", column: "Supplier", figure: /^What we owe\$/ },
];

const title = (page: Page) => page.getByRole("heading", { level: 1, name: "Aged balances" });
const organizationRows = (page: Page) => page.locator("tbody > tr").filter({ has: page.locator("th") });
const totalsRow = (page: Page) => page.locator("tfoot tr");

/** "$1,250.00" as 125000. */
function cents(text: string) {
  return Number(text.replace(/[^\d]/g, ""));
}

/** A row's five parts and its total, in cents. */
async function amounts(row: Locator) {
  const cells = await row.locator("td").allTextContents();
  return cells.slice(1).map(cents);
}

async function openFromTheMenu(page: Page) {
  await page
    .getByRole("banner")
    .getByRole("button", { name: /^Menu for / })
    .click();
  await page.getByRole("menuitem", { name: "Aged balances" }).click();
  await expect(title(page)).toBeVisible();
}

async function dashboardTotals(page: Page) {
  await page.goto("/");
  const owed = page.getByRole("region", { name: "Owed to us" });
  await expect(owed).toContainText(/Owed to us\$[\d,]+\.\d\d/);
  const ours = cents(/\$[\d,]+\.\d\d/.exec((await owed.textContent())!)![0]);
  const theirs = page.getByRole("link", { name: /^What we owe/ });
  await expect(theirs).toContainText(/\$[\d,]+\.\d\d/);
  return [ours, cents(/\$[\d,]+\.\d\d/.exec((await theirs.textContent())!)![0])];
}

test("both views have money in every part, adding up to the dashboard's figures", async ({ page }) => {
  const owed = await dashboardTotals(page);
  await openFromTheMenu(page);
  await expect(page).toHaveURL(new RegExp(`${ADDRESS}$`));

  for (const [index, { view, column }] of VIEWS.entries()) {
    await page.getByRole("button", { name: view }).click();
    await expect(page.getByRole("columnheader", { name: column })).toBeVisible();

    const rows = await organizationRows(page).all();
    expect(rows.length).toBeGreaterThan(1);
    const sums = [0, 0, 0, 0, 0, 0];
    for (const row of rows) {
      const parts = await amounts(row);
      expect(parts.slice(0, 5).reduce((sum, value) => sum + value, 0)).toBe(parts[5]);
      parts.forEach((value, place) => (sums[place] += value));
    }
    const totals = await amounts(totalsRow(page));
    expect(totals).toEqual(sums);
    for (const [place, name] of PARTS.entries()) expect(totals[place], `${view}, ${name}`).toBeGreaterThan(0);
    expect(totals[5], view).toBe(owed[index]);
  }
});

test("a row opens to its invoices or bills, and their numbers open their pages", async ({ page }) => {
  await page.goto(ADDRESS);
  for (const [view, path, heading] of [
    ["Customers owe us", /\/invoices\/\d+$/, (number: string) => number],
    ["We owe suppliers", /\/bills\/\d+$/, (number: string) => `Bill ${number}`],
  ] as const) {
    await page.getByRole("button", { name: view }).click();
    await expect(page.getByRole("button", { name: view })).toHaveAttribute("aria-pressed", "true");
    const first = organizationRows(page).first();
    await first.locator("td").last().click();
    await expect(first.getByRole("button")).toHaveAttribute("aria-expanded", "true");
    await expect(page.getByRole("link", { name: "Organization's page" })).toHaveAttribute(
      "href",
      /\/organizations\/\d+$/,
    );
    const link = page
      .getByRole("list", { name: /^Open with / })
      .getByRole("link")
      .first();
    const number = (await link.textContent())!;
    await link.click();
    await expect(page).toHaveURL(path);
    await expect(page.getByRole("heading", { level: 1, name: heading(number) })).toBeVisible();
    await page.goBack();
    await expect(title(page)).toBeVisible();
  }
});

test("an earlier date is kept in the address, through a reload and back", async ({ page }) => {
  await page.goto(ADDRESS);
  const date = page.getByLabel("Balances on");
  await expect(date).toHaveValue(isoDay());
  const today = await totalsRow(page).textContent();

  const earlier = isoDay(-75);
  await date.fill(earlier);
  await expect(page).toHaveURL(new RegExp(`\\?date=${earlier}$`));
  await expect(totalsRow(page)).not.toHaveText(today!);
  const then = (await totalsRow(page).textContent())!;

  await page.reload();
  await expect(date).toHaveValue(earlier);
  await expect(totalsRow(page)).toHaveText(then);

  await organizationRows(page).first().getByRole("button").click();
  await page.getByRole("link", { name: "Organization's page" }).click();
  await expect(page).toHaveURL(/\/organizations\/\d+$/);
  await page.goBack();
  await expect(date).toHaveValue(earlier);
  await expect(totalsRow(page)).toHaveText(then);

  await date.fill(isoDay());
  await expect(page).toHaveURL(new RegExp(`${ADDRESS}$`));
  await expect(totalsRow(page)).toHaveText(today!);
});

test("pointing at a bar shows its parts, whole and on screen, at the top of the list and the bottom", async ({
  page,
}) => {
  await page.goto(ADDRESS);
  const rows = organizationRows(page);
  await expect(rows.first()).toBeVisible();

  for (const row of [rows.first(), rows.last()]) {
    const name = (await row.getByRole("button").textContent())!;
    const total = (await row.locator("td").last().textContent())!;
    await row.scrollIntoViewIfNeeded();
    await row.locator("path.recharts-rectangle").first().hover();
    const tooltip = row.locator(".recharts-tooltip-wrapper > div");
    await expect(tooltip).toBeVisible();
    await expect(tooltip).toContainText(name);
    await expect(tooltip).toContainText(total);
    for (const part of PARTS) await expect(tooltip).toContainText(part);
    await expect(tooltip).toBeInViewport({ ratio: 1 });
  }
});

test("the table fits at 1280px, an open row included", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto(ADDRESS);
  for (const { view, column } of VIEWS) {
    await page.getByRole("button", { name: view }).click();
    await expect(page.getByRole("columnheader", { name: column })).toBeVisible();
    await organizationRows(page).first().getByRole("button").click();
    await expect(page.getByRole("list", { name: /^Open with / })).toBeVisible();
    await expect(organizationRows(page).first().locator("path.recharts-rectangle").first()).toBeVisible();

    const tooWide = await page.evaluate(() => {
      const inside = [...document.querySelectorAll("th, td, li > span")];
      return {
        page: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        // An organization's name may be cut short. Figures and headings may not.
        cells: inside
          .filter((element) => !element.querySelector(".truncate") && element.scrollWidth > element.clientWidth)
          .map((element) => element.textContent),
      };
    });
    expect(tooWide, view).toEqual({ page: 0, cells: [] });
  }
});

test("it works by keyboard in dark mode", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByTestId("summary")).toBeVisible();
  const menuButton = page.getByRole("banner").getByRole("button", { name: /^Menu for / });
  await menuButton.focus();
  await page.keyboard.press("Enter");
  await page.getByRole("menuitemradio", { name: "Dark" }).press("Enter");
  await expect(page.locator("html")).toHaveAttribute("data-mode", "dark");
  await expect(menuButton).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("menuitem", { name: "Aged balances" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(title(page)).toBeVisible();

  const suppliers = page.getByRole("button", { name: "We owe suppliers" });
  await suppliers.focus();
  await page.keyboard.press("Space");
  await expect(page.getByRole("columnheader", { name: "Supplier" })).toBeVisible();

  const name = organizationRows(page).first().getByRole("button");
  await name.focus();
  await page.keyboard.press("Enter");
  await expect(name).toHaveAttribute("aria-expanded", "true");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Organization's page" })).toBeFocused();
  await name.focus();
  await page.keyboard.press("Space");
  await expect(name).toHaveAttribute("aria-expanded", "false");

  for (const [part, color] of [
    ["1_30", "rgb(102, 58, 83)"],
    ["31_60", "rgb(148, 63, 92)"],
    ["61_90", "rgb(193, 67, 102)"],
  ]) {
    await expect(page.getByTestId(`swatch-${part}`)).toHaveCSS("background-color", color);
  }
});
