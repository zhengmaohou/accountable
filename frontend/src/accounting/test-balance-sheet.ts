// What the balance sheet's tests share: the backend's replies for a today of Dec 31, 2026, and a
// stand-in for the chart's size, which jsdom can't lay out.
import { parseISO } from "date-fns";
import { vi } from "vitest";

import type { FigureKey } from "./figures";
import type { BalanceSheetReply, EntriesReply, Entry, StopReply } from "./queries";

/** Midday, in the computer's own zone, so the day is the same wherever the tests run. */
export const TODAY = parseISO("2026-12-31T12:00");

export const DAYS = [
  "2026-01-31",
  "2026-02-28",
  "2026-03-31",
  "2026-04-30",
  "2026-05-31",
  "2026-06-30",
  "2026-07-31",
  "2026-08-31",
  "2026-09-30",
  "2026-10-31",
  "2026-11-30",
  "2026-12-31",
];

/** Each figure in cents. Today's come to $146,370.00 a side, as the spec's picture shows. */
export const AT_TODAY: Record<FigureKey, number> = {
  cash: 9_812_000,
  receivable: 4_825_000,
  payable: 2_431_000,
  tax_payable: 1_890_450,
  owners_equity: 4_000_000,
  profit: 6_315_550,
};

const NOTHING: Record<FigureKey, number> = {
  cash: 0,
  receivable: 0,
  payable: 0,
  tax_payable: 0,
  owners_equity: 0,
  profit: 0,
};

/** A stop with these figures, and its totals and difference worked out as the backend would. */
export function stop(on: string, figures: Partial<Record<FigureKey, number>> = {}): StopReply {
  const all = { ...NOTHING, ...figures };
  const owned = all.cash + all.receivable;
  const owed = all.payable + all.tax_payable + all.owners_equity + all.profit;
  return {
    on,
    cash_cents: String(all.cash),
    receivable_cents: String(all.receivable),
    payable_cents: String(all.payable),
    tax_payable_cents: String(all.tax_payable),
    owners_equity_cents: String(all.owners_equity),
    profit_cents: String(all.profit),
    owned_cents: String(owned),
    owed_cents: String(owed),
    difference_cents: String(owned - owed),
  };
}

/** Nothing in January, a balanced $1,000.00 of cash and equity to November, and today's figures. */
export function sheet(changed: Record<string, Partial<Record<FigureKey, number>>> = {}): BalanceSheetReply {
  return {
    stops: DAYS.map((day, place) => {
      const usual = place === 0 ? {} : place === 11 ? AT_TODAY : { cash: 100_000, owners_equity: 100_000 };
      return stop(day, changed[day] ?? usual);
    }),
  };
}

export function entry(id: number, values: Partial<Entry> = {}): Entry {
  return {
    id,
    entry_date: "2026-03-05",
    kind: "payment",
    event: "recorded",
    label: "Payment on INV-0042",
    record: { type: "invoice", id: 7 },
    created_by: { id: "teammate-alex-rivera", name: "Alex Rivera" },
    lines: [
      { account: "cash", counted_in: "cash", debit_cents: 60_000, credit_cents: 0 },
      { account: "receivable", counted_in: "receivable", debit_cents: 0, credit_cents: 60_000 },
    ],
    ...values,
  };
}

export function entries(found: Entry[], total = found.length): EntriesReply {
  return { total, entries: found };
}

export const WIDTH = 832;

/** jsdom lays nothing out, so this reports every watched element at the panel's width. */
class SizedObserver implements ResizeObserver {
  constructor(private report: ResizeObserverCallback) {}
  observe(target: Element) {
    const contentRect = new DOMRectReadOnly(0, 0, WIDTH, 220);
    this.report([{ target, contentRect, borderBoxSize: [], contentBoxSize: [], devicePixelContentBoxSize: [] }], this);
  }
  unobserve() {}
  disconnect() {}
}

export function sizeTheChart() {
  vi.stubGlobal("ResizeObserver", SizedObserver);
}
