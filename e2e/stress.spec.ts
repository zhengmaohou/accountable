import type { APIRequestContext, Page } from "@playwright/test";

import { expect, test } from "./fixtures";
import { card, column, fillToLimits } from "./helpers";

test.beforeAll(fillToLimits);

test.describe.configure({ timeout: 120_000 });

// The project owner's limit for dragging at this size. They accepted 241ms in place
// of the plan's first target of 100ms, so that cards can slide apart during a drag.
// GitHub's shared runners are sometimes about half as fast as usual, so CI allows 400ms.
const DRAG_LIMIT_MS = process.env.CI ? 400 : 250;

function median(readings: number[]) {
  return [...readings].sort((a, b) => a - b)[Math.floor(readings.length / 2)];
}

/** Five reads of a route from the page, each timed until its whole reply has arrived. */
function timedReads(page: Page, token: string, route: string) {
  return page.evaluate(
    async ([token, route]) => {
      const times: number[] = [];
      const codes: number[] = [];
      const starts: string[] = [];
      for (let reading = 0; reading < 5; reading += 1) {
        const start = performance.now();
        const reply = await fetch(route, { headers: { Authorization: `Bearer ${token}` } });
        const body = new Uint8Array(await reply.arrayBuffer());
        times.push(performance.now() - start);
        codes.push(reply.status);
        starts.push(String.fromCharCode(...body.slice(0, 5)));
      }
      return { readings: times, statuses: codes, starts };
    },
    [token, route],
  );
}

for (const [name, route] of [
  ["the dashboard's data", "/api/dashboard"],
  ["the Money section's data on invoices", "/api/invoices/money"],
  ["the cash flow's data", "/api/cash-flow"],
]) {
  test(`${name} arrives in under 200ms`, async ({ page, sessionToken }) => {
    await page.goto("/");
    await expect(page.getByTestId("revenue-this-month")).toBeVisible();
    const { readings, statuses } = await timedReads(page, sessionToken, route);
    // A refused read comes back fast too, so only real data counts.
    expect(statuses).toEqual([200, 200, 200, 200, 200]);
    console.log(`${route}: ${median(readings).toFixed(1)}ms`);
    expect(median(readings)).toBeLessThan(200);
  });
}

test("the Money section's data on bills arrives in under 200ms", async ({ page, sessionToken }) => {
  await page.goto("/");
  await expect(page.getByRole("region", { name: "We owe suppliers" })).toBeVisible();
  const { readings, statuses, unpaid } = await page.evaluate(async (token) => {
    const times: number[] = [];
    const codes: number[] = [];
    let count = 0;
    for (let reading = 0; reading < 5; reading += 1) {
      const start = performance.now();
      const reply = await fetch("/api/bills/summary", { headers: { Authorization: `Bearer ${token}` } });
      count = (await reply.json()).owed.count;
      times.push(performance.now() - start);
      codes.push(reply.status);
    }
    return { readings: times, statuses: codes, unpaid: count };
  }, sessionToken);
  // A refused read comes back fast too, so only real data counts: a quarter of the 2,000 bills are unpaid.
  expect(statuses).toEqual([200, 200, 200, 200, 200]);
  expect(unpaid).toBe(500);
  console.log(`Money section data: ${median(readings).toFixed(1)}ms`);
  expect(median(readings)).toBeLessThan(200);
});

for (const [name, path] of [
  ["Organizations", "/organizations"],
  ["Contacts", "/contacts"],
  ["Deals", "/deals"],
  ["Products", "/products"],
  ["Bills", "/bills"],
  ["Quotes", "/quotes"],
  ["Invoices", "/invoices"],
]) {
  test(`${name} opens in under a second`, async ({ page }) => {
    const readings: number[] = [];
    for (let reading = 0; reading < 5; reading += 1) {
      await page.goto("/pipeline");
      await expect(page.locator("[data-deal]").first()).toBeVisible();
      const start = Date.now();
      await page.getByRole("navigation", { name: "Sections" }).getByRole("link", { name }).click();
      await expect(page.locator("tbody tr").first()).toBeVisible();
      readings.push(Date.now() - start);
    }
    console.log(`${path}: ${median(readings)}ms`);
    expect(median(readings)).toBeLessThan(1000);
  });
}

async function keystrokeTime(page: Page, text: string) {
  return page.evaluate(async (value) => {
    const input = document.querySelector<HTMLInputElement>('input[type="search"]')!;
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    const before = document.querySelector("tbody")?.textContent;
    const start = performance.now();
    setValue.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
    while (document.querySelector("tbody")?.textContent === before) {
      await new Promise((resolve) => setTimeout(resolve, 0));
      if (performance.now() - start > 2000) break;
    }
    await new Promise((resolve) => requestAnimationFrame(resolve));
    return performance.now() - start;
  }, text);
}

test("a search keystroke updates within 100ms", async ({ page }) => {
  await page.goto("/contacts");
  await expect(page.locator("tbody tr").first()).toBeVisible();
  const readings: number[] = [];
  for (const text of ["7", "71", "712", "71", "7"]) readings.push(await keystrokeTime(page, text));
  console.log(`Search keystroke: ${median(readings).toFixed(1)}ms`);
  expect(median(readings)).toBeLessThan(100);
});

/** The newest quote at the limits: a draft with 100 lines, on an open deal. */
async function longestQuote(request: APIRequestContext): Promise<number> {
  const [newest] = await (await request.get("/api/quotes")).json();
  return newest.id;
}

/** From a keystroke in a line's quantity to the preview showing the new total. */
async function previewKeystrokeTime(page: Page, text: string) {
  return page.evaluate(async (value) => {
    const input = document.querySelector<HTMLInputElement>("#quote-line-99-quantity")!;
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    const preview = () => document.querySelector('[aria-label="Quote document"]')?.textContent;
    const before = preview();
    const start = performance.now();
    setValue.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
    while (preview() === before) {
      await new Promise((resolve) => setTimeout(resolve, 0));
      if (performance.now() - start > 2000) break;
    }
    await new Promise((resolve) => requestAnimationFrame(resolve));
    return performance.now() - start;
  }, text);
}

test("a keystroke in a 100-line quote updates the preview within 100ms", async ({ page, request }) => {
  await page.goto(`/quotes/${await longestQuote(request)}`);
  await expect(page.getByRole("group", { name: /^Line 100: / })).toBeVisible();
  await expect(page.getByRole("region", { name: "Quote document" }).getByRole("row")).toHaveCount(101);
  const readings: number[] = [];
  for (const text of ["8", "81", "812", "81", "8"]) readings.push(await previewKeystrokeTime(page, text));
  console.log(`Preview keystroke: ${median(readings).toFixed(1)}ms`);
  expect(median(readings)).toBeLessThan(100);
});

test("a 100-line quote's PDF arrives in under a second", async ({ page, request, sessionToken }) => {
  const id = await longestQuote(request);
  await page.goto(`/quotes/${id}`);
  await expect(page.getByRole("group", { name: /^Line 100: / })).toBeVisible();
  const { readings, replies } = await page.evaluate(
    async ([token, address]) => {
      const times: number[] = [];
      const seen: string[] = [];
      for (let reading = 0; reading < 5; reading += 1) {
        const start = performance.now();
        const reply = await fetch(address, { headers: { Authorization: `Bearer ${token}` } });
        const file = await reply.blob();
        times.push(performance.now() - start);
        // A refusal comes back fast too, so only a real PDF of some size counts.
        seen.push(`${reply.status} ${reply.headers.get("content-type")} ${file.size > 20_000}`);
      }
      return { readings: times, replies: seen };
    },
    [sessionToken, `/api/quotes/${id}/pdf`],
  );
  expect(replies).toEqual(Array(5).fill("200 application/pdf true"));
  console.log(`100-line PDF: ${median(readings).toFixed(1)}ms`);
  expect(median(readings)).toBeLessThan(1000);
});

test("typing at full speed loses no characters", async ({ page }) => {
  await page.goto("/contacts");
  await expect(page.locator("tbody tr").first()).toBeVisible();
  const search = page.getByRole("searchbox");
  const text = "contact 0712";
  await search.pressSequentially(text, { delay: 0 });
  await expect(search).toHaveValue(text);
  await expect(page.locator("tbody tr")).toHaveCount(1);
  await expect(page).toHaveURL(/q=contact/);
});

// The limits data's longest invoice: issued, with the 100 lines an invoice can have at most.
const LONGEST_INVOICE = 3;

/** A draft with the longest invoice's 100 lines, to type in. Its lines take a product still on the price list. */
async function addLongestDraft(request: APIRequestContext) {
  const longest = await (await request.get(`/api/invoices/${LONGEST_INVOICE}`)).json();
  expect(longest.lines).toHaveLength(100);
  const products: { id: number; active: boolean }[] = await (await request.get("/api/products")).json();
  const { id: product_id } = products.find((product) => product.active)!;
  const lines = longest.lines.map((line: object) => ({ ...line, product_id }));
  const added = await request.post("/api/invoices", {
    data: { deal_id: longest.deal.id, bill_to: longest.bill_to, lines },
  });
  expect(added.status()).toBe(201);
  return (await added.json()).id as number;
}

/** From a keystroke in the first line's description to the preview saying it, the 150ms pause included. */
async function previewTime(page: Page, text: string) {
  return page.evaluate(async (value) => {
    const input = document.querySelector<HTMLInputElement>('[aria-label="Line 1"] input[aria-label="Description"]')!;
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    const words = document.querySelector('section[aria-label="Preview"]')!.getElementsByTagName("text");
    const shown = () => [...words].some((word) => word.textContent === value);
    const start = performance.now();
    setValue.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
    while (!shown()) {
      await new Promise((resolve) => setTimeout(resolve, 0));
      if (performance.now() - start > 3000) break;
    }
    await new Promise((resolve) => requestAnimationFrame(resolve));
    return performance.now() - start;
  }, text);
}

test("a 100-line draft's preview follows a keystroke within 300ms", async ({ page, request }) => {
  const draft = await addLongestDraft(request);
  await page.goto(`/invoices/${draft}`);
  const preview = page.getByRole("region", { name: "Preview" });
  await expect(preview.getByLabel(/^Draft invoice, page 1 of \d+$/)).toBeVisible();
  expect(await preview.getByRole("img").count()).toBeGreaterThan(2); // 100 lines run onto several pages.
  const readings: number[] = [];
  for (const text of ["Timed 1", "Timed 12", "Timed 123", "Timed 12", "Timed 1"]) {
    readings.push(await previewTime(page, text));
    await expect(preview.getByText(text, { exact: true })).toBeVisible(); // It really did follow.
  }
  console.log(`100-line preview: ${median(readings).toFixed(1)}ms`);
  expect(median(readings)).toBeLessThan(300);
});

test("a 100-line invoice's PDF arrives in under a second", async ({ page, sessionToken }) => {
  await page.goto("/");
  await expect(page.getByTestId("revenue-this-month")).toBeVisible();
  const { readings, statuses, starts } = await timedReads(page, sessionToken, `/api/invoices/${LONGEST_INVOICE}/pdf`);
  expect(statuses).toEqual([200, 200, 200, 200, 200]);
  expect(starts).toEqual(["%PDF-", "%PDF-", "%PDF-", "%PDF-", "%PDF-"]);
  console.log(`100-line PDF: ${median(readings).toFixed(1)}ms`);
  expect(median(readings)).toBeLessThan(1000);
});

/** From a keystroke in the top bar's search to its results on screen, the 150ms pause included. */
async function topBarSearchTime(page: Page, text: string) {
  return page.evaluate(async (value) => {
    const input = document.querySelector<HTMLInputElement>("input[cmdk-input]")!;
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    // The first result's matching part, which is in semibold, shows whose results are on screen.
    const showing = () => document.querySelector("[cmdk-item] strong")?.textContent?.toLowerCase();
    const start = performance.now();
    setValue.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
    while (showing() !== value) {
      await new Promise((resolve) => setTimeout(resolve, 0));
      if (performance.now() - start > 3000) break;
    }
    await new Promise((resolve) => requestAnimationFrame(resolve));
    return performance.now() - start;
  }, text);
}

test("the top bar's search shows its results within 300ms of the last keystroke", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByTestId("revenue-this-month")).toBeVisible();
  await page.getByRole("combobox", { name: "Search organizations, contacts, deals and products" }).focus();
  const readings: number[] = [];
  // Each letter is in nearly every name, the most a search can find at these limits.
  for (const text of ["o", "a", "n", "t", "c"]) {
    readings.push(await topBarSearchTime(page, text));
    await expect(page.locator("[cmdk-item] strong").first()).toHaveText(new RegExp(`^${text}$`, "i"));
  }
  console.log(`Top bar search: ${median(readings).toFixed(1)}ms`);
  expect(median(readings)).toBeLessThan(300);
});

test(`dragging a card into a long Won column typically has no task over ${DRAG_LIMIT_MS}ms`, async ({ page }) => {
  await page.goto("/pipeline");
  await expect(page.locator("[data-deal]").first()).toBeVisible();
  await page.evaluate(() => {
    (window as unknown as { tasks: number[] }).tasks = [];
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) (window as unknown as { tasks: number[] }).tasks.push(entry.duration);
    }).observe({ entryTypes: ["longtask"] });
  });

  const worst: number[] = [];
  for (let drag = 0; drag < 5; drag += 1) {
    const moving = column(page, "new").locator("[data-deal]").first();
    const name = (await moving.getAttribute("data-deal"))!;
    const before = await column(page, "won").locator("[data-deal]").count();
    const start = (await card(page, name).boundingBox())!;
    const won = (await column(page, "won").boundingBox())!;

    await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2);
    await page.mouse.down();
    await page.mouse.move(start.x + 110, start.y + 80, { steps: 4 });
    await page.mouse.move(won.x + 110, won.y + 400, { steps: 30 });
    await page.mouse.move(won.x + 110, won.y + 420, { steps: 8 });
    await page.mouse.up();

    // The card has to really move, or a drag that never started would measure as fast.
    await expect(column(page, "won").locator("[data-deal]")).toHaveCount(before + 1);
    await page.waitForLoadState("networkidle");

    const tasks = await page.evaluate(() => (window as unknown as { tasks: number[] }).tasks.splice(0));
    worst.push(Math.max(0, ...tasks));
  }
  // The middle of the five, so that one slow moment on a busy machine doesn't fail the run.
  console.log(`Worst task in each drag: ${worst.map((value) => Math.round(value)).join(", ")}ms`);
  expect(median(worst)).toBeLessThan(DRAG_LIMIT_MS);
});
