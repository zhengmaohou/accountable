import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { Toaster } from "sonner";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { queryDefaults } from "../../lib/queryDefaults";
import { holdSaves, mockApi, type Call } from "../../test-utils";
import type { BillDetail } from "../queries";
import { Bill } from "./Bill";

const ALEX = { id: "alex", name: "Alex Rivera" };
const DANA = { id: "dana", name: "Dana Whitfield" };
const ADDED = "2026-10-02T12:00:00Z";
const CHANGED = "2026-10-20T12:00:00Z";

// Today is October 31, 2026, which is the day this bill is due.
const UNPAID: BillDetail = {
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
  notes: "Annual plan,\n25 seats",
  paid_on: null,
  created_at: ADDED,
  created_by: ALEX,
  updated_at: ADDED,
  updated_by: ALEX,
};
const OVERDUE: BillDetail = { ...UNPAID, due_date: "2026-10-30" };
const PAID: BillDetail = { ...UNPAID, paid_on: "2026-10-20", updated_at: CHANGED, updated_by: DANA };

const FAILED = { status: 500, body: { detail: "Something went wrong." } };
const MISSING = { status: 404, body: { detail: "Bill not found" } };

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 9, 31, 12, 0) });
});

afterEach(() => {
  vi.useRealTimers();
});

function Address() {
  return <output data-testid="address">{useLocation().pathname}</output>;
}

function show(address: string) {
  const client = new QueryClient({ defaultOptions: queryDefaults });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[address]}>
        <Routes>
          <Route path="/bills/:id" element={<Bill AddSupplier={() => null} />} />
          <Route path="*" element={<Address />} />
        </Routes>
        <Toaster />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return client;
}

/** A backend holding this bill, whose marks change what the next read gets. */
function backend(bill: BillDetail, routes: Record<string, unknown> = {}) {
  let held = bill;
  const marking = (paid_on: string | null) => () => {
    held = { ...held, paid_on, updated_at: CHANGED, updated_by: DANA };
    return { body: held };
  };
  return mockApi({
    [`GET /bills/${bill.id}`]: () => ({ body: held }),
    [`POST /bills/${bill.id}/mark-paid`]: marking("2026-10-31"),
    [`POST /bills/${bill.id}/mark-unpaid`]: marking(null),
    [`DELETE /bills/${bill.id}`]: () => ({ status: 204, body: null }),
    "GET /organizations": [],
    ...routes,
  });
}

async function showBill(bill: BillDetail = UNPAID, routes: Record<string, unknown> = {}) {
  const calls = backend(bill, routes);
  const client = show(`/bills/${bill.id}`);
  await screen.findByRole("heading", { level: 1, name: `Bill ${bill.number}` });
  return { calls, client };
}

function panel(name: string) {
  return within(screen.getByRole("region", { name }));
}

/** The details panel's lines, as label and value. */
function details() {
  return Object.fromEntries(
    [...screen.getByRole("region", { name: "Details" }).querySelectorAll("dt")].map((label) => [
      label.textContent,
      label.nextElementSibling?.textContent,
    ]),
  );
}

function headerButtons() {
  return [...screen.getByRole("heading", { level: 1 }).parentElement!.querySelectorAll("button")].map(
    (button) => button.textContent,
  );
}

function press(name: string) {
  fireEvent.click(screen.getByRole("button", { name }));
}

function writes(calls: Call[]) {
  return calls.filter((call) => call.method !== "GET").map(({ method, path, body }) => ({ method, path, body }));
}

describe("an unpaid bill's page", () => {
  it("is titled with its number, with its status chip and Mark paid before Edit and Delete", async () => {
    await showBill();
    expect(document.title).toBe("Bill LS-20418 | Accountable");
    // Due today, so not overdue yet.
    expect(screen.getByText("Unpaid").className).toContain("bg-chip-info");
    expect(headerButtons()).toEqual(["Mark paid", "Edit", "Delete"]);
  });

  it("shows its total, its supplier as a link, its category, its dates and its two amounts", async () => {
    await showBill();
    expect(panel("Details").getByText("$1,360.94").className).toContain("text-[24px]");
    expect(details()).toEqual({
      Supplier: "Lumen Stack",
      Category: "Software",
      "Bill date": "Oct 1, 2026",
      "Due date": "Oct 31, 2026",
      "Amount before tax": "$1,250.00",
      Tax: "$110.94",
    });
    expect(panel("Details").getByRole("link", { name: "Lumen Stack" }).getAttribute("href")).toBe("/organizations/7");
    const dot = panel("Details").getByText("Software").querySelector<HTMLElement>("[aria-hidden]")!;
    expect(dot.style.background).toBe("var(--color-sea-green)");
  });

  it("shows its notes with their line breaks, and who added it", async () => {
    await showBill();
    const notes = panel("Notes").getByText(/^Annual plan/);
    expect(notes.textContent).toBe("Annual plan,\n25 seats");
    expect(notes.className).toContain("whitespace-pre-wrap");
    expect(panel("Details").getByText(/^Added by Alex Rivera on/).textContent).toBe(
      "Added by Alex Rivera on Oct 2, 2026",
    );
    expect(panel("Details").queryByText(/^Last changed/)).toBeNull();
  });

  it("says so when it has no notes, and has no timeline", async () => {
    await showBill({ ...UNPAID, notes: null });
    expect(panel("Notes").getByText("No notes.")).toBeTruthy();
    // Apart from the messages' own region, which Sonner adds.
    const panels = screen.getAllByRole("region").map((region) => region.getAttribute("aria-label"));
    expect(panels.filter((name) => !name?.startsWith("Notifications"))).toEqual(["Details", "Notes"]);
    expect(screen.queryByRole("button", { name: "Log activity" })).toBeNull();
  });
});

describe("an overdue bill's page", () => {
  it("says Overdue in the alert tone, and still offers Mark paid", async () => {
    await showBill(OVERDUE);
    expect(screen.getByText("Overdue").className).toContain("bg-chip-alert");
    expect(headerButtons()[0]).toBe("Mark paid");
  });
});

describe("a paid bill's page", () => {
  it("says Paid, shows the date paid and who last changed it, and offers Mark unpaid", async () => {
    await showBill(PAID);
    expect(screen.getByText("Paid").className).toContain("bg-sea-green");
    expect(details()["Date paid"]).toBe("Oct 20, 2026");
    expect(headerButtons()).toEqual(["Mark unpaid", "Edit", "Delete"]);
    expect(panel("Details").getByText(/^Last changed/).textContent).toBe(
      "Last changed by Dana Whitfield on Oct 20, 2026",
    );
  });
});

describe("marking a bill from its page", () => {
  it("marks it paid once however quickly it's pressed, says so, and stays on the page", async () => {
    const { calls } = await showBill();
    const release = holdSaves();
    press("Mark paid");
    press("Mark paid");
    release();

    expect(await screen.findByText("Bill marked paid.")).toBeTruthy();
    expect(writes(calls)).toEqual([{ method: "POST", path: "/bills/5/mark-paid", body: undefined }]);
    expect(await screen.findByText("Paid")).toBeTruthy();
    expect(details()["Date paid"]).toBe("Oct 31, 2026");
    expect(headerButtons()[0]).toBe("Mark unpaid");
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Bill LS-20418");
  });

  it("holds the button back while the mark is on its way", async () => {
    await showBill();
    const release = holdSaves();
    press("Mark paid");
    await waitFor(() =>
      expect(screen.getByRole<HTMLButtonElement>("button", { name: "Mark paid" }).disabled).toBe(true),
    );
    release();
    expect(await screen.findByRole("button", { name: "Mark unpaid" })).toBeTruthy();
  });

  it("puts a paid bill back with Mark unpaid, which clears the date paid", async () => {
    const { calls } = await showBill(PAID);
    press("Mark unpaid");
    expect(await screen.findByText("Bill marked unpaid.")).toBeTruthy();
    expect(writes(calls)).toEqual([{ method: "POST", path: "/bills/5/mark-unpaid", body: undefined }]);
    expect(await screen.findByText("Unpaid")).toBeTruthy();
    expect(details()["Date paid"]).toBeUndefined();
  });

  it("says so when it fails, and leaves the bill as it was", async () => {
    await showBill(UNPAID, { "POST /bills/5/mark-paid": () => FAILED });
    press("Mark paid");
    expect(await screen.findByText("Something went wrong.")).toBeTruthy();
    expect(screen.getByText("Unpaid")).toBeTruthy();
    expect(headerButtons()[0]).toBe("Mark paid");
  });
});

describe("a bill whose due date passes with its page open", () => {
  it("turns overdue as the day changes", async () => {
    await showBill();
    expect(screen.getByText("Unpaid")).toBeTruthy();

    vi.setSystemTime(new Date(2026, 10, 1, 0, 2));
    act(() => {
      window.dispatchEvent(new Event("focus"));
    });

    expect(await screen.findByText("Overdue")).toBeTruthy();
    expect(screen.queryByText("Unpaid")).toBeNull();
  });
});

describe("editing and deleting from a bill's page", () => {
  it("Edit opens the bill's form", async () => {
    await showBill();
    press("Edit");
    const form = within(await screen.findByRole("dialog", { name: "Edit bill" }));
    expect((form.getByLabelText("Bill number") as HTMLInputElement).value).toBe("LS-20418");
  });

  it("Delete asks first in the dialog's words, then returns to the Bills table", async () => {
    const { calls } = await showBill();
    press("Delete");
    const dialog = within(screen.getByRole("alertdialog", { name: "Delete bill LS-20418 from Lumen Stack?" }));
    expect(
      dialog.getByText("It will leave its supplier's page and the dashboard's figures. This can't be undone."),
    ).toBeTruthy();

    fireEvent.click(dialog.getByRole("button", { name: "Delete bill" }));

    await waitFor(() => expect(screen.getByTestId("address").textContent).toBe("/bills"));
    expect(writes(calls)).toEqual([{ method: "DELETE", path: "/bills/5", body: undefined }]);
    expect(await screen.findByText("Bill deleted.")).toBeTruthy();
  });
});

describe("a bill that isn't there", () => {
  it("says it no longer exists, with a link back to Bills", async () => {
    mockApi({ "GET /bills/99": () => MISSING });
    show("/bills/99");
    expect(await screen.findByRole("heading", { level: 1, name: "This bill no longer exists" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Back to Bills" }).getAttribute("href")).toBe("/bills");
  });

  it.each(["abc", "0", "1.5", "99999999999"])("says the same for /bills/%s without asking", async (id) => {
    const calls = mockApi({});
    show(`/bills/${id}`);
    expect(await screen.findByRole("heading", { level: 1, name: "This bill no longer exists" })).toBeTruthy();
    expect(calls).toEqual([]);
  });

  it("says so when it can't be read, and Try again reads it", async () => {
    let broken = true;
    backend(UNPAID, { "GET /bills/5": () => (broken ? FAILED : { body: UNPAID }) });
    show("/bills/5");
    expect((await screen.findByRole("alert")).textContent).toContain("Couldn't load this.");

    broken = false;
    press("Try again");
    expect(await screen.findByRole("heading", { level: 1, name: "Bill LS-20418" })).toBeTruthy();
  });
});
