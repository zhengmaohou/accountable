import { Dialog } from "radix-ui";
import { Link } from "react-router";

import { LoadFailed } from "../components/LoadFailed";
import { formatDate } from "../lib/dates";
import { price } from "../lib/money";
import { plural } from "../lib/words";
import { changeTo, type Behind } from "./figures";
import { useEntries, type Entry, type Stop } from "./queries";

/** What happened, for each kind of entry and event the books post (Z15). */
const EVENTS: Record<string, string> = {
  invoice_issued: "Invoice issued",
  invoice_voided: "Invoice voided",
  payment_recorded: "Payment recorded",
  payment_deleted: "Payment deleted",
  bill_added: "Bill added",
  bill_changed: "Bill changed",
  bill_deleted: "Bill deleted",
  bill_payment_paid: "Bill paid",
  bill_payment_changed: "Bill changed",
  bill_payment_unpaid: "Bill marked unpaid",
  bill_payment_deleted: "Bill deleted",
  opening_balance_set: "Opening balance set",
  opening_balance_changed: "Opening balance changed",
  opening_balance_removed: "Opening balance cleared",
};

/** The page of the record an entry came from. The settings have no id. */
function address({ type, id }: Entry["record"]) {
  return type === "settings" ? "/settings" : `/${type}s/${id}`;
}

function Row({ entry, behind }: { entry: Entry; behind: Behind }) {
  return (
    <li className="flex items-start gap-4 py-2.5">
      <span className="w-[92px] flex-none text-muted">{formatDate(entry.entry_date)}</span>
      <div className="min-w-0 flex-1">
        <div>{EVENTS[`${entry.kind}_${entry.event}`] ?? entry.event}</div>
        <Link to={address(entry.record)} className="font-medium break-words">
          {entry.label}
        </Link>
        {entry.created_by && <div className="text-[13px] leading-[18px] text-muted">{entry.created_by.name}</div>}
      </div>
      <span className="num flex-none font-medium">{price(changeTo(entry, behind))}</span>
    </li>
  );
}

function Listed({ behind, stop }: { behind: Behind; stop: Stop }) {
  const read = useEntries(behind.accounts, stop.on);
  const pages = read.data?.pages;
  const total = pages?.at(-1)?.total;
  // A save between two pages can move an entry from one to the next, so each is listed once.
  const entries = [...new Map(pages?.flatMap((page) => page.entries).map((entry) => [entry.id, entry])).values()];
  return (
    <>
      <p className="mt-2 flex items-baseline gap-3">
        <span className="num text-[20px] leading-7 font-medium">{price(behind.amount(stop))}</span>
        {total !== undefined && <span className="text-muted">{plural(total, "entry")}</span>}
      </p>
      <div className="-mx-6 min-h-0 flex-1 overflow-y-auto px-6 [scrollbar-color:var(--color-line)_transparent] [scrollbar-width:thin]">
        {/* Keeps the list read before (N6, Z20). A failed Show more says so beside its button. */}
        <LoadFailed
          keeping={pages !== undefined}
          error={read.isFetchNextPageError ? null : read.error}
          onRetry={() => void read.refetch()}
        />
        {total === 0 && <p className="mt-4">No entries up to {formatDate(stop.on)}.</p>}
        <ul className="divide-y divide-grid">
          {entries.map((entry) => (
            <Row key={entry.id} entry={entry} behind={behind} />
          ))}
        </ul>
        {read.hasNextPage && (
          <div className="mt-2 flex flex-col items-center gap-1.5">
            {read.isFetchNextPageError && (
              <p role="alert" className="text-[13px] leading-[18px] text-muted">
                Couldn't load more.
              </p>
            )}
            <button
              type="button"
              className="btn btn-secondary"
              disabled={read.isFetchingNextPage}
              onClick={() => void read.fetchNextPage()}
            >
              Show more
            </button>
          </div>
        )}
      </div>
    </>
  );
}

type Props = {
  behind: Behind;
  stop: Stop;
  onClose: () => void;
  /** Puts focus back on the figure, which Radix can't, since no Dialog.Trigger opened it. */
  onCloseFocus: () => void;
};

/** The entries behind a figure or a total, up to the day shown (Z14 to Z16). */
export function EntriesDialog({ behind, stop, onClose, onCloseFocus }: Props) {
  return (
    <Dialog.Root open onOpenChange={(open) => !open && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 grid animate-fade-in place-items-center bg-veil p-6">
          <Dialog.Content
            aria-describedby={undefined}
            onCloseAutoFocus={(event) => {
              event.preventDefault();
              onCloseFocus();
            }}
            className="flex max-h-[min(640px,calc(100vh-48px))] w-full max-w-[560px] flex-col rounded-panel bg-raised p-6 shadow-(--shadow-dialog)"
          >
            <Dialog.Title className="text-[20px] leading-7 font-semibold">
              {behind.title} up to {formatDate(stop.on)}
            </Dialog.Title>
            <Listed behind={behind} stop={stop} />
            <div className="mt-5 flex justify-end">
              <Dialog.Close className="btn btn-secondary">Close</Dialog.Close>
            </div>
          </Dialog.Content>
        </Dialog.Overlay>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
