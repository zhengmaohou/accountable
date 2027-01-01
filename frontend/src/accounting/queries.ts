import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef } from "react";

import type { LatePart } from "../components/charts/lateParts";
import { api } from "../lib/api";
import type { CentsSum } from "../lib/money";
import { useToday } from "../lib/useToday";

/** Whose money: what customers owe the business, or what it owes suppliers (J17). */
export type Side = "customers" | "suppliers";

/** One open invoice or bill, with what was owed on it on the chosen day (J28). */
export type AgedItem = {
  id: number;
  /** An invoice's number, or a bill's bill number. */
  number: string;
  /** An invoice's issue date, or a bill's bill date. */
  issued_on: string;
  due_date: string;
  days_past_due: number;
  part: LatePart;
  owed_cents: number;
};

export type AgedOrganization = {
  id: number;
  name: string;
  parts: Record<LatePart, CentsSum>;
  total: CentsSum;
  /** Earliest due first. */
  items: AgedItem[];
};

export type AgedBalancesReply = {
  /** The day the balances are as of. */
  on: string;
  /** Whoever has the oldest money outstanding first (J26). */
  organizations: AgedOrganization[];
  parts: Record<LatePart, CentsSum>;
  total: CentsSum;
};

/**
 * The balances on the chosen day, or today's with none chosen, read again when the day changes
 * (J30). The day isn't in the key, because a new key whose first read fails shows nothing, and
 * what's on screen has to stay (N6). While another date is read, the one before stays on
 * screen, but never the other side's.
 */
export function useAgedBalances(side: Side, date: string | null) {
  const balances = useQuery({
    queryKey: ["aged-balances", side, date],
    queryFn: () => api<AgedBalancesReply>(`/accounting/aged-balances?side=${side}${date ? `&on=${date}` : ""}`),
    placeholderData: (previous, query) => (query?.queryKey[1] === side ? previous : undefined),
  });

  const today = useToday();
  const readFor = useRef(today);
  const { refetch } = balances;
  useEffect(() => {
    if (readFor.current === today) return;
    readFor.current = today;
    void refetch();
  }, [today, refetch]);

  return balances;
}
