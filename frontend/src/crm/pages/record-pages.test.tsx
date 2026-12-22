import { act, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { Navigate, Route, Routes } from "react-router";
import { toast } from "sonner";
import { describe, expect, it, vi } from "vitest";

import { mockApi, renderApp, user } from "../../test-utils";
import { Contact } from "./Contact";
import { Deal } from "./Deal";
import { Organization } from "./Organization";

type Page = {
  word: string;
  kind: string;
  section: string;
  page: ReactNode;
  record: { id: number; name: string };
  impact: unknown;
  warning: string;
  deleted: string;
};

const PAGES: Page[] = [
  {
    word: "organization",
    kind: "organizations",
    section: "Organizations",
    page: <Organization />,
    record: {
      id: 7,
      name: "Harbor & Pine",
      website: null,
      industry: null,
      notes: null,
      contacts: [],
      deals: [],
    } as Page["record"],
    impact: { contacts: 4, deals: 1 },
    warning: "Its 4 contacts and 1 deal will stay, with no organization. This can't be undone.",
    deleted: "Organization deleted.",
  },
  {
    word: "contact",
    kind: "contacts",
    section: "Contacts",
    page: <Contact />,
    record: {
      id: 7,
      name: "Sam Carter",
      email: null,
      phone: null,
      job_title: null,
      organization_id: null,
      organization_name: null,
      status: "lead",
      deals: [],
    } as Page["record"],
    impact: { deals: 2, activities: 3 },
    warning:
      "Their 2 deals will stay, with no main contact. 3 activities logged on this contact will be deleted. This can't be undone.",
    deleted: "Contact deleted.",
  },
  {
    word: "deal",
    kind: "deals",
    section: "Deals",
    page: <Deal />,
    record: {
      id: 7,
      name: "Annual support",
      organization_id: null,
      organization_name: null,
      main_contact_id: null,
      main_contact_name: null,
      stage: "won",
      value: 48000,
      probability: 100,
      expected_revenue: 48000,
      close_date: "2026-10-01",
      position: 0,
    } as Page["record"],
    impact: { activities: 1, stage_changes: 2, won: true, value: 48000 },
    warning:
      "Its 1 activity and 2 stage-change entries will be deleted. Its revenue of $48,000 will leave the dashboard. This can't be undone.",
    deleted: "Deal deleted.",
  },
];

const FAILURE = { status: 500, body: { detail: "Something went wrong." } };
const GONE = { status: 404, body: { detail: "Not found" } };

describe.each(PAGES)("the $word page", ({ word, kind, section, page, record, impact, warning, deleted }) => {
  const read = `GET /${kind}/7`;
  const working = {
    [read]: record,
    [`GET /${kind}/7/timeline?limit=50&offset=0`]: { entries: [], total: 0 },
    [`GET /${kind}/7/delete-impact`]: impact,
  };

  function show(routes: Record<string, unknown> = {}, id = "7") {
    const calls = mockApi({ ...working, ...routes });
    const { client } = renderApp(
      <Routes>
        <Route path="/" element={<Navigate to={`/${kind}/${id}`} replace />} />
        <Route path={`/${kind}/:id`} element={page} />
        <Route path={`/${kind}`} element={<h1>{section} table</h1>} />
      </Routes>,
    );
    return { calls, refresh: () => act(() => client.invalidateQueries()) };
  }

  function recordHeading() {
    return screen.findByRole("heading", { level: 1, name: record.name });
  }

  async function openDelete() {
    await user().click(await screen.findByRole("button", { name: "Delete" }));
    return within(await screen.findByRole("alertdialog", { name: `Delete ${record.name}?` }));
  }

  async function expectMissing() {
    expect(await screen.findByRole("heading", { name: `This ${word} no longer exists` })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Edit" })).toBeNull();
  }

  it("is headed by the record's name, which is in the tab's title too", async () => {
    show();
    await recordHeading();
    expect(document.title).toBe(`${record.name} | Accountable`);
  });

  it("says when the record no longer exists, and links back to its section", async () => {
    show({ [read]: () => GONE });
    await expectMissing();
    await user().click(screen.getByRole("link", { name: `Back to ${section}` }));
    expect(screen.getByRole("heading", { name: `${section} table` })).toBeTruthy();
  });

  it("says the same for an address that couldn't be a record, without asking for one", async () => {
    const { calls } = show({}, "abc");
    await expectMissing();
    expect(screen.getByRole("link", { name: `Back to ${section}` }).getAttribute("href")).toBe(`/${kind}`);
    expect(calls).toEqual([]);
  });

  it("says when a record already showing has since been deleted", async () => {
    let gone = false;
    const { refresh } = show({ [read]: () => (gone ? GONE : { body: record }) });
    await recordHeading();
    gone = true;
    await refresh();
    await expectMissing();
  });

  it("says when it can't be read, and can try again", async () => {
    let broken = true;
    show({ [read]: () => (broken ? FAILURE : { body: record }) });
    expect((await screen.findByRole("alert")).textContent).toContain("Couldn't load this.");
    expect(screen.queryByRole("heading", { level: 1 })).toBeNull();

    broken = false;
    await user().click(screen.getByRole("button", { name: "Try again" }));
    await recordHeading();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("keeps the record showing when a later read fails, and can try again", async () => {
    let broken = false;
    const { refresh } = show({ [read]: () => (broken ? FAILURE : { body: record }) });
    await recordHeading();
    broken = true;
    await refresh();
    expect((await screen.findByRole("alert")).textContent).toContain(
      "Couldn't refresh this, so it may be out of date.",
    );
    await recordHeading();

    broken = false;
    await user().click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
  });

  it("asks before deleting, then returns to the section's table", async () => {
    const success = vi.spyOn(toast, "success");
    const { calls } = show({ [`DELETE /${kind}/7`]: () => ({ status: 204, body: null }) });
    const dialog = await openDelete();
    expect(await dialog.findByText(warning)).toBeTruthy();
    expect(calls.some((call) => call.method === "DELETE")).toBe(false);

    await user().click(dialog.getByRole("button", { name: `Delete ${word}` }));
    expect(await screen.findByRole("heading", { name: `${section} table` })).toBeTruthy();
    expect(calls.filter((call) => call.method === "DELETE").map((call) => call.path)).toEqual([`/${kind}/7`]);
    expect(success).toHaveBeenCalledWith(deleted);
  });

  it("deletes nothing when the dialog is cancelled", async () => {
    const { calls } = show();
    const dialog = await openDelete();
    await user().click(dialog.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    await recordHeading();
    expect(calls.some((call) => call.method === "DELETE")).toBe(false);
  });
});
