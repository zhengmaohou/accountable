import { screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { renderApp } from "../test-utils";
import { ExpectedDialog } from "./ExpectedDialog";
import { BILL, DEAL, DRAFT, INVOICE, INVOICE_WITH_NO_CUSTOMER } from "./test-flow";

const DECEMBER = { invoices: [INVOICE, INVOICE_WITH_NO_CUSTOMER], bills: [BILL], likely: [DEAL, DRAFT] };
const NOTHING = { invoices: [], bills: [], likely: [] };

function show(changes: Partial<Parameters<typeof ExpectedDialog>[0]> = {}) {
  renderApp(
    <ExpectedDialog monthKey="2026-12" current={false} expected={DECEMBER} likely onClose={vi.fn()} {...changes} />,
  );
  return screen.getByRole("dialog");
}

function group(name: string) {
  const region = screen.getByRole("region", { name });
  return {
    heading: region.firstElementChild!.textContent,
    rows: within(region)
      .queryAllByRole("listitem")
      .map((row) => ({
        to: within(row).getByRole("link").getAttribute("href"),
        says: [...row.children].map((part) => part.textContent),
      })),
    text: region.textContent,
  };
}

describe("what's expected in a month", () => {
  it("lists each invoice with its link, its customer, its dates and its balance, under their total", () => {
    show();
    expect(group("Money in")).toMatchObject({
      heading: "Money in$12,480.50",
      rows: [
        {
          to: "/invoices/38",
          says: ["INV-0038", "Harbor & Pine", "$8,200.00", "Due Nov 20, 2026. Expected Dec 4, 2026."],
        },
        { to: "/invoices/41", says: ["INV-0041", "", "$4,280.50", "Due Dec 9, 2026. Expected Dec 9, 2026."] },
      ],
    });
  });

  it("lists each bill the same way", () => {
    show();
    expect(group("Money out")).toMatchObject({
      heading: "Money out$3,850.00",
      rows: [
        {
          to: "/bills/9",
          says: ["RENT-0412", "Orchard Row Properties", "$3,850.00", "Due Dec 11, 2026. Expected Dec 11, 2026."],
        },
      ],
    });
  });

  it("lists a deal with its sum, and a draft with its deal and customer", () => {
    show();
    expect(group("Likely deals and drafts")).toMatchObject({
      heading: "Likely deals and drafts$10,500.00",
      rows: [
        {
          to: "/deals/7",
          says: [
            "Press line",
            "Redwood Print",
            "$8,000.00",
            "Closes Nov 15, 2026. Expected Dec 15, 2026. $20,000 at 40%",
          ],
        },
        {
          to: "/invoices/52",
          says: ["Draft invoice", "Annual support, Juniper Health", "$2,500.00", "Expected Dec 20, 2026."],
        },
      ],
    });
  });

  it("leaves the likely money out unless it's showing", () => {
    show({ likely: false });
    expect(screen.queryByRole("region", { name: "Likely deals and drafts" })).toBeNull();
  });

  it("says when a group has nothing in it", () => {
    show({ expected: { ...DECEMBER, bills: [] } });
    expect(group("Money out").text).toBe("Money out$0.00None expected.");
  });

  it.each([
    [false, "2026-12", "Expected in December 2026", "Nothing is expected in December 2026."],
    [true, "2026-10", "Expected in the rest of October 2026", "Nothing is expected in the rest of October 2026."],
  ])("says when nothing at all is, with the current month %s", (current, monthKey, title, message) => {
    const dialog = show({ current, monthKey, expected: NOTHING });
    expect(within(dialog).getByRole("heading", { name: title })).toBeTruthy();
    expect(screen.getByText(message)).toBeTruthy();
    expect(screen.queryByRole("region")).toBeNull();
  });

  it("counts likely money as nothing expected while it isn't showing", () => {
    show({ likely: false, expected: { ...NOTHING, likely: [DEAL] } });
    expect(screen.getByText("Nothing is expected in December 2026.")).toBeTruthy();
  });
});
