import { act, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { mockApi, renderApp } from "../test-utils";
import { CATEGORIES } from "./bills";
import { MoneySection } from "./MoneySection";
import type { Bill, MonthSpending, Summary } from "./queries";

const SUMMARY = "GET /bills/summary";
const FAILED = { status: 500, body: { detail: "Something went wrong." } };
const NOTHING = { total_cents: 0, count: 0 };
const LABELS = ["Nov", "Dec", "Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct"];

/** jsdom lays nothing out, so this reports every watched element at one size, for the spending chart. */
class SizedObserver implements ResizeObserver {
  constructor(private report: ResizeObserverCallback) {}
  observe(target: Element) {
    const contentRect = new DOMRectReadOnly(0, 0, 700, 240);
    this.report([{ target, contentRect, borderBoxSize: [], contentBoxSize: [], devicePixelContentBoxSize: [] }], this);
  }
  unobserve() {}
  disconnect() {}
}

function month(index: number, spent: Partial<Record<string, number>> = {}): MonthSpending {
  const amounts = Object.fromEntries(CATEGORIES.map(({ key }) => [key, spent[key] ?? 0]));
  const total_cents = Object.values(amounts).reduce((sum, cents) => sum + cents, 0);
  const key = index < 2 ? `2025-${11 + index}` : `2026-${String(index - 1).padStart(2, "0")}`;
  return { month: key, label: LABELS[index], total_cents, ...amounts } as MonthSpending;
}

function months(spent: Partial<Record<string, number>> = {}) {
  return LABELS.map((_label, index) => month(index, index === 11 ? spent : {}));
}

function due(id: number, due_date: string, total_cents: number): Bill {
  return {
    id,
    organization_id: 7,
    organization_name: "Lumen Stack",
    number: `LS-${id}`,
    bill_date: "2026-10-01",
    due_date,
    amount_cents: total_cents,
    tax_cents: 0,
    total_cents,
    category: "software",
    notes: null,
    paid_on: null,
  };
}

// The figures alone. Most tests don't need the charts drawn, which takes several times as long.
const FIGURES: Summary = {
  today: "2026-10-31",
  owed: { total_cents: 1842055, count: 9 },
  overdue: { total_cents: 231000, count: 3 },
  due_soon: { total_cents: 987000, count: 5 },
  due: [],
  months: months(),
};
const FULL: Summary = {
  ...FIGURES,
  due: [due(1, "2026-11-07", 136094)],
  months: months({ software: 136094, travel: 4950 }),
};
const EMPTY: Summary = {
  today: "2026-10-31",
  owed: NOTHING,
  overdue: NOTHING,
  due_soon: NOTHING,
  due: [],
  months: months(),
};

// Today is October 31, 2026.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 9, 31, 12, 0) });
  vi.stubGlobal("ResizeObserver", SizedObserver);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** The bills' part, inside the section the dashboard draws for it, whose heading is the dashboard's to test (H10). */
async function showMoney(summary: Summary | (() => unknown) = FIGURES) {
  const calls = mockApi({ [SUMMARY]: summary });
  renderApp(
    <section aria-label="Money">
      <MoneySection />
    </section>,
  );
  const section = within(await screen.findByRole("region", { name: "Money" }));
  return { calls, section };
}

async function panel(name: string) {
  return within(await screen.findByRole("region", { name }));
}

/** Where the link with these words goes. */
async function goesTo(panelName: string, words: string) {
  return (await (await panel(panelName)).findByRole("link", { name: words })).getAttribute("href");
}

describe("the bills' part of the dashboard's Money section", () => {
  it("leaves the section's heading to the dashboard, and names its own panels a level below it", async () => {
    const { section } = await showMoney(FULL);
    expect((await section.findAllByRole("heading")).map((heading) => [heading.tagName, heading.textContent])).toEqual([
      ["H3", "We owe suppliers"],
      ["H4", "Due in the next 30 days"],
      ["H3", "Spending by category"],
    ]);
  });

  it("leads with what we owe, how much of it is overdue and how much is due soon, each linking to the Bills table", async () => {
    await showMoney(FULL);
    expect(await goesTo("We owe suppliers", "$18,420.55")).toBe("/bills?status=unpaid");
    expect(await goesTo("We owe suppliers", "$2,310.00 overdue on 3 bills")).toBe("/bills?status=overdue");
    expect(await goesTo("We owe suppliers", "$9,870.00 on 5 bills")).toBe("/bills?status=unpaid");
    expect((await panel("We owe suppliers")).getByText("9 unpaid bills")).toBeTruthy();
  });

  it("says one bill, not one bills", async () => {
    const one = { total_cents: 4950, count: 1 };
    await showMoney({ ...FULL, owed: one, overdue: one, due_soon: one });
    const owed = await panel("We owe suppliers");
    expect(owed.getByText("1 unpaid bill")).toBeTruthy();
    expect(owed.getByRole("link", { name: "$49.50 overdue on 1 bill" })).toBeTruthy();
    expect(owed.getByRole("link", { name: "$49.50 on 1 bill" })).toBeTruthy();
  });

  it("holds the timeline under what we owe, and the spending chart in a panel of its own", async () => {
    await showMoney(FULL);
    const owed = await panel("We owe suppliers");
    expect(owed.getByRole("link", { name: /^Lumen Stack, bill LS-1,/ }).getAttribute("href")).toBe("/bills/1");

    const spending = await panel("Spending by category");
    expect(spending.getByRole("img", { name: /^Spending by category for the last 12 months/ })).toBeTruthy();
    expect(spending.getByRole("table")).toBeTruthy();
  });

  it("heads the spending chart with this month's total and last month's beside it", async () => {
    const both = LABELS.map((_label, index) =>
      month(index, { office: index === 10 ? 385000 : index === 11 ? 4950 : 0 }),
    );
    await showMoney({ ...FIGURES, months: both });
    const spending = await panel("Spending by category");
    expect(spending.getByTestId("this-month").textContent).toBe("$49.50 in October");
    expect(spending.getByTestId("last-month").textContent).toBe("September $3,850.00");
  });
});

describe("the bills' part of Money with nothing to show", () => {
  it("reads $0.00 with its own words for none, and divides nothing by zero", async () => {
    await showMoney(EMPTY);
    const owed = await panel("We owe suppliers");
    expect(await goesTo("We owe suppliers", "$0.00")).toBe("/bills?status=unpaid");
    expect(owed.getByText("No unpaid bills")).toBeTruthy();
    expect(owed.getAllByRole("link")).toHaveLength(1);
    expect(document.body.textContent).not.toMatch(/NaN|Infinity|undefined/);
  });

  it("says when no bills are due, in place of the timeline", async () => {
    await showMoney(EMPTY);
    expect((await panel("We owe suppliers")).getByText("No bills due in the next 30 days.")).toBeTruthy();
  });

  it("says none is overdue while something is owed", async () => {
    await showMoney({ ...FULL, overdue: NOTHING });
    const owed = await panel("We owe suppliers");
    expect(owed.getByText("None overdue")).toBeTruthy();
    expect(owed.queryByRole("link", { name: /overdue/ })).toBeNull();
  });

  it("says spending will show once there's a bill, in place of the chart", async () => {
    await showMoney(EMPTY);
    const spending = await panel("Spending by category");
    expect(spending.getByText("Spending will show here once you've added a bill.")).toBeTruthy();
    expect(spending.getByTestId("this-month").textContent).toBe("$0.00 in October");
    expect(spending.queryByRole("img")).toBeNull();
  });

  it("keeps the chart when only an earlier month has spending", async () => {
    const earlier = LABELS.map((_label, index) => month(index, index === 2 ? { office: 385000 } : {}));
    await showMoney({ ...EMPTY, months: earlier });
    expect((await panel("Spending by category")).getByRole("img")).toBeTruthy();
  });
});

describe("a Money section that can't be read", () => {
  it("says so in its place, and Try again reads it", async () => {
    let broken = true;
    const { section } = await showMoney(() => (broken ? FAILED : { body: FIGURES }));
    expect((await section.findByRole("alert")).textContent).toContain("Couldn't load this.");
    expect(section.queryByRole("region", { name: "We owe suppliers" })).toBeNull();

    broken = false;
    fireEvent.click(section.getByRole("button", { name: "Try again" }));
    expect(await goesTo("We owe suppliers", "$18,420.55")).toBe("/bills?status=unpaid");
  });
});

describe("the Money section left open overnight", () => {
  it("reads its figures again when the day changes, because the backend worked them out for one day", async () => {
    let today = "2026-10-31";
    const { calls } = await showMoney(() => ({
      body: { ...FIGURES, today, overdue: { total_cents: today === "2026-10-31" ? 231000 : 367094, count: 3 } },
    }));
    const owed = await panel("We owe suppliers");
    expect(owed.getByRole("link", { name: "$2,310.00 overdue on 3 bills" })).toBeTruthy();
    expect(calls).toHaveLength(1);

    today = "2026-11-01";
    vi.setSystemTime(new Date(2026, 10, 1, 0, 2));
    act(() => {
      window.dispatchEvent(new Event("focus"));
    });

    await owed.findByRole("link", { name: "$3,670.94 overdue on 3 bills" });
    expect(calls).toHaveLength(2);
  });
});
