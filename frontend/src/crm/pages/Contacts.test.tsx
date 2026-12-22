import { screen, waitFor, within } from "@testing-library/react";
import { Link, useLocation } from "react-router";
import { describe, expect, it } from "vitest";

import { mockApi, renderApp, user } from "../../test-utils";
import type { ContactRow, ContactValues } from "../queries";
import { Contacts } from "./Contacts";

/** Midday where the tests run, so the date shown is the same in every time zone. */
function middayOn(day: number) {
  return new Date(2026, 9, day, 12).toISOString();
}

const SAM: ContactRow = {
  id: 11,
  name: "Sam Carter",
  email: "sam@harborpine.example",
  phone: "555 0101",
  job_title: "Buyer",
  organization_id: 1,
  organization_name: "Harbor & Pine",
  status: "customer",
  last_activity: middayOn(28),
};
const ELENA: ContactRow = {
  id: 12,
  name: "Elena Petrova",
  email: "elena@lantern.example",
  phone: "555 0202",
  job_title: "Director",
  organization_id: 2,
  organization_name: "Lantern Hotels",
  status: "lead",
  last_activity: middayOn(9),
};
const MIA: ContactRow = {
  id: 13,
  name: "Mia Chen",
  email: null,
  phone: null,
  job_title: null,
  organization_id: null,
  organization_name: null,
  status: "qualified",
  last_activity: null,
};
const OMAR: ContactRow = { ...MIA, id: 14, name: "Omar Reyes", status: "lead" };
const CONTACTS = [SAM, ELENA, MIA, OMAR];

const ORGANIZATIONS = [
  { id: 1, name: "Harbor & Pine" },
  { id: 2, name: "Lantern Hotels" },
];

/** A backend that remembers what's added, edited and deleted. */
function backend(start: ContactRow[]) {
  let rows = start;
  const withOrganization = (values: ContactValues) => ({
    ...values,
    organization_name: ORGANIZATIONS.find((item) => item.id === values.organization_id)?.name ?? null,
  });
  return mockApi({
    "GET /organizations": ORGANIZATIONS,
    "GET /contacts": () => ({ body: rows }),
    "POST /contacts": (body: unknown) => {
      const added = { ...MIA, ...withOrganization(body as ContactValues), id: 99 };
      rows = [...rows, added];
      return { status: 201, body: added };
    },
    "PATCH /contacts/12": (body: unknown) => {
      const edited = { ...ELENA, ...withOrganization(body as ContactValues) };
      rows = rows.map((row) => (row.id === 12 ? edited : row));
      return { body: edited };
    },
    "GET /contacts/12/delete-impact": { deals: 1, activities: 2 },
    "DELETE /contacts/12": () => {
      rows = rows.filter((row) => row.id !== 12);
      return { status: 204, body: null };
    },
  });
}

function Address() {
  const { pathname, search } = useLocation();
  return <output aria-label="Address">{pathname + search}</output>;
}

function show(link = "/contacts") {
  renderApp(
    <>
      <Contacts />
      <Address />
      <Link to={link}>Follow a link</Link>
    </>,
  );
}

async function showLoaded(rows = CONTACTS) {
  const calls = backend(rows);
  show();
  await screen.findByRole("table");
  return calls;
}

/** Arrives at an address, as from a bookmark or by going back. */
async function showAt(link: string, rows = CONTACTS) {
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

async function press(name: string | RegExp) {
  await user().click(screen.getByRole("button", { name }));
}

function filters() {
  return within(screen.getByRole("group", { name: "Filter by status" })).getAllByRole("button");
}

function chosenFilter() {
  return filters()
    .filter((button) => button.getAttribute("aria-pressed") === "true")
    .map((button) => button.textContent);
}

function box(label: string) {
  return screen.getByLabelText(label) as HTMLInputElement;
}

describe("the contacts table", () => {
  it("shows each contact's details under its headings", async () => {
    await showLoaded();
    expect(screen.getAllByRole("columnheader").map((heading) => heading.textContent)).toEqual([
      "Name",
      "Organization",
      "Job title",
      "Email",
      "Phone",
      "Status",
      "Last activity",
      "Actions",
    ]);
    expect(cells("Sam Carter")).toEqual([
      "Sam Carter",
      "Harbor & Pine",
      "Buyer",
      "sam@harborpine.example",
      "555 0101",
      "Customer",
      "Oct 28, 2026",
    ]);
  });

  it("shows None for a blank organization and leaves the other blanks empty", async () => {
    await showLoaded();
    expect(cells("Mia Chen")).toEqual(["Mia Chen", "None", "", "", "", "Qualified", ""]);
  });

  it("starts in name order", async () => {
    await showLoaded();
    expect(names()).toEqual(["Elena Petrova", "Mia Chen", "Omar Reyes", "Sam Carter"]);
  });

  it("sorts status from lead to customer, not by the alphabet", async () => {
    await showLoaded([SAM, MIA, ELENA]);
    await press("Status");
    expect(names()).toEqual(["Elena Petrova", "Mia Chen", "Sam Carter"]);
    await press("Status");
    expect(names()).toEqual(["Sam Carter", "Mia Chen", "Elena Petrova"]);
  });

  it("sorts blank organizations last either way", async () => {
    await showLoaded([MIA, ELENA, SAM]);
    await press("Organization");
    expect(names()).toEqual(["Sam Carter", "Elena Petrova", "Mia Chen"]);
    await press("Organization");
    expect(names()).toEqual(["Elena Petrova", "Sam Carter", "Mia Chen"]);
  });

  it("sorts last activity by date, with none last", async () => {
    await showLoaded([MIA, SAM, ELENA]);
    await press("Last activity");
    expect(names()).toEqual(["Elena Petrova", "Sam Carter", "Mia Chen"]);
  });

  it.each([
    ["organization", "lantern"],
    ["job title", "DIRECT"],
    ["email", "elena@"],
    ["phone", "0202"],
  ])("finds a contact by their %s", async (_column, text) => {
    await showLoaded();
    await user().type(screen.getByRole("searchbox", { name: "Search contacts" }), text);
    expect(names()).toEqual(["Elena Petrova"]);
  });

  it("finds contacts by their status", async () => {
    await showLoaded();
    await user().type(screen.getByRole("searchbox", { name: "Search contacts" }), "customer");
    expect(names()).toEqual(["Sam Carter"]);
  });

  it("opens the contact when their row is clicked", async () => {
    await showLoaded();
    expect(screen.getByRole("link", { name: "Sam Carter" }).getAttribute("href")).toBe("/contacts/11");
    await user().click(screen.getByText("Buyer"));
    expect(address()).toBe("/contacts/11");
  });
});

describe("the status filter", () => {
  it("counts the contacts with each status, and starts on All", async () => {
    await showLoaded();
    expect(filters().map((button) => button.textContent)).toEqual(["All4", "Lead2", "Qualified1", "Customer1"]);
    expect(chosenFilter()).toEqual(["All4"]);
  });

  it("shows only the chosen status, keeps every count, and goes back to All", async () => {
    await showLoaded();
    await press(/^Lead/);
    expect(names()).toEqual(["Elena Petrova", "Omar Reyes"]);
    expect(chosenFilter()).toEqual(["Lead2"]);
    expect(filters().map((button) => button.textContent)).toEqual(["All4", "Lead2", "Qualified1", "Customer1"]);
    expect(address()).toBe("/?status=lead");

    await press(/^All/);
    expect(names()).toHaveLength(4);
    expect(address()).toBe("/");
  });

  it("works together with search", async () => {
    await showLoaded();
    await user().type(screen.getByRole("searchbox"), "r");
    expect(names()).toEqual(["Elena Petrova", "Omar Reyes", "Sam Carter"]);
    await press(/^Customer/);
    expect(names()).toEqual(["Sam Carter"]);
    expect(address()).toBe("/?q=r&status=customer");
  });

  it("comes back from the address", async () => {
    await showAt("/contacts?status=qualified");
    expect(chosenFilter()).toEqual(["Qualified1"]);
    expect(names()).toEqual(["Mia Chen"]);
  });

  it("shows everyone when the address has a status that doesn't exist", async () => {
    await showAt("/contacts?status=friend");
    expect(chosenFilter()).toEqual(["All4"]);
    expect(names()).toHaveLength(4);
  });

  it("goes back to the first page when the filter changes", async () => {
    const leads = Array.from({ length: 60 }, (_, index) => ({ ...OMAR, id: 100 + index, name: `Lead ${index}` }));
    await showAt("/contacts?page=2", leads);
    expect(screen.getByText("51-60 of 60")).toBeTruthy();
    await press(/^Lead/);
    expect(screen.getByText("1-50 of 60")).toBeTruthy();
    expect(address()).toBe("/contacts?status=lead");
  });
});

describe("nothing to show", () => {
  it("invites the first contact, and opens the form for it", async () => {
    backend([]);
    show();
    expect(await screen.findByText("No contacts yet. Add the first one.")).toBeTruthy();
    const [, invitation] = screen.getAllByRole("button", { name: "Add contact" });
    await user().click(invitation);
    expect(await screen.findByRole("dialog", { name: "Add contact" })).toBeTruthy();
  });

  it("says when no contact has the chosen status, and Clear search clears the filter too", async () => {
    await showLoaded([ELENA, OMAR]);
    await press(/^Customer/);
    expect(screen.getByText("No contacts match.")).toBeTruthy();
    await press("Clear search");
    expect(names()).toEqual(["Elena Petrova", "Omar Reyes"]);
    expect(chosenFilter()).toEqual(["All2"]);
    expect(address()).toBe("/");
  });

  it("gives no counts when the contacts can't be read, and tries again", async () => {
    let broken = true;
    mockApi({
      "GET /contacts": () => (broken ? { status: 500, body: { detail: "Something went wrong." } } : { body: CONTACTS }),
    });
    show();
    expect((await screen.findByRole("alert")).textContent).toContain("Couldn't load this.");
    expect(filters().map((button) => button.textContent)).toEqual(["All", "Lead", "Qualified", "Customer"]);
    expect(screen.queryByText(/No contacts/)).toBeNull();
    broken = false;
    await press("Try again");
    await screen.findByRole("table");
    expect(names()).toHaveLength(4);
  });
});

describe("changing contacts", () => {
  it("adds one from an empty form and lists them", async () => {
    const calls = await showLoaded();
    await press("Add contact");
    await screen.findByRole("dialog", { name: "Add contact" });
    expect(box("Name").value).toBe("");
    expect(box("Status").value).toBe("lead");
    await user().type(box("Name"), "Priya Nair");
    await user().click(screen.getByRole("combobox", { name: "Organization" }));
    await user().click(await screen.findByRole("option", { name: "Lantern Hotels" }));
    await press("Save contact");

    await screen.findByRole("link", { name: "Priya Nair" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(cells("Priya Nair")).toEqual(["Priya Nair", "Lantern Hotels", "", "", "", "Lead", ""]);
    expect(filters()[1].textContent).toBe("Lead3");
    expect(calls.find((call) => call.method === "POST")).toEqual({
      method: "POST",
      path: "/contacts",
      body: { name: "Priya Nair", organization_id: 2, email: null, phone: null, job_title: null, status: "lead" },
    });
  });

  it("moves an edited contact out of the filter they no longer match", async () => {
    await showLoaded();
    await press(/^Lead/);
    await press("Edit Elena Petrova");
    await screen.findByRole("dialog", { name: "Edit contact" });
    expect(box("Name").value).toBe("Elena Petrova");
    expect(box("Email").value).toBe("elena@lantern.example");
    await user().selectOptions(box("Status"), "Customer");
    await press("Save contact");

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(names()).toEqual(["Omar Reyes"]);
    expect(filters().map((button) => button.textContent)).toEqual(["All4", "Lead1", "Qualified1", "Customer2"]);
  });

  it("asks before deleting, then takes the contact off the table and out of the counts", async () => {
    await showLoaded();
    await press("Delete Elena Petrova");
    const dialog = screen.getByRole("alertdialog", { name: "Delete Elena Petrova?" });
    await within(dialog).findByText(
      "Their 1 deal will stay, with no main contact. 2 activities logged on this contact will be deleted. This can't be undone.",
    );
    await press("Delete contact");
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(names()).toEqual(["Mia Chen", "Omar Reyes", "Sam Carter"]);
    expect(filters().map((button) => button.textContent)).toEqual(["All3", "Lead1", "Qualified1", "Customer1"]);
  });

  it("changes nothing when an edit or a delete is cancelled", async () => {
    const calls = await showLoaded();
    await press("Edit Elena Petrova");
    await screen.findByRole("dialog");
    await press("Cancel");
    expect(screen.queryByRole("dialog")).toBeNull();
    await press("Delete Elena Petrova");
    await press("Cancel");
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(names()).toHaveLength(4);
    expect(calls.every((call) => call.method === "GET")).toBe(true);
  });
});
