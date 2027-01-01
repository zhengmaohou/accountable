import { addMonths, format, parseISO } from "date-fns";

import type { CashFlow, ExpectedDocument, LikelyItem, Month } from "./queries";

// What the cash flow's tests share: the reply for October 31, 2026, with a balance that starts in November 2025.

export const INVOICE: ExpectedDocument = {
  id: 38,
  number: "INV-0038",
  organization: "Harbor & Pine",
  due_on: "2026-11-20",
  expected_on: "2026-12-04",
  cents: 820000,
};
export const INVOICE_WITH_NO_CUSTOMER: ExpectedDocument = {
  id: 41,
  number: "INV-0041",
  organization: null,
  due_on: "2026-12-09",
  expected_on: "2026-12-09",
  cents: 428050,
};
export const BILL: ExpectedDocument = {
  id: 9,
  number: "RENT-0412",
  organization: "Orchard Row Properties",
  due_on: "2026-12-11",
  expected_on: "2026-12-11",
  cents: 385000,
};
export const DEAL: LikelyItem = {
  kind: "deal",
  id: 7,
  name: "Press line",
  organization: "Redwood Print",
  close_date: "2026-11-15",
  expected_on: "2026-12-15",
  value: 20000,
  probability: 40,
  cents: 800000,
};
export const DRAFT: LikelyItem = {
  kind: "draft",
  id: 52,
  name: "Annual support",
  organization: "Juniper Health",
  expected_on: "2026-12-20",
  cents: 250000,
};

const NOTHING = { invoices: [], bills: [], likely: [] };

/** A month by its place from 0, November 2025, with nothing in it but what's given. */
export function month(place: number, changes: Partial<Month> = {}): Month {
  const first = addMonths(parseISO("2025-11-01"), place);
  return {
    key: format(first, "yyyy-MM"),
    label: format(first, "MMM"),
    in_cents: 0,
    out_cents: 0,
    expected_in_cents: 0,
    expected_out_cents: 0,
    likely_cents: 0,
    balance_cents: null,
    likely_balance_cents: null,
    expected: place < 11 ? null : NOTHING,
    ...changes,
  };
}

/** $3,000.00 in and $2,000.00 out each month to a balance of $62,000.00, then December's money expected. */
export const FLOW: CashFlow = {
  today: "2026-10-31",
  balance_cents: 6200000,
  months: Array.from({ length: 15 }, (_, place) => {
    if (place <= 11) {
      const balance_cents = 5000000 + (place + 1) * 100000;
      const likely_balance_cents = place === 11 ? balance_cents : null;
      return month(place, { in_cents: 300000, out_cents: 200000, balance_cents, likely_balance_cents });
    }
    if (place === 12) return month(place, { balance_cents: 6200000, likely_balance_cents: 6200000 });
    const ahead = { balance_cents: 7063050, likely_balance_cents: 8113050 };
    if (place === 14) return month(place, ahead);
    return month(place, {
      ...ahead,
      expected_in_cents: 1248050,
      expected_out_cents: 385000,
      likely_cents: 1050000,
      expected: { invoices: [INVOICE, INVOICE_WITH_NO_CUSTOMER], bills: [BILL], likely: [DEAL, DRAFT] },
    });
  }),
};

/** The same money with no opening balance. */
export const NO_BALANCE: CashFlow = {
  ...FLOW,
  balance_cents: null,
  months: FLOW.months.map((each) => ({ ...each, balance_cents: null, likely_balance_cents: null })),
};

/** A business with nothing recorded. */
export const EMPTY: CashFlow = {
  today: "2026-10-31",
  balance_cents: null,
  months: Array.from({ length: 15 }, (_, place) => month(place)),
};
