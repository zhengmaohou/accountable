import { useQuery } from "@tanstack/react-query";
import { useEffect } from "react";

import { api } from "../lib/api";
import { useToday } from "../lib/useToday";

/** Something expected on one day, in whole cents, and whose it is, if anyone's. */
type ExpectedItem = { id: number; organization: string | null; expected_on: string; cents: number };

/** An open invoice at its balance, or an unpaid bill at its total (CF7). */
export type ExpectedDocument = ExpectedItem & { number: string; due_on: string };

/** An open deal, with its value in whole dollars, or a draft invoice called by its deal's name (CF10). */
export type LikelyItem = ExpectedItem & { name: string } & (
    { kind: "deal"; close_date: string; value: number; probability: number } | { kind: "draft" }
  );

/** What's behind a month's expected figures, each list in the order it's shown. */
export type Expected = { invoices: ExpectedDocument[]; bills: ExpectedDocument[]; likely: LikelyItem[] };

export type Month = {
  /** Such as "2026-10". */
  key: string;
  /** Such as "Oct". */
  label: string;
  in_cents: number;
  out_cents: number;
  expected_in_cents: number;
  expected_out_cents: number;
  likely_cents: number;
  /** At the month's end, so it's a forecast from the current month on. Null where there's no balance (CF5, CF6). */
  balance_cents: number | null;
  /** The balance with the likely money. Null in the finished months too. */
  likely_balance_cents: number | null;
  /** Null for a month that has finished. */
  expected: Expected | null;
};

/** Everything the panel draws, worked out with the backend's today (CF2). */
export type CashFlow = {
  today: string;
  /** Today's, or null with no opening balance. */
  balance_cents: number | null;
  /** The last 12, ending with the current one, then the three forecast months. */
  months: Month[];
};

export function useCashFlow() {
  const cashFlow = useQuery({ queryKey: ["cash-flow"], queryFn: () => api<CashFlow>("/cash-flow") });

  // The backend works the figures out for one day, so a new day means reading them again.
  const today = useToday();
  const figuresFor = cashFlow.data?.today;
  const { refetch } = cashFlow;
  useEffect(() => {
    if (figuresFor !== undefined && figuresFor < today) void refetch();
  }, [figuresFor, today, refetch]);

  return cashFlow;
}
