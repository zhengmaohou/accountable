import { describe, expect, it } from "vitest";

import { moneyAxis, todayAt } from "./scale";

describe("the money axis", () => {
  it.each([
    [8491560, 10000000, [2500000, 5000000, 7500000, 10000000]],
    [28529313, 30000000, [10000000, 20000000, 30000000]],
    [68600000, 80000000, [20000000, 40000000, 60000000, 80000000]],
    [30000000, 30000000, [10000000, 20000000, 30000000]],
  ])("starts at $0 and stops at the first round step at or above %i cents", (highest, top, ticks) => {
    expect(moneyAxis(0, highest)).toEqual({ bottom: 0, top, ticks });
  });

  it.each([
    [-1200000, 8491560, [-2500000, 0, 2500000, 5000000, 7500000, 10000000]],
    [-8491560, 1200000, [-10000000, -7500000, -5000000, -2500000, 0, 2500000]],
    [-300, 0, [-300, -200, -100, 0]],
  ])("goes down to %i cents in the steps it goes up to %i in, and then names $0", (lowest, highest, ticks) => {
    expect(moneyAxis(lowest, highest)).toEqual({ bottom: ticks[0], top: ticks.at(-1), ticks });
  });

  it("still has a height with every figure at zero", () => {
    expect(moneyAxis(0, 0)).toEqual({ bottom: 0, top: 100, ticks: [25, 50, 75, 100] });
  });
});

describe("today's place along the months", () => {
  it.each([
    ["2026-10-01", 11 + 1 / 31],
    ["2026-10-31", 12],
    ["2028-02-29", 12],
    ["2027-02-14", 11.5],
  ])("on %s is %d, with the current month from 11 to 12", (today, place) => {
    expect(todayAt(today)).toBeCloseTo(place, 10);
  });
});
