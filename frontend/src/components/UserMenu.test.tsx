import { act, render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { MODE_KEY, setTheme } from "../lib/mode";
import type { Person } from "../lib/person";
import { useSignIn } from "../lib/signIn";
import { ME, user } from "../test-utils";
import { UserMenu } from "./UserMenu";

const page = document.documentElement;

function button() {
  return screen.getByRole("button", { name: /^Your menu/ });
}

function menu() {
  return screen.getByRole("menu");
}

function ticked() {
  return screen.getAllByRole("menuitemradio", { checked: true }).map((item) => item.textContent);
}

async function open(person?: Person) {
  render(<UserMenu person={person} />);
  const mouse = user();
  await mouse.click(button());
  return mouse;
}

describe("the button", () => {
  it("shows the person's initials, and is named after them", () => {
    render(<UserMenu person={ME} />);
    expect(button().textContent).toBe("DB");
    expect(button().getAttribute("aria-label")).toBe("Your menu, Dana Brooks");
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("shows an icon while nobody knows who it is", () => {
    render(<UserMenu person={undefined} />);
    expect(button().textContent).toBe("");
    expect(button().querySelector("svg")).toBeTruthy();
    expect(button().getAttribute("aria-label")).toBe("Your menu");
  });
});

describe("the menu", () => {
  it("holds the name and email, the theme and Sign out", async () => {
    await open(ME);
    expect(menu().textContent).toBe("Dana Brooksdana@accountable.exampleThemeLightDarkSystemSign out");
    const themes = within(screen.getByRole("group", { name: "Theme" }));
    expect(themes.getAllByRole("menuitemradio").map((item) => item.textContent)).toEqual(["Light", "Dark", "System"]);
  });

  it("shows the email once for someone with no display name", async () => {
    await open({ ...ME, name: ME.email, initials: "D" });
    expect(menu().textContent).toBe("dana@accountable.exampleThemeLightDarkSystemSign out");
  });

  it("still holds the theme and Sign out while nobody knows who it is", async () => {
    await open(undefined);
    expect(menu().textContent).toBe("ThemeLightDarkSystemSign out");
  });
});

describe("the theme", () => {
  it.each(["Light", "Dark", "System"] as const)("has a tick beside %s when that's the current one", async (name) => {
    setTheme(name.toLowerCase() as "light" | "dark" | "system");
    await open(ME);
    expect(ticked()).toEqual([name]);
    // An icon each, and the tick.
    const drawn = screen.getAllByRole("menuitemradio").map((item) => item.querySelectorAll("svg").length);
    expect(drawn.toSorted()).toEqual([1, 1, 2]);
  });

  it("changes on a click, saves, and leaves the menu open so the result can be seen", async () => {
    const mouse = await open(ME);
    await mouse.click(screen.getByRole("menuitemradio", { name: "Dark" }));

    expect(page.dataset.mode).toBe("dark");
    expect(localStorage.getItem(MODE_KEY)).toBe("dark");
    expect(menu()).toBeTruthy();
    expect(ticked()).toEqual(["Dark"]);

    await mouse.click(screen.getByRole("menuitemradio", { name: "System" }));
    expect(page.dataset.mode).toBe("light");
    expect(localStorage.getItem(MODE_KEY)).toBe("system");
    expect(ticked()).toEqual(["System"]);
  });
});

describe("the keyboard", () => {
  it.each(["{Enter}", " "])("opens the menu with %j, moves with the arrows and closes it with Escape", async (key) => {
    render(<UserMenu person={ME} />);
    const keyboard = user();
    await keyboard.tab();
    expect(document.activeElement).toBe(button());

    await keyboard.keyboard(key);
    expect(document.activeElement?.textContent).toBe("Light");
    await keyboard.keyboard("{ArrowDown}");
    expect(document.activeElement?.textContent).toBe("Dark");
    await keyboard.keyboard(key);
    expect(page.dataset.mode).toBe("dark");
    expect(ticked()).toEqual(["Dark"]);

    await keyboard.keyboard("{ArrowDown}{ArrowDown}");
    expect(document.activeElement?.textContent).toBe("Sign out");
    await keyboard.keyboard("{Escape}");
    expect(screen.queryByRole("menu")).toBeNull();
    expect(document.activeElement).toBe(button());
  });
});

describe("Sign out", () => {
  function Status() {
    return <p data-testid="status">{useSignIn().status}</p>;
  }

  it("ends the sign-in", async () => {
    render(<Status />);
    expect(screen.getByTestId("status").textContent).toBe("signedIn");
    const mouse = await open(ME);

    await act(() => mouse.click(screen.getByRole("menuitem", { name: "Sign out" })));

    expect(screen.getByTestId("status").textContent).toBe("signedOut");
  });
});
