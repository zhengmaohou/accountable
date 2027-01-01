import { Download, Trash2 } from "lucide-react";
import { useRef, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router";

import { useCompanySettings, useLogo } from "../../company/settings";
import { ConfirmDelete } from "../../components/ConfirmDelete";
import { LoadFailed } from "../../components/LoadFailed";
import { MissingRecord } from "../../components/MissingRecord";
import { PageHeader } from "../../components/PageHeader";
import { AddedAndChanged, Detail, NONE, SidePanel } from "../../components/RecordLayout";
import { ApiError } from "../../lib/api";
import { formatDate } from "../../lib/dates";
import { price } from "../../lib/money";
import { useNotify } from "../../lib/notify";
import { recordId } from "../../lib/validate";
import { InvoiceForm } from "../InvoiceForm";
import { Paper } from "../Paper";
import { METHOD_NAMES, PaymentDialog } from "../PaymentDialog";
import {
  downloadPdf,
  useDeletePayment,
  useInvoice,
  useInvoicePaper,
  useStep,
  type InvoiceDetail,
  type Payment,
} from "../queries";
import { StatusChip } from "../StatusChip";

function Missing() {
  return <MissingRecord word="invoice" to="/invoices" section="Invoices" />;
}

/** An invoice's page at /invoices/12, or a new one at /invoices/new, which has nothing saved yet (IN5). */
export function Invoice() {
  const { id: inAddress } = useParams();
  if (inAddress === undefined) return <NewInvoice />;
  const id = recordId(inAddress);
  return id === null ? <Missing /> : <SavedInvoice id={id} />;
}

/** From a won deal's page, the deal is already chosen (IN6). */
function NewInvoice() {
  const [params] = useSearchParams();
  return <InvoiceForm dealId={recordId(params.get("deal_id") ?? undefined) ?? undefined} />;
}

/** A draft shows its form. An issued, paid or void invoice has no form at all (IN14). */
function SavedInvoice({ id }: { id: number }) {
  const invoice = useInvoice(id);
  if (invoice.error instanceof ApiError && invoice.error.kind === "missing") return <Missing />;
  if (!invoice.data) return <LoadFailed onPage error={invoice.error} onRetry={() => invoice.refetch()} />;
  if (invoice.data.status === "draft") {
    // Issue reads the draft once more first, so it never issues what a teammate saved meanwhile unseen (IN12).
    const readAgain = async () => {
      const read = await invoice.refetch();
      if (read.error) throw read.error;
      return read.data;
    };
    return (
      <>
        <LoadFailed onPage keeping error={invoice.error} onRetry={() => invoice.refetch()} />
        <InvoiceForm key={id} invoice={invoice.data} readAgain={readAgain} />
      </>
    );
  }
  return (
    <>
      <IssuedInvoice invoice={invoice.data} />
      <LoadFailed onPage keeping error={invoice.error} onRetry={() => invoice.refetch()} />
    </>
  );
}

function message(error: unknown) {
  return error instanceof Error ? error.message : "Something went wrong.";
}

type Asking = { what: "void" } | { what: "pay" } | { what: "delete"; payment: Payment } | null;

/**
 * An issued, paid or void invoice: its paper is the main thing on the page, with its balance, its
 * payments and its details beside it. Payments and voiding are all that can still happen to it (IN14).
 */
function IssuedInvoice({ invoice }: { invoice: InvoiceDetail }) {
  const [asking, setAsking] = useState<Asking>(null);
  const notify = useNotify();
  const downloading = useRef(false);
  const owes = (invoice.balance_cents ?? 0) > 0;
  const close = () => setAsking(null);

  async function download() {
    if (downloading.current) return;
    downloading.current = true;
    try {
      await downloadPdf(invoice);
    } catch (error) {
      notify.error(message(error));
    } finally {
      downloading.current = false;
    }
  }

  return (
    <>
      <PageHeader title={invoice.number ?? ""} number={invoice.number ?? ""}>
        <StatusChip status={invoice.status} />
        <div className="ml-auto flex flex-none gap-2">
          <button type="button" className="btn btn-primary" onClick={download}>
            <Download size={15} aria-hidden="true" />
            Download PDF
          </button>
          {/* Offered with no payments, whether it shows as Issued or Overdue (IN15). */}
          {owes && invoice.paid_cents === 0 && (
            <button type="button" className="btn btn-secondary bg-panel" onClick={() => setAsking({ what: "void" })}>
              Void invoice
            </button>
          )}
        </div>
      </PageHeader>
      <div className="grid grid-cols-[minmax(0,1fr)_396px] items-start gap-3 px-5 pb-4">
        <ThePaper invoice={invoice} />
        <div className="flex min-w-0 flex-col gap-3">
          <Balance invoice={invoice} />
          <Payments
            invoice={invoice}
            onRecord={owes ? () => setAsking({ what: "pay" }) : undefined}
            onDelete={(payment) => setAsking({ what: "delete", payment })}
          />
          <SidePanel title="Details">
            <dl>
              <Detail label="Deal">
                <Link to={`/deals/${invoice.deal.id}`} className="link">
                  {invoice.deal.name}
                </Link>
              </Detail>
              <Detail label="Organization">
                {invoice.organization ? (
                  <Link to={`/organizations/${invoice.organization.id}`} className="link">
                    {invoice.organization.name}
                  </Link>
                ) : (
                  NONE
                )}
              </Detail>
            </dl>
            <AddedAndChanged record={invoice} />
          </SidePanel>
        </div>
      </div>
      {asking?.what === "pay" && <PaymentDialog invoice={invoice} onClose={close} />}
      {asking?.what === "void" && <VoidInvoice invoice={invoice} onClose={close} />}
      {asking?.what === "delete" && <DeletePayment invoice={invoice} payment={asking.payment} onClose={close} />}
    </>
  );
}

/** The paper as the customer sees it, on the page background, in the look the settings have now (IN13, IN20). */
function ThePaper({ invoice }: { invoice: InvoiceDetail }) {
  const paper = useInvoicePaper(invoice.id);
  const settings = useCompanySettings();
  const logo = useLogo(settings.data?.logo);
  return (
    <section aria-label="Invoice" className="min-w-0">
      {paper.data ? (
        <Paper pages={paper.data.pages} logo={logo} label={`Invoice ${invoice.number}`} />
      ) : (
        <LoadFailed error={paper.error} onRetry={() => paper.refetch()} />
      )}
    </section>
  );
}

/** How much is paid and what's still owed, with a bar of how much is paid (IN17). */
function Balance({ invoice }: { invoice: InvoiceDetail }) {
  if (invoice.balance_cents === null) {
    return (
      <SidePanel title="Balance">
        <p>Void. It owes nothing.</p>
      </SidePanel>
    );
  }
  const paid = Math.floor((invoice.paid_cents * 100) / invoice.total_cents);
  return (
    <SidePanel title="Balance">
      <p className="text-[24px] leading-[30px] font-medium tracking-[-0.02em]">
        {invoice.balance_cents === 0 ? (
          "Paid in full"
        ) : (
          <>
            <span className="num">{price(invoice.balance_cents)}</span> still owed
          </>
        )}
      </p>
      <div
        role="progressbar"
        aria-label="Paid"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={paid}
        className="mt-2 h-2 overflow-hidden rounded-full bg-page"
      >
        <div className="h-full rounded-full bg-sea-green" style={{ width: `${paid}%` }} />
      </div>
      <p className="mt-2">
        <span className="num">{price(invoice.paid_cents)}</span> paid of{" "}
        <span className="num">{price(invoice.total_cents)}</span>
      </p>
      {invoice.due_on && (
        <p className="text-muted">
          Due <span className="num text-[13px]">{formatDate(invoice.due_on)}</span>
        </p>
      )}
      {invoice.days_overdue !== null && (
        <p className="font-semibold text-raspberry-text">
          {invoice.days_overdue === 1 ? "1 day overdue" : `${invoice.days_overdue} days overdue`}
        </p>
      )}
    </SidePanel>
  );
}

type PaymentsProps = {
  invoice: InvoiceDetail;
  /** Left out when there's nothing left to pay. */
  onRecord?: () => void;
  onDelete: (payment: Payment) => void;
};

/** The payments, newest first, each with who recorded it and a way to delete one entered by mistake (IN17, IN18). */
function Payments({ invoice, onRecord, onDelete }: PaymentsProps) {
  const record = onRecord && (
    <button type="button" className="btn btn-secondary" onClick={onRecord}>
      Record payment
    </button>
  );
  return (
    <SidePanel title="Payments" action={record}>
      {invoice.payments.length === 0 ? (
        <p className="py-1 text-muted">No payments yet.</p>
      ) : (
        <ul>
          {invoice.payments.map((payment) => (
            <li key={payment.id} className="flex items-center gap-3 py-1.5">
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline justify-between gap-3">
                  <span>
                    <span className="num text-[13px]">{formatDate(payment.paid_on)}</span>
                    <span className="ml-2">{METHOD_NAMES[payment.method]}</span>
                  </span>
                  <span className="num font-medium">{price(payment.amount_cents)}</span>
                </div>
                <div className="truncate text-[13px] leading-[18px] text-muted">{recordedBy(payment)}</div>
              </div>
              <button
                type="button"
                className="icon-btn flex-none"
                aria-label={`Delete payment of ${price(payment.amount_cents)}`}
                onClick={() => onDelete(payment)}
              >
                <Trash2 size={16} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </SidePanel>
  );
}

/** Such as "Check 1042, recorded by Dana Whitfield". */
function recordedBy(payment: Payment): string {
  const who = payment.created_by ? `recorded by ${payment.created_by.name}` : "";
  if (!payment.reference) return who.charAt(0).toUpperCase() + who.slice(1);
  return who ? `${payment.reference}, ${who}` : payment.reference;
}

function VoidInvoice({ invoice, onClose }: { invoice: InvoiceDetail; onClose: () => void }) {
  const voiding = useStep(invoice.id, "void");
  const notify = useNotify();

  async function confirm() {
    try {
      await voiding.mutateAsync();
      notify.success("Invoice voided.");
    } catch (error) {
      notify.error(message(error));
    }
    onClose();
  }

  return (
    <ConfirmDelete
      title={`Void ${invoice.number}?`}
      message="It keeps its number and owes nothing. This can't be undone."
      confirmLabel="Void invoice"
      pending={voiding.isPending}
      onConfirm={confirm}
      onClose={onClose}
    />
  );
}

type DeletePaymentProps = { invoice: InvoiceDetail; payment: Payment; onClose: () => void };

function DeletePayment({ invoice, payment, onClose }: DeletePaymentProps) {
  const remove = useDeletePayment(invoice.id);
  const notify = useNotify();
  const after = (invoice.balance_cents ?? 0) + payment.amount_cents;

  async function confirm() {
    try {
      await remove.mutateAsync(payment.id);
      notify.success("Payment deleted.");
    } catch (error) {
      notify.error(message(error));
    }
    onClose();
  }

  return (
    <ConfirmDelete
      title={`Delete this payment of ${price(payment.amount_cents)}?`}
      message={`The balance goes back up to ${price(after)}. This can't be undone.`}
      confirmLabel="Delete payment"
      pending={remove.isPending}
      onConfirm={confirm}
      onClose={onClose}
    />
  );
}
