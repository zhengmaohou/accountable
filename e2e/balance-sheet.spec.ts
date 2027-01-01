import type { APIRequestContext, Page } from "@playwright/test";

import { expect, test } from "./fixtures";
import { addIssuedInvoice, isoDay, resetToSampleData } from "./helpers";

// The Balance sheet page (Z1 to Z21), on the sample data.

test.describe.configure({ mode: "serial" });
test.beforeAll(resetToSampleData);

type Stop = Record<string, string> & { on: string };
type Entry = { id: number; lines: { counted_in: string; debit_cents: number; credit_cents: number }[] };

const FIGURES = [
  ["Cash", "cash"],
  ["Receivable", "receivable"],
  ["Payable", "payable"],
  ["Tax payable", "tax_payable"],
  ["Owner's equity", "owners_equity"],
  ["Profit to date", "profit"],
] as const;

const SEA_GREEN = "rgb(6, 214, 160)";
const INK = { light: "rgb(7, 59, 76)", dark: "rgb(205, 216, 219)" };

const slider = (page: Page) => page.getByRole("slider", { name: "As of" });
const asOf = (page: Page) => page.getByText(/^As of /);
const chart = (page: Page) => page.getByRole("img", { name: /^Bars of/ });
const segments = (page: Page) => chart(page).locator("path.recharts-rectangle[fill^='var(']");
const columns = (page: Page) => page.getByRole("region", { name: "Figures" });

/** An amount as the page writes it, from whole cents as digits. */
function money(digits: string) {
  const cents = BigInt(digits);
  const size = cents < 0n ? -cents : cents;
  const rest = String(size % 100n).padStart(2, "0");
  return `${cents < 0n ? "-" : ""}$${(size / 100n).toLocaleString("en-US")}.${rest}`;
}

/** A stop's date as the page writes it. */
function written(day: string) {
  const options = { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" } as const;
  return new Date(`${day}T00:00:00Z`).toLocaleDateString("en-US", options);
}

async function stopsOf(request: APIRequestContext) {
  const reply = await request.get("/api/accounting/balance-sheet");
  expect(reply.ok()).toBe(true);
  return ((await reply.json()) as { stops: Stop[] }).stops;
}

async function openSheet(page: Page) {
  await page.goto("/accounting/balance-sheet");
  await expect(segments(page).first()).toBeVisible();
}

/** Each bar's height on screen, its gaps included, the left bar first. */
async function barHeights(page: Page) {
  const boxes = await segments(page).evaluateAll((paths) =>
    paths.map((path) => {
      const { x, top, bottom } = path.getBoundingClientRect();
      return { x: Math.round(x), top, bottom };
    }),
  );
  const lefts = [...new Set(boxes.map((box) => box.x))].sort((a, b) => a - b);
  return lefts.map((left) => {
    const own = boxes.filter((box) => box.x === left);
    return Math.max(...own.map((box) => box.bottom)) - Math.min(...own.map((box) => box.top));
  });
}

test("from the top bar, every stop shows the books' balances on its date, balanced, with nothing at zero", async ({
  page,
  request,
}) => {
  const stops = await stopsOf(request);
  expect(stops).toHaveLength(12);
  await page.goto("/");
  await page.getByRole("navigation", { name: "Sections" }).getByRole("link", { name: "Accounting" }).click();
  await page.getByRole("navigation", { name: "Reports" }).getByRole("link", { name: "Balance sheet" }).click();
  await expect(asOf(page)).toHaveText(`As of ${written(stops[11].on)} (today)`);

  for (const [place, stop] of stops.entries()) {
    await slider(page).fill(String(place));
    await expect(asOf(page)).toContainText(written(stop.on));
    const reply = await request.get(`/api/accounting/balances?on=${stop.on}`);
    const { accounts } = (await reply.json()) as { accounts: { account: string; balance_cents: string }[] };
    const balance = Object.fromEntries(accounts.map((each) => [each.account, BigInt(each.balance_cents)]));
    const expenses = accounts
      .filter(({ account }) => account.startsWith("expense_"))
      .reduce((total, { balance_cents }) => total + BigInt(balance_cents), 0n);
    for (const [label, key] of FIGURES) {
      const value = key === "profit" ? balance.revenue - expenses : balance[key];
      expect(value, `${label} on ${stop.on}`).not.toBe(0n);
      await expect(columns(page).getByRole("button", { name: `${label} ${money(String(value))}` })).toBeVisible();
    }
    expect(stop.owned_cents).toBe(stop.owed_cents);
    for (const total of ["Total owned", "Total owed and owner's"]) {
      await expect(columns(page).getByRole("button", { name: `${total} ${money(stop.owned_cents)}` })).toBeVisible();
    }
    await expect(page.getByText("Balanced", { exact: true })).toBeVisible();
  }
});

test("the keyboard moves the stops with the focus ring on the knob, and so does a click on the track", async ({
  page,
  request,
}) => {
  const stops = await stopsOf(request);
  await openSheet(page);
  const unfocused = await slider(page).screenshot();
  await slider(page).focus();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Shift+Tab");
  await expect(slider(page)).toBeFocused();
  // The ring is drawn on the knob, a part of the input whose styles a script can't read, so it's seen.
  expect((await slider(page).screenshot()).equals(unfocused)).toBe(false);

  for (const [key, place] of [
    ["ArrowLeft", 10],
    ["ArrowDown", 9],
    ["ArrowRight", 10],
    ["ArrowUp", 11],
    ["Home", 0],
    ["End", 11],
  ] as const) {
    await page.keyboard.press(key);
    await expect(slider(page)).toHaveValue(String(place));
    await expect(slider(page)).toHaveAttribute("aria-valuetext", written(stops[place].on));
  }

  const box = (await slider(page).boundingBox())!;
  await page.mouse.click(box.x + 10, box.y + box.height / 2);
  await expect(slider(page)).toHaveValue("0");
  await expect(asOf(page)).toHaveText(`As of ${written(stops[0].on)}`);
});

test("the two bars are level at every stop, in the brand's colors in both modes, with a tooltip", async ({ page }) => {
  await openSheet(page);
  for (let place = 0; place < 12; place += 1) {
    await slider(page).fill(String(place));
    await expect(slider(page)).toHaveValue(String(place));
    const [left, right] = await barHeights(page);
    expect(Math.abs(left - right), `stop ${place}`).toBeLessThan(1);
  }

  for (const [theme, mode] of [
    ["Light", "light"],
    ["Dark", "dark"],
  ] as const) {
    await page.getByRole("button", { name: /^Menu( for .+)?$/ }).click();
    await page.getByRole("menuitemradio", { name: theme }).click();
    await expect(page.getByRole("menu")).toHaveCount(0);
    await expect(chart(page).locator("path[fill='var(--color-sea-green)']")).toHaveCSS("fill", SEA_GREEN);
    await expect(chart(page).locator("path[fill='var(--color-ink)']")).toHaveCSS("fill", INK[mode]);
  }

  await chart(page).locator("path[fill='var(--color-sea-green)']").hover();
  const tip = chart(page).locator(".recharts-tooltip-wrapper");
  await expect(tip.getByRole("listitem").filter({ hasText: "Cash" })).toBeVisible();
  await expect(tip.getByText(/^Total/)).toBeVisible();
});

/** Every entry up to the day on these accounts, as the API gives them, 500 at a time. */
async function entriesUpTo(request: APIRequestContext, accounts: string[], day: string) {
  const asked = accounts.map((account) => `account=${account}`).join("&");
  const found: Entry[] = [];
  for (;;) {
    const reply = await request.get(`/api/accounting/entries?${asked}&to=${day}&limit=500&offset=${found.length}`);
    const page = (await reply.json()) as { total: number; entries: Entry[] };
    found.push(...page.entries);
    if (found.length >= page.total) return found;
  }
}

/** What each entry adds to a figure that's on the owned side, as the dialog writes it. */
function changes(entries: Entry[], accounts: string[]) {
  return entries.map((entry) =>
    money(
      String(
        entry.lines
          .filter((line) => accounts.includes(line.counted_in))
          .reduce((total, line) => total + line.debit_cents - line.credit_cents, 0),
      ),
    ),
  );
}

test("a figure and a total open their entries up to the day, all of them, and a link opens its record", async ({
  page,
  request,
}) => {
  // Enough payments on today that the Cash account has more than one page of entries.
  const { invoice } = await addIssuedInvoice(request, "Balance Co", 100_000);
  for (let number = 0; number < 101; number += 1) {
    const paid = await request.post(`/api/invoices/${invoice.id}/payments`, {
      data: { paid_on: isoDay(), amount_cents: 100, method: "card" },
    });
    expect(paid.ok()).toBe(true);
  }
  await openSheet(page);
  for (const [button, accounts] of [
    [/^Cash /, ["cash"]],
    [/^Total owned /, ["cash", "receivable"]],
  ] as const) {
    const expected = await entriesUpTo(request, [...accounts], isoDay());
    await columns(page).getByRole("button", { name: button }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByText(`${expected.length} entries`)).toBeVisible();
    const rows = dialog.getByRole("listitem");
    for (let shown = 100; shown < expected.length; shown += 100) {
      await expect(rows).toHaveCount(shown);
      await dialog.getByRole("button", { name: "Show more" }).click();
    }
    await expect(rows).toHaveCount(expected.length);
    await expect(dialog.getByRole("button", { name: "Show more" })).toHaveCount(0);
    await expect(rows.locator("span.num")).toHaveText(changes(expected, [...accounts]));
    await page.keyboard.press("Escape");
    await expect(columns(page).getByRole("button", { name: button })).toBeFocused();
  }

  await columns(page)
    .getByRole("button", { name: /^Cash / })
    .click();
  await page
    .getByRole("dialog")
    .getByRole("link", { name: String(invoice.number) })
    .first()
    .click();
  await expect(page).toHaveURL(new RegExp(`/invoices/${invoice.id}$`));
});

test("a payment recorded elsewhere shows after the page is read again, moving Receivable to Cash", async ({
  page,
  request,
}) => {
  const { invoice } = await addIssuedInvoice(request, "Reread Co", 50_000);
  const before = (await stopsOf(request))[11];
  await openSheet(page);
  await expect(columns(page).getByRole("button", { name: `Cash ${money(before.cash_cents)}` })).toBeVisible();

  const paid = await request.post(`/api/invoices/${invoice.id}/payments`, {
    data: { paid_on: isoDay(), amount_cents: 20_000, method: "card" },
  });
  expect(paid.ok()).toBe(true);
  await page.reload();

  for (const [label, key, change] of [
    ["Cash", "cash_cents", 20_000n],
    ["Receivable", "receivable_cents", -20_000n],
  ] as const) {
    const now = money(String(BigInt(before[key]) + change));
    await expect(columns(page).getByRole("button", { name: `${label} ${now}` })).toBeVisible();
  }
});

test("at 1440 by 900 the page fits without scrolling", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openSheet(page);
  await expect(page.getByText("Balanced", { exact: true })).toBeVisible();
  const over = await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight);
  expect(over).toBeLessThanOrEqual(0);
});

test("the slider's labels stay inside its track and clear of the knob's focus ring", async ({ page }) => {
  await openSheet(page);
  const track = (await slider(page).boundingBox())!;
  const first = (await page
    .getByText(/^[A-Z][a-z]{2}$/)
    .first()
    .boundingBox())!;
  const last = (await page.getByText("Today", { exact: true }).boundingBox())!;
  expect(first.x).toBeGreaterThanOrEqual(track.x);
  expect(last.x + last.width).toBeLessThanOrEqual(track.x + track.width);
  // The ring reaches 4px past the knob, which is as tall as the slider.
  expect(last.y).toBeGreaterThanOrEqual(track.y + track.height + 4);
});

test("the money axis starts at $0, with its line under the bars", async ({ page }) => {
  await openSheet(page);
  await expect(chart(page).getByText("$0", { exact: true })).toBeVisible();
  await expect(chart(page).locator(".recharts-cartesian-grid-horizontal line")).toHaveCount(3);
});

test("the entries' scrollbar is in the line color", async ({ page }) => {
  await openSheet(page);
  await columns(page)
    .getByRole("button", { name: /^Total owned / })
    .click();
  const list = page.getByRole("dialog").getByRole("list").locator("..");
  await expect(list).toHaveCSS("scrollbar-width", "thin");
  await expect(list).toHaveCSS("scrollbar-color", "rgb(205, 216, 219) rgba(0, 0, 0, 0)");
});
