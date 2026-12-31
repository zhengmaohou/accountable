import { act, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { mockApi, renderApp } from "../test-utils";
import { moneySection } from "./MoneySection";
import type { Money } from "./queries";

const LABELS = ["Nov", "Dec", "Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct"];

function months(cents: number[]) {
  return LABELS.map((label, index) => ({
    key: index < 2 ? `2025-${11 + index}` : `2026-${String(index - 1).padStart(2, "0")}`,
    label,
    cents: cents[index] ?? 0,
  }));
}

const MONEY: Money = {
  owed_cents: 1874250,
  overdue_cents: 648000,
  overdue_count: 5,
  late: [
    { block: "not_due", cents: 1226250, count: 4 },
    { block: "1_30", cents: 300000, count: 2 },
    { block: "31_60", cents: 0, count: 0 },
    { block: "61_90", cents: 148000, count: 1 },
    { block: "over_90", cents: 200000, count: 2 },
  ],
  months: months([100, 200, 300, 400, 500, 600, 700, 800, 900, 1000, 1420550, 941000]),
};

const NOTHING: Money = {
  owed_cents: 0,
  overdue_cents: 0,
  overdue_count: 0,
  late: MONEY.late.map((block) => ({ ...block, cents: 0, count: 0 })),
  months: months([]),
};

async function show(money: Money | (() => { status?: number; body: unknown })) {
  const calls = mockApi({ "GET /invoices/money": money });
  const { Section } = moneySection;
  // The dashboard draws the section this part goes in, and its heading (H10).
  renderApp(
    <section aria-label={moneySection.name}>
      <Section />
    </section>,
  );
  // The panels show once the figures arrive. A read that fails has none.
  if (typeof money !== "function") await screen.findByRole("region", { name: "Customers owe us" });
  return calls;
}

function panel(name: string) {
  return within(screen.getByRole("region", { name }));
}

afterEach(() => {
  vi.useRealTimers();
});

describe("the invoices' part of the dashboard's Money section", () => {
  it("goes under Money, with a panel that names what customers owe and one for payments received", async () => {
    const calls = await show(MONEY);
    expect(moneySection.name).toBe("Money");
    const money = within(screen.getByRole("region", { name: "Money" }));
    expect(await money.findByRole("region", { name: "Customers owe us" })).toBeTruthy();
    expect(money.getByRole("region", { name: "Payments received" })).toBeTruthy();
    // The heading over them is the dashboard's, so each panel's own is a level below it.
    expect(money.getAllByRole("heading").map((heading) => [heading.tagName, heading.textContent])).toEqual([
      ["H3", "Customers owe us"],
      ["H4", "How late it is"],
      ["H3", "Payments received"],
    ]);
    expect(calls.map((call) => call.path)).toEqual(["/invoices/money"]); // Every figure in one reply.
  });

  it("leads with what customers owe, which links to Invoices", async () => {
    await show(MONEY);
    const owed = await panel("Customers owe us").findByRole("link", { name: "$18,742.50" });
    expect(owed.getAttribute("href")).toBe("/invoices");
  });

  it("says how much of it is overdue, on how many invoices, which links to Invoices showing Overdue only", async () => {
    await show(MONEY);
    const overdue = await panel("Customers owe us").findByRole("link", { name: "$6,480.00 overdue on 5 invoices" });
    expect(overdue.getAttribute("href")).toBe("/invoices?status=overdue");
  });

  it("says 1 invoice for one", async () => {
    await show({ ...MONEY, overdue_cents: 30000, overdue_count: 1 });
    expect(await panel("Customers owe us").findByRole("link", { name: "$300.00 overdue on 1 invoice" })).toBeTruthy();
  });

  it("counts the unpaid invoices", async () => {
    await show(MONEY);
    expect(panel("Customers owe us").getByText("9 unpaid invoices")).toBeTruthy();
  });

  it("says none is overdue when money is owed and all of it is on time", async () => {
    await show({ ...MONEY, overdue_cents: 0, overdue_count: 0 });
    const owes = panel("Customers owe us");
    expect(owes.getByText("None overdue")).toBeTruthy();
    expect(owes.getAllByRole("link").map((link) => link.textContent)).toEqual(["$18,742.50"]);
  });

  it("shows how late the money is, in five columns that always show, in order, each with its amount and count", async () => {
    await show(MONEY);
    const columns = await panel("Customers owe us").findAllByTestId(/^late-/);
    expect(columns.map((column) => column.textContent)).toEqual([
      "Not yet due$12,262.504 invoices",
      "1 to 30 days$3,000.002 invoices",
      "31 to 60 days$0.000 invoices",
      "61 to 90 days$1,480.001 invoice",
      "Over 90 days$2,000.002 invoices",
    ]);
  });

  it("draws each column as tall as its share of the largest, and an empty one not at all", async () => {
    await show(MONEY);
    const bars = await panel("Customers owe us").findAllByTestId("amount-bar");
    expect(bars.map((bar) => Math.round(Number.parseFloat(bar.style.height)))).toEqual([100, 24, 12, 16]);
  });

  it("gives the columns the brand's five colors in order", async () => {
    const late = MONEY.late.map((block) => ({ ...block, cents: 100, count: 1 }));
    await show({ ...MONEY, late });
    const bars = await panel("Customers owe us").findAllByTestId("amount-bar");
    expect(bars.map((bar) => bar.style.background)).toEqual([
      "var(--color-sea-green)",
      "var(--color-marigold)",
      "var(--color-coral)",
      "var(--color-cerulean)",
      "var(--color-raspberry)",
    ]);
  });

  it("shows this month's payments, with last month's beside them rather than a percentage", async () => {
    await show(MONEY);
    const received = panel("Payments received");
    expect(received.getByTestId("this-month").textContent).toBe("$9,410.00 in October");
    expect(received.getByTestId("last-month").textContent).toBe("September $14,205.50");
    expect(received.queryByText(/%/)).toBeNull();
  });

  it("charts the last 12 months, the current one marked so far, with the figures for anyone who can't see it", async () => {
    await show(MONEY);
    const received = panel("Payments received");
    const chart = await received.findByRole("img");
    expect(chart.getAttribute("aria-label")).toBe(
      "Payments received per month for the last 12 months, with $9,410.00 so far this month",
    );
    const figures = [...received.getByRole("table").querySelectorAll("tbody tr")].map((row) => row.textContent);
    expect(figures).toHaveLength(12);
    expect(figures.slice(-2)).toEqual(["Sep$14,205.50", "Oct so far$9,410.00"]);
    expect(figures[0]).toBe("Nov$1.00");
  });

  it("shows $0.00 and says nothing is owed in the columns' place, with nothing owed", async () => {
    await show(NOTHING);
    const owes = panel("Customers owe us");
    expect(await owes.findByRole("link", { name: "$0.00" })).toBeTruthy();
    expect(owes.getByText("No unpaid invoices")).toBeTruthy();
    expect(owes.getByText("Nothing is owed.")).toBeTruthy();
    expect(owes.queryAllByTestId(/^late-/)).toEqual([]);
    expect(owes.queryByText(/overdue/)).toBeNull();
  });

  it("says payments will show once some are recorded, with none in the 12 months", async () => {
    await show(NOTHING);
    const received = panel("Payments received");
    expect(await received.findByText("Payments will show here once you record some.")).toBeTruthy();
    expect(received.queryByRole("img")).toBeNull();
    expect(received.getByTestId("this-month").textContent).toBe("$0.00 in October");
  });

  it("says so if its figures can't be read", async () => {
    await show(() => ({ status: 500, body: { detail: "Something went wrong." } }));
    expect(await screen.findByRole("button", { name: "Try again" })).toBeTruthy();
    expect(screen.queryByRole("region", { name: "Customers owe us" })).toBeNull();
  });

  it("reads its figures again when the day changes", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true, now: new Date(2026, 9, 31, 23, 59, 30) });
    const calls = await show(MONEY);
    await panel("Customers owe us").findByRole("link", { name: "$18,742.50" });
    expect(calls).toHaveLength(1);
    await act(() => vi.advanceTimersByTimeAsync(61_000));
    expect(calls).toHaveLength(2);
  });
});
