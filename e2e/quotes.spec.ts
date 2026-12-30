import { readFileSync } from "node:fs";

import type { APIRequestContext, Locator, Page, Response } from "@playwright/test";

import { expect, test } from "./fixtures";
import { API, SIGNED_IN, addLinkedDeal, addProduct, resetToSampleData } from "./helpers";

// Quotes (QT1 to QT33), on the sample data, which has 40 of them, so the first one a test
// adds is QT-0041. Each test adds a deal of its own to quote on.

test.beforeEach(resetToSampleData);

const JSON_HEADERS = { "content-type": "application/json" };
const SAMPLE_QUOTES = 40;

function numbered(count: number) {
  return `QT-${String(SAMPLE_QUOTES + count).padStart(4, "0")}`;
}

type Quote = { id: number; number: string; status: string };
type NewLine = { product: string; quantity: number; unit_price_cents: number };

async function productId(request: APIRequestContext, name: string): Promise<number> {
  const products: { id: number; name: string }[] = await (await request.get(`${API}/products`)).json();
  return products.find((product) => product.name === name)!.id;
}

// The spec's own quote: $23,988.00 before tax, and 8.875% of it is $2,128.935, a half cent.
const THREE_LINES: NewLine[] = [
  { product: "Standard license, per user per year", quantity: 40, unit_price_cents: 48000 },
  { product: "Annual support plan", quantity: 1, unit_price_cents: 360000 },
  { product: "Extra user seat, per month", quantity: 24, unit_price_cents: 4950 },
];

async function addQuote(request: APIRequestContext, dealId: number, lines: NewLine[] = THREE_LINES): Promise<Quote> {
  const sent = [];
  for (const { product, ...typed } of lines) {
    sent.push({ product_id: await productId(request, product), description: null, ...typed });
  }
  const reply = await request.post(`${API}/quotes`, { data: { deal_id: dealId, lines: sent } });
  if (!reply.ok()) throw new Error(`Adding a quote failed: ${reply.status()} ${await reply.text()}`);
  return reply.json();
}

async function addSentQuote(request: APIRequestContext, dealId: number, lines?: NewLine[]): Promise<Quote> {
  const draft = await addQuote(request, dealId, lines);
  const reply = await request.post(`${API}/quotes/${draft.id}/send`, { headers: JSON_HEADERS });
  if (!reply.ok()) throw new Error(`Sending ${draft.number} failed: ${reply.status()} ${await reply.text()}`);
  return reply.json();
}

/** The reply to a write to the quotes' routes, so a test goes on only once it's saved. */
function saved(page: Page, method: "POST" | "PATCH", path: RegExp): Promise<Response> {
  return page.waitForResponse(
    (response) => response.request().method() === method && path.test(new URL(response.url()).pathname),
  );
}

function heading(page: Page, name: string) {
  return page.getByRole("heading", { level: 1, name });
}

/** The page title with its chip and its buttons. */
function pageHeader(page: Page) {
  return page.getByRole("main").getByRole("heading", { level: 1 }).locator("xpath=..");
}

function sheet(page: Page) {
  return page.getByRole("region", { name: "Quote document" });
}

function line(page: Page, place: number, name: string) {
  return page.getByRole("group", { name: `Line ${place}: ${name}` });
}

function quotesPanel(page: Page) {
  return page.getByRole("region", { name: "Quotes" });
}

async function addProductLine(page: Page, name: string) {
  await page.getByRole("button", { name: "Add product" }).click();
  await page.getByPlaceholder("Search products").fill(name);
  await page.getByRole("option", { name }).click();
}

async function expectSums(where: Locator, subtotal: string, tax: string, total: string) {
  await expect(where).toContainText(`Subtotal${subtotal}`);
  await expect(where).toContainText(`Sales tax (8.875%)${tax}`);
  await expect(where).toContainText(`Total${total}`);
}

test("a quote with three lines adds up, in the form, the preview and the Quotes table", async ({ page, request }) => {
  const { deal } = await addLinkedDeal(request, "Three lines", { stage: "proposal" });
  await page.goto(`/deals/${deal.id}`);
  await quotesPanel(page).getByRole("link", { name: "New quote" }).click();
  await expect(heading(page, "New quote")).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`/quotes/new\\?deal=${deal.id}$`));
  await expect(sheet(page)).toContainText("Three lines Ltd");

  await addProductLine(page, "Standard license, per user per year");
  await addProductLine(page, "Premium support plan");
  await addProductLine(page, "Extra user seat, per month");
  // A changed quantity on two lines, and a price changed by hand on the other.
  const licenses = line(page, 1, "Standard license, per user per year");
  const support = line(page, 2, "Premium support plan");
  const seats = line(page, 3, "Extra user seat, per month");
  await expect(support.getByLabel("Unit price")).toHaveValue("7800.00");
  await expect(seats.getByLabel("Description")).toHaveValue("For seasonal staff, billed monthly on top of a license.");
  await licenses.getByLabel("Quantity").fill("40");
  await support.getByLabel("Unit price").fill("3,600");
  await seats.getByLabel("Quantity").fill("24");

  await expect(licenses).toContainText("$19,200.00");
  await expect(support).toContainText("$3,600.00");
  await expect(seats).toContainText("$1,188.00");
  await expectSums(sheet(page), "$23,988.00", "$2,128.94", "$26,116.94");
  await expect(sheet(page).getByRole("row").nth(2)).toContainText("Premium support plan");
  await expect(sheet(page).getByRole("row").nth(2)).toContainText("$3,600.00");

  const added = saved(page, "POST", /^\/api\/quotes$/);
  await page.getByRole("button", { name: "Save quote" }).click();
  expect((await added).status()).toBe(201);
  await expect(heading(page, numbered(1))).toBeVisible();
  await expect(page.getByText("Quote saved.")).toBeVisible();
  await expectSums(sheet(page), "$23,988.00", "$2,128.94", "$26,116.94");

  await page.getByRole("navigation", { name: "Sections" }).getByRole("link", { name: "Quotes" }).click();
  const row = page.getByRole("row", { name: new RegExp(`^${numbered(1)}`) });
  await expect(row).toContainText("Three lines");
  await expect(row).toContainText("Draft");
  await expect(row).toContainText("$23,988.00");
  await expect(row).toContainText("$26,116.94");
});

test("a sent quote has no form, and the API refuses to change it", async ({ page, request }) => {
  const { deal } = await addLinkedDeal(request, "Sent once", { stage: "proposal" });
  const draft = await addQuote(request, deal.id);
  await page.goto(`/quotes/${draft.id}`);
  await expect(heading(page, draft.number)).toBeVisible();
  await expect(page.getByRole("form", { name: "Quote" })).toBeVisible();

  await page.getByRole("button", { name: "Mark as sent" }).click();
  const dialog = page.getByRole("alertdialog", { name: `Mark ${draft.number} as sent?` });
  await expect(dialog).toContainText("It can't be changed after this. To change it later, copy it to a new draft.");
  const sent = saved(page, "POST", /\/send$/);
  await dialog.getByRole("button", { name: "Mark as sent" }).click();
  expect((await sent).ok()).toBe(true);
  await expect(page.getByText("Quote sent.")).toBeVisible();

  await expect(pageHeader(page)).toContainText("Sent");
  await expect(page.getByRole("form", { name: "Quote" })).toHaveCount(0);
  await expect(page.getByRole("main").getByRole("textbox")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Save quote" })).toHaveCount(0);
  await expectSums(sheet(page), "$23,988.00", "$2,128.94", "$26,116.94");
  await expect(sheet(page)).not.toContainText("Draft");

  const refused = await request.patch(`${API}/quotes/${draft.id}`, { data: { lines: [] } });
  expect(refused.status()).toBe(409);
  expect(await refused.json()).toEqual({
    detail: `${draft.number} has been sent, so it can't be changed. Copy it to make a new draft.`,
  });
  await page.reload();
  await expectSums(sheet(page), "$23,988.00", "$2,128.94", "$26,116.94");
});

test("accepting a quote wins its deal at the quote's value, and the deal's other sent quote can only be declined", async ({
  page,
  request,
}) => {
  const { deal, contact } = await addLinkedDeal(request, "Accepted deal", { stage: "negotiation", value: 10000 });
  // $23,996.50 before tax, which is $23,997 to the nearest dollar.
  const halfDollar = [
    ...THREE_LINES.slice(0, 2),
    { product: "Extra user seat, per month", quantity: 1, unit_price_cents: 119650 },
  ];
  const chosen = await addSentQuote(request, deal.id, halfDollar);
  const other = await addSentQuote(request, deal.id);

  await page.goto(`/quotes/${chosen.id}`);
  await expect(sheet(page)).toContainText("Subtotal$23,996.50");
  await page.getByRole("button", { name: "Accept", exact: true }).click();
  const asking = page.getByRole("alertdialog", { name: `Accept ${chosen.number}?` });
  await expect(asking).toContainText("Accepted deal will move to Won with a value of $23,997. This can't be undone.");
  const accepted = saved(page, "POST", /\/accept$/);
  await asking.getByRole("button", { name: "Accept quote" }).click();
  expect((await accepted).ok()).toBe(true);
  await expect(
    page.getByText(
      "Quote accepted. Accepted deal is now Won at $23,997. Close date set to today. Accepted deal Contact is now a customer.",
    ),
  ).toBeVisible();
  await expect(pageHeader(page)).toContainText("Accepted");
  await expect(page.getByRole("button", { name: "Accept", exact: true })).toHaveCount(0);

  // The deal is Won at the quote's value, and its timeline says who moved it.
  await page.goto(`/deals/${deal.id}`);
  await expect(pageHeader(page)).toContainText("Won");
  await expect(page.getByRole("region", { name: "Details" })).toContainText("$23,997");
  const moved = page.getByTestId("timeline-entry").first();
  await expect(moved).toContainText("Moved from Negotiation to Won");
  await expect(moved).toContainText(`by ${SIGNED_IN.name}`);
  const customer = await (await request.get(`${API}/contacts/${contact.id}`)).json();
  expect(customer.status).toBe("customer");

  // The deal's other sent quote is still Sent. It can't be accepted, and says why, and can be declined.
  await page.goto(`/quotes/${other.id}`);
  await expect(pageHeader(page)).toContainText("Sent");
  await expect(page.getByText(`This deal already has an accepted quote, ${chosen.number}.`)).toBeVisible();
  await expect(page.getByRole("button", { name: "Accept", exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Decline", exact: true }).click();
  const declining = page.getByRole("alertdialog", { name: `Decline ${other.number}?` });
  await expect(declining).toContainText("This can't be undone.");
  const declined = saved(page, "POST", /\/decline$/);
  await declining.getByRole("button", { name: "Decline quote" }).click();
  expect((await declined).ok()).toBe(true);
  await expect(page.getByText("Quote declined.")).toBeVisible();
  await expect(pageHeader(page)).toContainText("Declined");
});

test("copying a quote opens a new draft with the same lines", async ({ page, request }) => {
  const { deal } = await addLinkedDeal(request, "Copied deal", { stage: "proposal" });
  const original = await addSentQuote(request, deal.id);
  await page.goto(`/quotes/${original.id}`);
  await expect(heading(page, original.number)).toBeVisible();

  const copied = saved(page, "POST", /\/copy$/);
  await page.getByRole("button", { name: "Copy to new draft" }).click();
  expect((await copied).status()).toBe(201);
  await expect(heading(page, numbered(2))).toBeVisible();
  await expect(page.getByText(`Copied to ${numbered(2)}.`)).toBeVisible();
  await expect(pageHeader(page)).toContainText("Draft");

  await expect(page.getByRole("group", { name: /^Line \d+: / })).toHaveCount(3);
  await expect(line(page, 1, "Standard license, per user per year").getByLabel("Quantity")).toHaveValue("40");
  await expect(line(page, 2, "Annual support plan").getByLabel("Unit price")).toHaveValue("3600.00");
  await expect(line(page, 3, "Extra user seat, per month").getByLabel("Quantity")).toHaveValue("24");
  await expectSums(sheet(page), "$23,988.00", "$2,128.94", "$26,116.94");

  // The original is as it was.
  await page.goto(`/quotes/${original.id}`);
  await expect(pageHeader(page)).toContainText("Sent");
});

test("the PDF downloads, named after the quote's number", async ({ page, request }) => {
  const { deal } = await addLinkedDeal(request, "Downloaded deal", { stage: "proposal" });
  const quote = await addSentQuote(request, deal.id);
  await page.goto(`/quotes/${quote.id}`);
  await expect(heading(page, quote.number)).toBeVisible();

  const downloading = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download PDF" }).click();
  const download = await downloading;
  expect(download.suggestedFilename()).toBe(`${quote.number}.pdf`);
  const file = readFileSync(await download.path());
  expect(file.subarray(0, 5).toString()).toBe("%PDF-");
  expect(file.length).toBeGreaterThan(5000);
});

test("the sample quotes fill the Quotes section and the panels on a deal and its organization", async ({
  page,
  request,
}) => {
  await page.goto("/quotes");
  const figures = page.getByRole("group", { name: "Filter by status" }).getByRole("button");
  await expect(figures).toHaveCount(6);
  await expect(figures).toContainText(["All40", "Draft9", "Sent13", "Expired2", "Accepted15", "Declined1"]);
  await expect(figures.nth(4)).toContainText("$220,000.00");
  await expect(page.locator("tbody tr").first()).toContainText("QT-0040");

  await figures.nth(3).click();
  await expect(page.locator("tbody tr")).toHaveCount(2);
  await expect(page.locator("tbody")).not.toContainText("Sent");
  await expect(page).toHaveURL(/status=expired/);

  const deals: { id: number; name: string; stage: string; organization_id: number }[] = await (
    await request.get(`${API}/deals`)
  ).json();
  const proposal = deals.find((deal) => deal.name === "Retail stock sync" && deal.stage === "proposal")!;
  await page.goto(`/deals/${proposal.id}`);
  await expect(
    quotesPanel(page)
      .getByRole("link", { name: /^QT-\d{4}$/ })
      .first(),
  ).toBeVisible();
  await expect(quotesPanel(page).getByRole("link", { name: "New quote" })).toBeVisible();
  const onDeal = await quotesPanel(page)
    .getByRole("link", { name: /^QT-\d{4}$/ })
    .count();

  await page.goto(`/organizations/${proposal.organization_id}`);
  await expect(
    quotesPanel(page)
      .getByRole("link", { name: /^QT-\d{4}$/ })
      .first(),
  ).toBeVisible();
  // Summit Trail Outfitters has quotes on two of its deals, each named.
  expect(
    await quotesPanel(page)
      .getByRole("link", { name: /^QT-\d{4}$/ })
      .count(),
  ).toBeGreaterThan(onDeal);
  await expect(quotesPanel(page)).toContainText("Retail stock sync");
  await expect(quotesPanel(page)).toContainText("Online store");
  await expect(quotesPanel(page).getByRole("link", { name: "New quote" })).toHaveCount(0);
});

test("the figures above the Quotes table show their whole amounts at 1280 by 720", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto("/quotes");
  const figures = page.getByRole("group", { name: "Filter by status" }).getByRole("button");
  // The sample quotes come to over a million dollars, the longest amount the six have to fit.
  await expect(figures.first()).toContainText(/\$\d,\d{3},\d{3}\.\d{2}/);
  // How far each amount runs past the room its button gives it. None may be cut short.
  const cutShortBy = await figures.evaluateAll((buttons) =>
    buttons.map((button) => {
      const amount = button.lastElementChild!;
      return amount.scrollWidth - amount.clientWidth;
    }),
  );
  expect(cutShortBy).toEqual([0, 0, 0, 0, 0, 0]);
  for (const amount of await figures.locator(":scope > span:last-child").all()) {
    await expect(amount).not.toHaveCSS("text-overflow", "ellipsis");
  }
});

/** How far the page itself can scroll, which is nothing when it fits the window. */
function pageScrollsBy(page: Page): Promise<number> {
  return page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight);
}

test("a sent quote's page doesn't scroll, because its sheet scrolls by itself", async ({ page, request }) => {
  const { deal } = await addLinkedDeal(request, "One scrollbar", { stage: "proposal" });
  const sent = await addSentQuote(request, deal.id);

  for (const size of [
    { width: 1280, height: 720 },
    { width: 1440, height: 900 },
  ]) {
    const at = `at ${size.width} by ${size.height}`;
    await page.setViewportSize(size);
    await page.goto(`/quotes/${sent.id}`);
    await expect(sheet(page).getByTestId("company")).toBeInViewport({ ratio: 1 });
    // The sheet is taller than the window, so its foot starts out of view.
    const foot = sheet(page).getByTestId("foot");
    await expect(foot, at).not.toBeInViewport();
    expect(await pageScrollsBy(page), `how far the page scrolls ${at}`).toBe(0);

    await foot.scrollIntoViewIfNeeded();
    await expect(foot, at).toBeInViewport({ ratio: 1 });
    await expect(heading(page, sent.number), at).toBeInViewport({ ratio: 1 });
  }
});

test("a long draft's form scrolls by itself, under its title and buttons and beside the preview", async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  const { deal } = await addLinkedDeal(request, "Long form", { stage: "proposal" });
  const draft = await addQuote(request, deal.id, [...THREE_LINES, ...THREE_LINES, ...THREE_LINES]);
  await page.goto(`/quotes/${draft.id}`);
  await expect(line(page, 1, "Standard license, per user per year")).toBeVisible();
  const addProduct = page.getByRole("button", { name: "Add product" });
  await expect(addProduct).not.toBeInViewport();

  await addProduct.scrollIntoViewIfNeeded();
  await expect(addProduct).toBeInViewport({ ratio: 1 });
  expect(await pageScrollsBy(page)).toBe(0);
  await expect(heading(page, draft.number)).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole("button", { name: "Save quote" })).toBeInViewport({ ratio: 1 });
  await expect(sheet(page).getByTestId("company")).toBeInViewport({ ratio: 1 });
});

type SavedLine = {
  id: number;
  product_id: number;
  name: string;
  description: string | null;
  quantity: number;
  unit_price_cents: number;
};

/** Holds back the replies to writes to a route until the function it gives is called, so a test can type meanwhile. */
async function holdBack(page: Page, method: "POST" | "PATCH", path: RegExp) {
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(
    (url) => path.test(url.pathname),
    async (route) => {
      if (route.request().method() !== method) return route.fallback();
      const response = await route.fetch();
      await held;
      await route.fulfill({ response });
    },
  );
  return release;
}

async function linesOf(request: APIRequestContext, quote: Quote): Promise<SavedLine[]> {
  return (await (await request.get(`${API}/quotes/${quote.id}`)).json()).lines;
}

test("the last save wins, lines and all, after a teammate removes one of its lines", async ({ page, request }) => {
  const { deal } = await addLinkedDeal(request, "Two at once", { stage: "proposal" });
  const draft = await addQuote(request, deal.id);
  await page.goto(`/quotes/${draft.id}`);
  await line(page, 1, "Standard license, per user per year").getByLabel("Quantity").fill("41");

  // Meanwhile a teammate saves the quote without its second line.
  const others = (await linesOf(request, draft))
    .filter((each) => each.name !== "Annual support plan")
    .map(({ id, product_id, description, quantity, unit_price_cents }) => ({
      id,
      product_id,
      description,
      quantity,
      unit_price_cents,
    }));
  const removed = await request.patch(`${API}/quotes/${draft.id}`, { data: { lines: others } });
  expect(removed.status(), await removed.text()).toBe(200);
  expect(await linesOf(request, draft)).toHaveLength(2);

  const reply = saved(page, "PATCH", /^\/api\/quotes\/\d+$/);
  await page.getByRole("button", { name: "Save quote" }).click();
  expect((await reply).status()).toBe(200);
  await expect(page.getByText("Quote saved.")).toBeVisible();
  expect((await linesOf(request, draft)).map((each) => [each.name, each.quantity])).toEqual([
    ["Standard license, per user per year", 41],
    ["Annual support plan", 1],
    ["Extra user seat, per month", 24],
  ]);
  await expect(line(page, 2, "Annual support plan").getByLabel("Unit price")).toHaveValue("3600.00");
});

test("what's typed while a new draft's first save is on its way is kept, until a reload drops it", async ({
  page,
  request,
}) => {
  const { deal } = await addLinkedDeal(request, "Typed meanwhile", { stage: "proposal" });
  await page.goto(`/quotes/new?deal=${deal.id}`);
  await addProductLine(page, "Extra user seat, per month");
  const description = () => line(page, 1, "Extra user seat, per month").getByLabel("Description");
  const asListed = "For seasonal staff, billed monthly on top of a license.";
  await expect(description()).toHaveValue(asListed);

  // The first save's reply is held back until something more has been typed.
  const release = await holdBack(page, "POST", /^\/api\/quotes$/);
  await page.getByRole("button", { name: "Save quote" }).click();
  await expect(page.getByRole("button", { name: "Save quote" })).toBeDisabled();
  await description().fill("Typed while saving.");
  release();

  await expect(heading(page, numbered(1))).toBeVisible();
  await expect(description()).toHaveValue("Typed while saving.");
  await expect(description()).toBeFocused();
  // It was never saved, so a reload drops it, as leaving the page does (QT15).
  expect(
    (await linesOf(request, { id: Number(new URL(page.url()).pathname.split("/").pop()) } as Quote))[0].description,
  ).toBe(asListed);
  await page.reload();
  await expect(heading(page, numbered(1))).toBeVisible();
  await expect(description()).toHaveValue(asListed);
});

test("a change typed back to what it was while a save is on its way stays, still to be saved", async ({
  page,
  request,
}) => {
  const { deal } = await addLinkedDeal(request, "Typed back", { stage: "proposal" });
  const draft = await addQuote(request, deal.id);
  await page.goto(`/quotes/${draft.id}`);
  const quantity = line(page, 1, "Standard license, per user per year").getByLabel("Quantity");
  await expect(quantity).toHaveValue("40");

  // The save's reply is held back until the 41 it sent has been typed back to 40.
  const release = await holdBack(page, "PATCH", /^\/api\/quotes\/\d+$/);
  await quantity.fill("41");
  await page.getByRole("button", { name: "Save quote" }).click();
  await expect(page.getByRole("button", { name: "Save quote" })).toBeDisabled();
  await quantity.fill("40");
  release();

  await expect(page.getByText("Quote saved.")).toBeVisible();
  await expect(quantity).toHaveValue("40");
  expect((await linesOf(request, draft))[0].quantity).toBe(41);
  // The 40 is still to be saved, so the next save sends it.
  const again = saved(page, "PATCH", /^\/api\/quotes\/\d+$/);
  await page.getByRole("button", { name: "Save quote" }).click();
  expect((await again).status()).toBe(200);
  await expect.poll(async () => (await linesOf(request, draft))[0].quantity).toBe(40);
});

test("a line's refusal isn't shown under another line when its own was removed while the save was on its way", async ({
  page,
  request,
  expectConsoleError,
}) => {
  expectConsoleError(/status of 422.*\/api\/quotes/);
  const { deal } = await addLinkedDeal(request, "Wrong line", { stage: "proposal" });
  const kiosk = await addProduct(request, "Discontinued kiosk");
  await page.goto(`/quotes/new?deal=${deal.id}`);
  await addProductLine(page, "Discontinued kiosk");
  await addProductLine(page, "Extra user seat, per month");
  // A teammate archives the first line's product, so the save will be refused for that line.
  const archived = await request.patch(`${API}/products/${kiosk.id}`, { data: { active: false } });
  expect(archived.status()).toBe(200);

  // The refusal is held back until the line it's about has been removed.
  const release = await holdBack(page, "POST", /^\/api\/quotes$/);
  await page.getByRole("button", { name: "Save quote" }).click();
  await expect(page.getByRole("button", { name: "Save quote" })).toBeDisabled();
  await page.getByRole("button", { name: "Remove Discontinued kiosk" }).click();
  const seats = line(page, 1, "Extra user seat, per month");
  await expect(seats).toBeVisible();
  release();

  await expect(page.getByText("Discontinued kiosk: This product is archived. Choose another.")).toBeVisible();
  await expect(seats.getByRole("alert")).toHaveCount(0);
  // The line that was refused has gone, so the next save goes through.
  const added = saved(page, "POST", /^\/api\/quotes$/);
  await page.getByRole("button", { name: "Save quote" }).click();
  expect((await added).status()).toBe(201);
  await expect(heading(page, numbered(1))).toBeVisible();
});

test("a teammate's save that lands while a save's reply is held back fills the form once the save is done", async ({
  page,
  request,
}) => {
  const { deal } = await addLinkedDeal(request, "Both at once", { stage: "proposal" });
  const draft = await addQuote(request, deal.id);
  await page.goto(`/quotes/${draft.id}`);
  const licenses = line(page, 1, "Standard license, per user per year").getByLabel("Quantity");
  const support = line(page, 2, "Annual support plan").getByLabel("Quantity");
  await expect(licenses).toHaveValue("40");

  const release = await holdBack(page, "PATCH", /^\/api\/quotes\/\d+$/);
  await licenses.fill("41");
  await page.getByRole("button", { name: "Save quote" }).click();
  // The page's save has reached the backend, and its reply is held back.
  await expect.poll(async () => (await linesOf(request, draft))[0].quantity).toBe(41);
  // A teammate's save lands meanwhile: two support plans.
  const theirs = (await linesOf(request, draft)).map(
    ({ id, product_id, name, description, quantity, unit_price_cents }) => ({
      id,
      product_id,
      description,
      quantity: name === "Annual support plan" ? 2 : quantity,
      unit_price_cents,
    }),
  );
  expect((await request.patch(`${API}/quotes/${draft.id}`, { data: { lines: theirs } })).status()).toBe(200);
  release();

  await expect(page.getByText("Quote saved.")).toBeVisible();
  // Nothing is typed that isn't saved, so the read after the save fills the form with the teammate's newer save.
  await expect(support).toHaveValue("2");
  await expect(licenses).toHaveValue("41");
  expect((await linesOf(request, draft)).map((each) => each.quantity)).toEqual([41, 2, 24]);
});

test("the form shows what a save saved when the read after it fails", async ({ page, request, expectConsoleError }) => {
  expectConsoleError(/status of 500.*\/api\/quotes\/\d+/);
  const { deal } = await addLinkedDeal(request, "Read fails", { stage: "proposal" });
  const draft = await addQuote(request, deal.id);
  await page.goto(`/quotes/${draft.id}`);
  const quantity = line(page, 1, "Standard license, per user per year").getByLabel("Quantity");
  await expect(quantity).toHaveValue("40");

  const release = await holdBack(page, "PATCH", /^\/api\/quotes\/\d+$/);
  await quantity.fill("50");
  await page.getByRole("button", { name: "Save quote" }).click();
  await expect(page.getByRole("button", { name: "Save quote" })).toBeDisabled();
  // While the save's reply is held back, the backend stops answering reads of the quote.
  await page.route(
    (url) => url.pathname === `/api/quotes/${draft.id}`,
    (route) =>
      route.request().method() === "GET"
        ? route.fulfill({
            status: 500,
            contentType: "application/json",
            body: JSON.stringify({ detail: "Something went wrong." }),
          })
        : route.fallback(),
  );
  release();

  await expect(page.getByText("Quote saved.")).toBeVisible();
  await expect(quantity).toHaveValue("50");
  await expect(page.getByText("Couldn't refresh this, so it may be out of date.")).toBeVisible();
  await expect(quantity).toHaveValue("50");
  expect((await linesOf(request, draft))[0].quantity).toBe(50);
});

test("a deal with quotes can't be deleted, and its dialog says how many", async ({ page, request }) => {
  const { deal } = await addLinkedDeal(request, "Held deal", { stage: "proposal" });
  await addQuote(request, deal.id);
  await addQuote(request, deal.id);
  await page.goto(`/deals/${deal.id}`);
  await expect(quotesPanel(page).getByRole("link", { name: numbered(2) })).toBeVisible();

  await page.getByRole("button", { name: "Delete", exact: true }).click();
  const dialog = page.getByRole("alertdialog");
  await expect(dialog).toContainText("This deal has 2 quotes, so it can't be deleted.");
  await expect(dialog.getByRole("button")).toHaveText(["Close"]);
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(heading(page, "Held deal")).toBeVisible();
});

test("a draft's title, buttons and first line fit at 1280 by 720 without scrolling", async ({ page, request }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  const { deal } = await addLinkedDeal(request, "Fits the window", { stage: "proposal" });
  const draft = await addQuote(request, deal.id);
  await page.goto(`/quotes/${draft.id}`);
  await expect(heading(page, draft.number)).toBeVisible();
  const first = line(page, 1, "Standard license, per user per year");
  await expect(first).toBeVisible();

  for (const name of ["Save quote", "Mark as sent", "Copy to new draft", "Download PDF"]) {
    await expect(page.getByRole("button", { name }), name).toBeInViewport({ ratio: 1 });
  }
  await expect(heading(page, draft.number)).toBeInViewport({ ratio: 1 });
  await expect(first).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole("button", { name: `Remove Standard license, per user per year` })).toBeInViewport({
    ratio: 1,
  });
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
});
