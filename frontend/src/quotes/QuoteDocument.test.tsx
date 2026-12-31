import { cleanup, render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import cases from "../../../shared/totals-cases.json";
import { price } from "../lib/money";
import { QuoteDocument, type SheetLine, type SheetQuote } from "./QuoteDocument";

const QUOTE: SheetQuote = {
  number: "QT-0004",
  status: "sent",
  quote_date: "2026-11-05",
  valid_until: "2026-12-05",
  company: {
    name: "Plainsong Systems",
    address: "48 Orchard Row, Suite 210\nBrooklyn, NY 11201",
    email: "accounts@plainsong.example",
    phone: "(718) 555-0142",
  },
  prepared_for: { organization: "Harbor & Pine", contact: "Sam Carter" },
  tax_label: "Sales tax",
  tax_rate: "8.875",
};

const LINES: SheetLine[] = [
  {
    name: "Standard license, per user per year",
    description: "One named user, with every module and updates.",
    quantity: 40,
    unit_price_cents: 48000,
  },
  {
    name: "Annual support plan",
    description: "Email and phone support on weekdays, 9 to 5.",
    quantity: 1,
    unit_price_cents: 360000,
  },
  {
    name: "Extra user seat, per month",
    description: "For seasonal staff, billed monthly on top of a license.",
    quantity: 24,
    unit_price_cents: 4950,
  },
];

/** Draws the sheet alone on the page, in place of any drawn before it. */
function show(quote: Partial<SheetQuote> = {}, lines = LINES) {
  cleanup();
  render(<QuoteDocument quote={{ ...QUOTE, ...quote }} lines={lines} />);
  return within(screen.getByRole("region", { name: "Quote document" }));
}

/** A labeled figure on the sheet, as its label and value read together. */
function row(sheet: ReturnType<typeof show>, label: string) {
  return sheet.getByText(label).parentElement!.textContent;
}

function lineRows(sheet: ReturnType<typeof show>) {
  return sheet.getAllByRole("row").slice(1);
}

function cells(lineRow: HTMLElement) {
  return within(lineRow)
    .getAllByRole("cell")
    .map((cell) => cell.textContent);
}

describe("the quote document", () => {
  it("shows the company's details, the quote's number and dates, and who it's for", () => {
    const sheet = show();
    for (const text of [
      "Plainsong Systems",
      "accounts@plainsong.example",
      "(718) 555-0142",
      "Harbor & Pine",
      "Sam Carter",
      "Prepared for",
      "Quote",
    ]) {
      expect(sheet.getByText(text)).toBeTruthy();
    }
    expect(row(sheet, "Number")).toBe("NumberQT-0004");
    expect(row(sheet, "Date")).toBe("DateNov 5, 2026");
    expect(row(sheet, "Valid until")).toBe("Valid untilDec 5, 2026");
  });

  it("keeps the address's line breaks", () => {
    const address = show().getByText(/48 Orchard Row/);
    expect(address.textContent).toBe("48 Orchard Row, Suite 210\nBrooklyn, NY 11201");
    expect(address.className).toContain("whitespace-pre-wrap");
  });

  it("draws each line with its quantity, unit price and amount, under their headings", () => {
    const sheet = show();
    expect(sheet.getAllByRole("columnheader").map((heading) => heading.textContent)).toEqual([
      "Item",
      "Qty",
      "Unit price",
      "Amount",
    ]);
    expect(lineRows(sheet).map((line) => cells(line).slice(1))).toEqual([
      ["40", "$480.00", "$19,200.00"],
      ["1", "$3,600.00", "$3,600.00"],
      ["24", "$49.50", "$1,188.00"],
    ]);
    const first = within(lineRows(sheet)[0]);
    expect(first.getByText("Standard license, per user per year")).toBeTruthy();
    expect(first.getByText("One named user, with every module and updates.")).toBeTruthy();
  });

  it("adds up the spec's three lines, with the half cent of tax rounding up", () => {
    const sheet = show();
    expect(row(sheet, "Subtotal")).toBe("Subtotal$23,988.00");
    expect(row(sheet, "Sales tax (8.875%)")).toBe("Sales tax (8.875%)$2,128.94");
    expect(row(sheet, "Total")).toBe("Total$26,116.94");
  });

  it.each(cases)("draws the backend's sums to the cent: $why", ({ lines, rate, subtotal, tax, total }) => {
    const given = lines.map(([quantity, unit_price_cents], index) => ({
      name: `Line ${index + 1}`,
      description: null,
      quantity,
      unit_price_cents,
    }));
    const sheet = show({ tax_rate: rate }, given);
    expect(row(sheet, "Subtotal")).toBe(`Subtotal${price(subtotal)}`);
    expect(row(sheet, `Sales tax (${rate}%)`)).toBe(`Sales tax (${rate}%)${price(tax)}`);
    expect(row(sheet, "Total")).toBe(`Total${price(total)}`);
  });

  it.each([null, "", "   "])("says Tax for a blank tax label: %j", (label) => {
    expect(row(show({ tax_label: label }), "Tax (8.875%)")).toBe("Tax (8.875%)$2,128.94");
  });

  it("leaves blank details out", () => {
    const sheet = show(
      {
        company: { name: "Plainsong Systems", address: null, email: "", phone: "  " },
        prepared_for: { organization: "Harbor & Pine", contact: null },
      },
      [{ name: "Setup and configuration", description: null, quantity: 1, unit_price_cents: 240000 }],
    );
    expect(within(sheet.getByTestId("company")).getAllByRole("paragraph")).toHaveLength(1);
    expect(within(sheet.getByTestId("prepared-for")).getAllByRole("paragraph")).toHaveLength(2);
    expect(cells(lineRows(sheet)[0])[0]).toBe("Setup and configuration");
  });

  it("says nothing under Prepared for while the deal has nobody to name", () => {
    const sheet = show({ prepared_for: { organization: null, contact: null } });
    expect(sheet.queryByText("Prepared for")).toBeNull();
  });

  it("names a contact alone when the deal's organization has gone", () => {
    const sheet = show({ prepared_for: { organization: null, contact: "Sam Carter" } });
    expect(within(sheet.getByTestId("prepared-for")).getByText("Sam Carter")).toBeTruthy();
  });

  it("marks a draft, and no other status", () => {
    expect(show({ status: "draft" }).getByText("Draft")).toBeTruthy();
    for (const status of ["sent", "accepted", "declined"] as const) {
      const sheet = show({ status });
      for (const word of ["Draft", "Sent", "Accepted", "Declined", "Expired"]) {
        expect(sheet.queryByText(word), `${status}: ${word}`).toBeNull();
      }
    }
  });

  it("shows anything typed as plain text, never as markup", () => {
    const typed = "<b>Rush</b> **Rush** <img src=x onerror=alert(1)>\nSecond line";
    const sheet = show(
      {
        company: { ...QUOTE.company, name: "<i>Plainsong</i>" },
        prepared_for: { organization: "<script>Harbor</script>", contact: "__Sam__" },
        tax_label: "<u>VAT</u>",
      },
      [{ name: "<em>License</em>", description: typed, quantity: 1, unit_price_cents: 100 }],
    );
    const description = sheet.getByText(/Second line/);
    expect(description.textContent).toBe(typed);
    expect(description.className).toContain("whitespace-pre-wrap");
    for (const text of ["<i>Plainsong</i>", "<script>Harbor</script>", "__Sam__", "<em>License</em>"]) {
      expect(sheet.getByText(text)).toBeTruthy();
    }
    expect(row(sheet, "<u>VAT</u> (8.875%)")).toContain("$0.09");
    const region = screen.getByRole("region", { name: "Quote document" });
    expect(region.querySelectorAll("b, i, u, em, img, script")).toHaveLength(0);
  });

  it("has the headings and the totals even with no lines yet", () => {
    const sheet = show({ status: "draft" }, []);
    expect(sheet.getAllByRole("columnheader")).toHaveLength(4);
    expect(lineRows(sheet)).toEqual([]);
    expect(row(sheet, "Total")).toBe("Total$0.00");
  });

  it("has no number before the quote's first save, and its number at its foot after", () => {
    const unsaved = show({ number: null, status: "draft" });
    expect(unsaved.queryByText("Number")).toBeNull();
    expect(unsaved.queryByTestId("foot")).toBeNull();
    expect(show().getByTestId("foot").textContent).toBe("QT-0004");
  });

  it("is drawn in the paper colors, which stay light in dark mode", () => {
    show({ status: "draft" });
    const sheet = screen.getByRole("region", { name: "Quote document" }).firstElementChild!;
    expect(sheet.className).toContain("bg-paper");
    expect(sheet.className).toContain("text-paper-ink");
    expect(screen.getByText("Draft").className).toContain("bg-paper-band");
    expect(screen.getByText("Total").parentElement!.className).toContain("bg-sea-green");
    const used = screen.getByRole("region", { name: "Quote document" }).innerHTML;
    // The app's own ink, muted ink, page and panel change with the mode, so the sheet uses none of them.
    expect(used).not.toMatch(/\b(text-ink|text-muted|bg-page|bg-panel|bg-raised)\b/);
  });
});
