import { Bar, LabelList, Rectangle, type BarShapeProps } from "recharts";

import { ChartTooltip } from "../../components/charts/ChartTooltip";
import { BAR_WIDTH, MonthlyBars, soFarOn } from "../../components/charts/MonthlyBars";
import { price } from "../../lib/money";
import { CategoryMark } from "../BillMarks";
import { CATEGORIES } from "../bills";
import type { MonthSpending } from "../queries";

/** The space over the bars for the so far label. */
const TOP = 22;
/** The panel's color shows between a bar's segments. */
const SEGMENT_GAP = 2;

/** The categories a month has spending in, in the list's order, which is bottom to top on its bar. */
function spentIn(month: MonthSpending) {
  return CATEGORIES.filter((category) => month[category.key] > 0);
}

type SegmentProps = BarShapeProps & { payload?: MonthSpending; categoryKey: string };

/** One category's part of a month's bar. The top one has rounded corners, and the rest leave a gap above them. */
function Segment({ payload, categoryKey, ...drawn }: SegmentProps) {
  const onTop = payload !== undefined && spentIn(payload).at(-1)?.key === categoryKey;
  const height = Math.max(Number(drawn.height) - (onTop ? 0 : SEGMENT_GAP), 0);
  const y = Number(drawn.y) + (Number(drawn.height) - height);
  return <Rectangle {...drawn} y={y} height={height} radius={onTop ? [4, 4, 0, 0] : 0} />;
}

type TipProps = { active?: boolean; payload?: { payload: MonthSpending }[]; current: string };

/** A month's total, and each category's part of it. */
function Tip({ active, payload, current }: TipProps) {
  const month = payload?.[0]?.payload;
  if (!active || !month) return null;
  return (
    <div data-testid="spending-tip">
      <ChartTooltip
        value={price(month.total_cents)}
        label={
          <>
            <div>{month.month === current ? `${month.label} so far` : month.label}</div>
            <ul className="mt-1 text-ink">
              {spentIn(month).map((category) => (
                <li key={category.key} className="flex justify-between gap-4">
                  <CategoryMark category={category.key} />
                  <span className="num">{price(month[category.key])}</span>
                </li>
              ))}
            </ul>
          </>
        }
      />
    </div>
  );
}

/** The figures behind the chart, for anyone who can't see it. */
function SpendingTable({ months }: { months: MonthSpending[] }) {
  return (
    <table className="sr-only">
      <caption>Spending by category per month</caption>
      <thead>
        <tr>
          <th scope="col">Month</th>
          {CATEGORIES.map((category) => (
            <th key={category.key} scope="col">
              {category.name}
            </th>
          ))}
          <th scope="col">Total</th>
        </tr>
      </thead>
      <tbody>
        {months.map((month) => (
          <tr key={month.month}>
            <th scope="row">{month.label}</th>
            {CATEGORIES.map((category) => (
              <td key={category.key}>{price(month[category.key])}</td>
            ))}
            <td>{price(month.total_cents)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/**
 * Spending for each of the last 12 months, each bar stacked by category in the list's
 * order, with Software at the bottom (BL23). Its legend names the colors, which can't carry the meaning alone.
 */
export function SpendingChart({ months }: { months: MonthSpending[] }) {
  const last = months.length - 1;
  return (
    <>
      <ul aria-label="Categories" className="mt-1 flex flex-wrap gap-x-4 gap-y-0.5 text-[13px] leading-[18px]">
        {CATEGORIES.map((category) => (
          <li key={category.key} className="flex">
            <CategoryMark category={category.key} />
          </li>
        ))}
      </ul>
      <MonthlyBars
        months={months}
        best={Math.max(...months.map((month) => month.total_cents))}
        description={`Spending by category for the last 12 months, with ${price(months[last].total_cents)} so far this month`}
        top={TOP}
        tip={<Tip current={months[last].month} />}
      >
        {CATEGORIES.map((category, place) => (
          <Bar
            key={category.key}
            dataKey={category.key}
            stackId="spending"
            barSize={BAR_WIDTH}
            fill={category.color}
            isAnimationActive={false}
            shape={(drawn: BarShapeProps) => <Segment {...drawn} categoryKey={category.key} />}
          >
            {/* The last category's label sits at the top of the whole bar. */}
            {place === CATEGORIES.length - 1 && <LabelList dataKey="total_cents" content={soFarOn(last)} />}
          </Bar>
        ))}
      </MonthlyBars>
      <SpendingTable months={months} />
    </>
  );
}
