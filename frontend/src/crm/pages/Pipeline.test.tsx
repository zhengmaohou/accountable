import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { toast } from "sonner";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { META, mockApi, renderApp, user } from "../../test-utils";
import { STAGES } from "../deals";
import type { Deal, Stage } from "../queries";
import { Pipeline } from "./Pipeline";

function deal(id: number, stage: Stage, value: number, probability: number, close_date = "2026-12-18"): Deal {
  return {
    id,
    name: `Deal ${id}`,
    organization_id: 1,
    organization_name: "Harbor & Pine",
    main_contact_id: 11,
    main_contact_name: "Sam Carter",
    stage,
    value,
    probability,
    expected_revenue: Math.round((value * probability) / 100),
    close_date,
    position: 0,
  };
}

// Open: 1,000 + 5,000 + 4,000 = 10,000. Expected: 50 + 2,000 + 2,800 = 4,850.
const DEALS = [
  deal(1, "new", 1000, 5),
  deal(2, "proposal", 5000, 40, "2026-10-30"),
  deal(3, "negotiation", 4000, 70, "2026-10-31"),
  deal(4, "won", 9000, 100, "2026-10-01"),
  deal(5, "lost", 7000, 0, "2026-10-02"),
];

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 9, 31, 10, 0) });
});

afterEach(() => {
  vi.useRealTimers();
});

function api(routes = {}) {
  return mockApi({
    "GET /meta": META,
    "GET /deals": DEALS,
    "GET /contacts": [],
    "GET /organizations": [],
    ...routes,
  });
}

async function show(routes = {}) {
  api(routes);
  renderApp(<Pipeline />);
  await screen.findByTestId("board-value");
}

function totals() {
  return [screen.getByTestId("board-value").textContent, screen.getByTestId("board-expected").textContent];
}

function column(name: string) {
  return within(screen.getByRole("region", { name }));
}

function card(id: number) {
  return screen.getByRole("link", { name: new RegExp(`Deal ${id}`) });
}

describe("the board's totals", () => {
  it("count open deals only", async () => {
    await show();
    expect(totals()).toEqual(["$10,000", "$4,850"]);
  });

  it("are left out until the deals arrive, rather than showing $0", async () => {
    api();
    renderApp(<Pipeline />);
    expect(screen.queryByTestId("board-value")).toBeNull();
    expect(screen.queryByText("No deals yet. Add the first one.")).toBeNull();
    expect(await screen.findByTestId("board-value")).toBeTruthy();
  });
});

it("marks open deals with a close date before today as late", async () => {
  await show();
  const late = [1, 2, 3, 4, 5].filter((id) => within(card(id)).queryByText("Late"));
  expect(late).toEqual([2]);
});

describe("Add deal", () => {
  it.each([
    ["New", "new", "5"],
    ["Negotiation", "negotiation", "70"],
  ])("opens the form at %s from that column, and Cancel closes it", async (name, stage, probability) => {
    await show();
    await user().click(screen.getByRole("button", { name: `Add deal to ${name}` }));
    const form = within(await screen.findByRole("dialog", { name: "Add deal" }));
    expect(form.getByLabelText<HTMLSelectElement>("Stage").value).toBe(stage);
    expect(form.getByLabelText<HTMLInputElement>("Probability").value).toBe(probability);

    await user().click(form.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

it("invites the first deal when there are none, with every column ready for one", async () => {
  await show({ "GET /deals": [] });
  expect(screen.getByText("No deals yet. Add the first one.")).toBeTruthy();
  expect(totals()).toEqual(["$0", "$0"]);
  expect(screen.getAllByRole("button", { name: /^Add deal to/ })).toHaveLength(6);
});

it("doesn't invite a first deal when there are some", async () => {
  await show();
  expect(screen.queryByText("No deals yet. Add the first one.")).toBeNull();
});

it("says when the deals can't be read, without figures or an empty board, and tries again", async () => {
  let working = false;
  api({ "GET /deals": () => (working ? { body: DEALS } : { status: 500, body: { detail: "Something went wrong." } }) });
  renderApp(<Pipeline />);
  expect((await screen.findByRole("alert")).textContent).toContain("Couldn't load this.");
  expect(screen.queryByTestId("board-value")).toBeNull();
  expect(screen.queryByText("No deals yet. Add the first one.")).toBeNull();

  working = true;
  await user().click(screen.getByRole("button", { name: "Try again" }));
  expect(await screen.findByTestId("board-value")).toBeTruthy();
  expect(totals()).toEqual(["$10,000", "$4,850"]);
});

describe("moving a card", () => {
  const COLUMN_WIDTH = 100;

  /** jsdom has no layout, so this stands the six columns side by side. */
  function layOutColumns() {
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
      const lifted = this.closest<HTMLElement>('[style*="position: fixed"]');
      if (lifted) return new DOMRect(parseFloat(lifted.style.left), parseFloat(lifted.style.top), COLUMN_WIDTH, 80);
      const name = this.closest("section")?.getAttribute("aria-label")?.toLowerCase();
      return new DOMRect(STAGES.indexOf(name as Stage) * COLUMN_WIDTH, 0, COLUMN_WIDTH, 80);
    });
  }

  /** dnd-kit measures and starts listening in timers, a tick after each event. */
  async function dragOneColumnRight(id: number) {
    fireEvent.pointerDown(card(id), { isPrimary: true, button: 0, clientX: 10, clientY: 10 });
    for (const clientX of [20, 60, 110]) {
      fireEvent.pointerMove(document, { clientX, clientY: 10 });
      await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
    }
    fireEvent.pointerUp(document);
  }

  /** Holds back the reply to a move until it's released. */
  function holdMoves() {
    const reply = globalThis.fetch;
    let release = () => {};
    const released = new Promise<void>((resolve) => (release = resolve));
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
      if (url.endsWith("/move")) await released;
      return reply(url, init);
    });
    return () => release();
  }

  it("changes every figure before the server replies, and puts them back if the save fails", async () => {
    const failure = vi.spyOn(toast, "error");
    layOutColumns();
    await show({ "POST /deals/3/move": () => ({ status: 500, body: { detail: "Something went wrong." } }) });
    const release = holdMoves();

    await dragOneColumnRight(3);

    // Without Deal 3, 1,000 + 5,000 is open and 50 + 2,000 is expected. Won has 9,000 + 4,000.
    await waitFor(() => expect(totals()).toEqual(["$6,000", "$2,050"]));
    expect(column("Won").getByText("$13,000")).toBeTruthy();
    expect(failure).not.toHaveBeenCalled();

    release();
    await waitFor(() => expect(failure).toHaveBeenCalledWith("Couldn't move that deal, so it's back where it was."));
    await waitFor(() => expect(totals()).toEqual(["$10,000", "$4,850"]));
    expect(column("Negotiation").getByRole("link", { name: /Deal 3/ })).toBeTruthy();
  });
});
