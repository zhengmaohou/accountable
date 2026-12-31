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
import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type Ref,
  type RefObject,
} from "react";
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

/** A row's second button, in place of Delete, such as Archive. */
export type RowAction = {
  /** What it does, such as "Archive". Screen readers hear it with the row's name. */
  label: string;
  icon: ReactNode;
  onClick: () => void;
};

/** A row's button of the area's own, before Edit, such as a bill's Mark paid. The table doesn't know what it does. */
export type RowExtra = {
  /** Its whole name for screen readers, such as "Mark LS-20418 from Lumen Stack paid". */
  name: string;
  icon: ReactNode;
  onClick: () => void;
};

/** Rows that stay out of the table until a box beside the search shows them, such as archived products. */
export type HiddenRows<T> = {
  which: (row: T) => boolean;
  /** The address setting that keeps the box ticked, such as "archived". */
  param: string;
  /** The box's label, before its count, such as "Show archived". */
  label: string;
  /** What shows when every row is hidden, such as "Every product is archived." */
  allHidden: string;
  /** What's added when only hidden rows match a search, such as "2 archived products match." */
  hiddenMatch: (count: number) => string;
};

/**
 * A table gives each row Edit, and Delete or another button, never both, and before them a
 * button of the area's own if it has one. Or no buttons at all, where a row is only opened,
 * as a quote is (QT29) and an invoice, whose page has the buttons its status allows (IN25).
 */
type RowButtons<T> =
  | { onEdit: (row: T) => void; onDelete: (row: T) => void; rowAction?: never; rowExtra?: (row: T) => RowExtra }
  | { onEdit: (row: T) => void; rowAction: (row: T) => RowAction; onDelete?: never; rowExtra?: (row: T) => RowExtra }
  | { onEdit?: never; onDelete?: never; rowAction?: never; rowExtra?: never };

/** What a filter with no rows says, such as "No expired quotes.", and the button that shows every row (QT31). */
export type EmptyFilter = { message: string; showAll: string };

type Props<T extends RowData> = RowButtons<T> & {
  /** Singular and plural words for the messages, such as "organization". */
  noun: string;
  rows: T[] | undefined;
  /** Why rows is undefined, if reading them failed. */
  error?: unknown;
  onRetry?: () => void;
  columns: TableColumn<T>[];
  defaultSort: { id: string; desc: boolean };
  rowId: (row: T) => number;
  rowName: (row: T) => string;
  rowHref: (row: T) => string;
  onAdd: () => void;
  /** What the Add button says when it isn't "Add" and the noun, such as "New quote". */
  addLabel?: string;
  /** What a table with no rows at all says, when "Add the first one." isn't the whole of it. */
  emptyMessage?: string;
  /** Without it, a filter with no rows reads as a search with none. */
  emptyFilter?: EmptyFilter;
  /** Filters that sit beside the search box, already applied to rows. */
  filters?: (update: (change: AddressChange) => void) => ReactNode;
  /** True when rows is narrowed by those filters. */
  filtered?: boolean;
  /** Address settings to clear along with the search. */
  clearParams?: string[];
  hidden?: HiddenRows<T>;
};

function compare(a: string | number, b: string | number) {
  if (typeof a === "number" && typeof b === "number") return a - b;
  return String(a).localeCompare(String(b), "en", { sensitivity: "base", numeric: true });
}

function blankToUndefined<V>(value: V | null | undefined | ""): V | undefined {
  return value === null || value === "" ? undefined : (value as V | undefined);
}

/** The table's own search, matched as TanStack's includesString does, for rows the table isn't holding. */
function matchesSearch<T>(row: T, columns: TableColumn<T>[], search: string) {
  const wanted = search.toLowerCase();
  return columns.some(
    (column) =>
      column.searchable &&
      String(column.value(row) ?? "")
        .toLowerCase()
        .includes(wanted),
  );
}

type SearchBoxProps = {
  noun: string;
  /** The search in the address. */
  search: string;
  /** The newest address asked for, which may not have landed yet. */
  latest: RefObject<URLSearchParams>;
  onChange: (text: string) => void;
  /** Lets the table move focus here. */
  ref: Ref<Focusable>;
};

type Focusable = { focus: () => void };

function SearchBox({ noun, search, latest, onChange, ref }: SearchBoxProps) {
  // The box keeps its own text, because the address updates a moment later and a
  // box fed from it would drop whatever was typed in between. It follows the
  // address only when something else changed it: Clear search, back or forward.
  const box = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const input = box.current;
    if (input && input.value !== search && search === (latest.current.get("q") ?? "")) input.value = search;
  }, [search, latest]);
  useImperativeHandle(ref, () => ({ focus: () => box.current?.focus() }), []);

  return (
    <div className="relative w-[320px]">
      <Search size={16} aria-hidden="true" className="absolute top-[11px] left-3 text-muted" />
      <input
        ref={box}
        type="search"
        defaultValue={search}
        onChange={(event) => onChange(event.target.value)}
        placeholder={`Search ${noun === "activity" ? "activities" : `${noun}s`}`}
        aria-label={`Search ${noun}s`}
        className="input bg-panel pl-9"
      />
    </div>
  );
}

function ShowHiddenBox({
  label,
  count,
  shown,
  onChange,
}: {
  label: string;
  count: number;
  shown: boolean;
  onChange: (shown: boolean) => void;
}) {
  // The box keeps its own tick, because the address updates a moment later and a box
  // fed from it would untick in between. It follows the address when something else
  // changes it, such as a button that shows the hidden rows, or back and forward.
  const [ticked, setTicked] = useState(shown);
  const [followed, setFollowed] = useState(shown);
  if (shown !== followed) {
    setFollowed(shown);
    setTicked(shown);
  }

  return (
    <label className="flex h-[38px] items-center gap-2 font-medium whitespace-nowrap">
      <input
        type="checkbox"
        className="tick"
        checked={ticked}
        onChange={(event) => {
          setTicked(event.target.checked);
          onChange(event.target.checked);
        }}
      />
      {`${label} (${count})`}
    </label>
  );
}

/** What a table with hidden rows says when they're all it would show. */
type HiddenNote = { allHidden: string; matching: string | null; showLabel: string; onShow: () => void };

type NoRowsProps = {
  noun: string;
  rows: unknown[] | undefined;
  error: unknown;
  matching: number;
  /** True when a search is narrowing the rows. */
  searching: boolean;
  /** True when a filter is. */
  filtered: boolean;
  emptyFilter: EmptyFilter | undefined;
  hiddenNote: HiddenNote | null;
  addLabel: string | undefined;
  emptyMessage: string | undefined;
  onAdd: () => void;
  onClear: () => void;
};

function ShowHidden({ note }: { note: HiddenNote }) {
  return (
    <button type="button" className="btn btn-secondary" onClick={note.onShow}>
      {note.showLabel}
    </button>
  );
}

/** A search, or a filter the table has no words of its own for, found nothing. */
function NoneMatch({ noun, hiddenNote, onClear }: Pick<NoRowsProps, "noun" | "hiddenNote" | "onClear">) {
  return (
    <EmptyState message={[`No ${noun}s match.`, hiddenNote?.matching].filter(Boolean).join(" ")}>
      <div className="flex gap-2">
        <button type="button" className="btn btn-secondary" onClick={onClear}>
          Clear search
        </button>
        {hiddenNote?.matching && <ShowHidden note={hiddenNote} />}
      </div>
    </EmptyState>
  );
}

/** The table has no rows at all, so it invites the first. */
function NoneYet({
  noun,
  addLabel = `Add ${noun}`,
  emptyMessage = `No ${noun}s yet. Add the first one.`,
  onAdd,
}: Pick<NoRowsProps, "noun" | "addLabel" | "emptyMessage" | "onAdd">) {
  return (
    <EmptyState message={emptyMessage}>
      <button type="button" className="btn btn-primary" onClick={onAdd}>
        {addLabel}
      </button>
    </EmptyState>
  );
}

/** What shows in place of rows: a space while loading, an invitation, or that nothing matches. */
function NoRows(props: NoRowsProps) {
  const { rows, error, matching, searching, filtered, emptyFilter, hiddenNote, onClear } = props;
  if (rows === undefined) return error ? null : <div className="h-40" aria-busy="true" />;
  if (matching > 0) return null;
  // A filter alone is why there are none, and the table has words for that (QT31).
  if (emptyFilter && filtered && !searching) {
    return (
      <EmptyState message={emptyFilter.message}>
        <button type="button" className="btn btn-secondary" onClick={onClear}>
          {emptyFilter.showAll}
        </button>
      </EmptyState>
    );
  }
  if (searching || filtered) return <NoneMatch noun={props.noun} hiddenNote={hiddenNote} onClear={onClear} />;
  if (rows.length > 0) {
    return (
      hiddenNote && (
        <EmptyState message={hiddenNote.allHidden}>
          <ShowHidden note={hiddenNote} />
        </EmptyState>
      )
    );
  }
  return <NoneYet {...props} />;
}

/**
 * Hidden rows stay out of what the table holds until the box is ticked, and their
 * matches for the search are counted, for when they're all that match (G6, G7).
 */
function useHiddenRows<T>(
  rows: T[] | undefined,
  hidden: HiddenRows<T> | undefined,
  params: URLSearchParams,
  columns: TableColumn<T>[],
  search: string,
) {
  const shown = hidden === undefined || params.has(hidden.param);
  const held = useMemo(
    () => (rows && hidden && !shown ? rows.filter((row) => !hidden.which(row)) : (rows ?? [])),
    [rows, hidden, shown],
  );
  const hiddenRows = useMemo(() => (rows && hidden ? rows.filter(hidden.which) : []), [rows, hidden]);
  const hiddenMatches = shown ? 0 : hiddenRows.filter((row) => matchesSearch(row, columns, search)).length;
  return { shown, held, hiddenCount: hiddenRows.length, hiddenMatches };
}

type PagerProps = {
  page: number;
  lastPage: number;
  matching: number;
  onPrevious: () => void;
  onNext: () => void;
};

function Pager({ page, lastPage, matching, onPrevious, onNext }: PagerProps) {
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

type TableRowProps<T extends RowData> = {
  row: Row<typeof features, T>;
  cells: Map<string, TableColumn<T>>;
  href: string;
  name: string;
  /** The area's own button if it has one, Edit and the row's second button, or nothing for a table whose rows are only opened. */
  buttons: { extra?: RowExtra; onEdit: () => void; second: RowAction } | null;
  /** Called if this row leaves the table while it has focus, so focus is never left on nothing (Q3). */
  onLeaveWithFocus: () => void;
};

/** One of a row's icon buttons. A click on it doesn't open the row. */
function RowButton({ name, onClick, children }: { name: string; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={name}
      className="icon-btn"
      onClick={(event) => {
        event.stopPropagation();
        onClick();
      }}
    >
      {children}
    </button>
  );
}

function TableRow<T extends RowData>({ row, cells, href, name, buttons, onLeaveWithFocus }: TableRowProps<T>) {
  const navigate = useNavigate();
  const element = useRef<HTMLTableRowElement>(null);

  // Runs as the row leaves, such as when Archive hides it, while it's still on the page.
  useLayoutEffect(() => {
    const current = element.current;
    return () => {
      if (current?.contains(document.activeElement)) onLeaveWithFocus();
    };
  }, [onLeaveWithFocus]);

  return (
    <tr ref={element} onClick={() => navigate(href)} className="group h-11 cursor-pointer hover:bg-page">
      {row.getAllCells().map((cell, index) => {
        const column = cells.get(cell.column.id)!;
        const shown = column.cell ? column.cell(row.original) : (column.value(row.original) ?? "");
        return (
          <td
            key={cell.id}
            className={`truncate px-2.5 first:rounded-l-[10px] last:rounded-r-[10px] ${column.numeric ? "num text-right text-[13px]" : ""}`}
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
      {buttons && (
        <td className="rounded-r-[10px] pr-1 text-right whitespace-nowrap">
          {buttons.extra && (
            <RowButton name={buttons.extra.name} onClick={buttons.extra.onClick}>
              {buttons.extra.icon}
            </RowButton>
          )}
          <RowButton name={`Edit ${name}`} onClick={buttons.onEdit}>
            <Pencil size={16} aria-hidden="true" />
          </RowButton>
          <RowButton name={`${buttons.second.label} ${name}`} onClick={buttons.second.onClick}>
            {buttons.second.icon}
          </RowButton>
        </td>
      )}
    </tr>
  );
}

/** A row's buttons: the area's own if it has one, Edit and the second. Or nothing for a table whose rows are only opened. */
function rowButtons<T>(
  row: T,
  { onEdit, onDelete, rowAction, rowExtra }: Pick<RowButtons<T>, "onEdit" | "onDelete" | "rowAction" | "rowExtra">,
) {
  if (!onEdit) return null;
  const second = rowAction
    ? rowAction(row)
    : { label: "Delete", icon: <Trash2 size={16} aria-hidden="true" />, onClick: () => onDelete!(row) };
  return { extra: rowExtra?.(row), onEdit: () => onEdit(row), second };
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
  addLabel,
  emptyMessage,
  emptyFilter,
  onEdit,
  rowExtra,
  onDelete,
  rowAction,
  filters,
  filtered = false,
  clearParams = [],
  hidden,
}: Props<T>) {
  const { params, latest, update } = useAddress();
  const searchBox = useRef<Focusable>(null);

  // Once the row has gone, and only if the table is still here and nothing else took focus.
  const focusSearchBox = useCallback(
    () =>
      queueMicrotask(() => {
        if (document.activeElement === document.body) searchBox.current?.focus();
      }),
    [],
  );

  function readSort(address: URLSearchParams) {
    const id = address.get("sort");
    return id && columns.some((column) => column.id === id) ? { id, desc: address.get("dir") === "desc" } : defaultSort;
  }

  function readPage(address: URLSearchParams) {
    return Math.max(1, Number.parseInt(address.get("page") ?? "1", 10) || 1);
  }

  const search = params.get("q") ?? "";
  const sort = readSort(params);
  const page = readPage(params);
  const { shown, held, hiddenCount, hiddenMatches } = useHiddenRows(rows, hidden, params, columns, search);

  /** Ascending, then descending. A further click never clears the sort. */
  function toggleSort(id: string) {
    const current = readSort(latest.current);
    const desc = current.id === id ? !current.desc : false;
    update((address) => {
      address.set("sort", id);
      address.set("dir", desc ? "desc" : "asc");
      address.delete("page");
    });
  }

  function setSearch(value: string) {
    update((next) => {
      if (value) next.set("q", value);
      else next.delete("q");
      next.delete("page");
    });
  }

  /** Leaves the hidden rows' box as it was, because ticking it only ever adds rows. */
  function clearSearch() {
    update((next) => {
      next.delete("q");
      next.delete("page");
      clearParams.forEach((name) => next.delete(name));
    });
  }

  function showHidden(on: boolean) {
    if (!hidden) return;
    update((next) => {
      if (on) next.set(hidden.param, "1");
      else next.delete(hidden.param);
      next.delete("page");
    });
  }

  const columnDefs = useMemo(
    () =>
      columns.map((column) => ({
        id: column.id,
        header: column.header,
        accessorFn: (row: T) => blankToUndefined(column.value(row)),
        sortUndefined: "last" as const,
        sortDescFirst: false,
        sortFn: column.sortValue
          ? (a: Row<typeof features, T>, b: Row<typeof features, T>) =>
              column.sortValue!(a.original) - column.sortValue!(b.original)
          : (a: Row<typeof features, T>, b: Row<typeof features, T>, id: string) =>
              compare(a.getValue<string | number>(id), b.getValue<string | number>(id)),
      })),
    [columns],
  );

  const searchable = useMemo(
    () => new Set(columns.filter((column) => column.searchable).map((column) => column.id)),
    [columns],
  );

  const table = useTable({
    features,
    columns: columnDefs,
    data: held,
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
      const current = { pageIndex: readPage(latest.current) - 1, pageSize: PAGE_SIZE };
      const next = typeof updater === "function" ? updater(current) : updater;
      update((address) => {
        if (next.pageIndex > 0) address.set("page", String(next.pageIndex + 1));
        else address.delete("page");
      });
    },
  });

  const matching = table.getFilteredRowModel().rows.length;
  const lastPage = Math.max(1, Math.ceil(matching / PAGE_SIZE));
  const visible = table.getRowModel().rows;

  // Deleting the last row on the last page, or an old link, can leave the address
  // past the end, where there'd be no rows and no paging to get back with.
  useEffect(() => {
    if (rows === undefined || page <= lastPage) return;
    update((address) => {
      if (lastPage > 1) address.set("page", String(lastPage));
      else address.delete("page");
    });
  });

  const cells = new Map(columns.map((column) => [column.id, column]));

  const buttonsFor = (row: T) => rowButtons(row, { onEdit, onDelete, rowAction, rowExtra });

  const hiddenNote: HiddenNote | null =
    hidden && !shown && hiddenCount > 0
      ? {
          allHidden: hidden.allHidden,
          matching: hiddenMatches > 0 ? hidden.hiddenMatch(hiddenMatches) : null,
          showLabel: `${hidden.label} ${noun}s`,
          onShow: () => showHidden(true),
        }
      : null;

  return (
    <div className="flex flex-col gap-2.5 px-5 pb-4">
      <div className="flex items-center gap-3">
        <SearchBox noun={noun} search={search} latest={latest} onChange={setSearch} ref={searchBox} />
        {hidden && <ShowHiddenBox label={hidden.label} count={hiddenCount} shown={shown} onChange={showHidden} />}
        {filters?.(update)}
      </div>

      <div className="panel p-2">
        <LoadFailed keeping={rows !== undefined} error={error} onRetry={onRetry} />
        <NoRows
          noun={noun}
          rows={rows}
          error={error}
          matching={matching}
          searching={search !== ""}
          filtered={filtered}
          emptyFilter={emptyFilter}
          hiddenNote={hiddenNote}
          addLabel={addLabel}
          emptyMessage={emptyMessage}
          onAdd={onAdd}
          onClear={clearSearch}
        />

        {matching > 0 && (
          <table className="w-full table-fixed border-separate border-spacing-0">
            <thead>
              <tr>
                {table.getHeaderGroups()[0].headers.map((header) => {
                  const column = cells.get(header.column.id)!;
                  const sorted = header.column.getIsSorted();
                  return (
                    <th
                      key={header.id}
                      scope="col"
                      aria-sort={sorted === "asc" ? "ascending" : sorted === "desc" ? "descending" : undefined}
                      className={`h-9 px-2.5 text-[13px] font-semibold ${column.numeric ? "text-right" : "text-left"} ${column.width ?? ""}`}
                    >
                      <button
                        type="button"
                        onClick={() => toggleSort(column.id)}
                        className={`inline-flex items-center gap-1 rounded ${column.numeric ? "flex-row-reverse" : ""}`}
                      >
                        {column.header}
                        {sorted === "asc" && <ArrowUp size={13} aria-hidden="true" />}
                        {sorted === "desc" && <ArrowDown size={13} aria-hidden="true" />}
                      </button>
                    </th>
                  );
                })}
                {onEdit && (
                  <th scope="col" className={rowExtra ? "w-[116px]" : "w-[84px]"}>
                    <span className="sr-only">Actions</span>
                  </th>
                )}
              </tr>
            </thead>
            <tbody>
              {visible.map((row) => (
                <TableRow
                  key={row.id}
                  row={row}
                  cells={cells}
                  href={rowHref(row.original)}
                  name={rowName(row.original)}
                  buttons={buttonsFor(row.original)}
                  onLeaveWithFocus={focusSearchBox}
                />
              ))}
            </tbody>
          </table>
        )}

        {matching > PAGE_SIZE && (
          <Pager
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
