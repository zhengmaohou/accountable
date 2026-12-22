import {
  columnFilteringFeature,
  createFilteredRowModel,
  createPaginatedRowModel,
  createSortedRowModel,
  filterFn_includesString,
  globalFilteringFeature,
  rowPaginationFeature,
  rowSortingFeature,
  tableFeatures,
  useTable,
  type Row,
  type RowData,
} from "@tanstack/react-table";
import { ArrowDown, ArrowUp, Pencil, Search, Trash2 } from "lucide-react";
import { useEffect, useMemo, type ReactNode } from "react";
import { Link, useNavigate } from "react-router";

import { useAddress, type AddressChange } from "../lib/useAddress";
import { EmptyState } from "./EmptyState";
import { LoadFailed } from "./LoadFailed";

export const PAGE_SIZE = 50;

const features = tableFeatures({
  rowSortingFeature,
  sortedRowModel: createSortedRowModel(),
  columnFilteringFeature,
  globalFilteringFeature,
  filteredRowModel: createFilteredRowModel(),
  filterFns: { includesString: filterFn_includesString },
  rowPaginationFeature,
  paginatedRowModel: createPaginatedRowModel(),
});

export type TableColumn<T> = {
  id: string;
  header: string;
  /** The value shown and searched. Blank values sort last in both directions. */
  value: (row: T) => string | number | null | undefined;
  /** Whether search looks in this column. */
  searchable?: boolean;
  /** Replaces the value when sorting, for orders that aren't alphabetical. */
  sortValue?: (row: T) => number;
  cell?: (row: T) => ReactNode;
  numeric?: boolean;
  /** Tailwind width for columns that need less room than they'd take. */
  width?: string;
};

type Sort = { id: string; desc: boolean };

type Props<T extends RowData> = {
  /** Singular and plural words for the messages, such as "organization". */
  noun: string;
  rows: T[] | undefined;
  /** Why rows is undefined, if reading them failed. */
  error?: unknown;
  onRetry?: () => void;
  columns: TableColumn<T>[];
  defaultSort: Sort;
  rowId: (row: T) => number;
  rowName: (row: T) => string;
  rowHref: (row: T) => string;
  onAdd: () => void;
  onEdit: (row: T) => void;
  onDelete: (row: T) => void;
  /** Filters that sit beside the search box, already applied to rows. */
  filters?: (update: (change: AddressChange) => void) => ReactNode;
  /** True when rows is narrowed by those filters. */
  filtered?: boolean;
  /** Address settings to clear along with the search. */
  clearParams?: string[];
};

function compare(a: string | number, b: string | number) {
  if (typeof a === "number" && typeof b === "number") return a - b;
  return String(a).localeCompare(String(b), "en", { sensitivity: "base", numeric: true });
}

function blankToUndefined<V>(value: V | null | undefined | ""): V | undefined {
  return value === null || value === "" ? undefined : (value as V | undefined);
}

type Features = typeof features;

function sortFunction<T extends RowData>({ sortValue }: TableColumn<T>) {
  if (sortValue) return (a: Row<Features, T>, b: Row<Features, T>) => sortValue(a.original) - sortValue(b.original);
  return (a: Row<Features, T>, b: Row<Features, T>, id: string) =>
    compare(a.getValue<string | number>(id), b.getValue<string | number>(id));
}

function readPage(address: URLSearchParams) {
  return Math.max(1, Number.parseInt(address.get("page") ?? "1", 10) || 1);
}

function writePage(address: URLSearchParams, page: number) {
  if (page > 1) address.set("page", String(page));
  else address.delete("page");
}

/** The table's search, sort and page, which are kept in the address. */
function useTableAddress<T>(columns: TableColumn<T>[], defaultSort: Sort) {
  const { params, newest, readNewest, update } = useAddress();

  function readSort(address: URLSearchParams): Sort {
    const id = address.get("sort");
    return id && columns.some((column) => column.id === id) ? { id, desc: address.get("dir") === "desc" } : defaultSort;
  }

  /** Ascending, then descending. A further click never clears the sort. */
  function toggleSort(id: string) {
    const current = readSort(readNewest());
    const desc = current.id === id ? !current.desc : false;
    update((address) => {
      address.set("sort", id);
      address.set("dir", desc ? "desc" : "asc");
      address.delete("page");
    });
  }

  function setSearch(value: string) {
    update((address) => {
      if (value) address.set("q", value);
      else address.delete("q");
      address.delete("page");
    });
  }

  function clearSearch(alsoClear: string[]) {
    update((address) => ["q", "page", ...alsoClear].forEach((name) => address.delete(name)));
  }

  return {
    search: params.get("q") ?? "",
    // The page redraws a moment after the address changes, and a box fed from
    // what's drawn would drop whatever was typed in between.
    searchText: newest.get("q") ?? "",
    sort: readSort(params),
    page: readPage(params),
    readNewestPage: () => readPage(readNewest()),
    setPage: (page: number) => update((address) => writePage(address, page)),
    toggleSort,
    setSearch,
    clearSearch,
    update,
  };
}

function SearchBox({ noun, text, onChange }: { noun: string; text: string; onChange: (text: string) => void }) {
  return (
    <div className="relative w-[320px]">
      <Search size={16} aria-hidden="true" className="absolute top-[11px] left-3 text-muted" />
      <input
        type="search"
        value={text}
        onChange={(event) => onChange(event.target.value)}
        placeholder={`Search ${noun === "activity" ? "activities" : `${noun}s`}`}
        aria-label={`Search ${noun}s`}
        className="input bg-panel pl-9"
      />
    </div>
  );
}

type NoRowsProps = { noun: string; narrowed: boolean; onAdd: () => void; onClear: () => void };

function NoRows({ noun, narrowed, onAdd, onClear }: NoRowsProps) {
  if (narrowed) {
    return (
      <EmptyState message={`No ${noun}s match.`}>
        <button type="button" className="btn btn-secondary" onClick={onClear}>
          Clear search
        </button>
      </EmptyState>
    );
  }
  return (
    <EmptyState message={`No ${noun}s yet. Add the first one.`}>
      <button type="button" className="btn btn-primary" onClick={onAdd}>
        Add {noun}
      </button>
    </EmptyState>
  );
}

const SORTED = {
  asc: { label: "ascending", Arrow: ArrowUp },
  desc: { label: "descending", Arrow: ArrowDown },
} as const;

type HeadingProps<T> = {
  column: TableColumn<T>;
  /** Undefined when the table is sorted by another column. */
  sorted?: keyof typeof SORTED;
  onSort: () => void;
};

function Heading<T>({ column, sorted, onSort }: HeadingProps<T>) {
  const direction = sorted ? SORTED[sorted] : undefined;
  return (
    <th
      scope="col"
      aria-sort={direction?.label}
      className={`h-9 px-2.5 text-[13px] font-semibold ${column.numeric ? "text-right" : "text-left"} ${column.width ?? ""}`}
    >
      <button
        type="button"
        onClick={onSort}
        className={`inline-flex items-center gap-1 rounded ${column.numeric ? "flex-row-reverse" : ""}`}
      >
        {column.header}
        {direction && <direction.Arrow size={13} aria-hidden="true" />}
      </button>
    </th>
  );
}

type RecordRowProps<T> = {
  record: T;
  columns: TableColumn<T>[];
  name: string;
  href: string;
  onEdit: (record: T) => void;
  onDelete: (record: T) => void;
};

function RecordRow<T>({ record, columns, name, href, onEdit, onDelete }: RecordRowProps<T>) {
  const navigate = useNavigate();
  return (
    <tr onClick={() => navigate(href)} className="group h-11 cursor-pointer hover:bg-page">
      {columns.map((column, index) => {
        const shown = column.cell ? column.cell(record) : (column.value(record) ?? "");
        return (
          <td
            key={column.id}
            className={`truncate px-2.5 first:rounded-l-[10px] ${column.numeric ? "num text-right text-[13px]" : ""}`}
          >
            {index === 0 ? (
              <Link
                to={href}
                onClick={(event) => event.stopPropagation()}
                className="block truncate rounded font-medium"
              >
                {shown}
              </Link>
            ) : (
              shown
            )}
          </td>
        );
      })}
      <td className="rounded-r-[10px] pr-1 text-right whitespace-nowrap">
        <button
          type="button"
          aria-label={`Edit ${name}`}
          className="icon-btn"
          onClick={(event) => {
            event.stopPropagation();
            onEdit(record);
          }}
        >
          <Pencil size={16} aria-hidden="true" />
        </button>
        <button
          type="button"
          aria-label={`Delete ${name}`}
          className="icon-btn"
          onClick={(event) => {
            event.stopPropagation();
            onDelete(record);
          }}
        >
          <Trash2 size={16} aria-hidden="true" />
        </button>
      </td>
    </tr>
  );
}

type PagingProps = { page: number; lastPage: number; matching: number; onPrevious: () => void; onNext: () => void };

function Paging({ page, lastPage, matching, onPrevious, onNext }: PagingProps) {
  const first = (page - 1) * PAGE_SIZE + 1;
  return (
    <div className="flex items-center justify-end gap-3 px-2.5 pt-2.5 pb-1">
      <span className="num text-[13px] text-muted">
        {first}-{Math.min(first + PAGE_SIZE - 1, matching)} of {matching}
      </span>
      <button type="button" className="btn btn-secondary" disabled={page <= 1} onClick={onPrevious}>
        Previous
      </button>
      <button type="button" className="btn btn-secondary" disabled={page >= lastPage} onClick={onNext}>
        Next
      </button>
    </div>
  );
}

export function DataTable<T extends RowData>({
  noun,
  rows,
  error,
  onRetry = () => undefined,
  columns,
  defaultSort,
  rowId,
  rowName,
  rowHref,
  onAdd,
  onEdit,
  onDelete,
  filters,
  filtered = false,
  clearParams = [],
}: Props<T>) {
  const address = useTableAddress(columns, defaultSort);
  const { search, sort, page } = address;
  const sortDirection = sort.desc ? "desc" : "asc";

  const columnDefs = useMemo(
    () =>
      columns.map((column) => ({
        id: column.id,
        header: column.header,
        accessorFn: (row: T) => blankToUndefined(column.value(row)),
        sortUndefined: "last" as const,
        sortDescFirst: false,
        sortFn: sortFunction(column),
      })),
    [columns],
  );

  const searchable = useMemo(
    () => new Set(columns.filter((column) => column.searchable).map((column) => column.id)),
    [columns],
  );

  const data = useMemo(() => rows ?? [], [rows]);

  const table = useTable({
    features,
    columns: columnDefs,
    data,
    getRowId: (row) => String(rowId(row)),
    autoResetPageIndex: false,
    globalFilterFn: "includesString",
    getColumnCanGlobalFilter: (column) => searchable.has(column.id),
    state: {
      sorting: [sort],
      globalFilter: search,
      pagination: { pageIndex: page - 1, pageSize: PAGE_SIZE },
    },
    onGlobalFilterChange: () => undefined,
    onPaginationChange: (updater) => {
      const current = { pageIndex: address.readNewestPage() - 1, pageSize: PAGE_SIZE };
      const next = typeof updater === "function" ? updater(current) : updater;
      address.setPage(next.pageIndex + 1);
    },
  });

  const matching = table.getFilteredRowModel().rows.length;
  const lastPage = Math.max(1, Math.ceil(matching / PAGE_SIZE));

  // Deleting the last row on the last page, or an old link, can leave the address
  // past the end, where there'd be no rows and no paging to get back with. The
  // newest page is checked too, so a move that's already on its way isn't repeated.
  useEffect(() => {
    if (rows !== undefined && page > lastPage && address.readNewestPage() > lastPage) address.setPage(lastPage);
  });

  return (
    <div className="flex flex-col gap-2.5 px-5 pb-4">
      <div className="flex items-center gap-3">
        <SearchBox noun={noun} text={address.searchText} onChange={address.setSearch} />
        {filters?.(address.update)}
      </div>

      <div className="panel p-2">
        <LoadFailed keeping={rows !== undefined} error={error} onRetry={onRetry} />

        {rows === undefined && !error && <div className="h-40" aria-busy="true" />}

        {rows !== undefined && matching === 0 && (
          <NoRows
            noun={noun}
            narrowed={search !== "" || filtered}
            onAdd={onAdd}
            onClear={() => address.clearSearch(clearParams)}
          />
        )}

        {matching > 0 && (
          <table className="w-full table-fixed border-separate border-spacing-0">
            <thead>
              <tr>
                {columns.map((column) => (
                  <Heading
                    key={column.id}
                    column={column}
                    sorted={sort.id === column.id ? sortDirection : undefined}
                    onSort={() => address.toggleSort(column.id)}
                  />
                ))}
                <th scope="col" className="w-[84px]">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {table.getRowModel().rows.map((row) => (
                <RecordRow
                  key={row.id}
                  record={row.original}
                  columns={columns}
                  name={rowName(row.original)}
                  href={rowHref(row.original)}
                  onEdit={onEdit}
                  onDelete={onDelete}
                />
              ))}
            </tbody>
          </table>
        )}

        {matching > PAGE_SIZE && (
          <Paging
            page={page}
            lastPage={lastPage}
            matching={matching}
            onPrevious={() => table.previousPage()}
            onNext={() => table.nextPage()}
          />
        )}
      </div>
    </div>
  );
}
