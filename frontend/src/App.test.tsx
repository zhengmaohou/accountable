import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { App, SECTIONS } from "./App";
import { THEME_KEY } from "./lib/theme";
import { META, mockApi, startSignedIn, user, type Call } from "./test-utils";

const SEARCH_BOX = "Search organizations, contacts, deals and products";
const ALEX = { id: "alex", name: "Alex Rivera", email: "alex@accountable.example", initials: "AR" };
const SETTINGS = {
  company_name: "Plainsong Systems",
  address: null,
  email: null,
  phone: null,
  tax_label: "Sales tax",
  tax_rate: "8.875",
  payment_terms_days: 30,
  quote_prefix: "QT-",
  invoice_prefix: "INV-",
  design: "classic",
  accent_color: "#073B4C",
  logo: null,
  opening_balance_cents: null,
  opening_balance_on: null,
  updated_at: "2026-10-31T12:00:00Z",
  updated_by: null,
};
/** The cash flow of a business with nothing recorded. */
const NO_CASH_FLOW = {
  today: "2026-10-31",
  balance_cents: null,
  months: Array.from({ length: 15 }, (_month, index) => ({
    key: `${index < 12 ? 2025 : 2026}-${String((index % 12) + 1).padStart(2, "0")}`,
    label: "Oct",
    in_cents: 0,
    out_cents: 0,
    expected_in_cents: 0,
    expected_out_cents: 0,
    likely_cents: 0,
    balance_cents: null,
    likely_balance_cents: null,
    expected: null,
  })),
};
/** Spending in each of the last 12 months, for tests that only need the Money section to draw. */
const SPENDING = Array.from({ length: 12 }, (_month, index) => ({
  month: `2026-${String(index + 1).padStart(2, "0")}`,
  label: "Oct",
  total_cents: 0,
}));
const BILL = {
  id: 7,
  organization_id: 3,
  organization_name: "Lumen Stack",
  number: "LS-20418",
  bill_date: "2026-10-01",
  due_date: "2026-10-31",
  amount_cents: 125000,
  tax_cents: 11094,
  total_cents: 136094,
  category: "software",
  notes: null,
  paid_on: null,
  created_at: "2026-10-12T12:00:00Z",
  created_by: null,
  updated_at: "2026-10-12T12:00:00Z",
  updated_by: null,
};
const PRODUCT = {
  name: "Front desk kiosk",
  description: null,
  unit_price_cents: 114999,
  active: true,
  created_at: "2026-10-12T12:00:00Z",
  created_by: null,
  updated_at: "2026-10-12T12:00:00Z",
  updated_by: null,
};

const QUOTE = {
  id: 7,
  number: "QT-0004",
  status: "sent",
  deal: { id: 12, name: "Renewal and upgrade", open: true, accepted_quote: null },
  quote_date: "2026-11-05",
  valid_until: "2026-12-05",
  sent_on: "2026-11-06",
  decided_on: null,
  company: { name: "Plainsong Systems", address: null, email: null, phone: null },
  prepared_for: { organization: "Harbor & Pine", contact: null },
  tax_label: "Sales tax",
  tax_rate: "8.875",
  lines: [],
  subtotal_cents: 0,
  tax_cents: 0,
  total_cents: 0,
  created_at: "2026-11-05T14:03:00Z",
  created_by: null,
  updated_at: "2026-11-05T14:03:00Z",
  updated_by: null,
};

const PAPER = {
  pages: [
    {
      width: 612,
      height: 792,
      items: [
        { kind: "text", x: 54, y: 120, text: "INV-0042", font: "mono", size: 9.5, color: "#073B4C", anchor: "start" },
      ],
    },
  ],
};
const INVOICE = {
  id: 12,
  number: "INV-0042",
  status: "issued",
  deal: { id: 7, name: "Annual support" },
  organization: { id: 3, name: "Harbor & Pine" },
  issued_on: "2026-10-31",
  due_on: "2026-11-30",
  total_cents: 200000,
  paid_cents: 0,
  balance_cents: 200000,
  bill_to: "Harbor & Pine",
  lines: [],
  subtotal_cents: 183697,
  tax_cents: 16303,
  tax_label: "Sales tax",
  tax_rate: "8.875",
  days_overdue: null,
  payments: [],
  created_at: "2026-10-31T12:00:00Z",
  created_by: null,
  updated_at: "2026-10-31T12:00:00Z",
  updated_by: null,
};

let calls: Call[];

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 9, 31, 12, 0) });
  // Every other read fails, which each page handles in its own way.
  calls = mockApi({
    "GET /meta": META,
    "GET /me": ALEX,
    "GET /local/teammates": [ALEX],
    "POST /local/sign-in": { token: "alex-token" },
  });
});

afterEach(() => {
  vi.useRealTimers();
});

/** Goes to an address the way the browser's back and forward buttons do. */
function visit(path: string) {
  act(() => {
    window.history.pushState({}, "", path);
    window.dispatchEvent(new PopStateEvent("popstate"));
  });
}

function heading() {
  return screen.findByRole("heading", { level: 1 });
}

function topBar() {
  return within(screen.getByRole("navigation", { name: "Sections" }));
}

/** Stands in for the device's light or dark setting, which jsdom doesn't have. */
function standInDevice(dark: boolean) {
  const listeners = new Set<() => void>();
  const setting = {
    matches: dark,
    addEventListener: (_type: "change", listener: () => void) => listeners.add(listener),
    removeEventListener: (_type: "change", listener: () => void) => listeners.delete(listener),
  };
  vi.stubGlobal("matchMedia", () => setting);
  return {
    turn(darkNow: boolean) {
      setting.matches = darkNow;
      listeners.forEach((listener) => listener());
    },
  };
}

async function signInScreen() {
  await screen.findByRole("heading", { level: 1, name: "Sign in" });
  return screen.findByRole("button", { name: /^Alex Rivera/ });
}

describe("the app, signed out", () => {
  it.each(["/", "/deals/7", "/no/such/page"])(
    "shows the sign-in screen at %s, with no top bar, and keeps the address",
    async (path) => {
      visit(path);
      render(<App />);
      await signInScreen();

      expect(screen.queryByRole("banner")).toBeNull();
      expect(screen.queryByRole("navigation", { name: "Sections" })).toBeNull();
      expect(window.location.pathname).toBe(path);
      // Every other route would refuse without a token.
      expect(calls.map(({ method, path }) => `${method} ${path}`)).toEqual(["GET /local/teammates"]);
    },
  );

  it("follows the device from the start when System is saved, before anyone signs in", async () => {
    localStorage.setItem(THEME_KEY, "system");
    const device = standInDevice(false);
    render(<App />);
    await signInScreen();
    expect(document.documentElement.dataset.mode).toBe("light");

    act(() => device.turn(true));

    expect(document.documentElement.dataset.mode).toBe("dark");
  });

  it("opens the page at that address once signed in", async () => {
    visit("/deals");
    render(<App />);

    await user().click(await signInScreen());

    expect((await heading()).textContent).toBe("Deals");
    expect(window.location.pathname).toBe("/deals");
    expect(topBar().getAllByRole("link")).toHaveLength(SECTIONS.length);
  });
});

describe("the app, signed in", () => {
  beforeEach(() => startSignedIn());

  it("opens on the Dashboard, with the top bar, its search box and the menu", async () => {
    visit("/");
    render(<App />);
    expect((await heading()).textContent).toBe("Dashboard");
    expect(topBar().getAllByRole("link")).toHaveLength(SECTIONS.length);
    const bar = within(screen.getByRole("banner"));
    expect(bar.getByLabelText(SEARCH_BOX)).toBeTruthy();
    expect(await bar.findByRole("button", { name: "Menu for Alex Rivera" })).toBeTruthy();
  });

  it("links the top bar to the nine sections, in order, Bills, Quotes then Invoices last", async () => {
    visit("/");
    render(<App />);
    await heading();
    const links = topBar().getAllByRole("link");
    expect(links.map((link) => [link.textContent, link.getAttribute("href")])).toEqual([
      ["Dashboard", "/"],
      ["Organizations", "/organizations"],
      ["Contacts", "/contacts"],
      ["Deals", "/deals"],
      ["Pipeline", "/pipeline"],
      ["Products", "/products"],
      ["Bills", "/bills"],
      ["Quotes", "/quotes"],
      ["Invoices", "/invoices"],
    ]);
  });

  it("gives every section an icon of the same size, hidden from screen readers", async () => {
    visit("/");
    render(<App />);
    await heading();
    for (const link of topBar().getAllByRole("link")) {
      const icon = link.querySelector("svg")!;
      expect([icon.getAttribute("width"), icon.getAttribute("aria-hidden")], link.textContent!).toEqual(["17", "true"]);
    }
  });

  it.each([
    ["/organizations", "Organizations"],
    ["/contacts", "Contacts"],
    ["/deals", "Deals"],
    ["/pipeline", "Pipeline"],
    ["/products", "Products"],
    ["/bills", "Bills"],
    ["/quotes", "Quotes"],
    ["/invoices", "Invoices"],
    ["/invoices/new", "Draft invoice"],
  ])("gives %s its own address", async (path, title) => {
    render(<App />);
    visit(path);
    expect((await heading()).textContent).toBe(title);
    expect(window.location.pathname).toBe(path);
  });

  it.each([
    ["/organizations/abc", "This organization no longer exists", "Back to Organizations"],
    ["/contacts/abc", "This contact no longer exists", "Back to Contacts"],
    ["/deals/abc", "This deal no longer exists", "Back to Deals"],
    ["/products/abc", "This product no longer exists", "Back to Products"],
    ["/bills/abc", "This bill no longer exists", "Back to Bills"],
    ["/quotes/abc", "This quote no longer exists", "Back to Quotes"],
    // A new draft needs a deal, and "new" is never read as a quote's id.
    ["/quotes/new", "This deal no longer exists", "Back to Quotes"],
    ["/invoices/abc", "This invoice no longer exists", "Back to Invoices"],
  ])("says %s couldn't be a record, with a link back to its section", async (path, title, back) => {
    render(<App />);
    visit(path);
    expect((await heading()).textContent).toBe(title);
    expect(screen.getByRole("link", { name: back })).toBeTruthy();
  });

  it("opens a product's page at its address", async () => {
    mockApi({ "GET /me": ALEX, "GET /meta": META, "GET /products/7": { ...PRODUCT, id: 7 } });
    render(<App />);
    visit("/products/7");
    expect((await heading()).textContent).toBe("Front desk kiosk");
    expect(screen.getByText("$1,149.99")).toBeTruthy();
  });

  it("opens a bill's page at its address, with the Bills section marked", async () => {
    mockApi({ "GET /me": ALEX, "GET /meta": META, "GET /bills/7": BILL });
    render(<App />);
    visit("/bills/7");
    expect((await heading()).textContent).toBe("Bill LS-20418");
    expect(screen.getByText("$1,360.94")).toBeTruthy();
    expect(topBar().getByRole("link", { current: "page" }).textContent).toBe("Bills");
  });

  it("adds the Money section below the dashboard's own, where one area's part shows though the dashboard and the other areas' can't be read", async () => {
    const none = { total_cents: 0, count: 0 };
    const summary = {
      today: "2026-10-31",
      owed: { total_cents: 4950, count: 1 },
      overdue: none,
      due_soon: none,
      due: [],
      months: SPENDING,
    };
    mockApi({ "GET /me": ALEX, "GET /meta": META, "GET /bills/summary": summary });
    visit("/");
    render(<App />);

    const money = within(await screen.findByRole("region", { name: "Money" }));
    expect(await money.findByText("$49.50")).toBeTruthy();
    expect(money.getByRole("link", { name: "$49.50" }).getAttribute("href")).toBe("/bills?status=unpaid");
    // The invoices' figures and the cash flow's have no route here, so each part says so in its own place.
    await waitFor(() => expect(money.getAllByRole("alert")).toHaveLength(2));
    for (const alert of money.getAllByRole("alert")) expect(alert.textContent).toContain("Couldn't load this.");
    expect(money.queryByRole("region", { name: "Customers owe us" })).toBeNull();
    expect((await heading()).textContent).toBe("Dashboard");
  });

  it("adds the Bills panel to an organization's page, reading that organization's bills", async () => {
    const organization = {
      id: 3,
      name: "Lumen Stack",
      website: null,
      industry: null,
      notes: null,
      contacts: [],
      deals: [],
      created_at: "2026-10-12T12:00:00Z",
      created_by: null,
      updated_at: "2026-10-12T12:00:00Z",
      updated_by: null,
    };
    mockApi({
      "GET /me": ALEX,
      "GET /meta": META,
      "GET /organizations/3": organization,
      "GET /bills?organization_id=3": [BILL],
    });
    render(<App />);
    visit("/organizations/3");

    const panel = within(await screen.findByRole("region", { name: "Bills" }));
    expect((await panel.findByRole("link", { name: "LS-20418" })).getAttribute("href")).toBe("/bills/7");
    const regions = screen.getAllByRole("region").map((region) => region.getAttribute("aria-label"));
    expect(regions.indexOf("Bills")).toBe(regions.indexOf("Deals") + 1);
  });

  it("hands the Bills table the CRM's organization form, for a supplier added from the bill form's picker", async () => {
    mockApi({ "GET /me": ALEX, "GET /meta": META, "GET /bills": [], "GET /organizations": [] });
    render(<App />);
    visit("/bills");
    expect(await screen.findByText("No bills yet. Add the first one.")).toBeTruthy();

    fireEvent.click(screen.getAllByRole("button", { name: "Add bill" })[0]);
    fireEvent.click(await screen.findByRole("combobox", { name: "Supplier" }));
    fireEvent.click(await screen.findByRole("option", { name: "Add supplier" }));

    expect(await screen.findByRole("dialog", { name: "Add organization" })).toBeTruthy();
  });

  it("opens a quote's page at its address, and a new draft's at /quotes/new", async () => {
    mockApi({
      "GET /me": ALEX,
      "GET /meta": META,
      "GET /quotes/7": QUOTE,
      "GET /quotes/new?deal_id=12": { ...QUOTE, id: null, number: null, status: "draft", sent_on: null },
    });
    render(<App />);
    visit("/quotes/7");
    expect((await heading()).textContent).toBe("QT-0004");
    expect(topBar().getByRole("link", { current: "page" }).textContent).toBe("Quotes");
    expect(screen.getByRole("region", { name: "Quote document" })).toBeTruthy();

    visit("/quotes/new?deal=12");
    await waitFor(async () => expect((await heading()).textContent).toBe("New quote"));
    expect(screen.getByRole("button", { name: "Save quote" })).toBeTruthy();
  });

  it("adds the Quotes panel to a deal's page and to an organization's", async () => {
    const who = { created_at: QUOTE.created_at, created_by: null, updated_at: QUOTE.created_at, updated_by: null };
    const deal = {
      id: 12,
      name: "Renewal and upgrade",
      organization_id: 3,
      organization_name: "Harbor & Pine",
      main_contact_id: null,
      main_contact_name: null,
      stage: "proposal",
      value: 24000,
      probability: 40,
      expected_revenue: 9600,
      close_date: "2026-12-01",
      position: 0,
      ...who,
    };
    const organization = { id: 3, name: "Harbor & Pine", website: null, industry: null, notes: null, ...who };
    const row = { ...QUOTE, organization: { id: 3, name: "Harbor & Pine" } };
    mockApi({
      "GET /me": ALEX,
      "GET /meta": META,
      "GET /deals/12": deal,
      "GET /organizations/3": { ...organization, contacts: [], deals: [] },
      "GET /quotes?deal_id=12": [row],
      "GET /quotes?organization_id=3": [row],
    });
    render(<App />);
    visit("/deals/12");
    const onDeal = within(await screen.findByRole("region", { name: "Quotes" }));
    expect((await onDeal.findByRole("link", { name: "QT-0004" })).getAttribute("href")).toBe("/quotes/7");
    expect(onDeal.getByRole("link", { name: "New quote" }).getAttribute("href")).toBe("/quotes/new?deal=12");

    visit("/organizations/3");
    await waitFor(async () => expect((await heading()).textContent).toBe("Harbor & Pine"));
    const onOrganization = within(await screen.findByRole("region", { name: "Quotes" }));
    expect(await onOrganization.findByText("Renewal and upgrade")).toBeTruthy();
    expect(onOrganization.queryByRole("link", { name: "New quote" })).toBeNull();
  });

  it("opens an invoice's page at its address", async () => {
    mockApi({ "GET /me": ALEX, "GET /meta": META, "GET /invoices/12": INVOICE, "GET /invoices/12/preview": PAPER });
    render(<App />);
    visit("/invoices/12");
    expect((await heading()).textContent).toBe("INV-0042");
    expect(await screen.findByLabelText("Invoice INV-0042, page 1 of 1")).toBeTruthy();
    expect(topBar().getByRole("link", { current: "page" }).textContent).toBe("Invoices");
  });

  it("puts the cash flow first under Money's one heading, then the invoices' part and the bills' side by side", async () => {
    const none = { total_cents: 0, count: 0 };
    const months = Array.from({ length: 12 }, (_month, index) => ({
      key: `2026-${String(index + 1).padStart(2, "0")}`,
      label: "Oct",
      cents: 0,
    }));
    calls = mockApi({
      "GET /me": ALEX,
      "GET /meta": META,
      "GET /bills/summary": {
        today: "2026-10-31",
        owed: none,
        overdue: none,
        due_soon: none,
        due: [],
        months: SPENDING,
      },
      "GET /invoices/money": { owed_cents: 0, overdue_cents: 0, overdue_count: 0, late: [], months },
      "GET /cash-flow": NO_CASH_FLOW,
    });
    visit("/");
    render(<App />);

    const money = within(await screen.findByRole("region", { name: "Money" }));
    await money.findByRole("region", { name: "Spending by category" });
    await money.findByRole("region", { name: "Payments received" });
    await money.findByRole("region", { name: "Cash flow" });
    expect(screen.getAllByRole("heading", { level: 2, name: "Money" })).toHaveLength(1);
    expect(money.getAllByRole("region").map((region) => region.getAttribute("aria-label"))).toEqual([
      "Cash flow",
      "Customers owe us",
      "Payments received",
      "We owe suppliers",
      "Spending by category",
    ]);
    const read = calls.map((call) => call.path);
    expect(read).toContain("/bills/summary");
    expect(read).toContain("/invoices/money");
  });

  it("puts the invoices' panel on a deal's page and on an organization's", async () => {
    const who = {
      created_at: "2026-10-12T12:00:00Z",
      created_by: null,
      updated_at: "2026-10-12T12:00:00Z",
      updated_by: null,
    };
    const deal = {
      id: 7,
      name: "Annual support",
      stage: "won",
      value: 36000,
      probability: 100,
      close_date: "2026-10-20",
    };
    const linked = {
      organization_id: 3,
      organization_name: "Harbor & Pine",
      main_contact_id: null,
      main_contact_name: null,
    };
    calls = mockApi({
      "GET /me": ALEX,
      "GET /meta": META,
      "GET /deals/7": { ...deal, ...linked, expected_revenue: 36000, position: 0, ...who },
      "GET /organizations/3": {
        id: 3,
        name: "Harbor & Pine",
        website: null,
        industry: null,
        notes: null,
        contacts: [],
        deals: [],
        ...who,
      },
      "GET /invoices?deal_id=7": [],
      "GET /invoices?organization_id=3": [],
    });
    render(<App />);

    // Each page's own panels come first, then the areas' in the order they joined: bills, quotes, invoices.
    const added = () =>
      screen
        .getAllByRole("region")
        .map((region) => region.getAttribute("aria-label"))
        .filter((name) => ["Bills", "Quotes", "Invoices"].includes(name ?? ""));

    visit("/deals/7");
    const onDeal = within(await screen.findByRole("region", { name: "Invoices" }));
    expect(onDeal.getByRole("link", { name: "New invoice" }).getAttribute("href")).toBe("/invoices/new?deal_id=7");
    expect(added()).toEqual(["Quotes", "Invoices"]);

    visit("/organizations/3");
    expect((await heading()).textContent).toBe("Harbor & Pine");
    await screen.findByRole("region", { name: "Invoices" });
    expect(calls.map((call) => call.path)).toContain("/invoices?organization_id=3");
    expect(added()).toEqual(["Bills", "Quotes", "Invoices"]);
  });

  it("hands the Company settings page the invoices' sample invoice", async () => {
    calls = mockApi({
      "GET /me": ALEX,
      "GET /meta": META,
      "GET /settings": SETTINGS,
      "POST /invoices/sample-preview": PAPER,
    });
    render(<App />);
    visit("/settings");
    expect(await screen.findByLabelText("Sample invoice, page 1 of 1")).toBeTruthy();
    expect(calls.find((call) => call.path === "/invoices/sample-preview")?.body).toEqual({
      design: "classic",
      accent_color: "#073B4C",
      logo: false,
    });
  });

  it("says an unknown address no longer exists, links to the Dashboard and keeps the top bar", async () => {
    render(<App />);
    visit("/no/such/page");
    expect((await heading()).textContent).toBe("This page no longer exists");
    expect(topBar().getAllByRole("link")).toHaveLength(SECTIONS.length);

    await user().click(screen.getByRole("link", { name: "Back to Dashboard" }));

    expect((await heading()).textContent).toBe("Dashboard");
    expect(window.location.pathname).toBe("/");
  });

  it("opens the Company settings page at /settings, inside the top bar, with no section marked", async () => {
    mockApi({ "GET /meta": META, "GET /me": ALEX, "GET /settings": SETTINGS });
    render(<App />);
    visit("/settings");
    expect((await heading()).textContent).toBe("Company settings");
    expect(window.location.pathname).toBe("/settings");
    expect(topBar().getAllByRole("link")).toHaveLength(SECTIONS.length);
    expect(topBar().queryByRole("link", { current: "page" })).toBeNull();
    expect(await screen.findByLabelText("Company name")).toBeTruthy();
  });

  it("goes to a section from the top bar", async () => {
    visit("/");
    render(<App />);
    await heading();

    await user().click(topBar().getByRole("link", { name: "Contacts" }));

    expect((await heading()).textContent).toBe("Contacts");
    expect(window.location.pathname).toBe("/contacts");
  });
});
