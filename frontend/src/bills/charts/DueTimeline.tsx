import { addDays, format, parseISO } from "date-fns";
import { Link } from "react-router";

import { niceTop } from "../../components/charts/axes";
import { ChartTooltip } from "../../components/charts/ChartTooltip";
import { formatDate, formatShortDate } from "../../lib/dates";
import { price, shortMoney } from "../../lib/money";
import type { Bill } from "../queries";

/** Today and the 30 days after (BL22). */
const DAYS = 31;
/** Every seventh day is named along the bottom. */
const MARK_EVERY = 7;
const AXIS_SHARES = [0.25, 0.5, 0.75, 1];
// One column for each day. The space at the right is the money axis's, whose figures sit inside the
// panel there, so no block runs under one.
const COLUMNS = "grid grid-cols-[repeat(31,minmax(0,1fr))] gap-x-0.5 pr-11";

function daysFrom(today: string): string[] {
  const first = parseISO(today);
  return Array.from({ length: DAYS }, (_, index) => format(addDays(first, index), "yyyy-MM-dd"));
}

/** The top of the money axis, in cents: a round figure in dollars at or above the fullest day. */
function axisTop(dayTotals: number[]): number {
  const fullest = Math.max(...dayTotals, 100);
  return niceTop(fullest / 100) * 100;
}

/** A block's height as a percentage of the axis, to four places, so the page's text stays short. */
function heightFor(cents: number, top: number): number {
  return Math.round((cents / top) * 1_000_000) / 10_000;
}

type BlockProps = { bill: Bill; top: number; tipOnRight: boolean };

/** One bill, as tall as its total. A link, so every bill on the timeline can be reached by keyboard. */
function Block({ bill, top, tipOnRight }: BlockProps) {
  const total = price(bill.total_cents);
  const due = formatDate(bill.due_date);
  return (
    <Link
      to={`/bills/${bill.id}`}
      aria-label={`${bill.organization_name}, bill ${bill.number}, ${total}, due ${due}`}
      style={{ height: `${heightFor(bill.total_cents, top)}%` }}
      // A bill too small to show at its true height keeps a smallest one, so it can still be seen and clicked.
      className="group relative block min-h-[6px] w-full flex-none rounded-[3px] bg-ink"
    >
      <div
        data-tooltip
        aria-hidden="true"
        className={`pointer-events-none absolute bottom-full z-10 mb-1.5 hidden w-max group-hover:block group-focus-visible:block ${tipOnRight ? "right-0" : "left-0"}`}
      >
        <ChartTooltip value={total} label={`${bill.organization_name}, bill ${bill.number}, due ${due}`} />
      </div>
    </Link>
  );
}

/**
 * The unpaid bills due from today to 30 days on, each a block in its due date's column,
 * as tall as its total on the money axis. Bills due the same day stack (BL22).
 */
export function DueTimeline({ today, bills }: { today: string; bills: Bill[] }) {
  const days = daysFrom(today);
  const dueOn = new Map(days.map((day) => [day, bills.filter((bill) => bill.due_date === day)]));
  const top = axisTop([...dueOn.values()].map((due) => due.reduce((sum, bill) => sum + bill.total_cents, 0)));

  return (
    <div className="flex min-h-0 flex-1 flex-col pt-3">
      <div className="relative min-h-0 flex-1">
        <div data-testid="money-axis" aria-hidden="true">
          {AXIS_SHARES.map((share) => (
            <div
              key={share}
              className="absolute inset-x-0 border-t border-grid text-right"
              style={{ bottom: `${share * 100}%` }}
            >
              <span className="num absolute right-0 bottom-0.5 text-[12px] leading-4 font-medium">
                {shortMoney((top * share) / 100)}
              </span>
            </div>
          ))}
        </div>
        <div className={`absolute inset-0 ${COLUMNS}`}>
          {days.map((day, index) => (
            // The column is drawn from the bottom up, and read in the order the bills came: by due date.
            <div key={day} data-day={day} className="flex flex-col-reverse gap-0.5">
              {dueOn.get(day)!.map((bill) => (
                <Block key={bill.id} bill={bill} top={top} tipOnRight={index > DAYS / 2} />
              ))}
            </div>
          ))}
        </div>
      </div>
      <div data-testid="day-marks" aria-hidden="true" className={`${COLUMNS} h-6 flex-none pt-1.5`}>
        {days.map((day, index) => (
          <span key={day} className="num text-[12px] leading-4 whitespace-nowrap">
            {index % MARK_EVERY === 0 && (index === 0 ? "Today" : formatShortDate(day))}
          </span>
        ))}
      </div>
    </div>
  );
}
