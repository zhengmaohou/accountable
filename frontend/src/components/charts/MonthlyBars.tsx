import type { ReactElement, ReactNode } from "react";
import { BarChart, CartesianGrid, Tooltip, XAxis, YAxis, type LabelProps } from "recharts";

import { shortMoney } from "../../lib/money";
import { AXIS_TEXT as CHART_AXIS_TEXT, niceTop } from "./axes";
import { useSize } from "./useSize";

const AXIS_TEXT = { ...CHART_AXIS_TEXT, fill: "var(--color-ink)" };
const MONTHS_HEIGHT = 24;
// Room for the longest figure the axis shows, such as $37.5k.
const MONEY_WIDTH = 58;
const AXIS_SHARES = [0.25, 0.5, 0.75, 1];

export const BAR_WIDTH = 13;

type Props = {
  months: { label: string }[];
  /** The best month's total, in cents. The money axis tops out at a round figure at or above it. */
  best: number;
  /** The chart in a sentence, for anyone who can't see it. */
  description: string;
  /** The space above the plot, for the so far label and anything the chart has over it. */
  top: number;
  tip: ReactElement;
  /** The bars, as Recharts' Bar. */
  children: ReactNode;
};

/** The last 12 months along the bottom and one money axis at the right, for a chart of money by month. */
export function MonthlyBars({ months, best, description, top, tip, children }: Props) {
  const { ref, size } = useSize();
  const highest = niceTop(Math.max(best, 100) / 100) * 100;
  const ticks = AXIS_SHARES.map((share) => highest * share);
  return (
    <div ref={ref} role="img" aria-label={description} className="min-h-0 flex-1">
      {size.width > 0 && size.height > 0 && (
        <BarChart
          width={size.width}
          height={size.height}
          data={months}
          margin={{ top, right: 0, bottom: 0, left: 0 }}
          barCategoryGap="20%"
        >
          <CartesianGrid vertical={false} stroke="var(--color-grid)" horizontalValues={ticks} />
          <XAxis
            dataKey="label"
            interval={0}
            axisLine={false}
            tickLine={false}
            tick={AXIS_TEXT}
            height={MONTHS_HEIGHT}
          />
          <YAxis
            orientation="right"
            width={MONEY_WIDTH}
            domain={[0, highest]}
            ticks={ticks}
            tickFormatter={(cents: number) => shortMoney(cents / 100)}
            axisLine={false}
            tickLine={false}
            tick={AXIS_TEXT}
          />
          <Tooltip content={tip} cursor={{ fill: "var(--color-page)" }} />
          {children}
        </BarChart>
      )}
    </div>
  );
}

/** Marks the bar at one place, the current month's, because its month isn't finished. For a LabelList's content. */
export function soFarOn(place: number) {
  return function SoFar({ index, x, y, width }: LabelProps) {
    if (index !== place) return null;
    return (
      <text
        x={Number(x) + Number(width) / 2}
        y={Number(y) - 8}
        textAnchor="middle"
        style={{ ...AXIS_TEXT, fontWeight: 500 }}
      >
        so far
      </text>
    );
  };
}
