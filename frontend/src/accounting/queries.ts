import { useQuery } from "@tanstack/react-query";

import type { LatePart } from "../components/charts/lateParts";
import { api } from "../lib/api";
import type { CentsSum } from "../lib/money";
import { useToday } from "../lib/useToday";

/** Whose money: what customers owe the business, or what it owes suppliers (J2). */
export type Side = "customers" | "suppliers";

/** One open invoice or bill, with what was owed on it on the chosen day (J13). */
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
  /** Whoever has the oldest money outstanding first (J11). */
  organizations: AgedOrganization[];
  parts: Record<LatePart, CentsSum>;
  total: CentsSum;
};

/**
 * The balances on the chosen day, or today's with none chosen. Keyed by today too, so they're
 * read again when the day changes (J15). While another day is read, the one before stays on
 * screen, but never the other side's.
 */
export function useAgedBalances(side: Side, date: string | null) {
  const today = useToday();
  return useQuery({
    queryKey: ["aged-balances", side, date, today],
    queryFn: () => api<AgedBalancesReply>(`/accounting/aged-balances?side=${side}${date ? `&on=${date}` : ""}`),
    placeholderData: (previous, query) => (query?.queryKey[1] === side ? previous : undefined),
  });
}
