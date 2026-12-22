import { screen, waitFor, within } from "@testing-library/react";
import { Navigate, Route, Routes } from "react-router";
import { describe, expect, it } from "vitest";

import { META, mockApi, renderApp, user } from "../../test-utils";
import type { OrganizationDetail } from "../queries";
import { Organization } from "./Organization";

const HARBOR: OrganizationDetail = {
  id: 1,
  name: "Harbor & Pine",
  website: "https://harborandpine.example/shop",
  industry: "Furniture",
  notes: "Prefers calls in the morning.",
  contacts: [
    { id: 11, name: "Mia Chen", job_title: "Buyer", status: "customer" },
    { id: 12, name: "Sam Carter", job_title: null, status: "lead" },
  ],
  deals: [
    { id: 21, name: "Annual support", stage: "negotiation", value: 48000, close_date: "2026-12-18" },
    { id: 22, name: "Oak tables", stage: "won", value: 1250000, close_date: "2026-09-02" },
  ],
};

const EMPTY: OrganizationDetail = { ...HARBOR, website: null, industry: null, notes: null, contacts: [], deals: [] };

function show(record: OrganizationDetail, routes: Record<string, unknown> = {}) {
  const calls = mockApi({
    "GET /meta": META,
    "GET /organizations": [HARBOR],
    "GET /contacts": [],
    "GET /organizations/1": record,
    "GET /organizations/1/timeline?limit=50&offset=0": { entries: [], total: 0 },
    ...routes,
  });
  renderApp(
    <Routes>
      <Route path="/" element={<Navigate to="/organizations/1" replace />} />
      <Route path="/organizations/:id" element={<Organization />} />
    </Routes>,
  );
  return calls;
}

async function panel(name: string) {
  return within(await screen.findByRole("region", { name }));
}

describe("the details", () => {
  it("shows the industry and notes", async () => {
    show(HARBOR);
    const details = await panel("Details");
    expect(details.getByText("Furniture")).toBeTruthy();
    expect(details.getByText("Prefers calls in the morning.")).toBeTruthy();
  });

  it("links to the website in a new tab, leaving https:// out of the text", async () => {
    show(HARBOR);
    const link = (await panel("Details")).getByRole("link", { name: "harborandpine.example/shop" });
    expect(link.getAttribute("href")).toBe("https://harborandpine.example/shop");
    expect(link.getAttribute("target")).toBe("_blank");
  });

  it("shows None for a blank website and industry", async () => {
    show(EMPTY);
    const details = await panel("Details");
    expect(details.getAllByRole("definition").map((value) => value.textContent)).toEqual(["None", "None"]);
  });
});

describe("the linked records", () => {
  it("lists each contact with its job title and status, linked to its page", async () => {
    show(HARBOR);
    const contacts = await panel("Contacts");
    expect(contacts.getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual([
      "/contacts/11",
      "/contacts/12",
    ]);
    const [mia, sam] = contacts.getAllByRole("listitem");
    expect(within(mia).getByRole("link", { name: "Mia Chen" })).toBeTruthy();
    expect(within(mia).getByText("Buyer")).toBeTruthy();
    expect(within(mia).getByText("Customer")).toBeTruthy();
    expect(sam.textContent).toBe("Sam CarterLead");
  });

  it("lists each deal with its value and stage, linked to its page", async () => {
    show(HARBOR);
    const deals = await panel("Deals");
    expect(deals.getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual(["/deals/21", "/deals/22"]);
    const [support, tables] = deals.getAllByRole("listitem");
    expect(within(support).getByText("$48,000")).toBeTruthy();
    expect(within(support).getByText("Negotiation")).toBeTruthy();
    expect(within(tables).getByText("$1,250,000")).toBeTruthy();
    expect(within(tables).getByText("Won")).toBeTruthy();
  });

  it("says when there are none", async () => {
    show(EMPTY);
    expect((await panel("Contacts")).getByText("No contacts yet.")).toBeTruthy();
    expect((await panel("Deals")).getByText("No deals yet.")).toBeTruthy();
  });
});

describe("the timeline", () => {
  it("has its own words when empty, and no Log activity button", async () => {
    show(HARBOR);
    expect(await screen.findByText("Nothing has happened here yet.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Log activity" })).toBeNull();
  });
});

describe("changing it", () => {
  it("shows an edit once it's saved", async () => {
    let saved = HARBOR;
    const calls = show(HARBOR, {
      "GET /organizations/1": () => ({ body: saved }),
      "PATCH /organizations/1": (body: unknown) => {
        saved = { ...saved, ...(body as Partial<OrganizationDetail>) };
        return { body: saved };
      },
    });
    await user().click(await screen.findByRole("button", { name: "Edit" }));
    const industry = within(await screen.findByRole("dialog", { name: "Edit organization" })).getByLabelText(
      "Industry",
    );
    await user().clear(industry);
    await user().type(industry, "Retail");
    await user().click(screen.getByRole("button", { name: "Save organization" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(await (await panel("Details")).findByText("Retail")).toBeTruthy();
    expect(calls.find((call) => call.method === "PATCH")?.body).toEqual({
      name: "Harbor & Pine",
      website: "https://harborandpine.example/shop",
      industry: "Retail",
      notes: "Prefers calls in the morning.",
    });
  });

  it("adds a contact to this organization, and lists it", async () => {
    let contacts = HARBOR.contacts;
    const calls = show(HARBOR, {
      "GET /organizations/1": () => ({ body: { ...HARBOR, contacts } }),
      "POST /contacts": () => {
        contacts = [{ id: 13, name: "Al", job_title: null, status: "lead" }, ...contacts];
        return { status: 201, body: { id: 13 } };
      },
    });
    await user().click(await screen.findByRole("button", { name: "Add contact" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Add contact" }));
    expect(dialog.getByRole("combobox", { name: "Organization" }).textContent).toContain("Harbor & Pine");
    await user().type(dialog.getByLabelText("Name"), "Al");
    await user().click(dialog.getByRole("button", { name: "Save contact" }));

    const link = await screen.findByRole("link", { name: "Al" });
    expect(link.getAttribute("href")).toBe("/contacts/13");
    expect(calls.find((call) => call.method === "POST")?.body).toMatchObject({ name: "Al", organization_id: 1 });
  });

  it("starts a new deal with this organization chosen", async () => {
    show(HARBOR);
    await user().click(await screen.findByRole("button", { name: "Add deal" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Add deal" }));
    expect(dialog.getByRole("combobox", { name: "Organization" }).textContent).toContain("Harbor & Pine");
    await user().click(dialog.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
