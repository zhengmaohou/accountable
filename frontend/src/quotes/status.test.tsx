import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { QuoteRow, QuoteStatus } from "./queries";
import { SHOWN_STATUSES, StatusChip, canBeAccepted, figures, shownStatus, statusOrder, whyNotAccepted } from "./status";

const TODAY = "2026-12-05";

function quote(status: QuoteStatus, validUntil: string, subtotal = 100000): QuoteRow {
  return {
    id: 1,
    number: "QT-0001",
    status,
    deal: { id: 12, name: "Renewal and upgrade" },
    organization: null,
    quote_date: "2026-11-05",
    valid_until: validUntil,
    subtotal_cents: subtotal,
    tax_cents: 0,
    total_cents: subtotal,
  };
}

describe("the status a quote shows", () => {
  it("is Sent on its valid-until date and Expired the day after", () => {
    expect(shownStatus(quote("sent", "2026-12-05"), TODAY)).toBe("sent");
    expect(shownStatus(quote("sent", "2026-12-06"), TODAY)).toBe("sent");
    expect(shownStatus(quote("sent", "2026-12-04"), TODAY)).toBe("expired");
  });

  it.each(["draft", "accepted", "declined"] as const)("is never Expired for a %s quote, however old", (status) => {
    expect(shownStatus(quote(status, "2020-01-01"), TODAY)).toBe(status);
  });

  it("reads across a month's end and a year's as dates, not text", () => {
    expect(shownStatus(quote("sent", "2026-12-31"), "2027-01-01")).toBe("expired");
    expect(shownStatus(quote("sent", "2027-01-01"), "2026-12-31")).toBe("sent");
  });
});

describe("the order statuses sort in", () => {
  it("is Draft, Sent, Expired, Accepted, Declined", () => {
    expect(SHOWN_STATUSES).toEqual(["draft", "sent", "expired", "accepted", "declined"]);
    const shuffled = ["declined", "expired", "draft", "accepted", "sent"] as const;
    expect([...shuffled].sort((a, b) => statusOrder(a) - statusOrder(b))).toEqual(SHOWN_STATUSES);
  });
});

describe("the chip", () => {
  it.each([
    ["draft", "Draft", "bg-page"],
    ["sent", "Sent", "bg-chip-info"],
    ["expired", "Expired", "bg-chip-alert"],
    ["accepted", "Accepted", "bg-sea-green"],
    ["declined", "Declined", "bg-chip-alert"],
  ] as const)("for %s reads %s in its tone", (status, name, tone) => {
    render(<StatusChip status={status} />);
    expect(screen.getByText(name).className).toContain(tone);
  });
});

describe("the six figures", () => {
  const quotes = [
    quote("draft", "2026-12-30", 10000),
    quote("draft", "2026-12-30", 20050),
    quote("sent", "2026-12-05", 300000),
    quote("sent", "2026-12-04", 4000),
    quote("sent", "2026-11-20", 5000),
    quote("accepted", "2026-11-01", 2398800),
    quote("declined", "2026-11-01", 700),
  ];

  it("count and add up every quote and each status, with an expired quote under Expired, not Sent", () => {
    expect(figures(quotes, TODAY)).toEqual([
      { status: null, name: "All", count: 7, value: 2738550 },
      { status: "draft", name: "Draft", count: 2, value: 30050 },
      { status: "sent", name: "Sent", count: 1, value: 300000 },
      { status: "expired", name: "Expired", count: 2, value: 9000 },
      { status: "accepted", name: "Accepted", count: 1, value: 2398800 },
      { status: "declined", name: "Declined", count: 1, value: 700 },
    ]);
  });

  it("are all there with nothing in them when there are no quotes", () => {
    const empty = figures([], TODAY);
    expect(empty.map((figure) => figure.name)).toEqual(["All", "Draft", "Sent", "Expired", "Accepted", "Declined"]);
    expect(empty.every((figure) => figure.count === 0 && figure.value === 0)).toBe(true);
  });

  it("move a quote from Sent to Expired as the day changes", () => {
    const sentUntilToday = [quote("sent", TODAY, 100)];
    expect(figures(sentUntilToday, TODAY)[2].count).toBe(1);
    expect(figures(sentUntilToday, "2026-12-06")[3].count).toBe(1);
  });
});

describe("whether a quote can be accepted", () => {
  const open = { id: 12, name: "Renewal and upgrade", open: true, accepted_quote: null };

  it("needs a sent quote on an open deal with no accepted quote", () => {
    expect(canBeAccepted({ status: "sent", deal: open })).toBe(true);
    expect(whyNotAccepted({ status: "sent", deal: open })).toBeNull();
  });

  it("says the deal already has an accepted quote, whatever its stage", () => {
    for (const isOpen of [true, false]) {
      const deal = { ...open, open: isOpen, accepted_quote: "QT-0004" };
      expect(canBeAccepted({ status: "sent", deal })).toBe(false);
      expect(whyNotAccepted({ status: "sent", deal })).toBe("This deal already has an accepted quote, QT-0004.");
    }
  });

  it("says the deal is closed when it has no accepted quote", () => {
    const deal = { ...open, open: false };
    expect(canBeAccepted({ status: "sent", deal })).toBe(false);
    expect(whyNotAccepted({ status: "sent", deal })).toBe("This deal is closed, so its quotes can't be accepted.");
  });

  it.each(["draft", "accepted", "declined"] as const)(
    "gives no reason for a %s quote, which has no Accept",
    (status) => {
      const deal = { ...open, open: false, accepted_quote: "QT-0004" };
      expect(canBeAccepted({ status, deal })).toBe(false);
      expect(whyNotAccepted({ status, deal })).toBeNull();
    },
  );
});
