import { Area, CartesianGrid, ComposedChart, Line, Tooltip, XAxis, YAxis } from "recharts";

import { money, shortMoney } from "../../lib/money";
import type { Dashboard } from "../queries";
import { ChartTooltip } from "./ChartTooltip";
import { REVENUE_MARGIN, revenueEdges, revenueFillTop, useSize } from "./geometry";
import { MonthsTable } from "./MonthsTable";

const AXIS_TEXT = { fontSize: 12, fontFamily: "var(--font-mono)", fontWeight: 500 };
const LABEL_INK = "revenue-label-ink";
const LABEL_TEXT = { ...AXIS_TEXT, fill: `url(#${LABEL_INK})` };

function niceTop(value: number) {
  const power = 10 ** Math.floor(Math.log10(value));
  const scaled = value / power;
  const step = scaled <= 1 ? 1 : scaled <= 2 ? 2 : scaled <= 2.5 ? 2.5 : scaled <= 5 ? 5 : 10;
  return step * power;
}

type Row = {
  x: number;
  fill: number;
  solid?: number;
  dashed?: number;
  label?: string;
  revenue?: number;
  current?: boolean;
};

type TipProps = { active?: boolean; payload?: { payload: Row }[] };

function Tip({ active, payload }: TipProps) {
  const row = payload?.[0]?.payload;
  if (!active || row?.revenue === undefined) return null;
  return <ChartTooltip value={money(row.revenue)} label={row.current ? `${row.label} so far` : row.label} />;
}

type TickProps = { x?: number; y?: number; payload?: { value: number } };

function MoneyTick({ x = 0, y = 0, payload }: TickProps) {
  return (
    <text x={x + 6} y={y - 5} textAnchor="end" style={LABEL_TEXT}>
      {shortMoney(payload?.value ?? 0)}
    </text>
  );
}

/**
 * No one dark mode ink can be read on both the panel and the fill, so a label changes color
 * where the fill is behind it. This draws in with the fill, so that's true while it moves too.
 */
function LabelInk({ fillTop, width, height }: { fillTop: number; width: number; height: number }) {
  return (
    <defs>
      <pattern id={LABEL_INK} patternUnits="userSpaceOnUse" width={width} height={height}>
        <rect width={width} height={height} fill="var(--color-ink)" />
        <rect
          y={fillTop}
          width={width}
          height={height - fillTop}
          fill="var(--color-on-fill)"
          className="animate-draw-in"
        />
      </pattern>
    </defs>
  );
}

type DotProps = { cx?: number; cy?: number; payload?: Row };

function EndDot({ cx, cy, payload }: DotProps) {
  if (!payload?.current || cx === undefined || cy === undefined) return null;
  return (
    <circle
      cx={cx}
      cy={cy}
      r={5}
      fill="var(--color-ink)"
      stroke="var(--color-panel)"
      strokeWidth={2}
      className="animate-draw-in"
    />
  );
}

export function RevenueChart({ months }: { months: Dashboard["months"] }) {
  const { ref, size } = useSize();
  const top = niceTop(Math.max(...months.map((month) => month.revenue)));
  const last = months.length - 1;
  const shown =
    size.width > REVENUE_MARGIN.left + REVENUE_MARGIN.right && size.height > REVENUE_MARGIN.top + REVENUE_MARGIN.bottom;
  const edges = revenueEdges(size.width, size.height, months.length, top);

  const rows: Row[] = [
    { x: edges.left, fill: months[0].revenue },
    ...months.map((month, index) => ({
      x: index,
      fill: month.revenue,
      // The current month isn't finished, so its segment is dashed and can't read as a fall.
      solid: index < last ? month.revenue : undefined,
      dashed: index >= last - 1 ? month.revenue : undefined,
      label: month.label,
      revenue: month.revenue,
      current: index === last,
    })),
    { x: edges.right, fill: months[last].revenue },
  ];

  return (
    <>
      <div
        ref={ref}
        role="img"
        aria-label={`Revenue won per month for the last 12 months, ending at ${money(months[last].revenue)} so far this month`}
        className="absolute inset-0"
      >
        {shown && (
          <ComposedChart
            width={size.width}
            height={size.height}
            data={rows}
            margin={{ top: REVENUE_MARGIN.top, right: 0, bottom: 0, left: 0 }}
          >
            <LabelInk
              fillTop={revenueFillTop(size.height, top, months[last].revenue)}
              width={size.width}
              height={size.height}
            />
            <CartesianGrid
              x={REVENUE_MARGIN.left}
              width={size.width - REVENUE_MARGIN.left}
              vertical={false}
              stroke="var(--color-grid)"
              horizontalValues={[0.25, 0.5, 0.75, 1].map((share) => top * share)}
            />
            <XAxis
              type="number"
              dataKey="x"
              domain={[edges.left, edges.right]}
              ticks={months.map((_month, index) => index)}
              tickFormatter={(index: number) => months[index]?.label ?? ""}
              mirror
              axisLine={false}
              tickLine={false}
              tick={{ style: LABEL_TEXT }}
              interval={0}
            />
            <YAxis
              orientation="right"
              domain={[edges.bottom, top]}
              ticks={[0.25, 0.5, 0.75, 1].map((share) => top * share)}
              mirror
              axisLine={false}
              tickLine={false}
              tick={<MoneyTick />}
              tickMargin={12}
              allowDataOverflow
            />
            <Tooltip content={<Tip />} cursor={{ stroke: "var(--color-ink)", strokeWidth: 1 }} />
            <Area
              type="linear"
              dataKey="fill"
              fill="var(--color-sea-green)"
              fillOpacity={1}
              stroke="none"
              baseValue={edges.bottom}
              isAnimationActive={false}
              className="animate-draw-in"
              activeDot={false}
            />
            <Line
              type="linear"
              dataKey="solid"
              isAnimationActive={false}
              className="animate-draw-in"
              stroke="var(--color-ink)"
              strokeWidth={2}
              dot={false}
              activeDot={false}
              connectNulls={false}
            />
            <Line
              type="linear"
              dataKey="dashed"
              isAnimationActive={false}
              className="animate-draw-in"
              stroke="var(--color-ink)"
              strokeWidth={2}
              strokeDasharray="4 4"
              dot={<EndDot />}
              activeDot={false}
              connectNulls={false}
            />
          </ComposedChart>
        )}
      </div>
      <MonthsTable months={months} caption="Revenue and deals won per month" />
    </>
  );
}
