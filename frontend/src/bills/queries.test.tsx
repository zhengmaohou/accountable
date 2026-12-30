import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { toast } from "sonner";
import { afterEach, describe, expect, it, vi } from "vitest";

import { queryDefaults } from "../lib/queryDefaults";
import { holdSaves, mockApi, type Call } from "../test-utils";
import {
  MARKED_PAID_MESSAGE_MS,
  useBill,
  useBills,
  useMarkBill,
  useMoney,
  useSaveBill,
  type Bill,
  type Summary,
} from "./queries";

const BILL: Bill = {
  id: 5,
  organization_id: 7,
  organization_name: "Lumen Stack",
  number: "LS-20418",
  bill_date: "2026-10-01",
  due_date: "2026-10-31",
  amount_cents: 125000,
  tax_cents: 11094,
  total_cents: 136094,
  category: "software",
  notes: null,
  paid_on: null,
};
const FAILED = () => ({ status: 500, body: { detail: "Something went wrong." } });

function summaryFor(today: string): Summary {
  const nothing = { total_cents: 0, count: 0 };
  return { today, owed: nothing, overdue: nothing, due_soon: nothing, due: [], months: [] };
}

function setup() {
  const client = new QueryClient({ defaultOptions: queryDefaults });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return { client, wrapper };
}

function sent(calls: Call[]) {
  return calls.map(({ method, path, body }) => ({ method, path, body }));
}

const BEFORE_MIDNIGHT = new Date(2026, 9, 31, 23, 58);
const AFTER_MIDNIGHT = new Date(2026, 10, 1, 0, 2);

afterEach(() => {
  vi.useRealTimers();
});

describe("reading bills", () => {
  it("reads every bill, one supplier's, one bill and the Money section from the bills area's own routes", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: BEFORE_MIDNIGHT });
    const calls = mockApi({
      "GET /bills": [BILL],
      "GET /bills?organization_id=7": [BILL],
      "GET /bills/5": BILL,
      "GET /bills/summary": summaryFor("2026-10-31"),
    });
    const { wrapper } = setup();
    const all = renderHook(() => useBills(), { wrapper });
    const theirs = renderHook(() => useBills(7), { wrapper });
    const one = renderHook(() => useBill(5), { wrapper });
    const money = renderHook(() => useMoney(), { wrapper });

    await waitFor(() => expect(money.result.current.data?.today).toBe("2026-10-31"));
    await waitFor(() => expect(all.result.current.data).toEqual([BILL]));
    await waitFor(() => expect(theirs.result.current.data).toEqual([BILL]));
    await waitFor(() => expect(one.result.current.data).toEqual(BILL));
    expect(calls.map((call) => call.path).sort()).toEqual([
      "/bills",
      "/bills/5",
      "/bills/summary",
      "/bills?organization_id=7",
    ]);
  });

  it("reads the Money section again when the day changes, because the backend worked it out for one day", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: BEFORE_MIDNIGHT });
    let today = "2026-10-31";
    const calls = mockApi({ "GET /bills/summary": () => ({ body: summaryFor(today) }) });
    const { wrapper } = setup();
    const money = renderHook(() => useMoney(), { wrapper });
    await waitFor(() => expect(money.result.current.data?.today).toBe("2026-10-31"));
    expect(calls).toHaveLength(1);

    today = "2026-11-01";
    vi.setSystemTime(AFTER_MIDNIGHT);
    act(() => {
      window.dispatchEvent(new Event("focus"));
    });

    await waitFor(() => expect(money.result.current.data?.today).toBe("2026-11-01"));
    expect(calls).toHaveLength(2);
  });
});

describe("saving a bill", () => {
  const values = {
    organization_id: 7,
    number: "LS-20418",
    bill_date: "2026-10-01",
    due_date: "2026-10-31",
    amount_cents: 125000,
    tax_cents: 0,
    category: "software" as const,
    notes: null,
  };

  it("adds one with a POST, and edits one with a PATCH to its own address", async () => {
    const calls = mockApi({ "POST /bills": BILL, "PATCH /bills/5": BILL });
    const { wrapper } = setup();
    const add = renderHook(() => useSaveBill(), { wrapper });
    const edit = renderHook(() => useSaveBill(5), { wrapper });

    await act(() => add.result.current.mutateAsync(values));
    await act(() => edit.result.current.mutateAsync({ ...values, paid_on: "2026-10-20" }));

    expect(sent(calls)).toEqual([
      { method: "POST", path: "/bills", body: values },
      { method: "PATCH", path: "/bills/5", body: { ...values, paid_on: "2026-10-20" } },
    ]);
  });
});

describe("marking a bill", () => {
  function marking(routes: Record<string, unknown>) {
    const calls = mockApi(routes);
    const { wrapper } = setup();
    const { result } = renderHook(() => useMarkBill(), { wrapper });
    return { calls, mark: (id: number, paid: boolean) => result.current.mark(id, paid) };
  }

  it("posts nothing to mark-paid, and says so with Mark unpaid on a message that stays 10 seconds", async () => {
    const success = vi.spyOn(toast, "success");
    const { calls, mark } = marking({
      "POST /bills/5/mark-paid": { ...BILL, paid_on: "2026-10-31" },
      "POST /bills/5/mark-unpaid": BILL,
    });

    await act(() => mark(5, true));

    expect(sent(calls)).toEqual([{ method: "POST", path: "/bills/5/mark-paid", body: undefined }]);
    expect(MARKED_PAID_MESSAGE_MS).toBe(10_000);
    expect(success).toHaveBeenCalledWith(
      "Bill marked paid.",
      expect.objectContaining({ duration: 10_000, action: expect.objectContaining({ label: "Mark unpaid" }) }),
    );

    // The message's button puts the slip right in one click.
    const { action } = success.mock.calls[0][1] as unknown as { action: { onClick: () => void } };
    await act(async () => action.onClick());
    await waitFor(() => expect(success).toHaveBeenCalledWith("Bill marked unpaid."));
    expect(sent(calls)[1]).toEqual({ method: "POST", path: "/bills/5/mark-unpaid", body: undefined });
  });

  it("marks one bill once, however quickly it's asked, and still marks another meanwhile", async () => {
    const { calls, mark } = marking({ "POST /bills/5/mark-paid": BILL, "POST /bills/6/mark-paid": BILL });
    const release = holdSaves();

    let marks: Promise<void>[] = [];
    act(() => {
      marks = [mark(5, true), mark(5, true), mark(6, true)];
    });
    release();
    await act(() => Promise.all(marks));

    expect(calls.map((call) => call.path)).toEqual(["/bills/5/mark-paid", "/bills/6/mark-paid"]);
  });

  it("ignores a double click's second press that lands once the first is saved, when the button has turned over", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: BEFORE_MIDNIGHT });
    const success = vi.spyOn(toast, "success");
    const { calls, mark } = marking({
      "POST /bills/5/mark-paid": BILL,
      "POST /bills/5/mark-unpaid": BILL,
      "POST /bills/6/mark-unpaid": BILL,
    });

    await act(() => mark(5, true));
    // The row's button now reads Mark unpaid, under a pointer that is still double clicking.
    vi.setSystemTime(BEFORE_MIDNIGHT.getTime() + 300);
    await act(() => mark(5, false));
    expect(calls.map((call) => call.path)).toEqual(["/bills/5/mark-paid"]);

    // Another bill isn't held up, and nor is this one once the double click is over.
    await act(() => mark(6, false));
    vi.setSystemTime(BEFORE_MIDNIGHT.getTime() + 600);
    await act(() => mark(5, false));
    expect(calls.map((call) => call.path)).toEqual([
      "/bills/5/mark-paid",
      "/bills/6/mark-unpaid",
      "/bills/5/mark-unpaid",
    ]);
    expect(success).toHaveBeenCalledTimes(3);
  });

  it("lets the message's Mark unpaid through at once, because that press is meant", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: BEFORE_MIDNIGHT });
    const success = vi.spyOn(toast, "success");
    const { calls, mark } = marking({ "POST /bills/5/mark-paid": BILL, "POST /bills/5/mark-unpaid": BILL });

    await act(() => mark(5, true));
    const { action } = success.mock.calls[0][1] as unknown as { action: { onClick: () => void } };
    await act(async () => action.onClick());

    await waitFor(() => expect(calls.map((call) => call.path)).toEqual(["/bills/5/mark-paid", "/bills/5/mark-unpaid"]));
  });

  it("says so when it fails, with no Mark unpaid, and can be asked again", async () => {
    const failure = vi.spyOn(toast, "error");
    const success = vi.spyOn(toast, "success");
    const { calls, mark } = marking({ "POST /bills/5/mark-paid": FAILED });

    await act(() => mark(5, true));
    expect(failure).toHaveBeenCalledWith("Something went wrong.");
    expect(success).not.toHaveBeenCalled();

    await act(() => mark(5, true));
    expect(calls).toHaveLength(2);
  });
});
