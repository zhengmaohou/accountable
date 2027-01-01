import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { Toaster } from "sonner";
import { describe, expect, it, vi } from "vitest";

import type { Stage } from "../crm/queries";
import { queryDefaults } from "../lib/queryDefaults";
import { holdSaves, mockApi, type Call } from "../test-utils";
import type { QuoteDetail } from "../quotes/queries";
import { Quote } from "../quotes/pages/Quote";
import type { InvoiceRow } from "./queries";
import { quoteInvoicing } from "./QuoteInvoice";

const ADDED = "2026-11-05T14:03:00Z";
const WAITING = "An invoice can be created once the deal is won.";
const LIST = "GET /invoices?quote_id=4";

function quote(status: QuoteDetail["status"], stage: Stage): QuoteDetail {
  return {
    id: 4,
    number: "QT-0004",
    status,
    deal: { id: 12, name: "Harbor & Pine renewal", stage },
    quote_date: "2026-11-05",
    valid_until: "2026-12-05",
    sent_on: "2026-11-05",
    decided_on: status === "accepted" || status === "declined" ? "2026-11-06" : null,
    company: { name: "Plainsong Systems", address: null, email: null, phone: null },
    prepared_for: { organization: "Harbor & Pine", contact: null, email: null },
    tax_label: "Sales tax",
    tax_rate: "8.875",
    lines: [],
    subtotal_cents: 0,
    tax_cents: 0,
    total_cents: 0,
    created_at: ADDED,
    created_by: null,
    updated_at: ADDED,
    updated_by: null,
  };
}

function invoice(number: string | null): InvoiceRow {
  return {
    id: 7,
    number,
    issue_order: null,
    shows_as: number ? "issued" : "draft",
    deal: { id: 12, name: "Harbor & Pine renewal" },
    organization: null,
    bill_to: null,
    issue_date: null,
    due_date: null,
    total_cents: 0,
    owed_cents: 0,
  };
}

function Address() {
  return <output data-testid="address">{useLocation().pathname}</output>;
}

type Backend = { status?: QuoteDetail["status"]; stage?: Stage; routes?: Record<string, unknown> };

/** The quote's page, and the calls it makes. The quote has no invoice unless the routes say otherwise. */
function show({ status = "accepted", stage = "won", routes = {} }: Backend = {}): Call[] {
  const calls = mockApi({
    "GET /quotes/4": quote(status, stage),
    "GET /quotes?deal_id=12": [],
    "GET /settings": { invoice_design: "classic", accent_color: "#0E6B6B", logo: null },
    [LIST]: [],
    ...routes,
  });
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: queryDefaults })}>
      <MemoryRouter initialEntries={["/quotes/4"]}>
        <Routes>
          <Route path="/quotes/:id" element={<Quote invoicing={quoteInvoicing} />} />
          <Route path="/invoices/:id" element={<p>The invoice</p>} />
        </Routes>
        <Address />
        <Toaster />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return calls;
}

/** The link under the deal's name, whose number is set apart in its own font. */
const underDeal = (words: string) => document.querySelector('a.link[href="/invoices/7"]')?.textContent === words;

// Found by their words, which is much quicker than by role over the page and its preview.
const create = () => screen.queryByText("Create invoice", { selector: "button" });
const openButton = () => screen.queryByText("Open invoice", { selector: "a" });
const address = () => screen.getByTestId("address").textContent;
const reads = (calls: Call[]) => calls.filter((call) => `${call.method} ${call.path}` === LIST).length;

describe("an accepted quote with no invoice", () => {
  it("offers Create invoice once its deal is won, and nothing else about an invoice", async () => {
    show();
    expect(await screen.findByText("Create invoice", { selector: "button" })).toBeTruthy();
    expect(openButton()).toBeNull();
    expect(screen.queryByText("Draft invoice")).toBeNull();
    expect(screen.queryByText(WAITING)).toBeNull();
  });

  it("says when one can be made, while its deal isn't won", async () => {
    show({ stage: "negotiation" });
    expect(await screen.findByText(WAITING)).toBeTruthy();
    expect(create()).toBeNull();
  });

  it("makes the draft once however quickly it's pressed, opens it and says so", async () => {
    const calls = show({ routes: { "POST /invoices/from-quote": { id: 7 } } });
    const button = await screen.findByText("Create invoice", { selector: "button" });
    const release = holdSaves();
    fireEvent.click(button);
    fireEvent.click(button);
    release();
    expect(await screen.findByText("Draft invoice created.")).toBeTruthy();
    expect(address()).toBe("/invoices/7");
    expect(calls.filter((call) => call.method === "POST").map((call) => call.body)).toEqual([{ quote_id: 4 }]);
  });

  it("shows a refusal, then reads again and puts the button right", async () => {
    let made: InvoiceRow[] = [];
    const calls = show({
      routes: {
        [LIST]: () => ({ body: made }),
        "POST /invoices/from-quote": () => {
          made = [invoice(null)];
          return { status: 409, body: { detail: "QT-0004 already has an invoice." } };
        },
      },
    });
    fireEvent.click(await screen.findByText("Create invoice", { selector: "button" }));
    expect(await screen.findByText("QT-0004 already has an invoice.")).toBeTruthy();
    await waitFor(() => expect(openButton()).toBeTruthy());
    expect(create()).toBeNull();
    expect(address()).toBe("/quotes/4");
    expect(calls.filter((call) => call.path === "/quotes/4")).toHaveLength(2);
  });
});

describe("a quote with an invoice", () => {
  it.each([
    ["a draft", null, "Draft invoice"],
    ["an issued invoice", "INV-0042", "Invoice INV-0042"],
  ])("opens it, and links to %s under the deal", async (_which, number, words) => {
    show({ routes: { [LIST]: [invoice(number)] } });
    await waitFor(() => expect(underDeal(words)).toBe(true));
    expect(openButton()?.getAttribute("href")).toBe("/invoices/7");
    expect(create()).toBeNull();
  });

  it("still opens it once the deal isn't won", async () => {
    show({ stage: "negotiation", routes: { [LIST]: [invoice(null)] } });
    expect(await screen.findByText("Open invoice", { selector: "a" })).toBeTruthy();
    expect(screen.queryByText(WAITING)).toBeNull();
  });
});

describe("the read of a quote's invoice", () => {
  it("shows neither button, nor the line, while it's on its way", async () => {
    show({ stage: "negotiation" });
    const answer = globalThis.fetch;
    // Never answers the read of the quote's invoice.
    vi.stubGlobal("fetch", (url: string, init?: RequestInit) =>
      url.includes("quote_id") ? new Promise<Response>(() => undefined) : answer(url, init),
    );
    await screen.findByText("QT-0004", { selector: "h1" });
    expect(create()).toBeNull();
    expect(openButton()).toBeNull();
    expect(screen.queryByText(WAITING)).toBeNull();
  });

  it("says when it fails, and tries again", async () => {
    let broken = true;
    show({
      routes: {
        [LIST]: () => (broken ? { status: 500, body: { detail: "Something went wrong." } } : { body: [] }),
      },
    });
    expect(await screen.findByText("Couldn't load this.")).toBeTruthy();
    expect(create()).toBeNull();
    broken = false;
    fireEvent.click(screen.getByText("Try again"));
    expect(await screen.findByText("Create invoice", { selector: "button" })).toBeTruthy();
  });
});

describe("a quote that isn't accepted", () => {
  it.each(["sent", "declined"] as const)("has nothing about an invoice when it's %s", async (status) => {
    const calls = show({ status });
    await screen.findByText("QT-0004", { selector: "h1" });
    expect(create()).toBeNull();
    expect(openButton()).toBeNull();
    expect(screen.queryByText(WAITING)).toBeNull();
    expect(reads(calls)).toBe(0);
  });
});
