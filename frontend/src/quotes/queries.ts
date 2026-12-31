import { useQuery, useQueryClient } from "@tanstack/react-query";

import { api, download } from "../lib/api";
import { useWrite, type Person } from "../lib/records";

/** As saved. Expired is how a sent quote shows once its valid-until date has passed: see status.tsx (QT3). */
export type QuoteStatus = "draft" | "sent" | "accepted" | "declined";

/** A line on a quote. Every amount is whole cents (QT11). */
export type QuoteLine = {
  id: number;
  product_id: number;
  name: string;
  description: string | null;
  quantity: number;
  unit_price_cents: number;
  amount_cents: number;
};

export type QuoteCompany = { name: string | null; address: string | null; email: string | null; phone: string | null };
export type PreparedFor = { organization: string | null; contact: string | null };

/**
 * A quote as its page and its PDF show it. A draft's company, tax and Prepared for are the
 * settings' and the deal's as they are now, and any other quote's are its own (QT13, QT14, QT26).
 */
export type QuoteDocument = {
  /** Null on a new draft, before its first save, as are its number and who added it (QT5). */
  id: number | null;
  number: string | null;
  status: QuoteStatus;
  /** accepted_quote is the number of the deal's accepted quote, which stops it accepting another (QT19). */
  deal: { id: number; name: string; open: boolean; accepted_quote: string | null };
  quote_date: string;
  valid_until: string;
  sent_on: string | null;
  decided_on: string | null;
  company: QuoteCompany;
  prepared_for: PreparedFor;
  tax_label: string | null;
  /** As text, such as "8.875", so nothing on the way rounds it (B7). */
  tax_rate: string;
  lines: QuoteLine[];
  subtotal_cents: number;
  tax_cents: number;
  total_cents: number;
  created_at: string | null;
  created_by: Person | null;
  updated_at: string | null;
  updated_by: Person | null;
};

/** A quote that has been saved, so it has its number. */
export type SavedQuote = QuoteDocument & { id: number; number: string; created_at: string; updated_at: string };

type Link = { id: number; name: string };

/** A quote in the Quotes table and the panels. */
export type QuoteRow = {
  id: number;
  number: string;
  status: QuoteStatus;
  deal: Link;
  /** The deal's organization as it is now. */
  organization: Link | null;
  quote_date: string;
  valid_until: string;
  subtotal_cents: number;
  tax_cents: number;
  total_cents: number;
};

/**
 * A line as it's saved: a new one names its product, and one already on the quote its id
 * too, which is what keeps its name (QT8, QT9). Its product is beside it for the save that
 * finds a teammate has removed the line since (QT15).
 */
export type LineToSave = {
  id?: number;
  product_id: number;
  description: string | null;
  quantity: number;
  unit_price_cents: number;
};

export type QuoteToSave = { valid_until: string; lines: LineToSave[] };

/** What accepting did to the deal, for the message that says so (QT18). */
export type AcceptResult = {
  quote: SavedQuote;
  changes: { deal_name: string; deal_value: number; close_date: string | null; new_customer: string | null };
};

type Narrowed = { deal_id: number } | { organization_id: number };

/** Every quote, or only a deal's, or those on an organization's deals, newest first (QT32, QT33). */
export function useQuotes(only?: Narrowed) {
  const [name, id] = only ? Object.entries(only)[0] : [];
  return useQuery({
    queryKey: only ? ["quotes", "for", name, id] : ["quotes"],
    queryFn: () => api<QuoteRow[]>(only ? `/quotes?${name}=${id}` : "/quotes"),
  });
}

export function useQuote(id: number) {
  return useQuery({ queryKey: ["quotes", id], queryFn: () => api<SavedQuote>(`/quotes/${id}`) });
}

/** What a new draft on the deal starts with. Nothing is saved until Save quote (QT5). */
export function useNewQuote(dealId: number) {
  return useQuery({
    queryKey: ["quotes", "new", dealId],
    queryFn: () => api<QuoteDocument>(`/quotes/new?deal_id=${dealId}`),
  });
}

export function useAddQuote(dealId: number) {
  return useWrite((quote: QuoteToSave) =>
    api<SavedQuote>("/quotes", { method: "POST", body: { deal_id: dealId, ...quote } }),
  );
}

/**
 * Saves a draft. The reply is the quote as saved, and goes straight to where its page reads it
 * from, as the settings' save does. The read that follows a save can fail, and would leave the
 * quote from before the save there, for the form to be filled from again (QT15).
 */
export function useSaveQuote(id: number) {
  const client = useQueryClient();
  return useWrite(async (quote: QuoteToSave) => {
    const saved = await api<SavedQuote>(`/quotes/${id}`, { method: "PATCH", body: quote });
    client.setQueryData(["quotes", id], saved);
    return saved;
  });
}

/** Mark as sent, Decline and Copy to new draft, each of which answers with a quote. */
export function useQuoteAction(id: number, action: "send" | "decline" | "copy") {
  return useWrite(() => api<SavedQuote>(`/quotes/${id}/${action}`, { method: "POST" }));
}

export function useAcceptQuote(id: number) {
  return useWrite(() => api<AcceptResult>(`/quotes/${id}/accept`, { method: "POST" }));
}

/** Saves the quote's PDF, which the backend makes at that moment, under its number (QT26). */
export function downloadPdf(quote: Pick<SavedQuote, "id" | "number">) {
  return download(`/quotes/${quote.id}/pdf`, `${quote.number}.pdf`);
}
