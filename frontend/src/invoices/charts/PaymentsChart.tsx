import { Bar, LabelList, Rectangle, type BarShapeProps } from "recharts";

import { ChartTooltip } from "../../components/charts/ChartTooltip";
import { BAR_WIDTH, MonthlyBars, soFarOn } from "../../components/charts/MonthlyBars";
import { price } from "../../lib/money";
import type { MonthPaid } from "../queries";

// As much as the spending chart beside it keeps for its legend and its label, so the two plots line up.
const TOP = 44;

type TipProps = { active?: boolean; payload?: { payload: MonthPaid }[]; current: string };

function Tip({ active, payload, current }: TipProps) {
  const month = payload?.[0]?.payload;
  if (!active || !month) return null;
  return (
    <ChartTooltip value={price(month.cents)} label={month.key === current ? `${month.label} so far` : month.label} />
  );
}

/** Payments received in each of the last 12 months, in ink, with the current month in the soft bar color (IN31). */
export function PaymentsChart({ months }: { months: MonthPaid[] }) {
  const last = months.length - 1;
  return (
    <>
      <MonthlyBars
        months={months}
        best={Math.max(...months.map((month) => month.cents))}
        description={`Payments received per month for the last 12 months, with ${price(months[last].cents)} so far this month`}
        top={TOP}
        tip={<Tip current={months[last].key} />}
      >
        <Bar
          dataKey="cents"
          barSize={BAR_WIDTH}
          radius={[4, 4, 0, 0]}
          isAnimationActive={false}
          shape={(props: BarShapeProps) => (
            <Rectangle {...props} fill={props.index === last ? "var(--color-bar-soft)" : "var(--color-ink)"} />
          )}
        >
          <LabelList dataKey="cents" content={soFarOn(last)} />
        </Bar>
      </MonthlyBars>
      <PaymentsTable months={months} />
    </>
  );
}

/** The figures behind the chart, for anyone who can't see it. */
function PaymentsTable({ months }: { months: MonthPaid[] }) {
  return (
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
            <th scope="row">{index === months.length - 1 ? `${month.label} so far` : month.label}</th>
            <td>{price(month.cents)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
