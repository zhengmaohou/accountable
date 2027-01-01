import { act, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { mockApi, renderApp } from "../test-utils";
import { useCashFlow } from "./queries";
import { EMPTY } from "./test-flow";

function ReadFor() {
  return <p>Read for {useCashFlow().data?.today}</p>;
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 9, 31, 12, 0) });
});

afterEach(() => {
  vi.useRealTimers();
});

describe("reading the cash flow", () => {
  it("reads it again once the day has changed, and not before", async () => {
    // As the backend does, it answers for its own today.
    let today = "2026-10-31";
    const calls = mockApi({ "GET /cash-flow": () => ({ body: { ...EMPTY, today } }) });
    renderApp(<ReadFor />);
    await screen.findByText("Read for 2026-10-31");

    vi.setSystemTime(new Date(2026, 9, 31, 23, 59));
    act(() => void window.dispatchEvent(new Event("focus")));
    expect(calls).toHaveLength(1);

    today = "2026-11-01";
    vi.setSystemTime(new Date(2026, 10, 1, 0, 1));
    act(() => void window.dispatchEvent(new Event("focus")));
    await screen.findByText("Read for 2026-11-01");
    await waitFor(() => expect(calls).toHaveLength(2));
  });
});
