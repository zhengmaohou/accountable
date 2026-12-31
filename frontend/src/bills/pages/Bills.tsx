import { useMemo, useState, type ReactNode } from "react";
import { useSearchParams } from "react-router";

import { DataTable, type TableColumn } from "../../components/DataTable";
import { PageHeader } from "../../components/PageHeader";
import { formatDate } from "../../lib/dates";
import { price } from "../../lib/money";
import type { AddressChange } from "../../lib/useAddress";
import { useToday } from "../../lib/useToday";
import { recordId } from "../../lib/validate";
import { BillForm, type AddSupplierForm } from "../BillForm";
import { CategoryMark, StatusChip, rowMark } from "../BillMarks";
import { CATEGORIES, CATEGORY_NAMES, STATUSES, STATUS_NAMES, statusOf, type Status } from "../bills";
import { DeleteBill } from "../DeleteBill";
import { useBills, useMarkBill, type Bill } from "../queries";

type Filter = { key: string | null; name: string; shows: (status: Status) => boolean };

// Unpaid shows every bill not yet paid, overdue ones included, so it lists what the
// dashboard's What we owe adds up. So All is Unpaid plus Paid (BL12).
const FILTERS: Filter[] = [
  { key: null, name: "All", shows: () => true },
  { key: "unpaid", name: "Unpaid", shows: (status) => status !== "paid" },
  { key: "overdue", name: "Overdue", shows: (status) => status === "overdue" },
  { key: "paid", name: "Paid", shows: (status) => status === "paid" },
];

const CATEGORY_ORDER = CATEGORIES.map((category) => category.key);

/** The columns. The status turns on today, so they're made again when the day changes (BL8). */
function billColumns(today: string): TableColumn<Bill>[] {
  return [
    {
      id: "supplier",
      header: "Supplier",
      value: (row) => row.organization_name,
      searchable: true,
      // A row's link opens the bill, and one supplier has many, so the number makes each link's name its own.
      cell: (row) => (
        <>
          {row.organization_name} <span className="sr-only">bill {row.number}</span>
        </>
      ),
    },
    { id: "number", header: "Bill number", value: (row) => row.number, searchable: true, width: "w-[150px]" },
    {
      id: "category",
      header: "Category",
      value: (row) => CATEGORY_NAMES[row.category],
      searchable: true,
      sortValue: (row) => CATEGORY_ORDER.indexOf(row.category),
      width: "w-[150px]",
      cell: (row) => <CategoryMark category={row.category} />,
    },
    {
      id: "bill_date",
      header: "Bill date",
      value: (row) => row.bill_date,
      numeric: true,
      width: "w-[130px]",
      cell: (row) => formatDate(row.bill_date),
    },
    {
      id: "due_date",
      header: "Due date",
      value: (row) => row.due_date,
      numeric: true,
      width: "w-[130px]",
      cell: (row) => formatDate(row.due_date),
    },
    {
      id: "total",
      header: "Total",
      value: (row) => row.total_cents,
      numeric: true,
      width: "w-[140px]",
      cell: (row) => price(row.total_cents),
    },
    {
      id: "status",
      header: "Status",
      value: (row) => STATUS_NAMES[statusOf(row, today)],
      searchable: true,
      sortValue: (row) => STATUSES.indexOf(statusOf(row, today)),
      width: "w-[110px]",
      cell: (row) => <StatusChip status={statusOf(row, today)} />,
    },
  ];
}

/** The Bills table (BL11 to BL13). The bills come by due date, which is the order level rows keep in any sort. */
export function Bills({ AddSupplier }: { AddSupplier: AddSupplierForm }) {
  const bills = useBills();
  const { mark } = useMarkBill();
  const [params] = useSearchParams();
  const today = useToday();
  const [editing, setEditing] = useState<Bill | "new" | null>(null);
  const [deleting, setDeleting] = useState<Bill | null>(null);

  const filter = FILTERS.find((each) => each.key === params.get("status")) ?? FILTERS[0];
  // Only an organization's Bills panel sets this, so the view only shows after following its link.
  const supplierId = recordId(params.get("supplier") ?? undefined);

  const theirs = useMemo(
    () => (supplierId === null ? bills.data : bills.data?.filter((row) => row.organization_id === supplierId)),
    [bills.data, supplierId],
  );
  const rows = useMemo(() => theirs?.filter((row) => filter.shows(statusOf(row, today))), [theirs, filter, today]);
  const columns = useMemo(() => billColumns(today), [today]);

  const count = (each: Filter) => (theirs ?? []).filter((row) => each.shows(statusOf(row, today))).length;

  const filters = (update: (change: AddressChange) => void): ReactNode => (
    <>
      <div role="group" aria-label="Filter by status" className="flex gap-1 rounded-control bg-panel p-1">
        {FILTERS.map((each) => (
          <button
            key={each.name}
            type="button"
            aria-pressed={each === filter}
            onClick={() =>
              update((address) => {
                if (each.key) address.set("status", each.key);
                else address.delete("status");
                address.delete("page");
              })
            }
            className={`flex h-7 items-center gap-1.5 rounded-md px-2.5 text-[13px] font-semibold ${each === filter ? "bg-sea-green text-midnight" : "hover:bg-page"}`}
          >
            {each.name}
            {theirs && <span className="num font-normal">{count(each)}</span>}
          </button>
        ))}
      </div>
      {supplierId !== null && (
        <div className="flex items-center gap-3">
          <span className="font-semibold">Bills from {theirs?.[0]?.organization_name ?? "one supplier"}</span>
          <button
            type="button"
            className="btn btn-secondary bg-panel"
            onClick={() =>
              update((address) => {
                address.delete("supplier");
                address.delete("page");
              })
            }
          >
            Show every supplier
          </button>
        </div>
      )}
    </>
  );

  return (
    <>
      <PageHeader title="Bills">
        <button type="button" className="btn btn-primary" onClick={() => setEditing("new")}>
          Add bill
        </button>
      </PageHeader>
      <DataTable
        noun="bill"
        rows={rows}
        error={bills.error}
        onRetry={() => bills.refetch()}
        columns={columns}
        defaultSort={{ id: "status", desc: false }}
        rowId={(row) => row.id}
        rowName={(row) => `${row.number} from ${row.organization_name}`}
        rowHref={(row) => `/bills/${row.id}`}
        onAdd={() => setEditing("new")}
        onEdit={setEditing}
        onDelete={setDeleting}
        rowExtra={(row) => rowMark(row, mark)}
        filters={filters}
        filtered={filter.key !== null || supplierId !== null}
        clearParams={["status", "supplier"]}
      />
      {editing && (
        <BillForm
          record={editing === "new" ? undefined : editing}
          supplierId={supplierId ?? undefined}
          AddSupplier={AddSupplier}
          onClose={() => setEditing(null)}
        />
      )}
      {deleting && <DeleteBill bill={deleting} onClose={() => setDeleting(null)} />}
    </>
  );
}
