import { describe, expect, it } from "vitest";

import {
  FIGURES,
  barTotal,
  barsOf,
  behindFigure,
  behindTotal,
  changeTo,
  fitted,
  segmentsOf,
  type Side,
} from "./figures";
import type { Stop } from "./queries";

function stop(cash: bigint, receivable: bigint, payable: bigint, tax: bigint, equity: bigint, profit: bigint): Stop {
  return {
    on: "2026-03-31",
    figures: { cash, receivable, payable, tax_payable: tax, owners_equity: equity, profit },
    totals: { owned: cash + receivable, owed: payable + tax + equity + profit },
    difference: cash + receivable - payable - tax - equity - profit,
  };
}

const names = (of: Stop, side: Side) => segmentsOf(of, side).map(({ figure, moved }) => [figure.key, moved]);
const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);

describe("the segments of each bar", () => {
  it("are its column's figures in order from the bottom, with none for nothing", () => {
    const usual = stop(500n, 0n, 100n, 50n, 300n, 50n);
    expect(names(usual, "owned")).toEqual([["cash", false]]);
    expect(names(usual, "owed").map(([key]) => key)).toEqual(["payable", "tax_payable", "owners_equity", "profit"]);
  });

  it("move a figure below zero to the top of the other bar, so equal totals make equal bars", () => {
    // Overdrawn and at a loss: owned is -100 + 500 = 400, owed 900 - 500 = 400.
    const moved = stop(-100n, 500n, 900n, 0n, 0n, -500n);
    expect(names(moved, "owned")).toEqual([
      ["receivable", false],
      ["profit", true],
    ]);
    expect(names(moved, "owed")).toEqual([
      ["payable", false],
      ["cash", true],
    ]);
    expect(barTotal(segmentsOf(moved, "owned"))).toBe(1000n);
    expect(barTotal(segmentsOf(moved, "owed"))).toBe(1000n);
  });

  it("differ by the difference when the sides do", () => {
    const off = stop(1000n, 0n, 0n, 0n, 880n, 0n);
    expect(barTotal(segmentsOf(off, "owned")) - barTotal(segmentsOf(off, "owed"))).toBe(off.difference);
  });
});

describe("a bar's drawn segments", () => {
  it("lift a small one to the least, taking what that adds from the larger ones", () => {
    const drawn = fitted([1000, 1], 1001, 10);
    expect(drawn).toEqual([991, 10]);
  });

  it("go on lifting those the taking leaves short", () => {
    const drawn = fitted([100, 11, 1], 112, 11);
    expect(Math.min(...drawn)).toBeGreaterThanOrEqual(11);
    expect(sum(drawn)).toBeCloseTo(112);
  });

  // The plot is 200px tall, and a segment's least is 6px of it.
  it("stand two equal totals at one height, small segments and tiny bars included", () => {
    const small = stop(10_000_000n, 0n, 1n, 1n, 9_999_997n, 1n);
    const tiny = stop(4n, 0n, 1n, 1n, 1n, 1n);
    const { top, columns } = barsOf([small, tiny], 200);
    for (const [owned, owed] of columns) {
      expect(sum(owned.drawn)).toBeCloseTo(sum(owed.drawn));
      for (const value of [...owned.drawn, ...owed.drawn]) expect((value * 200) / top).toBeGreaterThanOrEqual(6 - 1e-9);
    }
    expect(sum(columns[0][1].drawn)).toBe(10_000_000);
  });

  it("share one axis that fits the tallest of every stop", () => {
    const { top } = barsOf([stop(100n, 0n, 0n, 0n, 100n, 0n), stop(4_200_000n, 0n, 0n, 0n, 4_200_000n, 0n)], 200);
    expect(top).toBe(5_000_000);
    expect(barsOf([stop(0n, 0n, 0n, 0n, 0n, 0n)], 200).columns[0].map((column) => column.drawn)).toEqual([[], []]);
  });
});

describe("what an entry adds to a figure", () => {
  const payment = {
    lines: [
      { account: "cash", counted_in: "cash", debit_cents: 600, credit_cents: 0 },
      { account: "receivable", counted_in: "receivable", debit_cents: 0, credit_cents: 600 },
    ],
  };
  const bill = {
    lines: [
      { account: "expense_travel", counted_in: "expense_travel", debit_cents: 50, credit_cents: 0 },
      { account: "payable", counted_in: "payable", debit_cents: 0, credit_cents: 50 },
    ],
  };
  const figure = (key: string) => behindFigure(FIGURES.find((each) => each.key === key)!);

  it("counts debits for what's owned and credits for what's owed", () => {
    expect(changeTo(payment, figure("cash"))).toBe(600n);
    expect(changeTo(payment, figure("receivable"))).toBe(-600n);
    expect(changeTo(bill, figure("payable"))).toBe(50n);
    // An expense takes from the profit to date.
    expect(changeTo(bill, figure("profit"))).toBe(-50n);
  });

  it("is nothing for a total the entry only moves money within", () => {
    expect(changeTo(payment, behindTotal("owned"))).toBe(0n);
    expect(changeTo(bill, behindTotal("owed"))).toBe(0n);
    expect(behindTotal("owed").accounts).toHaveLength(10);
  });
});
