import { Check } from "lucide-react";

import { price } from "../lib/money";
import { SIDES, behindFigure, behindTotal, figuresOf, type Behind } from "./figures";
import type { Stop } from "./queries";

type Open = (behind: Behind, opener: HTMLElement) => void;

/** A row that's all one button, which opens the entries behind its amount (Z14). */
const ROW = "group flex w-full cursor-pointer items-center gap-2 rounded-control py-1 text-left";
const AMOUNT = "num ml-auto decoration-line underline-offset-4 group-hover:underline";

function Difference({ difference }: { difference: bigint }) {
  if (difference === 0n) {
    return (
      <p className="flex items-center justify-center gap-2">
        <Check size={18} aria-hidden="true" className="text-sea-green-text" />
        Balanced
      </p>
    );
  }
  const which =
    difference > 0n
      ? `What the business owns is ${price(difference)} more than the other side.`
      : `The other side is ${price(-difference)} more than what the business owns.`;
  return <p className="text-center text-raspberry-text">The two sides don't balance. {which}</p>;
}

/** What the business owns beside what it owes, each with its total, and whether they're equal (Z2 to Z5). */
export function BalanceColumns({ stop, onOpen }: { stop: Stop; onOpen: Open }) {
  return (
    <>
      <div className="grid grid-cols-2">
        {SIDES.map(({ side, heading, total }) => (
          <section key={side} aria-label={heading} className="flex min-w-0 flex-col px-3">
            <h3 className="mb-1 text-[13px] leading-[18px] font-semibold">{heading}</h3>
            <ul>
              {figuresOf(side).map((figure) => (
                <li key={figure.key}>
                  <button
                    type="button"
                    className={ROW}
                    onClick={(event) => onOpen(behindFigure(figure), event.currentTarget)}
                  >
                    <span
                      aria-hidden="true"
                      className="size-2.5 flex-none rounded-full"
                      style={{ background: figure.color }}
                    />
                    {figure.label} <span className={AMOUNT}>{price(stop.figures[figure.key])}</span>
                  </button>
                </li>
              ))}
            </ul>
            <button
              type="button"
              aria-label={`${total} ${price(stop.totals[side])}`}
              className={`${ROW} mt-auto pt-2 font-semibold`}
              onClick={(event) => onOpen(behindTotal(side), event.currentTarget)}
            >
              Total <span className={`${AMOUNT} text-[20px] leading-7`}>{price(stop.totals[side])}</span>
            </button>
          </section>
        ))}
      </div>
      <div role="status" className="mt-2">
        <Difference difference={stop.difference} />
      </div>
    </>
  );
}
