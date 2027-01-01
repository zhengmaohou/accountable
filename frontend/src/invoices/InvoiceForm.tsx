import { zodResolver } from "@hookform/resolvers/zod";
import { Trash2, X } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Controller, useFieldArray, useForm, useWatch, type FieldErrors } from "react-hook-form";
import { Link, useLocation, useNavigate } from "react-router";

import { MAX_LINES, taxLabel } from "../company/lines";
import { ProductPicker } from "../company/ProductPicker";
import { useCompanySettings, useLogo } from "../company/settings";
import { Confirm } from "../components/Confirm";
import { ConfirmDelete } from "../components/ConfirmDelete";
import { Field, messageId } from "../components/Field";
import { MoneyInput } from "../components/MoneyInput";
import { PageHeader } from "../components/PageHeader";
import { RecordPicker } from "../components/RecordPicker";
import { useDeals } from "../crm/queries";
import { money, price } from "../lib/money";
import { useNotify } from "../lib/notify";
import { showSaveError } from "../lib/saveErrors";
import { useRecheckLines } from "../lib/useRecheck";
import { useProducts, type Product } from "../products/queries";
import {
  billToFor,
  draftSchema,
  draftSums,
  fromInvoice,
  lineFor,
  linesProblem,
  toDraft,
  toTyped,
  type DraftForm,
} from "./draft";
import { CouldntLoad, Paper } from "./Paper";
import { previewTypedDraft, useDeleteDraft, useSaveDraft, useStep, type InvoiceDetail } from "./queries";
import { StatusChip } from "./StatusChip";
import { usePreview } from "./usePreview";

const ISSUE_WORDS =
  "It gets the next invoice number and can't be changed after. To fix a mistake later, void it and create another.";
const NO_WON_DEALS = "No won deals yet. An invoice is for a won deal.";
const CHANGED_MEANWHILE = "This draft has changed since you opened it. Check it, then issue it.";
const FORM_ID = "invoice-form";

type Props = {
  /** The saved draft, or nothing for a new invoice, which has nothing saved yet (IN6). */
  invoice?: InvoiceDetail;
  /** The deal a new invoice was started from, already chosen. */
  dealId?: number;
  /** Reads the saved draft again and gives it back, or throws if it can't be read. */
  readAgain?: () => Promise<InvoiceDetail | undefined>;
};

/** What a new draft's first save hands to the draft's own address, where the page opens again. */
type Carried = { issue?: boolean; typed?: DraftForm } | null;

/**
 * A draft's page: its form on the left, and beside it the paper as it would be if issued today,
 * following what's typed (IN6 to IN12, IN20). Save draft saves it, Issue invoice saves it and then
 * asks, and Enter in a one-line box saves and never issues.
 */
export function InvoiceForm({ invoice, dealId, readAgain }: Props) {
  const navigate = useNavigate();
  const location = useLocation();
  const carried = location.state as Carried;
  const notify = useNotify();
  const save = useSaveDraft(invoice?.id);
  const form = useForm<DraftForm>({
    resolver: zodResolver(draftSchema),
    defaultValues: invoice ? fromInvoice(invoice) : { deal_id: null, bill_to: "", lines: [] },
  });
  const typed = useWatch({ control: form.control }) as DraftForm;
  // Read as the page draws, which is what keeps it up to date for Issue to ask about.
  const { isDirty } = form.formState;
  const { reset, setValue } = form;
  // A save in the page takes a moment to disable the button, which a quick second press can beat.
  const saving = useRef(false);
  // A new draft is saved before it's issued, which moves it to its own address. That address asks.
  const [asking, setAsking] = useState<"issue" | "delete" | null>(carried?.issue ? "issue" : null);

  // While a save is on its way the form is left alone: its reply is handled below, once what was typed meanwhile is known.
  const [sending, setSending] = useState(false);

  // A teammate's newer save fills the form only if nothing has been typed since it was filled, as the settings' form does.
  useEffect(() => {
    if (invoice && !isDirty && !sending) reset(fromInvoice(invoice));
  }, [invoice, isDirty, sending, reset]);

  // What the address carried is used once, then dropped, so a refresh of the page doesn't ask or fill again.
  useEffect(() => {
    if (!carried) return;
    // What was typed goes in as typed and not yet saved. The form's own reset fills a list's rows with it.
    if (carried.typed) reset(carried.typed, { keepDefaultValues: true });
    void navigate(location.pathname + location.search, { replace: true, state: null });
  }, [carried, location.pathname, location.search, navigate, reset]);

  /**
   * Saves what's typed. Returns the draft's id, with whatever was typed while the save was on its way,
   * which stays in the form still to be saved (B8). Returns null if it couldn't be saved, and the page
   * keeps what was typed.
   */
  async function saveDraft(values: DraftForm): Promise<{ id: number; typed: DraftForm | null } | null> {
    // A copy all the way down: the form changes its lines in place, so its own values would always match themselves.
    const sent = structuredClone(form.getValues());
    setSending(true);
    try {
      const saved = await save.mutateAsync(toDraft(values));
      const now = structuredClone(form.getValues());
      const typed = sameValues(sent, now) ? null : now;
      if (typed) {
        // Everything on screen stays as it is, rows and all, and only what counts as saved moves on:
        // filling the form again would lose the typing. Putting Bill to back as it is makes the form
        // work out afresh whether it differs from what was saved, a change typed back again included.
        reset(fromInvoice(saved), { keepValues: true });
        setValue("bill_to", now.bill_to, { shouldDirty: true });
      } else {
        reset(fromInvoice(saved));
      }
      return { id: saved.id, typed };
    } catch (error) {
      showSaveError(error, { setError: form.setError, getValues: form.getValues, notify });
      return null;
    } finally {
      setSending(false);
    }
  }

  /** Whether the saved draft is still the one showing. If a teammate has saved it since, the form shows theirs and says so. */
  async function stillAsShown(shown: InvoiceDetail): Promise<boolean> {
    try {
      const latest = await readAgain?.();
      if (!latest || latest.updated_at === shown.updated_at) return true;
      notify.error(CHANGED_MEANWHILE);
    } catch (error) {
      notify.error(error instanceof Error ? error.message : "Something went wrong.");
    }
    return false;
  }

  async function once(event: FormEvent | undefined, run: (values: DraftForm) => Promise<void>) {
    event?.preventDefault();
    if (saving.current) return;
    saving.current = true;
    try {
      await form.handleSubmit(run)();
    } finally {
      saving.current = false;
    }
  }

  const onSave = (event?: FormEvent) =>
    once(event, async (values) => {
      const saved = await saveDraft(values);
      if (!saved) return;
      notify.success("Draft saved.");
      if (!invoice) void navigate(`/invoices/${saved.id}`, { replace: true, state: toCarry(saved.typed, false) });
    });

  // Issue saves first if anything has changed, and stops there if the save fails. With nothing typed it
  // reads the draft again instead, because what gets issued is what the backend holds (IN12).
  const onIssue = () =>
    once(undefined, async (values) => {
      if (invoice && !isDirty) {
        if (await stillAsShown(invoice)) setAsking("issue");
        return;
      }
      const saved = await saveDraft(values);
      if (!saved) return;
      // Typing went on while it saved, so the draft isn't yet what's on screen: it isn't time to ask.
      const ask = saved.typed === null;
      if (!invoice) void navigate(`/invoices/${saved.id}`, { replace: true, state: toCarry(saved.typed, ask) });
      else if (ask) setAsking("issue");
    });

  return (
    <>
      <form id={FORM_ID} noValidate onSubmit={onSave}>
        <PageHeader title="Draft invoice">
          <StatusChip status="draft" />
          <div className="ml-auto flex flex-none gap-2">
            {invoice && (
              <button type="button" className="icon-btn" aria-label="Delete draft" onClick={() => setAsking("delete")}>
                <Trash2 size={16} aria-hidden="true" />
              </button>
            )}
            <button type="submit" className="btn btn-secondary bg-panel" disabled={save.isPending}>
              Save draft
            </button>
            <button type="button" className="btn btn-primary" disabled={save.isPending} onClick={onIssue}>
              Issue invoice
            </button>
          </div>
        </PageHeader>
        <div className="grid grid-cols-[520px_minmax(0,1fr)] items-start gap-3 px-5 pb-4">
          <div className="panel flex min-w-0 flex-col gap-3.5 px-[18px] py-4">
            <DealField form={form} invoice={invoice} dealId={dealId} />
            <BillTo form={form} />
            <Lines form={form} typed={typed} />
          </div>
          <Preview typed={typed} />
        </div>
      </form>
      {invoice && asking === "issue" && <IssueDialog invoice={invoice} onClose={() => setAsking(null)} />}
      {invoice && asking === "delete" && <DeleteDraft invoice={invoice} onClose={() => setAsking(null)} />}
    </>
  );
}

type FormParts = { form: ReturnType<typeof useForm<DraftForm>> };

/** Whether two copies of the form hold the same, line by line. */
function sameValues(one: DraftForm, other: DraftForm): boolean {
  return JSON.stringify(one) === JSON.stringify(other);
}

function toCarry(typed: DraftForm | null, issue: boolean): Carried {
  if (!typed && !issue) return null;
  return { ...(issue ? { issue } : {}), ...(typed ? { typed } : {}) };
}

type WonDeal = { id: number; organization_name: string | null; main_contact_name: string | null };

/**
 * Fills Bill to from the deal chosen, unless something has been typed there already (IN6). What it was
 * last filled with is remembered, so choosing another deal refills it.
 */
function fillBillTo(form: FormParts["form"], filled: { current: string }, deal: WonDeal) {
  const typed = form.getValues("bill_to");
  if (typed.trim() !== "" && typed !== filled.current) return;
  filled.current = billToFor(deal);
  form.setValue("bill_to", filled.current, { shouldDirty: true });
}

/** The deal: a searchable picker of the won deals, each with its organization and value. Once saved, a link (IN3, IN6). */
function DealField({ form, invoice, dealId }: FormParts & Props) {
  const deals = useDeals();
  const won = (deals.data ?? []).filter((deal) => deal.stage === "won");
  const filled = useRef("");

  // From a deal's page the deal is already chosen, once the won deals are read to check it's one of them.
  const startFrom = invoice ? undefined : deals.data?.find((deal) => deal.id === dealId && deal.stage === "won");
  useEffect(() => {
    if (!startFrom || form.getValues("deal_id") !== null) return;
    form.setValue("deal_id", startFrom.id);
    fillBillTo(form, filled, startFrom);
  }, [startFrom, form]);

  if (invoice) {
    return (
      <div className="flex min-w-0 flex-col gap-1">
        <span className="text-[13px] leading-[18px] font-semibold">Deal</span>
        <Link to={`/deals/${invoice.deal.id}`} className="link truncate font-medium">
          {invoice.deal.name}
        </Link>
      </div>
    );
  }
  if (deals.data && won.length === 0) return <p>{NO_WON_DEALS}</p>;

  const error = form.formState.errors.deal_id?.message;
  return (
    <Field label="Deal" htmlFor="invoice-deal" error={error}>
      <Controller
        control={form.control}
        name="deal_id"
        render={({ field }) => (
          <RecordPicker
            id="invoice-deal"
            label="Deal"
            noun="deal"
            value={field.value}
            placeholder="Choose a deal"
            invalid={!!error}
            options={won.map((deal) => ({
              id: deal.id,
              name: deal.name,
              hint: [deal.organization_name, money(deal.value)].filter(Boolean).join(", "),
            }))}
            onChange={(id) => {
              field.onChange(id);
              form.clearErrors("deal_id");
              const deal = won.find((item) => item.id === id);
              if (deal) fillBillTo(form, filled, deal);
            }}
          />
        )}
      />
    </Field>
  );
}

/** Who the invoice is for, as its paper will say it: four lines tall, growing as more are typed. Enter starts a new line. */
function BillTo({ form }: FormParts) {
  const error = form.formState.errors.bill_to?.message;
  return (
    <Field label="Bill to" htmlFor="invoice-bill-to" error={error}>
      <textarea
        id="invoice-bill-to"
        rows={4}
        className="input min-h-[98px] field-sizing-content"
        aria-invalid={!!error}
        aria-describedby={error ? messageId("invoice-bill-to") : undefined}
        {...form.register("bill_to")}
      />
    </Field>
  );
}

/** The message about the lines as a whole, which the form's own checks and the backend's put in different places. */
function linesMessage(errors: FieldErrors<DraftForm>): string | undefined {
  return errors.lines?.root?.message ?? errors.lines?.message;
}

function Lines({ form, typed }: FormParts & { typed: DraftForm }) {
  const products = useProducts();
  const settings = useCompanySettings();
  const lines = useFieldArray({ control: form.control, name: "lines" });
  const sums = draftSums(typed.lines ?? [], settings.data?.tax_rate ?? "0");
  const message = linesMessage(form.formState.errors);
  const recheck = useRecheckLines(form, linesProblem);

  function add(product: Product) {
    lines.append(lineFor(product));
    form.clearErrors("lines");
  }

  return (
    <>
      <div className="flex items-center justify-between gap-3">
        <h2>Lines</h2>
        {lines.fields.length < MAX_LINES && (
          <ProductPicker
            label="Add line"
            products={products.data ?? []}
            onPick={add}
            align="end"
            width="w-[360px]"
            wrapNames
          />
        )}
      </div>
      {message && (
        <p role="alert" className="text-[13px] leading-[18px] text-raspberry-text">
          {message}
        </p>
      )}
      {lines.fields.map((line, at) => (
        <Line
          key={line.id}
          form={form}
          at={at}
          amount={sums.amounts[at] ?? null}
          recheck={recheck}
          onRemove={() => lines.remove(at)}
        />
      ))}
      {settings.data && (
        <section aria-label="Sums" className="num mt-1 flex flex-col gap-1 text-right">
          <Sum label="Subtotal" cents={sums.subtotal_cents} />
          {settings.data.tax_rate !== "0" && <Sum label={taxLabel(settings.data)} cents={sums.tax_cents} />}
          <Sum label="Total" cents={sums.total_cents} strong />
        </section>
      )}
    </>
  );
}

function Sum({ label, cents, strong }: { label: string; cents: number; strong?: boolean }) {
  return (
    <div className={`flex justify-between gap-4 ${strong ? "font-medium" : ""}`}>
      <span className="font-sans">{label}</span>
      <span>{price(cents)}</span>
    </div>
  );
}

type LineProps = FormParts & {
  at: number;
  amount: number | null;
  recheck: () => void;
  onRemove: () => void;
};

/** One line: its description across the top, then its quantity, its unit price, its amount and Remove (IN7). */
function Line({ form, at, amount, recheck, onRemove }: LineProps) {
  const errors = form.formState.errors.lines?.[at];
  const messages = [errors?.description, errors?.quantity, errors?.unit_price_cents, errors?.product_id]
    .map((error) => error?.message)
    .filter(Boolean);
  const description = form.watch(`lines.${at}.description`);
  // The quantity and the price make the subtotal, so either can put right a message about it (IN8).
  const counted = (box: "quantity" | "unit_price_cents") => form.register(`lines.${at}.${box}`, { onChange: recheck });

  return (
    <div role="group" aria-label={`Line ${at + 1}`} className="flex flex-col gap-2 rounded-card bg-page p-3">
      <input
        aria-label="Description"
        className="input bg-panel"
        aria-invalid={!!errors?.description}
        {...form.register(`lines.${at}.description`)}
      />
      <div className="flex items-center gap-2">
        <span className="text-[13px] font-semibold">Qty</span>
        <input
          aria-label="Quantity"
          inputMode="numeric"
          className="input num w-20 bg-panel"
          aria-invalid={!!errors?.quantity}
          {...counted("quantity")}
        />
        <div className="w-36">
          <MoneyInput
            aria-label="Unit price"
            className="bg-panel"
            aria-invalid={!!errors?.unit_price_cents}
            {...counted("unit_price_cents")}
          />
        </div>
        <output aria-label="Amount" className="num ml-auto">
          {amount === null ? "" : price(amount)}
        </output>
        <button
          type="button"
          className="icon-btn flex-none"
          aria-label={`Remove ${description?.trim() || `line ${at + 1}`}`}
          onClick={onRemove}
        >
          <X size={16} aria-hidden="true" />
        </button>
      </div>
      {messages.map((message) => (
        <p key={message} role="alert" className="text-[13px] leading-[18px] text-raspberry-text">
          {message}
        </p>
      ))}
    </div>
  );
}

/** The paper as it would be if issued today, on the page background, following what's typed (IN20). */
function Preview({ typed }: { typed: DraftForm }) {
  const settings = useCompanySettings();
  const logo = useLogo(settings.data?.logo);
  const { paper, failed, retry } = usePreview("draft", toTyped(typed), previewTypedDraft);
  return (
    <section aria-label="Preview" className="min-w-0">
      {failed && !paper && <CouldntLoad onRetry={retry} />}
      {paper && <Paper pages={paper.pages} logo={logo} label="Draft invoice" />}
    </section>
  );
}

function IssueDialog({ invoice, onClose }: { invoice: InvoiceDetail; onClose: () => void }) {
  const issue = useStep(invoice.id, "issue");
  const notify = useNotify();

  async function confirm() {
    try {
      const issued = await issue.mutateAsync();
      notify.success(`Invoice ${issued.number} issued.`);
    } catch (error) {
      notify.error(error instanceof Error ? error.message : "Something went wrong.");
    }
    onClose();
  }

  return (
    <Confirm
      title="Issue this invoice?"
      message={ISSUE_WORDS}
      confirmLabel="Issue invoice"
      pending={issue.isPending}
      onConfirm={confirm}
      onClose={onClose}
    />
  );
}

function DeleteDraft({ invoice, onClose }: { invoice: InvoiceDetail; onClose: () => void }) {
  const remove = useDeleteDraft(invoice.id);
  const navigate = useNavigate();
  const notify = useNotify();

  async function confirm() {
    try {
      await remove.mutateAsync();
      notify.success("Draft deleted.");
      navigate("/invoices");
    } catch (error) {
      notify.error(error instanceof Error ? error.message : "Something went wrong.");
      onClose();
    }
  }

  return (
    <ConfirmDelete
      title={`Delete this draft invoice for ${invoice.deal.name}?`}
      message="This can't be undone."
      confirmLabel="Delete draft"
      pending={remove.isPending}
      onConfirm={confirm}
      onClose={onClose}
    />
  );
}
