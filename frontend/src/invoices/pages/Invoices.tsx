import { useMemo, type ReactNode } from "react";
import { useNavigate, useSearchParams } from "react-router";

import { DataTable, type TableColumn } from "../../components/DataTable";
import { PageHeader } from "../../components/PageHeader";
import { NONE } from "../../components/RecordLayout";
import { formatDate } from "../../lib/dates";
import { price } from "../../lib/money";
import type { AddressChange } from "../../lib/useAddress";
import { useInvoices, type InvoiceRow, type InvoiceStatus } from "../queries";
import { STATUSES, STATUS_NAMES, StatusChip } from "../StatusChip";

const EMPTY = { message: "No invoices yet. Create the first one for a won deal.", addLabel: "New invoice" };

const DAY_MS = 86_400_000;
// Room for the digits a number ends in, under its issue date. A day's number is about 20,000, so both fit exactly.
const DIGITS_ROOM = 1_000_000_000;

/**
 * Where an invoice comes among the issued ones: by the day it was issued, then by the digits its
 * number ends in. The digits alone can't say, because a prefix can end in digits too and can change
 * (B4, B15): INV-20260042 was issued before INV-0043. A draft has neither, and comes before them all.
 */
function issueOrder(row: InvoiceRow): number {
  if (!row.number || !row.issued_on) return 0;
  const digits = Number(/(\d+)$/.exec(row.number)?.[1] ?? 0);
  return (Date.parse(row.issued_on) / DAY_MS) * DIGITS_ROOM + (digits % DIGITS_ROOM);
}

function day(value: string | null) {
  return value ? formatDate(value) : "";
}

// A draft has no number, no dates and no balance, and blanks sort last, so by default drafts come last (IN25).
const COLUMNS: TableColumn<InvoiceRow>[] = [
  {
    id: "number",
    header: "Number",
    value: (row) => row.number,
    sortValue: issueOrder,
    searchable: true,
    width: "w-[130px]",
    cell: (row) =>
      row.number ? <span className="num text-[13px]">{row.number}</span> : <span className="text-muted">Draft</span>,
  },
  {
    id: "organization",
    header: "Organization",
    value: (row) => row.organization?.name,
    searchable: true,
    cell: (row) => row.organization?.name ?? NONE,
  },
  { id: "deal", header: "Deal", value: (row) => row.deal.name, searchable: true },
  {
    id: "status",
    header: "Status",
    value: (row) => STATUS_NAMES[row.status],
    sortValue: (row) => STATUSES.indexOf(row.status),
    searchable: true,
    width: "w-[120px]",
    cell: (row) => <StatusChip status={row.status} />,
  },
  {
    id: "issued",
    header: "Issued",
    value: (row) => row.issued_on,
    numeric: true,
    width: "w-[120px]",
    cell: (row) => day(row.issued_on),
  },
  {
    id: "due",
    header: "Due",
    value: (row) => row.due_on,
    numeric: true,
    width: "w-[120px]",
    cell: (row) => day(row.due_on),
  },
  {
    id: "total",
    header: "Total",
    value: (row) => row.total_cents,
    numeric: true,
    width: "w-[130px]",
    cell: (row) => price(row.total_cents),
  },
  {
    id: "balance",
    header: "Balance",
    value: (row) => row.balance_cents,
    numeric: true,
    width: "w-[130px]",
    cell: (row) => (row.balance_cents === null ? "" : price(row.balance_cents)),
  },
];

/**
 * Every invoice, with its status and balance (IN25, IN26). Its rows have no Edit or Delete: what can be
 * done to an invoice depends on its status, and its page has the buttons.
 */
export function Invoices() {
  const invoices = useInvoices();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const status = STATUSES.find((item) => item === params.get("status")) ?? null;
  const all = invoices.data;

  const rows = useMemo(() => (status ? all?.filter((row) => row.status === status) : all), [all, status]);
  const startNew = () => navigate("/invoices/new");

  const filters = (update: (change: AddressChange) => void): ReactNode => (
    <StatusFilter
      rows={all}
      chosen={status}
      onChoose={(option) =>
        update((address) => {
          if (option) address.set("status", option);
          else address.delete("status");
          address.delete("page");
        })
      }
    />
  );

  return (
    <>
      <PageHeader title="Invoices">
        <button type="button" className="btn btn-primary" onClick={startNew}>
          New invoice
        </button>
      </PageHeader>
      <DataTable
        noun="invoice"
        rows={rows}
        error={invoices.error}
        onRetry={() => invoices.refetch()}
        columns={COLUMNS}
        defaultSort={{ id: "number", desc: true }}
        rowId={(row) => row.id}
        rowName={(row) => row.number ?? "Draft"}
        rowHref={(row) => `/invoices/${row.id}`}
        onAdd={startNew}
        empty={EMPTY}
        filters={filters}
        filtered={status !== null}
        clearParams={["status"]}
      />
    </>
  );
}

type FilterProps = {
  rows: InvoiceRow[] | undefined;
  chosen: InvoiceStatus | null;
  onChoose: (status: InvoiceStatus | null) => void;
};

/** All and the six statuses, each with its count, beside the search box, as the Contacts filter is (IN26). */
function StatusFilter({ rows, chosen, onChoose }: FilterProps) {
  const options: (InvoiceStatus | null)[] = [null, ...STATUSES];
  const counted = (option: InvoiceStatus | null) =>
    option === null ? (rows?.length ?? 0) : (rows ?? []).filter((row) => row.status === option).length;
  return (
    <div role="group" aria-label="Filter by status" className="flex gap-1 rounded-control bg-panel p-1">
      {options.map((option) => (
        <button
          key={option ?? "all"}
          type="button"
          aria-pressed={option === chosen}
          onClick={() => onChoose(option)}
          className={`flex h-7 items-center gap-1.5 rounded-md px-2.5 text-[13px] font-semibold ${option === chosen ? "bg-sea-green text-midnight" : "hover:bg-page"}`}
        >
          {option ? STATUS_NAMES[option] : "All"}
          {rows && <span className="num font-normal">{counted(option)}</span>}
        </button>
      ))}
    </div>
  );
}
