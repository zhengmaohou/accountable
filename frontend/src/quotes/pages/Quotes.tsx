import { useMemo, useState, type CSSProperties } from "react";
import { useNavigate } from "react-router";

import { DataTable, type TableColumn } from "../../components/DataTable";
import { Field } from "../../components/Field";
import { FormDialog } from "../../components/FormDialog";
import { PageHeader } from "../../components/PageHeader";
import { NONE } from "../../components/RecordLayout";
import { RecordPicker } from "../../components/RecordPicker";
import { isOpen } from "../../crm/deals";
import { useDeals } from "../../crm/queries";
import { formatDate } from "../../lib/dates";
import { price } from "../../lib/money";
import { useAddress } from "../../lib/useAddress";
import { useToday } from "../../lib/useToday";
import { useQuotes, type QuoteRow } from "../queries";
import {
  SHOWN_STATUSES,
  STATUS_NAMES,
  StatusChip,
  figures,
  shownStatus,
  statusOrder,
  type ShownStatus,
} from "../status";

/** A quote with the status it shows today, which the table sorts, searches and filters by (QT3). */
type ShownQuote = QuoteRow & { shown: ShownStatus };

const COLUMNS: TableColumn<ShownQuote>[] = [
  {
    id: "number",
    header: "Number",
    value: (row) => row.number,
    searchable: true,
    // In the order the numbers were taken, so QT-10000 comes after QT-9999 whatever the prefix was (QT29).
    sortValue: (row) => row.id,
    width: "w-[120px]",
    cell: (row) => <span className="num text-[13px]">{row.number}</span>,
  },
  { id: "deal", header: "Deal", value: (row) => row.deal.name, searchable: true },
  {
    id: "organization",
    header: "Organization",
    value: (row) => row.organization?.name,
    searchable: true,
    cell: (row) => row.organization?.name ?? NONE,
  },
  {
    id: "status",
    header: "Status",
    value: (row) => STATUS_NAMES[row.shown],
    searchable: true,
    sortValue: (row) => statusOrder(row.shown),
    width: "w-[110px]",
    cell: (row) => <StatusChip status={row.shown} />,
  },
  {
    id: "value",
    header: "Value",
    value: (row) => row.subtotal_cents,
    numeric: true,
    width: "w-[150px]",
    cell: (row) => price(row.subtotal_cents),
  },
  {
    id: "total",
    header: "Total",
    value: (row) => row.total_cents,
    numeric: true,
    width: "w-[150px]",
    cell: (row) => price(row.total_cents),
  },
  {
    id: "date",
    header: "Date",
    value: (row) => row.quote_date,
    numeric: true,
    width: "w-[120px]",
    cell: (row) => formatDate(row.quote_date),
  },
  {
    id: "valid_until",
    header: "Valid until",
    value: (row) => row.valid_until,
    numeric: true,
    width: "w-[120px]",
    cell: (row) => formatDate(row.valid_until),
  },
];

const HEADLINE_PX = 24;
/** How wide each character of an amount is in JetBrains Mono, as a share of its size. */
const CHARACTER_WIDTH_EM = 0.6;

/**
 * A figure's amount is at the headline size, or only as much smaller as fits its button, so a
 * total in the millions is never cut short at 1280 wide (QT30). cqw is a hundredth of the
 * button's width, which the amount's characters share out.
 */
function amountSize(amount: string): CSSProperties {
  return { fontSize: `min(${HEADLINE_PX}px, calc(100cqw / ${amount.length * CHARACTER_WIDTH_EM}))` };
}

/** Every quote, with the figures for each status above the table, which are its filters too (QT29, QT30). */
export function Quotes() {
  const quotes = useQuotes();
  const today = useToday();
  const { params, update } = useAddress();
  const [choosingDeal, setChoosingDeal] = useState(false);

  const status = SHOWN_STATUSES.find((each) => each === params.get("status")) ?? null;
  const all = useMemo<ShownQuote[] | undefined>(
    () => quotes.data?.map((quote) => ({ ...quote, shown: shownStatus(quote, today) })),
    [quotes.data, today],
  );
  const rows = useMemo(() => (status ? all?.filter((quote) => quote.shown === status) : all), [all, status]);

  function choose(chosen: ShownStatus | null) {
    update((address) => {
      if (chosen) address.set("status", chosen);
      else address.delete("status");
      address.delete("page");
    });
  }

  return (
    <>
      <PageHeader title="Quotes">
        <button type="button" className="btn btn-primary" onClick={() => setChoosingDeal(true)}>
          New quote
        </button>
      </PageHeader>
      <div role="group" aria-label="Filter by status" className="panel mx-5 mb-2.5 flex flex-none gap-1 p-2">
        {figures(all ?? [], today).map((figure) => {
          const on = figure.status === status;
          return (
            <button
              key={figure.name}
              type="button"
              aria-pressed={on}
              onClick={() => choose(figure.status)}
              className={`@container flex min-w-0 flex-1 flex-col rounded-control px-3 py-2 text-left ${on ? "bg-sea-green text-midnight" : "hover:bg-page"}`}
            >
              <span className="flex items-baseline gap-1.5 text-[13px] leading-[18px] font-semibold">
                {figure.name}
                <span className="num font-normal">{all ? figure.count : ""}</span>
              </span>
              <span
                className="num w-full leading-[30px] font-medium tracking-[-0.02em] whitespace-nowrap"
                style={amountSize(price(figure.value))}
              >
                {all ? price(figure.value) : ""}
              </span>
            </button>
          );
        })}
      </div>
      <DataTable
        noun="quote"
        rows={rows}
        error={quotes.error}
        onRetry={() => quotes.refetch()}
        columns={COLUMNS}
        defaultSort={{ id: "number", desc: true }}
        rowId={(row) => row.id}
        rowName={(row) => row.number}
        rowHref={(row) => `/quotes/${row.id}`}
        onAdd={() => setChoosingDeal(true)}
        addLabel="New quote"
        emptyMessage="No quotes yet. Add the first one from an open deal."
        emptyFilter={
          status
            ? { message: `No ${STATUS_NAMES[status].toLowerCase()} quotes.`, showAll: "Show all quotes" }
            : undefined
        }
        filtered={status !== null}
        clearParams={["status"]}
      />
      {choosingDeal && <ChooseDeal onClose={() => setChoosingDeal(false)} />}
    </>
  );
}

/** A quote starts from an open deal, so New quote asks which (QT4). */
function ChooseDeal({ onClose }: { onClose: () => void }) {
  const deals = useDeals();
  const navigate = useNavigate();
  const [dealId, setDealId] = useState<number | null>(null);
  const [missing, setMissing] = useState(false);

  const open = useMemo(
    () =>
      (deals.data ?? [])
        .filter((deal) => isOpen(deal.stage))
        .map((deal) => ({ id: deal.id, name: deal.name, hint: deal.organization_name }))
        .sort((a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base", numeric: true })),
    [deals.data],
  );

  async function submit() {
    if (dealId === null) setMissing(true);
    else navigate(`/quotes/new?deal=${dealId}`);
  }

  return (
    <FormDialog title="New quote" submitLabel="Continue" onClose={onClose} onSubmit={submit}>
      <Field label="Deal" htmlFor="new-quote-deal" error={missing && dealId === null ? "Choose a deal" : undefined}>
        <RecordPicker
          id="new-quote-deal"
          label="Deal"
          noun="deal"
          value={dealId}
          options={open}
          placeholder="Choose an open deal"
          invalid={missing && dealId === null}
          onChange={setDealId}
        />
      </Field>
    </FormDialog>
  );
}
