import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import { Link, MemoryRouter, Route, Routes, useLocation } from "react-router";

import paperCases from "../../../shared/paper-cases.json";
import settingsCases from "../../../shared/settings-cases.json";
import type { CompanySettings } from "../company/settings";
import type { Deal } from "../crm/queries";
import { queryDefaults } from "../lib/queryDefaults";
import type { ProductRow } from "../products/queries";
import { mockApi } from "../test-utils";
import { Invoice } from "./pages/Invoice";
import type { DraftPaper, InvoiceDetail, InvoiceRow, PaperPage, Payment } from "./queries";

// What the invoice tests share: a company, won deals to bill, products to pick lines from, and invoices.

// Colors come from the cases both sides share, since only styles.css and tests name a color themselves.
const [, [ACCENT]] = settingsCases.accent_colors.accepted;
const [WHITE_PAPER, , , NAME] = paperCases.pages[0].items;

export const ALEX = { id: "teammate-alex-rivera", name: "Alex Rivera" };
export const DANA = { id: "teammate-dana-whitfield", name: "Dana Whitfield" };

export const SETTINGS: CompanySettings = {
  company_name: "Plainsong Systems",
  address: "48 Orchard Row, Suite 210\nBrooklyn, NY 11201",
  email: "accounts@plainsong.example",
  phone: "(718) 555-0142",
  tax_label: "Sales tax",
  tax_rate: "8.875",
  payment_terms_days: 30,
  quote_prefix: "QT-",
  invoice_prefix: "INV-",
  design: "modern",
  accent_color: ACCENT,
  logo: null,
  opening_balance_cents: null,
  opening_balance_on: null,
  updated_at: "2026-10-01T12:00:00Z",
  updated_by: DANA,
};

function deal(
  id: number,
  name: string,
  stage: Deal["stage"],
  organization: string | null,
  contact: string | null,
): Deal {
  return {
    id,
    name,
    organization_id: organization ? id + 100 : null,
    organization_name: organization,
    main_contact_id: contact ? id + 200 : null,
    main_contact_name: contact,
    stage,
    value: id === 7 ? 36000 : 6000,
    probability: stage === "won" ? 100 : 40,
    expected_revenue: 0,
    close_date: "2026-10-20",
    position: 0,
  };
}

export const DEALS: Deal[] = [
  deal(7, "Annual support", "won", "Harbor & Pine", "Sam Carter"),
  deal(8, "Phone system", "won", "Fernhill Veterinary", null),
  deal(9, "Renewal and upgrade", "proposal", "Juniper Health", "Hannah Okafor"),
];

export const PRODUCTS: ProductRow[] = [
  { id: 1, name: "Standard license", description: null, unit_price_cents: 48000, active: true },
  { id: 2, name: "Annual support plan", description: null, unit_price_cents: 360000, active: true },
  { id: 3, name: "Extra user seat", description: null, unit_price_cents: 4950, active: true },
  { id: 4, name: "Label printer", description: null, unit_price_cents: 28995, active: false },
];

/** One page with the invoice's number on it, standing in for the backend's layout. */
export function pages(number: string): PaperPage[] {
  const items = [WHITE_PAPER, { ...NAME, text: number }] as PaperPage["items"];
  return [{ width: 612, height: 792, items }];
}

export const DRAFT_PAPER: DraftPaper = {
  pages: pages("Draft"),
  subtotal_cents: 470850,
  tax_cents: 41788,
  total_cents: 512638,
};

const WHO = {
  created_at: "2026-10-31T15:00:00Z",
  created_by: ALEX,
  updated_at: "2026-10-31T15:00:00Z",
  updated_by: ALEX,
};

/** A saved draft for Annual support, with the three lines that add up to $5,126.38. */
export const DRAFT: InvoiceDetail = {
  id: 12,
  number: null,
  status: "draft",
  deal: { id: 7, name: "Annual support" },
  organization: { id: 107, name: "Harbor & Pine" },
  issued_on: null,
  due_on: null,
  total_cents: 512638,
  paid_cents: 0,
  balance_cents: null,
  bill_to: "Harbor & Pine\nSam Carter",
  lines: [
    {
      id: 31,
      product_id: 1,
      description: "Standard license",
      quantity: 2,
      unit_price_cents: 48000,
      amount_cents: 96000,
    },
    {
      id: 32,
      product_id: 2,
      description: "Annual support plan",
      quantity: 1,
      unit_price_cents: 360000,
      amount_cents: 360000,
    },
    { id: 33, product_id: 3, description: "Extra user seat", quantity: 3, unit_price_cents: 4950, amount_cents: 14850 },
  ],
  subtotal_cents: 470850,
  tax_cents: 41788,
  tax_label: "Sales tax",
  tax_rate: "8.875",
  days_overdue: null,
  payments: [],
  ...WHO,
};

export function payment(id: number, amount_cents: number, changes: Partial<Payment> = {}): Payment {
  const recorded = { created_at: "2026-11-12T15:20:00Z", created_by: DANA };
  return { id, paid_on: "2026-11-12", amount_cents, method: "bank_transfer", reference: null, ...recorded, ...changes };
}

/** The same invoice once issued, for $2,000.00 unless told otherwise, with any payments given. */
export function issued(changes: Partial<InvoiceDetail> = {}): InvoiceDetail {
  const invoice = {
    ...DRAFT,
    number: "INV-0042",
    status: "issued" as const,
    issued_on: "2026-10-31",
    due_on: "2026-11-30",
    subtotal_cents: 183697,
    tax_cents: 16303,
    total_cents: 200000,
    ...changes,
  };
  const paid_cents = invoice.payments.reduce((sum, paid) => sum + paid.amount_cents, 0);
  const owes = invoice.status !== "void";
  return { ...invoice, paid_cents, balance_cents: owes ? invoice.total_cents - paid_cents : null, ...changes };
}

export function row(invoice: InvoiceDetail): InvoiceRow {
  const {
    id,
    number,
    status,
    deal: forDeal,
    organization,
    issued_on,
    due_on,
    total_cents,
    paid_cents,
    balance_cents,
  } = invoice;
  return { id, number, status, deal: forDeal, organization, issued_on, due_on, total_cents, paid_cents, balance_cents };
}

/** What every invoice page reads, for the stand-in backend. */
export const READS = {
  "GET /settings": SETTINGS,
  "GET /deals": DEALS,
  "GET /products": PRODUCTS,
  "POST /invoices/preview": DRAFT_PAPER,
};

function Address() {
  const location = useLocation();
  return (
    <>
      <output data-testid="address">{location.pathname + location.search}</output>
      <output data-testid="carried">{JSON.stringify(location.state)}</output>
    </>
  );
}

/** An invoice's page at this address, with somewhere for it to go back to. Returns the calls made. */
export function showInvoice(address: string, routes: Record<string, unknown> = {}) {
  const calls = mockApi({ ...READS, ...routes });
  const client = new QueryClient({ defaultOptions: queryDefaults });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[address]}>
        <Routes>
          <Route path="/invoices" element={<h1>Invoices</h1>} />
          <Route path="/invoices/new" element={<Invoice />} />
          <Route path="/invoices/:id" element={<Invoice />} />
          <Route path="*" element={<Link to="/invoices">Elsewhere</Link>} />
        </Routes>
        <Address />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return { calls, client };
}

export function address() {
  return screen.getByTestId("address").textContent;
}

/** What the address carries with it out of sight, which a refresh of the page would read again. */
export function carried() {
  return JSON.parse(screen.getByTestId("carried").textContent);
}

/** A line of the draft's form, by its place, from 1. */
export function lineOf(place: number) {
  return within(screen.getByRole("group", { name: `Line ${place}` }));
}

export function sent(calls: { method: string; path: string; body: unknown }[], method: string, path: string) {
  return calls.filter((call) => call.method === method && call.path === path).map((call) => call.body);
}
