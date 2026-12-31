import { Chip, type ChipTone } from "../components/Chip";
import type { InvoiceStatus } from "./queries";

/** In the order the Invoices table sorts and filters them (IN25, IN26). */
export const STATUSES: InvoiceStatus[] = ["draft", "issued", "part_paid", "overdue", "paid", "void"];

export const STATUS_NAMES: Record<InvoiceStatus, string> = {
  draft: "Draft",
  issued: "Issued",
  part_paid: "Part paid",
  overdue: "Overdue",
  paid: "Paid",
  void: "Void",
};

// The tones agreed for every document's statuses, so quotes, invoices and bills match.
const TONES: Record<InvoiceStatus, ChipTone> = {
  draft: "quiet",
  issued: "info",
  part_paid: "marigold",
  overdue: "alert",
  paid: "seaGreen",
  void: "archived",
};

/** What an invoice shows as. The chip names its status, so its color never carries the meaning alone (IN2). */
export function StatusChip({ status }: { status: InvoiceStatus }) {
  return <Chip tone={TONES[status]}>{STATUS_NAMES[status]}</Chip>;
}
