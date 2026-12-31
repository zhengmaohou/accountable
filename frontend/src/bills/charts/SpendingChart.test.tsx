import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { CATEGORIES } from "../bills";
import type { Category, MonthSpending } from "../queries";
import { SpendingChart } from "./SpendingChart";

const WIDTH = 700;
const HEIGHT = 240;

/** jsdom lays nothing out, so this reports every watched element at the chart's size. */
class SizedObserver implements ResizeObserver {
  constructor(private report: ResizeObserverCallback) {}
  observe(target: Element) {
    const contentRect = new DOMRectReadOnly(0, 0, WIDTH, HEIGHT);
    this.report([{ target, contentRect, borderBoxSize: [], contentBoxSize: [], devicePixelContentBoxSize: [] }], this);
  }
  unobserve() {}
  disconnect() {}
}

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", SizedObserver);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const LABELS = ["Nov", "Dec", "Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct"];

function month(index: number, spent: Partial<Record<Category, number>> = {}): MonthSpending {
  const amounts = Object.fromEntries(CATEGORIES.map(({ key }) => [key, spent[key] ?? 0])) as Record<Category, number>;
  const total_cents = Object.values(amounts).reduce((sum, cents) => sum + cents, 0);
  return { month: `2026-${index}`, label: LABELS[index], total_cents, ...amounts };
}

/** A year ending this October. November had rent and software, January nothing, and October has three kinds so far. */
const MONTHS = LABELS.map((_label, index) => {
  if (index === 0) return month(index, { software: 136094, office: 385000 });
  if (index === 2) return month(index);
  if (index === 11) return month(index, { software: 149703, travel: 64875, other: 185000 });
  return month(index, { contractors: 320000, marketing: 254400 });
});

function chart() {
  return screen.getByRole("img", { name: /^Spending by category/ });
}

/** The bars' segments as they're drawn, each with where it is and its color. */
function segments() {
  return [...chart().querySelectorAll<SVGElement>(".recharts-bar-rectangle path")].map((drawn) => ({
    fill: drawn.getAttribute("fill"),
    x: Number(drawn.getAttribute("x")),
    y: Number(drawn.getAttribute("y")),
    height: Number(drawn.getAttribute("height")),
    rounded: /a/i.test(drawn.getAttribute("d") ?? ""),
  }));
}

/** One month's segments, from the bottom of its bar up. Months run left to right. */
function bar(place: number) {
  const drawn = segments().filter((segment) => segment.height > 0);
  const columns = [...new Set(drawn.map((segment) => segment.x))].sort((a, b) => a - b);
  return drawn.filter((segment) => segment.x === columns[place]).sort((a, b) => b.y - a.y);
}

function pointAt(clientX: number) {
  fireEvent.mouseMove(within(chart()).getByRole("application"), { clientX, clientY: HEIGHT / 2 });
}

describe("the spending chart", () => {
  it("describes the year for anyone who can't see it, with this month's total so far", () => {
    render(<SpendingChart months={MONTHS} />);
    expect(chart().getAttribute("aria-label")).toBe(
      "Spending by category for the last 12 months, with $3,995.78 so far this month",
    );
  });

  it("names the six categories in a legend, in order, each with its dot", () => {
    render(<SpendingChart months={MONTHS} />);
    const legend = within(screen.getByRole("list", { name: "Categories" })).getAllByRole("listitem");
    expect(legend.map((item) => item.textContent)).toEqual([
      "Software",
      "Contractors",
      "Travel",
      "Office",
      "Marketing",
      "Other",
    ]);
    expect(legend.map((item) => item.querySelector<HTMLElement>("[aria-hidden]")!.style.background)).toEqual(
      CATEGORIES.map((category) => category.color),
    );
  });

  it("draws a segment for each category a month has spending in, in the category's color", () => {
    render(<SpendingChart months={MONTHS} />);
    const fills = segments()
      .filter((segment) => segment.height > 0)
      .map((segment) => segment.fill);
    const count = (color: string) => fills.filter((fill) => fill === color).length;
    // Ten months of contractors and marketing, November's software and rent, and October's three.
    expect(count("var(--color-marigold)")).toBe(9);
    expect(count("var(--color-coral)")).toBe(9);
    expect(count("var(--color-sea-green)")).toBe(2);
    expect(count("var(--color-cerulean)")).toBe(1);
    expect(count("var(--color-raspberry)")).toBe(1);
    expect(count("var(--color-bar-soft)")).toBe(1);
    expect(fills).toHaveLength(23);
  });

  it("stacks a month's categories on one bar in the list's order, with Software at the bottom", () => {
    render(<SpendingChart months={MONTHS} />);
    // January has nothing, so October is the eleventh bar.
    expect(bar(0).map((segment) => segment.fill)).toEqual(["var(--color-sea-green)", "var(--color-cerulean)"]);
    expect(bar(10).map((segment) => segment.fill)).toEqual([
      "var(--color-sea-green)",
      "var(--color-raspberry)",
      "var(--color-bar-soft)",
    ]);
  });

  it("leaves 2px between a bar's segments, and rounds only the top of the bar", () => {
    render(<SpendingChart months={MONTHS} />);
    const [software, travel, other] = bar(10);
    expect(software.y - (travel.y + travel.height)).toBeCloseTo(2);
    expect(travel.y - (other.y + other.height)).toBeCloseTo(2);
    expect([software.rounded, travel.rounded, other.rounded]).toEqual([false, false, true]);
    // Twice the spending is twice the height, less the gap above the lower one.
    const [, office] = bar(0);
    expect(office.height / (bar(0)[0].height + 2)).toBeCloseTo(385000 / 136094, 1);
  });

  it("labels every month along the bottom, and this month as so far with its total", () => {
    render(<SpendingChart months={MONTHS} />);
    for (const label of LABELS) expect(within(chart()).getByText(label)).toBeTruthy();
    expect(within(chart()).getByText("$3,995.78 so far")).toBeTruthy();
    expect(within(chart()).getAllByText(/so far$/)).toHaveLength(1);
  });

  it("shortens the money on its one axis, which tops out above the best month", () => {
    render(<SpendingChart months={MONTHS} />);
    // The best month is $5,744.00, so the axis tops out at $10k.
    expect(
      within(chart())
        .getAllByText(/^\$[\d.]+k?$/)
        .map((tick) => tick.textContent),
    ).toEqual(["$2.5k", "$5k", "$7.5k", "$10k"]);
  });

  it("shows a month's total and each category's part of it on hover", async () => {
    render(<SpendingChart months={MONTHS} />);
    pointAt(30);
    const tip = within(await screen.findByTestId("spending-tip"));
    expect(tip.getByText("$5,210.94")).toBeTruthy();
    expect(tip.getByText("Nov")).toBeTruthy();
    expect(tip.getAllByRole("listitem").map((item) => item.textContent)).toEqual([
      "Software$1,360.94",
      "Office$3,850.00",
    ]);
  });

  it("marks this month as so far on hover", async () => {
    render(<SpendingChart months={MONTHS} />);
    pointAt(WIDTH - 70);
    const tip = within(await screen.findByTestId("spending-tip"));
    expect(tip.getByText("Oct so far")).toBeTruthy();
    expect(tip.getAllByRole("listitem").map((item) => item.textContent)).toEqual([
      "Software$1,497.03",
      "Travel$648.75",
      "Other$1,850.00",
    ]);
  });

  it("lists every month's spending by category in a table for screen readers", () => {
    render(<SpendingChart months={MONTHS} />);
    const table = screen.getByRole("table", { name: "Spending by category per month" });
    const rows = within(table)
      .getAllByRole("row")
      .map((row) => Array.from((row as HTMLTableRowElement).cells, (cell) => cell.textContent));

    expect(rows).toHaveLength(13);
    expect(rows[0]).toEqual(["Month", "Software", "Contractors", "Travel", "Office", "Marketing", "Other", "Total"]);
    expect(rows[1]).toEqual(["Nov", "$1,360.94", "$0.00", "$0.00", "$3,850.00", "$0.00", "$0.00", "$5,210.94"]);
    expect(rows[3]).toEqual(["Jan", "$0.00", "$0.00", "$0.00", "$0.00", "$0.00", "$0.00", "$0.00"]);
    expect(rows[12]).toEqual(["Oct", "$1,497.03", "$0.00", "$648.75", "$0.00", "$0.00", "$1,850.00", "$3,995.78"]);
    expect(table.className).toContain("sr-only");
  });
});
