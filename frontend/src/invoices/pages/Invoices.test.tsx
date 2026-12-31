import { screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { describe, expect, it } from "vitest";

import { queryDefaults } from "../../lib/queryDefaults";
import { mockApi, user } from "../../test-utils";
import type { InvoiceRow, InvoiceStatus } from "../queries";
import { Invoices } from "./Invoices";

function invoice(id: number, status: InvoiceStatus, changes: Partial<InvoiceRow> = {}): InvoiceRow {
  const draft = status === "draft";
  const total = 100000 * id;
  const paid = status === "paid" ? total : status === "part_paid" ? 25000 : 0;
  return {
    id,
    number: draft ? null : `INV-${String(id).padStart(4, "0")}`,
    status,
    deal: { id: 70 + id, name: `Deal ${id}` },
    organization: { id: 100 + id, name: id % 2 ? "Harbor & Pine" : "Fernhill Veterinary" },
    issued_on: draft ? null : `2026-10-${String(10 + id).padStart(2, "0")}`,
    due_on: draft ? null : `2026-11-${String(9 + id).padStart(2, "0")}`,
    total_cents: total,
    paid_cents: paid,
    balance_cents: draft || status === "void" ? null : total - paid,
    ...changes,
  };
}

const ROWS: InvoiceRow[] = [
  invoice(1, "paid"),
  invoice(2, "overdue"),
  invoice(3, "void"),
  invoice(4, "part_paid"),
  invoice(5, "issued"),
  invoice(6, "draft"),
  invoice(7, "draft", { organization: null }),
  invoice(8, "overdue"),
];

function Address() {
  const location = useLocation();
  return <output data-testid="address">{location.pathname + location.search}</output>;
}

async function open(rows: InvoiceRow[] = ROWS, at = "/invoices", matching = rows.length > 0) {
  const calls = mockApi({ "GET /invoices": rows });
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: queryDefaults })}>
      <MemoryRouter initialEntries={[at]}>
        <Routes>
          <Route path="/invoices" element={<Invoices />} />
          <Route path="*" element={<p>Elsewhere</p>} />
        </Routes>
        <Address />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  await waitFor(() => expect(calls.length).toBeGreaterThan(0));
  await screen.findByRole("heading", { level: 1, name: "Invoices" });
  if (matching) await waitFor(() => expect(document.querySelector("tbody tr")).toBeTruthy());
  return calls;
}

function address() {
  return screen.getByTestId("address").textContent;
}

function rows() {
  return [...document.querySelectorAll("tbody tr")].map((row) =>
    [...row.querySelectorAll("td")].map((cell) => cell.textContent),
  );
}

function numbers() {
  return rows().map((cells) => cells[0]);
}

/** A status in the filter, which has its count after its name. */
function filter(status: string) {
  const group = within(screen.getByRole("group", { name: "Filter by status" }));
  return group.getByRole("button", { name: new RegExp(`^${status}\\d+$`) });
}

describe("the Invoices table", () => {
  it("has a column for the number, who it's for, its status, its dates and what's owed", async () => {
    await open();
    expect([...document.querySelectorAll("thead th")].map((heading) => heading.textContent)).toEqual([
      "Number",
      "Organization",
      "Deal",
      "Status",
      "Issued",
      "Due",
      "Total",
      "Balance",
    ]);
  });

  it("starts with the newest number first, and the drafts, which have none, last", async () => {
    await open();
    expect(numbers()).toEqual([
      "INV-0008",
      "INV-0005",
      "INV-0004",
      "INV-0003",
      "INV-0002",
      "INV-0001",
      "Draft",
      "Draft",
    ]);
  });

  it("keeps newest first when the prefix ends in a digit, and after it changes back", async () => {
    // INV-2026 was the prefix for a while, so its numbers end in more digits than the count alone.
    await open([
      invoice(1, "paid", { number: "INV-0041", issued_on: "2026-10-09" }),
      invoice(2, "issued", { number: "INV-20260042", issued_on: "2026-10-10" }),
      invoice(3, "issued", { number: "INV-20260043", issued_on: "2026-10-10" }),
      invoice(4, "issued", { number: "INV-0044", issued_on: "2026-10-11" }),
      invoice(5, "draft"),
    ]);
    expect(numbers()).toEqual(["INV-0044", "INV-20260043", "INV-20260042", "INV-0041", "Draft"]);
  });

  it("shows money with its cents, dates as dates, and a chip for each status", async () => {
    await open();
    expect(rows()[2]).toEqual([
      "INV-0004",
      "Fernhill Veterinary",
      "Deal 4",
      "Part paid",
      "Oct 14, 2026",
      "Nov 13, 2026",
      "$4,000.00",
      "$3,750.00",
    ]);
  });

  it("shows Draft in place of a draft's number, with no dates and no balance", async () => {
    await open();
    expect(rows()[6]).toEqual(["Draft", "Fernhill Veterinary", "Deal 6", "Draft", "", "", "$6,000.00", ""]);
    expect(rows()[7][1]).toBe("None");
  });

  it("shows a paid invoice's balance as $0.00 and a void one's as blank", async () => {
    await open();
    const byNumber = Object.fromEntries(rows().map((cells) => [cells[0], cells[7]]));
    expect([byNumber["INV-0001"], byNumber["INV-0003"]]).toEqual(["$0.00", ""]);
  });

  it("opens an invoice from its row, and has no Edit or Delete on its rows", async () => {
    await open();
    expect(document.querySelector("tbody tr a")?.getAttribute("href")).toBe("/invoices/8");
    expect(document.querySelector("tbody button")).toBeNull();
    await user().click(document.querySelectorAll("tbody tr")[1]);
    expect(address()).toBe("/invoices/5");
  });

  it("sorts Status as Draft, Issued, Part paid, Overdue, Paid, Void", async () => {
    await open();
    await user().click(screen.getByRole("button", { name: "Status" }));
    expect(rows().map((cells) => cells[3])).toEqual([
      "Draft",
      "Draft",
      "Issued",
      "Part paid",
      "Overdue",
      "Overdue",
      "Paid",
      "Void",
    ]);
  });

  it("sorts Total and Balance by amount, with blank balances last", async () => {
    await open();
    await user().click(screen.getByRole("button", { name: "Total" }));
    expect(rows().map((cells) => cells[6])[0]).toBe("$1,000.00");
    await user().click(screen.getByRole("button", { name: "Balance" }));
    expect(rows().map((cells) => cells[7])).toEqual([
      "$0.00",
      "$2,000.00",
      "$3,750.00",
      "$5,000.00",
      "$8,000.00",
      "",
      "",
      "",
    ]);
  });

  it("finds invoices by number, organization or deal", async () => {
    await open(ROWS, "/invoices?q=harbor");
    expect(numbers()).toEqual(["INV-0005", "INV-0003", "INV-0001"]);
  });
});

describe("the status filter", () => {
  it("offers All and the six statuses, each with its count", async () => {
    await open();
    const offered = within(screen.getByRole("group", { name: "Filter by status" })).getAllByRole("button");
    expect(offered.map((button) => button.textContent)).toEqual([
      "All8",
      "Draft2",
      "Issued1",
      "Part paid1",
      "Overdue2",
      "Paid1",
      "Void1",
    ]);
    expect(filter("All").getAttribute("aria-pressed")).toBe("true");
  });

  it("shows one status only, and stays in the address", async () => {
    await open();
    await user().click(filter("Overdue"));
    expect(numbers()).toEqual(["INV-0008", "INV-0002"]);
    expect(address()).toBe("/invoices?status=overdue");
    expect(filter("Overdue").getAttribute("aria-pressed")).toBe("true");
  });

  it("is read from the address, so a link can open the table showing Overdue only", async () => {
    await open(ROWS, "/invoices?status=overdue");
    expect(numbers()).toEqual(["INV-0008", "INV-0002"]);
  });

  it("works together with search", async () => {
    await open(ROWS, "/invoices?status=overdue&q=fernhill");
    expect(numbers()).toEqual(["INV-0008", "INV-0002"]);
    await user().click(filter("Draft"));
    expect(numbers()).toEqual(["Draft"]);
  });

  it("says when nothing matches, and offers to clear the search and the filter", async () => {
    await open(ROWS, "/invoices?status=void&q=harbor+and+nobody", false);
    expect(await screen.findByText("No invoices match.")).toBeTruthy();
    await user().click(screen.getByRole("button", { name: "Clear search" }));
    expect(numbers()).toHaveLength(8);
    expect(address()).toBe("/invoices");
  });
});

describe("with no invoices at all", () => {
  it("invites the first one, for a won deal", async () => {
    await open([]);
    expect(await screen.findByText("No invoices yet. Create the first one for a won deal.")).toBeTruthy();
    await user().click(screen.getAllByRole("button", { name: "New invoice" })[1]);
    expect(address()).toBe("/invoices/new");
  });
});

describe("New invoice", () => {
  it("is beside the page's title, and starts a new invoice", async () => {
    await open();
    await user().click(screen.getByRole("button", { name: "New invoice" }));
    expect(address()).toBe("/invoices/new");
  });
});
