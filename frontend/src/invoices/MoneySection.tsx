import { format, parseISO } from "date-fns";
import { Link } from "react-router";
import {
  Bar,
  BarChart,
  CartesianGrid,
  LabelList,
  Rectangle,
  Tooltip,
  XAxis,
  YAxis,
  type BarShapeProps,
} from "recharts";

import { AXIS_TEXT as CHART_AXIS_TEXT, niceTop } from "../components/charts/axes";
import { ChartTooltip } from "../components/charts/ChartTooltip";
import { useSize } from "../components/charts/useSize";
import { LoadFailed } from "../components/LoadFailed";
import { price, shortMoney } from "../lib/money";
import { plural } from "../lib/words";
import { useMoney, type LateBlock, type Money, type MonthPaid } from "./queries";

// How late the money is, in the brand's five colors in the brand's order. Each block names its days, so the
// color never carries the meaning alone (IN30).
const LATE: Record<LateBlock["block"], { name: string; fill: string; ink: string }> = {
  not_due: { name: "Not yet due", fill: "var(--color-sea-green)", ink: "var(--color-midnight)" },
  "1_30": { name: "1 to 30 days", fill: "var(--color-marigold)", ink: "var(--color-midnight)" },
  "31_60": { name: "31 to 60 days", fill: "var(--color-coral)", ink: "var(--color-midnight)" },
  "61_90": { name: "61 to 90 days", fill: "var(--color-cerulean)", ink: "var(--color-white)" },
  over_90: { name: "Over 90 days", fill: "var(--color-raspberry)", ink: "var(--color-white)" },
};

const AXIS_TEXT = { ...CHART_AXIS_TEXT, fill: "var(--color-muted)" };
const MARGIN = { top: 32, right: 6, bottom: 24, left: 44 };

/** The month a key such as 2026-10 names, in full. */
function monthName(key: string) {
  return format(parseISO(`${key}-01`), "MMMM");
}

/**
 * The invoices' part of the dashboard's Money section, below the sales charts: what customers owe, how
 * much of it is overdue and how late, and the payments received in each of the last 12 months (IN29 to
 * IN32). The dashboard draws the section and its heading, which the bills' part shares (H10). Its figures
 * arrive in one reply from the invoices' own route, and are read again when the day changes.
 */
function MoneySection() {
  const money = useMoney();
  return (
    <div>
      <LoadFailed onPage keeping={money.data !== undefined} error={money.error} onRetry={() => money.refetch()} />
      {money.data && (
        <div className="grid grid-cols-[minmax(0,3fr)_minmax(0,2fr)] gap-3 px-5">
          <CustomersOwe money={money.data} />
          <PaymentsReceived months={money.data.months} />
        </div>
      )}
    </div>
  );
}

function CustomersOwe({ money }: { money: Money }) {
  return (
    <section aria-label="Customers owe" className="panel flex min-w-0 flex-col gap-3 px-[18px] py-4">
      <h3 className="text-[16px] leading-6 font-semibold">Customers owe</h3>
      <div className="flex items-baseline gap-4">
        <Link to="/invoices" className="num rounded text-[24px] leading-[30px] font-medium tracking-[-0.02em]">
          {price(money.owed_cents)}
        </Link>
        {money.overdue_count > 0 && (
          <Link to="/invoices?status=overdue" className="link">
            <span className="num">{price(money.overdue_cents)}</span> overdue on{" "}
            {plural(money.overdue_count, "invoice")}
          </Link>
        )}
      </div>
      {money.owed_cents === 0 ? <p className="text-muted">Nothing is owed.</p> : <LateBand late={money.late} />}
    </section>
  );
}

/**
 * Five blocks sized by amount, which all always show. An empty one keeps a small width (IN30).
 * A block is never narrower than what it says, so an amount is never cut short or pressed against
 * its edge, however small its share. If the five ever can't fit side by side, the band wraps
 * rather than spill out of its panel.
 */
function LateBand({ late }: { late: LateBlock[] }) {
  return (
    <div className="flex min-w-0 flex-wrap gap-0.5">
      {late.map(({ block, cents, count }) => (
        <div
          key={block}
          data-testid={`late-${block}`}
          style={{ flexGrow: cents, flexShrink: 1, flexBasis: 0, background: LATE[block].fill, color: LATE[block].ink }}
          className="h-[76px] min-w-max rounded-sm px-2.5 py-2 whitespace-nowrap first:rounded-l-[10px] last:rounded-r-[10px]"
        >
          <div className="min-w-[84px]">
            <div className="text-[14px] leading-[18px] font-semibold">{LATE[block].name}</div>
            <div className="num text-[15px] leading-5 font-medium">{price(cents)}</div>
            <div className="text-[13px] leading-[18px] font-medium">{plural(count, "invoice")}</div>
          </div>
        </div>
      ))}
    </div>
  );
}

/** This month's payments, with last month's beside them rather than a percentage change, over a bar for each month (IN31). */
function PaymentsReceived({ months }: { months: MonthPaid[] }) {
  const [lastMonth, thisMonth] = months.slice(-2);
  const any = months.some((month) => month.cents > 0);
  return (
    <section aria-label="Payments received" className="panel flex min-h-[240px] min-w-0 flex-col px-[18px] py-4">
      <h3 className="text-[16px] leading-6 font-semibold">Payments received</h3>
      <div className="flex items-baseline gap-2">
        <span className="num text-[24px] leading-[30px] font-medium tracking-[-0.02em]" data-testid="paid-this-month">
          {price(thisMonth.cents)}
        </span>
        <span>in {monthName(thisMonth.key)}</span>
        <span className="ml-auto text-[13px] whitespace-nowrap text-muted" data-testid="paid-last-month">
          {monthName(lastMonth.key)} <span className="num">{price(lastMonth.cents)}</span>
        </span>
      </div>
      {any ? (
        <PaymentsChart months={months} />
      ) : (
        <p className="grid flex-1 place-items-center text-muted">Payments will show here once you record some.</p>
      )}
    </section>
  );
}

type Paid = MonthPaid & { dollars: number };
type TipProps = { active?: boolean; payload?: { payload: Paid }[]; current: string };

function Tip({ active, payload, current }: TipProps) {
  const month = payload?.[0]?.payload;
  if (!active || !month) return null;
  return (
    <ChartTooltip value={price(month.cents)} label={month.key === current ? `${month.label} so far` : month.label} />
  );
}

/** Thin bars in ink, the current month in the soft bar color and labeled "so far", on a money axis. */
function PaymentsChart({ months }: { months: MonthPaid[] }) {
  const { ref, size } = useSize();
  const last = months.length - 1;
  const bars: Paid[] = months.map((month) => ({ ...month, dollars: month.cents / 100 }));
  const top = niceTop(Math.max(...bars.map((month) => month.dollars)));

  function soFar({ y = 0, index }: { y?: number | string; index?: number }) {
    if (index !== last) return null;
    return (
      <text
        x={size.width - MARGIN.right}
        y={Number(y) - 10}
        textAnchor="end"
        style={{ ...AXIS_TEXT, fill: "var(--color-ink)", fontWeight: 500 }}
      >
        so far
      </text>
    );
  }

  return (
    <>
      <div
        ref={ref}
        role="img"
        aria-label={`Payments received per month for the last 12 months, with ${price(months[last].cents)} so far this month`}
        className="min-h-0 flex-1"
      >
        {size.width > 0 && size.height > 0 && (
          <BarChart
            width={size.width}
            height={size.height}
            data={bars}
            margin={{ top: MARGIN.top, right: MARGIN.right, bottom: 0, left: 0 }}
            barCategoryGap="20%"
          >
            <CartesianGrid vertical={false} stroke="var(--color-grid)" horizontalValues={[top / 2, top]} />
            <XAxis
              dataKey="label"
              ticks={months.filter((_month, index) => (last - index) % 2 === 0).map((month) => month.label)}
              interval={0}
              axisLine={false}
              tickLine={false}
              tick={AXIS_TEXT}
              height={MARGIN.bottom}
            />
            <YAxis
              width={MARGIN.left}
              domain={[0, top]}
              ticks={[top / 2, top]}
              tickFormatter={shortMoney}
              axisLine={false}
              tickLine={false}
              tick={AXIS_TEXT}
            />
            <Tooltip content={<Tip current={months[last].key} />} cursor={{ fill: "var(--color-page)" }} />
            <Bar
              dataKey="dollars"
              barSize={13}
              radius={[4, 4, 0, 0]}
              isAnimationActive={false}
              shape={(props: BarShapeProps) => (
                <Rectangle {...props} fill={props.index === last ? "var(--color-bar-soft)" : "var(--color-ink)"} />
              )}
            >
              <LabelList dataKey="dollars" content={soFar} />
            </Bar>
          </BarChart>
        )}
      </div>
      {/* The figures behind the chart, for anyone who can't see it. */}
      <table className="sr-only">
        <caption>Payments received in each of the last 12 months</caption>
        <thead>
          <tr>
            <th scope="col">Month</th>
            <th scope="col">Payments received</th>
          </tr>
        </thead>
        <tbody>
          {months.map((month, index) => (
            <tr key={month.key}>
              <th scope="row">{index === last ? `${month.label} so far` : month.label}</th>
              <td>{price(month.cents)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

// What invoices adds to the dashboard: its part of the section named Money. App.tsx hands it over, so the
// dashboard never names this area (H10).
export const moneySection = { name: "Money", Section: MoneySection };
