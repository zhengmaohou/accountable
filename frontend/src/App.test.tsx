import { act, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { App, queryClient } from "./App";
import { signOut } from "./lib/signIn";
import { META, mockApi, user } from "./test-utils";

const saved = vi.hoisted(() => ({ beingRead: false }));

// Teammates' sign-ins are read at once, so only Supabase's ever shows as checking.
vi.mock("./lib/signIn", async (original) => {
  const real = await original<typeof import("./lib/signIn")>();
  const useSignIn = () => {
    const state = real.useSignIn();
    return saved.beingRead ? { status: "checking", notice: null } : state;
  };
  return { ...real, useSignIn };
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 9, 31, 12, 0) });
  // Every other read fails, which each page handles in its own way.
  mockApi({ "GET /meta": META });
});

afterEach(() => {
  vi.useRealTimers();
  queryClient.clear();
  saved.beingRead = false;
});

/** Goes to an address the way the browser's back and forward buttons do. */
function visit(path: string) {
  act(() => {
    window.history.pushState({}, "", path);
    window.dispatchEvent(new PopStateEvent("popstate"));
  });
}

function heading() {
  return screen.findByRole("heading", { level: 1 });
}

function topBar() {
  return within(screen.getByRole("navigation", { name: "Sections" }));
}

describe("the app", () => {
  it("opens on the Dashboard, with the top bar", async () => {
    visit("/");
    render(<App />);
    expect((await heading()).textContent).toBe("Dashboard");
    expect(topBar().getAllByRole("link")).toHaveLength(5);
  });

  it.each([
    ["/organizations", "Organizations"],
    ["/contacts", "Contacts"],
    ["/deals", "Deals"],
    ["/pipeline", "Pipeline"],
  ])("gives %s its own address", async (path, title) => {
    render(<App />);
    visit(path);
    expect((await heading()).textContent).toBe(title);
    expect(window.location.pathname).toBe(path);
  });

  it.each([
    ["/organizations/abc", "This organization no longer exists", "Back to Organizations"],
    ["/contacts/abc", "This contact no longer exists", "Back to Contacts"],
    ["/deals/abc", "This deal no longer exists", "Back to Deals"],
  ])("says %s couldn't be a record, with a link back to its section", async (path, title, back) => {
    render(<App />);
    visit(path);
    expect((await heading()).textContent).toBe(title);
    expect(screen.getByRole("link", { name: back })).toBeTruthy();
  });

  it("says an unknown address no longer exists, links to the Dashboard and keeps the top bar", async () => {
    render(<App />);
    visit("/no/such/page");
    expect((await heading()).textContent).toBe("This page no longer exists");
    expect(topBar().getAllByRole("link")).toHaveLength(5);

    await user().click(screen.getByRole("link", { name: "Back to Dashboard" }));

    expect((await heading()).textContent).toBe("Dashboard");
    expect(window.location.pathname).toBe("/");
  });

  it("goes to a section from the top bar", async () => {
    visit("/");
    render(<App />);
    await heading();

    await user().click(topBar().getByRole("link", { name: "Contacts" }));

    expect((await heading()).textContent).toBe("Contacts");
    expect(window.location.pathname).toBe("/contacts");
  });

  it("opens a record found with the search box in the top bar", async () => {
    const none = { total: 0, items: [] };
    const organizations = { total: 1, items: [{ id: 3, name: "Harbor & Pine" }] };
    mockApi({ "GET /meta": META, "GET /search?q=harbor": { organizations, contacts: none, deals: none } });
    visit("/no/such/page");
    render(<App />);
    await heading();

    await user().type(screen.getByRole("combobox", { name: "Search" }), "harbor");
    await user().click(await screen.findByRole("option", { name: "Harbor & Pine" }));

    expect(window.location.pathname).toBe("/organizations/3");
  });
});

describe("signed out", () => {
  beforeEach(() => signOut());

  it.each(["/", "/organizations", "/contacts", "/deals", "/deals/7", "/pipeline", "/no/such/page"])(
    "shows only the sign-in screen at %s, and asks the backend for nothing",
    async (path) => {
      const calls = mockApi({ "GET /meta": META });
      visit(path);
      render(<App />);
      expect((await heading()).textContent).toBe("Sign in");
      expect(screen.queryByRole("navigation")).toBeNull();
      expect(calls).toEqual([]);
    },
  );

  it("opens the page at that address after signing in", async () => {
    visit("/contacts");
    render(<App />);

    await user().click(await screen.findByRole("button", { name: /Theo Grant/ }));

    expect(await screen.findByRole("heading", { level: 1, name: "Contacts" })).toBeTruthy();
    expect(window.location.pathname).toBe("/contacts");
  });
});

describe("while the saved sign-in is being read", () => {
  it("shows neither the sign-in screen nor a page", () => {
    saved.beingRead = true;
    visit("/");
    const { container } = render(<App />);
    expect(container.textContent).toBe("");
  });
});

describe("signing out", () => {
  it("goes to the sign-in screen and forgets everything the page had read", async () => {
    visit("/");
    render(<App />);
    expect((await heading()).textContent).toBe("Dashboard");
    expect(queryClient.getQueryCache().getAll()).not.toEqual([]);

    await user().click(await screen.findByRole("button", { name: "Your menu, Dana Brooks" }));
    await user().click(screen.getByRole("menuitem", { name: "Sign out" }));

    expect((await heading()).textContent).toBe("Sign in");
    expect(queryClient.getQueryCache().getAll()).toEqual([]);
  });
});
