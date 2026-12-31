import { describe, expect, it } from "vitest";

import {
  CATEGORIES,
  CATEGORY_NAMES,
  MAX_BILL_CENTS,
  STATUSES,
  STATUS_NAMES,
  dueDateFor,
  readCents,
  statusOf,
} from "./bills";

describe("a bill's status", () => {
  const dueOnTheLast = { due_date: "2026-10-31", paid_on: null };

  it("is Unpaid before its due date and on it, because a bill due today isn't overdue yet", () => {
    expect(statusOf(dueOnTheLast, "2026-10-30")).toBe("unpaid");
    expect(statusOf(dueOnTheLast, "2026-10-31")).toBe("unpaid");
  });

  it("is Overdue from the day after, across a month's and a year's end", () => {
    expect(statusOf(dueOnTheLast, "2026-11-01")).toBe("overdue");
    expect(statusOf({ due_date: "2026-12-31", paid_on: null }, "2027-01-01")).toBe("overdue");
    expect(statusOf({ due_date: "2028-02-29", paid_on: null }, "2028-03-01")).toBe("overdue");
  });

  it("is Paid once it's paid, however long after its due date", () => {
    expect(statusOf({ ...dueOnTheLast, paid_on: "2026-10-12" }, "2026-10-20")).toBe("paid");
    expect(statusOf({ ...dueOnTheLast, paid_on: "2026-12-25" }, "2027-06-01")).toBe("paid");
  });

  it("sorts with what needs paying first", () => {
    expect(STATUSES).toEqual(["overdue", "unpaid", "paid"]);
    expect(STATUSES.map((status) => STATUS_NAMES[status])).toEqual(["Overdue", "Unpaid", "Paid"]);
  });
});

describe("the due date a bill starts with", () => {
  it.each([
    ["2026-10-01", "2026-10-31"],
    ["2026-10-31", "2026-11-30"],
    ["2027-01-31", "2027-03-02"], // Thirty days, not a month.
    ["2028-01-30", "2028-02-29"], // A leap day.
    ["2026-12-15", "2027-01-14"],
  ])("is 30 days after a bill date of %s: %s", (billDate, due) => {
    expect(dueDateFor(billDate)).toBe(due);
  });

  it.each(["", "2026-02-30", "soon"])("is blank while the bill date is %j, which isn't a date", (billDate) => {
    expect(dueDateFor(billDate)).toBe("");
  });
});

describe("the six categories", () => {
  it("come in the list's order, each with its name", () => {
    expect(CATEGORIES.map((category) => [category.key, category.name])).toEqual([
      ["software", "Software"],
      ["contractors", "Contractors"],
      ["travel", "Travel"],
      ["office", "Office"],
      ["marketing", "Marketing"],
      ["other", "Other"],
    ]);
    expect(CATEGORY_NAMES.travel).toBe("Travel");
  });

  it("each take a color token of their own, so every one has a dark value", () => {
    expect(Object.fromEntries(CATEGORIES.map((category) => [category.key, category.color]))).toEqual({
      software: "var(--color-sea-green)",
      contractors: "var(--color-marigold)",
      travel: "var(--color-raspberry)",
      office: "var(--color-cerulean)",
      marketing: "var(--color-coral)",
      other: "var(--color-bar-soft)",
    });
  });
});

describe("money typed into a bill's form", () => {
  it.each([
    ["49.5", 4950],
    ["$1,250.00", 125000],
    ["0.29", 29],
    ["0", 0],
    ["1000000000", MAX_BILL_CENTS],
    ["1,000,000,000.00", MAX_BILL_CENTS],
  ])("reads %j as %i cents", (typed, cents) => {
    expect(readCents(typed)).toBe(cents);
  });

  it.each(["1000000000.01", "1,000,000,001", "20000000000"])("says %j is over a billion dollars", (typed) => {
    expect(readCents(typed)).toBe("over");
  });

  it.each(["", "  ", "49.505", "-1", "12a", "1,25"])("can't read %j", (typed) => {
    expect(readCents(typed)).toBeNull();
  });

  it("keeps $1 billion as the limit, in cents", () => {
    expect(MAX_BILL_CENTS).toBe(100_000_000_000);
  });
});
