import { z } from "zod";

import {
  MAX_SUBTOTAL_CENTS,
  QUANTITY_MESSAGE,
  SUBTOTAL_MESSAGE,
  parseQuantity,
  totals,
  type Totals,
} from "../company/tax";
import { parsePrice, priceText } from "../lib/money";
import type { Product } from "../products/queries";
import type { DraftValues, InvoiceDetail, TypedDraft } from "./queries";

// A draft's form: what its boxes hold, the checks on them, the sums beside them and what a save sends.
// The checks are the backend's rules, which has the last word, and the messages are its own (IN8).

export const DEAL_MESSAGE = "Choose a won deal";
export const BILL_TO_BLANK = "Enter who the invoice is for";
export const BILL_TO_LONG = "Keep Bill to to 8 lines and 500 characters";
export const NO_LINES = "Add at least one line";
export const TOO_MANY_LINES = "Keep an invoice to 100 lines or fewer";
export const DESCRIPTION_BLANK = "Enter a description";
export const DESCRIPTION_LONG = "Keep the description to one line of 200 characters or fewer";
export const PRICE_MESSAGE = "Enter a price in dollars and cents, such as 49.50";
export const NOTHING_TO_PAY = "An invoice needs a total above $0.00";

export const MAX_LINES = 100;
const MAX_BILL_TO = 500;
const MAX_BILL_TO_LINES = 8;
const MAX_DESCRIPTION = 200;

/** A line's boxes, as text as typed, so nothing is rounded or reformatted while it's edited. */
export type LineText = { product_id: number; description: string; quantity: string; unit_price_cents: string };
export type DraftForm = { deal_id: number | null; bill_to: string; lines: LineText[] };

/** A line picked from a product: its name, its price and a quantity of 1, each of which can then be changed (IN7). */
export function lineFor(product: Product): LineText {
  return {
    product_id: product.id,
    description: product.name,
    quantity: "1",
    unit_price_cents: priceText(product.unit_price_cents),
  };
}

/** Who an invoice is for, to start with: the deal's organization, then its main contact, leaving out either that's blank (IN6). */
export function billToFor(deal: { organization_name: string | null; main_contact_name: string | null }): string {
  return [deal.organization_name, deal.main_contact_name].filter(Boolean).join("\n");
}

export function fromInvoice(invoice: InvoiceDetail): DraftForm {
  return {
    deal_id: invoice.deal.id,
    bill_to: invoice.bill_to,
    lines: invoice.lines.map((line) => ({
      product_id: line.product_id,
      description: line.description,
      quantity: String(line.quantity),
      unit_price_cents: priceText(line.unit_price_cents),
    })),
  };
}

/** Bill to as it will print: line endings made the same, and no space around it. */
function tidyBillTo(text: string): string {
  return text.replace(/\r\n?/g, "\n").trim();
}

function billToProblem(text: string): string | undefined {
  const billTo = tidyBillTo(text);
  if (billTo === "") return BILL_TO_BLANK;
  return billTo.length > MAX_BILL_TO || billTo.split("\n").length > MAX_BILL_TO_LINES ? BILL_TO_LONG : undefined;
}

function descriptionProblem(text: string): string | undefined {
  const description = text.trim();
  if (description === "") return DESCRIPTION_BLANK;
  return description.length > MAX_DESCRIPTION || /[\r\n]/.test(description) ? DESCRIPTION_LONG : undefined;
}

/** A line's quantity and price as numbers, or null while either can't be read. */
function readLine(line: LineText) {
  const quantity = parseQuantity(line.quantity);
  const unit_price_cents = parsePrice(line.unit_price_cents);
  return quantity === null || unit_price_cents === null ? null : { quantity, unit_price_cents };
}

/** What's wrong with the lines as a whole, if anything: how many there are, and what they add up to. */
export function linesProblem({ lines }: Pick<DraftForm, "lines">): string | undefined {
  if (lines.length === 0) return NO_LINES;
  if (lines.length > MAX_LINES) return TOO_MANY_LINES;
  const read = lines.map(readLine);
  if (read.includes(null)) return undefined;
  const subtotal = read.reduce((sum, line) => sum + line!.quantity * line!.unit_price_cents, 0);
  if (subtotal === 0) return NOTHING_TO_PAY;
  return subtotal > MAX_SUBTOTAL_CENTS ? SUBTOTAL_MESSAGE : undefined;
}

/** Every field's message at once, keyed as the backend names them, such as lines.2.quantity (IN8). */
export function draftProblems(values: DraftForm): Record<string, string> {
  const found: [string, string | undefined][] = [
    ["deal_id", values.deal_id === null ? DEAL_MESSAGE : undefined],
    ["bill_to", billToProblem(values.bill_to)],
    ["lines", linesProblem(values)],
  ];
  values.lines.forEach((line, at) => {
    found.push([`lines.${at}.description`, descriptionProblem(line.description)]);
    found.push([`lines.${at}.quantity`, parseQuantity(line.quantity) === null ? QUANTITY_MESSAGE : undefined]);
    found.push([
      `lines.${at}.unit_price_cents`,
      parsePrice(line.unit_price_cents) === null ? PRICE_MESSAGE : undefined,
    ]);
  });
  return Object.fromEntries(found.filter(([, message]) => message !== undefined)) as Record<string, string>;
}

export const draftSchema = z
  .object({
    deal_id: z.number().nullable(),
    bill_to: z.string(),
    lines: z.array(
      z.object({ product_id: z.number(), description: z.string(), quantity: z.string(), unit_price_cents: z.string() }),
    ),
  })
  .superRefine((values, context) => {
    for (const [field, message] of Object.entries(draftProblems(values))) {
      const path = field.split(".").map((part) => (/^\d+$/.test(part) ? Number(part) : part));
      context.addIssue({ code: "custom", path, message });
    }
  });

/** Each line's amount, null while it can't be read, and the sums of the ones that can, at the settings' rate (IN9). */
export function draftSums(lines: LineText[], rate: string): Totals & { amounts: (number | null)[] } {
  const read = lines.map(readLine);
  return {
    ...totals(
      read.filter((line) => line !== null),
      rate,
    ),
    amounts: read.map((line) => (line ? line.quantity * line.unit_price_cents : null)),
  };
}

function typedLines(lines: LineText[]) {
  return lines.map((line) => ({ description: line.description.trim(), ...readLine(line)! }));
}

/** What a save sends, once the checks pass: lines and never sums, which the backend works out (IN9). */
export function toDraft(values: DraftForm): DraftValues {
  return {
    deal_id: values.deal_id!,
    bill_to: tidyBillTo(values.bill_to),
    lines: typedLines(values.lines).map((line, at) => ({ product_id: values.lines[at].product_id, ...line })),
  };
}

/** What the preview is asked to lay out: the draft as typed, or null while it breaks a rule the paper depends on (IN20). */
export function toTyped(values: DraftForm): TypedDraft | null {
  // The paper doesn't say which deal an invoice is for, so a draft with none chosen yet can still be previewed.
  const onThePaper = Object.keys(draftProblems(values)).filter((field) => field !== "deal_id");
  if (onThePaper.length > 0) return null;
  return { bill_to: tidyBillTo(values.bill_to), lines: typedLines(values.lines) };
}
