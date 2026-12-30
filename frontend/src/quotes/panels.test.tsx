import { fireEvent, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { DealDetail, OrganizationDetail, Stage } from "../crm/queries";
import { mockApi, renderApp, type Call } from "../test-utils";
import { DealQuotes, OrganizationQuotes } from "./panels";
import type { QuoteRow } from "./queries";

const WHO = {
  created_at: "2026-10-12T12:00:00Z",
  created_by: null,
  updated_at: "2026-10-12T12:00:00Z",
  updated_by: null,
};

function deal(stage: Stage): DealDetail {
  return {
    id: 12,
    name: "Renewal and upgrade",
    organization_id: 3,
    organization_name: "Harbor & Pine",
    main_contact_id: null,
    main_contact_name: null,
    stage,
    value: 24000,
    probability: 40,
    expected_revenue: 9600,
    close_date: "2026-12-01",
    position: 0,
    ...WHO,
  };
}

const ORGANIZATION: OrganizationDetail = {
  id: 3,
  name: "Harbor & Pine",
  website: null,
  industry: null,
  notes: null,
  contacts: [],
  deals: [],
  ...WHO,
};

function quote(id: number, number: string, status: QuoteRow["status"], extra: Partial<QuoteRow> = {}): QuoteRow {
  return {
    id,
    number,
    status,
    deal: { id: 12, name: "Renewal and upgrade" },
    organization: { id: 3, name: "Harbor & Pine" },
    quote_date: "2026-11-05",
    valid_until: "2099-12-05",
    subtotal_cents: 2398800,
    tax_cents: 212894,
    total_cents: 2611694,
    ...extra,
  };
}

// Newest first, as the backend sends them.
const QUOTES = [
  quote(9, "QT-0009", "draft", { subtotal_cents: 104950 }),
  quote(7, "QT-0007", "sent", { deal: { id: 14, name: "Online store" } }),
  quote(4, "QT-0004", "sent", { valid_until: "2020-12-05" }),
];

const FAILED = { status: 500, body: { detail: "Something went wrong." } };

function panel() {
  return within(screen.getByRole("region", { name: "Quotes" }));
}

/** Each quote in the panel, as its words read together. */
function listed() {
  return panel()
    .queryAllByRole("listitem")
    .map((item) => item.textContent);
}

async function showDeal(stage: Stage, quotes: unknown = QUOTES): Promise<Call[]> {
  const calls = mockApi({ "GET /quotes?deal_id=12": quotes });
  renderApp(<DealQuotes record={deal(stage)} />);
  await screen.findByRole("region", { name: "Quotes" });
  return calls;
}

describe("a deal's Quotes panel", () => {
  it("lists the deal's quotes, newest first, each with its number, status and value", async () => {
    const calls = await showDeal("proposal");
    expect(await panel().findByRole("link", { name: "QT-0009" })).toBeTruthy();
    expect(listed()).toEqual(["QT-0009Draft$1,049.50", "QT-0007Sent$23,988.00", "QT-0004Expired$23,988.00"]);
    expect(panel().getByRole("link", { name: "QT-0007" }).getAttribute("href")).toBe("/quotes/7");
    expect(calls.map((call) => call.path)).toEqual(["/quotes?deal_id=12"]);
  });

  it.each(["new", "qualified", "proposal", "negotiation"] as const)(
    "has New quote while the deal is %s",
    async (stage) => {
      await showDeal(stage);
      expect(panel().getByRole("link", { name: "New quote" }).getAttribute("href")).toBe("/quotes/new?deal=12");
      expect(panel().queryByText("Quotes can be added while the deal is open.")).toBeNull();
    },
  );

  it.each(["won", "lost"] as const)("has no New quote once the deal is %s, and says why", async (stage) => {
    await showDeal(stage);
    expect(await panel().findByRole("link", { name: "QT-0009" })).toBeTruthy();
    expect(panel().queryByRole("link", { name: "New quote" })).toBeNull();
    expect(panel().getByText("Quotes can be added while the deal is open.")).toBeTruthy();
  });

  it("says there are none yet", async () => {
    await showDeal("proposal", []);
    expect(await panel().findByText("No quotes yet.")).toBeTruthy();
    expect(listed()).toEqual([]);
  });

  it("offers to try again when the quotes couldn't be read", async () => {
    let fails = true;
    mockApi({ "GET /quotes?deal_id=12": () => (fails ? FAILED : { body: QUOTES }) });
    renderApp(<DealQuotes record={deal("proposal")} />);
    expect(await panel().findByText("Couldn't load this.")).toBeTruthy();
    fails = false;
    fireEvent.click(panel().getByRole("button", { name: "Try again" }));
    expect(await panel().findByRole("link", { name: "QT-0009" })).toBeTruthy();
  });
});

describe("an organization's Quotes panel", () => {
  it("lists the quotes on its deals, newest first, each with its deal's name, and has no New quote", async () => {
    const calls = mockApi({ "GET /quotes?organization_id=3": QUOTES });
    renderApp(<OrganizationQuotes record={ORGANIZATION} />);
    expect(await panel().findByRole("link", { name: "QT-0009" })).toBeTruthy();
    expect(listed()).toEqual([
      "QT-0009Renewal and upgradeDraft$1,049.50",
      "QT-0007Online storeSent$23,988.00",
      "QT-0004Renewal and upgradeExpired$23,988.00",
    ]);
    expect(panel().queryByRole("link", { name: "New quote" })).toBeNull();
    expect(panel().queryByText("Quotes can be added while the deal is open.")).toBeNull();
    expect(calls.map((call) => call.path)).toEqual(["/quotes?organization_id=3"]);
  });

  it("says there are none yet", async () => {
    mockApi({ "GET /quotes?organization_id=3": [] });
    renderApp(<OrganizationQuotes record={ORGANIZATION} />);
    expect(await panel().findByText("No quotes yet.")).toBeTruthy();
  });
});
