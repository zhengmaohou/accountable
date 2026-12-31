import { ChartEmpty, MoneySide, MonthsPanel, OwedChartHeading, OwedPanel } from "../components/MoneyPanels";
import { LateColumns } from "./charts/LateColumns";
import { PaymentsChart } from "./charts/PaymentsChart";
import { useMoney, type Money, type MonthPaid } from "./queries";

/**
 * The customers' side of the dashboard's Money section: what they owe, how much of it is overdue and how
 * late, and the payments received in each of the last 12 months (IN29 to IN32). The dashboard draws the
 * section and its heading, with the suppliers' side beside this one (H10). Its figures arrive in one reply
 * from the invoices' own route, and are read again when the day changes.
 */
function MoneySection() {
  return (
    <MoneySide reading={useMoney()}>
      {(money) => (
        <>
          <CustomersOwe money={money} />
          <PaymentsReceived months={money.months} />
        </>
      )}
    </MoneySide>
  );
}

function CustomersOwe({ money }: { money: Money }) {
  return (
    <OwedPanel
      name="Customers owe us"
      noun="invoice"
      owed={{ cents: money.owed_cents, count: money.late.reduce((sum, { count }) => sum + count, 0) }}
      owedTo="/invoices"
      overdue={{ cents: money.overdue_cents, count: money.overdue_count }}
      overdueTo="/invoices?status=overdue"
    >
      {money.owed_cents === 0 ? (
        <ChartEmpty>Nothing is owed.</ChartEmpty>
      ) : (
        <>
          <OwedChartHeading name="How late it is" />
          <LateColumns late={money.late} />
        </>
      )}
    </OwedPanel>
  );
}

function PaymentsReceived({ months }: { months: MonthPaid[] }) {
  return (
    <MonthsPanel name="Payments received" months={months}>
      {months.some((month) => month.cents > 0) ? (
        <PaymentsChart months={months} />
      ) : (
        <ChartEmpty>Payments will show here once you record some.</ChartEmpty>
      )}
    </MonthsPanel>
  );
}

// What invoices adds to the dashboard: its side of the section named Money. App.tsx hands it over, so the
// dashboard never names this area (H10).
export const moneySection = { name: "Money", Section: MoneySection };
