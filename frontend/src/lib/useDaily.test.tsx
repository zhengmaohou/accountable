import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { queryDefaults } from "./queryDefaults";
import { useDaily } from "./useDaily";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 9, 31, 23, 59) });
});

afterEach(() => {
  vi.useRealTimers();
});

function nextDay() {
  vi.setSystemTime(new Date(2026, 10, 1, 0, 1));
  act(() => void window.dispatchEvent(new Event("focus")));
}

/** Reads a thing by its name, answered by `read`. */
function daily(read: (name: string) => Promise<string>) {
  const client = new QueryClient({ defaultOptions: queryDefaults });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const view = renderHook(
    ({ name }) => useQuery({ ...useDaily<string>(["things", name]), queryFn: () => read(name) }),
    {
      wrapper,
      initialProps: { name: "one" },
    },
  );
  return { client, ...view };
}

describe("a read that follows today", () => {
  it("keeps the day before's reply until the new one arrives", async () => {
    let release: (reply: string) => void = () => undefined;
    const read = vi.fn<(name: string) => Promise<string>>().mockResolvedValueOnce("Saturday");
    read.mockReturnValueOnce(new Promise((resolve) => (release = resolve)));
    const { result } = daily(read);
    await waitFor(() => expect(result.current.data).toBe("Saturday"));

    nextDay();
    await waitFor(() => expect(read).toHaveBeenCalledTimes(2));
    expect(result.current.data).toBe("Saturday");

    act(() => release("Sunday"));
    await waitFor(() => expect(result.current.data).toBe("Sunday"));
  });

  it("keeps it if the new day's read fails, with the error, until one works", async () => {
    const read = vi.fn<(name: string) => Promise<string>>().mockResolvedValueOnce("Saturday");
    read.mockRejectedValueOnce(new Error("No reply")).mockResolvedValueOnce("Sunday");
    const { result } = daily(read);
    await waitFor(() => expect(result.current.data).toBe("Saturday"));

    nextDay();
    await waitFor(() => expect(result.current.error).toBeTruthy());
    expect(result.current.data).toBe("Saturday");

    await act(() => result.current.refetch());
    await waitFor(() => expect(result.current.data).toBe("Sunday"));
    expect(result.current.error).toBeNull();
  });

  it("never shows another thing's reply in its place", async () => {
    const read = (name: string) => (name === "one" ? Promise.resolve("One") : new Promise<string>(() => undefined));
    const { result, rerender } = daily(read);
    await waitFor(() => expect(result.current.data).toBe("One"));
    rerender({ name: "two" });
    expect(result.current.data).toBeUndefined();
  });

  it("never shows a part of the thing in its place, such as a month's list for the cash flow", async () => {
    const { client, result, rerender } = daily(() => new Promise<string>(() => undefined));
    client.setQueryData(["things", "two", "part", "2026-10-31"], "A part");
    rerender({ name: "two" });
    expect(result.current.data).toBeUndefined();
  });
});
