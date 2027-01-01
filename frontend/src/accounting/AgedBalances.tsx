import { format, isValid, parseISO } from "date-fns";
import { ChevronDown, ChevronRight } from "lucide-react";
import { Fragment, useEffect, useRef, useState, type RefObject } from "react";
import { Link } from "react-router";

import { LATE_PARTS, latePart, type LatePart } from "../components/charts/lateParts";
import { useSize } from "../components/charts/useSize";
import { EmptyState } from "../components/EmptyState";
import { LoadFailed } from "../components/LoadFailed";
import { formatDate } from "../lib/dates";
import { price, type CentsSum } from "../lib/money";
import { useAddress } from "../lib/useAddress";
import { useToday } from "../lib/useToday";
import { AgedBar, barScale, type BarScale } from "./AgedBar";
import { ReportHeader } from "./pages/Accounting";
import { useAgedBalances, type AgedBalancesReply, type AgedOrganization, type Side } from "./queries";

type Words = {
  view: string;
  organization: string;
  /** Where a record's number leads. */
  records: string;
  dated: string;
  none: string;
  noneThen: (day: string) => string;
};

const SIDES: Record<Side, Words> = {
  customers: {
    view: "Customers owe us",
    organization: "Customer",
    records: "/invoices",
    dated: "Issued",
    none: "Nothing owed to us.",
    noneThen: (day) => `Nothing was owed to us on ${day}.`,
  },
  suppliers: {
    view: "We owe suppliers",
    organization: "Supplier",
    records: "/bills",
    dated: "Billed",
    none: "We owe nothing.",
    noneThen: (day) => `We owed nothing on ${day}.`,
  },
};

/** The columns: the name, the bar, the five parts and the total. */
const COLUMNS = LATE_PARTS.length + 3;

/**
 * The earlier day a date names, or null for today's balances: for none, today itself, a later
 * day, or anything that isn't a real day. A year still being typed, such as 0002, isn't one.
 */
function earlierDay(value: string | null, today: string): string | null {
  if (value === null || !/^[1-9]\d{3}-\d{2}-\d{2}$/.test(value)) return null;
  const day = parseISO(value);
  return isValid(day) && format(day, "yyyy-MM-dd") === value && value < today ? value : null;
}

type DateBoxProps = {
  today: string;
  /** The day in the address, or today. */
  shown: string;
  /** The newest address asked for, which may not have landed yet. */
  latest: RefObject<URLSearchParams>;
  onChange: (day: string) => void;
};

function DateBox({ today, shown, latest, onChange }: DateBoxProps) {
  // As the tables' search box does, it keeps its own value, and follows the address only when
  // something else changed it, such as back, forward or a new day.
  const box = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const input = box.current;
    if (input && input.value !== shown && shown === (latest.current.get("date") ?? today)) input.value = shown;
  }, [shown, today, latest]);

  return (
    <label className="flex items-center gap-2 font-semibold whitespace-nowrap">
      Balances on
      <input
        ref={box}
        type="date"
        defaultValue={shown}
        max={today}
        onChange={(event) => onChange(event.target.value)}
        // A later day can be typed despite max, and isn't taken, so don't leave it showing.
        // Only on leaving the box, as a date still being typed can pass through one.
        onBlur={(event) => {
          if (event.target.value > today) event.target.value = latest.current.get("date") ?? today;
        }}
        className="input num w-[170px] bg-panel font-normal"
      />
    </label>
  );
}

function ViewSwitch({ side, onChoose }: { side: Side; onChoose: (side: Side) => void }) {
  return (
    <div role="group" aria-label="View" className="flex gap-1 rounded-control bg-panel p-1">
      {(Object.keys(SIDES) as Side[]).map((option) => (
        <button
          key={option}
          type="button"
          aria-pressed={option === side}
          onClick={() => onChoose(option)}
          className={`btn h-7 ${option === side ? "btn-primary" : "btn-secondary"}`}
        >
          {SIDES[option].view}
        </button>
      ))}
    </div>
  );
}

const AMOUNT = "num px-2.5 text-right text-[13px] whitespace-nowrap";

/** The five parts' amounts, then the total, as an organization's row and the totals row show them. */
function Amounts({ parts, total }: { parts: Record<LatePart, CentsSum>; total: CentsSum }) {
  return (
    <>
      {LATE_PARTS.map((part) => (
        <td key={part.key} className={`${AMOUNT} ${parts[part.key] === "0" ? "text-muted" : ""}`}>
          {price(BigInt(parts[part.key]))}
        </td>
      ))}
      <td className={`${AMOUNT} rounded-r-[10px] font-semibold`}>{price(BigInt(total))}</td>
    </>
  );
}

function OpenItems({ side, organization }: { side: Side; organization: AgedOrganization }) {
  const { records, dated } = SIDES[side];
  return (
    <div className="pt-1 pr-2.5 pb-3 pl-9">
      <Link to={`/organizations/${organization.id}`} className="link text-[13px] font-semibold">
        Organization's page
      </Link>
      <ul aria-label={`Open with ${organization.name}`} className="mt-1">
        {organization.items.map((item) => (
          <li
            key={item.id}
            className="grid h-8 grid-cols-[minmax(0,1fr)_170px_150px_90px_120px_150px] content-center items-baseline gap-3 text-[13px]"
          >
            <span className="truncate">
              <Link to={`${records}/${item.id}`} className="link num">
                {item.number}
              </Link>
            </span>
            <span>
              {dated} <span className="num">{formatDate(item.issued_on)}</span>
            </span>
            <span>
              Due <span className="num">{formatDate(item.due_date)}</span>
            </span>
            <span className="text-right">
              {item.days_past_due > 0 && (
                <>
                  <span className="num">{item.days_past_due}</span> {item.days_past_due === 1 ? "day" : "days"}
                </>
              )}
            </span>
            <span>{latePart(item.part).name}</span>
            <span className="num text-right">{price(item.owed_cents)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

type OrganizationRowsProps = {
  side: Side;
  organization: AgedOrganization;
  scale: BarScale;
  open: boolean;
  onToggle: () => void;
};

/** An organization's row, and its open invoices or bills under it while it's open (J27, J28). */
function OrganizationRows({ side, organization, scale, open, onToggle }: OrganizationRowsProps) {
  const Chevron = open ? ChevronDown : ChevronRight;
  return (
    <>
      {/* The name's button is the keyboard's way in, and its click reaches the row. */}
      <tr onClick={onToggle} className="h-11 cursor-pointer hover:bg-page">
        <th scope="row" className="rounded-l-[10px] px-2.5 text-left font-medium">
          <button type="button" aria-expanded={open} className="flex w-full items-center gap-1.5 rounded text-left">
            <Chevron size={16} aria-hidden="true" className="flex-none text-muted" />
            <span className="truncate">{organization.name}</span>
          </button>
        </th>
        <td className="px-2.5">{scale.width > 0 && <AgedBar organization={organization} scale={scale} />}</td>
        <Amounts parts={organization.parts} total={organization.total} />
      </tr>
      {open && (
        <tr>
          <td colSpan={COLUMNS}>
            <OpenItems side={side} organization={organization} />
          </td>
        </tr>
      )}
    </>
  );
}

function Headings({ side, barRef }: { side: Side; barRef: RefObject<HTMLDivElement | null> }) {
  return (
    <>
      <colgroup>
        <col className="w-[230px]" />
        <col />
        {LATE_PARTS.map((part) => (
          <col key={part.key} className="w-[124px]" />
        ))}
        <col className="w-[140px]" />
      </colgroup>
      <thead>
        <tr className="h-10 text-[13px]">
          <th scope="col" className="px-2.5 text-left font-semibold">
            {SIDES[side].organization}
          </th>
          {/* The bars' column, whose width every row's bar is drawn to. */}
          <td className="px-2.5">
            <div ref={barRef} />
          </td>
          {LATE_PARTS.map((part) => (
            <th key={part.key} scope="col" className="px-2.5 text-right font-semibold whitespace-nowrap">
              <span
                aria-hidden="true"
                className={`mr-1.5 inline-block size-2.5 rounded-sm ${part.background}`}
                data-testid={`swatch-${part.key}`}
              />
              {part.name}
            </th>
          ))}
          <th scope="col" className="px-2.5 text-right font-semibold">
            Total
          </th>
        </tr>
      </thead>
    </>
  );
}

function BalancesTable({ side, balances }: { side: Side; balances: AgedBalancesReply }) {
  const { ref, size } = useSize();
  const [open, setOpen] = useState<ReadonlySet<number>>(new Set());
  const scale = barScale(balances.organizations, size.width);

  function toggle(id: number) {
    setOpen((before) => {
      const after = new Set(before);
      if (!after.delete(id)) after.add(id);
      return after;
    });
  }

  return (
    <div className="panel mx-5 mb-5 p-2">
      <table className="w-full table-fixed border-collapse">
        <Headings side={side} barRef={ref} />
        <tbody>
          {balances.organizations.map((organization) => (
            <Fragment key={organization.id}>
              <OrganizationRows
                side={side}
                organization={organization}
                scale={scale}
                open={open.has(organization.id)}
                onToggle={() => toggle(organization.id)}
              />
            </Fragment>
          ))}
          {/* Keeps a hovered last row, in the page color too, from running into the totals row. */}
          <tr aria-hidden="true">
            <td colSpan={COLUMNS} className="h-1" />
          </tr>
        </tbody>
        <tfoot>
          <tr className="h-11 bg-page">
            <th scope="row" className="rounded-l-[10px] px-2.5 text-left font-semibold">
              Total
            </th>
            <td />
            <Amounts parts={balances.parts} total={balances.total} />
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

function Balances({ side, balances, today }: { side: Side; balances: AgedBalancesReply; today: string }) {
  if (balances.organizations.length > 0) {
    // Keyed by the side, so changing the view closes every row.
    return <BalancesTable key={side} side={side} balances={balances} />;
  }
  const { none, noneThen } = SIDES[side];
  return (
    <div className="panel mx-5">
      <EmptyState message={balances.on < today ? noneThen(formatDate(balances.on)) : none} />
    </div>
  );
}

/** Accounting's Aged balances page: who owes what, and for how long, on today or an earlier day (J16 to J30). */
export function AgedBalances() {
  const { params, latest, update } = useAddress();
  const today = useToday();
  const side: Side = params.get("view") === "suppliers" ? "suppliers" : "customers";
  const asked = params.get("date");
  const date = earlierDay(asked, today);
  const balances = useAgedBalances(side, date);

  // Today's balances have no date in the address, so they follow the day, and a date that
  // can't be shown is dropped from it (J18).
  useEffect(() => {
    if (asked !== null && date === null) update((address) => address.delete("date"));
  });

  function chooseSide(chosen: Side) {
    update((address) => {
      if (chosen === "customers") address.delete("view");
      else address.set("view", chosen);
    });
  }

  function chooseDay(day: string) {
    // An emptied or half-typed date, or a later day, leaves the page as it was.
    if (day !== today && earlierDay(day, today) === null) return;
    update((address) => {
      if (day === today) address.delete("date");
      else address.set("date", day);
    });
  }

  return (
    <>
      <ReportHeader name="Aged balances" />
      <div className="flex items-center justify-between gap-4 px-5 pb-2.5">
        <ViewSwitch side={side} onChoose={chooseSide} />
        <DateBox today={today} shown={date ?? today} latest={latest} onChange={chooseDay} />
      </div>
      <LoadFailed
        error={balances.error}
        onRetry={() => void balances.refetch()}
        onPage
        keeping={balances.data !== undefined}
      />
      {balances.data && <Balances side={side} balances={balances.data} today={today} />}
      {balances.isPending && <div className="h-40" aria-busy="true" />}
    </>
  );
}
