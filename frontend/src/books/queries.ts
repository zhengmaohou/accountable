import { keepPreviousData, useInfiniteQuery, useQuery } from "@tanstack/react-query";

import { api } from "../lib/api";
import type { CentsSum } from "../lib/money";
import { useToday } from "../lib/useToday";
import type { FigureKey, Side } from "./figures";

export type StopReply = { on: string } & Record<`${FigureKey | Side | "difference"}_cents`, CentsSum>;

export type BalanceSheetReply = { stops: StopReply[] };

/** One day of the balance sheet, with its sums read as BigInts. */
export type Stop = {
  on: string;
  figures: Record<FigureKey, bigint>;
  /** Each column's total, worked out by the backend from its own figures. */
  totals: Record<Side, bigint>;
  /** What's owned less the other side. */
  difference: bigint;
};

function readStop(stop: StopReply): Stop {
  return {
    on: stop.on,
    figures: {
      cash: BigInt(stop.cash_cents),
      receivable: BigInt(stop.receivable_cents),
      payable: BigInt(stop.payable_cents),
      tax_payable: BigInt(stop.tax_payable_cents),
      owners_equity: BigInt(stop.owners_equity_cents),
      profit: BigInt(stop.profit_cents),
    },
    totals: { owned: BigInt(stop.owned_cents), owed: BigInt(stop.owed_cents) },
    difference: BigInt(stop.difference_cents),
  };
}

function readStops(reply: BalanceSheetReply) {
  return reply.stops.map(readStop);
}

/**
 * Every stop in one reply, so the slider needs no request (Z9). Keyed by the day, so it's read
 * again when the day changes, keeping the day before's on screen until the new one arrives.
 */
export function useBalanceSheet() {
  const today = useToday();
  return useQuery({
    queryKey: ["books", "balance-sheet", today],
    queryFn: () => api<BalanceSheetReply>("/books/balance-sheet"),
    select: readStops,
    placeholderData: keepPreviousData,
  });
}

export type Entry = {
  id: number;
  entry_date: string;
  event: string;
  link: string;
  /** The record's name, such as "INV-0042". */
  name: string;
  created_by: { id: string; name: string } | null;
  lines: { account: string; debit_cents: number; credit_cents: number }[];
};

export type EntriesReply = { total: number; entries: Entry[] };

export const ENTRIES_PAGE = 100;

/** The entries on any of these accounts dated up to the day, newest first, 100 at a time (Z16). */
export function useEntries(accounts: readonly string[], until: string) {
  const today = useToday();
  const asked = new URLSearchParams(accounts.map((account) => ["account", account]));
  asked.set("to", until);
  asked.set("limit", String(ENTRIES_PAGE));
  return useInfiniteQuery({
    queryKey: ["books", "entries", asked.toString(), today],
    queryFn: ({ pageParam }) => api<EntriesReply>(`/books/entries?${asked.toString()}&offset=${pageParam}`),
    initialPageParam: 0,
    getNextPageParam: (last, pages) => {
      const read = pages.reduce((count, page) => count + page.entries.length, 0);
      return read < last.total && last.entries.length > 0 ? read : undefined;
    },
  });
}
