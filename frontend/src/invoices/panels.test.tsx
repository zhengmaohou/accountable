import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { DealDetail, OrganizationDetail } from "../crm/queries";
import { mockApi, renderApp } from "../test-utils";
import { dealInvoices, organizationInvoices } from "./panels";
import type { InvoiceRow, InvoiceStatus } from "./queries";

function invoice(id: number, status: InvoiceStatus, total: number, paid = 0): InvoiceRow {
  const draft = status === "draft";
  return {
    id,
    number: draft ? null : `INV-${String(id).padStart(4, "0")}`,
    status,
    deal: { id: 7, name: "Annual support" },
    organization: { id: 3, name: "Harbor & Pine" },
    issued_on: draft ? null : "2026-10-31",
    due_on: draft ? null : "2026-11-30",
    total_cents: total,
    paid_cents: paid,
    balance_cents: draft || status === "void" ? null : total - paid,
  };
}

const DEAL = { id: 7, name: "Annual support", stage: "won" } as DealDetail;
const ORGANIZATION = { id: 3, name: "Harbor & Pine" } as OrganizationDetail;

function panel() {
  return within(screen.getByRole("region", { name: "Invoices" }));
}

/** What the organization owes in all, which sits above the list as one line. */
function owedInAll() {
  return panel().getByTestId("owed-in-all").textContent;
}

function listed() {
  return panel()
    .getAllByRole("listitem")
    .map((item) => item.textContent);
}

async function showDeal(deal: DealDetail, rows: InvoiceRow[]) {
  const calls = mockApi({ "GET /invoices?deal_id=7": rows });
  const { Panel } = dealInvoices;
  renderApp(<Panel record={deal} />);
  await screen.findByRole("region", { name: "Invoices" });
  return calls;
}

async function showOrganization(rows: InvoiceRow[]) {
  const calls = mockApi({ "GET /invoices?organization_id=3": rows });
  const { Panel } = organizationInvoices;
  renderApp(<Panel record={ORGANIZATION} />);
  await screen.findByRole("region", { name: "Invoices" });
  return calls;
}

describe("the Invoices panel on a deal's page", () => {
  it("is called Invoices, and asks the invoices' own route for the deal's", async () => {
    const calls = await showDeal(DEAL, []);
    expect(dealInvoices.name).toBe("Invoices");
    expect(calls.map((call) => call.path)).toEqual(["/invoices?deal_id=7"]);
  });

  it("lists the deal's invoices, each with its number or Draft, its status, its total, and its balance if anything is owed", async () => {
    await showDeal(DEAL, [
      invoice(9, "draft", 120000),
      invoice(8, "part_paid", 200000, 80000),
      invoice(6, "paid", 50000, 50000),
      invoice(5, "void", 90000),
    ]);
    await panel().findAllByRole("listitem");
    expect(listed()).toEqual([
      "DraftDraft$1,200.00",
      "INV-0008Part paid$2,000.00$1,200.00 owed",
      "INV-0006Paid$500.00",
      "INV-0005Void$900.00",
    ]);
    const links = panel()
      .getAllByRole("link")
      .map((link) => link.getAttribute("href") ?? "")
      .filter((href) => /^\/invoices\/\d+$/.test(href));
    expect(links.slice(0, 2)).toEqual(["/invoices/9", "/invoices/8"]);
  });

  it("has New invoice on a won deal, which starts one with the deal chosen", async () => {
    await showDeal(DEAL, []);
    expect(panel().getByRole("link", { name: "New invoice" }).getAttribute("href")).toBe("/invoices/new?deal_id=7");
    expect(await panel().findByText("No invoices yet.")).toBeTruthy();
  });

  it.each(["new", "qualified", "proposal", "negotiation", "lost"])(
    "says invoices come once the deal is won, on a deal that's %s",
    async (stage) => {
      await showDeal({ ...DEAL, stage } as DealDetail, []);
      expect(await panel().findByText("Invoices can be created once this deal is won.")).toBeTruthy();
      expect(panel().queryByRole("link", { name: "New invoice" })).toBeNull();
      // That line is all it says (IN27): "No invoices yet." is for a won deal, which could have one.
      expect(panel().queryByText("No invoices yet.")).toBeNull();
    },
  );

  it("still lists the invoices of a deal that has left Won", async () => {
    await showDeal({ ...DEAL, stage: "lost" } as DealDetail, [invoice(8, "issued", 200000)]);
    expect(await panel().findByText("INV-0008")).toBeTruthy();
    expect(panel().getByText("Invoices can be created once this deal is won.")).toBeTruthy();
  });

  it("says so if the invoices can't be read", async () => {
    mockApi({ "GET /invoices?deal_id=7": () => ({ status: 500, body: { detail: "Something went wrong." } }) });
    const { Panel } = dealInvoices;
    renderApp(<Panel record={DEAL} />);
    expect(await screen.findByRole("button", { name: "Try again" })).toBeTruthy();
  });
});

describe("the Invoices panel on an organization's page", () => {
  it("lists the invoices of its deals, with what the organization owes in all at the top", async () => {
    await showOrganization([
      invoice(9, "overdue", 300000),
      invoice(8, "part_paid", 200000, 80000),
      invoice(6, "paid", 50000, 50000),
      invoice(4, "draft", 70000),
    ]);
    await panel().findAllByRole("listitem");
    expect(owedInAll()).toBe("$4,200.00 owed");
    expect(listed()).toHaveLength(4);
    expect(panel().queryByRole("link", { name: "New invoice" })).toBeNull();
    expect(panel().queryByText(/See all/)).toBeNull();
  });

  it("shows the 10 newest, and offers the rest in the Invoices table, searched for its name", async () => {
    const many = Array.from({ length: 14 }, (_, index) => invoice(40 - index, "issued", 10000));
    await showOrganization(many);
    const more = await panel().findByRole("link", { name: "See all 14 invoices" });
    expect(more.getAttribute("href")).toBe("/invoices?q=Harbor+%26+Pine");
    expect(listed()).toHaveLength(10);
    expect(listed()[0]).toContain("INV-0040");
    expect(owedInAll()).toBe("$1,400.00 owed"); // Every invoice counts, not just the ten shown.
  });

  it("says so when it has none, and that nothing is owed is left unsaid", async () => {
    await showOrganization([]);
    expect(await panel().findByText("No invoices yet.")).toBeTruthy();
    expect(panel().queryByTestId("owed-in-all")).toBeNull();
  });

  it("asks the invoices' own route for the organization's", async () => {
    const calls = await showOrganization([]);
    expect(organizationInvoices.name).toBe("Invoices");
    expect(calls.map((call) => call.path)).toEqual(["/invoices?organization_id=3"]);
  });
});
