import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { FormProvider, useFormContext, useWatch, type Path, type UseFormReturn } from "react-hook-form";
import { Link, useLocation, useNavigate, useParams, useSearchParams } from "react-router";

import { Confirm } from "../../components/Confirm";
import { LoadFailed } from "../../components/LoadFailed";
import { MissingRecord } from "../../components/MissingRecord";
import { PageHeader } from "../../components/PageHeader";
import { AddedAndChanged, Detail, SidePanel } from "../../components/RecordLayout";
import { ApiError } from "../../lib/api";
import { formatDate } from "../../lib/dates";
import { money } from "../../lib/money";
import { useNotify } from "../../lib/notify";
import { useToday } from "../../lib/useToday";
import { recordId } from "../../lib/validate";
import { QuoteDocument } from "../QuoteDocument";
import {
  QuoteForm,
  isPlainDate,
  refill,
  showQuoteSaveError,
  toForm,
  toRequest,
  typedLine,
  useQuoteForm,
  type QuoteValues,
} from "../QuoteForm";
import {
  downloadPdf,
  useAcceptQuote,
  useAddQuote,
  useNewQuote,
  useQuote,
  useQuoteAction,
  useSaveQuote,
  type AcceptResult,
  type QuoteDocument as QuoteAsShown,
  type QuoteToSave,
  type SavedQuote,
} from "../queries";
import { StatusChip, canBeAccepted, shownStatus, whyNotAccepted } from "../status";

const FORM_ID = "quote-form";
const CLOSED_TO_NEW_QUOTES = "This deal is closed, so it can't take a new quote.";

/** A deal's value from a quote's: whole dollars, with halves rounding up, as the backend works it out (QT18). */
export function dealValue(subtotalCents: number): number {
  const scaled = subtotalCents + 50;
  return (scaled - (scaled % 100)) / 100;
}

/** What accepting changed, as a drop on Won says it (P8, QT18). */
function acceptedMessage({ deal_name, deal_value, close_date, new_customer }: AcceptResult["changes"]): string {
  const parts = [`Quote accepted. ${deal_name} is now Won at ${money(deal_value)}.`];
  if (close_date) parts.push("Close date set to today.");
  if (new_customer) parts.push(`${new_customer} is now a customer.`);
  return parts.join(" ");
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : "Something went wrong.";
}

/** A button only disables once the page redraws, which a quick second press can beat, so one thing runs at a time (F10). */
function useOneAtATime() {
  const busy = useRef(false);
  return async (work: () => Promise<void>) => {
    if (busy.current) return;
    busy.current = true;
    try {
      await work();
    } finally {
      busy.current = false;
    }
  };
}

/** A saved quote's page: its form beside the preview while it's a draft, and the preview alone after (QT24). */
export function Quote() {
  const id = recordId(useParams().id);
  if (id === null) return <MissingRecord word="quote" to="/quotes" section="Quotes" />;
  return <SavedQuotePage key={id} id={id} />;
}

/**
 * What was typed while a save was on its way, which the save's reply doesn't have, and the
 * box that had focus (QT15).
 */
type TypedMeanwhile = { typed: QuoteValues; focused: string | null };

/** What a new draft's first save hands to the saved quote's page, which it opens. */
type HandedOn = { typedMeanwhile?: TypedMeanwhile } | null;

/**
 * What came with the page from a new draft's first save, taken once. It travels in the page's
 * place in the browser's history, and is dropped from there as soon as it's taken, so that
 * reloading the page, or coming back to it, shows the quote as saved: leaving a page drops
 * what wasn't saved (QT15).
 */
function useTypedMeanwhile(): TypedMeanwhile | null {
  const location = useLocation();
  const navigate = useNavigate();
  const handedOn = (location.state as HandedOn)?.typedMeanwhile;
  const [taken] = useState(handedOn ?? null);

  useEffect(() => {
    if (handedOn) navigate(location, { replace: true, state: null });
  }, [handedOn, location, navigate]);

  return taken;
}

function SavedQuotePage({ id }: { id: number }) {
  const quote = useQuote(id);
  const [typed, setTyped] = useState(false);
  const typedMeanwhile = useTypedMeanwhile();

  if (quote.error instanceof ApiError && quote.error.kind === "missing") {
    return <MissingRecord word="quote" to="/quotes" section="Quotes" />;
  }
  if (!quote.data) return <LoadFailed onPage error={quote.error} onRetry={() => quote.refetch()} />;
  const stale = <LoadFailed onPage keeping error={quote.error} onRetry={() => quote.refetch()} />;
  // If a teammate sends the draft while it's being edited, what was typed stays on screen (QT17).
  return quote.data.status === "draft" || typed ? (
    <SavedDraft quote={quote.data} stale={stale} onTyped={setTyped} typedMeanwhile={typedMeanwhile} />
  ) : (
    <Settled quote={quote.data} stale={stale} />
  );
}

/** A new draft's page, for the deal in the address. Nothing is saved until Save quote (QT5). */
export function NewQuote() {
  const [params] = useSearchParams();
  const dealId = recordId(params.get("deal") ?? undefined);
  if (dealId === null) return <MissingRecord word="deal" to="/quotes" section="Quotes" />;
  return <NewQuotePage key={dealId} dealId={dealId} />;
}

function NewQuotePage({ dealId }: { dealId: number }) {
  const start = useNewQuote(dealId);
  if (start.error instanceof ApiError && start.error.kind === "missing") {
    return <MissingRecord word="deal" to="/quotes" section="Quotes" />;
  }
  if (!start.data) return <LoadFailed onPage error={start.error} onRetry={() => start.refetch()} />;
  if (!start.data.deal.open) {
    return (
      <>
        <PageHeader title="New quote" />
        <p className="px-6">
          {CLOSED_TO_NEW_QUOTES}{" "}
          <Link to={`/deals/${dealId}`} className="link">
            {start.data.deal.name}
          </Link>
        </p>
      </>
    );
  }
  return <NewDraft quote={start.data} />;
}

type HeaderProps = {
  title: string;
  /** A quote's number is in JetBrains Mono, as numbers are. */
  isNumber?: boolean;
  chip?: ReactNode;
  deal: QuoteAsShown["deal"];
  /** Why a sent quote has no Accept (QT19). */
  note?: string | null;
  children: ReactNode;
};

function Header({ title, isNumber, chip, deal, note, children }: HeaderProps) {
  return (
    <div className="flex-none px-6 pt-3 pb-2.5">
      <title>{`${title} | Accountable`}</title>
      <div className="flex items-center gap-[18px]">
        <h1 className={`min-w-0 truncate ${isNumber ? "num font-medium" : ""}`}>{title}</h1>
        {chip}
        <div className="ml-auto flex flex-none gap-2">{children}</div>
      </div>
      <div className="text-[13px] leading-[18px] text-muted">
        <Link to={`/deals/${deal.id}`} className="link">
          {deal.name}
        </Link>
        {note && <p>{note}</p>}
      </div>
    </div>
  );
}

/**
 * A quote's page is as tall as the window under the top bar, 68px, so the page itself doesn't
 * scroll: its two columns do, each by itself, under the title and buttons. Below 720px tall,
 * the smallest window the app is designed for, the page scrolls too, rather than squeeze them.
 */
function Page({ children }: { children: ReactNode }) {
  return <div className="flex h-[calc(100vh-68px)] min-h-[652px] flex-col">{children}</div>;
}

const SCROLLS_BY_ITSELF =
  "min-h-0 min-w-0 overflow-y-auto [scrollbar-color:var(--color-line)_transparent] [scrollbar-width:thin]";

/**
 * The details and, on a draft, the form, 480px wide, beside the preview. The preview is taller
 * than the window, and a long form is too, so each scrolls by itself and the other stays in view.
 */
function Columns({ side, children }: { side: ReactNode; children: ReactNode }) {
  return (
    <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,480px)_minmax(0,1fr)] grid-rows-[minmax(0,1fr)] gap-3 px-5 pb-4">
      <div className={SCROLLS_BY_ITSELF}>
        <div className="flex flex-col gap-3">{side}</div>
      </div>
      <div className={`rounded-panel ${SCROLLS_BY_ITSELF}`}>{children}</div>
    </div>
  );
}

function Day({ label, day }: { label: string; day: string }) {
  return (
    <Detail label={label}>
      <span className="num text-[13px]">{formatDate(day)}</span>
    </Detail>
  );
}

/** A draft's valid-until date is in its form, so it isn't here too. */
function Details({ quote }: { quote: QuoteAsShown }) {
  return (
    <SidePanel title="Details">
      <dl>
        <Day label="Date" day={quote.quote_date} />
        {quote.status !== "draft" && <Day label="Valid until" day={quote.valid_until} />}
        {quote.sent_on && <Day label="Sent" day={quote.sent_on} />}
        {quote.decided_on && (
          <Day label={quote.status === "accepted" ? "Accepted" : "Declined"} day={quote.decided_on} />
        )}
      </dl>
      {quote.created_at !== null && quote.updated_at !== null && (
        <AddedAndChanged record={{ ...quote, created_at: quote.created_at, updated_at: quote.updated_at }} />
      )}
    </SidePanel>
  );
}

/** The quote as it will be, drawn from the form as it's typed, without asking the backend (QT11). */
function Preview({ quote }: { quote: QuoteAsShown }) {
  const { control } = useFormContext<QuoteValues>();
  const typed = useWatch({ control });
  const validUntil = typed.valid_until !== undefined && isPlainDate(typed.valid_until) ? typed.valid_until : null;
  const lines = (typed.lines ?? []).map((line) => ({
    name: line.name ?? "",
    description: line.description?.trim() || null,
    ...typedLine({ quantity: line.quantity ?? "", unit_price_cents: line.unit_price_cents ?? "" }),
  }));
  // An empty date box leaves the date as it was, rather than a blank on the sheet.
  return <QuoteDocument quote={{ ...quote, valid_until: validUntil ?? quote.valid_until }} lines={lines} />;
}

type Form = UseFormReturn<QuoteValues>;

/** Puts what was typed over what the form was filled with, still to be saved. */
function typeOver(form: Form, typed: QuoteValues) {
  form.setValue("valid_until", typed.valid_until, { shouldDirty: true });
  form.setValue("lines", typed.lines, { shouldDirty: true });
}

/**
 * After a save, the form is filled from the reply. Anything typed while the save was on its
 * way stays, still to be saved, and a line the save added takes its new id, so it isn't added
 * again. Answers with what stayed, or null if nothing was typed meanwhile.
 */
function keepWhatWasTypedSince(form: Form, sent: QuoteValues, saved: SavedQuote): TypedMeanwhile | null {
  const typed = form.getValues();
  // Filling the form redraws its lines, so the box in focus is noted first.
  const focused = document.activeElement?.getAttribute("name") ?? null;
  refill(form, toForm(saved));
  if (JSON.stringify(typed) === JSON.stringify(sent)) return null;
  const lines = typed.lines.map((line, place) => {
    const wasSent = sent.lines[place];
    const justAdded = line.line_id === null && wasSent?.line_id === null && wasSent.product_id === line.product_id;
    return justAdded && saved.lines[place] ? { ...line, line_id: saved.lines[place].id } : line;
  });
  const stayed = { valid_until: typed.valid_until, lines };
  typeOver(form, stayed);
  return { typed: structuredClone(stayed), focused };
}

/** A save's reply, with anything typed while it was on its way. */
type Saved = { quote: SavedQuote; typedMeanwhile: TypedMeanwhile | null };

/**
 * A draft's form, and its save, which answers with the quote as saved, or null if a check or
 * the backend refused it. A form opened by a new draft's first save starts with what was typed
 * during that save, in the box that had focus.
 */
function useDraft(
  quote: QuoteAsShown,
  save: (quote: QuoteToSave) => Promise<SavedQuote>,
  typedMeanwhile: TypedMeanwhile | null = null,
) {
  const form = useQuoteForm(quote);
  const notify = useNotify();
  const toTakeUp = useRef(typedMeanwhile);

  useEffect(() => {
    const handedOn = toTakeUp.current;
    if (!handedOn) return;
    toTakeUp.current = null;
    typeOver(form, handedOn.typed);
    const { focused } = handedOn;
    if (focused) setTimeout(() => form.setFocus(focused as Path<QuoteValues>));
  }, [form]);

  async function saveForm(): Promise<Saved | null> {
    let saved = null as Saved | null;
    await form.handleSubmit(async (values) => {
      // A copy, because the form's own values change under it as more is typed.
      const sent = structuredClone(form.getValues());
      try {
        const quote = await save(toRequest(values));
        saved = { quote, typedMeanwhile: keepWhatWasTypedSince(form, sent, quote) };
      } catch (error) {
        showQuoteSaveError(error, form, notify, sent);
      }
    })();
    return saved;
  }

  return { form, notify, saveForm };
}

type DraftBodyProps = { quote: QuoteAsShown; form: Form; onSave: () => void };

function DraftBody({ quote, form, onSave }: DraftBodyProps) {
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    onSave();
  }
  return (
    <FormProvider {...form}>
      <Columns
        side={
          <>
            <Details quote={quote} />
            {/* Enter in a one-line box saves, and in a description it starts a new line. */}
            <form id={FORM_ID} aria-label="Quote" noValidate onSubmit={submit} className="panel px-[18px] py-4">
              <QuoteForm />
            </form>
          </>
        }
      >
        <Preview quote={quote} />
      </Columns>
    </FormProvider>
  );
}

/** Copy to new draft: makes the copy at once and opens it (QT21). */
function useCopy(quote: SavedQuote) {
  const copy = useQuoteAction(quote.id, "copy");
  const client = useQueryClient();
  const navigate = useNavigate();
  const notify = useNotify();

  async function copyIt() {
    try {
      const made = await copy.mutateAsync();
      client.setQueryData(["quotes", made.id], made);
      navigate(`/quotes/${made.id}`);
      notify.success(`Copied to ${made.number}.`);
    } catch (error) {
      notify.error(messageOf(error));
    }
  }

  return { copyIt, pending: copy.isPending };
}

function OtherButton({ onClick, disabled, children }: { onClick: () => void; disabled?: boolean; children: string }) {
  return (
    <button type="button" className="btn btn-secondary bg-panel" disabled={disabled} onClick={onClick}>
      {children}
    </button>
  );
}

type SavedDraftProps = {
  quote: SavedQuote;
  stale: ReactNode;
  onTyped: (typed: boolean) => void;
  /** What was typed during the first save, if that is what opened this page. */
  typedMeanwhile: TypedMeanwhile | null;
};

function SavedDraft({ quote, stale, onTyped, typedMeanwhile }: SavedDraftProps) {
  const today = useToday();
  const save = useSaveQuote(quote.id);
  const send = useQuoteAction(quote.id, "send");
  const { form, notify, saveForm } = useDraft(quote, save.mutateAsync, typedMeanwhile);
  const { copyIt, pending: copying } = useCopy(quote);
  const oneAtATime = useOneAtATime();
  const [asking, setAsking] = useState(false);
  const { isDirty } = form.formState;

  useEffect(() => onTyped(isDirty), [isDirty, onTyped]);

  const saveAndSay = () =>
    oneAtATime(async () => {
      if (await saveForm()) notify.success("Quote saved.");
    });

  /** The quote as saved, with anything typed saved first, or null if that couldn't be (QT16, QT26). */
  const savedFirst = async () => (isDirty ? ((await saveForm())?.quote ?? null) : quote);

  const askToSend = () =>
    oneAtATime(async () => {
      if (await form.trigger()) setAsking(true);
    });

  async function sendIt() {
    try {
      if (!(await savedFirst())) return;
      await send.mutateAsync();
      notify.success("Quote sent.");
    } catch (error) {
      // What the save before it sent has its own messages. This is the send's, which names no line.
      showQuoteSaveError(error, form, notify, form.getValues());
    } finally {
      setAsking(false);
    }
  }

  const download = () =>
    oneAtATime(async () => {
      try {
        const saved = await savedFirst();
        if (saved) await downloadPdf(saved);
      } catch (error) {
        notify.error(messageOf(error));
      }
    });

  return (
    <Page>
      <Header title={quote.number} isNumber chip={<StatusChip status={shownStatus(quote, today)} />} deal={quote.deal}>
        <button type="submit" form={FORM_ID} className="btn btn-primary" disabled={save.isPending}>
          Save quote
        </button>
        <OtherButton onClick={askToSend} disabled={send.isPending}>
          Mark as sent
        </OtherButton>
        {quote.deal.open && (
          <OtherButton onClick={() => void oneAtATime(copyIt)} disabled={copying}>
            Copy to new draft
          </OtherButton>
        )}
        <OtherButton onClick={download}>Download PDF</OtherButton>
      </Header>
      {stale}
      <DraftBody quote={quote} form={form} onSave={saveAndSay} />
      {asking && (
        <Confirm
          title={`Mark ${quote.number} as sent?`}
          message="It can't be changed after this. To change it later, copy it to a new draft."
          confirmLabel="Mark as sent"
          pending={save.isPending || send.isPending}
          onConfirm={sendIt}
          onClose={() => setAsking(false)}
        />
      )}
    </Page>
  );
}

function NewDraft({ quote }: { quote: QuoteAsShown }) {
  const add = useAddQuote(quote.deal.id);
  const { form, notify, saveForm } = useDraft(quote, add.mutateAsync);
  const client = useQueryClient();
  const navigate = useNavigate();
  const oneAtATime = useOneAtATime();

  /**
   * The first save is what creates the quote, and takes its number (QT5). The quote's own page
   * opens in this one's place, and anything typed while the save was on its way goes with it,
   * because that page's form is a new one, filled from the reply (QT15).
   */
  const create = () =>
    oneAtATime(async () => {
      const saved = await saveForm();
      if (!saved) return;
      const { quote: made, typedMeanwhile } = saved;
      client.setQueryData(["quotes", made.id], made);
      const handedOn: HandedOn = typedMeanwhile && { typedMeanwhile };
      navigate(`/quotes/${made.id}`, { replace: true, state: handedOn });
      notify.success("Quote saved.");
    });

  return (
    <Page>
      <Header title="New quote" deal={quote.deal}>
        <button type="submit" form={FORM_ID} className="btn btn-primary" disabled={add.isPending}>
          Save quote
        </button>
      </Header>
      <DraftBody quote={quote} form={form} onSave={create} />
    </Page>
  );
}

/** A sent, accepted or declined quote: the quote alone, with no form, because only a draft can be changed (QT17). */
function Settled({ quote, stale }: { quote: SavedQuote; stale: ReactNode }) {
  const today = useToday();
  const accept = useAcceptQuote(quote.id);
  const decline = useQuoteAction(quote.id, "decline");
  const { copyIt, pending: copying } = useCopy(quote);
  const notify = useNotify();
  const oneAtATime = useOneAtATime();
  const [asking, setAsking] = useState<"accept" | "decline" | null>(null);
  const close = () => setAsking(null);

  async function acceptIt() {
    try {
      notify.success(acceptedMessage((await accept.mutateAsync()).changes));
    } catch (error) {
      notify.error(messageOf(error));
    } finally {
      close();
    }
  }

  async function declineIt() {
    try {
      await decline.mutateAsync();
      notify.success("Quote declined.");
    } catch (error) {
      notify.error(messageOf(error));
    } finally {
      close();
    }
  }

  const download = () =>
    oneAtATime(async () => {
      try {
        await downloadPdf(quote);
      } catch (error) {
        notify.error(messageOf(error));
      }
    });

  return (
    <Page>
      <Header
        title={quote.number}
        isNumber
        chip={<StatusChip status={shownStatus(quote, today)} />}
        deal={quote.deal}
        note={whyNotAccepted(quote)}
      >
        {canBeAccepted(quote) && (
          <button type="button" className="btn btn-primary" onClick={() => setAsking("accept")}>
            Accept
          </button>
        )}
        {quote.status === "sent" && <OtherButton onClick={() => setAsking("decline")}>Decline</OtherButton>}
        {quote.deal.open && (
          <OtherButton onClick={() => void oneAtATime(copyIt)} disabled={copying}>
            Copy to new draft
          </OtherButton>
        )}
        <OtherButton onClick={download}>Download PDF</OtherButton>
      </Header>
      {stale}
      <Columns side={<Details quote={quote} />}>
        <QuoteDocument quote={quote} lines={quote.lines} />
      </Columns>
      {asking === "accept" && (
        <Confirm
          title={`Accept ${quote.number}?`}
          message={`${quote.deal.name} will move to Won with a value of ${money(dealValue(quote.subtotal_cents))}. This can't be undone.`}
          confirmLabel="Accept quote"
          pending={accept.isPending}
          onConfirm={acceptIt}
          onClose={close}
        />
      )}
      {asking === "decline" && (
        <Confirm
          title={`Decline ${quote.number}?`}
          message="This can't be undone."
          confirmLabel="Decline quote"
          pending={decline.isPending}
          onConfirm={declineIt}
          onClose={close}
        />
      )}
    </Page>
  );
}
