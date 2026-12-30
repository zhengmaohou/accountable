import type { ComponentProps } from "react";

/**
 * A box for an amount in dollars and cents, with the $ before it, for any area's forms. It
 * holds what was typed: lib/money.ts reads that as whole cents with parsePrice, and writes
 * cents back for editing with priceText (G4).
 */
export function MoneyInput({ className, ...props }: ComponentProps<"input">) {
  return (
    <div className="relative">
      <span aria-hidden="true" className="num pointer-events-none absolute top-[9px] left-3 text-muted">
        $
      </span>
      <input inputMode="decimal" className={["input num pl-7", className].filter(Boolean).join(" ")} {...props} />
    </div>
  );
}
