import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { queryDefaults } from "../App";
import { ME, mockApi, user } from "../test-utils";
import { Shell } from "./Shell";

const SECTIONS = ["Dashboard", "Organizations", "Contacts", "Deals", "Pipeline"];

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 9, 31, 12, 0) });
  mockApi({});
});

afterEach(() => {
  vi.useRealTimers();
});

/** The shell around a page per section, opened at one address, once it knows who's signed in. */
async function openAt(path: string) {
  draw(path);
  await screen.findByText(/page$/);
}

function draw(path: string) {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: queryDefaults })}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route element={<Shell search={<input aria-label="Search" />} />}>
            <Route path="/" element={<p>The dashboard page</p>} />
            <Route path="/organizations" element={<p>The organizations page</p>} />
            <Route path="/contacts" element={<p>The contacts page</p>} />
            <Route path="/deals" element={<p>The deals page</p>} />
            <Route path="/deals/:id" element={<p>One deal's page</p>} />
            <Route path="/pipeline" element={<p>The pipeline page</p>} />
          </Route>
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

function sections() {
  return within(screen.getByRole("navigation", { name: "Sections" }));
}

function currentSections() {
  return sections()
    .getAllByRole("link")
    .filter((link) => link.getAttribute("aria-current") === "page")
    .map((link) => link.textContent);
}

describe("the top bar", () => {
  it("links to the five sections, in order", async () => {
    await openAt("/");
    const links = sections().getAllByRole("link");
    expect(links.map((link) => link.textContent)).toEqual(SECTIONS);
    expect(links.map((link) => link.getAttribute("href"))).toEqual([
      "/",
      "/organizations",
      "/contacts",
      "/deals",
      "/pipeline",
    ]);
  });

  it("shows the app's name and today's date", async () => {
    await openAt("/");
    expect(screen.getByText("Accountable")).toBeTruthy();
    expect(screen.getByText("Oct 31, 2026")).toBeTruthy();
  });

  it("marks the Dashboard as the section you're in on the Dashboard only", async () => {
    await openAt("/");
    expect(currentSections()).toEqual(["Dashboard"]);
  });

  it("marks a record's section while one of its records is open", async () => {
    await openAt("/deals/7");
    expect(currentSections()).toEqual(["Deals"]);
    expect(screen.getByRole("main").textContent).toBe("One deal's page");
  });

  it.each(["/", "/organizations", "/contacts", "/deals", "/pipeline", "/deals/7"])(
    "has the date and then your menu at the far right at %s",
    async (path) => {
      await openAt(path);
      const bar = within(screen.getByRole("banner"));
      const menuButton = bar.getByRole("button", { name: "Your menu, Dana Brooks" });
      expect(menuButton.previousElementSibling?.textContent).toBe("Oct 31, 2026");
      expect(menuButton.nextElementSibling).toBeNull();
    },
  );

  it("has the search it's given straight after the sections", async () => {
    await openAt("/");
    const search = within(screen.getByRole("banner")).getByRole("textbox", { name: "Search" });
    expect(screen.getByRole("navigation", { name: "Sections" }).nextElementSibling).toBe(search);
  });

  it("opens a section from the top bar, and keeps the bar there", async () => {
    await openAt("/");
    expect(screen.getByRole("main").textContent).toBe("The dashboard page");

    await user().click(sections().getByRole("link", { name: "Pipeline" }));

    expect(screen.getByRole("main").textContent).toBe("The pipeline page");
    expect(currentSections()).toEqual(["Pipeline"]);
  });
});

describe("before it knows who's signed in", () => {
  function bar() {
    return within(screen.getByRole("banner"));
  }

  it("draws the bar without the date, and no page, because today isn't known yet", () => {
    vi.stubGlobal("fetch", () => new Promise(() => undefined));
    draw("/deals");
    expect(sections().getAllByRole("link")).toHaveLength(5);
    expect(bar().getByRole("textbox", { name: "Search" })).toBeTruthy();
    expect(bar().queryByText("Oct 31, 2026")).toBeNull();
    expect(screen.getByRole("main").textContent).toBe("");
  });

  it("still has the menu, with the theme and Sign out, when that can't be read", async () => {
    mockApi({ "GET /me": () => ({ status: 500, body: { detail: "Something went wrong." } }) });
    draw("/deals");
    await screen.findByRole("button", { name: "Try again" });

    await user().click(bar().getByRole("button", { name: "Your menu" }));

    expect(screen.getByRole("menuitemradio", { name: "Dark" })).toBeTruthy();
    expect(screen.getByRole("menuitem", { name: "Sign out" })).toBeTruthy();
  });

  it("offers Try again if that can't be read, still with the bar, and then carries on", async () => {
    let failing = true;
    mockApi({ "GET /me": () => (failing ? { status: 500, body: { detail: "Something went wrong." } } : { body: ME }) });
    draw("/deals");

    const tryAgain = await screen.findByRole("button", { name: "Try again" });
    expect(sections().getAllByRole("link")).toHaveLength(5);
    expect(screen.queryByText("The deals page")).toBeNull();

    failing = false;
    await user().click(tryAgain);

    expect(await screen.findByText("The deals page")).toBeTruthy();
    expect(bar().getByText("Oct 31, 2026")).toBeTruthy();
  });

  it("shows the team's date, not the browser's", async () => {
    vi.setSystemTime(new Date("2026-11-01T03:00:00Z"));
    mockApi({ "GET /me": { ...ME, time_zone: "Asia/Tokyo" } });
    await openAt("/");
    expect(bar().getByText("Nov 1, 2026")).toBeTruthy();
  });
});
