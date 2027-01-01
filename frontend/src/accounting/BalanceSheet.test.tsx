import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { mockApi, renderApp, type Call } from "../test-utils";
import { BalanceSheet } from "./pages/BalanceSheet";
import { AT_TODAY, DAYS, TODAY, sheet, sizeTheChart, stop } from "./test-balance-sheet";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: TODAY });
  sizeTheChart();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function show(reply: unknown = sheet()) {
  const calls = mockApi({ "GET /accounting/balance-sheet": reply });
  const view = renderApp(<BalanceSheet />);
  await screen.findByRole("slider", { name: "As of" });
  return { calls, ...view };
}

const slider = () => screen.getByRole<HTMLInputElement>("slider", { name: "As of" });
const choose = (place: number) => fireEvent.change(slider(), { target: { value: String(place) } });
const owned = () => within(screen.getByRole("region", { name: "What the business owns" }));
const owed = () => within(screen.getByRole("region", { name: "What it owes and what belongs to the owner" }));
const rows = (side: ReturnType<typeof owned>) => side.getAllByRole("button").map((button) => button.textContent);
const reads = (calls: Call[]) => calls.filter((call) => call.path === "/accounting/balance-sheet").length;

/** The drawn segments in an account's color, each with its left edge and height. */
function segments(color: string) {
  const paths = document.querySelectorAll(`path.recharts-rectangle[fill="var(--color-${color})"]`);
  return [...paths].map((path) => ({ x: Number(path.getAttribute("x")), height: Number(path.getAttribute("height")) }));
}

/** The height of each bar, its 2px gaps included, by its left edge, the left bar first. */
function barHeights() {
  const bars = new Map<number, number[]>();
  for (const path of document.querySelectorAll("path.recharts-rectangle[fill]")) {
    const x = Number(path.getAttribute("x"));
    bars.set(x, [...(bars.get(x) ?? []), Number(path.getAttribute("height"))]);
  }
  return [...bars.entries()]
    .sort(([a], [b]) => a - b)
    .map(([, heights]) => heights.reduce((total, height) => total + height, 2 * (heights.length - 1)));
}

function axis() {
  return [...document.querySelectorAll(".recharts-cartesian-axis-tick-value")].map((tick) => tick.textContent);
}

describe("the balance sheet", () => {
  it("opens at today with the six figures, both totals and Balanced", async () => {
    await show();
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("Balance sheet");
    expect(screen.getByText(/^As of/).textContent).toBe("As of Dec 31, 2026 (today)");
    expect(slider().value).toBe("11");
    expect(rows(owned())).toEqual(["Cash $98,120.00", "Receivable $48,250.00", "Total $146,370.00"]);
    expect(rows(owed())).toEqual([
      "Payable $24,310.00",
      "Tax payable $18,904.50",
      "Owner's equity $40,000.00",
      "Profit to date $63,155.50",
      "Total $146,370.00",
    ]);
    expect(screen.getByRole("status").textContent).toBe("Balanced");
  });

  it("changes the date, figures, totals and bars with the slider, with no new request", async () => {
    const { calls } = await show();
    const before = segments("sea-green")[0].height;

    choose(10);

    expect(screen.getByText(/^As of/).textContent).toBe("As of Nov 30, 2026");
    expect(slider().getAttribute("aria-valuetext")).toBe("Nov 30, 2026");
    expect(rows(owned())).toEqual(["Cash $1,000.00", "Receivable $0.00", "Total $1,000.00"]);
    expect(segments("sea-green")[0].height).toBeLessThan(before);
    expect(reads(calls)).toBe(1);
  });

  it("names every stop's month under the slider, and Today for the last", async () => {
    await show();
    const labels = slider().nextElementSibling!.textContent;
    expect(labels).toBe("JanFebMarAprMayJunJulAugSepOctNovToday");
  });

  it.each([
    [12_000, "What the business owns is $120.00 more than the other side."],
    [-12_000, "The other side is $120.00 more than what the business owns."],
  ])("says plainly when a stop is out by %i cents", async (difference, words) => {
    await show(sheet({ "2026-12-31": { cash: 100_000 + difference, owners_equity: 100_000 } }));
    expect(screen.getByRole("status").textContent).toBe(`The two sides don't balance. ${words}`);
    choose(10);
    expect(screen.getByRole("status").textContent).toBe("Balanced");
  });

  it("keeps a minus sign in the column, and draws the amount on the other side at the same height", async () => {
    await show(sheet({ "2026-12-31": { cash: -50_000, receivable: 150_000, payable: 200_000, profit: -100_000 } }));
    expect(rows(owned())[0]).toBe("Cash -$500.00");
    expect(rows(owed())[3]).toBe("Profit to date -$1,000.00");
    // Profit to date's segment stands over the left bar, with Receivable, and Cash's over the right, with Payable.
    const [receivable] = segments("marigold");
    const [payable] = segments("coral");
    expect(segments("ink")[0].x).toBe(receivable.x);
    expect(segments("sea-green")[0].x).toBe(payable.x);
    expect(receivable.x).toBeLessThan(payable.x);
    const [left, right] = barHeights();
    expect(left).toBeCloseTo(right);
  });

  it("stands equal totals at one height with segments too small to see", async () => {
    const tiny = { cash: 10_000_000, payable: 1, tax_payable: 1, owners_equity: 9_999_997, profit: 1 };
    await show(sheet({ "2026-12-31": tiny }));
    const [left, right] = barHeights();
    expect(left).toBeCloseTo(right);
    // 4px drawn, over the 2px gap.
    expect(segments("cerulean")[0].height).toBeCloseTo(4);
  });

  it("keeps the same axis at every stop, and says when a stop has nothing", async () => {
    await show();
    const ticks = axis();
    expect(ticks).toEqual(["$0", "$100k", "$200k"]);
    choose(5);
    expect(axis()).toEqual(ticks);
    choose(0);
    expect(screen.getByText("Nothing in the books on Jan 31, 2026.")).toBeTruthy();
    expect(rows(owned())).toEqual(["Cash $0.00", "Receivable $0.00", "Total $0.00"]);
  });

  it("shows the day and the column's figures and total in the tooltip, then a figure drawn from the other side", async () => {
    await show(sheet({ "2026-12-31": { cash: -50_000, receivable: 150_000, payable: 200_000, profit: -100_000 } }));
    const chart = screen.getByRole("img", { name: /Bars of/ });
    fireEvent.mouseMove(within(chart).getByRole("application"), { clientX: 200, clientY: 100 });
    const tip = within(chart.querySelector<HTMLElement>(".recharts-tooltip-wrapper")!);
    expect(await tip.findByText("Dec 31, 2026")).toBeTruthy();
    const lists = () =>
      tip.getAllByRole("list").map((list) =>
        within(list)
          .getAllByRole("listitem")
          .map((item) => item.textContent),
      );
    expect(lists()).toEqual([
      ["Cash (below zero)-$500.00", "Receivable$1,500.00"],
      ["Profit to date (a loss)-$1,000.00"],
    ]);
    expect(tip.getByText(/^Total/).textContent).toBe("Total $1,000.00");

    fireEvent.mouseMove(within(chart).getByRole("application"), { clientX: 600, clientY: 100 });
    await waitFor(() =>
      expect(lists()).toEqual([
        ["Payable$2,000.00", "Profit to date (a loss)-$1,000.00"],
        ["Cash (below zero)-$500.00"],
      ]),
    );
    expect(tip.getByText(/^Total/).textContent).toBe("Total $1,000.00");
  });

  it("says a failed read so, with Try again (Z20)", async () => {
    mockApi({ "GET /accounting/balance-sheet": () => ({ status: 500, body: { detail: "Something went wrong." } }) });
    renderApp(<BalanceSheet />);
    expect(await screen.findByText("Couldn't load this.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
  });

  /** The day moves on and the page notices, as it does when its window gets focus. */
  async function nextDay(day: string, client: Awaited<ReturnType<typeof show>>["client"]) {
    vi.setSystemTime(new Date(`${day}T12:00`));
    act(() => void window.dispatchEvent(new Event("focus")));
    await waitFor(() => expect(client.isFetching()).toBe(0));
  }

  it.each([
    ["the chosen date", 2, "As of Apr 30, 2026"],
    // Dec 31 was today, and is now last month's end.
    ["a date that was today", 11, "As of Dec 31, 2026"],
  ])("stays on %s when the day changes", async (_what, place, shown) => {
    const later = [...DAYS.slice(1), "2027-01-01"].map((day) => stop(day, AT_TODAY));
    let reply = sheet();
    const { client, calls } = await show(() => ({ body: reply }));
    choose(place === 2 ? 3 : place);
    reply = { stops: later };
    await nextDay("2027-01-01", client);
    expect(reads(calls)).toBe(2);
    await waitFor(() => expect(screen.getByText(/^As of/).textContent).toBe(shown));
  });

  it("keeps the sheet and the chosen date when the new day's read fails, and after trying again", async () => {
    let answer: { status?: number; body: unknown } = { body: sheet() };
    const { client } = await show(() => answer);
    choose(3);
    answer = { status: 500, body: { detail: "Something went wrong." } };
    await nextDay("2027-01-01", client);
    expect(await screen.findByText("Couldn't refresh this, so it may be out of date.")).toBeTruthy();
    expect(screen.getByText(/^As of/).textContent).toBe("As of Apr 30, 2026");
    // The last stop was today, and is yesterday now.
    expect(slider().nextElementSibling!.textContent).toMatch(/NovDec$/);

    answer = { body: { stops: [...DAYS.slice(1), "2027-01-01"].map((day) => stop(day, AT_TODAY)) } };
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(rows(owned())[0]).toBe("Cash $98,120.00"));
    expect(screen.getByText(/^As of/).textContent).toBe("As of Apr 30, 2026");
  });

  it("reads again after a save, staying on the chosen date", async () => {
    let reply = sheet();
    const { client, calls } = await show(() => ({ body: reply }));
    choose(3);
    reply = sheet({ [DAYS[3]]: { cash: 777_700, owners_equity: 777_700 } });
    // What every save in the app does once it's done.
    await act(() => client.invalidateQueries());
    await waitFor(() => expect(rows(owned())[0]).toBe("Cash $7,777.00"));
    expect(reads(calls)).toBe(2);
    expect(screen.getByText(/^As of/).textContent).toBe("As of Apr 30, 2026");
  });

  it("goes to today when the chosen date is no longer a stop", async () => {
    const later = [...DAYS.slice(1), "2027-01-01"].map((day) => stop(day, AT_TODAY));
    let reply = sheet();
    const { client } = await show(() => ({ body: reply }));
    choose(0);
    reply = { stops: later };
    await nextDay("2027-01-01", client);
    await waitFor(() => expect(screen.getByText(/^As of/).textContent).toBe("As of Jan 1, 2027 (today)"));
  });
});
