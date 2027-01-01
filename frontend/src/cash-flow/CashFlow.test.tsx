import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { mockApi, renderApp, user } from "../test-utils";
import { CashFlow } from "./CashFlow";
import type { CashFlow as Flow } from "./queries";
import { EMPTY, FLOW, NO_BALANCE } from "./test-flow";

// No size is reported here, so the chart isn't drawn, which takes several times as long. Its own tests draw it.

// Today is October 31, 2026, as it is in the replies, so they're read once.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 9, 31, 12, 0) });
});

afterEach(() => {
  vi.useRealTimers();
});

const EMPTY_MESSAGE = "Cash flow will show here once you record a payment or mark a bill paid.";
const NO_BALANCE_LINE = "To see your cash balance, enter an opening balance in Company settings.";

async function open(flow: Flow) {
  const calls = mockApi({ "GET /cash-flow": flow });
  renderApp(<CashFlow />);
  const panel = await screen.findByRole("region", { name: "Cash flow" });
  return { calls, panel, within: within(panel) };
}

function legend() {
  return within(screen.getByRole("list", { name: "Legend" }))
    .getAllByRole("listitem")
    .map((item) => item.textContent);
}

function likelyBox() {
  return screen.getByRole<HTMLInputElement>("checkbox", { name: "Show likely deals and drafts" });
}

describe("the cash flow panel", () => {
  it("heads the chart with the balance today and at the end of the third forecast month", async () => {
    const { panel } = await open(FLOW);
    expect(panel.textContent).toContain("Balance today$62,000.00");
    expect(panel.textContent).toContain("Expected by Jan 31, 2027$70,630.50");
    expect(legend()).toEqual(["Money in", "Money out", "Balance", "Expected"]);
    expect(screen.getByRole("img")).toBeTruthy();
  });

  it("starts with the likely money off, and ticking it adds its figures alone, asking the backend for nothing", async () => {
    const { calls, panel } = await open(FLOW);
    expect(likelyBox().checked).toBe(false);
    expect(panel.textContent).not.toContain("with likely deals and drafts");

    await user().click(likelyBox());
    expect(panel.textContent).toContain("$81,130.50 with likely deals and drafts");
    expect(panel.textContent).toContain("Balance today$62,000.00");
    expect(panel.textContent).toContain("Expected by Jan 31, 2027$70,630.50");
    expect(legend()).toEqual(["Money in", "Money out", "Balance", "Expected", "Likely deals and drafts"]);
    expect(calls).toHaveLength(1);

    await user().click(likelyBox());
    expect(panel.textContent).not.toContain("with likely deals and drafts");
  });

  it("asks for an opening balance when there's none, with a link, no figures and no box to tick", async () => {
    const { panel } = await open(NO_BALANCE);
    expect(panel.textContent).toContain(NO_BALANCE_LINE);
    expect(screen.getByRole("link", { name: "Company settings" }).getAttribute("href")).toBe("/settings");
    expect(panel.textContent).not.toContain("Balance today");
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(legend()).toEqual(["Money in", "Money out", "Expected"]);
    expect(screen.queryByText(EMPTY_MESSAGE)).toBeNull();
  });

  it("says what will show here when there's nothing to draw and no opening balance", async () => {
    await open(EMPTY);
    expect(screen.getByText(EMPTY_MESSAGE)).toBeTruthy();
    expect(screen.queryByRole("img")).toBeNull();
    expect(screen.queryByRole("list", { name: "Legend" })).toBeNull();
  });

  it("shows the chart with an opening balance alone, one of $0.00 included", async () => {
    const months = EMPTY.months.map((month) => ({ ...month, balance_cents: 0 }));
    const { panel } = await open({ ...EMPTY, balance_cents: 0, months });
    expect(panel.textContent).toContain("Balance today$0.00");
    expect(screen.getByRole("img")).toBeTruthy();
    expect(screen.queryByText(EMPTY_MESSAGE)).toBeNull();
  });

  it("says so if it can't be read, and Try again reads it", async () => {
    let fails = true;
    mockApi({ "GET /cash-flow": () => (fails ? { status: 500, body: { detail: "Broken" } } : { body: FLOW }) });
    renderApp(<CashFlow />);
    expect((await screen.findByRole("alert")).textContent).toContain("Couldn't load this.");
    fails = false;
    await user().click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("region", { name: "Cash flow" })).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
  });
});

describe("pressing a month", () => {
  it.each([
    [false, ["Money in", "Money out"]],
    [true, ["Money in", "Money out", "Likely deals and drafts"]],
  ])("opens what's expected in it, with the likely money only while the box is ticked: %s", async (ticked, groups) => {
    await open(FLOW);
    if (ticked) fireEvent.click(likelyBox());
    fireEvent.click(screen.getByRole("button", { name: "See what's expected in December 2026" }));
    const dialog = within(screen.getByRole("dialog", { name: "Expected in December 2026" }));
    expect(dialog.getAllByRole("region").map((region) => region.getAttribute("aria-label"))).toEqual(groups);
  });

  it.each([
    ["Escape", (keys: ReturnType<typeof user>) => keys.keyboard("{Escape}")],
    ["Close", (keys: ReturnType<typeof user>) => keys.click(screen.getByRole("button", { name: "Close" }))],
  ])("closes with %s and gives the focus back to the month", async (_how, close) => {
    await open(FLOW);
    const keys = user();
    const october = screen.getByRole("button", { name: "See what's expected in the rest of October 2026" });
    october.focus();
    await keys.keyboard("{Enter}");
    expect(screen.getByRole("dialog", { name: "Expected in the rest of October 2026" })).toBeTruthy();

    await close(keys);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(document.activeElement).toBe(october);
  });
});
