import { Dialog } from "radix-ui";
import { useState, type ReactNode } from "react";
import { Link } from "react-router";

import { formatDate, formatMonth } from "../lib/dates";
import { money, price } from "../lib/money";
import type { Expected, ExpectedDocument, LikelyItem, Month } from "./queries";

type Props = {
  month: Month;
  /** The current month, where only the rest of it is still expected. */
  current: boolean;
  /** The month's own, which only a finished month has none of. */
  expected: Expected;
  likely: boolean;
  onClose: () => void;
};

/** What's behind a month's expected figures: invoices, bills and, while they show, likely deals and drafts (CF16). */
export function ExpectedDialog({ month, current, expected, likely, onClose }: Props) {
  const when = `${current ? "the rest of " : ""}${formatMonth(month.key)}`;
  // The month that was pressed. Radix only gives the focus back by itself to a trigger of its own.
  const [opener] = useState(() => document.activeElement);
  const nothing = expected.invoices.length + expected.bills.length + (likely ? expected.likely.length : 0) === 0;
  return (
    <Dialog.Root open onOpenChange={(open) => !open && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 grid animate-fade-in place-items-center bg-veil p-6">
          <Dialog.Content
            aria-describedby={undefined}
            onCloseAutoFocus={(event) => {
              event.preventDefault();
              if (opener instanceof HTMLElement) opener.focus();
            }}
            className="flex max-h-[calc(100vh-48px)] w-full max-w-[660px] flex-col rounded-panel bg-raised p-6 shadow-(--shadow-dialog)"
          >
            <Dialog.Title className="text-[20px] leading-7 font-semibold">Expected in {when}</Dialog.Title>
            <div className="mt-4 -mr-2 min-h-0 overflow-y-auto pr-2 [scrollbar-color:var(--color-line)_transparent] [scrollbar-width:thin]">
              {nothing ? (
                <p>Nothing is expected in {when}.</p>
              ) : (
                // One set of columns for every group, so they line up from one to the next.
                <div className="grid grid-cols-[fit-content(45%)_minmax(0,1fr)_auto] gap-x-4 gap-y-5">
                  <Group
                    name="Money in"
                    total={month.expected_in_cents}
                    items={expected.invoices}
                    row={documentRow("/invoices")}
                  />
                  <Group
                    name="Money out"
                    total={month.expected_out_cents}
                    items={expected.bills}
                    row={documentRow("/bills")}
                  />
                  {likely && (
                    <Group
                      name="Likely deals and drafts"
                      total={month.likely_cents}
                      items={expected.likely}
                      row={likelyRow}
                    />
                  )}
                </div>
              )}
            </div>
            <div className="mt-6 flex justify-end">
              <Dialog.Close className="btn btn-secondary">Close</Dialog.Close>
            </div>
          </Dialog.Content>
        </Dialog.Overlay>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/** What one item's row says: a link, whose it is, and its dates. */
type Row = { key: string; to: string; name: ReactNode; whose: string | null; detail: ReactNode };
type GroupProps<Item> = { name: string; total: number; items: Item[]; row: (item: Item) => Row };

function Group<Item extends { cents: number }>({ name, total, items, row }: GroupProps<Item>) {
  return (
    <section aria-label={name} className="col-span-3 grid grid-cols-subgrid">
      <div className="col-span-3 flex items-baseline justify-between gap-3">
        <h3 className="text-[16px] leading-6 font-semibold">{name}</h3>
        <span className="num font-medium">{price(total)}</span>
      </div>
      {items.length === 0 ? (
        <p className="col-span-3 mt-1 text-muted">None expected.</p>
      ) : (
        <ul className="col-span-3 mt-1 grid grid-cols-subgrid">
          {items.map((item) => {
            const { key, to, name: linked, whose, detail } = row(item);
            return (
              <li key={key} className="col-span-3 grid grid-cols-subgrid py-1.5">
                <Link to={to} className="link max-w-full truncate justify-self-start rounded">
                  {linked}
                </Link>
                <span className="truncate">{whose}</span>
                <span className="num text-right">{price(item.cents)}</span>
                <span className="col-span-2 col-start-2 text-[13px] leading-[18px] text-muted">{detail}</span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function On({ word, date }: { word: string; date: string }) {
  return (
    <span className="whitespace-nowrap">
      {word} <span className="num">{formatDate(date)}</span>.
    </span>
  );
}

function documentRow(section: string) {
  return (item: ExpectedDocument): Row => ({
    key: String(item.id),
    to: `${section}/${item.id}`,
    name: <span className="num">{item.number}</span>,
    whose: item.organization,
    detail: (
      <>
        <On word="Due" date={item.due_on} /> <On word="Expected" date={item.expected_on} />
      </>
    ),
  });
}

function likelyRow(item: LikelyItem): Row {
  const expected = <On word="Expected" date={item.expected_on} />;
  if (item.kind === "draft") {
    return {
      key: `draft-${item.id}`,
      to: `/invoices/${item.id}`,
      name: "Draft invoice",
      whose: [item.name, item.organization].filter(Boolean).join(", "),
      detail: expected,
    };
  }
  return {
    key: `deal-${item.id}`,
    to: `/deals/${item.id}`,
    name: item.name,
    whose: item.organization,
    detail: (
      <>
        <On word="Closes" date={item.close_date} /> {expected}{" "}
        <span className="whitespace-nowrap">
          <span className="num">{money(item.value)}</span> at <span className="num">{item.probability}%</span>
        </span>
      </>
    ),
  };
}
