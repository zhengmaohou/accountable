import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { Link, useLocation } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { META, mockApi, renderApp, user } from "../../test-utils";
import type { Deal, DealValues } from "../queries";
import { Deals } from "./Deals";

const SUPPORT: Deal = {
  id: 5,
  name: "Annual support",
  organization_id: 1,
  organization_name: "Harbor & Pine",
  main_contact_id: 11,
  main_contact_name: "Sam Carter",
  stage: "proposal",
  value: 36000,
  probability: 33,
  expected_revenue: 11880,
  close_date: "2026-10-31",
  position: 0,
};
const LOBBY: Deal = {
  ...SUPPORT,
  id: 6,
  name: "Lobby refit",
  organization_id: 2,
  organization_name: "Lantern Hotels",
  main_contact_id: 12,
  main_contact_name: "Elena Petrova",
  stage: "new",
  value: 250000,
  probability: 5,
  expected_revenue: 12500,
  close_date: "2026-10-30",
};
const CHAIRS: Deal = {
  ...SUPPORT,
  id: 7,
  name: "Dining chairs",
  organization_id: null,
  organization_name: null,
  main_contact_id: null,
  main_contact_name: null,
  stage: "won",
  value: 9000,
  probability: 100,
  expected_revenue: 9000,
  close_date: "2026-09-14",
};
const DESKS: Deal = {
  ...SUPPORT,
  id: 8,
  name: "Standing desks",
  stage: "lost",
  value: 100000,
  probability: 0,
  expected_revenue: 0,
  close_date: "2026-08-03",
};
const DEALS = [SUPPORT, LOBBY, CHAIRS, DESKS];

const ORGANIZATIONS = [
  { id: 1, name: "Harbor & Pine" },
  { id: 2, name: "Lantern Hotels" },
];
const CONTACTS = [
  { id: 11, name: "Sam Carter", organization_id: 1, organization_name: "Harbor & Pine" },
  { id: 12, name: "Elena Petrova", organization_id: 2, organization_name: "Lantern Hotels" },
];

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 9, 31, 12, 0) });
});

afterEach(() => {
  vi.useRealTimers();
});

/** A backend that remembers what's added, edited and deleted. */
function backend(start: Deal[]) {
  let rows = start;
  return mockApi({
    "GET /meta": META,
    "GET /organizations": ORGANIZATIONS,
    "GET /contacts": CONTACTS,
    "GET /deals": () => ({ body: rows }),
    "POST /deals": (body: unknown) => {
      const added = { ...LOBBY, ...(body as DealValues), id: 99, expected_revenue: 2400 };
      rows = [...rows, added];
      return { status: 201, body: added };
    },
    "PATCH /deals/5": (body: unknown) => {
      const edited = { ...SUPPORT, ...(body as DealValues) };
      rows = rows.map((row) => (row.id === 5 ? edited : row));
      return { body: edited };
    },
    "GET /deals/7/delete-impact": { activities: 2, stage_changes: 1, won: true, value: 9000 },
    "DELETE /deals/7": () => {
      rows = rows.filter((row) => row.id !== 7);
      return { status: 204, body: null };
    },
  });
}

function Address() {
  const { pathname, search } = useLocation();
  return <output aria-label="Address">{pathname + search}</output>;
}

function show(link = "/deals") {
  renderApp(
    <>
      <Deals />
      <Address />
      <Link to={link}>Follow a link</Link>
    </>,
  );
}

async function showLoaded(rows = DEALS) {
  const calls = backend(rows);
  show();
  await screen.findByRole("table");
  return calls;
}

/** Arrives at an address, as from the dashboard's won links. */
async function showAt(link: string, rows = DEALS) {
  backend(rows);
  show(link);
  await screen.findByRole("table");
  await user().click(screen.getByRole("link", { name: "Follow a link" }));
}

function address() {
  return screen.getByLabelText("Address").textContent;
}

function cells(name: string) {
  const row = screen.getByRole("link", { name }).closest("tr")!;
  return within(row)
    .getAllByRole("cell")
    .slice(0, -1)
    .map((cell) => cell.textContent);
}

function names() {
  return screen
    .getAllByRole("row")
    .slice(1)
    .map((row) => within(row).getAllByRole("cell")[0].textContent);
}

function lateDeals() {
  return screen.queryAllByText("Late").map((chip) => within(chip.closest("tr")!).getAllByRole("cell")[0].textContent);
}

async function press(name: string) {
  await user().click(screen.getByRole("button", { name }));
}

function box(label: string) {
  return screen.getByLabelText(label) as HTMLInputElement;
}

describe("the deals table", () => {
  it("shows each deal's details and figures under its headings", async () => {
    await showLoaded();
    expect(screen.getAllByRole("columnheader").map((heading) => heading.textContent)).toEqual([
      "Name",
      "Organization",
      "Main contact",
      "Stage",
      "Value",
      "Probability",
      "Expected revenue",
      "Close date",
      "Actions",
    ]);
    expect(cells("Annual support")).toEqual([
      "Annual support",
      "Harbor & Pine",
      "Sam Carter",
      "Proposal",
      "$36,000",
      "33%",
      "$11,880",
      "Oct 31, 2026",
    ]);
  });

  it("shows None for blank links, and no expected revenue once won", async () => {
    await showLoaded();
    expect(cells("Dining chairs")).toEqual([
      "Dining chairs",
      "None",
      "None",
      "Won",
      "$9,000",
      "100%",
      "",
      "Sep 14, 2026",
    ]);
  });

  it("leaves a lost deal's expected revenue blank, but shows an open deal's zero", async () => {
    await showLoaded([DESKS, { ...SUPPORT, probability: 0, expected_revenue: 0 }]);
    expect(cells("Standing desks")[6]).toBe("");
    expect(cells("Annual support")[6]).toBe("$0");
  });

  it("starts with the earliest close date", async () => {
    await showLoaded();
    expect(names()).toEqual(["Standing desks", "Dining chairs", "Lobby refit", "Annual support"]);
  });

  it("sorts stages in pipeline order, not by the alphabet", async () => {
    await showLoaded();
    await press("Stage");
    expect(names()).toEqual(["Lobby refit", "Annual support", "Dining chairs", "Standing desks"]);
  });

  it.each([
    ["Value", ["Dining chairs", "Annual support", "Standing desks", "Lobby refit"]],
    ["Probability", ["Standing desks", "Lobby refit", "Annual support", "Dining chairs"]],
  ])("sorts by %s from the smallest number up", async (heading, ascending) => {
    await showLoaded();
    await press(heading);
    expect(names()).toEqual(ascending);
  });

  it("sorts closed deals last by expected revenue, either way", async () => {
    await showLoaded();
    await press("Expected revenue");
    expect(names().slice(0, 2)).toEqual(["Annual support", "Lobby refit"]);
    await press("Expected revenue");
    expect(names().slice(0, 2)).toEqual(["Lobby refit", "Annual support"]);
  });

  it.each([
    ["name", "lobby"],
    ["organization", "lantern"],
    ["main contact", "PETROVA"],
    ["stage", "new"],
  ])("finds a deal by its %s", async (_column, text) => {
    await showLoaded();
    await user().type(screen.getByRole("searchbox", { name: "Search deals" }), text);
    expect(names()).toEqual(["Lobby refit"]);
  });

  it("opens the deal when its row is clicked", async () => {
    await showLoaded();
    expect(screen.getByRole("link", { name: "Lobby refit" }).getAttribute("href")).toBe("/deals/6");
    await user().click(screen.getByText("$250,000"));
    expect(address()).toBe("/deals/6");
  });
});

describe("late deals", () => {
  it("marks an open deal due before today, but not one due today or already closed", async () => {
    await showLoaded();
    expect(lateDeals()).toEqual(["Lobby refit"]);
  });

  it("marks a deal due today once midnight passes", async () => {
    await showLoaded();
    vi.setSystemTime(new Date(2026, 10, 1, 0, 1));
    act(() => {
      window.dispatchEvent(new Event("focus"));
    });
    expect(lateDeals()).toEqual(["Lobby refit", "Annual support"]);
  });
});

describe("the stage filter from the dashboard", () => {
  it("isn't offered until a link sets it", async () => {
    await showLoaded();
    expect(screen.queryByRole("button", { name: "Show every stage" })).toBeNull();
  });

  it("shows only that stage, says so, and can be taken off", async () => {
    await showAt("/deals?stage=won");
    expect(names()).toEqual(["Dining chairs"]);
    expect(screen.getByRole("button", { name: "Show every stage" }).textContent).toBe("Won deals only");
    await press("Show every stage");
    expect(names()).toHaveLength(4);
    expect(address()).toBe("/deals");
    expect(screen.queryByRole("button", { name: "Show every stage" })).toBeNull();
  });

  it("ignores a stage that doesn't exist", async () => {
    await showAt("/deals?stage=maybe");
    expect(address()).toBe("/deals?stage=maybe");
    expect(names()).toHaveLength(4);
    expect(screen.queryByRole("button", { name: "Show every stage" })).toBeNull();
  });

  it("goes back to the first page but keeps the sort when it's taken off", async () => {
    const won = Array.from({ length: 60 }, (_, index) => ({ ...CHAIRS, id: 100 + index, name: `Win ${index}` }));
    await showAt("/deals?stage=won&sort=name&dir=asc&page=2", [...won, LOBBY]);
    expect(screen.getByText("51-60 of 60")).toBeTruthy();
    await press("Show every stage");
    expect(screen.getByText("1-50 of 61")).toBeTruthy();
    expect(address()).toBe("/deals?sort=name&dir=asc");
  });
});

describe("nothing to show", () => {
  it("invites the first deal, and opens the form for it", async () => {
    backend([]);
    show();
    expect(await screen.findByText("No deals yet. Add the first one.")).toBeTruthy();
    const [, invitation] = screen.getAllByRole("button", { name: "Add deal" });
    await user().click(invitation);
    expect(await screen.findByRole("dialog", { name: "Add deal" })).toBeTruthy();
  });

  it("says when no deal is at the stage, and Clear search clears the stage and the search", async () => {
    await showAt("/deals?stage=won&q=desks", [SUPPORT, DESKS]);
    expect(screen.getByText("No deals match.")).toBeTruthy();
    await press("Clear search");
    expect(names()).toEqual(["Standing desks", "Annual support"]);
    expect(address()).toBe("/deals");
  });

  it("says when the deals can't be read, and tries again", async () => {
    let broken = true;
    mockApi({
      "GET /deals": () => (broken ? { status: 500, body: { detail: "Something went wrong." } } : { body: DEALS }),
    });
    show();
    expect((await screen.findByRole("alert")).textContent).toContain("Couldn't load this.");
    expect(screen.queryByText(/No deals/)).toBeNull();
    broken = false;
    await press("Try again");
    await screen.findByRole("table");
    expect(names()).toHaveLength(4);
  });
});

describe("changing deals", () => {
  it("adds one from an empty form and lists it by its close date", async () => {
    const calls = await showLoaded();
    await press("Add deal");
    await screen.findByRole("dialog", { name: "Add deal" });
    expect(box("Name").value).toBe("");
    await user().type(box("Name"), "Garden benches");
    await user().click(screen.getByRole("combobox", { name: "Main contact" }));
    await user().click(await screen.findByRole("option", { name: /Elena Petrova/ }));
    await user().type(box("Value"), "$48,000");
    fireEvent.change(box("Close date"), { target: { value: "2026-10-01" } });
    await press("Save deal");

    await screen.findByRole("link", { name: "Garden benches" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(names()).toEqual(["Standing desks", "Dining chairs", "Garden benches", "Lobby refit", "Annual support"]);
    expect(calls.find((call) => call.method === "POST")).toEqual({
      method: "POST",
      path: "/deals",
      body: {
        name: "Garden benches",
        organization_id: 2,
        main_contact_id: 12,
        stage: "new",
        value: 48000,
        probability: 5,
        close_date: "2026-10-01",
      },
    });
  });

  it("edits the chosen one, starting from its details", async () => {
    await showLoaded();
    await press("Edit Annual support");
    await screen.findByRole("dialog", { name: "Edit deal" });
    expect(box("Name").value).toBe("Annual support");
    expect(box("Probability").value).toBe("33");
    expect(box("Close date").value).toBe("2026-10-31");
    await user().clear(box("Value"));
    await user().type(box("Value"), "41500");
    await press("Save deal");

    await screen.findByText("$41,500");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(cells("Annual support")[4]).toBe("$41,500");
    expect(address()).toBe("/");
  });

  it("asks before deleting a won deal, then takes it off the table", async () => {
    await showLoaded();
    await press("Delete Dining chairs");
    const dialog = screen.getByRole("alertdialog", { name: "Delete Dining chairs?" });
    await within(dialog).findByText(
      "Its 2 activities and 1 stage-change entry will be deleted. Its revenue of $9,000 will leave the dashboard. This can't be undone.",
    );
    await press("Delete deal");
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(names()).toEqual(["Standing desks", "Lobby refit", "Annual support"]);
  });

  it("changes nothing when an edit or a delete is cancelled", async () => {
    const calls = await showLoaded();
    await press("Edit Annual support");
    await screen.findByRole("dialog");
    await press("Cancel");
    expect(screen.queryByRole("dialog")).toBeNull();
    await press("Delete Dining chairs");
    await press("Cancel");
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(names()).toHaveLength(4);
    expect(calls.every((call) => call.method === "GET")).toBe(true);
  });
});
