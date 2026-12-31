import { price } from "../../lib/money";
import { plural } from "../../lib/words";
import type { LateBlock } from "../queries";

// The brand's five colors in the brand's order. Each column names its days under it, so the color
// never carries the meaning alone (IN30).
const LATE: Record<LateBlock["block"], { name: string; color: string }> = {
  not_due: { name: "Not yet due", color: "var(--color-sea-green)" },
  "1_30": { name: "1 to 30 days", color: "var(--color-marigold)" },
  "31_60": { name: "31 to 60 days", color: "var(--color-coral)" },
  "61_90": { name: "61 to 90 days", color: "var(--color-cerulean)" },
  over_90: { name: "Over 90 days", color: "var(--color-raspberry)" },
};

/** How late the money customers owe is: five columns that always show, each as tall as its amount, with its figures under it. */
export function LateColumns({ late }: { late: LateBlock[] }) {
  const largest = Math.max(...late.map(({ cents }) => cents));
  return (
    <ul aria-label="How late it is" className="flex min-h-0 flex-1 gap-3 pt-3">
      {late.map(({ block, cents, count }) => (
        <li key={block} data-testid={`late-${block}`} className="flex min-w-max flex-1 flex-col whitespace-nowrap">
          <div className="flex min-h-0 flex-1 items-end">
            {cents > 0 && (
              <div
                data-testid="amount-bar"
                // An amount too small to show at its true height keeps a smallest one, as a bill on the timeline does.
                className="min-h-[6px] w-[72px] rounded-t-[4px]"
                style={{ height: `${(cents / largest) * 100}%`, background: LATE[block].color }}
              />
            )}
          </div>
          <span className="mt-2 text-[13px] leading-[18px] font-semibold">{LATE[block].name}</span>
          <span className="num text-[14px] leading-5 font-medium">{price(cents)}</span>
          <span className="text-[13px] leading-[18px] text-muted">{plural(count, "invoice")}</span>
        </li>
      ))}
    </ul>
  );
}
