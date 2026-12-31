import { Link } from "react-router";

import { ChartEmpty, MoneySide, MonthsPanel, OwedChartHeading, OwedPanel } from "../components/MoneyPanels";
import { price } from "../lib/money";
import { plural } from "../lib/words";
import { DueTimeline } from "./charts/DueTimeline";
import { SpendingChart } from "./charts/SpendingChart";
import { useMoney, type Figure, type MonthSpending, type Summary } from "./queries";

const UNPAID_BILLS = "/bills?status=unpaid";

/**
 * The suppliers' side of the dashboard's Money section, which App.tsx hands to the dashboard: what we owe,
 * the bills due in the next 30 days, and what we've spent (BL20). The dashboard draws the section and its
 * heading, with the customers' side beside this one (H10). It reads its own figures, so if they can't be
 * read the rest of the dashboard is unaffected.
 */
export function MoneySection() {
  return (
    <MoneySide reading={useMoney()}>
      {(money) => (
        <>
          <WeOwe money={money} />
          <Spending months={money.months} />
        </>
      )}
    </MoneySide>
  );
}

function owedOn({ total_cents, count }: Figure) {
  return { cents: total_cents, count };
}

function WeOwe({ money }: { money: Summary }) {
  return (
    <OwedPanel
      name="We owe suppliers"
      noun="bill"
      owed={owedOn(money.owed)}
      owedTo={UNPAID_BILLS}
      overdue={owedOn(money.overdue)}
      overdueTo="/bills?status=overdue"
    >
      {money.due.length === 0 ? (
        <ChartEmpty>No bills due in the next 30 days.</ChartEmpty>
      ) : (
        <>
          <OwedChartHeading name="Due in the next 30 days">
            {/* The Bills table has no filter for the 30 days, so this opens the unpaid bills, which hold them. */}
            <Link to={UNPAID_BILLS} className="link rounded">
              <span className="num">{price(money.due_soon.total_cents)}</span> on {plural(money.due_soon.count, "bill")}
            </Link>
          </OwedChartHeading>
          <DueTimeline today={money.today} bills={money.due} />
        </>
      )}
    </OwedPanel>
  );
}

function Spending({ months }: { months: MonthSpending[] }) {
  return (
    <MonthsPanel
      name="Spending by category"
      months={months.map(({ month, total_cents }) => ({ key: month, cents: total_cents }))}
    >
      {months.some((month) => month.total_cents > 0) ? (
        <SpendingChart months={months} />
      ) : (
        <ChartEmpty>Spending will show here once you've added a bill.</ChartEmpty>
      )}
    </MonthsPanel>
  );
}
