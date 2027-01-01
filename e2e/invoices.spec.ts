import { readFileSync } from "node:fs";

import type { APIRequestContext, Locator, Page, Response } from "@playwright/test";

import { expect, test } from "./fixtures";
import { addInvoice, addLinkedDeal, addProduct, isoDay, resetToSampleData, type Invoice } from "./helpers";

// Invoices from a draft to paid (IN1 to IN37). Each test starts from the sample data, which has the
// company's name an invoice needs to be issued, and adds the deals and invoices it changes.

test.beforeEach(resetToSampleData);

const STATUS_NAMES = ["Draft", "Issued", "Part paid", "Overdue", "Paid", "Void"];
const STATUSES = ["draft", "issued", "part_paid", "overdue", "paid", "void"];

function heading(page: Page, name: string | RegExp) {
  return page.getByRole("heading", { level: 1, name });
}

/** The page title with its status chip and its buttons. */
function pageHeader(page: Page) {
  return page.getByRole("main").getByRole("heading", { level: 1 }).locator("xpath=..");
}

function panel(page: Page, name: string) {
  return page.getByRole("region", { name, exact: true });
}

function line(page: Page, place: number) {
  return page.getByRole("group", { name: `Line ${place}`, exact: true });
}

function statusFilter(page: Page) {
  return page.getByRole("group", { name: "Filter by status" });
}

function price(cents: number) {
  return (cents / 100).toLocaleString("en-US", { style: "currency", currency: "USD" });
}

/** The reply to a save the page sends to one of the invoices' routes. */
function reply(page: Page, method: string, route: RegExp) {
  return page.waitForResponse(
    (response: Response) => response.request().method() === method && route.test(new URL(response.url()).pathname),
  );
}

async function addLine(page: Page, product: string) {
  await page.getByRole("button", { name: "Add line" }).click();
  await page.getByPlaceholder("Search products").fill(product);
  await page.getByRole("option", { name: product }).click();
}

/** Every invoice, read with the test's own token, since the page keeps its token to itself. */
async function allInvoices(request: APIRequestContext): Promise<Invoice[]> {
  const reply = await request.get("/api/invoices");
  expect(reply.ok()).toBe(true);
  return reply.json();
}

async function openInvoice(page: Page, invoice: Invoice) {
  await page.goto(`/invoices/${invoice.id}`);
  await expect(heading(page, invoice.number ?? "Draft invoice")).toBeVisible();
}

/** Records a payment through the dialog, which opens with the whole balance as its amount. */
async function recordPayment(page: Page, amount?: string) {
  await panel(page, "Payments").getByRole("button", { name: "Record payment" }).click();
  const dialog = page.getByRole("dialog");
  if (amount) await dialog.getByLabel("Amount").fill(amount);
  const saved = reply(page, "POST", /^\/api\/invoices\/\d+\/payments$/);
  await dialog.getByRole("button", { name: "Record payment" }).click();
  expect((await saved).ok()).toBe(true);
  await expect(page.getByText("Payment recorded.").last()).toBeVisible();
  await expect(dialog).toHaveCount(0);
}

test("an invoice with three lines adds up, in the form, on the preview and in the table", async ({ page, request }) => {
  const { deal } = await addLinkedDeal(request, "Three lines", { stage: "won", close_date: isoDay(0) });
  await addProduct(request, "Roof survey", { unit_price_cents: 125050 });
  await addProduct(request, "Fitting day", { unit_price_cents: 89999 });
  await addProduct(request, "Care plan", { unit_price_cents: 4995 });

  await page.goto(`/deals/${deal.id}`);
  await panel(page, "Invoices").getByRole("link", { name: "New invoice" }).click();
  await expect(heading(page, "Draft invoice")).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Deal", exact: true })).toContainText("Three lines");
  await expect(page.getByLabel("Bill to")).toHaveValue("Three lines Ltd\nThree lines Contact");

  for (const product of ["Roof survey", "Fitting day", "Care plan"]) await addLine(page, product);
  await line(page, 2).getByLabel("Quantity").fill("3");
  await line(page, 3).getByLabel("Unit price").fill("75.30");

  // 1,250.50 + 3 x 899.99 + 75.30, and the sample company's 8.875% on top.
  await expect(line(page, 1).getByLabel("Amount")).toHaveText("$1,250.50");
  await expect(line(page, 2).getByLabel("Amount")).toHaveText("$2,699.97");
  await expect(line(page, 3).getByLabel("Amount")).toHaveText("$75.30");
  const sums = panel(page, "Sums");
  await expect(sums).toContainText("Subtotal$4,025.77");
  await expect(sums).toContainText("Sales tax (8.875%)$357.29");
  await expect(sums).toContainText("Total$4,383.06");

  const paper = page.getByLabel("Draft invoice, page 1 of 1");
  for (const figure of ["$2,699.97", "$4,025.77", "$357.29", "$4,383.06"]) await expect(paper).toContainText(figure);

  const saved = reply(page, "POST", /^\/api\/invoices$/);
  await page.getByRole("button", { name: "Save draft" }).click();
  expect((await saved).ok()).toBe(true);
  await expect(page.getByText("Draft saved.")).toBeVisible();
  await expect(page).toHaveURL(/\/invoices\/\d+$/);

  await page.getByRole("navigation", { name: "Sections" }).getByRole("link", { name: "Invoices" }).click();
  const row = page.getByRole("row", { name: /Three lines/ });
  await expect(row).toContainText("Draft");
  await expect(row).toContainText("$4,383.06");
});

test("Add line shows a long product's whole name", async ({ page, request }) => {
  const longest = "Group-wide license with on-site training and a named support engineer, per site per year";
  await addProduct(request, longest, { unit_price_cents: 1_250_000 });
  const { invoice } = await addInvoice(request, "Long names");
  await openInvoice(page, invoice);

  await page.getByRole("button", { name: "Add line" }).click();
  await page.getByPlaceholder("Search products").fill("named support");
  const option = page.getByRole("option", { name: new RegExp(`^${longest}`) });
  const name = option.getByText(longest);
  await expect(name).toBeVisible();
  // None of it is cut off: what it holds is no wider than the room it has, and its price is still beside it.
  expect(await name.evaluate((element) => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(0);
  await expect(option.getByText("$12,500.00")).toBeInViewport({ ratio: 1 });
});

test("an issued invoice has no form, and can't be changed or deleted", async ({ page, request }) => {
  const { invoice } = await addInvoice(request, "Issued for good");
  await openInvoice(page, invoice);

  await page.getByRole("button", { name: "Issue invoice" }).click();
  const asking = page.getByRole("alertdialog");
  await expect(asking).toContainText("Issue this invoice?");
  await expect(asking).toContainText("It gets the next invoice number and can't be changed after.");
  const issued = reply(page, "POST", /^\/api\/invoices\/\d+\/issue$/);
  await asking.getByRole("button", { name: "Issue invoice" }).click();
  const { number } = await (await issued).json();

  // The sample data issued 30, so this one takes the next number.
  expect(number).toBe("INV-0031");
  await expect(heading(page, number)).toBeVisible();
  await expect(heading(page, number).getByText(number)).toHaveCSS("font-family", /^"?JetBrains Mono/);
  await expect(pageHeader(page)).toContainText("Issued");
  await expect(page.getByLabel(`Invoice ${number}, page 1 of 1`)).toContainText(number);
  await expect(page.getByLabel("Bill to")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Save draft" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Add line" })).toHaveCount(0);

  const change = await request.patch(`/api/invoices/${invoice.id}`, { data: { bill_to: "Somebody else" } });
  expect(change.status()).toBe(409);
  const removal = await request.delete(`/api/invoices/${invoice.id}`);
  expect(removal.status()).toBe(409);
  const after = await (await request.get(`/api/invoices/${invoice.id}`)).json();
  expect([after.number, after.bill_to]).toEqual([number, "Issued for good Ltd\nAccounts payable"]);
});

test("Issue shows a teammate's newer save in place of issuing what nobody here has seen", async ({
  page,
  request,
  requestAs,
}) => {
  const { invoice } = await addInvoice(request, "Changed meanwhile");
  await openInvoice(page, invoice);
  await expect(line(page, 1).getByLabel("Amount")).toHaveText("$1,000.00");

  // Dana saves a different price from her own computer, while this page stays as it was.
  const dana = await requestAs("Dana Whitfield");
  const { lines } = await (await dana.get(`/api/invoices/${invoice.id}`)).json();
  const theirs = await dana.patch(`/api/invoices/${invoice.id}`, {
    data: { bill_to: "Changed meanwhile Ltd\nAttn: Dana", lines: [{ ...lines[0], unit_price_cents: 500000 }] },
  });
  expect(theirs.ok()).toBe(true);

  await page.getByRole("button", { name: "Issue invoice" }).click();
  await expect(page.getByText("This draft has changed since you opened it. Check it, then issue it.")).toBeVisible();
  await expect(page.getByLabel("Bill to")).toHaveValue("Changed meanwhile Ltd\nAttn: Dana");
  await expect(line(page, 1).getByLabel("Amount")).toHaveText("$5,000.00");
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  expect((await (await request.get(`/api/invoices/${invoice.id}`)).json()).status).toBe("draft");

  // Now that it's on screen, Issue asks as usual.
  await page.getByRole("button", { name: "Issue invoice" }).click();
  await expect(page.getByRole("alertdialog")).toContainText("Issue this invoice?");
});

test("payments bring the balance down to nothing, and one can be deleted", async ({ page, request }) => {
  // $1,000.00 and 8.875% tax.
  const { invoice } = await addInvoice(request, "Paid in parts", { issued: true });
  await openInvoice(page, invoice);
  const balance = panel(page, "Balance");
  const paid = balance.getByRole("progressbar", { name: "Paid" });
  await expect(balance).toContainText("$1,088.75 still owed");
  await expect(paid).toHaveAttribute("aria-valuenow", "0");

  await recordPayment(page, "400");
  await expect(balance).toContainText("$688.75 still owed");
  await expect(balance).toContainText("$400.00 paid of $1,088.75");
  await expect(paid).toHaveAttribute("aria-valuenow", "36");
  await expect(pageHeader(page)).toContainText("Part paid");

  // More than is owed is refused beside the amount, and nothing is sent.
  await panel(page, "Payments").getByRole("button", { name: "Record payment" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByLabel("Amount")).toHaveValue("688.75");
  await dialog.getByLabel("Amount").fill("688.76");
  await dialog.getByRole("button", { name: "Record payment" }).click();
  await expect(dialog.getByText("That's more than the $688.75 still owed")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(balance).toContainText("$688.75 still owed");

  await recordPayment(page);
  await expect(balance).toContainText("Paid in full");
  await expect(paid).toHaveAttribute("aria-valuenow", "100");
  await expect(pageHeader(page)).toContainText("Paid");
  await expect(panel(page, "Payments").getByRole("button", { name: "Record payment" })).toHaveCount(0);
  await expect(panel(page, "Payments").getByRole("listitem")).toHaveCount(2);

  await panel(page, "Payments").getByRole("button", { name: "Delete payment of $688.75" }).click();
  const asking = page.getByRole("alertdialog");
  await expect(asking).toContainText("Delete this payment of $688.75?");
  await expect(asking).toContainText("The balance goes back up to $688.75.");
  const deleted = reply(page, "DELETE", /^\/api\/invoices\/\d+\/payments\/\d+$/);
  await asking.getByRole("button", { name: "Delete payment" }).click();
  expect((await deleted).ok()).toBe(true);
  await expect(balance).toContainText("$688.75 still owed");
  await expect(pageHeader(page)).toContainText("Part paid");
  await expect(panel(page, "Payments").getByRole("listitem")).toHaveCount(1);
});

test("an overdue invoice shows as overdue on its page, in the table and on the dashboard", async ({
  page,
  request,
}) => {
  const overdue = (await allInvoices(request)).filter((invoice) => invoice.status === "overdue");
  expect(overdue.length).toBeGreaterThanOrEqual(5);
  const [first] = overdue;

  await openInvoice(page, first);
  await expect(pageHeader(page)).toContainText("Overdue");
  await expect(panel(page, "Balance")).toContainText(/\d+ days? overdue/);
  await expect(page.getByLabel(`Invoice ${first.number}, page 1 of 1`)).toContainText("OVERDUE");

  await page.goto("/invoices");
  await statusFilter(page).getByRole("button", { name: "Overdue" }).click();
  await expect(page).toHaveURL(/\/invoices\?status=overdue$/);
  await expect(page.locator("tbody tr")).toHaveCount(overdue.length);
  await expect(page.getByRole("row", { name: new RegExp(first.number!) })).toContainText("Overdue");

  await page.goto("/");
  const owed = overdue.reduce((sum, invoice) => sum + invoice.balance_cents!, 0);
  const late = panel(page, "Customers owe us").getByRole("link", {
    name: `${price(owed)} overdue on ${overdue.length} invoices`,
  });
  await late.click();
  await expect(page).toHaveURL(/\/invoices\?status=overdue$/);
  await expect(statusFilter(page).getByRole("button", { name: "Overdue" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("tbody tr")).toHaveCount(overdue.length);
});

test("voiding an invoice keeps its number, and the table shows it with no balance", async ({ page, request }) => {
  const { invoice } = await addInvoice(request, "Made by mistake", { issued: true });
  await openInvoice(page, invoice);

  await page.getByRole("button", { name: "Void invoice" }).click();
  const asking = page.getByRole("alertdialog");
  await expect(asking).toContainText(`Void ${invoice.number}?`);
  await expect(asking).toContainText("It keeps its number and owes nothing. This can't be undone.");
  const voided = reply(page, "POST", /^\/api\/invoices\/\d+\/void$/);
  await asking.getByRole("button", { name: "Void invoice" }).click();
  expect((await voided).ok()).toBe(true);

  await expect(heading(page, invoice.number!)).toBeVisible();
  await expect(pageHeader(page)).toContainText("Void");
  await expect(panel(page, "Balance")).toContainText("Void. It owes nothing.");
  await expect(page.getByRole("button", { name: "Void invoice" })).toHaveCount(0);
  await expect(panel(page, "Payments").getByRole("button", { name: "Record payment" })).toHaveCount(0);
  await expect(page.getByLabel(`Invoice ${invoice.number}, page 1 of 1`)).toContainText("VOID");

  await page.goto(`/invoices?q=${invoice.number}`);
  const cells = page.getByRole("row", { name: new RegExp(invoice.number!) }).getByRole("cell");
  await expect(cells.nth(3)).toHaveText("Void");
  await expect(cells.nth(6)).toHaveText("$1,088.75");
  await expect(cells.nth(7)).toHaveText("");
});

test("an issued invoice's PDF downloads, named after its number", async ({ page, request }) => {
  const { invoice } = await addInvoice(request, "On paper", { issued: true });
  await openInvoice(page, invoice);

  const downloading = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download PDF" }).click();
  const download = await downloading;

  expect(download.suggestedFilename()).toBe(`${invoice.number}.pdf`);
  const file = readFileSync(await download.path());
  expect(file.subarray(0, 5).toString("latin1")).toBe("%PDF-");
  expect(file.length).toBeGreaterThan(10_000); // Its fonts alone are more than this.
});

/** The filter's counts, by status, as the page shows them. */
async function shownCounts(filter: Locator) {
  const counts: Record<string, number> = {};
  for (const name of ["All", ...STATUS_NAMES]) {
    const text = await filter.getByRole("button", { name: new RegExp(`^${name}\\s*\\d+$`) }).textContent();
    counts[name] = Number(text!.replace(name, ""));
  }
  return counts;
}

test("the sample invoices fill the Invoices table, the panels and the Money section", async ({ page, request }) => {
  const invoices = await allInvoices(request);
  const count = (status: string) => invoices.filter((invoice) => invoice.status === status).length;

  await page.goto("/invoices");
  await expect(page.locator("tbody tr").first()).toBeVisible();
  const counts = await shownCounts(statusFilter(page));
  expect(counts).toEqual({
    All: invoices.length,
    ...Object.fromEntries(STATUS_NAMES.map((name, index) => [name, count(STATUSES[index])])),
  });
  expect(counts.All).toBeGreaterThanOrEqual(33);
  for (const name of STATUS_NAMES) expect(counts[name], name).toBeGreaterThan(0);
  expect(counts.Paid).toBeGreaterThan(counts.All / 2); // Most of them are paid.

  // A won deal's page and its organization's list its invoices.
  const owing = invoices.find((invoice) => invoice.status === "part_paid" && invoice.organization)!;
  await page.goto(`/deals/${owing.deal.id}`);
  const onDeal = panel(page, "Invoices");
  await expect(onDeal.getByRole("link", { name: owing.number! })).toHaveAttribute("href", `/invoices/${owing.id}`);
  await expect(onDeal.getByRole("link", { name: "New invoice" })).toBeVisible();
  await expect(onDeal).toContainText(`${price(owing.balance_cents!)} owed`);

  const theirs = invoices.filter((invoice) => invoice.organization?.id === owing.organization!.id);
  const owedInAll = theirs.reduce((sum, invoice) => sum + (invoice.balance_cents ?? 0), 0);
  await page.goto(`/organizations/${owing.organization!.id}`);
  const onOrganization = panel(page, "Invoices");
  await expect(onOrganization.getByRole("link", { name: owing.number! })).toBeVisible();
  await expect(onOrganization.getByTestId("owed-in-all")).toHaveText(`${price(owedInAll)} owed`);
  await expect(onOrganization.getByRole("link", { name: "New invoice" })).toHaveCount(0);

  // The Money section: what's owed, the five columns and 12 months of payments.
  await page.goto("/");
  const owed = invoices.reduce((sum, invoice) => sum + (invoice.balance_cents ?? 0), 0);
  const owes = panel(page, "Customers owe us");
  await expect(owes.getByRole("link", { name: price(owed), exact: true })).toHaveAttribute("href", "/invoices");
  const columns = owes.getByTestId(/^late-/);
  await expect(columns).toHaveCount(5);
  for (const [at, name] of [
    "Not yet due",
    "1 to 30 days",
    "31 to 60 days",
    "61 to 90 days",
    "Over 90 days",
  ].entries()) {
    await expect(columns.nth(at)).toContainText(name);
    await expect(columns.nth(at)).not.toContainText("$0.00"); // Every column has money in it.
  }
  const received = panel(page, "Payments received");
  await expect(received.getByRole("img")).toBeVisible();
  await expect(received.locator(".recharts-bar-rectangle path")).toHaveCount(12);
  const months = received.locator("table tbody tr");
  await expect(months).toHaveCount(12);
  for (const month of await months.all()) await expect(month).not.toContainText("$0.00");
  await expect(months.last()).toContainText("so far");
});

test("a long amount under one of the Money section's columns keeps clear of the next, at 1280 by 720", async ({
  page,
  request,
}) => {
  // One large invoice that isn't due yet, so the four late columns are as short as they get.
  const product = await addProduct(request, "Fleet rollout", { unit_price_cents: 250_000_000 });
  const line = { product_id: product.id, description: product.name, quantity: 2, unit_price_cents: 250_000_000 };
  await addInvoice(request, "Fleet", { issued: true, lines: [line] });
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto("/");
  const owes = panel(page, "Customers owe us");
  const columns = owes.getByTestId(/^late-/);
  await expect(columns).toHaveCount(5);
  await expect(columns.first()).toContainText("$5,");

  // Where each column's words start and end, left to right, and then the panel's own right edge.
  const words = await columns.evaluateAll((found) =>
    found.map((column) => {
      const range = document.createRange();
      range.selectNodeContents(column);
      const spans = [...column.querySelectorAll("span")].map((span) => {
        range.selectNodeContents(span);
        return range.getBoundingClientRect();
      });
      return { left: Math.min(...spans.map((box) => box.left)), right: Math.max(...spans.map((box) => box.right)) };
    }),
  );
  const edge = (await owes.boundingBox())!;
  const nextLeft = [...words.slice(1).map((next) => next.left), edge.x + edge.width];
  for (const [at, { right }] of words.entries()) {
    expect(nextLeft[at] - right, `column ${at + 1}`).toBeGreaterThanOrEqual(9);
  }

  // An amount that's a sliver of the largest still shows.
  for (const bar of await owes.getByTestId("amount-bar").all()) {
    expect((await bar.boundingBox())!.height).toBeGreaterThanOrEqual(6);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
});

test("the three questions about billing are answered within two clicks of the dashboard", async ({ page, request }) => {
  const invoices = await allInvoices(request);
  const count = (status: string) => invoices.filter((invoice) => invoice.status === status).length;
  const owed = invoices.reduce((sum, invoice) => sum + (invoice.balance_cents ?? 0), 0);

  // What customers owe: on the dashboard itself.
  await page.goto("/");
  await expect(panel(page, "Customers owe us").getByRole("link", { name: price(owed), exact: true })).toBeVisible();

  // Which invoices are overdue: one click.
  await panel(page, "Customers owe us")
    .getByRole("link", { name: /overdue on \d+ invoices/ })
    .click();
  await expect(page.locator("tbody tr")).toHaveCount(count("overdue"));
  for (const row of await page.locator("tbody tr").all()) await expect(row).toContainText("Overdue");

  // Who has paid: the Invoices section, then Paid.
  await page.goto("/");
  await page.getByRole("navigation", { name: "Sections" }).getByRole("link", { name: "Invoices" }).click();
  await statusFilter(page).getByRole("button", { name: /^Paid/ }).click();
  await expect(page).toHaveURL(/\/invoices\?status=paid$/);
  await expect(page.locator("tbody tr")).toHaveCount(count("paid"));
  for (const row of await page.locator("tbody tr").all()) {
    await expect(row.getByRole("cell").nth(3)).toHaveText("Paid");
    await expect(row.getByRole("cell").nth(7)).toHaveText("$0.00");
  }
});

test("a deal with invoices can't be deleted until its drafts are", async ({ page, request }) => {
  const { deal, invoice } = await addInvoice(request, "Held by invoices");
  const { lines } = await (await request.get(`/api/invoices/${invoice.id}`)).json();
  const second = await request.post("/api/invoices", {
    data: { deal_id: deal.id, bill_to: "Held by invoices Ltd", lines },
  });
  expect(second.status()).toBe(201);

  await page.goto(`/deals/${deal.id}`);
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  const asking = page.getByRole("alertdialog");
  await expect(asking).toContainText("Held by invoices can't be deleted");
  await expect(asking).toContainText("This deal has 2 invoices, so it can't be deleted.");
  await expect(asking.getByRole("button")).toHaveText(["Close"]);
  await asking.getByRole("button", { name: "Close" }).click();
  await expect(heading(page, "Held by invoices")).toBeVisible();

  // Deleting its drafts frees it.
  for (const id of [invoice.id, (await second.json()).id]) {
    expect((await request.delete(`/api/invoices/${id}`)).status()).toBe(204);
  }
  await page.reload();
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(asking).toContainText("Delete Held by invoices?");
  await expect(asking.getByRole("button", { name: "Delete deal" })).toBeEnabled();
});
