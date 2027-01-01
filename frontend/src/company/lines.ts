import { lineAmount, type Line } from "./tax";

// What the forms for a quote's and an invoice's lines share. The backend's company/lines.py has
// the same rules, and the last word. tax.ts adds the lines up.

export const MAX_LINES = 100;
export const PRICE_MESSAGE = "Enter a price in dollars and cents, such as 49.50";

export function subtotalOf(lines: Line[]): number {
  return lines.reduce((sum, line) => sum + lineAmount(line), 0);
}

/** Sales tax (8.875%), with Tax for a blank label (QT13, IN19). */
export function taxLabel({ tax_label, tax_rate }: { tax_label: string | null; tax_rate: string }): string {
  return `${tax_label?.trim() || "Tax"} (${tax_rate}%)`;
}
