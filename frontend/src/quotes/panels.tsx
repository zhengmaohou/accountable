import type { ReactNode } from "react";
import { Link } from "react-router";

import { LoadFailed } from "../components/LoadFailed";
import { LinkedList, SidePanel } from "../components/RecordLayout";
import { isOpen } from "../crm/deals";
import type { DealDetail, OrganizationDetail } from "../crm/queries";
import { price } from "../lib/money";
import { useToday } from "../lib/useToday";
import { useQuotes, type QuoteRow } from "./queries";
import { StatusChip, shownStatus } from "./status";

// The Quotes panels on a deal's and an organization's page. App.tsx hands them to those
// pages, so the CRM never names quotes, and each reads its quotes from the quotes' own route.

type ListProps = {
  quotes: ReturnType<typeof useQuotes>;
  /** What sits under each quote's number, such as its deal's name on an organization's page. */
  hint?: (quote: QuoteRow) => ReactNode;
};

/** A short linked list, newest first as the backend sends it, each with its number, status and value (R5). */
function QuoteList({ quotes, hint }: ListProps) {
  const today = useToday();
  if (!quotes.data) return <LoadFailed error={quotes.error} onRetry={() => quotes.refetch()} />;
  return (
    <LinkedList
      empty="No quotes yet."
      items={quotes.data.map((quote) => ({
        key: quote.id,
        to: `/quotes/${quote.id}`,
        name: quote.number,
        hint: hint?.(quote),
        end: (
          <span className="flex items-center gap-2.5">
            <StatusChip status={shownStatus(quote, today)} />
            <span className="num text-[13px]">{price(quote.subtotal_cents)}</span>
          </span>
        ),
      }))}
    />
  );
}

/** A deal's quotes, with New quote while the deal is open, since a quote starts from an open deal (QT32, QT4). */
export function DealQuotes({ record }: { record: DealDetail }) {
  const quotes = useQuotes({ deal_id: record.id });
  const open = isOpen(record.stage);
  return (
    <SidePanel
      title="Quotes"
      action={
        open && (
          <Link to={`/quotes/new?deal=${record.id}`} className="btn btn-secondary h-8">
            New quote
          </Link>
        )
      }
    >
      <QuoteList quotes={quotes} />
      {!open && (
        <p className="mt-1 text-[13px] leading-[18px] text-muted">Quotes can be added while the deal is open.</p>
      )}
    </SidePanel>
  );
}

/** The quotes on an organization's deals, each with its deal's name. A quote starts from a deal, so there's no New quote (QT33). */
export function OrganizationQuotes({ record }: { record: OrganizationDetail }) {
  const quotes = useQuotes({ organization_id: record.id });
  return (
    <SidePanel title="Quotes">
      <QuoteList quotes={quotes} hint={(quote) => quote.deal.name} />
    </SidePanel>
  );
}
