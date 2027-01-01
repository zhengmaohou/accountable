import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { mockApi, renderApp } from "../test-utils";
import { BalanceSheet } from "./pages/BalanceSheet";
import { TODAY, entries, entry, sheet } from "./test-balance-sheet";

// With no size for the chart, which these tests don't look at, so each stays quick.
beforeEach(() => vi.useFakeTimers({ toFake: ["Date"], now: TODAY }));

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const query = (accounts: string[], offset = 0, until = "2026-12-31") =>
  `GET /accounting/entries?${accounts.map((account) => `account=${account}`).join("&")}&to=${until}&limit=100&offset=${offset}`;

const PROFIT = ["revenue", "software", "contractors", "travel", "office", "marketing", "other"].map((name) =>
  name === "revenue" ? name : `expense_${name}`,
);

async function open(routes: Record<string, unknown>, button: RegExp) {
  const calls = mockApi({ "GET /accounting/balance-sheet": sheet(), ...routes });
  renderApp(<BalanceSheet />);
  const opener = await screen.findByRole("button", { name: button });
  opener.focus();
  fireEvent.click(opener);
  return { calls, opener, dialog: within(await screen.findByRole("dialog")) };
}

const title = () => screen.getByRole("heading", { level: 2, name: / up to / }).textContent;

describe("the entries behind a figure", () => {
  it.each([
    [/^Cash /, "Cash", ["cash"], "$98,120.00"],
    [/^Receivable /, "Receivable", ["receivable"], "$48,250.00"],
    [/^Payable /, "Payable", ["payable"], "$24,310.00"],
    [/^Tax payable /, "Tax payable", ["tax_payable"], "$18,904.50"],
    [/^Owner's equity /, "Owner's equity", ["owners_equity"], "$40,000.00"],
    [/^Profit to date /, "Profit to date", PROFIT, "$63,155.50"],
    [/^Total owned /, "Total owned", ["cash", "receivable"], "$146,370.00"],
    [/^Total owed/, "Total owed and owner's", ["payable", "tax_payable", "owners_equity", ...PROFIT], "$146,370.00"],
  ])("are asked for by %s's accounts up to the day shown", async (button, name, accounts, amount) => {
    const { dialog } = await open({ [query(accounts)]: entries([]) }, button);
    expect(await dialog.findByText("No entries up to Dec 31, 2026.")).toBeTruthy();
    expect(title()).toBe(`${name} up to Dec 31, 2026`);
    expect(dialog.getByText(amount)).toBeTruthy();
    expect(dialog.getByText("0 entries")).toBeTruthy();
  });

  it("show each entry's date, words, record, person and what it added or took", async () => {
    const found = [
      entry(2),
      entry(1, {
        kind: "bill_payment",
        event: "unpaid",
        label: "Bill NS-1, Northwind Software",
        record: { type: "bill", id: 3 },
        created_by: null,
        lines: [{ account: "receivable", counted_in: "receivable", debit_cents: 2_500, credit_cents: 0 }],
      }),
    ];
    const { dialog } = await open({ [query(["receivable"])]: entries(found) }, /^Receivable /);
    const [payment, bill] = await dialog.findAllByRole("listitem");
    expect(payment.textContent).toBe("Mar 5, 2026Payment recordedPayment on INV-0042Alex Rivera-$600.00");
    expect(within(payment).getByRole("link", { name: "Payment on INV-0042" }).getAttribute("href")).toBe("/invoices/7");
    expect(bill.textContent).toBe("Mar 5, 2026Bill marked unpaidBill NS-1, Northwind Software$25.00");
    expect(dialog.getByText("2 entries")).toBeTruthy();
    expect(dialog.queryByRole("button", { name: "Show more" })).toBeNull();
  });

  it("add the next 100 with Show more until all are listed", async () => {
    const routes = {
      [query(["cash"])]: entries([entry(3), entry(2)], 3),
      [query(["cash"], 2)]: entries([entry(1, { label: "INV-0001" })], 3),
    };
    const { dialog } = await open(routes, /^Cash /);
    fireEvent.click(await dialog.findByRole("button", { name: "Show more" }));
    expect(await dialog.findByRole("link", { name: "INV-0001" })).toBeTruthy();
    expect(dialog.getAllByRole("listitem")).toHaveLength(3);
    expect(dialog.queryByRole("button", { name: "Show more" })).toBeNull();
  });

  it("say beside Show more when the next 100 can't be read, and can try again", async () => {
    let broken = true;
    const routes = {
      [query(["cash"])]: entries([entry(3), entry(2)], 3),
      [query(["cash"], 2)]: () =>
        broken ? { status: 500, body: { detail: "Something went wrong." } } : { body: entries([entry(1)], 3) },
    };
    const { dialog } = await open(routes, /^Cash /);
    fireEvent.click(await dialog.findByRole("button", { name: "Show more" }));
    const message = await dialog.findByText("Couldn't load more.");
    // Under the rows, where the button pressed is, not above them, out of sight.
    const last = dialog.getAllByRole("listitem").at(-1)!;
    expect(last.compareDocumentPosition(message) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(dialog.queryByText(/Couldn't refresh/)).toBeNull();

    broken = false;
    fireEvent.click(dialog.getByRole("button", { name: "Show more" }));
    await waitFor(() => expect(dialog.getAllByRole("listitem")).toHaveLength(3));
    expect(dialog.queryByText("Couldn't load more.")).toBeNull();
  });

  it("stay listed when the day changes and they can't be read again", async () => {
    let broken = false;
    const route = () =>
      broken ? { status: 500, body: { detail: "Something went wrong." } } : { body: entries([entry(2), entry(1)]) };
    const { dialog } = await open({ [query(["cash"])]: route }, /^Cash /);
    expect(await dialog.findAllByRole("listitem")).toHaveLength(2);

    broken = true;
    vi.setSystemTime(new Date("2027-01-01T12:00"));
    act(() => void window.dispatchEvent(new Event("focus")));
    expect(await dialog.findByText("Couldn't refresh this, so it may be out of date.")).toBeTruthy();
    expect(dialog.getAllByRole("listitem")).toHaveLength(2);
  });

  it("say so when they can't be read", async () => {
    const failed = () => ({ status: 500, body: { detail: "Something went wrong." } });
    const { dialog } = await open({ [query(["cash"])]: failed }, /^Cash /);
    expect(await dialog.findByText("Couldn't load this.")).toBeTruthy();
  });

  it("close with Close, putting focus back on the figure", async () => {
    const { dialog, opener } = await open({ [query(["cash"])]: entries([]) }, /^Cash /);
    fireEvent.click(dialog.getByRole("button", { name: "Close" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(opener));
  });

  it("are up to the stop chosen", async () => {
    mockApi({
      "GET /accounting/balance-sheet": sheet(),
      [query(["cash"], 0, "2026-11-30")]: entries([]),
    });
    renderApp(<BalanceSheet />);
    fireEvent.change(await screen.findByRole("slider"), { target: { value: "10" } });
    fireEvent.click(screen.getByRole("button", { name: /^Cash / }));
    expect(await screen.findByText("No entries up to Nov 30, 2026.")).toBeTruthy();
    expect(title()).toBe("Cash up to Nov 30, 2026");
  });
});
