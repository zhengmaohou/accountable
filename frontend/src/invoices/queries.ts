import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";

import { api, download } from "../lib/api";
import { useDeleteRecord, useWrite, type Authorship, type Person } from "../lib/records";
import { useToday } from "../lib/useToday";

/** What an invoice shows as, which the backend works out from its own today (IN2). */
export type InvoiceStatus = "draft" | "issued" | "part_paid" | "overdue" | "paid" | "void";
export type Method = "bank_transfer" | "card" | "check" | "cash" | "other";
type Named = { id: number; name: string };

/** An invoice in a list. Every amount is whole cents, worked out by the backend (IN9). */
export type InvoiceRow = {
  id: number;
  /** Null on a draft, which has no number until it's issued. */
  number: string | null;
  status: InvoiceStatus;
  deal: Named;
  organization: Named | null;
  issued_on: string | null;
  due_on: string | null;
  total_cents: number;
  paid_cents: number;
  /** Null on a draft and a void invoice, which owe nothing, and 0 on a paid one (IN25). */
  balance_cents: number | null;
};

export type InvoiceLine = {
  id: number;
  product_id: number;
  description: string;
  quantity: number;
  unit_price_cents: number;
  amount_cents: number;
};

export type Payment = {
  id: number;
  paid_on: string;
  amount_cents: number;
  method: Method;
  reference: string | null;
  created_at: string;
  created_by: Person | null;
};

export type InvoiceDetail = InvoiceRow &
  Authorship & {
    bill_to: string;
    lines: InvoiceLine[];
    subtotal_cents: number;
    tax_cents: number;
    tax_label: string | null;
    /** As text, such as "8.875", as the settings send it. */
    tax_rate: string;
    /** A number only on an overdue invoice. */
    days_overdue: number | null;
    payments: Payment[];
  };

type Placed = { x: number; y: number };
type TextItem = Placed & {
  kind: "text";
  text: string;
  font: PaperFont;
  size: number;
  color: string;
  anchor: "start" | "end";
};
type FillItem = Placed & { kind: "fill"; width: number; height: number; color: string; radius: number };
type RuleItem = { kind: "rule"; x1: number; y1: number; x2: number; y2: number; width: number; color: string };
type LogoItem = Placed & { kind: "logo"; width: number; height: number; align: "left" | "center" | "right" };
type MarkItem = Placed & {
  kind: "mark";
  text: string;
  width: number;
  height: number;
  radius: number;
  degrees: number;
  font: PaperFont;
  size: number;
  spacing: number;
  stroke: number;
  color: string;
};

export type PaperFont = "sans" | "sans-semibold" | "serif" | "mono" | "mono-medium";
/** One thing on an invoice's paper, placed by the backend in points from the page's top left (IN20). */
export type PaperItem = TextItem | FillItem | RuleItem | LogoItem | MarkItem;
export type PaperPage = { width: number; height: number; items: PaperItem[] };
export type Paper = { pages: PaperPage[] };
/** A draft as typed, laid out, with the backend's sums for it. */
export type DraftPaper = Paper & { subtotal_cents: number; tax_cents: number; total_cents: number };

export type LateBlock = { block: "not_due" | "1_30" | "31_60" | "61_90" | "over_90"; cents: number; count: number };
export type MonthPaid = { key: string; label: string; cents: number };
/** The dashboard's Money section, in one reply (IN29 to IN31). */
export type Money = {
  owed_cents: number;
  overdue_cents: number;
  overdue_count: number;
  late: LateBlock[];
  months: MonthPaid[];
};

/** A line as a save sends it: never its amount, which the backend works out (IN9). */
export type LineValues = { product_id: number; description: string; quantity: number; unit_price_cents: number };
export type DraftValues = { deal_id: number; bill_to: string; lines: LineValues[] };
export type TypedDraft = { bill_to: string; lines: Omit<LineValues, "product_id">[] };
export type PaymentValues = { paid_on: string; amount_cents: number; method: Method; reference: string | null };
export type Look = { design: string; accent_color: string; logo: boolean };

const KIND = "invoices";

// Every read is keyed by today, so the pages read again when the day changes and an invoice
// turns Overdue overnight with nobody touching it. Nothing in the browser decides that (IN2).

/** Every invoice, or one deal's, or those of one organization's deals (IN27, IN28). */
export function useInvoices(of: { deal_id?: number; organization_id?: number } = {}) {
  const today = useToday();
  const query = new URLSearchParams(Object.entries(of).map(([name, id]) => [name, String(id)])).toString();
  return useQuery({
    queryKey: [KIND, "list", query, today],
    queryFn: () => api<InvoiceRow[]>(query ? `/invoices?${query}` : "/invoices"),
  });
}

export function useInvoice(id: number) {
  const today = useToday();
  const invoice = useQuery({ queryKey: [KIND, id], queryFn: () => api<InvoiceDetail>(`/invoices/${id}`) });
  // What an invoice shows as depends on the day, so it's read again when the day changes. It's the same
  // read, not one of its own for each day, so the page keeps what it has while that's on its way and
  // if it fails. With nothing to show, a draft's form would go, and what was typed in it (IN10).
  const { refetch } = invoice;
  const readOn = useRef(today);
  useEffect(() => {
    if (readOn.current === today) return;
    readOn.current = today;
    void refetch();
  }, [today, refetch]);
  return invoice;
}

/** A saved invoice's paper, as its PDF would be drawn at this moment (IN20). */
export function useInvoicePaper(id: number) {
  const today = useToday();
  return useQuery({ queryKey: [KIND, id, "paper", today], queryFn: () => api<Paper>(`/invoices/${id}/preview`) });
}

export function useMoney() {
  const today = useToday();
  return useQuery({ queryKey: [KIND, "money", today], queryFn: () => api<Money>("/invoices/money") });
}

export function previewTypedDraft(typed: TypedDraft) {
  return api<DraftPaper>("/invoices/preview", { method: "POST", body: typed });
}

export function previewSample(look: Look) {
  return api<Paper>("/invoices/sample-preview", { method: "POST", body: look });
}

/** Adds a draft, or saves one that's there. The first save gives the draft its address (IN10). */
export function useSaveDraft(id?: number) {
  const client = useQueryClient();
  return useWrite(async ({ deal_id, bill_to, lines }: DraftValues) => {
    const saved =
      id === undefined
        ? await api<InvoiceDetail>("/invoices", { method: "POST", body: { deal_id, bill_to, lines } })
        : await api<InvoiceDetail>(`/invoices/${id}`, { method: "PATCH", body: { bill_to, lines } });
    // The draft's page reads from here, so it has what was saved even if reading it again fails, as the settings' save does.
    client.setQueryData([KIND, saved.id], saved);
    return saved;
  });
}

export function useDeleteDraft(id: number) {
  return useDeleteRecord(KIND, id);
}

/** Issue or void, which send nothing: the backend decides what the invoice gets (IN12, IN15). */
export function useStep(id: number, step: "issue" | "void") {
  return useWrite(() => api<InvoiceDetail>(`/invoices/${id}/${step}`, { method: "POST" }));
}

export function useRecordPayment(id: number) {
  return useWrite((payment: PaymentValues) =>
    api<InvoiceDetail>(`/invoices/${id}/payments`, { method: "POST", body: payment }),
  );
}

export function useDeletePayment(id: number) {
  return useWrite((payment: number) => api<InvoiceDetail>(`/invoices/${id}/payments/${payment}`, { method: "DELETE" }));
}

/** Saves the PDF, made at this moment, under the invoice's number (IN23). */
export function downloadPdf(invoice: Pick<InvoiceRow, "id" | "number">) {
  return download(`/invoices/${invoice.id}/pdf`, `${invoice.number}.pdf`);
}
