import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { user } from "../test-utils";
import { CashFlowChart } from "./CashFlowChart";
import type { CashFlow } from "./queries";
import { FLOW, NO_BALANCE } from "./test-flow";

// 58px of the width is the money axis's, so each of the 15 months is 50px wide. Above the plot there's 18px
// and below it 38, which leaves it 200px tall.
const WIDTH = 808;
const HEIGHT = 256;
const MONTH = 50;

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

afterEach(() => {
  vi.unstubAllGlobals();
});

function show(flow: CashFlow = FLOW, likely = false) {
  const onOpen = vi.fn();
  render(<CashFlowChart flow={flow} likely={likely} onOpen={onOpen} />);
  return onOpen;
}

/** The same with the chart drawn, which takes several times as long, for the tests that read what's drawn. */
function draw(flow: CashFlow = FLOW, likely = false) {
  vi.stubGlobal("ResizeObserver", SizedObserver);
  show(flow, likely);
}

function chart() {
  return screen.getByRole("img");
}

/** Where a drawn line goes, as its points from left to right, or undefined if it isn't drawn. */
function points(color: string, { dashed = false } = {}) {
  const lines = [...chart().querySelectorAll(`path.recharts-line-curve[stroke="var(--color-${color})"]`)];
  const drawn = lines.find((line) => line.hasAttribute("stroke-dasharray") === dashed)?.getAttribute("d");
  return drawn?.match(/-?[\d.]+,-?[\d.]+/g)?.map((point) => point.split(",").map(Number));
}

/** A money amount's height on the page, on an axis from $0 to this many cents. */
function heightOf(cents: number, top: number) {
  return 218 - (cents / top) * 200;
}

/** The bars drawn in a color, each with its middle and its size. */
function bars(color: string) {
  return [...chart().querySelectorAll(`.recharts-bar-rectangle path[fill="var(--color-${color})"]`)].map((bar) => {
    const [x, y, width, height] = ["x", "y", "width", "height"].map((name) => Number(bar.getAttribute(name)));
    return { middle: x + width / 2, bottom: y + height, width, height };
  });
}

function axisLabels() {
  return [...chart().querySelectorAll(".recharts-yAxis-tick-labels text")].map((label) => label.textContent);
}

describe("the balance line", () => {
  it("has a point at each finished month's end, then today's, solid to there and dashed after", () => {
    draw();
    const solid = points("ink")!;
    expect(solid).toHaveLength(12);
    expect(solid.map(([x]) => x)).toEqual(Array.from({ length: 12 }, (_, place) => (place + 1) * MONTH));
    expect(solid[0][1]).toBeCloseTo(heightOf(5100000, 8000000), 1);
    expect(solid[11][1]).toBeCloseTo(heightOf(6200000, 8000000), 1);

    const dashed = points("ink", { dashed: true })!;
    expect(dashed[0]).toEqual(solid[11]);
    expect(dashed.map(([x]) => x)).toEqual([600, 600, 650, 700, 750]);
    expect(dashed[4][1]).toBeCloseTo(heightOf(7063050, 8000000), 1);
  });

  it("puts today part way along its month, named", () => {
    draw({ ...FLOW, today: "2026-10-14" });
    const today = points("ink")!.at(-1)!;
    expect(today[0]).toBeCloseTo((11 + 14 / 31) * MONTH, 1);
    const dot = chart().querySelector("circle")!;
    expect(Number(dot.getAttribute("cx"))).toBeCloseTo(today[0], 1);
    expect(within(chart()).getByText("Today")).toBeTruthy();
  });

  it("starts at the first month with a balance", () => {
    const months = FLOW.months.map((month, place) => (place < 6 ? { ...month, balance_cents: null } : month));
    draw({ ...FLOW, months });
    expect(points("ink")!.map(([x]) => x)).toEqual([350, 400, 450, 500, 550, 600]);
  });

  it("isn't drawn without an opening balance, and the bars still are", () => {
    draw(NO_BALANCE);
    expect(points("ink")).toBeUndefined();
    expect(points("ink", { dashed: true })).toBeUndefined();
    expect(chart().querySelector("circle")).toBeNull();
    expect(bars("sea-green")).toHaveLength(12);
    expect(chart().getAttribute("aria-label")).toBe(
      "Money in and out for the last 12 months, and what's expected in the next three",
    );
  });

  it("takes the axis below $0 when a balance is, with the bars still standing on $0", () => {
    const months = FLOW.months.map((month) => ({ ...month, balance_cents: -3000000, likely_balance_cents: -3000000 }));
    draw({ ...FLOW, balance_cents: -3000000, months });
    expect(axisLabels()).toEqual(["-$40k", "-$20k", "$0", "$20k"]);
    const zero = 18 + 200 / 3;
    for (const bar of bars("sea-green")) expect(bar.bottom).toBeCloseTo(zero, 1);
    expect(points("ink")![0][1]).toBeCloseTo(zero + 100, 1);
  });
});

describe("the bars", () => {
  it("stand side by side in each month, money in and then money out, at their amounts", () => {
    draw();
    const [moneyIn, moneyOut] = [bars("sea-green"), bars("marigold")];
    expect([moneyIn.length, moneyOut.length]).toEqual([12, 12]);
    // 13px each, with 2px between them, about the middle of the month.
    expect(moneyIn[3].middle).toBeCloseTo(3.5 * MONTH - 7.5, 1);
    expect(moneyOut[3].middle).toBeCloseTo(3.5 * MONTH + 7.5, 1);
    expect(moneyIn[3].height).toBeCloseTo((300000 / 8000000) * 200, 1);
    expect(moneyOut[3].height).toBeCloseTo((200000 / 8000000) * 200, 1);
  });

  it.each(["2026-10-14", "2026-10-16", "2026-10-31"])("keep their width whatever day it is, such as %s", (today) => {
    draw({ ...FLOW, today });
    expect(bars("sea-green").every((bar) => Math.abs(bar.width - 13) < 0.01)).toBe(true);
  });

  it("are in the soft color with an edge in the full one for what's expected", () => {
    draw();
    const [expected] = bars("sea-green-soft");
    expect(bars("sea-green-soft")).toHaveLength(1);
    expect(expected.middle).toBeCloseTo(13.5 * MONTH - 7.5, 1);
    const drawn = chart().querySelector('path[fill="var(--color-marigold-soft)"]')!;
    expect(drawn.getAttribute("stroke")).toBe("var(--color-marigold)");
  });

  it("stack what's expected in the current month on what has happened, with a gap between", () => {
    const months = FLOW.months.map((month, place) => (place === 11 ? { ...month, expected_in_cents: 800000 } : month));
    draw({ ...FLOW, months });
    const happened = bars("sea-green").at(-1)!;
    const expected = bars("sea-green-soft")[0];
    expect(expected.middle).toBeCloseTo(happened.middle, 1);
    expect(happened.height).toBeCloseTo(7.5 - 2, 1);
    // The edge is drawn 1px in, on the inside of the bar.
    expect(happened.bottom - happened.height - expected.bottom).toBeCloseTo(2 + 1, 1);
  });
});

describe("the band of likely deals and drafts", () => {
  it("is drawn only when it's asked for, from today's balance to the balance with it", () => {
    draw(FLOW, true);
    const top = points("cerulean")!;
    expect(top.map(([x]) => x)).toEqual([600, 600, 650, 700, 750]);
    // The axis has room for the band now.
    expect(axisLabels()).toEqual(["$25k", "$50k", "$75k", "$100k"]);
    expect(top[0][1]).toBeCloseTo(heightOf(6200000, 10000000), 1);
    expect(top[4][1]).toBeCloseTo(heightOf(8113050, 10000000), 1);
    expect(chart().querySelector('path.recharts-area-area[fill="var(--color-cerulean-soft)"]')).toBeTruthy();
  });

  it("isn't there otherwise, and the axis leaves no room for it", () => {
    draw();
    expect(points("cerulean")).toBeUndefined();
    expect(chart().querySelector(".recharts-area-area")).toBeNull();
    expect(axisLabels()).toEqual(["$20k", "$40k", "$60k", "$80k"]);
  });
});

describe("the months along the bottom", () => {
  it("are all named, with the year under the first and each January", () => {
    draw();
    const ticks = [...chart().querySelectorAll(".recharts-xAxis-tick-labels text")].map((tick) =>
      [...tick.querySelectorAll("tspan")].map((line) => line.textContent).join(" "),
    );
    expect(ticks).toEqual([
      "Nov 2025",
      "Dec",
      "Jan 2026",
      ...["Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
      "Jan 2027",
    ]);
  });
});

/** The tooltip's lines: the month, then each figure with its name. */
function tip() {
  const shown = screen.queryByTestId("cash-flow-tip");
  if (!shown) return null;
  const month = shown.querySelector(".num")!.textContent;
  return [
    month,
    ...within(shown)
      .getAllByRole("listitem", { hidden: true })
      .map((line) => line.textContent),
  ];
}

function monthButton(name: string) {
  return screen.getByRole("button", { name: `See what's expected in ${name}` });
}

describe("pointing at a month", () => {
  it("shows a finished month's figures, and nothing once the pointer leaves", () => {
    show();
    expect(tip()).toBeNull();
    const november = screen.getAllByTestId("finished-month")[0];
    fireEvent.pointerEnter(november);
    expect(tip()).toEqual(["November 2025", "Balance$51,000.00", "Money in$3,000.00", "Money out$2,000.00"]);
    fireEvent.pointerLeave(november);
    expect(tip()).toBeNull();
  });

  it("shows the current month's as they stand today, then what's expected by its end", () => {
    show();
    fireEvent.pointerEnter(monthButton("the rest of October 2026"));
    expect(tip()).toEqual([
      "October 2026",
      "Balance today$62,000.00",
      "Money in so far$3,000.00",
      "Money out so far$2,000.00",
      "Expected in$0.00",
      "Expected out$0.00",
      "Expected balance$62,000.00",
    ]);
  });

  it("marks all of a forecast month's as expected", () => {
    show();
    fireEvent.pointerEnter(monthButton("December 2026"));
    expect(tip()).toEqual([
      "December 2026",
      "Expected in$12,480.50",
      "Expected out$3,850.00",
      "Expected balance$70,630.50",
    ]);
  });

  it("adds the likely money, and the balance with it, while the band shows", () => {
    show(FLOW, true);
    fireEvent.pointerEnter(monthButton("December 2026"));
    expect(tip()?.slice(-2)).toEqual(["Likely deals and drafts$10,500.00", "Balance with them$81,130.50"]);
    fireEvent.pointerEnter(screen.getAllByTestId("finished-month")[0]);
    expect(tip()).toHaveLength(4);
  });

  it("leaves the balance out where there's none", () => {
    show(NO_BALANCE);
    fireEvent.pointerEnter(screen.getAllByTestId("finished-month")[0]);
    expect(tip()).toEqual(["November 2025", "Money in$3,000.00", "Money out$2,000.00"]);
    fireEvent.pointerEnter(monthButton("December 2026"));
    expect(tip()).toEqual(["December 2026", "Expected in$12,480.50", "Expected out$3,850.00"]);
  });
});

describe("the months to press", () => {
  it("are the current one and the three after it, reached by keyboard in order, each with its tooltip", async () => {
    const onOpen = show();
    const keys = user();
    const reached: string[] = [];
    for (let presses = 0; presses < 4; presses += 1) {
      await keys.tab();
      reached.push(tip()![0]!);
    }
    expect(reached).toEqual(["October 2026", "November 2026", "December 2026", "January 2027"]);
    expect(screen.getAllByRole("button")).toHaveLength(4);

    await keys.keyboard("{Enter}");
    expect(onOpen).toHaveBeenCalledExactlyOnceWith(FLOW.months[14]);
    act(() => (document.activeElement as HTMLElement).blur());
    expect(tip()).toBeNull();
  });
});

describe("the table for anyone who can't see the chart", () => {
  function row(name: string) {
    const cells = within(screen.getByRole("row", { name: new RegExp(`^${name}`) })).getAllByRole("cell");
    return cells.map((cell) => cell.textContent);
  }

  function columns() {
    return screen.getAllByRole("columnheader").map((header) => header.textContent);
  }

  it("has every month's figures, with the balance marked where it's expected", () => {
    show();
    expect(screen.getAllByRole("row")).toHaveLength(16);
    expect(columns()).toEqual([
      "Month",
      "Money in",
      "Money out",
      "Expected in",
      "Expected out",
      "Balance at the month's end",
    ]);
    expect(row("November 2025")).toEqual(["$3,000.00", "$2,000.00", "$0.00", "$0.00", "$51,000.00"]);
    expect(row("December 2026")).toEqual(["$0.00", "$0.00", "$12,480.50", "$3,850.00", "$70,630.50 expected"]);
  });

  it("has the likely money and the balance with it while the band shows", () => {
    show(FLOW, true);
    expect(columns().slice(-2)).toEqual(["Likely deals and drafts", "Balance with likely deals and drafts"]);
    expect(row("December 2026").slice(-2)).toEqual(["$10,500.00", "$81,130.50"]);
  });

  it("has no balance without an opening balance", () => {
    show(NO_BALANCE);
    expect(columns()).toHaveLength(5);
  });
});
