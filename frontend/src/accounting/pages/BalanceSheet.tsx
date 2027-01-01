import { useRef, useState } from "react";

import { LoadFailed } from "../../components/LoadFailed";
import { useToday } from "../../lib/useToday";
import { BalanceBars, BARS } from "../BalanceBars";
import { BalanceColumns } from "../BalanceColumns";
import { EntriesDialog } from "../EntriesDialog";
import type { Behind } from "../figures";
import { useBalanceSheet, type Stop } from "../queries";
import { StopSlider } from "../StopSlider";

function Sheet({ stops }: { stops: Stop[] }) {
  const today = useToday();
  // Held as a date, not a place, so a new day can't silently move it to another month (Z9).
  const [chosen, setChosen] = useState<string | null>(null);
  const found = stops.findIndex((stop) => stop.on === chosen);
  const index = found === -1 ? stops.length - 1 : found;
  const stop = stops[index];
  // Today when the page opens, and again once the chosen date is no longer a stop (Z7).
  if (stop.on !== chosen) setChosen(stop.on);

  const [behind, setBehind] = useState<Behind | null>(null);
  const opener = useRef<HTMLElement>(null);

  return (
    <div className="mt-2">
      <StopSlider stops={stops} index={index} today={today} onChoose={setChosen} />
      <div className="mt-4">
        <BalanceBars stops={stops} index={index} />
      </div>
      {/* Kept clear of the money axis, so each column sits under its bar. */}
      <div className="mt-3" style={{ paddingRight: BARS.axisWidth }}>
        <BalanceColumns
          stop={stop}
          onOpen={(next, from) => {
            opener.current = from;
            setBehind(next);
          }}
        />
      </div>
      {behind && (
        <EntriesDialog
          behind={behind}
          stop={stop}
          onClose={() => setBehind(null)}
          onCloseFocus={() => opener.current?.focus()}
        />
      )}
    </div>
  );
}

/** What the business owns and owes at the end of a day in the last 12 months, from the books (Z1 to Z21). */
export function BalanceSheet() {
  const sheet = useBalanceSheet();
  // The query keeps the day before's figures only until the new day's read ends. If that read fails,
  // these stay on screen, with the chosen date (N6, Z9).
  const [kept, setKept] = useState(sheet.data);
  if (sheet.data && sheet.data !== kept) setKept(sheet.data);
  const data = sheet.data ?? kept;
  return (
    <section aria-label="Figures" className="panel w-full max-w-[880px] px-[18px] py-4">
      <h2>Balance sheet</h2>
      <LoadFailed keeping={data !== undefined} error={sheet.error} onRetry={() => void sheet.refetch()} />
      {data && <Sheet stops={data} />}
    </section>
  );
}
