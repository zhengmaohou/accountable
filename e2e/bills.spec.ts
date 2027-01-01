import type { Page } from "@playwright/test";

import { expect, test } from "./fixtures";
import { addBill, addOrganization, chooseInPicker, emptyDatabase, isoDay } from "./helpers";

// Bills from suppliers (BL1 to BL24), on a database holding only what each test adds.

test.beforeEach(emptyDatabase);

const TAKEN = "This supplier already has a bill with this number";

function heading(page: Page, name: string) {
  return page.getByRole("heading", { level: 1, name });
}

/** A bill's row in the Bills table, by its number. */
function row(page: Page, number: string) {
  return page.locator("tbody tr").filter({ has: page.getByRole("cell", { name: number, exact: true }) });
}

function numbers(page: Page) {
  return page.locator("tbody tr td:nth-child(2)");
}

function dialog(page: Page) {
  return page.getByRole("dialog");
}

function filter(page: Page, status: "All" | "Unpaid" | "Overdue" | "Paid") {
  return page.getByRole("group", { name: "Filter by status" }).getByRole("button", { name: new RegExp(`^${status}`) });
}

function details(page: Page) {
  return page.getByRole("region", { name: "Details" });
}

/** The page title with its chip and its Mark paid, Edit and Delete buttons. */
function pageHeader(page: Page) {
  return page.getByRole("main").getByRole("heading", { level: 1 }).locator("xpath=..");
}

function money(page: Page) {
  return page.getByRole("region", { name: "Money" });
}

/** The Money section's panel of what we owe: its figure, how much is overdue, and the timeline. */
function owed(page: Page) {
  return money(page).getByRole("region", { name: "We owe suppliers" });
}

/** One of that panel's figures, as its link, by exactly what it says. */
function figure(page: Page, words: string) {
  return owed(page).getByRole("link", { name: words, exact: true });
}

/** A date as the pages show it, such as Nov 3, 2026. */
function shown(offsetDays = 0) {
  const day = new Date();
  day.setDate(day.getDate() + offsetDays);
  return day.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

/** Waits for a mark to be saved, so a refresh straight after it can't cut it off. */
async function marked(page: Page, how: "paid" | "unpaid", press: () => Promise<void>) {
  const saved = page.waitForResponse(
    (response) => response.request().method() === "POST" && response.url().endsWith(`/mark-${how}`),
  );
  await press();
  expect((await saved).ok()).toBe(true);
}

test("a bill can be added, edited, marked paid, put back from the message and deleted, and each step survives a refresh", async ({
  page,
  request,
}) => {
  await addOrganization(request, "Lumen Stack");
  await page.goto("/bills");
  await expect(page.getByText("No bills yet. Add the first one.")).toBeVisible();

  await page.getByRole("button", { name: "Add bill" }).first().click();
  await expect(dialog(page).getByLabel("Bill date")).toHaveValue(isoDay());
  await expect(dialog(page).getByLabel("Due date")).toHaveValue(isoDay(30));
  await chooseInPicker(page, "Supplier", "Lumen Stack");
  await dialog(page).getByLabel("Bill number").fill("LS-20418");
  await dialog(page).getByLabel("Amount").fill("1,250");
  await expect(dialog(page).getByRole("status", { name: "Total" })).toHaveText("$1,250.00");
  await dialog(page).getByLabel("Tax").fill("110.94");
  await expect(dialog(page).getByRole("status", { name: "Total" })).toHaveText("$1,360.94");
  await dialog(page).getByLabel("Category").selectOption("Software");
  await dialog(page).getByLabel("Notes").fill("Annual plan.\n25 seats.");
  await dialog(page).getByRole("button", { name: "Save bill" }).click();
  await expect(page.getByText("Bill saved.")).toBeVisible();
  await expect(row(page, "LS-20418")).toContainText("Lumen Stack");

  await page.reload();
  await expect(row(page, "LS-20418")).toContainText("$1,360.94");
  await expect(row(page, "LS-20418")).toContainText("Software");
  await expect(row(page, "LS-20418")).toContainText(shown(30));
  await expect(row(page, "LS-20418")).toContainText("Unpaid");

  await row(page, "LS-20418").getByRole("link").click();
  await expect(heading(page, "Bill LS-20418")).toBeVisible();
  await expect(details(page)).toContainText("$1,360.94");
  await expect(details(page)).toContainText("$1,250.00");
  await expect(details(page)).toContainText("$110.94");
  await expect(page.getByRole("region", { name: "Notes" })).toHaveText(/Annual plan\.\s*25 seats\./);

  await pageHeader(page).getByRole("button", { name: "Edit", exact: true }).click();
  await expect(dialog(page).getByLabel("Amount")).toHaveValue("1250.00");
  await expect(dialog(page).getByLabel("Date paid")).toHaveCount(0);
  await dialog(page).getByLabel("Amount").fill("$1,300");
  await dialog(page).getByLabel("Category").selectOption("Other");
  await dialog(page).getByRole("button", { name: "Save bill" }).click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(details(page)).toContainText("$1,410.94");
  await page.reload();
  await expect(details(page)).toContainText("$1,410.94");
  await expect(details(page)).toContainText("Other");
  await expect(pageHeader(page).getByText("Unpaid")).toBeVisible();

  await marked(page, "paid", () => pageHeader(page).getByRole("button", { name: "Mark paid" }).click());
  await expect(page.getByText("Bill marked paid.")).toBeVisible();
  await expect(pageHeader(page).getByText("Paid", { exact: true })).toBeVisible();
  await expect(details(page)).toContainText(`Date paid${shown()}`);

  // The message's own button, not the page's, puts the slip right.
  const message = page.getByRole("listitem").filter({ hasText: "Bill marked paid." });
  await marked(page, "unpaid", () => message.getByRole("button", { name: "Mark unpaid" }).click());
  await expect(page.getByText("Bill marked unpaid.")).toBeVisible();
  await expect(pageHeader(page).getByText("Unpaid")).toBeVisible();
  await page.reload();
  await expect(pageHeader(page).getByText("Unpaid")).toBeVisible();
  await expect(details(page)).not.toContainText("Date paid");

  await marked(page, "paid", () => pageHeader(page).getByRole("button", { name: "Mark paid" }).click());
  await page.reload();
  await expect(pageHeader(page).getByText("Paid", { exact: true })).toBeVisible();
  await pageHeader(page).getByRole("button", { name: "Edit", exact: true }).click();
  await expect(dialog(page).getByLabel("Date paid")).toHaveValue(isoDay());
  await dialog(page).getByRole("button", { name: "Cancel" }).click();

  await pageHeader(page).getByRole("button", { name: "Delete", exact: true }).click();
  const asking = page.getByRole("alertdialog", { name: "Delete bill LS-20418 from Lumen Stack?" });
  await expect(asking).toContainText("This can't be undone.");
  await asking.getByRole("button", { name: "Delete bill" }).click();
  await expect(page.getByText("Bill deleted.")).toBeVisible();
  await expect(heading(page, "Bills")).toBeVisible();
  await expect(page.getByText("No bills yet. Add the first one.")).toBeVisible();
  await page.reload();
  await expect(page.getByText("No bills yet. Add the first one.")).toBeVisible();
});

test("a double click on a row's Mark paid marks that bill alone, though the table moves the next bill under the pointer", async ({
  page,
  request,
}) => {
  const supplier = await addOrganization(request, "Lumen Stack");
  await addBill(request, supplier.id, "FIRST", { due_date: isoDay(5) });
  await addBill(request, supplier.id, "SECOND", { due_date: isoDay(10) });
  // The half second after a mark goes by the page's clock, so the test holds it still, then moves it on.
  const opened = new Date();
  await page.clock.setFixedTime(opened);
  await page.goto("/bills");
  await expect(numbers(page)).toHaveText(["FIRST", "SECOND"]);

  const markPaid = (number: string) => row(page, number).getByRole("button", { name: /^Mark .+ paid$/ });
  const spot = (await markPaid("FIRST").boundingBox())!;
  const [x, y] = [spot.x + spot.width / 2, spot.y + spot.height / 2];
  await marked(page, "paid", () => page.mouse.click(x, y));
  // The paid bill sorts below the unpaid one, whose Mark paid is now on that spot, and the message ends the mark.
  await expect(numbers(page)).toHaveText(["SECOND", "FIRST"]);
  expect(await markPaid("SECOND").boundingBox()).toEqual(spot);
  await expect(page.getByText("Bill marked paid.")).toBeVisible();

  // The double click's second press sends nothing. A mark would be sent as it's pressed.
  const sent = page.waitForRequest((asked) => asked.method() === "POST" && /\/mark-(paid|unpaid)$/.test(asked.url()), {
    timeout: 500,
  });
  await page.mouse.click(x, y);
  await expect(sent).rejects.toThrow();
  await expect(numbers(page)).toHaveText(["SECOND", "FIRST"]);

  // A press of its own, once the half second is over, marks the bill under it.
  await page.clock.setFixedTime(new Date(opened.getTime() + 1000));
  await marked(page, "paid", () => page.mouse.click(x, y));
  await expect(row(page, "SECOND").getByText("Paid", { exact: true })).toBeVisible();
  await expect(row(page, "FIRST").getByText("Paid", { exact: true })).toBeVisible();
});

test("a bill number can't be used twice for one supplier, through the page or the API, and can for another", async ({
  page,
  request,
  expectConsoleError,
}) => {
  expectConsoleError(/status of 422.*\/api\/bills/);
  const lumen = await addOrganization(request, "Lumen Stack");
  await addOrganization(request, "Signal Yard");
  await addBill(request, lumen.id, "LS-20418");
  await page.goto("/bills");
  await expect(row(page, "LS-20418")).toBeVisible();

  await page.getByRole("button", { name: "Add bill" }).click();
  await chooseInPicker(page, "Supplier", "Lumen Stack");
  await dialog(page).getByLabel("Bill number").fill("ls-20418");
  await dialog(page).getByLabel("Amount").fill("10");
  await dialog(page).getByLabel("Category").selectOption("Software");
  await dialog(page).getByRole("button", { name: "Save bill" }).click();
  await expect(dialog(page).getByText(TAKEN)).toBeVisible();
  await expect(dialog(page).getByLabel("Bill number")).toHaveAttribute("aria-invalid", "true");

  const refused = await request.post("/api/bills", {
    data: {
      organization_id: lumen.id,
      number: " LS-20418 ",
      bill_date: isoDay(),
      amount_cents: 1,
      category: "other",
    },
  });
  expect(refused.status()).toBe(422);
  expect(await refused.json()).toEqual({ detail: "Check the form.", fields: { number: TAKEN } });

  // The same number from another supplier is a different bill.
  await chooseInPicker(page, "Supplier", "Signal Yard");
  await dialog(page).getByRole("button", { name: "Save bill" }).click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(numbers(page)).toHaveText(["LS-20418", "ls-20418"]);
  await expect(page.locator("tbody tr").filter({ hasText: "Signal Yard" })).toContainText("ls-20418");

  // And a bill can't be moved onto a supplier that has its number.
  await page.getByRole("button", { name: "Edit ls-20418 from Signal Yard" }).click();
  await chooseInPicker(page, "Supplier", "Lumen Stack");
  await dialog(page).getByRole("button", { name: "Save bill" }).click();
  await expect(dialog(page).getByText(TAKEN)).toBeVisible();
});

test("a bill dated 31 days ago is overdue in the table, under the Overdue filter and on the dashboard, until it's paid", async ({
  page,
  request,
}) => {
  const lumen = await addOrganization(request, "Lumen Stack");
  // Due 30 days after its bill date, which was yesterday.
  await addBill(request, lumen.id, "LATE-1", { bill_date: isoDay(-31), amount_cents: 25050 });
  await addBill(request, lumen.id, "TODAY-1", { bill_date: isoDay(-30) });

  await page.goto("/bills");
  await expect(numbers(page)).toHaveText(["LATE-1", "TODAY-1"]);
  await expect(row(page, "LATE-1")).toContainText("Overdue");
  // Due today, which isn't overdue yet.
  await expect(row(page, "TODAY-1")).toContainText("Unpaid");
  await expect(filter(page, "Overdue")).toHaveText("Overdue1");
  await expect(filter(page, "Unpaid")).toHaveText("Unpaid2");

  await page.goto("/");
  await expect(figure(page, "$350.50")).toBeVisible();
  await figure(page, "$250.50 overdue on 1 bill").click();
  await expect(page).toHaveURL("/bills?status=overdue");
  await expect(numbers(page)).toHaveText(["LATE-1"]);

  await marked(page, "paid", () => page.getByRole("button", { name: "Mark LATE-1 from Lumen Stack paid" }).click());
  await expect(page.getByText("No bills match.")).toBeVisible();
  await expect(page.getByRole("searchbox", { name: "Search bills" })).toBeFocused();
  await expect(filter(page, "Overdue")).toHaveText("Overdue0");
  await filter(page, "All").click();
  await expect(row(page, "LATE-1")).toContainText("Paid");

  await page.goto("/");
  await expect(figure(page, "$100.00")).toBeVisible();
  await expect(owed(page).getByText("None overdue")).toBeVisible();
});

test("the Money section's figures, timeline and chart match the bills, and each figure opens the table it names", async ({
  page,
  request,
}) => {
  const lumen = await addOrganization(request, "Lumen Stack");
  const signal = await addOrganization(request, "Signal Yard");
  const bills = [
    { number: "OVERDUE", bill_date: isoDay(-40), due_date: isoDay(-10), amount_cents: 20000, category: "travel" },
    { number: "TODAY", bill_date: isoDay(-5), due_date: isoDay(), amount_cents: 10000, tax_cents: 500 },
    { number: "IN-30", bill_date: isoDay(), due_date: isoDay(30), amount_cents: 30000, category: "office" },
    { number: "IN-31", bill_date: isoDay(), due_date: isoDay(31), amount_cents: 40000, category: "marketing" },
    { number: "PAID", bill_date: isoDay(), amount_cents: 50000, paid: true },
  ];
  for (const { number, ...values } of bills) {
    await addBill(request, number === "IN-30" ? signal.id : lumen.id, number, values);
  }

  await page.goto("/");
  // An overdue bill counts in what we owe and in Overdue, and one due in 31 days in what we owe alone.
  await expect(figure(page, "$1,005.00")).toBeVisible();
  await expect(owed(page).getByText("4 unpaid bills")).toBeVisible();
  await expect(figure(page, "$200.00 overdue on 1 bill")).toBeVisible();
  await expect(figure(page, "$405.00 on 2 bills")).toBeVisible();

  const timeline = owed(page);
  await expect(timeline.getByRole("link", { name: /, bill .+, due / })).toHaveCount(2);
  const dueToday = timeline.getByRole("link", { name: `Lumen Stack, bill TODAY, $105.00, due ${shown()}` });
  const dueLast = timeline.getByRole("link", { name: `Signal Yard, bill IN-30, $300.00, due ${shown(30)}` });
  const [first, last] = [(await dueToday.boundingBox())!, (await dueLast.boundingBox())!];
  // Today's column is at the left, the thirtieth day's at the right, and $300 stands taller than $105.
  expect(first.x).toBeLessThan(last.x);
  expect(last.height).toBeGreaterThan(first.height * 2);
  await dueToday.hover();
  await expect(dueToday.locator("[data-tooltip]")).toBeVisible();
  await expect(dueToday.locator("[data-tooltip]")).toContainText("$105.00");

  // The spending chart counts every bill, paid or not, in the month of its bill date.
  const summary = await (await request.get("/api/bills/summary")).json();
  const spending = money(page).getByRole("region", { name: "Spending by category" });
  const price = (cents: number) => `$${(cents / 100).toLocaleString("en-US", { minimumFractionDigits: 2 })}`;
  const thisMonth = summary.months[11];
  await expect(spending.getByRole("img")).toHaveAccessibleName(
    `Spending by category for the last 12 months, with ${price(thisMonth.total_cents)} so far this month`,
  );
  await expect(spending.getByTestId("this-month")).toContainText(price(thisMonth.total_cents));
  await expect(spending.locator("svg text", { hasText: "so far" })).toBeVisible();
  const totals = await spending.getByRole("table").locator("tbody tr td:last-child").allTextContents();
  expect(totals).toEqual(summary.months.map((month: { total_cents: number }) => price(month.total_cents)));
  expect(summary.months.reduce((sum: number, month: { total_cents: number }) => sum + month.total_cents, 0)).toBe(
    150500,
  );
  await expect(spending.getByRole("list", { name: "Categories" }).getByRole("listitem")).toHaveText([
    "Software",
    "Contractors",
    "Travel",
    "Office",
    "Marketing",
    "Other",
  ]);

  // The two charts sit side by side, so the figures on their money axes are set alike: a chart axis's 400.
  const axisFigure = /^\$[\d.]+k?$/;
  for (const tick of [
    timeline.getByTestId("money-axis").getByText(axisFigure).first(),
    spending.locator("svg text", { hasText: axisFigure }).first(),
  ]) {
    await expect(tick).toHaveCSS("font-weight", "400");
  }

  await figure(page, "$1,005.00").click();
  await expect(page).toHaveURL("/bills?status=unpaid");
  await expect(numbers(page)).toHaveText(["OVERDUE", "TODAY", "IN-30", "IN-31"]);
  await page.goBack();
  await figure(page, "$405.00 on 2 bills").click();
  await expect(page).toHaveURL("/bills?status=unpaid");
  await page.goBack();
  await dueLast.click();
  await expect(heading(page, "Bill IN-30")).toBeVisible();
});

test("an organization's Bills panel lists its bills and adds one, and the organization can't be deleted until they're gone", async ({
  page,
  request,
}) => {
  const lumen = await addOrganization(request, "Lumen Stack");
  const paid = await addBill(request, lumen.id, "LS-1", { bill_date: isoDay(-60), paid: true });
  const due = await addBill(request, lumen.id, "LS-2", { amount_cents: 125000, tax_cents: 11094 });

  await page.goto(`/organizations/${lumen.id}`);
  const panel = page.getByRole("region", { name: "Bills" });
  await expect(panel.getByRole("listitem")).toHaveText([
    new RegExp(`^LS-2Due ${shown(30)}.*\\$1,360\\.94Unpaid$`),
    /^LS-1.*\$100\.00Paid$/,
  ]);

  await panel.getByRole("button", { name: "Add bill" }).click();
  await expect(dialog(page).getByRole("combobox", { name: "Supplier" })).toContainText("Lumen Stack");
  await dialog(page).getByLabel("Bill number").fill("LS-3");
  await dialog(page).getByLabel("Amount").fill("49.50");
  await dialog(page).getByLabel("Category").selectOption("Software");
  await dialog(page).getByRole("button", { name: "Save bill" }).click();
  await expect(panel.getByRole("listitem")).toHaveCount(3);
  await panel.getByRole("link", { name: "LS-3" }).click();
  await expect(heading(page, "Bill LS-3")).toBeVisible();
  await details(page).getByRole("link", { name: "Lumen Stack" }).click();
  await expect(heading(page, "Lumen Stack")).toBeVisible();

  // A bill holds its supplier, so the dialog offers only Close, and the API refuses too.
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  const refusing = page.getByRole("alertdialog", { name: "Lumen Stack can't be deleted" });
  await expect(refusing).toContainText("This organization has 3 bills, so it can't be deleted.");
  await expect(refusing.getByRole("button")).toHaveText(["Close"]);
  await refusing.getByRole("button", { name: "Close" }).click();
  const refused = await request.delete(`/api/organizations/${lumen.id}`);
  expect([refused.status(), await refused.json()]).toEqual([
    409,
    { detail: "This organization has 3 bills, so it can't be deleted." },
  ]);

  const all: { id: number }[] = await (await request.get(`/api/bills?organization_id=${lumen.id}`)).json();
  expect(all.map((bill) => bill.id).sort()).toEqual(expect.arrayContaining([paid.id, due.id]));
  for (const bill of all) expect((await request.delete(`/api/bills/${bill.id}`)).status()).toBe(204);

  await page.reload();
  await expect(panel.getByText("No bills yet.")).toBeVisible();
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await page
    .getByRole("alertdialog", { name: "Delete Lumen Stack?" })
    .getByRole("button", { name: "Delete organization" })
    .click();
  await expect(page.getByText("Organization deleted.")).toBeVisible();
  await expect(heading(page, "Organizations")).toBeVisible();
});

test("the panel shows 10 bills, and See all opens the table showing that supplier's bills alone", async ({
  page,
  request,
}) => {
  const lumen = await addOrganization(request, "Lumen Stack");
  const signal = await addOrganization(request, "Signal Yard");
  for (let number = 1; number <= 12; number += 1) {
    await addBill(request, lumen.id, `LS-${String(number).padStart(2, "0")}`, { due_date: isoDay(number) });
  }
  await addBill(request, signal.id, "SY-01");

  await page.goto(`/organizations/${lumen.id}`);
  const panel = page.getByRole("region", { name: "Bills" });
  await expect(panel.getByRole("listitem")).toHaveCount(10);
  await panel.getByRole("link", { name: "See all 12 bills" }).click();

  await expect(page).toHaveURL(`/bills?supplier=${lumen.id}`);
  await expect(page.getByText("Bills from Lumen Stack")).toBeVisible();
  await expect(page.locator("tbody tr")).toHaveCount(12);
  await expect(filter(page, "All")).toHaveText("All12");
  await page.getByRole("button", { name: "Show every supplier" }).click();
  await expect(page.locator("tbody tr")).toHaveCount(13);
  await expect(page).toHaveURL("/bills");
});

test("the table keeps its filter, search and sort after opening a bill, and a supplier added from the form's picker is chosen", async ({
  page,
  request,
}) => {
  const lumen = await addOrganization(request, "Lumen Stack");
  for (const [number, cents, paid] of [
    ["LS-1", 30000, false],
    ["LS-2", 10000, false],
    ["LS-3", 20000, false],
    ["LS-4", 90000, true],
    ["OTHER-5", 50000, false],
  ] as const) {
    await addBill(request, lumen.id, number, { amount_cents: cents, paid });
  }

  await page.goto("/bills");
  await filter(page, "Unpaid").click();
  await page.getByRole("searchbox", { name: "Search bills" }).fill("ls-");
  await page.getByRole("button", { name: "Total" }).click();
  await page.getByRole("button", { name: "Total" }).click();
  await expect(numbers(page)).toHaveText(["LS-1", "LS-3", "LS-2"]);
  const view = page.url();
  expect(new URL(view).search).toBe("?status=unpaid&q=ls-&sort=total&dir=desc");

  await row(page, "LS-3").getByRole("link").click();
  await expect(heading(page, "Bill LS-3")).toBeVisible();
  await page.goBack();

  await expect(page).toHaveURL(view);
  await expect(numbers(page)).toHaveText(["LS-1", "LS-3", "LS-2"]);
  await expect(page.getByRole("searchbox", { name: "Search bills" })).toHaveValue("ls-");
  await expect(filter(page, "Unpaid")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("columnheader", { name: "Total" })).toHaveAttribute("aria-sort", "descending");

  // Nothing matches in the picker, so it offers to add the supplier, then chooses it.
  await page.getByRole("button", { name: "Add bill" }).click();
  await page.getByRole("combobox", { name: "Supplier", exact: true }).click();
  await dialog(page).getByPlaceholder("Search suppliers").fill("Tern & Co Design");
  await page.getByRole("option", { name: 'Add "Tern & Co Design"' }).click();
  const adding = page.getByRole("dialog", { name: "Add organization" });
  await expect(adding.getByLabel("Name")).toHaveValue("Tern & Co Design");
  await adding.getByRole("button", { name: "Save organization" }).click();
  await expect(adding).toHaveCount(0);

  const form = page.getByRole("dialog", { name: "Add bill" });
  await expect(form.getByRole("combobox", { name: "Supplier" })).toContainText("Tern & Co Design");
  await form.getByLabel("Bill number").fill("LS-9");
  await form.getByLabel("Amount").fill("3,200");
  await form.getByLabel("Category").selectOption("Contractors");
  await form.getByRole("button", { name: "Save bill" }).click();
  await expect(form).toHaveCount(0);
  await expect(page.locator("tbody tr").filter({ hasText: "Tern & Co Design" })).toContainText("$3,200.00");
  await expect(numbers(page)).toHaveText(["LS-9", "LS-1", "LS-3", "LS-2"]);
});

test("a bill's page says who added it and who last changed it", async ({ page, request, requestAs }) => {
  const lumen = await addOrganization(request, "Lumen Stack");
  const bill = await addBill(request, lumen.id, "LS-20418");
  await page.goto(`/bills/${bill.id}`);
  const title = heading(page, `Bill ${bill.number}`);
  await expect(title).toHaveCSS("font-family", /^"?Instrument Sans/);
  await expect(title.getByText(bill.number, { exact: true })).toHaveCSS("font-family", /^"?JetBrains Mono/);
  await expect(details(page)).toContainText(`Added by Alex Rivera on ${shown()}`);
  await expect(details(page)).not.toContainText("Last changed");

  // Marking a bill paid counts as a change, by whoever marked it.
  const dana = await requestAs("Dana Whitfield");
  expect((await dana.post(`/api/bills/${bill.id}/mark-paid`, { data: {} })).ok()).toBe(true);
  await page.reload();
  await expect(details(page)).toContainText(`Added by Alex Rivera on ${shown()}`);
  await expect(details(page)).toContainText(`Last changed by Dana Whitfield on ${shown()}`);
  await expect(pageHeader(page).getByText("Paid", { exact: true })).toBeVisible();
});
