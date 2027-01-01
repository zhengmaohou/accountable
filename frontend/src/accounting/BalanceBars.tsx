import { Bar, BarChart, CartesianGrid, Tooltip, XAxis, YAxis, type BarShapeProps } from "recharts";

import { ChartTooltip } from "../components/charts/ChartTooltip";
import { MUTED_AXIS_TEXT, centsAxis } from "../components/charts/monthColumns";
import { StackSegment } from "../components/charts/StackSegment";
import { useSize } from "../components/charts/useSize";
import { formatDate } from "../lib/dates";
import { price } from "../lib/money";
import { FIGURES, barsOf, figuresOf, type Column, type Figure } from "./figures";
import type { Stop } from "./queries";

export const BARS = {
  /** The chart's height, with room above the plot and below it for the axis's end figures. */
  height: 220,
  top: 8,
  bottom: 8,
  axisWidth: 52,
  barWidth: 160,
};

const PLOT = BARS.height - BARS.top - BARS.bottom;

/** Figures in the tooltip, each with its swatch and its amount as its column shows it. */
function TipFigures({ figures, stop }: { figures: Figure[]; stop: Stop }) {
  return (
    <ul className="mt-1 text-ink">
      {figures.map(({ key, label, color }) => (
        <li key={key} className="flex items-center justify-between gap-4">
          <span className="flex items-center gap-2">
            <span aria-hidden="true" className="size-2.5 rounded-full" style={{ background: color }} />
            {label}
            {stop.figures[key] < 0n && (key === "profit" ? " (a loss)" : " (below zero)")}
          </span>
          <span className="num">{price(stop.figures[key])}</span>
        </li>
      ))}
    </ul>
  );
}

type TipProps = { active?: boolean; payload?: { payload: Column }[] };

/**
 * The bar pointed at: its day, then its column's figures and total, so they add up. A figure
 * drawn here from the other side, being below zero, comes after the total (Z13).
 */
function Tip({ active, payload }: TipProps) {
  const column = payload?.[0]?.payload;
  if (!active || !column || column.segments.length === 0) return null;
  const { side, stop, segments } = column;
  const moved = segments.filter((segment) => segment.moved).map((segment) => segment.figure);
  return (
    <ChartTooltip
      label={
        <>
          <span className="block">{formatDate(stop.on)}</span>
          <TipFigures figures={figuresOf(side).filter((figure) => stop.figures[figure.key] !== 0n)} stop={stop} />
          <span className="mt-1 flex justify-between gap-4 font-semibold text-ink">
            Total <span className="num">{price(stop.totals[side])}</span>
          </span>
          {moved.length > 0 && <TipFigures figures={moved} stop={stop} />}
        </>
      }
    />
  );
}

/** The segment in this place, counting from the bottom, of whichever bar is being drawn. */
function placeShape(place: number) {
  return function Place(bar: BarShapeProps) {
    const column = bar.payload as Column;
    const segment = column.segments[place];
    if (!segment) return null;
    return (
      <StackSegment
        bar={bar}
        fill={segment.figure.color}
        onAnother={place > 0}
        onTop={place === column.segments.length - 1}
      />
    );
  };
}

/** Two stacked bars on one axis, one over each column (Z10 to Z13). */
export function BalanceBars({ stops, index }: { stops: Stop[]; index: number }) {
  const { ref, size } = useSize();
  const { top, columns } = barsOf(stops, PLOT);
  const shown = columns[index];
  const empty = shown.every((column) => column.segments.length === 0);
  const day = formatDate(stops[index].on);
  return (
    <div ref={ref} style={{ height: BARS.height }}>
      {empty ? (
        <p className="grid h-full place-items-center text-muted">Nothing in the books on {day}.</p>
      ) : (
        size.width > 0 && (
          <div role="img" aria-label={`Bars of what the business owns and what it owes on ${day}`}>
            <BarChart
              width={size.width}
              height={BARS.height}
              data={shown}
              margin={{ top: BARS.top, right: 0, bottom: BARS.bottom, left: 0 }}
            >
              <CartesianGrid vertical={false} stroke="var(--color-grid)" horizontalValues={[0, top / 2, top]} />
              <XAxis dataKey="side" hide />
              <YAxis
                orientation="right"
                width={BARS.axisWidth}
                domain={[0, top]}
                ticks={[0, top / 2, top]}
                // Without this, Recharts leaves out $0 and its line, which sit at the plot's edge.
                interval={0}
                tickFormatter={centsAxis}
                axisLine={false}
                tickLine={false}
                tick={MUTED_AXIS_TEXT}
              />
              <Tooltip content={<Tip />} cursor={{ fill: "var(--color-page)" }} />
              {FIGURES.map((figure, place) => (
                <Bar
                  key={figure.key}
                  dataKey={(column: Column) => column.drawn[place] ?? 0}
                  stackId="side"
                  barSize={BARS.barWidth}
                  isAnimationActive={false}
                  shape={placeShape(place)}
                />
              ))}
            </BarChart>
          </div>
        )
      )}
    </div>
  );
}
