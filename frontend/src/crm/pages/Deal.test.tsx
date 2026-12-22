import { screen, waitFor, within } from "@testing-library/react";
import { Navigate, Route, Routes } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { META, mockApi, renderApp, user } from "../../test-utils";
import type { Deal as DealRecord } from "../queries";
import { Deal } from "./Deal";

const SUPPORT: DealRecord = {
  id: 21,
  name: "Annual support",
  organization_id: 1,
  organization_name: "Harbor & Pine",
  main_contact_id: 11,
  main_contact_name: "Sam Carter",
  stage: "proposal",
  value: 36000,
  probability: 33,
  expected_revenue: 11880,
  close_date: "2026-12-18",
  position: 0,
};

const WON: DealRecord = {
  ...SUPPORT,
  stage: "won",
  probability: 100,
  expected_revenue: 36000,
  close_date: "2026-10-01",
};

beforeEach(() => {
  // Only the date, so waiting for the page still works.
  vi.useFakeTimers({ now: new Date(2026, 9, 31, 12, 0), toFake: ["Date"] });
});

afterEach(() => {
  vi.useRealTimers();
});

function show(record: DealRecord, routes: Record<string, unknown> = {}) {
  const calls = mockApi({
    "GET /meta": META,
    "GET /organizations": [{ id: 1, name: "Harbor & Pine" }],
    "GET /contacts": [{ id: 11, name: "Sam Carter", organization_id: 1, organization_name: "Harbor & Pine" }],
    "GET /deals/21": record,
    "GET /deals/21/timeline?limit=50&offset=0": { entries: [], total: 0 },
    ...routes,
  });
  renderApp(
    <Routes>
      <Route path="/" element={<Navigate to="/deals/21" replace />} />
      <Route path="/deals/:id" element={<Deal />} />
    </Routes>,
  );
  return calls;
}

async function detailsPanel() {
  return within(await screen.findByRole("region", { name: "Details" }));
}

/** Each label in the details with what's beside it. */
async function details() {
  const panel = await detailsPanel();
  const values = panel.getAllByRole("definition").map((value) => value.textContent);
  return Object.fromEntries(panel.getAllByRole("term").map((label, index) => [label.textContent, values[index]]));
}

describe("the details", () => {
  it("shows an open deal's figures, close date and links", async () => {
    show(SUPPORT);
    expect(await details()).toEqual({
      Value: "$36,000",
      Probability: "33%",
      "Expected revenue": "$11,880",
      "Close date": "Dec 18, 2026",
      Organization: "Harbor & Pine",
      "Main contact": "Sam Carter",
    });
    expect(screen.getByText("Proposal")).toBeTruthy();
  });

  it.each(["won", "lost"] as const)("leaves expected revenue out of a %s deal", async (stage) => {
    show({ ...WON, stage });
    expect(Object.keys(await details())).toEqual([
      "Value",
      "Probability",
      "Close date",
      "Organization",
      "Main contact",
    ]);
  });

  it("links to the organization and the main contact", async () => {
    show(SUPPORT);
    const panel = await detailsPanel();
    expect(panel.getByRole("link", { name: "Harbor & Pine" }).getAttribute("href")).toBe("/organizations/1");
    expect(panel.getByRole("link", { name: "Sam Carter" }).getAttribute("href")).toBe("/contacts/11");
  });

  it("shows None for an organization and main contact that were deleted", async () => {
    show({
      ...SUPPORT,
      organization_id: null,
      organization_name: null,
      main_contact_id: null,
      main_contact_name: null,
    });
    expect(await details()).toMatchObject({ Organization: "None", "Main contact": "None" });
    expect((await detailsPanel()).queryByRole("link")).toBeNull();
  });
});

describe("the Late chip", () => {
  it("shows on an open deal due yesterday", async () => {
    show({ ...SUPPORT, close_date: "2026-10-30" });
    await detailsPanel();
    expect(screen.getByText("Late")).toBeTruthy();
  });

  it("doesn't show on a deal due today", async () => {
    show({ ...SUPPORT, close_date: "2026-10-31" });
    await detailsPanel();
    expect(screen.queryByText("Late")).toBeNull();
  });

  it("doesn't show on a won deal, however long ago it closed", async () => {
    show(WON);
    await detailsPanel();
    expect(screen.queryByText("Late")).toBeNull();
  });
});

describe("changing it", () => {
  it("shows an edit once it's saved", async () => {
    let saved = SUPPORT;
    const calls = show(SUPPORT, {
      "GET /deals/21": () => ({ body: saved }),
      "PATCH /deals/21": () => {
        saved = { ...saved, value: 50000, expected_revenue: 16500 };
        return { body: saved };
      },
    });
    await user().click(await screen.findByRole("button", { name: "Edit" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Edit deal" }));
    await user().clear(dialog.getByLabelText("Value"));
    await user().type(dialog.getByLabelText("Value"), "50000");
    await user().click(dialog.getByRole("button", { name: "Save deal" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(await screen.findByText("$50,000")).toBeTruthy();
    expect(await details()).toMatchObject({ Value: "$50,000", "Expected revenue": "$16,500" });
    expect(calls.find((call) => call.method === "PATCH")?.body).toEqual({
      name: "Annual support",
      organization_id: 1,
      main_contact_id: 11,
      stage: "proposal",
      value: 50000,
      probability: 33,
      close_date: "2026-12-18",
    });
  });

  it("logs an activity against this deal", async () => {
    const calls = show(SUPPORT, { "POST /activities": () => ({ status: 201, body: { id: 1 } }) });
    expect(await screen.findByText("Nothing logged yet.")).toBeTruthy();
    await user().click(screen.getByRole("button", { name: "Log activity" }));
    const dialog = within(await screen.findByRole("dialog"));
    await user().type(dialog.getByLabelText("Description"), "Hi");
    await user().click(dialog.getByRole("button", { name: "Save activity" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(calls.find((call) => call.method === "POST")?.body).toMatchObject({ description: "Hi", deal_id: 21 });
  });
});
