import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router";
import { describe, expect, it } from "vitest";

import { queryDefaults } from "../../lib/queryDefaults";
import { fill, mockApi } from "../../test-utils";
import type { QuoteRow } from "../queries";
import { Quotes } from "./Quotes";

const SOMEDAY = "2099-12-05";
const LONG_AGO = "2020-12-05";

function quote(id: number, number: string, status: QuoteRow["status"], extra: Partial<QuoteRow> = {}): QuoteRow {
  return {
    id,
    number,
    status,
    deal: { id: 12, name: "Renewal and upgrade" },
    organization: { id: 3, name: "Harbor & Pine" },
    quote_date: "2026-11-05",
    valid_until: SOMEDAY,
    subtotal_cents: 100000,
    tax_cents: 8875,
    total_cents: 108875,
    ...extra,
  };
}

const DRAFT = quote(1, "QT-0001", "draft", { subtotal_cents: 10450, total_cents: 11377 });
const SENT = quote(2, "QT-0002", "sent", {
  deal: { id: 14, name: "Online store" },
  organization: null,
  subtotal_cents: 2398800,
  tax_cents: 212894,
  total_cents: 2611694,
});
const EXPIRED = quote(3, "QT-0003", "sent", { valid_until: LONG_AGO, subtotal_cents: 300000 });
const ACCEPTED = quote(4, "QT-0004", "accepted", { quote_date: "2026-10-01", subtotal_cents: 4000000 });
const DECLINED = quote(5, "QT-0005", "declined", { subtotal_cents: 500000 });
const QUOTES = [EXPIRED, DRAFT, DECLINED, SENT, ACCEPTED];

const FAILED = { status: 500, body: { detail: "Something went wrong." } };
const DEALS = [
  { id: 12, name: "Renewal and upgrade", stage: "proposal", organization_name: "Harbor & Pine" },
  { id: 14, name: "Online store", stage: "negotiation", organization_name: null },
  { id: 15, name: "Won last month", stage: "won", organization_name: "Harbor & Pine" },
  { id: 16, name: "Lost in spring", stage: "lost", organization_name: "Harbor & Pine" },
];

function Address() {
  const location = useLocation();
  return <output data-testid="address">{location.pathname + location.search}</output>;
}

async function showQuotes(rows: QuoteRow[] = QUOTES, routes: Record<string, unknown> = {}, at = "/") {
  const calls = mockApi({ "GET /quotes": rows, "GET /deals": DEALS, ...routes });
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: queryDefaults })}>
      <MemoryRouter initialEntries={[at]}>
        <Quotes />
        <Address />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  await screen.findByText("Quotes", { selector: "h1" });
  if (rows.length > 0) await waitFor(() => expect(document.querySelector("tbody tr")).not.toBeNull());
  return calls;
}

function address() {
  return screen.getByTestId("address").textContent;
}

function rows() {
  return [...document.querySelectorAll("tbody tr")].map((row) =>
    [...row.querySelectorAll("td")].map((cell) => cell.textContent),
  );
}

function numbers() {
  return rows().map((cells) => cells[0]);
}

// Found by its tag and its words, or by an attribute, straight from the page. Asking by role
// makes the test's page work out every element's role and name each time, which is slow.
function press(name: string) {
  fireEvent.click(screen.getByText(name, { selector: "button" }));
}

function searchBox() {
  return screen.getByLabelText("Search quotes");
}

function figureButtons() {
  return [...document.querySelectorAll<HTMLElement>('[aria-label="Filter by status"] button')];
}

/** Each figure as its name, its count and its value. */
function figures() {
  return figureButtons().map((button) => {
    const [label, count, value] = button.querySelectorAll("span");
    return [label.firstChild!.textContent, count.textContent, value.textContent];
  });
}

function figure(name: string) {
  return figureButtons().find((button) => button.textContent!.startsWith(name))!;
}

describe("the Quotes table", () => {
  it("shows each quote's number, deal, organization, status, value, total and dates, newest first", async () => {
    await showQuotes();
    expect([...document.querySelectorAll("thead th")].map((heading) => heading.textContent)).toEqual([
      "Number",
      "Deal",
      "Organization",
      "Status",
      "Value",
      "Total",
      "Date",
      "Valid until",
    ]);
    expect(rows()).toEqual([
      [
        "QT-0005",
        "Renewal and upgrade",
        "Harbor & Pine",
        "Declined",
        "$5,000.00",
        "$1,088.75",
        "Nov 5, 2026",
        "Dec 5, 2099",
      ],
      [
        "QT-0004",
        "Renewal and upgrade",
        "Harbor & Pine",
        "Accepted",
        "$40,000.00",
        "$1,088.75",
        "Oct 1, 2026",
        "Dec 5, 2099",
      ],
      [
        "QT-0003",
        "Renewal and upgrade",
        "Harbor & Pine",
        "Expired",
        "$3,000.00",
        "$1,088.75",
        "Nov 5, 2026",
        "Dec 5, 2020",
      ],
      ["QT-0002", "Online store", "None", "Sent", "$23,988.00", "$26,116.94", "Nov 5, 2026", "Dec 5, 2099"],
      ["QT-0001", "Renewal and upgrade", "Harbor & Pine", "Draft", "$104.50", "$113.77", "Nov 5, 2026", "Dec 5, 2099"],
    ]);
    expect(document.querySelector("thead th")!.getAttribute("aria-sort")).toBe("descending");
  });

  it("opens a quote from its row, and has no Edit or Delete on it", async () => {
    await showQuotes();
    expect(screen.getByText("QT-0004").closest("a")!.getAttribute("href")).toBe("/quotes/4");
    expect(document.querySelectorAll("tbody button")).toHaveLength(0);
    fireEvent.click(document.querySelector("tbody tr")!);
    expect(address()).toBe("/quotes/5");
  });

  it("sorts numbers in the order they were taken, whatever the prefix was", async () => {
    const taken = [
      quote(8, "QT-9999", "draft"),
      quote(9, "QT-10000", "draft"),
      quote(10, "Q-0003", "draft"),
      quote(7, "QT-0998", "draft"),
    ];
    await showQuotes(taken);
    expect(numbers()).toEqual(["Q-0003", "QT-10000", "QT-9999", "QT-0998"]);
    press("Number");
    expect(numbers()).toEqual(["QT-0998", "QT-9999", "QT-10000", "Q-0003"]);
  });

  it("sorts statuses Draft, Sent, Expired, Accepted, Declined", async () => {
    await showQuotes();
    fireEvent.click(within(document.querySelector("thead")!).getByText("Status"));
    expect(rows().map((cells) => cells[3])).toEqual(["Draft", "Sent", "Expired", "Accepted", "Declined"]);
  });

  it("searches the number, the deal, the organization and the status as it shows", async () => {
    await showQuotes();
    const search = searchBox();
    fill(search, "qt-0004");
    await waitFor(() => expect(numbers()).toEqual(["QT-0004"]));
    fill(search, "online");
    await waitFor(() => expect(numbers()).toEqual(["QT-0002"]));
    fill(search, "harbor");
    await waitFor(() => expect(numbers()).toHaveLength(4));
    fill(search, "expired");
    await waitFor(() => expect(numbers()).toEqual(["QT-0003"]));
  });

  it("offers to try again when the quotes couldn't be read", async () => {
    await showQuotes([], { "GET /quotes": () => FAILED });
    expect(await screen.findByText("Couldn't load this.")).toBeTruthy();
  });
});

describe("the figures above the table", () => {
  it("give the count and the value of every quote and of each status, with an expired quote under Expired", async () => {
    await showQuotes();
    expect(figures()).toEqual([
      ["All", "5", "$72,092.50"],
      ["Draft", "1", "$104.50"],
      ["Sent", "1", "$23,988.00"],
      ["Expired", "1", "$3,000.00"],
      ["Accepted", "1", "$40,000.00"],
      ["Declined", "1", "$5,000.00"],
    ]);
    expect(figure("All").getAttribute("aria-pressed")).toBe("true");
    expect(figure("All").className).toContain("bg-sea-green");
  });

  it("are filters that stay in the address", async () => {
    await showQuotes();
    fireEvent.click(figure("Expired"));
    await waitFor(() => expect(numbers()).toEqual(["QT-0003"]));
    expect(address()).toBe("/?status=expired");
    expect(figure("Expired").getAttribute("aria-pressed")).toBe("true");
    expect(figure("All").getAttribute("aria-pressed")).toBe("false");

    fireEvent.click(figure("Sent"));
    await waitFor(() => expect(numbers()).toEqual(["QT-0002"]));

    fireEvent.click(figure("All"));
    await waitFor(() => expect(numbers()).toHaveLength(5));
    expect(address()).toBe("/");
  });

  it("count every quote, whatever the search and the filter", async () => {
    await showQuotes();
    fireEvent.click(figure("Draft"));
    fill(searchBox(), "online");
    await waitFor(() => expect(screen.getByText("No quotes match.")).toBeTruthy());
    expect(figures().map(([, count]) => count)).toEqual(["5", "1", "1", "1", "1", "1"]);
  });

  it("work together with the search, and clearing a search with no matches clears the filter too", async () => {
    await showQuotes([...QUOTES, quote(6, "QT-0006", "draft", { deal: { id: 14, name: "Online store" } })]);
    fireEvent.click(figure("Draft"));
    fill(searchBox(), "online");
    await waitFor(() => expect(numbers()).toEqual(["QT-0006"]));
    fill(searchBox(), "zzz");
    await waitFor(() => expect(screen.getByText("No quotes match.")).toBeTruthy());
    press("Clear search");
    await waitFor(() => expect(numbers()).toHaveLength(6));
    expect(address()).toBe("/");
  });

  it("go back to the first page when one is chosen", async () => {
    const many = Array.from({ length: 60 }, (_, index) => quote(index + 1, `QT-${index + 1}`, "draft"));
    await showQuotes(many, {}, "/?page=2");
    expect(numbers()).toHaveLength(10);
    fireEvent.click(figure("Draft"));
    await waitFor(() => expect(address()).toBe("/?status=draft"));
    expect(numbers()).toHaveLength(50);
  });

  it("show the status the address names, and every quote for one it couldn't mean", async () => {
    await showQuotes(QUOTES, {}, "/?status=accepted");
    expect(numbers()).toEqual(["QT-0004"]);
    expect(figure("Accepted").getAttribute("aria-pressed")).toBe("true");
  });

  it("show every quote for a status the address couldn't mean", async () => {
    await showQuotes(QUOTES, {}, "/?status=paid");
    expect(numbers()).toHaveLength(5);
    expect(figure("All").getAttribute("aria-pressed")).toBe("true");
  });
});

describe("a Quotes table with nothing to show", () => {
  it("says there are no quotes yet, and where the first one starts", async () => {
    await showQuotes([]);
    expect(await screen.findByText("No quotes yet. Add the first one from an open deal.")).toBeTruthy();
    expect(screen.getAllByText("New quote", { selector: "button" })).toHaveLength(2);
    expect(figures().map(([name, count, value]) => `${name} ${count} ${value}`)[0]).toBe("All 0 $0.00");
  });

  it("says a filter has none, with a button that shows them all", async () => {
    await showQuotes([DRAFT, SENT]);
    fireEvent.click(figure("Expired"));
    expect(await screen.findByText("No expired quotes.")).toBeTruthy();
    press("Show all quotes");
    await waitFor(() => expect(numbers()).toEqual(["QT-0002", "QT-0001"]));
    expect(address()).toBe("/");
  });
});

describe("New quote", () => {
  async function openDialog() {
    await showQuotes();
    press("New quote");
    const dialog = await waitFor(() => {
      const found = document.querySelector<HTMLElement>('[role="dialog"]');
      if (!found) throw new Error("No dialog has opened");
      return found;
    });
    expect(within(dialog).getByText("New quote", { selector: "h2" })).toBeTruthy();
    return within(dialog);
  }

  /** The deals the picker offers, once its list is open. */
  async function offered() {
    return waitFor(() => {
      const options = [...document.querySelectorAll<HTMLElement>('[role="option"]')];
      if (options.length === 0) throw new Error("The list hasn't opened");
      return options;
    });
  }

  it("asks which deal, listing open deals only, with no offer to add one", async () => {
    const dialog = await openDialog();
    fireEvent.click(dialog.getByLabelText("Deal"));
    const options = (await offered()).map((option) => option.textContent);
    expect(options).toEqual(["Online store", "Renewal and upgradeHarbor & Pine"]);
    fill(screen.getByPlaceholderText("Search deals"), "zzz");
    expect(await screen.findByText("No deals match.")).toBeTruthy();
    expect(document.querySelector('[role="option"]')).toBeNull();
  });

  it("opens a new draft for the deal chosen", async () => {
    const dialog = await openDialog();
    fireEvent.click(dialog.getByLabelText("Deal"));
    fireEvent.click((await offered()).find((option) => option.textContent === "Online store")!);
    fireEvent.click(dialog.getByText("Continue", { selector: "button" }));
    await waitFor(() => expect(address()).toBe("/quotes/new?deal=14"));
  });

  it("wants a deal before it continues", async () => {
    const dialog = await openDialog();
    fireEvent.click(dialog.getByText("Continue", { selector: "button" }));
    expect(await dialog.findByText("Choose a deal")).toBeTruthy();
    expect(address()).toBe("/");
    fireEvent.click(dialog.getByText("Cancel", { selector: "button" }));
    await waitFor(() => expect(document.querySelector('[role="dialog"]')).toBeNull());
  });
});
