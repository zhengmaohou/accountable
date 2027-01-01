import type { APIRequestContext, Page } from "@playwright/test";

import { expect, test } from "./fixtures";
import {
  API,
  addBill,
  addInvoice,
  addLinkedDeal,
  addOrganization,
  emptyDatabase,
  isoDay,
  resetToSampleData,
} from "./helpers";

type Month = { key: string; in_cents: number; out_cents: number; balance_cents: number | null };
type Flow = { balance_cents: number | null; months: Month[] };

const TICK_BOX = "Show likely deals and drafts";

function panel(page: Page) {
  return page.getByRole("region", { name: "Cash flow" });
}

/** The chart by its name, because the drawing inside it counts as an image too. */
function chart(page: Page) {
  return panel(page).getByRole("img", { name: /^Money in and out / });
}

function dollars(cents: number) {
  return (cents / 100).toLocaleString("en-US", { style: "currency", currency: "USD" });
}

/** A day's month as the table and the dialog name it, such as December 2026. */
function monthOf(day: string) {
  return new Date(`${day}T12:00`).toLocaleDateString("en-US", { month: "long", year: "numeric" });
}

async function openDashboard(page: Page) {
  await page.goto("/");
  await expect(chart(page)).toBeVisible();
}

/** A month's cells in the table for screen readers: in, out, expected in, expected out, then the balance. */
function cells(page: Page, month: string) {
  return panel(page)
    .getByRole("row", { name: new RegExp(`^${month}`) })
    .getByRole("cell");
}

/** An opening balance of this many cents, dated 40 days ago, or none. */
async function setOpeningBalance(request: APIRequestContext, cents: number | null) {
  const reply = await request.patch(`${API}/settings`, {
    data: { opening_balance_cents: cents, opening_balance_on: cents === null ? null : isoDay(-40) },
  });
  expect(reply.ok(), await reply.text()).toBe(true);
}

test.describe("with the sample data", () => {
  test.beforeAll(resetToSampleData);

  test("a fresh copy shows 15 months, both figures and a balance in every month", async ({ page, request }) => {
    const flow: Flow = await (await request.get(`${API}/cash-flow`)).json();
    await openDashboard(page);

    const rows = panel(page).locator("tbody tr");
    await expect(rows).toHaveCount(15);
    expect(flow.months).toHaveLength(15);
    for (const [place, month] of flow.months.entries()) {
      await expect(rows.nth(place).getByRole("rowheader")).toHaveText(monthOf(`${month.key}-01`));
      await expect(rows.nth(place).getByRole("cell").last()).toContainText(dollars(month.balance_cents!));
    }
    await expect(panel(page)).toContainText(`Balance today${dollars(flow.balance_cents!)}`);
    await expect(panel(page)).toContainText(dollars(flow.months[14].balance_cents!));

    // Drawn too: every month named along the bottom, today marked, and a bar each way in the 11 finished months.
    await expect(chart(page).locator(".recharts-xAxis-tick-labels text")).toHaveCount(15);
    await expect(chart(page).getByText("Today", { exact: true })).toBeVisible();
    for (const color of ["sea-green", "marigold"]) {
      const bars = await chart(page).locator(`path[fill="var(--color-${color})"]`).count();
      expect(bars, color).toBeGreaterThanOrEqual(11);
    }
  });

  test("the box adds the band, leaves the forecast's figure as it was, and is off again after a refresh", async ({
    page,
  }) => {
    await openDashboard(page);
    const box = panel(page).getByRole("checkbox", { name: TICK_BOX });
    const band = panel(page).locator(".recharts-area-area");
    const figure = panel(page)
      .getByText(/^Expected by /)
      .locator("xpath=following-sibling::p[1]");
    const forecast = await figure.textContent();
    await expect(box).not.toBeChecked();
    await expect(band).toHaveCount(0);

    await box.check();
    await expect(band).toBeVisible();
    await expect(panel(page).getByText(/^\$[\d,.]+ with likely deals and drafts$/)).toBeVisible();
    await expect(figure).toHaveText(forecast!);

    await page.reload();
    await expect(chart(page)).toBeVisible();
    await expect(box).not.toBeChecked();
    await expect(band).toHaveCount(0);
    await expect(figure).toHaveText(forecast!);
  });

  test("the heading and the whole panel fit the window at both sizes, with no figure cut short", async ({ page }) => {
    for (const [width, height] of [
      [1440, 900],
      [1280, 720],
    ]) {
      await page.setViewportSize({ width, height });
      await openDashboard(page);
      await panel(page).getByRole("checkbox", { name: TICK_BOX }).check();
      const heading = page.getByRole("heading", { level: 2, name: "Money" });
      await panel(page).evaluate((element) => element.scrollIntoView({ block: "end" }));
      await expect(panel(page), `${width}px`).toBeInViewport({ ratio: 1 });
      await expect(heading, `${width}px`).toBeInViewport({ ratio: 1 });
      const [title, bar] = [(await heading.boundingBox())!, (await page.getByRole("banner").boundingBox())!];
      expect(title.y, "the heading clears the top bar").toBeGreaterThanOrEqual(bar.y + bar.height);

      // As wide as the two sides under it together.
      const [flow, left, right] = await Promise.all(
        ["Cash flow", "Customers owe us", "We owe suppliers"].map(
          async (name) => (await page.getByRole("region", { name }).boundingBox())!,
        ),
      );
      expect([flow.x, flow.x + flow.width]).toEqual([left.x, right.x + right.width]);
      const cutShort = await panel(page)
        .locator(".num")
        .evaluateAll((figures) =>
          figures
            .filter(
              (figure) => getComputedStyle(figure).overflowX !== "visible" && figure.scrollWidth > figure.clientWidth,
            )
            .map((figure) => figure.textContent),
        );
      expect(cutShort).toEqual([]);
    }
  });
});

test.describe("with a small known dataset", () => {
  test.beforeEach(async ({ request }) => {
    // The sample settings first, since emptying keeps the settings and an invoice needs a company name.
    resetToSampleData();
    emptyDatabase();
    await setOpeningBalance(request, null);
  });

  test("an opening balance entered in Company settings starts the line, and clearing it takes the balance away", async ({
    page,
    request,
  }) => {
    await addInvoice(request, "Asked for", { issued: true });
    const settings = async (amount: string, day: string) => {
      await page.goto("/settings");
      await expect(page.getByLabel("Company name", { exact: true })).toHaveValue(/./);
      await page.getByLabel("Opening balance", { exact: true }).fill(amount);
      await page.getByLabel("Balance date", { exact: true }).fill(day);
      await page.getByRole("button", { name: "Save settings" }).click();
      await expect(page.getByText("Settings saved.")).toBeVisible();
    };
    const line = panel(page).locator(".recharts-line-curve");
    const box = panel(page).getByRole("checkbox", { name: TICK_BOX });

    await openDashboard(page);
    await expect(panel(page)).toContainText("To see your cash balance, enter an opening balance in Company settings.");
    await expect(line).toHaveCount(0);

    await panel(page).getByRole("link", { name: "Company settings" }).click();
    await expect(page).toHaveURL(/\/settings$/);
    await settings("12,500.25", isoDay(-40));
    await openDashboard(page);
    await expect(panel(page)).toContainText("Balance today$12,500.25");
    await expect(line.first()).toBeVisible();
    await expect(box).toBeVisible();

    await settings("", "");
    await openDashboard(page);
    await expect(panel(page)).toContainText("To see your cash balance");
    await expect(line).toHaveCount(0);
    await expect(panel(page).getByText("Balance today")).toHaveCount(0);
    await expect(box).toHaveCount(0);
  });

  test("a payment recorded and a bill marked paid move from expected to what has happened, and survive a refresh", async ({
    page,
    request,
  }) => {
    await setOpeningBalance(request, 1_000_000);
    const { invoice } = await addInvoice(request, "Paid soon", { issued: true });
    const supplier = await addOrganization(request, "Known Supplies");
    await addBill(request, supplier.id, "KNOWN-1");
    const owed = dollars(invoice.total_cents);
    // Both are due in 30 days, the sample settings' terms, which can still be this month.
    const [now, due] = [monthOf(isoDay()), monthOf(isoDay(30))];

    await openDashboard(page);
    await expect(cells(page, due).nth(2)).toHaveText(owed);
    await expect(cells(page, due).nth(3)).toHaveText("$100.00");
    await expect(cells(page, now).nth(0)).toHaveText("$0.00");
    await expect(panel(page)).toContainText("Balance today$10,000.00");

    await page.goto(`/invoices/${invoice.id}`);
    await page.getByRole("button", { name: "Record payment" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Record payment" }).click();
    await expect(page.getByText("Payment recorded.")).toBeVisible();
    await page.goto("/bills");
    await page.getByRole("button", { name: "Mark KNOWN-1 from Known Supplies paid" }).click();
    await expect(page.locator("tbody").getByText("Paid", { exact: true })).toBeVisible();

    await openDashboard(page);
    for (const look of ["at first", "after a refresh"]) {
      await expect(cells(page, now).nth(0), look).toHaveText(owed);
      await expect(cells(page, now).nth(1), look).toHaveText("$100.00");
      await expect(cells(page, due).nth(2), look).toHaveText("$0.00");
      await expect(cells(page, due).nth(3), look).toHaveText("$0.00");
      await expect(panel(page), look).toContainText(
        `Balance today${dollars(1_000_000 + invoice.total_cents - 10_000)}`,
      );
      await page.reload();
      await expect(chart(page)).toBeVisible();
    }
  });

  test("a forecast month opened by keyboard lists what's behind it, and a link in it opens that invoice", async ({
    page,
    request,
  }) => {
    await setOpeningBalance(request, 1_000_000);
    const { invoice } = await addInvoice(request, "Behind it", { issued: true });
    const supplier = await addOrganization(request, "Known Supplies");
    await addBill(request, supplier.id, "KNOWN-1");
    await addLinkedDeal(request, "Likely three-year contract", {
      stage: "proposal",
      value: 20000,
      close_date: isoDay(),
    });
    // All three are expected in 30 days, which can still be this month.
    const due = monthOf(isoDay(30));
    const month = due === monthOf(isoDay()) ? `the rest of ${due}` : due;

    await openDashboard(page);
    const opened = panel(page).getByRole("button", { name: `See what's expected in ${month}` });
    await opened.focus();
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog", { name: `Expected in ${month}` });
    await expect(dialog.getByRole("region", { name: "Money in" })).toContainText(dollars(invoice.total_cents));
    await expect(dialog.getByRole("region", { name: "Money out" }).getByRole("link")).toHaveText("KNOWN-1");
    await expect(dialog.getByRole("link", { name: "Likely three-year contract" })).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(opened).toBeFocused();

    // The likely deal is on the list once the box is ticked, and the invoice opens from it.
    await panel(page).getByRole("checkbox", { name: TICK_BOX }).check();
    await opened.focus();
    await page.keyboard.press("Enter");
    await expect(dialog.getByRole("link", { name: "Likely three-year contract" })).toBeVisible();
    // The three groups line up, each with whose it is starting at the same place.
    const whose = await dialog
      .getByRole("listitem")
      .evaluateAll((rows) => rows.map((row) => Math.round(row.children[1].getBoundingClientRect().left)));
    expect(whose).toHaveLength(3);
    expect(new Set(whose).size).toBe(1);
    await dialog.getByRole("link", { name: invoice.number! }).click();
    await expect(page.getByRole("heading", { level: 1, name: invoice.number! })).toBeVisible();
  });
});
