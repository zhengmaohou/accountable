import type { APIRequestContext, Page } from "@playwright/test";

import { expect, test } from "./fixtures";
import { API, acceptQuote, addLinkedDeal, addQuote, findProduct, resetToSampleData, sendQuote } from "./helpers";

// An invoice made from an accepted quote (V32 to V37). The sample company's tax rate is 8.875%.
test.beforeEach(resetToSampleData);

const LICENSE = "Standard license, per user per year";
const TRAINING = "Training day, on site";

/** A sent quote of two lines, at prices of its own, on a new deal in Proposal. */
async function sentQuote(request: APIRequestContext, name: string) {
  const { deal } = await addLinkedDeal(request, name, { stage: "proposal" });
  const license = await findProduct(request, LICENSE);
  const training = await findProduct(request, TRAINING);
  const draft = await addQuote(request, deal.id, [
    { product_id: license.id, quantity: 12, unit_price_cents: 45000 },
    { product_id: training.id, quantity: 2, unit_price_cents: 119950 },
  ]);
  return sendQuote(request, draft.id);
}

function heading(page: Page, name: string) {
  return page.getByRole("heading", { level: 1, name });
}

function button(page: Page, name: string) {
  return page.getByRole("button", { name, exact: true });
}

function link(page: Page, name: string) {
  return page.getByRole("link", { name, exact: true });
}

/** Presses Create invoice on the accepted quote's page, and waits for the draft it opens. */
async function createInvoice(page: Page) {
  await button(page, "Create invoice").click();
  await expect(page.getByText("Draft invoice created.")).toBeVisible();
  await expect(page).toHaveURL(/\/invoices\/\d+$/);
  await expect(heading(page, "Draft invoice")).toBeVisible();
}

async function expectDraftLine(page: Page, place: number, name: string, quantity: string, price: string) {
  const line = page.getByTestId("draft-line").nth(place);
  await expect(line).toContainText(name);
  await expect(line.getByLabel("Quantity")).toHaveValue(quantity);
  await expect(line.getByLabel("Unit price")).toHaveValue(price);
}

test("accepting a quote and creating its invoice, which then link to each other", async ({ page, request }) => {
  const quote = await sentQuote(request, "Billed");
  await page.goto(`/quotes/${quote.id}`);
  await button(page, "Accept").click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Accept quote" }).click();
  await expect(page.getByText(/^Quote accepted\./)).toBeVisible();

  await createInvoice(page);
  await expect(page.getByTestId("draft-line")).toHaveCount(2);
  await expectDraftLine(page, 0, LICENSE, "12", "450.00");
  await expectDraftLine(page, 1, TRAINING, "2", "1199.50");
  await expect(page.getByRole("textbox", { name: "Bill to" })).toHaveValue("Billed Ltd\nAttn: Billed Contact");
  const draft = new URL(page.url()).pathname;

  await expect(page.getByText(`From quote ${quote.number}`)).toBeVisible();
  await link(page, quote.number).click();
  await expect(heading(page, quote.number)).toBeVisible();
  await expect(link(page, "Open invoice")).toBeVisible();
  await expect(link(page, "Draft invoice")).toHaveAttribute("href", draft);
  await expect(button(page, "Create invoice")).toHaveCount(0);

  await link(page, "Open invoice").click();
  await expect(heading(page, "Draft invoice")).toBeVisible();
  expect(new URL(page.url()).pathname).toBe(draft);
});

test("a second invoice from the same quote is refused through the API", async ({ page, request }) => {
  const quote = await sentQuote(request, "Once");
  await acceptQuote(request, quote.id);
  await page.goto(`/quotes/${quote.id}`);
  await createInvoice(page);

  const second = await request.post(`${API}/invoices/from-quote`, { data: { quote_id: quote.id } });

  expect(second.status()).toBe(409);
  expect((await second.json()).detail).toBe(`${quote.number} already has an invoice.`);
});

test("a draft says when the tax rate has changed since its quote", async ({ page, request }) => {
  const quote = await sentQuote(request, "Taxed");
  await acceptQuote(request, quote.id);
  await page.goto(`/quotes/${quote.id}`);
  await createInvoice(page);
  await expect(page.getByText("The tax rate has changed")).toHaveCount(0);

  const saved = await request.patch(`${API}/settings`, { data: { tax_rate: "9" } });
  expect(saved.ok()).toBe(true);
  await page.reload();

  await expect(
    page.getByText(`The tax rate has changed since ${quote.number}. The quote used 8.875% and this invoice uses 9%.`),
  ).toBeVisible();
});
