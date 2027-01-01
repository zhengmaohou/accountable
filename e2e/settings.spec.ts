import type { APIRequestContext, Page, Response } from "@playwright/test";

import { expect, test } from "./fixtures";
import { SECTIONS, SESSION_KEY, SIGNED_IN, holdBack, isoDay, resetToSampleData, tokenFor } from "./helpers";

// Each test starts from the sample company.
test.beforeEach(resetToSampleData);

/** The first day of the 12 months the charts cover, which is the sample opening balance's date (CF18). */
const FIRST_DAY = (() => {
  const day = new Date();
  day.setMonth(day.getMonth() - 11, 1);
  return `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, "0")}-01`;
})();

const SAMPLE_COMPANY = {
  "Company name": "Plainsong Systems",
  Address: "48 Orchard Row, Suite 210\nBrooklyn, NY 11201",
  Email: "accounts@plainsong.example",
  Phone: "(718) 555-0142",
  "Opening balance": "45000.00",
  "Balance date": FIRST_DAY,
  "Tax label": "Sales tax",
  "Tax rate": "8.875",
  "Payment terms": "30",
  "Quote prefix": "QT-",
  "Invoice prefix": "INV-",
};
type Label = keyof typeof SAMPLE_COMPANY;

const CLASH = "Clashes with the quote prefix. Neither can start with the other, ignoring capitals";

/** Today's date as the page shows it, such as Nov 5, 2026. */
function today() {
  return new Date().toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

function box(page: Page, label: Label) {
  return page.getByLabel(label, { exact: true });
}

function saveButton(page: Page) {
  return page.getByRole("button", { name: "Save settings" });
}

async function openSettings(page: Page) {
  await page.goto("/settings");
  await expect(box(page, "Company name")).toBeVisible();
}

async function expectValues(page: Page, values: Record<Label, string>) {
  for (const [label, value] of Object.entries(values)) {
    await expect(box(page, label as Label), label).toHaveValue(value);
  }
}

function isSettingsSave(response: Response) {
  return response.request().method() === "PATCH" && new URL(response.url()).pathname === "/api/settings";
}

/** Presses Save settings, and holds the reply back once the save has reached the backend. Returns what lets it go. */
async function saveHoldingTheReply(page: Page, request: APIRequestContext, cents: number) {
  const release = await holdBack(page, "PATCH", /^\/api\/settings$/);
  await saveButton(page).click();
  await expect.poll(async () => (await savedSettings(request)).opening_balance_cents).toBe(cents);
  await expect(saveButton(page)).toBeDisabled();
  return release;
}

async function savedSettings(request: APIRequestContext) {
  return (await request.get("/api/settings")).json();
}

/** Saves as Dana Whitfield, from somewhere other than the page. */
async function teammateSaves(request: APIRequestContext, data: object) {
  const headers = { Authorization: `Bearer ${await tokenFor(request, "Dana Whitfield")}` };
  expect((await request.patch("/api/settings", { data, headers })).status()).toBe(200);
}

/** Counts the saves the page sends from now on. */
function countSaves(page: Page) {
  const sent: string[] = [];
  page.on("request", (request) => {
    if (request.method() === "PATCH" && new URL(request.url()).pathname === "/api/settings") sent.push(request.url());
  });
  return sent;
}

/** Saves with the button and waits for the backend's reply, and the message saying so. */
async function save(page: Page) {
  const saved = page.waitForResponse(isSettingsSave);
  await saveButton(page).click();
  const reply = await saved;
  expect(reply.ok(), await reply.text()).toBe(true);
  await expect(page.getByText("Settings saved.")).toBeVisible();
  return reply;
}

test("the menu opens Company settings, with no section marked as current", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: "Dashboard" })).toBeVisible();
  await page
    .getByRole("banner")
    .getByRole("button", { name: `Menu for ${SIGNED_IN.name}` })
    .click();
  await page.getByRole("menu").getByRole("menuitem", { name: "Company settings" }).click();

  await expect(page).toHaveURL(/\/settings$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Company settings");
  await expect(page).toHaveTitle("Company settings | Accountable");
  await expectValues(page, SAMPLE_COMPANY);
  await expect(page.getByText(`Last changed by Dana Whitfield on ${today()}`)).toBeVisible();
  await expect(page.getByText("No company name yet.")).toHaveCount(0);
  const sections = page.getByRole("navigation", { name: "Sections" });
  await expect(sections.getByRole("link")).toHaveCount(SECTIONS.length);
  await expect(sections.locator('[aria-current="page"]')).toHaveCount(0);
});

test("a save is seen by every teammate", async ({ page, browser, baseURL, request }) => {
  const changed: Record<Label, string> = {
    "Company name": "Harbour Light Consulting",
    Address: "12 Quay Street\nPortland, ME 04101",
    Email: "billing@harbourlight.example",
    Phone: "(207) 555-0117",
    "Opening balance": "-1250.50",
    "Balance date": isoDay(-1),
    "Tax label": "State sales tax",
    "Tax rate": "7.25",
    "Payment terms": "14",
    "Quote prefix": "EST-",
    "Invoice prefix": "BILL-",
  };
  await openSettings(page);
  for (const [label, value] of Object.entries(changed)) await box(page, label as Label).fill(value);

  await save(page);

  await expect(page.getByText(`Last changed by ${SIGNED_IN.name} on ${today()}`)).toBeVisible();
  await page.reload();
  await expectValues(page, changed);

  // Dana Whitfield, signed in on another browser.
  const token = await tokenFor(request, "Dana Whitfield");
  const elsewhere = await browser.newContext({
    baseURL,
    storageState: { cookies: [], origins: [{ origin: baseURL!, localStorage: [{ name: SESSION_KEY, value: token }] }] },
  });
  try {
    const danasPage = await elsewhere.newPage();
    await openSettings(danasPage);
    await expect(danasPage.getByRole("banner").getByRole("button", { name: "Menu for Dana Whitfield" })).toBeVisible();
    await expectValues(danasPage, changed);
    await expect(danasPage.getByText(`Last changed by ${SIGNED_IN.name} on ${today()}`)).toBeVisible();
  } finally {
    await elsewhere.close();
  }
});

test("a balance typed while a save is on its way stays, with the read after it failing, and the next save sends it", async ({
  page,
  request,
  expectConsoleError,
}) => {
  expectConsoleError(/500/); // The read after the save, below.
  await openSettings(page);
  await box(page, "Opening balance").fill("1000");
  // The save's reply is held back until another balance has been typed, and nothing can be read after it.
  const release = await holdBack(page, "PATCH", /^\/api\/settings$/);
  await saveButton(page).click();
  await expect(saveButton(page)).toBeDisabled();
  await box(page, "Opening balance").fill("2500");
  await page.route("**/api/settings", (route) =>
    route.request().method() === "GET" ? route.fulfill({ status: 500, json: { detail: "Down." } }) : route.fallback(),
  );
  release();

  // The page is showing what was saved once it names who saved it.
  await expect(page.getByText(`Last changed by ${SIGNED_IN.name} on ${today()}`)).toBeVisible();
  await expect(page.getByText("Couldn't refresh this, so it may be out of date.")).toBeVisible();
  await expect(box(page, "Opening balance")).toHaveValue("2500");
  await expect(box(page, "Balance date")).toHaveValue(FIRST_DAY);
  const savedBalance = async () => (await (await request.get("/api/settings")).json()).opening_balance_cents;
  expect(await savedBalance()).toBe(100000);

  const again = page.waitForResponse(isSettingsSave);
  await saveButton(page).click();
  expect((await again).ok()).toBe(true);
  expect(await savedBalance()).toBe(250000);
});

test("a balance typed back to what it was while a save is on its way stays, still to be saved", async ({
  page,
  request,
}) => {
  await openSettings(page);
  await box(page, "Opening balance").fill("1000");
  const release = await saveHoldingTheReply(page, request, 100000);
  await box(page, "Opening balance").fill(SAMPLE_COMPANY["Opening balance"]);
  release();

  await expect(page.getByText("Settings saved.")).toBeVisible();
  await expect(saveButton(page)).toBeEnabled();
  await expect(box(page, "Opening balance")).toHaveValue(SAMPLE_COMPANY["Opening balance"]);
  expect((await savedSettings(request)).opening_balance_cents).toBe(100000);
  // It's still to be saved, so the next save sends it.
  const again = page.waitForResponse(isSettingsSave);
  await saveButton(page).click();
  expect((await again).ok()).toBe(true);
  expect((await savedSettings(request)).opening_balance_cents).toBe(4500000);
});

test("a balance typed back to what a save on its way sent counts as saved, so a teammate's save meanwhile fills the form", async ({
  page,
  request,
}) => {
  await openSettings(page);
  await box(page, "Opening balance").fill("1000");
  const release = await saveHoldingTheReply(page, request, 100000);
  await box(page, "Opening balance").fill("2500");
  await box(page, "Opening balance").fill("1000");
  await teammateSaves(request, { opening_balance_cents: 777700, opening_balance_on: isoDay(-3) });
  release();

  await expect(page.getByText("Settings saved.")).toBeVisible();
  await expectValues(page, { ...SAMPLE_COMPANY, "Opening balance": "7777.00", "Balance date": isoDay(-3) });
  expect(await savedSettings(request)).toMatchObject({
    opening_balance_cents: 777700,
    opening_balance_on: isoDay(-3),
  });
});

test("a balance typed while a save is on its way stays when a teammate's saves land before and after it", async ({
  page,
  request,
}) => {
  await openSettings(page);
  await box(page, "Opening balance").fill("1000");
  // The page hasn't read this one, so its own save, which sends the whole form, wins (B3).
  await teammateSaves(request, { opening_balance_on: isoDay(-3) });
  const release = await saveHoldingTheReply(page, request, 100000);
  expect((await savedSettings(request)).opening_balance_on).toBe(FIRST_DAY);
  await box(page, "Opening balance").fill("2500");
  await teammateSaves(request, { opening_balance_cents: 777700 });
  release();

  // The message comes once the page has read the settings again. The save's own reply named this teammate,
  // so Dana's name shows that the read had Dana's save, and what's typed is still there (B10).
  await expect(page.getByText("Settings saved.")).toBeVisible();
  await expect(page.getByText(`Last changed by Dana Whitfield on ${today()}`)).toBeVisible();
  await expect(box(page, "Opening balance")).toHaveValue("2500");
  await expect(box(page, "Balance date")).toHaveValue(FIRST_DAY);
  const again = page.waitForResponse(isSettingsSave);
  await saveButton(page).click();
  expect((await again).ok()).toBe(true);
  expect((await savedSettings(request)).opening_balance_cents).toBe(250000);
});

test("out-of-range values are refused on the page, without sending anything", async ({ page }) => {
  await openSettings(page);
  const saves = countSaves(page);

  await box(page, "Company name").fill("");
  await box(page, "Opening balance").fill("");
  await box(page, "Tax rate").fill("150");
  await box(page, "Payment terms").fill("400");
  await box(page, "Invoice prefix").fill("inv-");
  await box(page, "Quote prefix").fill("INV-");
  await saveButton(page).click();

  await expect(box(page, "Company name")).toHaveAccessibleDescription("Enter the company name");
  await expect(box(page, "Opening balance")).toHaveAccessibleDescription(/^Enter the opening balance /);
  await expect(box(page, "Tax rate")).toHaveAccessibleDescription("Enter a rate from 0 to 100%");
  await expect(box(page, "Payment terms")).toHaveAccessibleDescription("Enter a whole number of days from 0 to 365");
  await expect(box(page, "Invoice prefix")).toHaveAccessibleDescription(CLASH);
  await expect(box(page, "Quote prefix")).toHaveAccessibleDescription("Up to 10 letters, digits and hyphens.");
  await expect(page.getByText(CLASH)).toBeVisible();
  expect(saves).toEqual([]);

  await page.reload();
  await expectValues(page, SAMPLE_COMPANY);
});

test("the API refuses them too", async ({ request }) => {
  const before = await (await request.get("/api/settings")).json();
  const refused: [object, string, string][] = [
    [{ tax_rate: 150 }, "tax_rate", "Enter a rate from 0 to 100%"],
    [{ tax_rate: "8.8751" }, "tax_rate", "Use at most three decimal places"],
    [{ payment_terms_days: 400 }, "payment_terms_days", "Enter a whole number of days from 0 to 365"],
    [{ quote_prefix: "INV-", invoice_prefix: "inv-" }, "invoice_prefix", CLASH],
    [{ quote_prefix: "inv-" }, "invoice_prefix", CLASH],
    [{ company_name: " " }, "company_name", "Enter the company name"],
    [{ opening_balance_cents: null }, "opening_balance_cents", "Enter the opening balance"],
    [{ opening_balance_on: null }, "opening_balance_on", "Enter the date of the opening balance"],
    [{ opening_balance_on: isoDay(2) }, "opening_balance_on", "The balance date can't be in the future"],
    [
      { opening_balance_cents: 100_000_000_001 },
      "opening_balance_cents",
      "Keep the opening balance between -$1 billion and $1 billion",
    ],
  ];
  for (const [body, field, message] of refused) {
    const reply = await request.patch("/api/settings", { data: body });
    expect(reply.status(), JSON.stringify(body)).toBe(422);
    expect(await reply.json(), JSON.stringify(body)).toEqual({
      detail: "Check the form.",
      fields: { [field]: message },
    });
  }
  expect(await (await request.get("/api/settings")).json()).toEqual(before);
});

/** The panels above Documents, which fit a 1280 by 720 window without scrolling. */
async function expectPanelsFit(page: Page) {
  for (const name of ["Company", "Cash", "Tax", "Quotes and invoices"]) {
    await expect(page.getByRole("region", { name, exact: true }), name).toBeInViewport({ ratio: 1 });
  }
}

test("the first four panels fit at 1280 by 720, Enter in the address adds a line, and Enter in a box saves", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openSettings(page);
  await expectPanelsFit(page);
  // The page scrolls on to Documents and the button, and never sideways.
  await expect(saveButton(page)).not.toBeInViewport();
  await saveButton(page).scrollIntoViewIfNeeded();
  await expect(saveButton(page)).toBeInViewport({ ratio: 1 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);

  const saves = countSaves(page);
  await box(page, "Address").click();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.press("Enter");
  await page.keyboard.type("USA");
  await expect(box(page, "Address")).toHaveValue(`${SAMPLE_COMPANY.Address}\nUSA`);
  expect(saves).toEqual([]);

  const saved = page.waitForResponse(isSettingsSave);
  await box(page, "Phone").press("Enter");
  const reply = await saved;
  expect((await reply.json()).address).toBe(`${SAMPLE_COMPANY.Address}\nUSA`);
  await expect(page.getByText("Settings saved.")).toBeVisible();
  await expectPanelsFit(page);
});
