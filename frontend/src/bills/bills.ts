import { addDays, format, isValid, parseISO } from "date-fns";

import { parsePrice } from "../lib/money";
import type { Bill, Category } from "./queries";

/** The six categories, in the order every list and chart shows them, each with a color of its own (BL6). */
export const CATEGORIES: { key: Category; name: string; color: string }[] = [
  { key: "software", name: "Software", color: "var(--color-sea-green)" },
  { key: "contractors", name: "Contractors", color: "var(--color-marigold)" },
  { key: "travel", name: "Travel", color: "var(--color-raspberry)" },
  { key: "office", name: "Office", color: "var(--color-cerulean)" },
  { key: "marketing", name: "Marketing", color: "var(--color-coral)" },
  { key: "other", name: "Other", color: "var(--color-bar-soft)" },
];

export const CATEGORY_NAMES = Object.fromEntries(CATEGORIES.map(({ key, name }) => [key, name])) as Record<
  Category,
  string
>;

export type Status = "overdue" | "unpaid" | "paid";

/** In the order the table sorts them: what needs paying first (BL11). */
export const STATUSES: Status[] = ["overdue", "unpaid", "paid"];

export const STATUS_NAMES: Record<Status, string> = { overdue: "Overdue", unpaid: "Unpaid", paid: "Paid" };

/**
 * A bill's status on a given day. Overdue is worked out each time and never saved, so a bill
 * turns overdue as the day changes. A bill due today isn't overdue yet (BL8).
 */
export function statusOf(bill: Pick<Bill, "due_date" | "paid_on">, today: string): Status {
  if (bill.paid_on !== null) return "paid";
  return bill.due_date < today ? "overdue" : "unpaid";
}

/** How long after its bill date a bill is due, unless the bill says otherwise (BL4). */
const DUE_AFTER_DAYS = 30;

/** The due date a bill starts with, or blank while its bill date isn't a date. */
export function dueDateFor(billDate: string): string {
  const billed = parseISO(billDate);
  return isValid(billed) ? format(addDays(billed, DUE_AFTER_DAYS), "yyyy-MM-dd") : "";
}

/** The most an amount or a tax can be: $1 billion in cents, the backend's limit (BL5). */
export const MAX_BILL_CENTS = 100_000_000_000;

/**
 * Money as typed, in whole cents, "over" if it's past $1 billion, or null if it can't be read.
 * Past $1 trillion parsePrice gives up too, so that reads as money that can't be read.
 */
export function readCents(typed: string): number | "over" | null {
  const cents = parsePrice(typed);
  if (cents === null) return null;
  return cents > MAX_BILL_CENTS ? "over" : cents;
}
