import { Chip, type ChipTone } from "../components/Chip";
import type { QuoteDocument, QuoteRow, QuoteStatus } from "./queries";

/** What a quote shows as: its saved status, or Expired for a sent one past its valid-until date (QT3). */
export type ShownStatus = QuoteStatus | "expired";

/** In the order they sort, and the order of the figures above the Quotes table (QT29, QT30). */
export const SHOWN_STATUSES: ShownStatus[] = ["draft", "sent", "expired", "accepted", "declined"];

export const STATUS_NAMES: Record<ShownStatus, string> = {
  draft: "Draft",
  sent: "Sent",
  expired: "Expired",
  accepted: "Accepted",
  declined: "Declined",
};

// The tones quotes, invoices and bills share, from the spec's Visual design.
const STATUS_TONES: Record<ShownStatus, ChipTone> = {
  draft: "quiet",
  sent: "info",
  expired: "alert",
  accepted: "seaGreen",
  declined: "alert",
};

type Dated = Pick<QuoteRow, "status" | "valid_until">;

/**
 * On its valid-until date a sent quote is still Sent, as a deal due today isn't late.
 * Both are plain dates, year first, so they compare as text.
 */
export function shownStatus(quote: Dated, today: string): ShownStatus {
  return quote.status === "sent" && quote.valid_until < today ? "expired" : quote.status;
}

export function statusOrder(status: ShownStatus): number {
  return SHOWN_STATUSES.indexOf(status);
}

export function StatusChip({ status }: { status: ShownStatus }) {
  return <Chip tone={STATUS_TONES[status]}>{STATUS_NAMES[status]}</Chip>;
}

/** One of the figures above the Quotes table: how many quotes, and their value before tax, in cents (QT12). */
export type Figure = { status: ShownStatus | null; name: string; count: number; value: number };

type Valued = Dated & Pick<QuoteRow, "subtotal_cents">;

/** All, then each status in order. An expired quote counts as Expired, not Sent (QT30). */
export function figures(quotes: Valued[], today: string): Figure[] {
  const tally = (status: ShownStatus | null, name: string): Figure => {
    const counted = status === null ? quotes : quotes.filter((quote) => shownStatus(quote, today) === status);
    return {
      status,
      name,
      count: counted.length,
      value: counted.reduce((sum, quote) => sum + quote.subtotal_cents, 0),
    };
  };
  return [tally(null, "All"), ...SHOWN_STATUSES.map((status) => tally(status, STATUS_NAMES[status]))];
}

type Acceptable = Pick<QuoteDocument, "status" | "deal">;

/** Why a sent quote has no Accept, in the words the backend refuses with, or null (QT19). */
export function whyNotAccepted({ status, deal }: Acceptable): string | null {
  if (status !== "sent") return null;
  if (deal.accepted_quote !== null) return `This deal already has an accepted quote, ${deal.accepted_quote}.`;
  if (!deal.open) return "This deal is closed, so its quotes can't be accepted.";
  return null;
}

/** A sent quote, expired or not, on an open deal with no accepted quote, so accepting is always what wins the deal. */
export function canBeAccepted(quote: Acceptable): boolean {
  return quote.status === "sent" && whyNotAccepted(quote) === null;
}
