import { describe, expect, it } from "vitest";

import cases from "../../../shared/totals-cases.json";
import { PRICE_MESSAGE } from "../company/lines";
import { priceText } from "../lib/money";
import {
  BILL_TO_BLANK,
  BILL_TO_LONG,
  DEAL_MESSAGE,
  DESCRIPTION_BLANK,
  DESCRIPTION_LONG,
  NOTHING_TO_PAY,
  NO_LINES,
  TOO_MANY_LINES,
  billToFor,
  draftProblems,
  draftSums,
  fromInvoice,
  lineFor,
  toDraft,
  toTyped,
  type DraftForm,
  type LineText,
} from "./draft";
import type { InvoiceDetail } from "./queries";

const QUANTITY_MESSAGE = "Enter a whole number from 1 to 1,000,000";
const SUBTOTAL_MESSAGE = "Keep the subtotal to $1 trillion or less";

function line(changes: Partial<LineText> = {}): LineText {
  return { product_id: 4, description: "Annual support plan", quantity: "1", unit_price_cents: "3600.00", ...changes };
}

const GOOD: DraftForm = { deal_id: 7, bill_to: "Harbor & Pine\nSam Carter", lines: [line()] };

function problems(changes: Partial<DraftForm>) {
  return draftProblems({ ...GOOD, ...changes });
}

describe("a draft's checks, which are the backend's rules (IN8)", () => {
  it("pass a draft with a deal, who it's for and a line", () => {
    expect(draftProblems(GOOD)).toEqual({});
  });

  it("need a deal", () => {
    expect(problems({ deal_id: null })).toEqual({ deal_id: DEAL_MESSAGE });
  });

  it.each(["", "   ", "\n\n"])("need Bill to, which %j isn't", (bill_to) => {
    expect(problems({ bill_to })).toEqual({ bill_to: BILL_TO_BLANK });
  });

  it("take Bill to of 8 lines and 500 characters, with the space around it not counted", () => {
    const eight = Array.from({ length: 8 }, (_, index) => `Line ${index + 1}`).join("\n");
    expect(problems({ bill_to: `\n${eight}\n\n` })).toEqual({});
    expect(problems({ bill_to: "x".repeat(500) })).toEqual({});
    expect(problems({ bill_to: `${eight}\nLine 9` })).toEqual({ bill_to: BILL_TO_LONG });
    expect(problems({ bill_to: "x".repeat(501) })).toEqual({ bill_to: BILL_TO_LONG });
    expect(problems({ bill_to: "a\r\nb\r\nc\r\nd\r\ne\r\nf\r\ng\r\nh" })).toEqual({});
  });

  it("need from 1 to 100 lines", () => {
    expect(problems({ lines: [] })).toEqual({ lines: NO_LINES });
    expect(problems({ lines: Array.from({ length: 100 }, () => line({ unit_price_cents: "1" })) })).toEqual({});
    expect(problems({ lines: Array.from({ length: 101 }, () => line({ unit_price_cents: "1" })) })).toEqual({
      lines: TOO_MANY_LINES,
    });
  });

  it("need a description of one line of 200 characters at most, on the line that lacks it", () => {
    const lines = [line(), line({ description: "  " }), line({ description: "x".repeat(201) })];
    expect(problems({ lines })).toEqual({
      "lines.1.description": DESCRIPTION_BLANK,
      "lines.2.description": DESCRIPTION_LONG,
    });
    expect(problems({ lines: [line({ description: `  ${"x".repeat(200)} ` })] })).toEqual({});
  });

  it.each(["", "0", "1.5", "-2", "two", "1,000,001", "1e3"])("refuse a quantity of %j", (quantity) => {
    expect(problems({ lines: [line(), line({ quantity })] })).toEqual({ "lines.1.quantity": QUANTITY_MESSAGE });
  });

  it.each(["1", " 12 ", "1,000", "1000000", "1,000,000"])("take a quantity of %j", (quantity) => {
    expect(problems({ lines: [line({ quantity, unit_price_cents: "0.01" })] })).toEqual({});
  });

  it.each(["", "abc", "-5", "4.999", "1,00", "1000000000000.01"])("refuse a unit price of %j", (price) => {
    expect(problems({ lines: [line({ unit_price_cents: price })] })).toEqual({
      "lines.0.unit_price_cents": PRICE_MESSAGE,
    });
  });

  it.each(["49.5", "$1,250.00", "0", ".5"])("take a unit price of %j", (price) => {
    expect(problems({ lines: [line(), line({ unit_price_cents: price })] })).toEqual({});
  });

  it("need a total above nothing, and a subtotal of a trillion dollars at most", () => {
    const free = [line({ unit_price_cents: "0" }), line({ unit_price_cents: "0.00" })];
    expect(problems({ lines: free })).toEqual({ lines: NOTHING_TO_PAY });
    const most = line({ unit_price_cents: "1000000000000.00" });
    expect(problems({ lines: [most] })).toEqual({});
    expect(problems({ lines: [most, line({ unit_price_cents: "0.01" })] })).toEqual({ lines: SUBTOTAL_MESSAGE });
  });

  it("give every bad field its own message at once", () => {
    const lines = [line({ quantity: "0" }), line({ description: "", unit_price_cents: "x" })];
    expect(draftProblems({ deal_id: null, bill_to: "", lines })).toEqual({
      deal_id: DEAL_MESSAGE,
      bill_to: BILL_TO_BLANK,
      "lines.0.quantity": QUANTITY_MESSAGE,
      "lines.1.description": DESCRIPTION_BLANK,
      "lines.1.unit_price_cents": PRICE_MESSAGE,
    });
  });
});

describe("the sums beside the lines as they're typed (IN9)", () => {
  it.each(Object.values(cases))("come to the backend's own for $why", ({ lines, rate, subtotal, tax, total }) => {
    const typed = (lines as number[][]).map(([quantity, cents]) =>
      line({ quantity: String(quantity), unit_price_cents: priceText(cents) }),
    );
    const sums = draftSums(typed, rate);
    expect([sums.subtotal_cents, sums.tax_cents, sums.total_cents]).toEqual([subtotal, tax, total]);
    expect(sums.amounts).toEqual((lines as number[][]).map(([quantity, cents]) => quantity * cents));
  });

  it("leave out a line that can't be read yet, and say so for its amount", () => {
    const sums = draftSums([line(), line({ quantity: "" }), line({ unit_price_cents: "abc" })], "0");
    expect(sums.amounts).toEqual([360000, null, null]);
    expect(sums.subtotal_cents).toBe(360000);
  });
});

describe("what a draft sends (IN9, IN10)", () => {
  it("is its deal, Bill to and lines as whole cents and whole numbers, and never a sum", () => {
    const typed = {
      ...GOOD,
      bill_to: "  Harbor & Pine\r\nSam Carter \n",
      lines: [line({ quantity: "1,200", unit_price_cents: "$49.5" })],
    };
    expect(toDraft(typed)).toEqual({
      deal_id: 7,
      bill_to: "Harbor & Pine\nSam Carter",
      lines: [{ product_id: 4, description: "Annual support plan", quantity: 1200, unit_price_cents: 4950 }],
    });
  });

  it("is, for the preview, what's typed without its products, or nothing while it breaks a rule", () => {
    expect(toTyped(GOOD)).toEqual({
      bill_to: "Harbor & Pine\nSam Carter",
      lines: [{ description: "Annual support plan", quantity: 1, unit_price_cents: 360000 }],
    });
    expect(toTyped({ ...GOOD, deal_id: null })).not.toBeNull(); // The paper doesn't say which deal.
    expect(toTyped({ ...GOOD, bill_to: "" })).toBeNull();
    expect(toTyped({ ...GOOD, lines: [line({ quantity: "0" })] })).toBeNull();
    expect(toTyped({ ...GOOD, lines: [] })).toBeNull();
  });
});

describe("filling the form", () => {
  it("starts a line from its product: the name, the price and a quantity of 1", () => {
    const product = { id: 9, name: "Front desk kiosk", description: null, unit_price_cents: 114999, active: true };
    expect(lineFor(product)).toEqual({
      product_id: 9,
      description: "Front desk kiosk",
      quantity: "1",
      unit_price_cents: "1149.99",
    });
  });

  it("starts Bill to from the organization and the main contact, leaving out either that's blank", () => {
    expect(billToFor({ organization_name: "Harbor & Pine", main_contact_name: "Sam Carter" })).toBe(
      "Harbor & Pine\nSam Carter",
    );
    expect(billToFor({ organization_name: null, main_contact_name: "Sam Carter" })).toBe("Sam Carter");
    expect(billToFor({ organization_name: "Harbor & Pine", main_contact_name: null })).toBe("Harbor & Pine");
    expect(billToFor({ organization_name: null, main_contact_name: null })).toBe("");
  });

  it("shows a saved draft as it was saved", () => {
    const saved = {
      deal: { id: 7, name: "Annual support" },
      bill_to: "Harbor & Pine",
      lines: [
        {
          id: 1,
          product_id: 4,
          description: "Annual support plan",
          quantity: 12,
          unit_price_cents: 4950,
          amount_cents: 59400,
        },
      ],
    } as InvoiceDetail;
    expect(fromInvoice(saved)).toEqual({
      deal_id: 7,
      bill_to: "Harbor & Pine",
      lines: [{ product_id: 4, description: "Annual support plan", quantity: "12", unit_price_cents: "49.50" }],
    });
  });
});
