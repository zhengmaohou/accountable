import { useState, type ReactNode } from "react";
import { Link } from "react-router";

import { ChartEmpty, MoneySide } from "../components/MoneyPanels";
import { formatDate, lastDayOf } from "../lib/dates";
import { price } from "../lib/money";
import { CashFlowChart } from "./CashFlowChart";
import { ExpectedDialog } from "./ExpectedDialog";
import { useCashFlow, type CashFlow as Flow } from "./queries";
import { CURRENT } from "./scale";

/**
 * The cash flow, across the top of the dashboard's Money section, which App.tsx hands to the dashboard (CF1).
 * It reads its own figures, so if they can't be read the rest of the dashboard is unaffected (CF2).
 */
export function CashFlow() {
  return <MoneySide reading={useCashFlow()}>{(flow) => <CashFlowPanel flow={flow} />}</MoneySide>;
}

function CashFlowPanel({ flow }: { flow: Flow }) {
  // Kept nowhere else, so it's off each time the dashboard is opened (CF10).
  const [likely, setLikely] = useState(false);
  const [openKey, setOpenKey] = useState<string | null>(null);
  const open = flow.months.find((month) => month.key === openKey);
  const hasBalance = flow.balance_cents !== null;
  const showLikely = likely && hasBalance;

  return (
    <section aria-label="Cash flow" className="panel flex h-[380px] min-w-0 flex-col px-[18px] py-4">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-[16px] leading-6 font-semibold">Cash flow</h3>
        {hasBalance && (
          <label className="flex items-center gap-2 font-medium whitespace-nowrap">
            <input
              type="checkbox"
              className="tick"
              checked={likely}
              onChange={(event) => setLikely(event.target.checked)}
            />
            Show likely deals and drafts
          </label>
        )}
      </div>
      {hasBalance ? (
        <Balances flow={flow} likely={showLikely} />
      ) : (
        <p className="mt-1">
          To see your cash balance, enter an opening balance in{" "}
          <Link to="/settings" className="link rounded">
            Company settings
          </Link>
          .
        </p>
      )}
      {hasBalance || hasMoney(flow) ? (
        <>
          <Legend balance={hasBalance} likely={showLikely} />
          <CashFlowChart flow={flow} likely={showLikely} onOpen={(month) => setOpenKey(month.key)} />
        </>
      ) : (
        <ChartEmpty>Cash flow will show here once you record a payment or mark a bill paid.</ChartEmpty>
      )}
      {open?.expected && (
        <ExpectedDialog
          monthKey={open.key}
          current={open === flow.months[CURRENT]}
          expected={open.expected}
          likely={showLikely}
          onClose={() => setOpenKey(null)}
        />
      )}
    </section>
  );
}

/** Whether anything came in, went out or is expected to (CF17). */
function hasMoney({ months }: Flow) {
  return months.some(
    (month) => month.in_cents + month.out_cents + month.expected_in_cents + month.expected_out_cents > 0,
  );
}

function Figure({ label, cents, children }: { label: string; cents: number; children?: ReactNode }) {
  return (
    <div>
      <p className="text-[13px] leading-[18px] font-semibold">{label}</p>
      <p className="num text-[24px] leading-[30px] font-medium tracking-[-0.02em]">{price(cents)}</p>
      {children}
    </div>
  );
}

/** The balance today, and at the end of the last forecast month (CF14). */
function Balances({ flow, likely }: { flow: Flow; likely: boolean }) {
  const last = flow.months[flow.months.length - 1];
  if (flow.balance_cents === null || last.balance_cents === null) return null;
  return (
    <div className="mt-1 flex gap-10">
      <Figure label="Balance today" cents={flow.balance_cents} />
      <Figure label={`Expected by ${formatDate(lastDayOf(last.key))}`} cents={last.balance_cents}>
        {likely && last.likely_balance_cents !== null && (
          <p className="text-[13px] leading-[18px] text-muted">
            <span className="num">{price(last.likely_balance_cents)}</span> with likely deals and drafts
          </p>
        )}
      </Figure>
    </div>
  );
}

const SWATCH = "h-2.5 w-2.5 flex-none rounded-[3px]";

/** The colors by name, which can't carry the meaning alone, each beside a mark drawn as the chart draws it. */
function Legend({ balance, likely }: { balance: boolean; likely: boolean }) {
  return (
    <ul aria-label="Legend" className="mt-1.5 flex flex-wrap gap-x-4 gap-y-0.5 text-[13px] leading-[18px]">
      <Named name="Money in">
        <span className={`${SWATCH} bg-sea-green`} />
      </Named>
      <Named name="Money out">
        <span className={`${SWATCH} bg-marigold`} />
      </Named>
      {balance && (
        <Named name="Balance">
          <span className="w-4 flex-none border-t-2 border-ink" />
        </Named>
      )}
      <Named name="Expected">
        <span className={`${SWATCH} border-2 border-sea-green bg-sea-green-soft`} />
        <span className={`${SWATCH} border-2 border-marigold bg-marigold-soft`} />
        {balance && <span className="w-4 flex-none border-t-2 border-dashed border-ink" />}
      </Named>
      {likely && (
        <Named name="Likely deals and drafts">
          <span className="h-2.5 w-4 flex-none border-t-2 border-cerulean bg-cerulean-soft" />
        </Named>
      )}
    </ul>
  );
}

function Named({ name, children }: { name: string; children: ReactNode }) {
  return (
    <li className="flex items-center gap-1.5">
      <span aria-hidden="true" className="flex items-center gap-0.5">
        {children}
      </span>
      {name}
    </li>
  );
}
