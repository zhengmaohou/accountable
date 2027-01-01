import { render, screen, within } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { describe, expect, it } from "vitest";

import { mockApi, user } from "../../test-utils";
import { Accounting, REPORTS } from "./Accounting";

const PAGES = [
  [
    "/accounting/profit-and-loss",
    "Profit and loss",
    "This report is coming soon. It will show revenue, expenses by category, and the profit or loss, month by month.",
  ],
  [
    "/accounting/journal",
    "Journal",
    "This report is coming soon. It will list every journal entry, with its debits and credits and the invoice, payment or bill it came from.",
  ],
  [
    "/accounting/aged-balances",
    "Aged balances",
    "This report is coming soon. It will show what customers owe and what the business owes suppliers, grouped by how overdue it is.",
  ],
];

function open(path: string) {
  const calls = mockApi({});
  const router = createMemoryRouter(
    REPORTS.map((report) => ({ path: report.path, element: <Accounting report={report} /> })),
    { initialEntries: [path] },
  );
  render(<RouterProvider router={router} />);
  return { calls, router };
}

// The links, including the built report's, which the tests below don't open, as it reads the books.
const ALL = REPORTS.map((report) => [report.name, report.path]);

const links = () => within(screen.getByRole("navigation", { name: "Reports" })).getAllByRole("link");

describe("the Accounting pages", () => {
  it.each(PAGES)("at %s, say what %s will show, and name it in the tab", (path, name, coming) => {
    const { calls } = open(path);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Accounting");
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe(name);
    expect(screen.getByText(coming)).toBeTruthy();
    expect(document.title).toBe(`${name} | Accountable`);
    // Nothing is read until the report is built (J15).
    expect(calls).toEqual([]);
  });

  it.each(PAGES)("at %s, link to all four in order, with %s marked as current", (path, name) => {
    open(path);
    expect(links().map((link) => [link.textContent, link.getAttribute("href")])).toEqual(ALL);
    expect(ALL.map(([report]) => report)).toEqual(["Profit and loss", "Balance sheet", "Journal", "Aged balances"]);
    expect(links().filter((link) => link.getAttribute("aria-current") === "page")).toEqual([
      screen.getByRole("link", { name }),
    ]);
  });

  it("goes from one to another by its link", async () => {
    const { router } = open("/accounting/profit-and-loss");
    await user().click(screen.getByRole("link", { name: "Journal" }));
    expect(router.state.location.pathname).toBe("/accounting/journal");
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("Journal");
  });
});
