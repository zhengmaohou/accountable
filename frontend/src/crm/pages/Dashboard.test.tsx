import { screen, waitFor, within } from "@testing-library/react";
import { toast } from "sonner";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { mockApi, renderApp, user } from "../../test-utils";
import type { Dashboard as Figures, FollowUp, TimelineEntry } from "../queries";
import { Dashboard } from "./Dashboard";

const LABELS = ["Nov", "Dec", "Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct"];
const WON_DEALS = "/deals?stage=won&sort=close_date&dir=desc";

const FOLLOW_UPS: FollowUp[] = [
  {
    id: 1,
    description: "Send the contract",
    follow_up_date: "2026-10-22",
    overdue: true,
    about: { kind: "contact", id: 11, name: "Sam Carter" },
  },
  {
    id: 2,
    description: "Chase the invoice",
    follow_up_date: "2026-10-30",
    overdue: true,
    about: { kind: "deal", id: 7, name: "Annual support" },
  },
  {
    id: 3,
    description: "Book the demo",
    follow_up_date: "2026-10-31",
    overdue: false,
    about: { kind: "deal", id: 8, name: "Lobby refit" },
  },
  {
    id: 4,
    description: "Ask about budget",
    follow_up_date: "2026-11-09",
    overdue: false,
    about: { kind: "contact", id: 12, name: "Elena Petrova" },
  },
];

function recent(entry: Partial<TimelineEntry>): TimelineEntry {
  return {
    kind: "activity",
    id: 1,
    at: new Date(2026, 9, 30, 14, 5).toISOString(),
    type: "call",
    description: "Talked through the quote",
    follow_up_date: null,
    follow_up_done: false,
    about: { kind: "contact", id: 11, name: "Sam Carter" },
    ...entry,
  };
}

const FIGURES: Figures = {
  today: "2026-10-31",
  overdue_follow_ups: 2,
  late_deals: 5,
  revenue_this_month: 42000,
  revenue_last_month: 7000,
  deals_won_this_month: 3,
  deals_won_last_month: 1,
  open_pipeline: 10000,
  open_deals: 4,
  expected_revenue: 3650,
  expected_share: 37,
  months: LABELS.map((label, index) => ({
    month: index < 2 ? `2025-${index + 11}` : `2026-${String(index - 1).padStart(2, "0")}`,
    label,
    revenue: { Sep: 7000, Oct: 42000 }[label] ?? 0,
    deals: { Sep: 1, Oct: 3 }[label] ?? 0,
  })),
  band: [
    { stage: "new", value: 1000, count: 1 },
    { stage: "qualified", value: 0, count: 0 },
    { stage: "proposal", value: 9000, count: 3 },
    { stage: "negotiation", value: 0, count: 0 },
  ],
  funnel: [
    { stage: "new", value: 59000, carried: null },
    { stage: "qualified", value: 58000, carried: 98 },
    { stage: "proposal", value: 58000, carried: 100 },
    { stage: "negotiation", value: 49000, carried: 84 },
    { stage: "won", value: 49000, carried: 100 },
  ],
  follow_ups: { overdue: 2, upcoming: 2, items: FOLLOW_UPS },
  recent: [
    recent({ id: 1 }),
    recent({
      kind: "stage_change",
      id: 1,
      at: new Date(2026, 9, 29, 9, 30).toISOString(),
      type: null,
      description: "Moved from Proposal to Negotiation",
      about: { kind: "deal", id: 7, name: "Annual support" },
    }),
  ],
};

const EMPTY: Figures = {
  today: "2026-10-31",
  overdue_follow_ups: 0,
  late_deals: 0,
  revenue_this_month: 0,
  revenue_last_month: 0,
  deals_won_this_month: 0,
  deals_won_last_month: 0,
  open_pipeline: 0,
  open_deals: 0,
  expected_revenue: 0,
  expected_share: 0,
  months: FIGURES.months.map((month) => ({ ...month, revenue: 0, deals: 0 })),
  band: FIGURES.band.map((stage) => ({ ...stage, value: 0, count: 0 })),
  funnel: FIGURES.funnel.map((stage, index) => ({ ...stage, value: 0, carried: index === 0 ? null : 0 })),
  follow_ups: { overdue: 0, upcoming: 0, items: [] },
  recent: [],
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 9, 31, 10, 0) });
});

afterEach(() => {
  vi.useRealTimers();
});

async function show(changes: Partial<Figures> = {}, routes = {}) {
  const calls = mockApi({ "GET /dashboard": { ...FIGURES, ...changes }, ...routes });
  const view = renderApp(<Dashboard />);
  await screen.findByTestId("summary");
  return { ...view, calls };
}

function panel(name: string) {
  return within(screen.getByRole("region", { name }));
}

function hrefOf(link: HTMLElement) {
  return link.getAttribute("href");
}

function followUp(description: string) {
  return within(screen.getByText(description).closest("li")!);
}

function followUpNames() {
  return panel("Follow-ups")
    .getAllByRole("checkbox")
    .map((box) => box.getAttribute("aria-label"));
}

/** Holds back the reply to a save until it's released. */
function holdSaves() {
  const reply = globalThis.fetch;
  let release = () => {};
  const released = new Promise<void>((resolve) => (release = resolve));
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    if (init?.method === "PATCH") await released;
    return reply(url, init);
  });
  return () => release();
}

describe("the summary line", () => {
  it.each([
    [2, 5, "2 follow-ups overdue and 5 deals running late."],
    [1, 1, "1 follow-up overdue and 1 deal running late."],
    [0, 3, "No follow-ups overdue and 3 deals running late."],
    [4, 0, "4 follow-ups overdue and no deals running late."],
  ])("with %i overdue and %i late", async (overdue_follow_ups, late_deals, line) => {
    await show({ overdue_follow_ups, late_deals });
    expect(screen.getByTestId("summary").textContent).toBe(line);
  });
});

describe("the headline figures", () => {
  it("show revenue won this month beside last month's, linked to the won deals", async () => {
    await show();
    const link = panel("Revenue won").getByRole("link");
    expect(link.textContent).toBe("Revenue won in October$42,000September $7,000");
    expect(hrefOf(link)).toBe(WON_DEALS);
  });

  it("show deals won this month beside last month's, linked to the won deals", async () => {
    await show();
    expect(hrefOf(panel("Deals won").getByRole("link", { name: "Deals won in October" }))).toBe(WON_DEALS);
    expect(screen.getByTestId("deals-this-month").textContent).toBe("3");
    expect(screen.getByTestId("deals-last-month").textContent).toBe("September 1");
  });

  it("show the open pipeline and its deal count, linked to the Pipeline", async () => {
    await show();
    const link = panel("Open pipeline").getByRole("link", { name: /^Open pipeline/ });
    expect(link.textContent).toBe("Open pipeline$10,0004 open deals");
    expect(hrefOf(link)).toBe("/pipeline");
  });

  it("show expected revenue as a share of the open pipeline, linked to the Pipeline", async () => {
    await show();
    const link = panel("Open pipeline").getByRole("link", { name: /^Expected revenue/ });
    expect(link.textContent).toBe("Expected revenue$3,65037% of open pipeline");
    expect(hrefOf(link)).toBe("/pipeline");
  });

  it.each([
    ["2026-01-15", "January", "December"],
    // West of UTC, a date wrongly read as UTC falls in the month before.
    ["2026-03-01", "March", "February"],
    ["2026-03-31", "March", "February"],
  ])(
    "name the months of the backend's date, %s, whatever this computer's clock says",
    async (today, month, lastMonth) => {
      vi.setSystemTime(new Date(2030, 6, 15, 10, 0));
      await show({ today });
      expect(screen.getByText(`Revenue won in ${month}`)).toBeTruthy();
      expect(screen.getByText(`Deals won in ${month}`)).toBeTruthy();
      expect(screen.getByTestId("revenue-last-month").textContent).toBe(`${lastMonth} $7,000`);
      expect(screen.getByTestId("deals-last-month").textContent).toBe(`${lastMonth} 1`);
    },
  );
});

describe("follow-ups", () => {
  it("are counted in the heading and listed in order", async () => {
    await show();
    expect(screen.getByTestId("follow-up-counts").textContent).toBe("2 overdue, 2 upcoming");
    expect(followUpNames()).toEqual([
      "Mark Send the contract done",
      "Mark Chase the invoice done",
      "Mark Book the demo done",
      "Mark Ask about budget done",
    ]);
  });

  it("link to their contact or deal", async () => {
    await show();
    expect(hrefOf(followUp("Send the contract").getByRole("link", { name: "Sam Carter" }))).toBe("/contacts/11");
    expect(hrefOf(followUp("Chase the invoice").getByRole("link", { name: "Annual support" }))).toBe("/deals/7");
  });

  it("show their date, with a chip on the overdue ones and Today for one due today", async () => {
    await show();
    expect(followUp("Chase the invoice").getByText("Oct 30")).toBeTruthy();
    expect(followUp("Chase the invoice").getByText("Overdue")).toBeTruthy();
    expect(followUp("Book the demo").getByText("Today")).toBeTruthy();
    expect(followUp("Book the demo").queryByText("Overdue")).toBeNull();
    expect(followUp("Ask about budget").getByText("Nov 9")).toBeTruthy();
    expect(followUp("Ask about budget").queryByText("Overdue")).toBeNull();
  });

  it("leave the list and the counts when ticked", async () => {
    let done = false;
    const left = FOLLOW_UPS.slice(1);
    const { calls } = await show(
      {},
      {
        "GET /dashboard": () => ({
          body: done
            ? { ...FIGURES, overdue_follow_ups: 1, follow_ups: { overdue: 1, upcoming: 2, items: left } }
            : FIGURES,
        }),
        "PATCH /activities/1": () => {
          done = true;
          return { body: { id: 1 } };
        },
      },
    );

    await user().click(screen.getByRole("checkbox", { name: "Mark Send the contract done" }));

    await waitFor(() => expect(screen.queryByText("Send the contract")).toBeNull());
    expect(screen.getByTestId("follow-up-counts").textContent).toBe("1 overdue, 2 upcoming");
    expect(screen.getByTestId("summary").textContent).toBe("1 follow-up overdue and 5 deals running late.");
    await waitFor(() =>
      expect(calls.filter((call) => call.method === "PATCH")).toEqual([
        { method: "PATCH", path: "/activities/1", body: { follow_up_done: true } },
      ]),
    );
  });

  it("leave before the server replies, and come back in their place when the tick can't be saved", async () => {
    const failure = vi.spyOn(toast, "error");
    await show({}, { "PATCH /activities/2": () => ({ status: 500, body: { detail: "Something went wrong." } }) });
    const release = holdSaves();

    await user().click(screen.getByRole("checkbox", { name: "Mark Chase the invoice done" }));
    await waitFor(() => expect(screen.queryByText("Chase the invoice")).toBeNull());
    expect(screen.getByTestId("follow-up-counts").textContent).toBe("1 overdue, 2 upcoming");
    expect(failure).not.toHaveBeenCalled();

    release();
    await waitFor(() =>
      expect(failure).toHaveBeenCalledWith("Couldn't save that. Check that Accountable is still running."),
    );
    await waitFor(() => expect(followUpNames()[1]).toBe("Mark Chase the invoice done"));
    expect(followUp("Chase the invoice").getByRole<HTMLInputElement>("checkbox").checked).toBe(false);
    expect(screen.getByTestId("follow-up-counts").textContent).toBe("2 overdue, 2 upcoming");
  });
});

describe("recent activity", () => {
  it("shows what happened, when, and a link to its contact or deal", async () => {
    await show();
    const [call, move] = panel("Recent activity").getAllByRole("listitem");
    expect(within(call).getByText("Talked through the quote")).toBeTruthy();
    expect(within(call).getByText("Oct 30, 2:05 PM")).toBeTruthy();
    expect(hrefOf(within(call).getByRole("link", { name: "Sam Carter" }))).toBe("/contacts/11");
    expect(within(move).getByText("Moved from Proposal to Negotiation")).toBeTruthy();
    expect(within(move).getByText("Oct 29, 9:30 AM")).toBeTruthy();
    expect(hrefOf(within(move).getByRole("link", { name: "Annual support" }))).toBe("/deals/7");
  });
});

describe("with no records", () => {
  it("every chart and list says what will show there", async () => {
    await show(EMPTY);
    expect(screen.getByTestId("summary").textContent).toBe("No follow-ups overdue and no deals running late.");
    expect(panel("Revenue won").getByText("Revenue will show here once you've won a deal.")).toBeTruthy();
    expect(panel("Deals won").getByText("Wins will show here month by month.")).toBeTruthy();
    expect(panel("Sales funnel").getByText("Deals will show here once you've added some.")).toBeTruthy();
    expect(panel("Follow-ups").getByText("No follow-ups due.")).toBeTruthy();
    expect(panel("Recent activity").getByText("Nothing has happened yet.")).toBeTruthy();
    expect(screen.queryByRole("img")).toBeNull();
  });

  it("the figures are zero", async () => {
    await show(EMPTY);
    expect(screen.getByTestId("revenue-this-month").textContent).toBe("$0");
    expect(screen.getByTestId("deals-this-month").textContent).toBe("0");
    expect(panel("Open pipeline").getByText("0 open deals")).toBeTruthy();
    expect(panel("Open pipeline").getByText("0% of open pipeline")).toBeTruthy();
  });

  it("the charts replace those messages once there are deals", async () => {
    await show();
    expect(panel("Revenue won").getByRole("img", { name: /^Revenue won per month/ })).toBeTruthy();
    expect(panel("Deals won").getByRole("img", { name: /^Deals won per month/ })).toBeTruthy();
    expect(panel("Sales funnel").getByRole("img", { name: /^Sales funnel/ })).toBeTruthy();
    expect(screen.queryByText(/will show here/)).toBeNull();
  });
});

describe("a failed read", () => {
  const FAILED = { status: 500, body: { detail: "Something went wrong." } };

  it("says so without any figures, and shows them after trying again", async () => {
    let working = false;
    mockApi({ "GET /dashboard": () => (working ? { body: FIGURES } : FAILED) });
    renderApp(<Dashboard />);
    expect((await screen.findByRole("alert")).textContent).toContain("Couldn't load this.");
    expect(screen.queryByTestId("revenue-this-month")).toBeNull();

    working = true;
    await user().click(screen.getByRole("button", { name: "Try again" }));
    expect((await screen.findByTestId("revenue-this-month")).textContent).toBe("$42,000");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("keeps the figures it has when a later read fails, and says so", async () => {
    let working = true;
    const { client } = await show({}, { "GET /dashboard": () => (working ? { body: FIGURES } : FAILED) });
    working = false;
    void client.invalidateQueries();
    expect((await screen.findByRole("alert")).textContent).toContain(
      "Couldn't refresh this, so it may be out of date.",
    );
    expect(screen.getByTestId("revenue-this-month").textContent).toBe("$42,000");
  });
});
