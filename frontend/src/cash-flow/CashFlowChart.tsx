import { useState, type ReactNode } from "react";
import {
  Area,
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  Rectangle,
  ReferenceLine,
  XAxis,
  YAxis,
  type BarShapeProps,
} from "recharts";

import { AXIS_TEXT as CHART_AXIS_TEXT } from "../components/charts/axes";
import { ChartTooltip } from "../components/charts/ChartTooltip";
import { BAR_WIDTH } from "../components/charts/MonthlyBars";
import { useSize } from "../components/charts/useSize";
import { formatMonth } from "../lib/dates";
import { price, shortMoney } from "../lib/money";
import type { CashFlow, Month } from "./queries";
import { CURRENT, MONTHS, moneyAxis, todayAt } from "./scale";

const AXIS_TEXT = { ...CHART_AXIS_TEXT, fill: "var(--color-ink)" };
const TOP = 18;
// Two lines: the months, and the year under some of them.
const MONTHS_HEIGHT = 38;
const MONEY_WIDTH = 58;
/** The panel's color shows between a month's two bars, and between what has happened and what's expected. */
const GAP = 2;
/** Where the band and the line along its top are drawn: under the bars, which Recharts draws at 300. */
const UNDER_THE_BARS = 100;

type Props = {
  flow: CashFlow;
  /** Whether to draw the band of likely deals and drafts, and give its figures (CF10). */
  likely: boolean;
  /** The current month or a forecast month was pressed. */
  onOpen: (month: Month) => void;
};

/**
 * Money in and out for the last 12 months and the three ahead, with the balance as a line over them. A strip
 * lies over each month, for its tooltip and, from the current month on, to press for what's expected in it.
 */
export function CashFlowChart({ flow, likely, onOpen }: Props) {
  const { ref, size } = useSize();
  const [pointedAt, setPointedAt] = useState<number | null>(null);

  return (
    <>
      <div ref={ref} className="relative min-h-0 flex-1">
        <div className="absolute inset-y-0 left-0 flex" style={{ right: MONEY_WIDTH }}>
          {flow.months.map((month, place) => {
            const strip = {
              className: "h-full min-w-0 flex-1 rounded-control",
              onPointerEnter: () => setPointedAt(place),
              onPointerLeave: () => setPointedAt(null),
            };
            return month.expected ? (
              <button
                key={month.key}
                type="button"
                {...strip}
                className={`${strip.className} hover:bg-page`}
                aria-label={`See what's expected in ${place === CURRENT ? "the rest of " : ""}${formatMonth(month.key)}`}
                // Not when a press or a closing dialog leaves the focus here, or the tooltip would stay behind.
                onFocus={(event) => event.currentTarget.matches(":focus-visible") && setPointedAt(place)}
                onBlur={() => setPointedAt(null)}
                onClick={() => onOpen(month)}
              />
            ) : (
              <div key={month.key} data-testid="finished-month" {...strip} />
            );
          })}
        </div>
        {/* Over the strips so they color what's behind it, and out of the pointer's way so they still feel it. */}
        <div role="img" aria-label={describe(flow)} className="pointer-events-none absolute inset-0">
          {size.width > MONEY_WIDTH && size.height > 0 && (
            <Drawing flow={flow} likely={likely} width={size.width} height={size.height} />
          )}
        </div>
        {pointedAt !== null && (
          <div className="pointer-events-none absolute top-0" style={{ left: 0, right: MONEY_WIDTH }}>
            <div className="absolute z-10 w-max" style={besideMonth(pointedAt)}>
              <Tip flow={flow} place={pointedAt} likely={likely} />
            </div>
          </div>
        )}
      </div>
      <CashFlowTable flow={flow} likely={likely} />
    </>
  );
}

/** Beside a month's strip, on the side with more room, so the tooltip never covers the month it's about. */
function besideMonth(place: number) {
  const across = (places: number) => `calc(${(places / MONTHS) * 100}% + 6px)`;
  return place < MONTHS / 2 ? { left: across(place + 1) } : { right: across(MONTHS - place) };
}

function describe({ balance_cents, months }: CashFlow) {
  const what = "Money in and out for the last 12 months, and what's expected in the next three";
  const last = months[MONTHS - 1];
  if (balance_cents === null || last.balance_cents === null) return what;
  return `${what}, with a balance of ${price(balance_cents)} today and ${price(last.balance_cents)} expected by the end`;
}

/**
 * One place along the bottom: the middle of a month, for its bars, or a day with a balance, for the line. Each
 * has an axis of its own, because Recharts makes the bars no wider than the closest two places on theirs.
 */
type Row = {
  month?: number;
  day?: number;
  in?: number;
  out?: number;
  expectedIn?: number;
  expectedOut?: number;
  /** The balance as it was, up to today, and as it's expected to be from today. */
  balance?: number;
  forecast?: number;
  /** The line all the way along, for the panel's color either side of it. */
  line?: number;
  band?: [number, number];
  bandTop?: number;
  today?: boolean;
};

function barsOf(month: Month, place: number): Row {
  return {
    month: place + 0.5,
    in: month.in_cents,
    out: month.out_cents,
    expectedIn: month.expected_in_cents,
    expectedOut: month.expected_out_cents,
  };
}

/** The line's points: each finished month's end, then today, then the end of each month from the current one. */
function balances({ today, balance_cents, months }: CashFlow): Row[] {
  if (balance_cents === null) return [];
  const before = months.slice(0, CURRENT).flatMap((month, place) => {
    const cents = month.balance_cents;
    return cents === null ? [] : [{ day: place + 1, balance: cents, line: cents }];
  });
  const now: Row = {
    day: todayAt(today),
    balance: balance_cents,
    forecast: balance_cents,
    line: balance_cents,
    band: [balance_cents, balance_cents],
    bandTop: balance_cents,
    today: true,
  };
  const after = months.slice(CURRENT).map((month, step): Row => {
    const cents = month.balance_cents ?? balance_cents;
    const withLikely = month.likely_balance_cents ?? cents;
    return { day: CURRENT + step + 1, forecast: cents, line: cents, band: [cents, withLikely], bandTop: withLikely };
  });
  return [...before, now, ...after];
}

/** The lowest and highest amounts drawn, so the axis covers them all, the band only while it shows. */
function reach(rows: Row[], likely: boolean) {
  const drawn = rows.flatMap((row) => [
    (row.in ?? 0) + (row.expectedIn ?? 0),
    (row.out ?? 0) + (row.expectedOut ?? 0),
    row.line ?? 0,
    likely ? (row.bandTop ?? 0) : 0,
  ]);
  return moneyAxis(Math.min(...drawn), Math.max(...drawn));
}

function Drawing({ flow, likely, width, height }: { flow: CashFlow; likely: boolean; width: number; height: number }) {
  const rows = [...flow.months.map(barsOf), ...balances(flow)];
  const axis = reach(rows, likely);
  const line = {
    xAxisId: "days",
    type: "linear",
    dot: false,
    activeDot: false,
    connectNulls: true,
    isAnimationActive: false,
  } as const;
  const bar = { xAxisId: "months", barSize: BAR_WIDTH, isAnimationActive: false } as const;

  return (
    <ComposedChart
      width={width}
      height={height}
      data={rows}
      margin={{ top: TOP, right: 0, bottom: 0, left: 0 }}
      barGap={GAP}
      accessibilityLayer={false}
    >
      <CartesianGrid xAxisId="months" vertical={false} stroke="var(--color-grid)" horizontalValues={axis.ticks} />
      <XAxis
        xAxisId="months"
        type="number"
        dataKey="month"
        domain={[0, MONTHS]}
        ticks={flow.months.map((_month, place) => place + 0.5)}
        interval={0}
        axisLine={false}
        tickLine={false}
        tick={<MonthTick months={flow.months} />}
        height={MONTHS_HEIGHT}
      />
      {/* At the top, where it can't take the months' place, though it's never drawn. */}
      <XAxis xAxisId="days" orientation="top" type="number" dataKey="day" domain={[0, MONTHS]} hide />
      <YAxis
        orientation="right"
        width={MONEY_WIDTH}
        domain={[axis.bottom, axis.top]}
        ticks={axis.ticks}
        interval={0}
        tickFormatter={(cents: number) => shortMoney(cents / 100)}
        axisLine={false}
        tickLine={false}
        tick={AXIS_TEXT}
      />
      {axis.bottom < 0 && <ReferenceLine xAxisId="months" y={0} stroke="var(--color-line)" />}
      {likely && (
        <Area
          {...line}
          dataKey="band"
          fill="var(--color-cerulean-soft)"
          fillOpacity={1}
          stroke="none"
          zIndex={UNDER_THE_BARS}
        />
      )}
      {likely && (
        <Line {...line} dataKey="bandTop" stroke="var(--color-cerulean)" strokeWidth={2} zIndex={UNDER_THE_BARS} />
      )}
      <Bar {...bar} dataKey="in" stackId="in" shape={(drawn: BarShapeProps) => <Happened {...drawn} side="in" />} />
      <Bar
        {...bar}
        dataKey="expectedIn"
        stackId="in"
        shape={(drawn: BarShapeProps) => <Expected {...drawn} side="in" />}
      />
      <Bar {...bar} dataKey="out" stackId="out" shape={(drawn: BarShapeProps) => <Happened {...drawn} side="out" />} />
      <Bar
        {...bar}
        dataKey="expectedOut"
        stackId="out"
        shape={(drawn: BarShapeProps) => <Expected {...drawn} side="out" />}
      />
      {/* The panel's color along each side of the line, because ink is hard to see where it crosses a bar. */}
      <Line {...line} dataKey="line" stroke="var(--color-panel)" strokeWidth={6} />
      <Line {...line} dataKey="balance" stroke="var(--color-ink)" strokeWidth={2} />
      <Line
        {...line}
        dataKey="forecast"
        stroke="var(--color-ink)"
        strokeWidth={2}
        strokeDasharray="4 4"
        dot={<TodayDot />}
      />
    </ComposedChart>
  );
}

const SIDES = {
  in: { full: "var(--color-sea-green)", soft: "var(--color-sea-green-soft)" },
  out: { full: "var(--color-marigold)", soft: "var(--color-marigold-soft)" },
};

type MoneyBarProps = BarShapeProps & { payload?: Row; side: keyof typeof SIDES };

/** What has come in or gone out. With more expected on top of it, it leaves a gap and has no rounded corners. */
function Happened({ payload, side, ...drawn }: MoneyBarProps) {
  const more = (side === "in" ? payload?.expectedIn : payload?.expectedOut) ?? 0;
  const height = Math.max(Number(drawn.height) - (more > 0 ? GAP : 0), 0);
  const y = Number(drawn.y) + Number(drawn.height) - height;
  return <Rectangle {...drawn} y={y} height={height} radius={more > 0 ? 0 : [4, 4, 0, 0]} fill={SIDES[side].full} />;
}

const EDGE = 2;

/** What's still expected, in the soft color with an edge in the full one. A stroke is centered, so it's drawn inside. */
function Expected({ side, ...drawn }: MoneyBarProps) {
  const [x, y, width, height] = [drawn.x, drawn.y, drawn.width, drawn.height].map(Number);
  if (!(height > 0)) return null;
  return (
    <Rectangle
      x={x + EDGE / 2}
      y={y + EDGE / 2}
      width={width - EDGE}
      // One too short for an edge above and below is all edge.
      height={Math.max(height - EDGE, 0.1)}
      radius={[3, 3, 0, 0]}
      fill={SIDES[side].soft}
      stroke={SIDES[side].full}
      strokeWidth={EDGE}
    />
  );
}

type DotProps = { cx?: number; cy?: number; payload?: Row };

/** Where the balance stands today, named, between what has happened and what's expected. */
function TodayDot({ cx, cy, payload }: DotProps) {
  if (!payload?.today || cx === undefined || cy === undefined) return null;
  return (
    <g>
      <circle cx={cx} cy={cy} r={5} fill="var(--color-ink)" stroke="var(--color-panel)" strokeWidth={2} />
      <text
        x={cx - 6}
        y={cy - 10}
        textAnchor="end"
        // Ringed in the panel's color, as the line is, so it can be read over the line and the grid.
        style={{ ...AXIS_TEXT, fontWeight: 500, stroke: "var(--color-panel)", strokeWidth: 4, paintOrder: "stroke" }}
      >
        Today
      </text>
    </g>
  );
}

type MonthTickProps = { x?: number; y?: number; index?: number; months: Month[] };

/** A month's name, with its year under the first one and each January, because three names come twice. */
function MonthTick({ x = 0, y = 0, index = 0, months }: MonthTickProps) {
  const [year, number] = months[index].key.split("-");
  return (
    <text x={x} y={y + 6} textAnchor="middle" style={AXIS_TEXT}>
      <tspan x={x}>{months[index].label}</tspan>
      {(index === 0 || number === "01") && (
        <tspan x={x} dy={16}>
          {year}
        </tspan>
      )}
    </text>
  );
}

/** The figures a month has, each with its name, in the order they're read (CF15). */
function figuresOf(flow: CashFlow, place: number, likely: boolean): [string, number][] {
  const month = flow.months[place];
  const known = (figures: [string, number | null][]) =>
    figures.filter((figure): figure is [string, number] => figure[1] !== null);
  const happened = (so_far: string, balance: string, cents: number | null) =>
    known([
      [balance, cents],
      [`Money in${so_far}`, month.in_cents],
      [`Money out${so_far}`, month.out_cents],
    ]);
  if (place < CURRENT) return happened("", "Balance", month.balance_cents);

  const expected = known([
    ["Expected in", month.expected_in_cents],
    ["Expected out", month.expected_out_cents],
    ["Expected balance", month.balance_cents],
  ]);
  const withLikely = known([
    ["Likely deals and drafts", month.likely_cents],
    ["Balance with them", month.likely_balance_cents],
  ]);
  return [
    ...(place === CURRENT ? happened(" so far", "Balance today", flow.balance_cents) : []),
    ...expected,
    ...(likely ? withLikely : []),
  ];
}

function Tip({ flow, place, likely }: { flow: CashFlow; place: number; likely: boolean }) {
  return (
    <div data-testid="cash-flow-tip" aria-hidden="true">
      <ChartTooltip
        value={formatMonth(flow.months[place].key)}
        label={
          <ul className="mt-1 text-ink">
            {figuresOf(flow, place, likely).map(([name, cents]) => (
              <li key={name} className="flex justify-between gap-6">
                {name}
                <span className="num">{price(cents)}</span>
              </li>
            ))}
          </ul>
        }
      />
    </div>
  );
}

/** The figures behind the chart, for anyone who can't see it. */
function CashFlowTable({ flow, likely }: { flow: CashFlow; likely: boolean }) {
  const columns: [string, (month: Month) => ReactNode][] = [
    ["Money in", (month) => price(month.in_cents)],
    ["Money out", (month) => price(month.out_cents)],
    ["Expected in", (month) => price(month.expected_in_cents)],
    ["Expected out", (month) => price(month.expected_out_cents)],
  ];
  if (flow.balance_cents !== null) columns.push(["Balance at the month's end", balanceAtEnd]);
  if (likely) {
    columns.push(
      ["Likely deals and drafts", (month) => price(month.likely_cents)],
      [
        "Balance with likely deals and drafts",
        (month) => (month.likely_balance_cents === null ? "" : price(month.likely_balance_cents)),
      ],
    );
  }
  return (
    <table className="sr-only">
      <caption>Cash flow per month, with what&apos;s expected from this month on</caption>
      <thead>
        <tr>
          <th scope="col">Month</th>
          {columns.map(([name]) => (
            <th key={name} scope="col">
              {name}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {flow.months.map((month) => (
          <tr key={month.key}>
            <th scope="row">{formatMonth(month.key)}</th>
            {columns.map(([name, figure]) => (
              <td key={name}>{figure(month)}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function balanceAtEnd({ balance_cents, expected }: Month) {
  if (balance_cents === null) return "No balance";
  return expected ? `${price(balance_cents)} expected` : price(balance_cents);
}
