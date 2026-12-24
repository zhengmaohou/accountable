import { act, screen, waitFor } from "@testing-library/react";
import { useLocation } from "react-router";
import { describe, expect, it, vi } from "vitest";

import { mockApi, renderApp, user } from "../test-utils";
import type { SearchResults } from "./queries";
import { SearchBox } from "./SearchBox";

const NONE = { total: 0, items: [] };

function results(found: Partial<SearchResults>): SearchResults {
  return { organizations: NONE, contacts: NONE, deals: NONE, ...found };
}

const HARBOR = results({
  organizations: { total: 1, items: [{ id: 3, name: "Harbor & Pine" }] },
  contacts: { total: 1, items: [{ id: 11, name: "Harbor Lee", organization_name: "Quill Books" }] },
  deals: {
    total: 1,
    items: [{ id: 7, name: "Harbor refit", organization_name: "Harbor & Pine", stage: "proposal" }],
  },
});

const FAILED = () => ({ status: 500, body: { detail: "Something went wrong." } });

function Address() {
  return <p data-testid="address">{useLocation().pathname}</p>;
}

function show(routes: Record<string, unknown>) {
  const calls = mockApi(routes);
  renderApp(
    <>
      <SearchBox />
      <Address />
      <button type="button">Elsewhere</button>
    </>,
  );
  return calls;
}

function box() {
  return screen.getByRole<HTMLInputElement>("combobox", { name: "Search" });
}

function address() {
  return screen.getByTestId("address").textContent;
}

function highlighted() {
  return screen.getAllByRole("option", { selected: true }).map((option) => option.textContent);
}

/** Searches, and waits for the results to show. */
async function search(text: string) {
  const person = user();
  await person.type(box(), text);
  await screen.findByRole("listbox");
  return person;
}

describe("the results", () => {
  it("are grouped by kind, with what tells one record from another", async () => {
    show({ "GET /search?q=harbor": HARBOR });
    await search("harbor");

    expect(screen.getByRole("listbox").textContent).toBe(
      [
        ...["Organizations", "Harbor & Pine"],
        ...["Contacts", "Harbor Lee", "Quill Books"],
        ...["Deals", "Harbor refit", "Harbor & Pine", "Proposal"],
      ].join(""),
    );
  });

  it("leave out a group with no matches", async () => {
    show({ "GET /search?q=harbor": results({ deals: HARBOR.deals }) });
    await search("harbor");
    expect(screen.getByText("Deals")).toBeTruthy();
    expect(screen.queryByText("Organizations")).toBeNull();
    expect(screen.queryByText("Contacts")).toBeNull();
  });

  it("say how many there are when there are more than it shows, and only then", async () => {
    const items = [1, 2, 3, 4, 5].map((id) => ({ id, name: `Acme ${id}` }));
    show({
      "GET /search?q=acme": results({ organizations: { total: 12, items }, deals: { ...HARBOR.deals } }),
    });
    await search("acme");
    expect(screen.getByText("5 of 12")).toBeTruthy();
    expect(screen.queryByText("1 of 1")).toBeNull();
  });

  it("say so when nothing matches", async () => {
    show({ "GET /search?q=harbour": results({}) });
    await user().type(box(), " harbour ");
    expect(await screen.findByText('No matches for "harbour".')).toBeTruthy();
    expect(screen.queryByRole("listbox")).toBeNull();
  });
});

describe("what's sent", () => {
  it("is one search, once typing pauses, without the spaces at the ends", async () => {
    const calls = show({ "GET /search?q=harbor": HARBOR });
    await search("  harbor ");
    expect(calls.map((call) => call.path)).toEqual(["/search?q=harbor"]);
  });

  it("is nothing for an empty box or only spaces", async () => {
    const calls = show({});
    await user().type(box(), "   ");
    await act(() => new Promise((resolve) => setTimeout(resolve, 200)));
    expect(calls).toEqual([]);
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("carries every character as typed", async () => {
    const calls = show({});
    await user().type(box(), "50% & _+é");
    await screen.findByRole("alert");
    const sent = new URL(calls[0].path, "http://localhost").searchParams;
    expect(sent.get("q")).toBe("50% & _+é");
  });
});

describe("choosing a result", () => {
  it.each([
    ["Harbor & Pine", "/organizations/3"],
    ["Harbor Lee", "/contacts/11"],
    ["Harbor refit", "/deals/7"],
  ])("opens %s, closes the list and clears the box", async (name, path) => {
    show({ "GET /search?q=harbor": HARBOR });
    const person = await search("harbor");

    const option = screen.getAllByRole("option").find((item) => item.textContent?.startsWith(name))!;
    await person.click(option);

    expect(address()).toBe(path);
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(box().value).toBe("");
  });

  it("works from the keyboard, across the groups", async () => {
    show({ "GET /search?q=harbor": HARBOR });
    const person = await search("harbor");
    await waitFor(() => expect(highlighted()).toEqual([expect.stringContaining("Harbor & Pine")]));

    await person.keyboard("{ArrowDown}{ArrowDown}");
    expect(highlighted()).toEqual([expect.stringContaining("Harbor refit")]);
    await person.keyboard("{ArrowUp}");
    expect(highlighted()).toEqual([expect.stringContaining("Harbor Lee")]);
    await person.keyboard("{Enter}");

    expect(address()).toBe("/contacts/11");
    expect(box().value).toBe("");
  });

  it("starts from the first result again after a new search", async () => {
    show({
      "GET /search?q=harbor": HARBOR,
      "GET /search?q=harbor+l": results({ contacts: HARBOR.contacts, deals: HARBOR.deals }),
    });
    const person = await search("harbor");
    await person.keyboard("{ArrowDown}{ArrowDown}");
    expect(highlighted()).toEqual([expect.stringContaining("Harbor refit")]);

    await person.type(box(), " l");
    await waitFor(() => expect(screen.queryByText("Organizations")).toBeNull());
    await screen.findByRole("listbox");

    await waitFor(() => expect(highlighted()).toEqual([expect.stringContaining("Harbor Lee")]));
  });

  it("does nothing on Enter before the results arrive", async () => {
    show({ "GET /search?q=harbor": HARBOR });
    await user().type(box(), "harbor{Enter}");
    expect(address()).toBe("/");
    expect(box().value).toBe("harbor");
  });
});

describe("closing the list", () => {
  it("happens on Escape, and keeps what was typed", async () => {
    show({ "GET /search?q=harbor": HARBOR });
    const person = await search("harbor");
    await person.keyboard("{Escape}");
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(box().value).toBe("harbor");
  });

  it.each([
    ["a click in the box", (person: ReturnType<typeof user>) => person.click(box())],
    ["the down arrow", (person: ReturnType<typeof user>) => person.keyboard("{ArrowDown}")],
  ])("can be undone with %s", async (_how, reopen) => {
    show({ "GET /search?q=harbor": HARBOR });
    const person = await search("harbor");
    await person.keyboard("{Escape}");
    await reopen(person);
    expect(await screen.findByRole("listbox")).toBeTruthy();
  });

  it("happens when Tab moves on", async () => {
    show({ "GET /search?q=harbor": HARBOR });
    const person = await search("harbor");
    await person.tab();
    await waitFor(() => expect(screen.queryByRole("listbox")).toBeNull());
    expect(document.activeElement?.textContent).toBe("Elsewhere");
  });

  it("doesn't happen on a click in the box", async () => {
    show({ "GET /search?q=harbor": HARBOR });
    const person = await search("harbor");
    await person.click(box());
    expect(screen.getByRole("listbox")).toBeTruthy();
  });

  it("is what the box says to a screen reader", async () => {
    show({ "GET /search?q=harbor": HARBOR });
    expect(box().getAttribute("aria-expanded")).toBe("false");
    expect(box().hasAttribute("aria-controls")).toBe(false);

    const person = await search("harbor");
    expect(box().getAttribute("aria-expanded")).toBe("true");
    const popup = document.getElementById(box().getAttribute("aria-controls")!);
    expect(popup?.contains(screen.getByRole("listbox"))).toBe(true);
    await person.keyboard("{ArrowDown}");
    const active = document.getElementById(box().getAttribute("aria-activedescendant")!);
    expect(active?.textContent).toContain("Harbor Lee");

    await person.keyboard("{Escape}");
    expect(box().getAttribute("aria-expanded")).toBe("false");
    expect(box().hasAttribute("aria-activedescendant")).toBe(false);
  });
});

describe("a search that fails", () => {
  it("says so, and shows nothing found earlier", async () => {
    show({ "GET /search?q=harbor": HARBOR, "GET /search?q=harbor+l": FAILED });
    const person = await search("harbor");
    await person.type(box(), " l");

    expect((await screen.findByRole("alert")).textContent).toBe("Couldn't search. Try again in a moment.");
    expect(screen.queryByRole("option")).toBeNull();
  });

  it("is forgotten once one works", async () => {
    show({ "GET /search?q=harbor": FAILED, "GET /search?q=harbor+l": HARBOR });
    const person = user();
    await person.type(box(), "harbor");
    await screen.findByRole("alert");
    await person.type(box(), " l");
    expect(await screen.findByRole("listbox")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("a slow reply", () => {
  /** Answers each search only when told to, so replies can arrive in any order. */
  function slowSearches() {
    const waiting = new Map<string, (found: SearchResults) => void>();
    vi.stubGlobal("fetch", (url: string) => {
      const text = new URL(url, "http://localhost").searchParams.get("q")!;
      return new Promise<Response>((resolve) => {
        waiting.set(text, (found) =>
          resolve(new Response(JSON.stringify(found), { headers: { "content-type": "application/json" } })),
        );
      });
    });
    return waiting;
  }

  it("never shows once something else has been typed", async () => {
    show({});
    const waiting = slowSearches();
    const person = user();
    await person.type(box(), "harbor");
    await waitFor(() => expect(waiting.has("harbor")).toBe(true));
    await person.type(box(), " l");
    await waitFor(() => expect(waiting.has("harbor l")).toBe(true));

    await act(async () => waiting.get("harbor l")!(results({ contacts: HARBOR.contacts })));
    await screen.findByRole("listbox");
    await act(async () => waiting.get("harbor")!(HARBOR));

    expect(screen.getAllByRole("option")).toHaveLength(1);
    expect(screen.getByRole("option").textContent).toContain("Harbor Lee");
  });

  it.each([
    ["Tab", (person: ReturnType<typeof user>) => person.tab()],
    ["Escape", (person: ReturnType<typeof user>) => person.keyboard("{Escape}")],
    ["a click elsewhere", (person: ReturnType<typeof user>) => person.click(screen.getByText("Elsewhere"))],
  ])("doesn't open the list after %s, until the box is used again", async (_how, leave) => {
    show({});
    const waiting = slowSearches();
    const person = user();
    await person.type(box(), "harbor");
    await waitFor(() => expect(waiting.has("harbor")).toBe(true));

    await leave(person);
    await act(async () => waiting.get("harbor")!(HARBOR));
    await expect(screen.findByRole("listbox", {}, { timeout: 200 })).rejects.toThrow();

    waiting.clear();
    await person.click(box());
    await waitFor(() => expect(waiting.has("harbor")).toBe(true));
    await act(async () => waiting.get("harbor")!(HARBOR));
    expect(await screen.findByRole("listbox")).toBeTruthy();
  });

  it("leaves the list closed until it arrives, even with an earlier list open", async () => {
    show({});
    const waiting = slowSearches();
    const person = user();
    await person.type(box(), "harbor");
    await waitFor(() => expect(waiting.has("harbor")).toBe(true));
    await act(async () => waiting.get("harbor")!(HARBOR));
    await screen.findByRole("listbox");

    await person.type(box(), "s");

    expect(screen.queryByRole("listbox")).toBeNull();
  });
});
