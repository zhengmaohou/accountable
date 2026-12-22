import { screen, waitFor, within } from "@testing-library/react";
import { Link, useLocation } from "react-router";
import { describe, expect, it } from "vitest";

import { mockApi, renderApp, user } from "../../test-utils";
import type { OrganizationRow, OrganizationValues } from "../queries";
import { Organizations } from "./Organizations";

/** Midday where the tests run, so the date shown is the same in every time zone. */
function middayOn(day: number) {
  return new Date(2026, 9, day, 12).toISOString();
}

const HARBOR: OrganizationRow = {
  id: 1,
  name: "Harbor & Pine",
  website: "https://harborpine.example",
  industry: "Furniture",
  notes: "Met at the trade fair",
  contact_count: 4,
  open_deal_count: 2,
  open_value: 48000,
  last_activity: middayOn(28),
};
const LANTERN: OrganizationRow = {
  id: 2,
  name: "Lantern Hotels",
  website: "http://lantern.example/rooms",
  industry: "Hospitality",
  notes: null,
  contact_count: 12,
  open_deal_count: 10,
  open_value: 1250000,
  last_activity: middayOn(9),
};
const ALDER: OrganizationRow = {
  id: 3,
  name: "alder clinic",
  website: null,
  industry: null,
  notes: null,
  contact_count: 0,
  open_deal_count: 0,
  open_value: 0,
  last_activity: null,
};
const ORGANIZATIONS = [HARBOR, LANTERN, ALDER];

/** A backend that remembers what's added, edited and deleted. */
function backend(start: OrganizationRow[]) {
  let rows = start;
  return mockApi({
    "GET /organizations": () => ({ body: rows }),
    "POST /organizations": (body: unknown) => {
      const added = { ...ALDER, ...(body as OrganizationValues), id: 9 };
      rows = [...rows, added];
      return { status: 201, body: added };
    },
    "PATCH /organizations/1": (body: unknown) => {
      const edited = { ...HARBOR, ...(body as OrganizationValues) };
      rows = rows.map((row) => (row.id === 1 ? edited : row));
      return { body: edited };
    },
    "GET /organizations/1/delete-impact": { contacts: 4, deals: 3 },
    "DELETE /organizations/1": () => {
      rows = rows.filter((row) => row.id !== 1);
      return { status: 204, body: null };
    },
  });
}

function Address() {
  const { pathname, search } = useLocation();
  return <output aria-label="Address">{pathname + search}</output>;
}

function show() {
  renderApp(
    <>
      <Organizations />
      <Address />
      <Link to="/organizations?q=zzz">Search for nothing</Link>
    </>,
  );
}

async function showLoaded(rows = ORGANIZATIONS) {
  const calls = backend(rows);
  show();
  await screen.findByRole("table");
  return calls;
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

async function press(name: string) {
  await user().click(screen.getByRole("button", { name }));
}

function box(label: string) {
  return screen.getByLabelText(label) as HTMLInputElement;
}

describe("the organizations table", () => {
  it("shows each organization's details and figures under its headings", async () => {
    await showLoaded();
    expect(screen.getAllByRole("columnheader").map((heading) => heading.textContent)).toEqual([
      "Name",
      "Industry",
      "Website",
      "Contacts",
      "Open deals",
      "Open value",
      "Last activity",
      "Actions",
    ]);
    expect(cells("Harbor & Pine")).toEqual([
      "Harbor & Pine",
      "Furniture",
      "harborpine.example",
      "4",
      "2",
      "$48,000",
      "Oct 28, 2026",
    ]);
  });

  it("leaves what isn't known blank, but still shows zeros", async () => {
    await showLoaded();
    expect(cells("alder clinic")).toEqual(["alder clinic", "", "", "0", "0", "$0", ""]);
  });

  it("starts in name order", async () => {
    await showLoaded();
    expect(names()).toEqual(["alder clinic", "Harbor & Pine", "Lantern Hotels"]);
  });

  it.each([
    ["Open deals", ["alder clinic", "Harbor & Pine", "Lantern Hotels"]],
    ["Open value", ["alder clinic", "Harbor & Pine", "Lantern Hotels"]],
    ["Contacts", ["alder clinic", "Harbor & Pine", "Lantern Hotels"]],
    ["Last activity", ["Lantern Hotels", "Harbor & Pine", "alder clinic"]],
  ])("sorts by %s, as an amount or a date rather than text", async (heading, ascending) => {
    await showLoaded([LANTERN, HARBOR, ALDER]);
    await press(heading);
    expect(names()).toEqual(ascending);
  });

  it("keeps an organization with no activity last when the newest comes first", async () => {
    await showLoaded();
    await press("Last activity");
    await press("Last activity");
    expect(names()).toEqual(["Harbor & Pine", "Lantern Hotels", "alder clinic"]);
  });

  it.each([
    ["name", "hotels"],
    ["industry", "hospital"],
    ["website", "LANTERN.example"],
  ])("finds an organization by its %s", async (_column, text) => {
    await showLoaded();
    await user().type(screen.getByRole("searchbox", { name: "Search organizations" }), text);
    expect(names()).toEqual(["Lantern Hotels"]);
  });
});

describe("links from the table", () => {
  it("opens the organization when its row is clicked", async () => {
    await showLoaded();
    expect(screen.getByRole("link", { name: "Harbor & Pine" }).getAttribute("href")).toBe("/organizations/1");
    await user().click(screen.getByText("Furniture"));
    expect(address()).toBe("/organizations/1");
  });

  it("opens a website in a new tab, leaving the table where it is", async () => {
    await showLoaded();
    const website = screen.getByRole("link", { name: "lantern.example/rooms" });
    expect(website.getAttribute("href")).toBe("http://lantern.example/rooms");
    expect(website.getAttribute("target")).toBe("_blank");
    await user().click(website);
    expect(address()).toBe("/");
  });
});

describe("nothing to show", () => {
  it("invites the first organization, and opens the form for it", async () => {
    backend([]);
    show();
    expect(await screen.findByText("No organizations yet. Add the first one.")).toBeTruthy();
    const [, invitation] = screen.getAllByRole("button", { name: "Add organization" });
    await user().click(invitation);
    expect(screen.getByRole("dialog", { name: "Add organization" })).toBeTruthy();
  });

  it("says when a search matches nothing, and clears it", async () => {
    await showLoaded();
    await user().click(screen.getByRole("link", { name: "Search for nothing" }));
    expect(screen.getByText("No organizations match.")).toBeTruthy();
    await press("Clear search");
    expect(names()).toHaveLength(3);
  });

  it("says when the organizations can't be read, and tries again", async () => {
    let broken = true;
    mockApi({
      "GET /organizations": () =>
        broken ? { status: 500, body: { detail: "Something went wrong." } } : { body: ORGANIZATIONS },
    });
    show();
    expect((await screen.findByRole("alert")).textContent).toContain("Couldn't load this.");
    expect(screen.queryByText(/No organizations/)).toBeNull();
    broken = false;
    await press("Try again");
    await screen.findByRole("table");
    expect(names()).toHaveLength(3);
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("changing organizations", () => {
  it("adds one from an empty form and lists it", async () => {
    const calls = await showLoaded();
    await press("Add organization");
    expect(screen.getByRole("dialog", { name: "Add organization" })).toBeTruthy();
    expect(box("Name").value).toBe("");
    await user().type(box("Name"), "Copper Kettle");
    await user().type(box("Industry"), "Catering");
    await press("Save organization");

    await screen.findByRole("link", { name: "Copper Kettle" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(names()).toEqual(["alder clinic", "Copper Kettle", "Harbor & Pine", "Lantern Hotels"]);
    expect(calls.find((call) => call.method === "POST")).toEqual({
      method: "POST",
      path: "/organizations",
      body: { name: "Copper Kettle", website: null, industry: "Catering", notes: null },
    });
  });

  it("edits the chosen one, starting from its details", async () => {
    await showLoaded();
    await press("Edit Harbor & Pine");
    expect(screen.getByRole("dialog", { name: "Edit organization" })).toBeTruthy();
    expect(box("Name").value).toBe("Harbor & Pine");
    expect(box("Website").value).toBe("https://harborpine.example");
    expect(box("Notes").value).toBe("Met at the trade fair");
    await user().clear(box("Industry"));
    await user().type(box("Industry"), "Joinery");
    await press("Save organization");

    await screen.findByText("Joinery");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(cells("Harbor & Pine")[1]).toBe("Joinery");
    expect(address()).toBe("/");
  });

  it("changes nothing when an edit is cancelled", async () => {
    const calls = await showLoaded();
    await press("Edit Harbor & Pine");
    await user().type(box("Name"), " Ltd");
    await press("Cancel");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(names()).toContain("Harbor & Pine");
    expect(calls.every((call) => call.method === "GET")).toBe(true);
  });

  it("asks before deleting, then takes the organization off the table", async () => {
    await showLoaded();
    await press("Delete Harbor & Pine");
    const dialog = screen.getByRole("alertdialog", { name: "Delete Harbor & Pine?" });
    await within(dialog).findByText(
      "Its 4 contacts and 3 deals will stay, with no organization. This can't be undone.",
    );
    await press("Delete organization");
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(names()).toEqual(["alder clinic", "Lantern Hotels"]);
    expect(address()).toBe("/");
  });

  it("deletes nothing when the question is cancelled", async () => {
    const calls = await showLoaded();
    await press("Delete Harbor & Pine");
    await screen.findByText(/Its 4 contacts/);
    await press("Cancel");
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(names()).toContain("Harbor & Pine");
    expect(calls.some((call) => call.method === "DELETE")).toBe(false);
  });
});
