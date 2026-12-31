import type { ReactNode } from "react";
import { Link } from "react-router";

import { LoadFailed } from "../components/LoadFailed";
import { price } from "../lib/money";
import { plural } from "../lib/words";
import { DueTimeline } from "./charts/DueTimeline";
import { SpendingChart } from "./charts/SpendingChart";
import { useMoney, type Figure, type Summary } from "./queries";

type StatProps = { to: string; label: string; figure: Figure; some: (count: number) => string; none: string };

/** One of the three figures, laid out like the dashboard's own: its label, its money and its count. */
function Stat({ to, label, figure, some, none }: StatProps) {
  return (
    <Link to={to} className="block rounded-control px-1.5">
      <span className="block text-[13px] leading-[18px] font-semibold">{label}</span>
      <span className="num block text-[24px] leading-[30px] font-medium tracking-[-0.02em]">
        {price(figure.total_cents)}
      </span>
      <span className="block text-[13px] leading-[18px] text-muted">
        {figure.count === 0 ? none : some(figure.count)}
      </span>
    </Link>
  );
}

/** What we owe, how much of it is overdue, and how much falls due in the next 30 days (BL21). */
function Figures({ money }: { money: Summary }) {
  return (
    <div className="panel flex flex-wrap gap-x-14 gap-y-2 p-3">
      <Stat
        to="/bills?status=unpaid"
        label="What we owe"
        figure={money.owed}
        some={(count) => plural(count, "unpaid bill")}
        none="No unpaid bills"
      />
      <Stat
        to="/bills?status=overdue"
        label="Overdue"
        figure={money.overdue}
        some={(count) => `${plural(count, "bill")} overdue`}
        none="None overdue"
      />
      {/* The Bills table has no filter for the 30 days, so this opens the unpaid bills, which hold them. */}
      <Stat
        to="/bills?status=unpaid"
        label="Due in the next 30 days"
        figure={money.due_soon}
        some={(count) => `${plural(count, "bill")} due`}
        none="None due"
      />
    </div>
  );
}

function ChartPanel({ name, children }: { name: string; children: ReactNode }) {
  return (
    <section aria-label={name} className="panel flex h-[320px] min-w-0 flex-col px-[18px] py-4">
      <h3 className="text-[16px] leading-6 font-semibold">{name}</h3>
      {children}
    </section>
  );
}

function ChartEmpty({ children }: { children: ReactNode }) {
  return <div className="flex min-h-0 flex-1 items-center justify-center px-6 text-center text-muted">{children}</div>;
}

/**
 * The dashboard's Money section, which App.tsx hands to the dashboard (H10). It reads its
 * own figures, so if they can't be read the dashboard's own part is unaffected (BL20).
 */
export function MoneySection() {
  const money = useMoney();
  const data = money.data;

  return (
    <section aria-label="Money" className="pb-4">
      <h2 className="px-6 pt-3 pb-2.5 text-[28px] leading-9 font-semibold">Money</h2>
      <LoadFailed onPage keeping={data !== undefined} error={money.error} onRetry={() => money.refetch()} />
      {data && (
        <div className="flex flex-col gap-3 px-5">
          <Figures money={data} />
          <div className="grid grid-cols-[minmax(0,0.45fr)_minmax(0,0.55fr)] gap-3">
            <ChartPanel name="Bills due in the next 30 days">
              {data.due.length > 0 ? (
                <DueTimeline today={data.today} bills={data.due} />
              ) : (
                <ChartEmpty>No bills due in the next 30 days.</ChartEmpty>
              )}
            </ChartPanel>
            <ChartPanel name="Spending by category">
              {data.months.some((month) => month.total_cents > 0) ? (
                <SpendingChart months={data.months} />
              ) : (
                <ChartEmpty>Spending will show here once you've added a bill.</ChartEmpty>
              )}
            </ChartPanel>
          </div>
        </div>
      )}
    </section>
  );
}
