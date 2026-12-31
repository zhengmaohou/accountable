import type { APIRequestContext, Locator, Page } from "@playwright/test";

import { expect, test } from "./fixtures";
import {
  SECTIONS as TOP_BAR,
  SIGNED_IN,
  addActivity,
  addInvoice,
  addLinkedDeal,
  card,
  column,
  dropAtEnd,
  isoDay,
  resetToSampleData,
} from "./helpers";

test.beforeAll(resetToSampleData);

const SECTIONS = TOP_BAR.map(({ path }) => path);
const SIZES = [
  { width: 1280, height: 720 },
  { width: 1440, height: 900 },
];

/** A sample invoice that's still a draft, which has the form, and one that isn't, which has the paper alone. */
async function sampleInvoices(request: APIRequestContext) {
  const invoices: { id: number; status: string }[] = await (await request.get("/api/invoices")).json();
  return {
    draft: invoices.find((invoice) => invoice.status === "draft")!,
    issued: invoices.find((invoice) => invoice.status === "issued")!,
  };
}

async function recordPaths(request: APIRequestContext) {
  const get = async (route: string) => (await (await request.get(`/api${route}`)).json())[0].id;
  const { draft, issued } = await sampleInvoices(request);
  return [
    `/organizations/${await get("/organizations")}`,
    `/contacts/${await get("/contacts")}`,
    `/deals/${await get("/deals")}`,
    `/products/${await get("/products")}`,
    `/bills/${await get("/bills")}`,
    // The newest sample quote, a draft, so its form and its preview are both on the page.
    `/quotes/${await get("/quotes")}`,
    "/invoices/new",
    `/invoices/${draft.id}`,
    `/invoices/${issued.id}`,
  ];
}

function sidewaysOverflow(page: Page) {
  return page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
}

/**
 * The figures on the page that are cut short: text in JetBrains Mono, as every number is, in a
 * box that hides what doesn't fit. The sample data's own amounts have to fit at every size the
 * app is designed for (N3). Screens have been built that didn't on three changes.
 */
function figuresCutShort(page: Page) {
  return page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>(".num")]
      .filter((figure) => getComputedStyle(figure).overflowX !== "visible" && figure.scrollWidth > figure.clientWidth)
      .map((figure) => figure.textContent),
  );
}

/** The Company settings page, once its form has the settings in it. */
async function openSettings(page: Page) {
  await page.goto("/settings");
  await expect(page.getByLabel("Company name")).toHaveValue(/./);
}

for (const size of SIZES) {
  test(`no screen scrolls sideways or cuts a figure short at ${size.width} by ${size.height}`, async ({
    page,
    request,
  }) => {
    await page.setViewportSize(size);
    for (const path of [...SECTIONS, ...(await recordPaths(request))]) {
      await page.goto(path);
      await page.waitForLoadState("networkidle");
      expect(await sidewaysOverflow(page), path).toBeLessThanOrEqual(0);
      expect(await figuresCutShort(page), `figures cut short on ${path}`).toEqual([]);
    }
    await openSettings(page);
    expect(await sidewaysOverflow(page), "/settings").toBeLessThanOrEqual(0);
    expect(await figuresCutShort(page), "figures cut short on /settings").toEqual([]);
  });
}

test("the top bar's sections show their icons from 1536px wide, and only their labels below", async ({ page }) => {
  await page.setViewportSize({ width: 1536, height: 900 });
  await page.goto("/");
  const links = page.getByRole("navigation", { name: "Sections" }).getByRole("link");
  await expect(links).toHaveCount(SECTIONS.length);
  for (const link of await links.all()) await expect(link.locator("svg")).toBeVisible();

  for (const width of [1535, 1440, 1280]) {
    await page.setViewportSize({ width, height: 720 });
    for (const link of await links.all()) await expect(link.locator("svg"), `${width}px`).toBeHidden();
  }
});

test("a walk through every screen and main action logs no console errors", async ({ page, request }) => {
  const { deal, contact, organization } = await addLinkedDeal(request, "Walked");
  // One of the sample bills. A bill for the organization here would stop its delete dialog asking.
  const [bill] = await (await request.get("/api/bills")).json();
  for (const path of SECTIONS) {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
  }
  for (const path of [
    `/organizations/${organization.id}`,
    `/contacts/${contact.id}`,
    `/deals/${deal.id}`,
    `/bills/${bill.id}`,
  ]) {
    await page.goto(path);
    await page.getByRole("button", { name: "Edit", exact: true }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await page.getByRole("button", { name: "Delete", exact: true }).click();
    await expect(page.getByRole("alertdialog")).toContainText("This can't be undone.");
    await page.getByRole("alertdialog").getByRole("button", { name: "Cancel" }).click();
  }
  await page.goto(`/deals/${deal.id}`);
  await page.getByRole("button", { name: "Log activity" }).click();
  await page.getByRole("dialog").getByLabel("Description").fill("Walked through it");
  await page.getByRole("dialog").getByRole("button", { name: "Save activity" }).click();
  await expect(page.getByTestId("timeline-entry").first()).toContainText("Walked through it");

  // A draft's page: the list of products to add, and the dialog that asks before sending.
  const quotes: { id: number; status: string }[] = await (await request.get("/api/quotes")).json();
  await page.goto(`/quotes/${quotes.find((quote) => quote.status === "draft")!.id}`);
  await expect(page.getByRole("region", { name: "Quote document" })).toContainText("Subtotal");
  await page.getByRole("button", { name: "Add product" }).click();
  await expect(page.getByRole("option").first()).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Mark as sent" }).click();
  await expect(page.getByRole("alertdialog")).toContainText("It can't be changed after this.");
  await page.getByRole("alertdialog").getByRole("button", { name: "Cancel" }).click();
  await page.goto(`/quotes/${quotes.find((quote) => quote.status === "accepted")!.id}`);
  await expect(page.getByRole("region", { name: "Quote document" })).toContainText("Subtotal");
  await page.goto("/quotes/new");
  await expect(page.getByRole("heading", { level: 1, name: "This deal no longer exists" })).toBeVisible();

  // An invoice, from a draft to paid.
  const { invoice } = await addInvoice(request, "Walked invoice");
  await page.goto(`/invoices/${invoice.id}`);
  await expect(page.getByLabel("Draft invoice, page 1 of 1")).toBeVisible();
  await page.getByRole("button", { name: "Add line" }).click();
  await page.getByPlaceholder("Search products").fill("Walked invoice work");
  await page.getByRole("option", { name: "Walked invoice work" }).click();
  await expect(page.getByRole("group", { name: "Line 2" })).toBeVisible();
  await page.getByRole("button", { name: "Delete draft" }).click();
  await expect(page.getByRole("alertdialog")).toContainText("This can't be undone.");
  await page.getByRole("alertdialog").getByRole("button", { name: "Cancel" }).click();
  await page.getByRole("button", { name: "Issue invoice" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Issue invoice" }).click();
  await expect(page.getByRole("button", { name: "Download PDF" })).toBeVisible();
  await page.getByRole("button", { name: "Void invoice" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Cancel" }).click();
  await page.getByRole("button", { name: "Record payment" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Record payment" }).click();
  await expect(page.getByText("Paid in full")).toBeVisible();

  await page.goto("/pipeline");
  await expect(card(page, "Walked")).toBeVisible();
  await dropAtEnd(page, "Walked", "lost");
  await expect(column(page, "lost").locator('[data-deal="Walked"]')).toBeVisible();
  await page.waitForLoadState("networkidle");

  // A save with nothing changed, which leaves the settings as they were.
  await openSettings(page);
  const saved = page.waitForResponse(
    (response) => response.request().method() === "PATCH" && new URL(response.url()).pathname === "/api/settings",
  );
  await page.getByRole("button", { name: "Save settings" }).click();
  expect((await saved).ok()).toBe(true);
  await expect(page.getByText("Settings saved.")).toBeVisible();
});

/** How many presses of Tab cross the top bar: its sections, the search box and the menu. */
const TOP_BAR_STOPS = TOP_BAR.length + 2;

async function tabThrough(page: Page, presses: number) {
  const reached = new Set<string>();
  for (let press = 0; press < presses; press += 1) {
    await page.keyboard.press("Tab");
    const focused = await page.evaluate(() => {
      const element = document.activeElement as HTMLElement | null;
      if (!element || element === document.body) return null;
      const style = getComputedStyle(element);
      // cmdk labels its input through a hidden label element, and a checkbox sits in its label.
      const labelledBy = element.getAttribute("aria-labelledby");
      const label =
        element.getAttribute("aria-label") ??
        (labelledBy && document.getElementById(labelledBy)?.textContent) ??
        (element as HTMLInputElement).labels?.[0]?.textContent;
      return {
        name: `${element.tagName} ${label || element.textContent?.trim().slice(0, 30)}`,
        ring: style.outlineStyle !== "none" && parseFloat(style.outlineWidth) >= 2,
      };
    });
    if (!focused) continue;
    expect(focused.ring, `No focus ring on ${focused.name}`).toBe(true);
    reached.add(focused.name);
  }
  return reached;
}

test("every control can be reached by Tab and shows a focus ring", async ({ page }) => {
  await page.goto("/organizations");
  await expect(page.locator("tbody tr").first()).toBeVisible();
  const table = await tabThrough(page, TOP_BAR_STOPS + 13);
  for (const name of [
    "A Dashboard",
    "A Deals",
    "A Products",
    "A Bills",
    "A Invoices",
    "INPUT Search organizations, contacts, deals and products",
    `BUTTON Menu for ${SIGNED_IN.name}`,
    "BUTTON Add organization",
    "INPUT Search organizations",
    "BUTTON Name",
  ]) {
    expect([...table], name).toContain(name);
  }
  expect([...table].some((name) => name.startsWith("BUTTON Edit "))).toBe(true);
  expect([...table].some((name) => name.startsWith("BUTTON Delete "))).toBe(true);

  await page.goto("/");
  await expect(page.getByTestId("follow-up").first()).toBeVisible();
  const dashboard = await tabThrough(page, TOP_BAR_STOPS + 11);
  expect([...dashboard].some((name) => name.startsWith("INPUT Mark "))).toBe(true);
  expect([...dashboard]).toContain("A Open the pipeline");

  await page.goto("/pipeline");
  await expect(page.locator("[data-deal]").first()).toBeVisible();
  const board = await tabThrough(page, TOP_BAR_STOPS + 5);
  expect([...board].some((name) => name.startsWith("BUTTON Add deal to "))).toBe(true);
  expect([...board].some((name) => name.startsWith("A $"))).toBe(true);

  await page.goto("/products");
  await expect(page.locator("tbody tr").first()).toBeVisible();
  const products = await tabThrough(page, TOP_BAR_STOPS + 10);
  for (const name of ["BUTTON Add product", "INPUT Search products", "INPUT Show archived (2)", "BUTTON Unit price"]) {
    expect([...products], name).toContain(name);
  }
  expect([...products].some((name) => name.startsWith("BUTTON Archive "))).toBe(true);

  await page.goto("/quotes");
  await expect(page.locator("tbody tr").first()).toBeVisible();
  const quotes = await tabThrough(page, TOP_BAR_STOPS + 10);
  for (const name of ["A Quotes", "BUTTON New quote", "INPUT Search quotes", "BUTTON Number"]) {
    expect([...quotes], name).toContain(name);
  }
  // The six figures, which are the table's filters.
  expect([...quotes].filter((name) => /^BUTTON (All|Draft|Sent|Expired|Accepted|Declined)\d/.test(name))).toHaveLength(
    6,
  );
  expect([...quotes].some((name) => name.startsWith("BUTTON Edit "))).toBe(false);

  // A draft's page, the newest sample quote: its buttons, then its form, line by line.
  await page.locator("tbody tr a").first().click();
  await expect(page.getByRole("group", { name: /^Line 1: / })).toBeVisible();
  const draft = await tabThrough(page, TOP_BAR_STOPS + 15);
  for (const name of [
    "BUTTON Save quote",
    "BUTTON Mark as sent",
    "BUTTON Copy to new draft",
    "BUTTON Download PDF",
    "INPUT Valid until",
    "TEXTAREA Description",
    "INPUT Quantity",
    "INPUT Unit price",
  ]) {
    expect([...draft], name).toContain(name);
  }
  expect([...draft].some((name) => name.startsWith("BUTTON Remove "))).toBe(true);
});

test("the Bills table's filter and a row's Mark paid, and the timeline's blocks, can be reached by Tab", async ({
  page,
}) => {
  await page.goto("/bills");
  await expect(page.locator("tbody tr").first()).toBeVisible();
  // The top bar, Add bill, the search box, the four filter buttons, the seven headings, then the first row.
  const table = [...(await tabThrough(page, TOP_BAR_STOPS + 17))];
  for (const name of ["A Bills", "BUTTON Add bill", "INPUT Search bills", "BUTTON Supplier", "BUTTON Status"]) {
    expect(table, name).toContain(name);
  }
  for (const filter of ["All", "Unpaid", "Overdue", "Paid"]) {
    expect(
      table.some((name) => new RegExp(`^BUTTON ${filter}\\d+$`).test(name)),
      filter,
    ).toBe(true);
  }
  // The sample data's first row is overdue, so its mark is Mark paid, straight before Edit and Delete.
  const mark = table.findIndex((name) => /^BUTTON Mark .+ from .+ paid$/.test(name));
  expect(mark).toBeGreaterThan(0);
  expect(table[mark - 1]).toMatch(/^A .+ bill .+/);
  expect(table[mark + 1]).toMatch(/^BUTTON Edit /);
  expect(table[mark + 2]).toMatch(/^BUTTON Delete /);

  // Each bill on the timeline is a link, in due date order, with the usual focus ring.
  await page.goto("/");
  const money = page.getByRole("region", { name: "Money" });
  await money.getByRole("link", { name: /^\$[\d,.]+ on \d+ bills$/ }).focus();
  const blocks = [...(await tabThrough(page, 4))];
  expect(blocks).toHaveLength(4);
  for (const name of blocks) expect(name).toMatch(/^A .+, bill .+, \$[\d,]+\.\d\d, due [A-Z][a-z]{2} \d+, \d{4}$/);
  const due = blocks.map((name) => new Date(name.split(", due ")[1]).getTime());
  expect(due).toEqual([...due].sort((a, b) => a - b));
});

test("the cash flow's tick box and its four months can be reached by Tab, each with a focus ring", async ({ page }) => {
  await page.goto("/");
  const panel = page.getByRole("region", { name: "Cash flow" });
  await expect(panel.getByRole("img", { name: /^Money in and out / })).toBeVisible();
  // The last thing before Money on the page.
  await page.getByTestId("recent-entry").last().getByRole("link").focus();
  const reached = [...(await tabThrough(page, 5))];

  const months = Array.from({ length: 4 }, (_month, ahead) =>
    new Date(new Date().getFullYear(), new Date().getMonth() + ahead, 1).toLocaleDateString("en-US", {
      month: "long",
      year: "numeric",
    }),
  );
  expect(reached).toEqual([
    "INPUT Show likely deals and drafts",
    `BUTTON See what's expected in the rest of ${months[0]}`,
    ...months.slice(1).map((month) => `BUTTON See what's expected in ${month}`),
  ]);
});

test("the invoice pages can be worked by Tab, each control with a focus ring", async ({ page, request }) => {
  const menu = page.getByRole("banner").getByRole("button", { name: `Menu for ${SIGNED_IN.name}` });
  const { draft, issued } = await sampleInvoices(request);

  // The table: New invoice, the search, the seven filters, the eight headings, then the first row.
  await page.goto("/invoices");
  await expect(page.locator("tbody tr").first()).toBeVisible();
  await menu.focus();
  const table = [...(await tabThrough(page, 19))];
  expect(table.slice(0, 2)).toEqual(["BUTTON New invoice", "INPUT Search invoices"]);
  for (const filter of ["All", "Draft", "Issued", "Part paid", "Overdue", "Paid", "Void"]) {
    expect(
      table.some((name) => new RegExp(`^BUTTON ${filter}\\d+$`).test(name)),
      filter,
    ).toBe(true);
  }
  expect(table).toEqual(expect.arrayContaining(["BUTTON Number", "BUTTON Status", "BUTTON Balance"]));
  expect(table.at(-1)).toMatch(/^A INV-\d{4}$/);

  // A draft, from its buttons through Bill to and its first line.
  await page.goto(`/invoices/${draft.id}`);
  await expect(page.getByLabel(/^Draft invoice, page 1 of/)).toBeVisible();
  await menu.focus();
  const form = [...(await tabThrough(page, 10))];
  expect(form.slice(0, 3)).toEqual(["BUTTON Delete draft", "BUTTON Save draft", "BUTTON Issue invoice"]);
  expect(form[3]).toMatch(/^A /); // The deal, which is fixed once saved.
  expect(form.slice(4, 9)).toEqual([
    "TEXTAREA Bill to",
    "BUTTON Add line",
    "INPUT Description",
    "INPUT Quantity",
    "INPUT Unit price",
  ]);
  expect(form[9]).toMatch(/^BUTTON Remove /);

  // An issued one, which has no form.
  await page.goto(`/invoices/${issued.id}`);
  await expect(page.getByLabel(/^Invoice INV-\d{4}, page 1 of/)).toBeVisible();
  await menu.focus();
  expect([...(await tabThrough(page, 3))]).toEqual([
    "BUTTON Download PDF",
    "BUTTON Void invoice",
    "BUTTON Record payment",
  ]);
});

/** How many lines each element's text takes up. */
function linesOf(elements: Locator) {
  return elements.evaluateAll((found) =>
    found.map((element) => {
      const tops = new Set<number>();
      for (const node of element.childNodes) {
        if (node.nodeType !== Node.TEXT_NODE) continue;
        const range = document.createRange();
        range.selectNodeContents(node);
        for (const rect of range.getClientRects()) tops.add(Math.round(rect.top));
      }
      return tops.size;
    }),
  );
}

test("the top bar stays on one line at 1280 by 720, even with the widest date", async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 10, 30, 12, 0) });
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto("/products");
  const bar = page.getByRole("banner");
  await expect(bar).toContainText("Nov 30, 2026");
  await expect(bar.getByRole("button", { name: `Menu for ${SIGNED_IN.name}` })).toBeVisible();

  expect((await bar.boundingBox())!.height).toBe(56);
  // One line for each section's link, however many sections there are.
  expect(await linesOf(bar.getByRole("navigation", { name: "Sections" }).getByRole("link"))).toEqual(
    SECTIONS.map(() => 1),
  );
  const date = bar.getByText("Nov 30, 2026");
  expect(await linesOf(date)).toEqual([1]);
  for (const part of [
    bar.getByRole("navigation", { name: "Sections" }),
    bar.getByRole("combobox"),
    date,
    bar.getByRole("button", { name: `Menu for ${SIGNED_IN.name}` }),
  ]) {
    const box = (await part.boundingBox())!;
    const barBox = (await bar.boundingBox())!;
    expect(box.y).toBeGreaterThanOrEqual(barBox.y);
    expect(box.y + box.height).toBeLessThanOrEqual(barBox.y + barBox.height);
    expect(box.x + box.width).toBeLessThanOrEqual(barBox.x + barBox.width);
  }
});

test("the Company settings form can be tabbed through in order, with a focus ring on each box", async ({ page }) => {
  await openSettings(page);
  await page
    .getByRole("banner")
    .getByRole("button", { name: `Menu for ${SIGNED_IN.name}` })
    .focus();
  // The date is one box, though Tab stops on its month, its day, its year and its calendar.
  const reached = [...(await tabThrough(page, 20))];
  expect(reached).toEqual([
    "INPUT Company name",
    "TEXTAREA Address",
    "INPUT Email",
    "INPUT Phone",
    "INPUT Opening balance",
    "INPUT Balance date",
    "INPUT Tax label",
    "INPUT Tax rate",
    "INPUT Payment terms",
    "INPUT Quote prefix",
    "INPUT Invoice prefix",
    // The three designs are one stop, on the one that's chosen. The arrow keys move between them.
    "INPUT ModernA band of your color across the top.",
    "INPUT Pick an accent color",
    "INPUT Accent color",
    "INPUT Choose file",
    "BUTTON Remove logo",
    "BUTTON Save settings",
  ]);
});

/** Opens the dashboard from another screen and records the revenue line on every frame while it mounts. */
async function lineFrames(page: Page) {
  await page.goto("/deals");
  await expect(page.locator("tbody tr").first()).toBeVisible();
  const frames = page.evaluate(
    () =>
      new Promise<string[]>((resolve) => {
        const seen = new Set<string>();
        const start = performance.now();
        const sample = () => {
          const line = document.querySelector('[aria-label="Revenue won"] .recharts-line-curve');
          if (line) seen.add(line.getAttribute("stroke-dasharray") ?? "none");
          if (performance.now() - start < 2500) requestAnimationFrame(sample);
          else resolve([...seen]);
        };
        requestAnimationFrame(sample);
      }),
  );
  await page.getByRole("navigation", { name: "Sections" }).getByRole("link", { name: "Dashboard" }).click();
  return frames;
}

test("the revenue line draws in on load", async ({ page }) => {
  expect((await lineFrames(page)).length).toBeGreaterThan(1);
});

test("with reduced motion set, nothing animates", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  expect((await lineFrames(page)).length).toBe(1);

  await page.goto("/deals");
  await page.getByRole("button", { name: "Add deal" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  const running = await page.evaluate(
    () => document.getAnimations().filter((item) => item.playState === "running").length,
  );
  expect(running).toBe(0);
});

test("after the browser reports offline, a drag and a follow-up tick still save", async ({ page, request }) => {
  const { deal } = await addLinkedDeal(request, "Offline drag");
  await addActivity(request, { deal_id: deal.id, description: "Offline tick", follow_up_date: isoDay(-200) });

  await page.goto("/pipeline");
  await expect(card(page, "Offline drag")).toBeVisible();
  // Only the browser's report changes: the backend is still there on this computer,
  // and that's exactly what TanStack Query would otherwise wrongly pause for.
  await page.evaluate(() => window.dispatchEvent(new Event("offline")));

  await dropAtEnd(page, "Offline drag", "qualified");
  await expect(column(page, "qualified").locator('[data-deal="Offline drag"]')).toBeVisible();
  await expect.poll(async () => (await (await request.get(`/api/deals/${deal.id}`)).json()).stage).toBe("qualified");

  await page.getByRole("navigation", { name: "Sections" }).getByRole("link", { name: "Dashboard" }).click();
  await page.getByTestId("follow-up").filter({ hasText: "Offline tick" }).getByRole("checkbox").click();
  await expect
    .poll(async () => {
      const timeline = await (await request.get(`/api/deals/${deal.id}/timeline`)).json();
      return timeline.entries.find((entry: { description: string }) => entry.description === "Offline tick")
        .follow_up_done;
    })
    .toBe(true);
});

test("the run uses the installed Chrome", async ({ page, browser, browserName }) => {
  expect(browserName).toBe("chromium");
  await page.goto("/");
  const brands = await page.evaluate(() =>
    (navigator as Navigator & { userAgentData: { brands: { brand: string }[] } }).userAgentData.brands.map(
      (item) => item.brand,
    ),
  );
  expect(brands).toContain("Google Chrome");
  expect(browser.version()).toMatch(/^\d+\./);
});

test.describe("a tab left open past midnight", () => {
  const PAST_MIDNIGHT = "03:00";

  function shownDate(offsetDays: number) {
    const day = new Date();
    day.setDate(day.getDate() + offsetDays);
    return day.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  }

  /** Only the browser's clock moves, so the backend stays on today, as it does before midnight. */
  async function openBeforeMidnight(page: Page, path: string) {
    const tonight = new Date();
    tonight.setHours(23, 58, 0, 0);
    await page.clock.install({ time: tonight });
    await page.goto(path);
    await expect(page.getByRole("banner")).toContainText(shownDate(0));
  }

  test("the top bar and a pipeline card move on by themselves", async ({ page, request }) => {
    await addLinkedDeal(request, "Due on the board", { close_date: isoDay() });
    await openBeforeMidnight(page, "/pipeline");
    await expect(card(page, "Due on the board")).toBeVisible();
    await expect(card(page, "Due on the board").getByText("Late")).toHaveCount(0);

    await page.clock.fastForward(PAST_MIDNIGHT);

    await expect(page.getByRole("banner")).toContainText(shownDate(1));
    await expect(card(page, "Due on the board").getByText("Late")).toBeVisible();
  });

  test("the deals table moves on by itself", async ({ page, request }) => {
    await addLinkedDeal(request, "Due in the table", { close_date: isoDay() });
    await openBeforeMidnight(page, "/deals?q=Due%20in%20the%20table");
    const row = page.getByRole("row", { name: /Due in the table/ });
    await expect(row).toBeVisible();
    await expect(row.getByText("Late")).toHaveCount(0);

    await page.clock.fastForward(PAST_MIDNIGHT);

    await expect(row.getByText("Late")).toBeVisible();
  });

  test("a deal's page and its timeline move on by themselves", async ({ page, request }) => {
    const { deal } = await addLinkedDeal(request, "Due on its page", { close_date: isoDay() });
    await addActivity(request, { deal_id: deal.id, description: "Ring them back", follow_up_date: isoDay() });
    await openBeforeMidnight(page, `/deals/${deal.id}`);
    await expect(page.getByText("Ring them back")).toBeVisible();
    await expect(page.getByText("Late", { exact: true })).toHaveCount(0);
    await expect(page.getByText("Overdue", { exact: true })).toHaveCount(0);

    await page.clock.fastForward(PAST_MIDNIGHT);

    await expect(page.getByText("Late", { exact: true })).toBeVisible();
    await expect(page.getByText("Overdue", { exact: true })).toBeVisible();
  });

  test("the dashboard reads its figures again", async ({ page }) => {
    await openBeforeMidnight(page, "/");
    await expect(page.getByTestId("summary")).toBeVisible();

    const reading = page.waitForRequest((sent) => new URL(sent.url()).pathname === "/api/dashboard");
    await page.clock.fastForward(PAST_MIDNIGHT);

    await reading;
  });

  test("the Money section and the Invoices table read their figures again", async ({ page }) => {
    await openBeforeMidnight(page, "/");
    await expect(page.getByRole("region", { name: "Customers owe us" })).toBeVisible();
    await expect(page.getByRole("region", { name: "Cash flow" })).toBeVisible();
    const readings = ["/api/invoices/money", "/api/cash-flow"].map((path) =>
      page.waitForRequest((sent) => new URL(sent.url()).pathname === path),
    );
    await page.clock.fastForward(PAST_MIDNIGHT);
    await Promise.all(readings);

    await page.clock.setSystemTime(new Date().setHours(23, 58, 0, 0));
    await page.getByRole("navigation", { name: "Sections" }).getByRole("link", { name: "Invoices" }).click();
    await expect(page.locator("tbody tr").first()).toBeVisible();
    const invoices = page.waitForRequest((sent) => new URL(sent.url()).pathname === "/api/invoices");
    await page.clock.fastForward(PAST_MIDNIGHT);
    await invoices;
  });

  test("a laptop waking the next morning catches up when its window is used", async ({ page, request }) => {
    await addLinkedDeal(request, "Due before the laptop slept", { close_date: isoDay() });
    await openBeforeMidnight(page, "/pipeline");
    await expect(card(page, "Due before the laptop slept")).toBeVisible();

    // The clock jumps and no timer runs, which is what sleeping looks like to the page.
    const morning = new Date();
    morning.setDate(morning.getDate() + 1);
    morning.setHours(8, 0, 0, 0);
    await page.clock.setSystemTime(morning);
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));

    await expect(page.getByRole("banner")).toContainText(shownDate(1));
    await expect(card(page, "Due before the laptop slept").getByText("Late")).toBeVisible();
  });
});
