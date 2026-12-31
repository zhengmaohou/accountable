import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";

import type { Bill } from "../queries";
import { DueTimeline } from "./DueTimeline";

const TODAY = "2026-10-31";

function bill(id: number, supplier: string, number: string, due_date: string, total_cents: number): Bill {
  return {
    id,
    organization_id: id,
    organization_name: supplier,
    number,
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

// As the backend gives them: unpaid, due from today to 30 days on, in due date order.
const DUE_TODAY = bill(1, "Orchard Row Properties", "RENT-0412", "2026-10-31", 385000);
const SAME_DAY_A = bill(2, "Lumen Stack", "LS-20418", "2026-11-07", 136094);
const SAME_DAY_B = bill(3, "Signal Yard", "SY1042", "2026-11-07", 400000);
const SMALL = bill(4, "Wayfarer Travel Desk", "WTD884213", "2026-11-12", 2900);
const LAST_DAY = bill(5, "Tern & Co Design", "TC/0147", "2026-11-30", 320000);
const BILLS = [DUE_TODAY, SAME_DAY_A, SAME_DAY_B, SMALL, LAST_DAY];

function show(bills: Bill[] = BILLS, today = TODAY) {
  return render(
    <MemoryRouter>
      <DueTimeline today={today} bills={bills} />
    </MemoryRouter>,
  );
}

function columns() {
  return [...document.querySelectorAll<HTMLElement>("[data-day]")];
}

function blocks() {
  return screen.getAllByRole<HTMLAnchorElement>("link");
}

function heightOf(link: HTMLElement) {
  return Number.parseFloat(link.style.height);
}

describe("the bills due timeline", () => {
  it("has a column for each day from today to 30 days on", () => {
    show();
    const days = columns().map((column) => column.dataset.day);
    expect(days).toHaveLength(31);
    expect([days[0], days[1], days[30]]).toEqual(["2026-10-31", "2026-11-01", "2026-11-30"]);
    expect(columns()[0].parentElement!.className).toContain("grid-cols-[repeat(31,minmax(0,1fr))]");
  });

  it("shows each bill as a link to it, in its due date's column, in due date order for the keyboard", () => {
    show();
    expect(
      blocks().map((block) => [block.getAttribute("href"), block.closest<HTMLElement>("[data-day]")?.dataset.day]),
    ).toEqual([
      ["/bills/1", "2026-10-31"],
      ["/bills/2", "2026-11-07"],
      ["/bills/3", "2026-11-07"],
      ["/bills/4", "2026-11-12"],
      ["/bills/5", "2026-11-30"],
    ]);
  });

  it("names each block for screen readers with its supplier, number, total and due date", () => {
    show();
    expect(blocks().map((block) => block.getAttribute("aria-label"))).toEqual([
      "Orchard Row Properties, bill RENT-0412, $3,850.00, due Oct 31, 2026",
      "Lumen Stack, bill LS-20418, $1,360.94, due Nov 7, 2026",
      "Signal Yard, bill SY1042, $4,000.00, due Nov 7, 2026",
      "Wayfarer Travel Desk, bill WTD884213, $29.00, due Nov 12, 2026",
      "Tern & Co Design, bill TC/0147, $3,200.00, due Nov 30, 2026",
    ]);
  });

  it("gives each block a tooltip with the same four facts, kept from screen readers, which have the name", () => {
    show();
    const tip = blocks()[1].querySelector<HTMLElement>("[data-tooltip]")!;
    expect(tip.getAttribute("aria-hidden")).toBe("true");
    expect(tip.textContent).toBe("$1,360.94Lumen Stack, bill LS-20418, due Nov 7, 2026");
    expect(tip.className).toContain("group-hover:block");
    expect(tip.className).toContain("group-focus-visible:block");
  });

  it("makes each block as tall as its total on the money axis, which tops out above the fullest day", () => {
    show();
    // November 7 has $5,360.94 due, from two bills that are each under $5k, so the axis tops out at $10k.
    expect(
      within(screen.getByTestId("money-axis"))
        .getAllByText(/^\$/)
        .map((tick) => tick.textContent),
    ).toEqual(["$2.5k", "$5k", "$7.5k", "$10k"]);
    expect(blocks().map(heightOf)).toEqual([38.5, 13.6094, 40, 0.29, 32]);
  });

  it("stacks bills due the same day in one column, with 2px between them", () => {
    show();
    const column = columns()[7];
    expect(within(column).getAllByRole("link")).toHaveLength(2);
    expect(column.className).toContain("flex-col-reverse");
    expect(column.className).toContain("gap-0.5");
  });

  it("keeps a smallest height for a bill too small to show at its true one", () => {
    show();
    const small = blocks()[3];
    expect(heightOf(small)).toBeLessThan(1);
    expect(small.className).toContain("min-h-[6px]");
    expect(small.className).toContain("bg-ink");
  });

  it("names every seventh day along the bottom, the first as Today", () => {
    show();
    const marks = [...screen.getByTestId("day-marks").children].map((mark) => mark.textContent);
    expect(marks).toHaveLength(31);
    expect(marks.filter(Boolean)).toEqual(["Today", "Nov 7", "Nov 14", "Nov 21", "Nov 28"]);
    expect([marks[0], marks[7], marks[28]]).toEqual(["Today", "Nov 7", "Nov 28"]);
  });

  it("counts its days across a year's turn and a leap day", () => {
    show([bill(1, "Lumen Stack", "LS-1", "2028-02-29", 100)], "2028-02-01");
    const days = columns().map((column) => column.dataset.day);
    expect([days[0], days[28], days[29], days[30]]).toEqual(["2028-02-01", "2028-02-29", "2028-03-01", "2028-03-02"]);
    expect(blocks()[0].closest<HTMLElement>("[data-day]")?.dataset.day).toBe("2028-02-29");
  });

  it("leaves off a bill whose day isn't one of the 31, such as an overdue one", () => {
    show([
      bill(9, "Signal Yard", "LATE", "2026-10-30", 5000),
      DUE_TODAY,
      bill(8, "Signal Yard", "FAR", "2026-12-01", 5000),
    ]);
    expect(blocks().map((block) => block.getAttribute("href"))).toEqual(["/bills/1"]);
  });

  it("draws a bill of nothing without dividing by zero", () => {
    show([bill(1, "Lumen Stack", "LS-1", "2026-11-01", 0)]);
    expect(heightOf(blocks()[0])).toBe(0);
    expect(document.body.textContent).not.toMatch(/NaN|Infinity/);
  });
});
