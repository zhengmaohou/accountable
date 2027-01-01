// The balance sheet's six figures, and what the bars draw from them (Z2, Z10 to Z13).
import { niceTop } from "../components/charts/axes";
import { LEAST_HEIGHT } from "../components/charts/StackSegment";
import type { Entry, Stop } from "./queries";

export type Side = "owned" | "owed";
export type FigureKey = "cash" | "receivable" | "payable" | "tax_payable" | "owners_equity" | "profit";

export type Figure = {
  key: FigureKey;
  label: string;
  color: string;
  side: Side;
  /** The accounts behind it, whose entries its dialog lists (Z14). */
  accounts: readonly string[];
};

const PROFIT_ACCOUNTS = [
  "revenue",
  ...["software", "contractors", "travel", "office", "marketing", "other"].map((category) => `expense_${category}`),
];

/** In each column's order, from the top, which is each bar's from the bottom. */
export const FIGURES: readonly Figure[] = [
  { key: "cash", label: "Cash", color: "var(--color-sea-green)", side: "owned", accounts: ["cash"] },
  { key: "receivable", label: "Receivable", color: "var(--color-marigold)", side: "owned", accounts: ["receivable"] },
  { key: "payable", label: "Payable", color: "var(--color-coral)", side: "owed", accounts: ["payable"] },
  {
    key: "tax_payable",
    label: "Tax payable",
    color: "var(--color-cerulean)",
    side: "owed",
    accounts: ["tax_payable"],
  },
  {
    key: "owners_equity",
    label: "Owner's equity",
    color: "var(--color-raspberry)",
    side: "owed",
    accounts: ["owners_equity"],
  },
  { key: "profit", label: "Profit to date", color: "var(--color-ink)", side: "owed", accounts: PROFIT_ACCOUNTS },
];

export const SIDES: readonly { side: Side; heading: string; total: string }[] = [
  { side: "owned", heading: "What the business owns", total: "Total owned" },
  { side: "owed", heading: "What it owes and what belongs to the owner", total: "Total owed and owner's" },
];

export function figuresOf(side: Side) {
  return FIGURES.filter((figure) => figure.side === side);
}

/** What a figure's or a total's dialog shows: its name, its accounts, and which way they count. */
export type Behind = { title: string; side: Side; accounts: readonly string[]; amount: (stop: Stop) => bigint };

export function behindFigure(figure: Figure): Behind {
  const { label, side, accounts, key } = figure;
  return { title: label, side, accounts, amount: (stop) => stop.figures[key] };
}

export function behindTotal(side: Side): Behind {
  return {
    title: SIDES.find((each) => each.side === side)!.total,
    side,
    accounts: figuresOf(side).flatMap((figure) => figure.accounts),
    amount: (stop) => stop.totals[side],
  };
}

/** What an entry adds to a figure, below zero when it takes from it (Z15). */
export function changeTo(entry: Pick<Entry, "lines">, { accounts, side }: Pick<Behind, "accounts" | "side">): bigint {
  const net = entry.lines
    .filter((line) => accounts.includes(line.counted_in))
    .reduce((sum, line) => sum + BigInt(line.debit_cents) - BigInt(line.credit_cents), 0n);
  return side === "owned" ? net : -net;
}

export type Segment = {
  figure: Figure;
  /** The amount as its column shows it, with its sign. */
  amount: bigint;
  /** The amount's size, which is what's drawn. */
  value: number;
  /** It's below zero, so it stacks on the other side's bar (Z11). */
  moved: boolean;
};

/** A bar's segments, from the bottom: its own column's, then any moved from the other, on top. */
export function segmentsOf(stop: Stop, side: Side): Segment[] {
  const all = FIGURES.map((figure) => {
    const amount = stop.figures[figure.key];
    const moved = amount < 0n;
    return { figure, amount, value: Math.abs(Number(amount)), moved };
  }).filter((segment) => segment.amount !== 0n && (segment.figure.side === side) !== segment.moved);
  return [...all.filter((segment) => !segment.moved), ...all.filter((segment) => segment.moved)];
}

/** A bar's height in money: everything in it, each as a positive amount (Z13). */
export function barTotal(segments: Segment[]): bigint {
  return segments.reduce((sum, { amount }) => sum + (amount < 0n ? -amount : amount), 0n);
}

/**
 * Each value's share of a bar this tall, none below the least. A small segment is lifted to
 * the least, and what that adds comes off the larger ones, so the bar's height doesn't change.
 */
export function fitted(values: number[], height: number, least: number): number[] {
  const small = values.map(() => false);
  for (;;) {
    const room = height - least * small.filter(Boolean).length;
    const rest = values.reduce((sum, value, index) => (small[index] ? sum : sum + value), 0);
    const drawn = values.map((value, index) => (small[index] ? least : (value * room) / rest));
    const short = drawn.map((value, index) => !small[index] && value < least);
    if (!short.includes(true)) return drawn;
    short.forEach((is, index) => (small[index] ||= is));
  }
}

export type Column = { side: Side; on: string; segments: Segment[]; drawn: number[] };

/** Enough for the axis to settle. */
const ROUNDS = 8;

/**
 * The bars of every stop on one money axis, which fits the tallest of them all, so the bars
 * grow and shrink as the business does (Z12). A bar is never shorter than the other side's
 * least segments need, so that two equal totals always stand at the same height.
 */
export function barsOf(stops: Stop[], plotHeight: number): { top: number; columns: Column[][] } {
  const days = stops.map((stop) =>
    SIDES.map(({ side }) => {
      const segments = segmentsOf(stop, side);
      return { side, on: stop.on, segments, total: Number(barTotal(segments)) };
    }),
  );
  const most = (day: (typeof days)[number]) => Math.max(...day.map((column) => column.segments.length));
  const heightOf = (total: number, count: number, least: number) => (total > 0 ? Math.max(total, count * least) : 0);
  const tallest = (least: number) =>
    Math.max(1, ...days.flatMap((day) => day.map((column) => heightOf(column.total, most(day), least))));

  let top = niceTop(tallest(0));
  for (let round = 0; round < ROUNDS; round++) {
    const needed = niceTop(tallest((LEAST_HEIGHT * top) / plotHeight));
    if (needed <= top) break;
    top = needed;
  }
  const least = (LEAST_HEIGHT * top) / plotHeight;
  const columns = days.map((day) =>
    day.map(({ side, on, segments, total }) => ({
      side,
      on,
      segments,
      drawn: fitted(
        segments.map((segment) => segment.value),
        heightOf(total, most(day), least),
        least,
      ),
    })),
  );
  return { top, columns };
}
