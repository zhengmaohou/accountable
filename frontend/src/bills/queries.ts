import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef } from "react";

import { api } from "../lib/api";
import { useNotify } from "../lib/notify";
import { useWrite, type Authorship } from "../lib/records";
import { useToday } from "../lib/useToday";

/** The kinds of spending a bill is filed under. bills.ts has their order, names and colors (BL6). */
export type Category = "software" | "contractors" | "travel" | "office" | "marketing" | "other";

/** A bill's money is always whole cents, never a decimal, and the backend works out the total (BL5). */
export type Bill = {
  id: number;
  organization_id: number;
  /** The supplier's name. Every bill has a supplier (BL2). */
  organization_name: string;
  number: string;
  bill_date: string;
  due_date: string;
  amount_cents: number;
  tax_cents: number;
  total_cents: number;
  category: Category;
  notes: string | null;
  /** The date it was paid, or null while it's unpaid. bills.ts works its status out from this (BL8). */
  paid_on: string | null;
};
export type BillDetail = Bill & Authorship;

/** What a form sends. Only the Edit form of a paid bill sends the date paid (BL9). */
export type BillValues = Pick<
  Bill,
  "organization_id" | "number" | "bill_date" | "due_date" | "amount_cents" | "tax_cents" | "category" | "notes"
> & { paid_on?: string };

/** Some bills' totals, and how many bills they are. */
export type Figure = { total_cents: number; count: number };

/** One month's spending, with the cents spent under each category's own key. */
export type MonthSpending = { month: string; label: string; total_cents: number } & Record<Category, number>;

/** Everything in the dashboard's Money section, worked out with the backend's today (BL20). */
export type Summary = {
  today: string;
  owed: Figure;
  overdue: Figure;
  due_soon: Figure;
  /** The unpaid bills due today or in the 30 days after, in due date order. */
  due: Bill[];
  months: MonthSpending[];
};

/** Long enough to reach Mark unpaid on the message from the keyboard, which doesn't pause it (BL9). */
export const MARKED_PAID_MESSAGE_MS = 10_000;

/** Every bill, or one supplier's, by due date. */
export function useBills(organizationId?: number) {
  return useQuery({
    queryKey: organizationId === undefined ? ["bills"] : ["bills", { organization_id: organizationId }],
    queryFn: () => api<Bill[]>(organizationId === undefined ? "/bills" : `/bills?organization_id=${organizationId}`),
  });
}

export function useBill(id: number) {
  return useQuery({ queryKey: ["bills", id], queryFn: () => api<BillDetail>(`/bills/${id}`) });
}

export function useMoney() {
  const money = useQuery({ queryKey: ["bills", "summary"], queryFn: () => api<Summary>("/bills/summary") });

  // The backend works the figures out for one day, so a new day means reading them again.
  const today = useToday();
  const figuresFor = money.data?.today;
  const { refetch } = money;
  useEffect(() => {
    if (figuresFor !== undefined && figuresFor < today) void refetch();
  }, [figuresFor, today, refetch]);

  return money;
}

export function useSaveBill(id?: number) {
  return useWrite((values: BillValues) =>
    id === undefined
      ? api<BillDetail>("/bills", { method: "POST", body: values })
      : api<BillDetail>(`/bills/${id}`, { method: "PATCH", body: values }),
  );
}

/** The longest a double click takes. Its second press can land after the first has been saved. */
const DOUBLE_CLICK_MS = 500;

type Asking = { id: number; paid: boolean };

/**
 * Marks a bill paid or unpaid, and says so (BL9). Each bill is marked once however quickly
 * it's asked for. A button only disables once the page redraws. And once a mark is saved,
 * everything is read again: the button turns into its opposite under the pointer, or the
 * table sorts the bill away and puts another bill's button there. So a double click's second
 * press would undo the first, or mark a bill nobody chose. Marking paid's message has Mark
 * unpaid on it, so a slip takes one click to put right, and that press is meant, so it goes
 * through at once.
 */
export function useMarkBill() {
  const asked = useRef(new Set<number>());
  // The marks that are saved and still having everything read again, and when the last one ended.
  const settling = useRef(new Set<Asking>());
  const settled = useRef(0);
  const save = useWrite(async (asking: Asking) => {
    const bill = await api<BillDetail>(`/bills/${asking.id}/mark-${asking.paid ? "paid" : "unpaid"}`, {
      method: "POST",
    });
    settling.current.add(asking);
    return bill;
  });
  const notify = useNotify();

  function isSecondPress(id: number) {
    const justMarked = settling.current.size > 0 || Date.now() - settled.current < DOUBLE_CLICK_MS;
    return asked.current.has(id) || justMarked;
  }

  async function mark(id: number, paid: boolean, { meant = false } = {}) {
    if (!meant && isSecondPress(id)) return;
    const asking = { id, paid };
    asked.current.add(id);
    try {
      await save.mutateAsync(asking);
      if (paid)
        notify.success("Bill marked paid.", {
          duration: MARKED_PAID_MESSAGE_MS,
          action: { label: "Mark unpaid", onClick: () => void mark(id, false, { meant: true }) },
        });
      else notify.success("Bill marked unpaid.");
    } catch (error) {
      notify.error(error instanceof Error ? error.message : "Something went wrong.");
    } finally {
      asked.current.delete(id);
      if (settling.current.delete(asking)) settled.current = Date.now();
    }
  }

  return { mark, pending: save.isPending };
}
