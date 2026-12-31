import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router";
import { Toaster, toast } from "sonner";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { queryDefaults } from "../../lib/queryDefaults";
import { fill, holdSaves, mockApi, type Call } from "../../test-utils";
import type { Bill } from "../queries";
import { Bills } from "./Bills";

function bill(id: number, supplier: [number, string], number: string, extra: Partial<Bill>): Bill {
  return {
    id,
    organization_id: supplier[0],
    organization_name: supplier[1],
    number,
    bill_date: "2026-09-20",
    due_date: "2026-10-20",
    amount_cents: 10000,
    tax_cents: 0,
    total_cents: 10000,
    category: "software",
    notes: null,
    paid_on: null,
    ...extra,
  };
}

const LUMEN: [number, string] = [7, "Lumen Stack"];
const SIGNAL: [number, string] = [8, "Signal Yard"];
const ORCHARD: [number, string] = [9, "Orchard Row Properties"];
const TERN: [number, string] = [10, "Tern & Co Design"];

// Today is October 31, 2026.
const LONG_OVERDUE = bill(5, TERN, "TC/0147", { due_date: "2026-09-15", category: "contractors", total_cents: 320000 });
const PAID = bill(4, ORCHARD, "RENT-0412", {
  due_date: "2026-10-11",
  paid_on: "2026-10-09",
  category: "office",
  total_cents: 385000,
});
const OVERDUE = bill(1, LUMEN, "LS-20418", {
  bill_date: "2026-09-20",
  due_date: "2026-10-20",
  amount_cents: 125000,
  tax_cents: 11094,
  total_cents: 136094,
});
const DUE_TODAY = bill(2, SIGNAL, "SY1042", { due_date: "2026-10-31", category: "marketing", total_cents: 4950 });
const UPCOMING = bill(3, LUMEN, "LS-20591", { due_date: "2026-11-30", total_cents: 149703 });
// As the backend lists them: by due date.
const BILLS = [LONG_OVERDUE, PAID, OVERDUE, DUE_TODAY, UPCOMING];

const FAILED = { status: 500, body: { detail: "Something went wrong." } };

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 9, 31, 12, 0) });
});

afterEach(() => {
  vi.useRealTimers();
});

function Address() {
  const location = useLocation();
  return <output data-testid="address">{location.pathname + location.search}</output>;
}

/** A backend holding these bills, whose marks change what the next read gets. */
function backend(rows: Bill[], routes: Record<string, unknown> = {}) {
  let held = rows;
  const marking = (id: number, paid_on: string | null) => () => {
    held = held.map((row) => (row.id === id ? { ...row, paid_on } : row));
    return { body: held.find((row) => row.id === id) };
  };
  return mockApi({
    "GET /bills": () => ({ body: held }),
    "GET /organizations": [],
    ...Object.fromEntries(
      rows.flatMap((row) => [
        [`POST /bills/${row.id}/mark-paid`, marking(row.id, "2026-10-31")],
        [`POST /bills/${row.id}/mark-unpaid`, marking(row.id, null)],
      ]),
    ),
    ...routes,
  });
}

async function showBills(rows: Bill[] = BILLS, address = "/bills", routes: Record<string, unknown> = {}) {
  const calls = backend(rows, routes);
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: queryDefaults })}>
      <MemoryRouter initialEntries={[address]}>
        <Bills AddSupplier={() => null} />
        <Address />
        <Toaster />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  await screen.findByText("Bills", { selector: "h1" });
  // The filter's counts come with the bills.
  if (!routes["GET /bills"]) await waitFor(() => expect(filter()[0][0]).toMatch(/\d$/));
  return calls;
}

/** Each row's cells, read straight from the page. */
function cells() {
  return [...document.querySelectorAll("tbody tr")].map((row) =>
    Array.from((row as HTMLTableRowElement).cells, (cell) => cell.textContent),
  );
}

/** The bill numbers, in the order the table shows them. */
function numbers() {
  return cells().map((row) => row[1]);
}

async function shown() {
  await waitFor(() => expect(numbers().length).toBeGreaterThan(0));
  return numbers();
}

function address() {
  return screen.getByTestId("address").textContent;
}

function button(name: string) {
  return screen.getByRole("button", { name });
}

function press(name: string) {
  fireEvent.click(button(name));
}

function filter() {
  return within(screen.getByRole("group", { name: "Filter by status" }))
    .getAllByRole("button")
    .map((each) => [each.textContent, each.getAttribute("aria-pressed")]);
}

function pressFilter(status: "All" | "Unpaid" | "Overdue" | "Paid") {
  const group = within(screen.getByRole("group", { name: "Filter by status" }));
  fireEvent.click(group.getByRole("button", { name: new RegExp(`^${status}`) }));
}

function writes(calls: Call[]) {
  return calls.filter((call) => call.method !== "GET").map(({ method, path, body }) => ({ method, path, body }));
}

function sortBy(header: string) {
  fireEvent.click(within(document.querySelector("thead")!).getByRole("button", { name: header }));
}

describe("the bills table", () => {
  it("has the seven columns, and opens with what needs paying first, each kind in due date order", async () => {
    await showBills();
    expect(document.title).toBe("Bills | Accountable");
    expect(await shown()).toEqual(["TC/0147", "LS-20418", "SY1042", "LS-20591", "RENT-0412"]);
    // Read straight from the page: asking for each heading by its role takes several times as long.
    const headings = [...document.querySelectorAll("thead th")];
    expect(headings.map((heading) => heading.textContent)).toEqual([
      "Supplier",
      "Bill number",
      "Category",
      "Bill date",
      "Due date",
      "Total",
      "Status",
      "Actions",
    ]);
    expect(headings.map((heading) => heading.getAttribute("aria-sort")).filter(Boolean)).toEqual(["ascending"]);
    expect(headings[6].getAttribute("aria-sort")).toBe("ascending");
  });

  it("shows each bill's supplier, number, category, dates, total with its cents, and status", async () => {
    await showBills();
    await shown();
    expect(cells()[1]).toEqual([
      "Lumen Stack bill LS-20418",
      "LS-20418",
      "Software",
      "Sep 20, 2026",
      "Oct 20, 2026",
      "$1,360.94",
      "Overdue",
      "",
    ]);
    expect(cells()[2].slice(4)).toEqual(["Oct 31, 2026", "$49.50", "Unpaid", ""]);
    expect(cells()[4].slice(5)).toEqual(["$3,850.00", "Paid", ""]);
  });

  it("shows each status as a chip and each category as a dot in its color before its name", async () => {
    await showBills();
    await shown();
    const row = within(screen.getByRole("link", { name: "Lumen Stack bill LS-20418" }).closest("tr")!);
    expect(row.getByText("Overdue").className).toContain("bg-chip-alert");
    const dot = row.getByText("Software").querySelector<HTMLElement>("[aria-hidden]")!;
    expect(dot.style.background).toBe("var(--color-sea-green)");
    expect(screen.getAllByText("Unpaid", { selector: "td span" })[0].className).toContain("bg-chip-info");
    expect(screen.getByText("Paid", { selector: "td span" }).className).toContain("bg-sea-green");
  });

  it("links each row to its bill, by a name no other row has", async () => {
    await showBills();
    await shown();
    expect(screen.getByRole("link", { name: "Lumen Stack bill LS-20418" }).getAttribute("href")).toBe("/bills/1");
    expect(screen.getByRole("link", { name: "Lumen Stack bill LS-20591" }).getAttribute("href")).toBe("/bills/3");
  });

  it("has Mark paid or Mark unpaid before Edit and Delete on every row, naming the bill", async () => {
    await showBills();
    await shown();
    const labels = (number: string) =>
      [
        ...screen
          .getByRole("link", { name: new RegExp(number) })
          .closest("tr")!
          .querySelectorAll("button"),
      ].map((each) => each.getAttribute("aria-label"));
    expect(labels("LS-20418")).toEqual([
      "Mark LS-20418 from Lumen Stack paid",
      "Edit LS-20418 from Lumen Stack",
      "Delete LS-20418 from Lumen Stack",
    ]);
    expect(labels("RENT-0412")[0]).toBe("Mark RENT-0412 from Orchard Row Properties unpaid");
  });

  it("sorts by category in the list's order, keeping level bills in due date order both ways", async () => {
    await showBills();
    await shown();
    sortBy("Category");
    expect(numbers()).toEqual(["LS-20418", "LS-20591", "TC/0147", "RENT-0412", "SY1042"]);
    sortBy("Category");
    expect(numbers()).toEqual(["SY1042", "RENT-0412", "TC/0147", "LS-20418", "LS-20591"]);
  });

  it("sorts by status the other way with paid first, still in due date order within each", async () => {
    await showBills();
    await shown();
    sortBy("Status");
    expect(numbers()).toEqual(["RENT-0412", "SY1042", "LS-20591", "TC/0147", "LS-20418"]);
  });

  it("sorts by total by amount, not as text", async () => {
    await showBills();
    await shown();
    sortBy("Total");
    expect(numbers()).toEqual(["SY1042", "LS-20418", "LS-20591", "TC/0147", "RENT-0412"]);
  });

  it.each([
    ["tern", ["TC/0147"]],
    ["rent-04", ["RENT-0412"]],
    ["MARKET", ["SY1042"]],
    ["overdue", ["TC/0147", "LS-20418"]],
    ["lumen", ["LS-20418", "LS-20591"]],
  ])("finds bills by supplier, number, category and status: %j", async (typed, found) => {
    await showBills();
    await shown();
    fill(screen.getByRole("searchbox", { name: "Search bills" }), typed);
    expect(numbers()).toEqual(found);
  });
});

describe("the status filter", () => {
  it("offers All, Unpaid, Overdue and Paid, each with its count, where Unpaid includes the overdue ones", async () => {
    await showBills();
    expect(filter()).toEqual([
      ["All5", "true"],
      ["Unpaid4", "false"],
      ["Overdue2", "false"],
      ["Paid1", "false"],
    ]);
  });

  it("narrows the table, stays in the address, and works together with the search", async () => {
    await showBills();
    await shown();
    pressFilter("Unpaid");
    expect(numbers()).toEqual(["TC/0147", "LS-20418", "SY1042", "LS-20591"]);
    expect(address()).toBe("/bills?status=unpaid");

    fill(screen.getByRole("searchbox"), "lumen");
    expect(numbers()).toEqual(["LS-20418", "LS-20591"]);

    pressFilter("Overdue");
    expect(numbers()).toEqual(["LS-20418"]);
    expect(address()).toBe("/bills?status=overdue&q=lumen");
    pressFilter("All");
    expect(address()).toBe("/bills?q=lumen");
  });

  it.each([
    ["overdue", ["TC/0147", "LS-20418"]],
    ["paid", ["RENT-0412"]],
    ["unpaid", ["TC/0147", "LS-20418", "SY1042", "LS-20591"]],
    ["nonsense", ["TC/0147", "LS-20418", "SY1042", "LS-20591", "RENT-0412"]],
  ])("opens showing %s bills when the address says so", async (status, found) => {
    await showBills(BILLS, `/bills?status=${status}`);
    expect(await shown()).toEqual(found);
  });
});

describe("one supplier's bills", () => {
  it("shows only theirs, says whose they are, and counts only theirs in the filter", async () => {
    await showBills(BILLS, "/bills?supplier=7");
    expect(await shown()).toEqual(["LS-20418", "LS-20591"]);
    expect(screen.getByText("Bills from Lumen Stack")).toBeTruthy();
    expect(filter().map(([words]) => words)).toEqual(["All2", "Unpaid2", "Overdue1", "Paid0"]);
  });

  it("goes back to every supplier with its button, and has no supplier filter until then", async () => {
    await showBills(BILLS, "/bills?supplier=7&status=unpaid");
    await shown();
    press("Show every supplier");
    expect(numbers()).toEqual(["TC/0147", "LS-20418", "SY1042", "LS-20591"]);
    expect(address()).toBe("/bills?status=unpaid");
    expect(screen.queryByText(/^Bills from/)).toBeNull();
    expect(screen.queryByRole("button", { name: "Show every supplier" })).toBeNull();
  });

  it("says so when that supplier has no bills, and Clear search shows every bill", async () => {
    await showBills(BILLS, "/bills?supplier=99&status=paid&q=x");
    expect(await screen.findByText("No bills match.")).toBeTruthy();
    press("Clear search");
    expect(await shown()).toHaveLength(5);
    expect(address()).toBe("/bills");
  });
});

describe("a bills table with nothing to show", () => {
  it("invites the first bill when there are none, and Add bill opens an empty form", async () => {
    await showBills([]);
    expect(await screen.findByText("No bills yet. Add the first one.")).toBeTruthy();
    fireEvent.click(screen.getAllByRole("button", { name: "Add bill" })[0]);
    const form = within(await screen.findByRole("dialog", { name: "Add bill" }));
    expect((form.getByLabelText("Bill number") as HTMLInputElement).value).toBe("");
  });

  it("says when a filter leaves nothing, and Clear search clears the filter too", async () => {
    await showBills([OVERDUE, UPCOMING], "/bills?status=paid");
    expect(await screen.findByText("No bills match.")).toBeTruthy();
    expect(screen.queryByText("No bills yet. Add the first one.")).toBeNull();
    press("Clear search");
    expect(await shown()).toEqual(["LS-20418", "LS-20591"]);
    expect(address()).toBe("/bills");
  });

  it("says so when it can't be read, and Try again reads it", async () => {
    let broken = true;
    await showBills(BILLS, "/bills", { "GET /bills": () => (broken ? FAILED : { body: BILLS }) });
    expect((await screen.findByRole("alert")).textContent).toContain("Couldn't load this.");
    expect(screen.queryByRole("table")).toBeNull();

    broken = false;
    press("Try again");
    expect(await shown()).toHaveLength(5);
  });
});

describe("marking a bill from its row", () => {
  const MARK_PAID = "Mark LS-20418 from Lumen Stack paid";
  const MARK_UNPAID = "Mark LS-20418 from Lumen Stack unpaid";

  it("marks it paid once however quickly it's pressed, and says so", async () => {
    const calls = await showBills();
    await shown();
    const release = holdSaves();
    press(MARK_PAID);
    press(MARK_PAID);
    release();

    expect(await screen.findByText("Bill marked paid.")).toBeTruthy();
    expect(writes(calls)).toEqual([{ method: "POST", path: "/bills/1/mark-paid", body: undefined }]);
    expect(await screen.findByRole("button", { name: MARK_UNPAID })).toBeTruthy();
    expect(filter().map(([words]) => words)).toEqual(["All5", "Unpaid3", "Overdue1", "Paid2"]);
  });

  it("marks one bill when the table moves the next one under a double click's second press", async () => {
    const calls = await showBills();
    await shown();
    press("Mark TC/0147 from Tern & Co Design paid");
    // Saved and read again, the paid bill sorts below the unpaid ones, and the next bill takes its row.
    await waitFor(() => expect(numbers()[0]).toBe("LS-20418"));
    press(MARK_PAID);

    // Whatever that press started has reached the backend by now.
    await act(() => new Promise<void>((resolve) => setTimeout(resolve)));
    expect(writes(calls).map((call) => call.path)).toEqual(["/bills/5/mark-paid"]);
    expect(button(MARK_PAID)).toBeTruthy();
  });

  it("keeps its message up for 10 seconds, with a Mark unpaid button that puts it back", async () => {
    const said = vi.spyOn(toast, "success");
    const calls = await showBills();
    await shown();
    press(MARK_PAID);
    expect(await screen.findByText("Bill marked paid.")).toBeTruthy();
    expect(said).toHaveBeenCalledWith("Bill marked paid.", expect.objectContaining({ duration: 10_000 }));

    press("Mark unpaid");

    expect(await screen.findByText("Bill marked unpaid.")).toBeTruthy();
    expect(await screen.findByRole("button", { name: MARK_PAID })).toBeTruthy();
    expect(writes(calls).map((call) => call.path)).toEqual(["/bills/1/mark-paid", "/bills/1/mark-unpaid"]);
  });

  it("marks a paid bill unpaid from its row", async () => {
    const calls = await showBills();
    await shown();
    press("Mark RENT-0412 from Orchard Row Properties unpaid");
    expect(await screen.findByText("Bill marked unpaid.")).toBeTruthy();
    expect(writes(calls)).toEqual([{ method: "POST", path: "/bills/4/mark-unpaid", body: undefined }]);
    // Its due date has passed, so it comes back overdue.
    await waitFor(() => expect(numbers()).toEqual(["TC/0147", "RENT-0412", "LS-20418", "SY1042", "LS-20591"]));
  });

  it("takes the row out under Unpaid, and moves focus to the search box, not onto nothing", async () => {
    await showBills(BILLS, "/bills?status=unpaid");
    await shown();
    button(MARK_PAID).focus();
    press(MARK_PAID);

    await waitFor(() => expect(numbers()).toEqual(["TC/0147", "SY1042", "LS-20591"]));
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("searchbox")));
  });

  it("says so when it fails, and leaves the bill as it was", async () => {
    const calls = await showBills(BILLS, "/bills", { "POST /bills/1/mark-paid": () => FAILED });
    await shown();
    press(MARK_PAID);
    expect(await screen.findByText("Something went wrong.")).toBeTruthy();
    expect(screen.queryByText("Bill marked paid.")).toBeNull();
    expect(button(MARK_PAID)).toBeTruthy();
    expect(writes(calls)).toHaveLength(1);
  });
});

describe("a bill whose due date passes with the table open", () => {
  it("turns overdue as the day changes, and moves up the table", async () => {
    await showBills();
    await shown();
    expect(cells()[2].slice(6, 7)).toEqual(["Unpaid"]);

    vi.setSystemTime(new Date(2026, 10, 1, 0, 2));
    act(() => {
      window.dispatchEvent(new Event("focus"));
    });

    await waitFor(() => expect(filter().map(([words]) => words)).toEqual(["All5", "Unpaid4", "Overdue3", "Paid1"]));
    expect(numbers()).toEqual(["TC/0147", "LS-20418", "SY1042", "LS-20591", "RENT-0412"]);
    expect(cells()[2].slice(6, 7)).toEqual(["Overdue"]);
  });
});

describe("editing and deleting from the bills table", () => {
  it("Edit opens the bill's form, with its money to the cent", async () => {
    await showBills();
    await shown();
    press("Edit LS-20418 from Lumen Stack");
    const form = within(await screen.findByRole("dialog", { name: "Edit bill" }));
    expect((form.getByLabelText("Amount") as HTMLInputElement).value).toBe("1250.00");
    expect((form.getByLabelText("Tax") as HTMLInputElement).value).toBe("110.94");
  });

  it("Delete asks first, naming the bill and its supplier", async () => {
    await showBills();
    await shown();
    press("Delete LS-20418 from Lumen Stack");
    expect(screen.getByRole("alertdialog", { name: "Delete bill LS-20418 from Lumen Stack?" })).toBeTruthy();
  });
});
