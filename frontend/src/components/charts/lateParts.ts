/** The five parts money is split into by days past due, as the backend keys them (J24, V29). */
export type LatePart = "not_due" | "1_30" | "31_60" | "61_90" | "over_90";

export type LatePartStyle = {
  key: LatePart;
  name: string;
  /** The color for a chart's bars. */
  color: string;
  /** The same color as a Tailwind class, for swatches and bars drawn in HTML. */
  background: string;
};

/**
 * In order, from calm to alarming: Not yet due in Cerulean as information, then steadily stronger
 * Raspberry. Aged balances and How late both take them from here, so their colors stay the same.
 */
export const LATE_PARTS: LatePartStyle[] = [
  { key: "not_due", name: "Not yet due", color: "var(--color-cerulean)", background: "bg-cerulean" },
  { key: "1_30", name: "1 to 30 days", color: "var(--color-late-1)", background: "bg-late-1" },
  { key: "31_60", name: "31 to 60 days", color: "var(--color-late-2)", background: "bg-late-2" },
  { key: "61_90", name: "61 to 90 days", color: "var(--color-late-3)", background: "bg-late-3" },
  { key: "over_90", name: "Over 90 days", color: "var(--color-raspberry)", background: "bg-raspberry" },
];

export function latePart(key: LatePart): LatePartStyle {
  return LATE_PARTS.find((part) => part.key === key)!;
}
