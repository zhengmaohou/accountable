import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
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
  return { month: `m-${index}`, label: LABELS[index], total_cents, ...amounts } as MonthSpending;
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

// The three figures alone. Most tests don't need the charts drawn, which takes several times as long.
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

/** A figure as its label, its money, the words beside it and where it links. */
async function figure(label: string) {
  const link = (await screen.findByText(label, { selector: "a span" })).closest("a")!;
  return [...Array.from(link.children, (part) => part.textContent), link.getAttribute("href")];
}

describe("the dashboard's Money section", () => {
  it("leaves the section's heading to the dashboard, and names its own panels a level below it", async () => {
    const { section } = await showMoney();
    expect((await section.findAllByRole("heading")).map((heading) => [heading.tagName, heading.textContent])).toEqual([
      ["H3", "Bills due in the next 30 days"],
      ["H3", "Spending by category"],
    ]);
  });

  it("heads with three figures in dollars and cents, each with its count and its link to the Bills table", async () => {
    await showMoney();
    expect(await figure("What we owe")).toEqual([
      "What we owe",
      "$18,420.55",
      "9 unpaid bills",
      "/bills?status=unpaid",
    ]);
    expect(await figure("Overdue")).toEqual(["Overdue", "$2,310.00", "3 bills overdue", "/bills?status=overdue"]);
    expect(await figure("Due in the next 30 days")).toEqual([
      "Due in the next 30 days",
      "$9,870.00",
      "5 bills due",
      "/bills?status=unpaid",
    ]);
  });

  it("says one bill, not one bills", async () => {
    const one = { total_cents: 4950, count: 1 };
    await showMoney({ ...FIGURES, owed: one, overdue: one, due_soon: one });
    expect((await figure("What we owe"))[2]).toBe("1 unpaid bill");
    expect((await figure("Overdue"))[2]).toBe("1 bill overdue");
    expect((await figure("Due in the next 30 days"))[2]).toBe("1 bill due");
  });

  it("holds the timeline and the spending chart in panels named for what they show", async () => {
    const { section } = await showMoney(FULL);
    const timeline = within(await section.findByRole("region", { name: "Bills due in the next 30 days" }));
    expect(timeline.getByRole("heading", { level: 3, name: "Bills due in the next 30 days" })).toBeTruthy();
    expect(timeline.getByRole("link", { name: /^Lumen Stack, bill LS-1,/ }).getAttribute("href")).toBe("/bills/1");

    const spending = within(section.getByRole("region", { name: "Spending by category" }));
    expect(spending.getByRole("heading", { level: 3, name: "Spending by category" })).toBeTruthy();
    expect(spending.getByRole("img", { name: /^Spending by category for the last 12 months/ })).toBeTruthy();
    expect(spending.getByRole("table")).toBeTruthy();
  });
});

describe("the Money section with nothing to show", () => {
  it("reads $0.00 beside its own words for none, and divides nothing by zero", async () => {
    await showMoney(EMPTY);
    expect(await figure("What we owe")).toEqual(["What we owe", "$0.00", "No unpaid bills", "/bills?status=unpaid"]);
    expect((await figure("Overdue")).slice(1, 3)).toEqual(["$0.00", "None overdue"]);
    expect((await figure("Due in the next 30 days")).slice(1, 3)).toEqual(["$0.00", "None due"]);
    expect(document.body.textContent).not.toMatch(/NaN|Infinity|undefined/);
  });

  it("says when no bills are due, in place of the timeline", async () => {
    const { section } = await showMoney(EMPTY);
    const timeline = within(await section.findByRole("region", { name: "Bills due in the next 30 days" }));
    expect(timeline.getByText("No bills due in the next 30 days.")).toBeTruthy();
    expect(timeline.queryByRole("link")).toBeNull();
  });

  it("says spending will show once there's a bill, in place of the chart", async () => {
    const { section } = await showMoney(EMPTY);
    const spending = within(await section.findByRole("region", { name: "Spending by category" }));
    expect(spending.getByText("Spending will show here once you've added a bill.")).toBeTruthy();
    expect(spending.queryByRole("img")).toBeNull();
  });

  it("keeps the chart when only an earlier month has spending", async () => {
    const earlier = LABELS.map((_label, index) => month(index, index === 2 ? { office: 385000 } : {}));
    const { section } = await showMoney({ ...EMPTY, months: earlier });
    const spending = within(await section.findByRole("region", { name: "Spending by category" }));
    expect(spending.getByRole("img")).toBeTruthy();
  });
});

describe("a Money section that can't be read", () => {
  it("says so in its place, and Try again reads it", async () => {
    let broken = true;
    const { section } = await showMoney(() => (broken ? FAILED : { body: FIGURES }));
    expect((await section.findByRole("alert")).textContent).toContain("Couldn't load this.");
    expect(section.queryByText("What we owe")).toBeNull();

    broken = false;
    fireEvent.click(section.getByRole("button", { name: "Try again" }));
    expect((await figure("What we owe"))[1]).toBe("$18,420.55");
  });
});

describe("the Money section left open overnight", () => {
  it("reads its figures again when the day changes, because the backend worked them out for one day", async () => {
    let today = "2026-10-31";
    const { calls } = await showMoney(() => ({
      body: { ...FIGURES, today, overdue: { total_cents: today === "2026-10-31" ? 231000 : 367094, count: 3 } },
    }));
    expect((await figure("Overdue"))[1]).toBe("$2,310.00");
    expect(calls).toHaveLength(1);

    today = "2026-11-01";
    vi.setSystemTime(new Date(2026, 10, 1, 0, 2));
    act(() => {
      window.dispatchEvent(new Event("focus"));
    });

    await waitFor(async () => expect((await figure("Overdue"))[1]).toBe("$3,670.94"));
    expect(calls).toHaveLength(2);
  });
});
