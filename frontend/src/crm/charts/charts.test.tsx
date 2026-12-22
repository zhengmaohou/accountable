import { fireEvent, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { renderApp, user } from "../../test-utils";
import type { Dashboard } from "../queries";
import { DealsWonChart } from "./DealsWonChart";
import { PipelineBand } from "./PipelineBand";
import { RevenueChart } from "./RevenueChart";
import { SalesFunnel } from "./SalesFunnel";

type Months = Dashboard["months"];

const MONTHS: Months = [
  { month: "2025-11", label: "Nov", revenue: 0, deals: 0 },
  { month: "2025-12", label: "Dec", revenue: 20000, deals: 1 },
  { month: "2026-01", label: "Jan", revenue: 0, deals: 0 },
  { month: "2026-02", label: "Feb", revenue: 35000, deals: 2 },
  { month: "2026-03", label: "Mar", revenue: 15000, deals: 1 },
  { month: "2026-04", label: "Apr", revenue: 0, deals: 0 },
  { month: "2026-05", label: "May", revenue: 41000, deals: 3 },
  { month: "2026-06", label: "Jun", revenue: 30000, deals: 2 },
  { month: "2026-07", label: "Jul", revenue: 0, deals: 0 },
  { month: "2026-08", label: "Aug", revenue: 60000, deals: 4 },
  { month: "2026-09", label: "Sep", revenue: 7000, deals: 1 },
  { month: "2026-10", label: "Oct", revenue: 42500, deals: 2 },
];

const FUNNEL: Dashboard["funnel"] = [
  { stage: "new", value: 68000, carried: null },
  { stage: "qualified", value: 58000, carried: 85 },
  { stage: "proposal", value: 30000, carried: 52 },
  { stage: "negotiation", value: 24000, carried: 80 },
  { stage: "won", value: 6000, carried: 25 },
];

const SIZE = { width: 1000, height: 360 };

/** jsdom has no layout, and the charts wait for a size before they draw. */
beforeEach(() => {
  class MeasuringObserver {
    constructor(private report: ResizeObserverCallback) {}
    observe() {
      this.report([{ contentRect: SIZE } as ResizeObserverEntry], this);
    }
    unobserve() {}
    disconnect() {}
  }
  vi.stubGlobal("ResizeObserver", MeasuringObserver);
});

function chart() {
  return screen.getByRole("img");
}

function texts(pattern: RegExp) {
  return within(chart())
    .getAllByText(pattern)
    .map((element) => element.textContent);
}

function pointAt(clientX: number) {
  fireEvent.mouseMove(within(chart()).getByRole("application"), { clientX, clientY: 150 });
}

/** The whole tooltip, found by one of its two lines. */
async function tooltipWith(line: string) {
  return (await within(chart()).findByText(line)).closest(".recharts-tooltip-wrapper")?.textContent;
}

function withBest(month: Partial<Months[number]>): Months {
  return MONTHS.map((item, index) => ({ ...item, revenue: 0, deals: 0, ...(index === 4 ? month : {}) }));
}

describe("the revenue chart", () => {
  // The first month sits 36px in and the last 64px from the right.
  const xOf = (index: number) => 36 + (index * (SIZE.width - 36 - 64)) / 11;

  it("describes itself, with this month's revenue so far", () => {
    renderApp(<RevenueChart months={MONTHS} />);
    expect(chart().getAttribute("aria-label")).toBe(
      "Revenue won per month for the last 12 months, ending at $42,500 so far this month",
    );
  });

  it("has every month's figures in a table, with months of no wins as zero", () => {
    renderApp(<RevenueChart months={MONTHS} />);
    const table = screen.getByRole("table", { name: "Revenue and deals won per month" });
    const rows = within(table)
      .getAllByRole("row")
      .map((row) => [...row.children].map((cell) => cell.textContent));
    expect(rows).toEqual([
      ["Month", "Revenue won", "Deals won"],
      ["Nov", "$0", "0"],
      ["Dec", "$20,000", "1"],
      ["Jan", "$0", "0"],
      ["Feb", "$35,000", "2"],
      ["Mar", "$15,000", "1"],
      ["Apr", "$0", "0"],
      ["May", "$41,000", "3"],
      ["Jun", "$30,000", "2"],
      ["Jul", "$0", "0"],
      ["Aug", "$60,000", "4"],
      ["Sep", "$7,000", "1"],
      ["Oct", "$42,500", "2"],
    ]);
  });

  it("names all 12 months along the bottom, oldest first", () => {
    renderApp(<RevenueChart months={MONTHS} />);
    expect(texts(/^[A-Z][a-z]{2}$/)).toEqual(MONTHS.map((month) => month.label));
  });

  it.each([
    [80, ["$25", "$50", "$75", "$100"]],
    [100000, ["$25k", "$50k", "$75k", "$100k"]],
    [160000, ["$50k", "$100k", "$150k", "$200k"]],
    [220000, ["$62.5k", "$125k", "$187.5k", "$250k"]],
    [350000, ["$125k", "$250k", "$375k", "$500k"]],
    [600000, ["$250k", "$500k", "$750k", "$1M"]],
  ])("rounds the money axis up from a best month of %i", (revenue, axis) => {
    renderApp(<RevenueChart months={withBest({ revenue })} />);
    expect(texts(/^\$/)).toEqual(axis);
  });

  it("shows a past month's revenue under the pointer", async () => {
    renderApp(<RevenueChart months={MONTHS} />);
    pointAt(xOf(10));
    expect(await tooltipWith("$7,000")).toBe("$7,000Sep");
  });

  it("marks the current month as so far under the pointer", async () => {
    renderApp(<RevenueChart months={MONTHS} />);
    pointAt(xOf(11));
    expect(await tooltipWith("$42,500")).toBe("$42,500Oct so far");
  });

  it("shows no figure past the last month, where the fill only runs on to the edge", async () => {
    renderApp(<RevenueChart months={MONTHS} />);
    pointAt(xOf(11));
    await within(chart()).findByText("Oct so far");
    pointAt(SIZE.width - 2);
    await vi.waitFor(() => expect(within(chart()).queryByText("Oct so far")).toBeNull());
    expect(within(chart()).queryByText("$42,500")).toBeNull();
  });
});

describe("the deals won chart", () => {
  // Twelve equal bands between the 26px axis and the 6px right margin.
  const xOf = (index: number) => 26 + ((index + 0.5) * (SIZE.width - 26 - 6)) / 12;

  it("describes itself, with this month's wins so far", () => {
    renderApp(<DealsWonChart months={MONTHS} />);
    expect(chart().getAttribute("aria-label")).toBe(
      "Deals won per month for the last 12 months, with 2 so far this month",
    );
  });

  it("names every other month, ending on the current one, which alone says so far", () => {
    renderApp(<DealsWonChart months={MONTHS} />);
    expect(texts(/^[A-Z][a-z]{2}$/)).toEqual(["Dec", "Feb", "Apr", "Jun", "Aug", "Oct"]);
    expect(texts(/so far/)).toEqual(["so far"]);
  });

  it.each([
    [1, ["1"]],
    [3, ["1", "2", "3"]],
    [4, ["2", "4"]],
    [7, ["3", "6", "9"]],
    [10, ["4", "8", "12"]],
  ])("counts in whole deals up to a best month of %i", (deals, axis) => {
    renderApp(<DealsWonChart months={withBest({ deals })} />);
    expect(texts(/^[\d.]+$/)).toEqual(axis);
  });

  it.each([
    [0, "0 deals", "Nov"],
    [9, "4 deals", "Aug"],
    [10, "1 deal", "Sep"],
    [11, "2 deals", "Oct so far"],
  ])("shows the count for month %i under the pointer", async (index, count, label) => {
    renderApp(<DealsWonChart months={MONTHS} />);
    pointAt(xOf(index));
    expect(await tooltipWith(count)).toBe(`${count}${label}`);
  });
});

describe("the deals won chart's bars", () => {
  it("are as tall as each month's count, with none for a month of no wins", () => {
    renderApp(<DealsWonChart months={MONTHS} />);
    const heights = [...chart().querySelectorAll(".recharts-bar-rectangle path")].map((bar) =>
      Number(bar.getAttribute("height")),
    );
    const counts = MONTHS.map((month) => month.deals).filter((deals) => deals > 0);
    expect(heights).toHaveLength(counts.length);
    const oneDeal = heights[0];
    expect(oneDeal).toBeGreaterThan(0);
    heights.forEach((height, index) => expect(height / oneDeal).toBeCloseTo(counts[index], 3));
  });
});

describe("the sales funnel", () => {
  it("describes the value reaching each stage", () => {
    renderApp(<SalesFunnel stages={FUNNEL} />);
    expect(chart().getAttribute("aria-label")).toBe(
      "Sales funnel, value reaching each stage: New $68,000, Qualified $58,000, Proposal $30,000, Negotiation $24,000, Won $6,000",
    );
  });

  it("runs from New at the top to Won at the bottom, each with its value alongside", () => {
    renderApp(<SalesFunnel stages={FUNNEL} />);
    const heightOf = (text: string) => Number(within(chart()).getByText(text).getAttribute("y"));
    const names = ["New", "Qualified", "Proposal", "Negotiation", "Won"].map(heightOf);
    const values = ["$68,000", "$58,000", "$30,000", "$24,000", "$6,000"].map(heightOf);
    expect(names).toEqual([...names].sort((a, b) => a - b));
    expect(new Set(names).size).toBe(5);
    values.forEach((value, index) => expect(Math.abs(value - names[index])).toBeLessThan(10));
  });

  it("narrows in step with the value reaching each stage", () => {
    renderApp(<SalesFunnel stages={FUNNEL} />);
    const topEdge = (name: string) => {
      const outline = within(chart()).getByText(name).closest("g")!.querySelector("path")!.getAttribute("d")!;
      const [left, , right] = outline.match(/-?[\d.]+/g)!.map(Number);
      return right - left;
    };
    const widths = ["New", "Qualified", "Proposal", "Negotiation", "Won"].map(topEdge);
    FUNNEL.forEach(({ value }, index) => expect(widths[index] / widths[0]).toBeCloseTo(value / FUNNEL[0].value, 3));
  });

  it("shows the share carried forward into every stage but the first", () => {
    renderApp(<SalesFunnel stages={FUNNEL} />);
    expect(texts(/%$/)).toEqual(["85%", "52%", "80%", "25%"]);
  });

  it("still shows the stages nothing has reached", () => {
    const stages = FUNNEL.map((stage, index) => (index === 0 ? stage : { ...stage, value: 0, carried: 0 }));
    renderApp(<SalesFunnel stages={stages} />);
    expect(within(chart()).getByText("Won")).toBeTruthy();
    expect(texts(/^\$/)).toEqual(["$68,000", "$0", "$0", "$0", "$0"]);
    expect(texts(/%$/)).toEqual(["0%", "0%", "0%", "0%"]);
  });

  it("says what reached a stage under the pointer", async () => {
    renderApp(<SalesFunnel stages={FUNNEL} />);
    await user().hover(within(chart()).getByText("Negotiation"));
    expect(await tooltipWith("reached Negotiation")).toBe("$24,000reached Negotiation");
  });
});

describe("the pipeline band", () => {
  const BAND: Dashboard["band"] = [
    { stage: "new", value: 1000, count: 1 },
    { stage: "qualified", value: 0, count: 0 },
    { stage: "proposal", value: 9000, count: 2 },
    { stage: "negotiation", value: 3000, count: 3 },
  ];

  function blocks() {
    return [...screen.getByRole("link", { name: "Open the pipeline" }).children] as HTMLElement[];
  }

  function shares() {
    return blocks().map((block) => Number(block.style.flexGrow));
  }

  it("shows each open stage's name, value and deal count, and links to the Pipeline", () => {
    renderApp(<PipelineBand stages={BAND} />);
    expect(blocks().map((block) => [...block.children].map((line) => line.textContent))).toEqual([
      ["New", "$1,000", "1 deal"],
      ["Qualified", "$0", "0 deals"],
      ["Proposal", "$9,000", "2 deals"],
      ["Negotiation", "$3,000", "3 deals"],
    ]);
    expect(screen.getByRole("link").getAttribute("href")).toBe("/pipeline");
  });

  it("sizes the blocks by value", () => {
    renderApp(<PipelineBand stages={BAND} />);
    const [first, ...others] = shares();
    expect(others.map((share) => share / first)).toEqual([0, 9, 3]);
  });

  it("shares the width equally when no stage has any value", () => {
    renderApp(<PipelineBand stages={BAND.map((stage) => ({ ...stage, value: 0 }))} />);
    const [first, ...others] = shares();
    expect(first).toBeGreaterThan(0);
    expect(others).toEqual([first, first, first]);
  });
});
