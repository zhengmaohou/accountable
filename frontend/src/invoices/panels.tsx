import type { ReactNode } from "react";
import { Link } from "react-router";

import { LoadFailed } from "../components/LoadFailed";
import { SidePanel, type RecordPanel } from "../components/RecordLayout";
import type { DealDetail, OrganizationDetail } from "../crm/queries";
import { price } from "../lib/money";
import { useInvoices, type InvoiceRow } from "./queries";
import { StatusChip } from "./StatusChip";

const SHOWN = 10;

/** One invoice in a panel: its number or Draft, its status chip, its total, and its balance if anything is owed. */
function Row({ invoice }: { invoice: InvoiceRow }) {
  return (
    <li className="flex items-center justify-between gap-3 py-1.5">
      <div className="flex min-w-0 items-center gap-2">
        <Link to={`/invoices/${invoice.id}`} className="link num truncate text-[13px] font-medium">
          {invoice.number ?? "Draft"}
        </Link>
        <StatusChip status={invoice.status} />
      </div>
      <div className="flex-none text-right">
        <div className="num">{price(invoice.total_cents)}</div>
        {(invoice.balance_cents ?? 0) > 0 && (
          <div className="text-[13px] leading-[18px] text-muted">
            <span className="num">{price(invoice.balance_cents!)}</span> owed
          </div>
        )}
      </div>
    </li>
  );
}

type PanelProps = {
  invoices: ReturnType<typeof useInvoices>;
  /** What sits beside the panel's name, such as New invoice. */
  action?: ReactNode;
  /** What goes above the list, given the invoices. */
  above?: (rows: InvoiceRow[]) => ReactNode;
  /** What goes below it. */
  below?: (rows: InvoiceRow[]) => ReactNode;
  /** Whether it says so when there are none. A deal that isn't won says why it has none instead (IN27). */
  saysNone?: boolean;
};

/** A short linked list of invoices, newest first, read from the invoices' own route. */
function InvoicesPanel({ invoices, action, above, below, saysNone = true }: PanelProps) {
  const rows = invoices.data;
  return (
    <SidePanel title="Invoices" action={action}>
      <LoadFailed error={invoices.error} onRetry={() => invoices.refetch()} keeping={rows !== undefined} />
      {rows && (
        <>
          {above?.(rows)}
          {rows.length === 0 ? (
            saysNone && <p className="py-1 text-muted">No invoices yet.</p>
          ) : (
            <ul>
              {rows.slice(0, SHOWN).map((invoice) => (
                <Row key={invoice.id} invoice={invoice} />
              ))}
            </ul>
          )}
          {below?.(rows)}
        </>
      )}
    </SidePanel>
  );
}

/** A deal's invoices. On a won deal the panel has New invoice, which starts one with the deal chosen (IN27). */
function DealInvoices({ record }: { record: DealDetail }) {
  const invoices = useInvoices({ deal_id: record.id });
  const won = record.stage === "won";
  return (
    <InvoicesPanel
      invoices={invoices}
      action={
        won && (
          <Link to={`/invoices/new?deal_id=${record.id}`} className="btn btn-secondary">
            New invoice
          </Link>
        )
      }
      saysNone={won}
      below={() => !won && <p className="py-1 text-muted">Invoices can be created once this deal is won.</p>}
    />
  );
}

/**
 * The invoices of an organization's deals, with what it owes in all at the top (IN28). It has no
 * New invoice, because an invoice starts from a deal. Past the 10 newest, the rest are in the
 * Invoices table, searched for the organization's name.
 */
function OrganizationInvoices({ record }: { record: OrganizationDetail }) {
  const invoices = useInvoices({ organization_id: record.id });
  return (
    <InvoicesPanel
      invoices={invoices}
      above={(rows) =>
        rows.length > 0 && (
          <p className="pb-1 font-medium" data-testid="owed-in-all">
            <span className="num">{price(rows.reduce((owed, invoice) => owed + (invoice.balance_cents ?? 0), 0))}</span>{" "}
            owed
          </p>
        )
      }
      below={(rows) =>
        rows.length > SHOWN && (
          <Link to={`/invoices?${new URLSearchParams({ q: record.name })}`} className="link mt-1 inline-block">
            See all {rows.length} invoices
          </Link>
        )
      }
    />
  );
}

// What invoices adds to the CRM's pages. App.tsx hands these to the pages, so the CRM never names this area (R7).
export const dealInvoices: RecordPanel<DealDetail> = { name: "Invoices", Panel: DealInvoices };
export const organizationInvoices: RecordPanel<OrganizationDetail> = { name: "Invoices", Panel: OrganizationInvoices };
