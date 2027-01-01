/** Money below zero has its minus first: -$1,250.00. */
function minus(value: number): string {
  return value < 0 ? "-" : "";
}

export function money(value: number): string {
  return `$${value.toLocaleString("en-US")}`;
}

/** Shortened with the currency, for chart axes: $40k, $1.2M, -$20k, $950, $0.50. */
export function shortMoney(value: number): string {
  const size = Math.abs(value);
  const start = `${minus(value)}$`;
  if (size >= 1_000_000) return `${start}${+(size / 1_000_000).toFixed(2)}M`;
  if (size >= 1000) return `${start}${+(size / 1000).toFixed(1)}k`;
  return `${start}${Number.isInteger(size) ? size : size.toFixed(2)}`;
}

/** The most a price can be: $1 trillion in cents, the backend's limit (G3). */
export const MAX_CENTS = 100_000_000_000_000;

/** Whole cents as dollars and cents, by whole numbers only, so nothing drifts by a cent. The minus is kept apart. */
function dollarsAndCents(cents: number) {
  const size = Math.abs(cents);
  const rest = size % 100;
  return { minus: minus(cents), dollars: (size - rest) / 100, cents: String(rest).padStart(2, "0") };
}

/** A price from whole cents, always with its cents: $49.50, $1,250.00, and -$1,250.00 for a balance below zero (G3). */
export function price(cents: number): string {
  const parts = dollarsAndCents(cents);
  return `${parts.minus}$${parts.dollars.toLocaleString("en-US")}.${parts.cents}`;
}

/** A price as the form shows it for editing: 1250.00 (G4). */
export function priceText(cents: number): string {
  const parts = dollarsAndCents(cents);
  return `${parts.minus}${parts.dollars}.${parts.cents}`;
}

// An optional $, dollars with or without commas in threes, then a point with one or two figures.
const PRICE = /^\$?(\d{1,3}(?:,\d{3})+|\d+)?(?:\.(\d{1,2}))?$/;

/**
 * An amount in whole cents, however large, or null if it isn't one. The dollars and the cents are read as
 * two whole numbers, never through floating point, where 0.29 times 100 is 28.999999999999996.
 */
function readCents(text: string): number | null {
  const match = PRICE.exec(text.trim());
  if (!match || (match[1] === undefined && match[2] === undefined)) return null;
  const dollars = Number((match[1] ?? "0").replaceAll(",", ""));
  const cents = Number((match[2] ?? "0").padEnd(2, "0"));
  return dollars * 100 + cents;
}

/** A price as people write it, such as 49.5 or $1,250.00, in whole cents, or null if it isn't one (G4). */
export function parsePrice(text: string): number | null {
  const cents = readCents(text);
  return cents !== null && cents <= MAX_CENTS ? cents : null;
}

/**
 * An amount that can be below zero, such as -$1,250.00 or $-1,250.00, in whole cents, or null if it isn't
 * one (B22). It has no limit of its own, so whoever asks can say what theirs is.
 */
export function parseSignedPrice(text: string): number | null {
  const typed = text.trim();
  const size = typed.replace(/^(\$?)-/, "$1");
  const cents = readCents(size);
  // Never -0, which isn't the same as 0 to everything that compares them.
  return cents && size !== typed ? -cents : cents;
}
