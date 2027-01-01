/**
 * What a quote's page shows of its invoice (V32, V37). The quotes area never imports this one,
 * so App.tsx hands these to the quote page, which places them on an accepted quote only.
 */
import { useRef } from "react";
import { Link, useNavigate } from "react-router";

import { LoadFailed } from "../components/LoadFailed";
import type { Stage } from "../crm/queries";
import { useNotify } from "../lib/notify";
import { useInvoiceFromQuote, useInvoices } from "./queries";

type Props = { quoteId: number; dealStage: Stage };

/** The list holds the quote's one invoice, or none. All three share the one read. */
function useQuoteInvoice(quoteId: number) {
  const read = useInvoices({ quote_id: quoteId });
  return { ...read, invoice: read.data?.[0] };
}

/** Makes the draft and opens it, once however quickly it's asked for (F10). */
function useCreate(quoteId: number) {
  const fromQuote = useInvoiceFromQuote();
  const navigate = useNavigate();
  const notify = useNotify();
  const creating = useRef(false);
  async function create() {
    if (creating.current) return;
    creating.current = true;
    try {
      const draft = await fromQuote.mutateAsync(quoteId);
      void navigate(`/invoices/${draft.id}`);
      notify.success("Draft invoice created.");
    } catch (error) {
      notify.error(error instanceof Error ? error.message : "Something went wrong.");
    } finally {
      creating.current = false;
    }
  }
  return { create, pending: fromQuote.isPending };
}

/** Create invoice or Open invoice, and neither until the page knows which. */
function InvoiceButton({ quoteId, dealStage }: Props) {
  const { data, invoice, error, refetch } = useQuoteInvoice(quoteId);
  const { create, pending } = useCreate(quoteId);
  return (
    <>
      <LoadFailed inline keeping={data !== undefined} error={error} onRetry={() => refetch()} />
      {invoice && (
        <Link to={`/invoices/${invoice.id}`} className="btn btn-primary">
          Open invoice
        </Link>
      )}
      {data && !invoice && dealStage === "won" && (
        <button type="button" className="btn btn-primary" disabled={pending} onClick={() => void create()}>
          Create invoice
        </button>
      )}
    </>
  );
}

/** "Invoice INV-0042", or "Draft invoice" before it's issued, once the quote has one. */
function InvoiceLink({ quoteId }: Props) {
  const { invoice } = useQuoteInvoice(quoteId);
  if (!invoice) return null;
  return (
    <div>
      <Link to={`/invoices/${invoice.id}`} className="link text-[13px] leading-[18px] text-muted">
        {invoice.number ? (
          <>
            Invoice <span className="num">{invoice.number}</span>
          </>
        ) : (
          "Draft invoice"
        )}
      </Link>
    </div>
  );
}

/** Why there's no button, while the deal isn't won and there's no invoice. */
function WaitingForTheDeal({ quoteId, dealStage }: Props) {
  const { data, invoice } = useQuoteInvoice(quoteId);
  if (!data || invoice || dealStage === "won") return null;
  return <p className="mt-2">An invoice can be created once the deal is won.</p>;
}

export const quoteInvoicing = { Button: InvoiceButton, UnderDeal: InvoiceLink, Details: WaitingForTheDeal };
