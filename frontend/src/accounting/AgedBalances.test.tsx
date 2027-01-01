import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { parseISO } from "date-fns";
import { MemoryRouter, useLocation, useNavigate } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { LatePart } from "../components/charts/lateParts";
import { queryDefaults } from "../lib/queryDefaults";
import { mockApi, user } from "../test-utils";
import { AgedBalances } from "./AgedBalances";
import type { AgedBalancesReply, AgedItem, AgedOrganization } from "./queries";

const WIDTH = 300;
const PARTS: LatePart[] = ["not_due", "1_30", "31_60", "61_90", "over_90"];
const NAMES = ["Not yet due", "1 to 30 days", "31 to 60 days", "61 to 90 days", "Over 90 days"];
const COLORS = ["cerulean", "late-1", "late-2", "late-3", "raspberry"];

/** jsdom lays nothing out, so this gives the bars' column a width. */
class SizedObserver implements ResizeObserver {
  constructor(private report: ResizeObserverCallback) {}
  observe(target: Element) {
    const contentRect = new DOMRectReadOnly(0, 0, WIDTH, 0);
    this.report([{ target, contentRect, borderBoxSize: [], contentBoxSize: [], devicePixelContentBoxSize: [] }], this);
  }
  unobserve() {}
  disconnect() {}
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: parseISO("2026-12-31T12:00") });
  vi.stubGlobal("ResizeObserver", SizedObserver);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function parts(cents: number[]) {
  return Object.fromEntries(PARTS.map((part, index) => [part, String(cents[index])])) as Record<LatePart, string>;
}

function item(id: number, number: string, part: LatePart, cents: number, days: number): AgedItem {
  return { id, number, issued_on: "2026-08-01", due_date: "2026-08-31", days_past_due: days, part, owed_cents: cents };
}

function organization(id: number, name: string, cents: number[], items: AgedItem[]): AgedOrganization {
  const total = String(cents.reduce((sum, value) => sum + value, 0));
  return { id, name, parts: parts(cents), total, items };
}

function reply(on: string, organizations: AgedOrganization[], cents: number[]): AgedBalancesReply {
  return { on, organizations, parts: parts(cents), total: String(cents.reduce((sum, value) => sum + value, 0)) };
}

const IRONWOOD = organization(7, "Ironwood", [0, 0, 0, 0, 980_000], [item(12, "INV-0012", "over_90", 980_000, 122)]);
const HARBOR = organization(
  3,
  "Harbor & Pine",
  [420_000, 100, 110_000, 0, 0],
  [item(9, "INV-0009", "31_60", 110_000, 45), item(15, "INV-0015", "not_due", 420_000, 0)],
);
const CUSTOMERS = reply("2026-12-31", [IRONWOOD, HARBOR], [420_000, 100, 110_000, 0, 980_000]);
const SUPPLIERS = reply(
  "2026-12-31",
  [organization(5, "Wayfarer Travel", [0, 5000, 0, 0, 0], [item(4, "WT77120", "1_30", 5000, 1)])],
  [0, 5000, 0, 0, 0],
);
const NOTHING = [0, 0, 0, 0, 0];

const URL = "GET /accounting/aged-balances?side=customers";
const ROUTES = { [URL]: CUSTOMERS, "GET /accounting/aged-balances?side=suppliers": SUPPLIERS };

/** Where the app is, and a Back button, as the browser's. */
function Address() {
  const location = useLocation();
  const navigate = useNavigate();
  return (
    <>
      <output data-testid="address">{location.pathname + location.search}</output>
      <button type="button" onClick={() => void navigate(-1)}>
        Back
      </button>
    </>
  );
}

const address = () => screen.getByTestId("address").textContent;

let client: QueryClient;

function open(routes: Record<string, unknown> = ROUTES, ...entries: string[]) {
  const calls = mockApi(routes);
  client = new QueryClient({ defaultOptions: queryDefaults });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={entries.length ? entries : ["/accounting/aged-balances"]}>
        <AgedBalances />
        <Address />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return calls;
}

const table = () => screen.findByRole("table");
const text = (element: Element) => element.textContent;
const dateBox = () => screen.getByLabelText<HTMLInputElement>("Balances on");

function cells(row: Element) {
  return [...row.children].map(text);
}

/** The organizations' rows and the totals row, leaving out the headings. */
async function rows() {
  return [...(await table()).querySelectorAll("tbody > tr:not([aria-hidden]), tfoot > tr")];
}

function rowOf(name: string) {
  return screen.getByRole("button", { name }).closest("tr")!;
}

function segments(name: string) {
  return [...rowOf(name).querySelectorAll("path.recharts-rectangle")];
}

describe("the Aged balances page", () => {
  it("lists what customers owe, in the reply's order, with a totals row", async () => {
    open();

    const [header] = within(await table()).getAllByRole("row");
    expect(cells(header)).toEqual(["Customer", "", ...NAMES, "Total"]);
    expect((await rows()).map(cells)).toEqual([
      ["Ironwood", "", "$0.00", "$0.00", "$0.00", "$0.00", "$9,800.00", "$9,800.00"],
      ["Harbor & Pine", "", "$4,200.00", "$1.00", "$1,100.00", "$0.00", "$0.00", "$5,301.00"],
      ["Total", "", "$4,200.00", "$1.00", "$1,100.00", "$0.00", "$9,800.00", "$15,101.00"],
    ]);
    expect(screen.getByRole("button", { name: "Customers owe us" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button", { name: "We owe suppliers" }).getAttribute("aria-pressed")).toBe("false");
  });

  it("shows what we owe suppliers once that view is chosen, and keeps it in the address", async () => {
    open();
    await table();

    await user().click(screen.getByRole("button", { name: "We owe suppliers" }));

    expect(await screen.findByRole("button", { name: "Wayfarer Travel" })).toBeTruthy();
    expect(screen.getByRole("columnheader", { name: "Supplier" })).toBeTruthy();
    expect(address()).toBe("/accounting/aged-balances?view=suppliers");

    await user().click(screen.getByRole("button", { name: "Customers owe us" }));
    expect(await screen.findByRole("button", { name: "Ironwood" })).toBeTruthy();
    expect(address()).toBe("/accounting/aged-balances");
  });

  it("draws each organization's parts in their colors, its bar as long as its total against the largest", async () => {
    open();
    await table();
    const drawn = (name: string) =>
      segments(name).map((segment) => [segment.getAttribute("fill"), Number(segment.getAttribute("width"))]);

    const [[color, width]] = drawn("Ironwood");
    expect(color).toBe("var(--color-raspberry)");
    expect(width).toBeCloseTo(WIDTH);
    expect(segments("Ironwood")[0].getAttribute("height")).toBe("10");
    const harbor = drawn("Harbor & Pine");
    expect(harbor.map(([fill]) => fill)).toEqual(
      ["cerulean", "late-1", "late-2"].map((name) => `var(--color-${name})`),
    );
    // A dollar in $9,800 is too small to see, so it's drawn 4px long.
    expect(harbor[1][1]).toBeCloseTo(4);
    for (const [index, name] of NAMES.entries()) {
      expect(screen.getByTestId(`swatch-${PARTS[index]}`).className).toContain(`bg-${COLORS[index]}`);
      expect(screen.getByRole("columnheader", { name })).toBeTruthy();
    }
  });

  it("opens a row's invoices by click, Enter and Space, several at once, with links", async () => {
    open();
    await table();
    const pressed = user();
    const harbor = screen.getByRole("button", { name: "Harbor & Pine" });
    const ironwood = screen.getByRole("button", { name: "Ironwood" });

    await pressed.click(rowOf("Ironwood").children[2]);
    harbor.focus();
    await pressed.keyboard("{Enter}");

    expect([ironwood, harbor].map((button) => button.getAttribute("aria-expanded"))).toEqual(["true", "true"]);
    const theirs = screen.getByRole("list", { name: "Open with Harbor & Pine" });
    expect(within(theirs).getAllByRole("listitem").map(text)).toEqual([
      "INV-0009Issued Aug 1, 2026Due Aug 31, 202645 days31 to 60 days$1,100.00",
      // Not yet due, so it gives no days past due (J28).
      "INV-0015Issued Aug 1, 2026Due Aug 31, 2026Not yet due$4,200.00",
    ]);
    expect(within(theirs).getByRole("link", { name: "INV-0009" }).getAttribute("href")).toBe("/invoices/9");
    const pages = screen.getAllByRole("link", { name: "Organization's page" });
    expect(pages.map((link) => link.getAttribute("href"))).toEqual(["/organizations/7", "/organizations/3"]);

    await pressed.keyboard(" ");
    expect(harbor.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByRole("list", { name: "Open with Harbor & Pine" })).toBeNull();
    expect(screen.getByRole("list", { name: "Open with Ironwood" })).toBeTruthy();
  });

  it("links a supplier's bills, and closes every row when the view changes", async () => {
    open();
    await table();
    const clicks = user();
    await clicks.click(screen.getByRole("button", { name: "Ironwood" }));

    await clicks.click(screen.getByRole("button", { name: "We owe suppliers" }));
    await clicks.click(await screen.findByRole("button", { name: "Wayfarer Travel" }));
    expect(screen.getByRole("link", { name: "WT77120" }).getAttribute("href")).toBe("/bills/4");
    expect(screen.getByRole("listitem").textContent).toContain("Billed Aug 1, 2026Due Aug 31, 20261 day1 to 30");

    await clicks.click(screen.getByRole("button", { name: "Customers owe us" }));
    const ironwood = await screen.findByRole("button", { name: "Ironwood" });
    expect(ironwood.getAttribute("aria-expanded")).toBe("false");
  });
});

describe("the date", () => {
  const EARLIER = { [`${URL}&on=2026-11-30`]: reply("2026-11-30", [HARBOR], [420_000, 100, 110_000, 0, 0]) };

  it("starts on today, which sends no date, and takes no later day", async () => {
    const calls = open();
    await table();

    expect(dateBox().value).toBe("2026-12-31");
    expect(dateBox().max).toBe("2026-12-31");
    expect(calls.map((call) => call.path)).toEqual(["/accounting/aged-balances?side=customers"]);
  });

  it("puts the day shown back in a box left on a later day", async () => {
    open({ ...ROUTES, ...EARLIER }, "/accounting/aged-balances?date=2026-11-30");
    await table();

    fireEvent.change(dateBox(), { target: { value: "2027-03-01" } });
    fireEvent.blur(dateBox());

    expect(dateBox().value).toBe("2026-11-30");
    expect(address()).toBe("/accounting/aged-balances?date=2026-11-30");
  });

  it("is read from the address, and an earlier one chosen is written to it", async () => {
    open({ ...ROUTES, ...EARLIER }, "/accounting/aged-balances?date=2026-11-30");
    await table();
    expect(dateBox().value).toBe("2026-11-30");
    expect(screen.queryByRole("button", { name: "Ironwood" })).toBeNull();

    fireEvent.change(dateBox(), { target: { value: "2026-12-31" } });
    expect(await screen.findByRole("button", { name: "Ironwood" })).toBeTruthy();
    expect(address()).toBe("/accounting/aged-balances");

    fireEvent.change(dateBox(), { target: { value: "2026-11-30" } });
    await waitFor(() => expect(address()).toBe("/accounting/aged-balances?date=2026-11-30"));
  });

  it.each(["2026-02-30", "2027-01-01", "2026-12-31", "yesterday", "0002-01-01"])(
    "shows today's balances for %s in the address, and drops it",
    async (date) => {
      const calls = open(ROUTES, `/accounting/aged-balances?date=${date}`);
      await table();

      expect(address()).toBe("/accounting/aged-balances");
      expect(calls.map((call) => call.path)).toEqual(["/accounting/aged-balances?side=customers"]);
    },
  );

  it.each(["", "0002-11-30", "2027-01-01"])("leaves the page as it was while the box says %j", async (value) => {
    const calls = open({ ...ROUTES, ...EARLIER }, "/accounting/aged-balances?date=2026-11-30");
    await table();

    fireEvent.change(dateBox(), { target: { value } });

    expect(address()).toBe("/accounting/aged-balances?date=2026-11-30");
    expect(calls).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Harbor & Pine" })).toBeTruthy();
  });

  it("follows the address back to the date it had", async () => {
    open({ ...ROUTES, ...EARLIER }, "/accounting/aged-balances?date=2026-11-30", "/accounting/aged-balances");
    await table();
    // The router starts on the last entry.
    expect(dateBox().value).toBe("2026-12-31");

    fireEvent.click(screen.getByRole("button", { name: "Back" }));

    await waitFor(() => expect(dateBox().value).toBe("2026-11-30"));
  });

  it("reads again when the day changes, with today's date following it", async () => {
    const calls = open();
    await table();

    vi.setSystemTime(parseISO("2027-01-01T00:01"));
    window.dispatchEvent(new Event("focus"));

    await waitFor(() => expect(calls).toHaveLength(2));
    expect(dateBox().value).toBe("2027-01-01");
  });

  const broken = () => ({ status: 500, body: { detail: "Broken" } });
  const offline = () => {
    throw new TypeError("Failed to fetch");
  };

  it.each([
    ["the backend fails", broken, true],
    ["there's no connection", offline, false],
  ])("keeps the balances and open rows when a new day's read fails because %s (J30, N6)", async (_, fail, warns) => {
    let failing = false;
    const calls = open({ [URL]: () => (failing ? fail() : { body: CUSTOMERS }) });
    await table();
    await user().click(screen.getByRole("button", { name: "Ironwood" }));

    failing = true;
    vi.setSystemTime(parseISO("2027-01-01T00:01"));
    window.dispatchEvent(new Event("focus"));

    await waitFor(() => expect(calls).toHaveLength(2));
    await waitFor(() => expect(client.isFetching()).toBe(0));
    expect(screen.getByRole("list", { name: "Open with Ironwood" })).toBeTruthy();
    expect(screen.queryByText("Couldn't load this.")).toBeNull();
    const warned = screen.queryByText("Couldn't refresh this, so it may be out of date.");
    // A lost connection has its own message across the top instead.
    expect(warned !== null).toBe(warns);
  });
});

describe("with nothing owed, or nothing read", () => {
  it.each([
    ["customers", "", "Nothing owed to us."],
    ["suppliers", "", "We owe nothing."],
    ["customers", "2026-11-30", "Nothing was owed to us on Nov 30, 2026."],
    ["suppliers", "2026-11-30", "We owed nothing on Nov 30, 2026."],
  ])("says so for %s on %j, with no table", async (side, date, message) => {
    const on = date ? `&on=${date}` : "";
    open(
      { [`GET /accounting/aged-balances?side=${side}${on}`]: reply(date || "2026-12-31", [], NOTHING) },
      `/accounting/aged-balances?view=${side}${date ? `&date=${date}` : ""}`,
    );

    expect(await screen.findByText(message)).toBeTruthy();
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("says the read failed, with Try again, and shows no figures", async () => {
    let failing = true;
    open({ [URL]: () => (failing ? { status: 500, body: { detail: "Broken" } } : { body: CUSTOMERS }) });

    expect(await screen.findByText("Couldn't load this.")).toBeTruthy();
    expect(screen.queryByRole("table")).toBeNull();
    expect(screen.queryByText("Nothing owed to us.")).toBeNull();

    failing = false;
    await user().click(screen.getByRole("button", { name: "Try again" }));
    expect(await table()).toBeTruthy();
  });
});
