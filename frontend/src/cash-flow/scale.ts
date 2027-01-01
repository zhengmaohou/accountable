import { getDate, getDaysInMonth, parseISO } from "date-fns";

import { niceTop } from "../components/charts/axes";

/** The months along the bottom: the last 12, ending with the current one, then three ahead (CF3). */
export const MONTHS = 15;
/** The current month's place among them, counting from 0. */
export const CURRENT = 11;

/** About how many steps the axis has. */
const STEPS = 4;
/** The least the axis covers, $1, so a chart of nothing still has one. */
const LEAST_CENTS = 100;

export type MoneyAxis = {
  bottom: number;
  top: number;
  /** The figures it names, in whole steps, and $0 among them only when the axis goes below it. */
  ticks: number[];
};

/**
 * The money axis for these amounts, in cents, the lowest at or below $0 and the highest at or above it. It's
 * the step that's a round figure, not the top, so the axis stops soon after the highest amount and leaves the
 * bars as much height as it can. Below $0 it goes down in the same steps, and only when something is lower.
 */
export function moneyAxis(lowest: number, highest: number): MoneyAxis {
  const span = Math.max(highest - lowest, LEAST_CENTS);
  const step = niceTop(span / STEPS / 100) * 100;
  const below = Math.ceil(-lowest / step);
  const above = Math.ceil((lowest < 0 ? highest : span) / step);
  const ticks = Array.from({ length: below + above + 1 }, (_, place) => (place - below) * step);
  return { bottom: ticks[0], top: ticks[ticks.length - 1], ticks: lowest < 0 ? ticks : ticks.slice(1) };
}

/**
 * Today's place along the months, where each month covers from its own place to the next. It's the end of the
 * day, as the balance is, so on a month's last day it's the month's end.
 */
export function todayAt(today: string): number {
  const day = parseISO(today);
  return CURRENT + getDate(day) / getDaysInMonth(day);
}
