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

import { AXIS_TEXT as CHART_AXIS_TEXT, niceTop } from "../../components/charts/axes";
import { ChartTooltip } from "../../components/charts/ChartTooltip";
import { useSize } from "../../components/charts/useSize";
import { price, shortMoney } from "../../lib/money";
import { CategoryMark } from "../BillMarks";
import { CATEGORIES } from "../bills";
import type { MonthSpending } from "../queries";

const AXIS_TEXT = { ...CHART_AXIS_TEXT, fill: "var(--color-ink)" };
const MARGIN = { top: 28, bottom: 24 };
// Room for the longest figure the axis shows, such as $37.5k.
const MONEY_AXIS_WIDTH = 58;
const AXIS_SHARES = [0.25, 0.5, 0.75, 1];
/** The panel's color shows between a bar's segments. */
const SEGMENT_GAP = 2;

/** The top of the money axis, in cents: a round figure in dollars at or above the best month. */
function axisTop(months: MonthSpending[]): number {
  const best = Math.max(...months.map((month) => month.total_cents), 100);
  return niceTop(best / 100) * 100;
}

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

type LabelProps = { index?: number };

/**
 * Spending for each of the last 12 months, each bar stacked by category in the list's
 * order, with Software at the bottom (BL23). Its legend names the colors, which can't carry the meaning alone.
 */
export function SpendingChart({ months }: { months: MonthSpending[] }) {
  const { ref, size } = useSize();
  const last = months.length - 1;
  const top = axisTop(months);
  const ticks = AXIS_SHARES.map((share) => top * share);

  // The current month isn't finished, so it alone is labeled, above the bars where nothing can cross it.
  function soFar({ index }: LabelProps) {
    if (index !== last) return null;
    return (
      <text
        x={size.width - MONEY_AXIS_WIDTH}
        y={MARGIN.top - 12}
        textAnchor="end"
        style={{ ...AXIS_TEXT, fontWeight: 500 }}
      >
        {price(months[last].total_cents)} so far
      </text>
    );
  }

  return (
    <>
      <ul aria-label="Categories" className="mt-1 flex flex-wrap gap-x-4 gap-y-0.5 text-[13px] leading-[18px]">
        {CATEGORIES.map((category) => (
          <li key={category.key}>
            <CategoryMark category={category.key} />
          </li>
        ))}
      </ul>
      <div
        ref={ref}
        role="img"
        aria-label={`Spending by category for the last 12 months, with ${price(months[last].total_cents)} so far this month`}
        className="min-h-0 flex-1"
      >
        {size.width > 0 && size.height > 0 && (
          <BarChart
            width={size.width}
            height={size.height}
            data={months}
            margin={{ top: MARGIN.top, right: 0, bottom: 0, left: 0 }}
            barCategoryGap="20%"
          >
            <CartesianGrid vertical={false} stroke="var(--color-grid)" horizontalValues={ticks} />
            <XAxis
              dataKey="label"
              interval={0}
              axisLine={false}
              tickLine={false}
              tick={AXIS_TEXT}
              height={MARGIN.bottom}
            />
            <YAxis
              orientation="right"
              width={MONEY_AXIS_WIDTH}
              domain={[0, top]}
              ticks={ticks}
              tickFormatter={(cents: number) => shortMoney(cents / 100)}
              axisLine={false}
              tickLine={false}
              tick={AXIS_TEXT}
            />
            <Tooltip content={<Tip current={months[last].month} />} cursor={{ fill: "var(--color-page)" }} />
            {CATEGORIES.map((category, place) => (
              <Bar
                key={category.key}
                dataKey={category.key}
                stackId="spending"
                barSize={13}
                fill={category.color}
                isAnimationActive={false}
                shape={(drawn: BarShapeProps) => <Segment {...drawn} categoryKey={category.key} />}
              >
                {place === CATEGORIES.length - 1 && <LabelList dataKey="total_cents" content={soFar} />}
              </Bar>
            ))}
          </BarChart>
        )}
      </div>
      <SpendingTable months={months} />
    </>
  );
}
