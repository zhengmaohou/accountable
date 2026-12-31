import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Organization } from "../crm/queries";
import { mockApi, renderApp, type Call } from "../test-utils";
import { OrganizationBills } from "./OrganizationBills";
import type { Bill } from "./queries";

const LUMEN: Organization = { id: 7, name: "Lumen Stack", website: null, industry: "Software", notes: null };
const THEIRS = "GET /bills?organization_id=7";
const FAILED = { status: 500, body: { detail: "Something went wrong." } };

function bill(id: number, number: string, extra: Partial<Bill> = {}): Bill {
  return {
    id,
    organization_id: 7,
    organization_name: "Lumen Stack",
    number,
    bill_date: "2026-10-01",
    due_date: "2026-10-31",
    amount_cents: 125000,
    tax_cents: 11094,
    total_cents: 136094,
    category: "software",
    notes: null,
    paid_on: null,
    ...extra,
  };
}

/** So many unpaid bills, due a day apart from November 1, as the backend lists them. */
function unpaid(count: number): Bill[] {
  return Array.from({ length: count }, (_, index) =>
    bill(index + 1, `LS-${index + 1}`, { due_date: `2026-11-${String(index + 1).padStart(2, "0")}` }),
  );
}

// Today is October 31, 2026.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 9, 31, 12, 0) });
});

afterEach(() => {
  vi.useRealTimers();
});

async function showPanel(bills: Bill[], routes: Record<string, unknown> = {}) {
  const calls = mockApi({ [THEIRS]: bills, "GET /organizations": [{ ...LUMEN }], ...routes });
  renderApp(<OrganizationBills record={LUMEN} AddSupplier={() => null} />);
  const panel = within(await screen.findByRole("region", { name: "Bills" }));
  if (!routes[THEIRS]) await waitFor(() => expect(reads(calls)).toEqual(["/bills?organization_id=7"]));
  return { calls, panel };
}

function reads(calls: Call[]) {
  return calls.filter((call) => call.method === "GET" && call.path.startsWith("/bills")).map((call) => call.path);
}

/** Each row as its number, the line beneath it and its chip. */
function listed() {
  return [...screen.getByRole("region", { name: "Bills" }).querySelectorAll("li")].map((row) => {
    const [words, chip] = Array.from(row.children, (part) => part.textContent);
    return [row.querySelector("a")?.textContent, words?.replace(row.querySelector("a")?.textContent ?? "", ""), chip];
  });
}

describe("an organization's Bills panel", () => {
  it("reads that supplier's bills from the bills area's own route, and lists each with its due date, total and chip", async () => {
    const { panel } = await showPanel([
      bill(1, "LS-20418", { due_date: "2026-10-20" }),
      bill(2, "LS-20591", { due_date: "2026-11-30", total_cents: 149703 }),
      bill(3, "LS-20245", { bill_date: "2026-09-01", due_date: "2026-10-01", paid_on: "2026-09-28" }),
    ]);
    await panel.findByRole("link", { name: "LS-20418" });
    expect(listed()).toEqual([
      ["LS-20418", "Due Oct 20, 2026 $1,360.94", "Overdue"],
      ["LS-20591", "Due Nov 30, 2026 $1,497.03", "Unpaid"],
      ["LS-20245", "Due Oct 1, 2026 $1,360.94", "Paid"],
    ]);
    expect(panel.getByRole("link", { name: "LS-20591" }).getAttribute("href")).toBe("/bills/2");
    expect(panel.getByText("Overdue").className).toContain("bg-chip-alert");
    expect(panel.getByRole("heading", { name: "Bills" })).toBeTruthy();
  });

  it("puts unpaid bills first by due date, earliest first, then paid ones, newest bill date first", async () => {
    const { panel } = await showPanel([
      bill(1, "PAID-OLD", { bill_date: "2026-06-01", due_date: "2026-07-01", paid_on: "2026-06-20" }),
      bill(2, "PAID-NEW", { bill_date: "2026-09-01", due_date: "2026-10-01", paid_on: "2026-09-20" }),
      bill(3, "DUE-LATER", { due_date: "2026-12-15" }),
      bill(4, "PAID-MID", { bill_date: "2026-08-01", due_date: "2026-08-31", paid_on: "2026-08-30" }),
      bill(5, "DUE-SOONER", { due_date: "2026-10-05" }),
      bill(6, "DUE-SAME-DAY", { due_date: "2026-10-05" }),
    ]);
    await panel.findByRole("link", { name: "PAID-OLD" });
    expect(listed().map(([number]) => number)).toEqual([
      "DUE-SOONER",
      "DUE-SAME-DAY",
      "DUE-LATER",
      "PAID-NEW",
      "PAID-MID",
      "PAID-OLD",
    ]);
  });

  it("shows 10 at most, then See all with the count, which opens the table showing that supplier's bills", async () => {
    const { panel } = await showPanel(unpaid(14));
    const all = await panel.findByRole("link", { name: "See all 14 bills" });
    expect(all.getAttribute("href")).toBe("/bills?supplier=7");
    expect(listed().map(([number]) => number)).toEqual(unpaid(10).map((each) => each.number));
  });

  it("has no See all for 10 bills or fewer", async () => {
    const { panel } = await showPanel(unpaid(10));
    await panel.findByRole("link", { name: "LS-10" });
    expect(listed()).toHaveLength(10);
    expect(panel.queryByRole("link", { name: /^See all/ })).toBeNull();
  });

  it("says so when there are none", async () => {
    const { panel } = await showPanel([]);
    expect(await panel.findByText("No bills yet.")).toBeTruthy();
    expect(panel.queryByRole("link")).toBeNull();
  });

  it("opens the bill form from Add bill, with the supplier filled in", async () => {
    const { panel } = await showPanel([]);
    fireEvent.click(panel.getByRole("button", { name: "Add bill" }));
    const form = within(await screen.findByRole("dialog", { name: "Add bill" }));
    expect(form.getByRole("combobox", { name: "Supplier" }).textContent).toContain("Lumen Stack");
  });

  it("turns a bill overdue as the day changes", async () => {
    const { panel } = await showPanel([bill(1, "LS-20418", { due_date: "2026-10-31" })]);
    expect(await panel.findByText("Unpaid")).toBeTruthy();

    vi.setSystemTime(new Date(2026, 10, 1, 0, 2));
    act(() => {
      window.dispatchEvent(new Event("focus"));
    });

    expect(await panel.findByText("Overdue")).toBeTruthy();
  });

  it("says so when the bills can't be read, without claiming there are none, and Try again reads them", async () => {
    let broken = true;
    const { panel } = await showPanel([], {
      [THEIRS]: () => (broken ? FAILED : { body: [bill(1, "LS-20418")] }),
    });
    expect((await panel.findByRole("alert")).textContent).toContain("Couldn't load this.");
    expect(panel.queryByText("No bills yet.")).toBeNull();

    broken = false;
    fireEvent.click(panel.getByRole("button", { name: "Try again" }));
    expect(await panel.findByRole("link", { name: "LS-20418" })).toBeTruthy();
  });
});
