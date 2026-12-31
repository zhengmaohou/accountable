import { format, parseISO } from "date-fns";
import type { ReactNode } from "react";
import { Link } from "react-router";

import { price } from "../lib/money";
import { plural } from "../lib/words";
import { LoadFailed } from "./LoadFailed";

// The panels of the dashboard's Money section. Invoices and bills each fill one side of it and never
// import each other, so what makes the two sides match is here (H10).

type Reading<Data> = { data: Data | undefined; error: unknown; refetch: () => unknown };

/** One side of the section: its panels one above the other, or why they can't be shown. */
export function MoneySide<Data>({
  reading,
  children,
}: {
  reading: Reading<Data>;
  children: (data: Data) => ReactNode;
}) {
  const { data, error, refetch } = reading;
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <LoadFailed onPage="column" keeping={data !== undefined} error={error} onRetry={() => refetch()} />
      {data !== undefined && children(data)}
    </div>
  );
}

/** Every panel is the same height, so the two sides line up. */
function MoneyPanel({ name, children }: { name: string; children: ReactNode }) {
  return (
    <section aria-label={name} className="panel flex h-[340px] min-w-0 flex-col px-[18px] py-4">
      <h3 className="text-[16px] leading-6 font-semibold">{name}</h3>
      {children}
    </section>
  );
}

const HEADLINE = "num text-[24px] leading-[30px] font-medium tracking-[-0.02em]";
const ASIDE = "ml-auto text-[13px] whitespace-nowrap text-muted";

type Owed = { cents: number; count: number };

type OwedPanelProps = {
  name: string;
  /** What the money is owed on: an invoice or a bill. */
  noun: string;
  owed: Owed;
  owedTo: string;
  overdue: Owed;
  overdueTo: string;
  children: ReactNode;
};

/** What one side owes the other: the total, how much of it is overdue, and on how many, over a chart of when. */
export function OwedPanel({ name, noun, owed, owedTo, overdue, overdueTo, children }: OwedPanelProps) {
  return (
    <MoneyPanel name={name}>
      <div className="flex flex-wrap items-baseline gap-x-4">
        <Link to={owedTo} className={`${HEADLINE} rounded`}>
          {price(owed.cents)}
        </Link>
        {overdue.count > 0 && (
          <Link to={overdueTo} className="link rounded">
            <span className="num">{price(overdue.cents)}</span> overdue on {plural(overdue.count, noun)}
          </Link>
        )}
        {overdue.count === 0 && owed.count > 0 && <span className="text-muted">None overdue</span>}
        <span className={ASIDE}>{owed.count === 0 ? `No unpaid ${noun}s` : plural(owed.count, `unpaid ${noun}`)}</span>
      </div>
      {children}
    </MoneyPanel>
  );
}

/** The heading of the chart in an OwedPanel, with what it adds up to beside it. */
export function OwedChartHeading({ name, children }: { name: string; children?: ReactNode }) {
  return (
    <div className="mt-3 flex items-baseline gap-3 text-[13px] leading-[18px]">
      <h4 className="font-semibold">{name}</h4>
      {children}
    </div>
  );
}

type Month = { key: string; cents: number };

/** The month a key such as 2026-10 names, in full. */
function monthName({ key }: Month) {
  return format(parseISO(`${key}-01`), "MMMM");
}

/** This month's money, with last month's beside it rather than a percentage change (H2), over a chart of the last 12. */
export function MonthsPanel({ name, months, children }: { name: string; months: Month[]; children: ReactNode }) {
  const [lastMonth, thisMonth] = months.slice(-2);
  return (
    <MoneyPanel name={name}>
      <div className="flex flex-wrap items-baseline gap-x-4">
        <span data-testid="this-month">
          <span className={`${HEADLINE} mr-1`}>{price(thisMonth.cents)}</span> in {monthName(thisMonth)}
        </span>
        <span className={ASIDE} data-testid="last-month">
          {monthName(lastMonth)} <span className="num">{price(lastMonth.cents)}</span>
        </span>
      </div>
      {children}
    </MoneyPanel>
  );
}

/** What stands in a chart's place when there's nothing to draw. */
export function ChartEmpty({ children }: { children: ReactNode }) {
  return <p className="grid min-h-0 flex-1 place-items-center px-6 text-center text-muted">{children}</p>;
}
