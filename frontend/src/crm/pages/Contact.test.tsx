import { screen, waitFor, within } from "@testing-library/react";
import { Navigate, Route, Routes } from "react-router";
import { describe, expect, it } from "vitest";

import { META, mockApi, renderApp, user } from "../../test-utils";
import type { ContactDetail } from "../queries";
import { Contact } from "./Contact";

const SAM: ContactDetail = {
  id: 11,
  name: "Sam Carter",
  email: "sam@harborandpine.example",
  phone: "555-0142",
  job_title: "Buyer",
  organization_id: 1,
  organization_name: "Harbor & Pine",
  status: "qualified",
  deals: [
    { id: 21, name: "Annual support", stage: "proposal", value: 36000, close_date: "2026-12-18" },
    { id: 22, name: "Oak tables", stage: "lost", value: 900, close_date: "2026-09-02" },
  ],
};

const BARE: ContactDetail = {
  ...SAM,
  email: null,
  phone: null,
  job_title: null,
  organization_id: null,
  organization_name: null,
  deals: [],
};

function show(record: ContactDetail, routes: Record<string, unknown> = {}) {
  const calls = mockApi({
    "GET /meta": META,
    "GET /organizations": [{ id: 1, name: "Harbor & Pine" }],
    "GET /contacts": [record],
    "GET /contacts/11": record,
    "GET /contacts/11/timeline?limit=50&offset=0": { entries: [], total: 0 },
    ...routes,
  });
  renderApp(
    <Routes>
      <Route path="/" element={<Navigate to="/contacts/11" replace />} />
      <Route path="/contacts/:id" element={<Contact />} />
    </Routes>,
  );
  return calls;
}

async function panel(name: string) {
  return within(await screen.findByRole("region", { name }));
}

async function openAddDeal() {
  await user().click(await screen.findByRole("button", { name: "Add deal" }));
  return within(await screen.findByRole("dialog", { name: "Add deal" }));
}

describe("the details", () => {
  it("shows the status, job title and phone", async () => {
    show(SAM);
    const details = await panel("Details");
    expect(details.getByText("Buyer")).toBeTruthy();
    expect(details.getByText("555-0142")).toBeTruthy();
    expect(screen.getByText("Qualified")).toBeTruthy();
  });

  it("links to the organization, and starts an email from the address", async () => {
    show(SAM);
    const details = await panel("Details");
    expect(details.getByRole("link", { name: "Harbor & Pine" }).getAttribute("href")).toBe("/organizations/1");
    expect(details.getByRole("link", { name: "sam@harborandpine.example" }).getAttribute("href")).toBe(
      "mailto:sam@harborandpine.example",
    );
  });

  it("shows None for everything left blank", async () => {
    show(BARE);
    const details = await panel("Details");
    expect(details.getAllByRole("term").map((label) => label.textContent)).toEqual([
      "Organization",
      "Job title",
      "Email",
      "Phone",
    ]);
    expect(details.getAllByRole("definition").map((value) => value.textContent)).toEqual([
      "None",
      "None",
      "None",
      "None",
    ]);
    expect(details.queryByRole("link")).toBeNull();
  });
});

describe("the deals", () => {
  it("lists each with its value and stage, linked to its page", async () => {
    show(SAM);
    const deals = await panel("Deals");
    expect(deals.getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual(["/deals/21", "/deals/22"]);
    const [support, tables] = deals.getAllByRole("listitem");
    expect(within(support).getByRole("link", { name: "Annual support" })).toBeTruthy();
    expect(within(support).getByText("$36,000")).toBeTruthy();
    expect(within(support).getByText("Proposal")).toBeTruthy();
    expect(within(tables).getByText("$900")).toBeTruthy();
    expect(within(tables).getByText("Lost")).toBeTruthy();
  });

  it("says when there are none", async () => {
    show(BARE);
    expect((await panel("Deals")).getByText("No deals yet.")).toBeTruthy();
  });

  it("starts a new one with this contact and their organization chosen", async () => {
    show(SAM);
    const dialog = await openAddDeal();
    expect(dialog.getByRole("combobox", { name: "Main contact" }).textContent).toContain("Sam Carter");
    expect(dialog.getByRole("combobox", { name: "Organization" }).textContent).toContain("Harbor & Pine");
  });

  it("leaves the organization to choose when the contact has none", async () => {
    show(BARE);
    const dialog = await openAddDeal();
    expect(dialog.getByRole("combobox", { name: "Main contact" }).textContent).toContain("Sam Carter");
    expect(dialog.getByRole("combobox", { name: "Organization" }).textContent).toContain("Choose an organization");
  });
});

describe("changing it", () => {
  it("shows an edit once it's saved", async () => {
    let saved = SAM;
    const calls = show(SAM, {
      "GET /contacts/11": () => ({ body: saved }),
      "PATCH /contacts/11": (body: unknown) => {
        saved = { ...saved, ...(body as Partial<ContactDetail>) };
        return { body: saved };
      },
    });
    await user().click(await screen.findByRole("button", { name: "Edit" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Edit contact" }));
    await user().selectOptions(dialog.getByLabelText("Status"), "Customer");
    await user().click(dialog.getByRole("button", { name: "Save contact" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(await screen.findByText("Customer")).toBeTruthy();
    expect(screen.queryByText("Qualified")).toBeNull();
    expect(calls.find((call) => call.method === "PATCH")?.body).toEqual({
      name: "Sam Carter",
      email: "sam@harborandpine.example",
      phone: "555-0142",
      job_title: "Buyer",
      organization_id: 1,
      status: "customer",
    });
  });

  it("logs an activity against this contact", async () => {
    const calls = show(SAM, { "POST /activities": () => ({ status: 201, body: { id: 1 } }) });
    expect(await screen.findByText("Nothing logged yet.")).toBeTruthy();
    await user().click(screen.getByRole("button", { name: "Log activity" }));
    const dialog = within(await screen.findByRole("dialog"));
    await user().type(dialog.getByLabelText("Description"), "Hi");
    await user().click(dialog.getByRole("button", { name: "Save activity" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(calls.find((call) => call.method === "POST")?.body).toMatchObject({ description: "Hi", contact_id: 11 });
  });
});
