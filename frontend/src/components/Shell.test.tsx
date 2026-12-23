import { useQuery } from "@tanstack/react-query";
import { act, screen, within } from "@testing-library/react";
import { Navigate, Route, Routes } from "react-router";
import { toast } from "sonner";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { api } from "../lib/api";
import { mockApi, renderApp, user } from "../test-utils";
import { MissingRecord } from "./MissingRecord";
import { Shell } from "./Shell";

beforeEach(() => {
  vi.useFakeTimers({ now: new Date(2026, 9, 31, 12, 0), toFake: ["Date"] });
});

afterEach(() => {
  vi.useRealTimers();
});

function Reader() {
  useQuery({ queryKey: ["read"], queryFn: () => api("/read") });
  return <h1>Deals table</h1>;
}

function show(address: string) {
  renderApp(
    <Routes>
      <Route element={<Shell />}>
        <Route path="/" element={address === "/" ? <h1>Dashboard</h1> : <Navigate to={address} />} />
        <Route path="/deals" element={<Reader />} />
        <Route path="/deals/:id" element={<h1>Annual support</h1>} />
        <Route path="*" element={<MissingRecord word="page" to="/" section="Dashboard" />} />
      </Route>
    </Routes>,
  );
}

function sections() {
  return within(screen.getByRole("navigation", { name: "Sections" })).getAllByRole("link");
}

function currentSections() {
  return sections()
    .filter((link) => link.getAttribute("aria-current") === "page")
    .map((link) => link.textContent);
}

describe("the top bar", () => {
  it("links to the five sections, in order", () => {
    show("/");
    expect(sections().map((link) => [link.textContent, link.getAttribute("href")])).toEqual([
      ["Dashboard", "/"],
      ["Organizations", "/organizations"],
      ["Contacts", "/contacts"],
      ["Deals", "/deals"],
      ["Pipeline", "/pipeline"],
    ]);
  });

  it("shows today's date", () => {
    show("/");
    expect(within(screen.getByRole("banner")).getByText("Oct 31, 2026")).toBeTruthy();
  });

  it("ends with the light and dark mode button, after the date", () => {
    show("/");
    const banner = within(screen.getByRole("banner"));
    const date = banner.getByText("Oct 31, 2026");
    const button = banner.getByRole("button", { name: "Switch to dark mode" });
    expect(date.compareDocumentPosition(button)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it("marks the current section, and only that one", () => {
    show("/");
    expect(currentSections()).toEqual(["Dashboard"]);
  });

  it("keeps a record's section marked", () => {
    show("/deals/21");
    expect(screen.getByRole("heading", { name: "Annual support" })).toBeTruthy();
    expect(currentSections()).toEqual(["Deals"]);
  });

  it("opens a section and marks it", async () => {
    mockApi({ "GET /read": {} });
    show("/");
    await user().click(screen.getByRole("link", { name: "Deals" }));
    expect(screen.getByRole("heading", { name: "Deals table" })).toBeTruthy();
    expect(currentSections()).toEqual(["Deals"]);
  });

  it("stays on an unknown address, which says so and links to the Dashboard", () => {
    show("/nowhere");
    expect(screen.getByRole("heading", { name: "This page no longer exists" })).toBeTruthy();
    expect(document.title).toBe("This page no longer exists | Accountable");
    expect(screen.getByRole("link", { name: "Back to Dashboard" }).getAttribute("href")).toBe("/");
    expect(sections()).toHaveLength(5);
  });
});

describe("messages", () => {
  it("says when Accountable can't be reached, and keeps the screen", async () => {
    vi.stubGlobal("fetch", () => Promise.reject(new TypeError("Failed to fetch")));
    show("/deals");
    expect((await screen.findByRole("alert")).textContent).toBe(
      "Can't reach Accountable. Check that it's still running.",
    );
    expect(screen.getByRole("heading", { name: "Deals table" })).toBeTruthy();
    expect(sections()).toHaveLength(5);

    // The connection is remembered between tests, so this one puts it back.
    mockApi({ "GET /read": {} });
    await act(() => api("/read"));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("shows a message about what was just done", async () => {
    show("/");
    act(() => {
      toast.success("Deal saved.");
    });
    expect(await screen.findByText("Deal saved.")).toBeTruthy();
  });
});
