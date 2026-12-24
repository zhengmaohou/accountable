import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { beforeEach, describe, expect, it, vi } from "vitest";

import { switchDevice } from "../test-utils";
import { MODE_KEY } from "./mode";

const root = document.documentElement;
const html = readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "../../index.html"), "utf8");
const script = html.match(/<script>([\s\S]*?)<\/script>/)![1];

function storageRefuses(method: "getItem" | "setItem") {
  vi.spyOn(Storage.prototype, method).mockImplementation(() => {
    throw new DOMException("The storage is off", "SecurityError");
  });
}

/** Opens the page afresh, as a reload would: the script in index.html, then the app. */
async function openPage() {
  delete root.dataset.mode;
  root.style.colorScheme = "";
  // Indirect eval runs it as the page would: as a classic script, at the top level.
  (0, eval)(script);
  const early = shownMode();
  vi.resetModules();
  const mode = await import("./mode");
  return { ...mode, early };
}

/** The mode on the page, which is light unless something says otherwise. */
function shownMode() {
  const mode = root.dataset.mode ?? "light";
  expect(root.style.colorScheme || "light").toBe(mode);
  return mode;
}

describe("the saved theme", () => {
  it.each(["light", "dark", "system"])("is %s when that was saved", async (theme) => {
    localStorage.setItem(MODE_KEY, theme);
    expect((await openPage()).currentTheme()).toBe(theme);
  });

  it.each([null, "Dark", "", "blue"])("is light when %j was saved, even on a dark device", async (value) => {
    switchDevice("dark");
    if (value !== null) localStorage.setItem(MODE_KEY, value);
    const page = await openPage();
    expect(page.currentTheme()).toBe("light");
    expect(page.early).toBe("light");
  });

  it("is light, quietly, when storage can't be read", async () => {
    switchDevice("dark");
    storageRefuses("getItem");
    const page = await openPage();
    expect(page.currentTheme()).toBe("light");
    expect(page.early).toBe("light");
  });
});

describe("the script at the top of index.html", () => {
  it("comes first in the head, before anything that draws or loads", () => {
    const head = html.slice(html.indexOf("<head>"), html.indexOf("</head>"));
    expect(head.indexOf("<script>")).toBeLessThan(head.indexOf("<meta name"));
    expect(head).not.toMatch(/<(link rel="stylesheet"|style)/);
  });

  it.each([
    ["light", "light"],
    ["light", "dark"],
    ["dark", "light"],
    ["dark", "dark"],
    ["system", "light"],
    ["system", "dark"],
  ] as const)("shows what lib/mode.ts does for %s on a %s device", async (theme, device) => {
    switchDevice(device);
    const { setTheme } = await openPage();
    setTheme(theme);
    const expected = shownMode();
    expect(expected).toBe(theme === "system" ? device : theme);

    expect((await openPage()).early).toBe(expected);
  });
});

describe("choosing a theme", () => {
  it("shows the page in it, saves it, and becomes the current one", async () => {
    const { setTheme, currentTheme } = await openPage();
    for (const theme of ["dark", "light", "system"] as const) {
      setTheme(theme);
      expect(shownMode()).toBe(theme === "dark" ? "dark" : "light");
      expect(localStorage.getItem(MODE_KEY)).toBe(theme);
      expect(currentTheme()).toBe(theme);
    }
  });

  it("still works until the page is reloaded when storage can't be written", async () => {
    const { setTheme, currentTheme } = await openPage();
    storageRefuses("setItem");
    expect(() => setTheme("dark")).not.toThrow();
    expect(shownMode()).toBe("dark");
    expect(currentTheme()).toBe("dark");
  });
});

describe("when the device changes", () => {
  beforeEach(() => switchDevice("light"));

  it("System changes with it, both ways", async () => {
    const { setTheme, followDevice } = await openPage();
    followDevice();
    setTheme("system");
    switchDevice("dark");
    expect(shownMode()).toBe("dark");
    switchDevice("light");
    expect(shownMode()).toBe("light");
  });

  it("a System choice saved earlier does too", async () => {
    localStorage.setItem(MODE_KEY, "system");
    const { followDevice } = await openPage();
    followDevice();
    switchDevice("dark");
    expect(shownMode()).toBe("dark");
  });

  it.each(["light", "dark"] as const)("%s stays as it is", async (theme) => {
    const { setTheme, followDevice } = await openPage();
    followDevice();
    setTheme(theme);
    switchDevice("dark");
    switchDevice("light");
    switchDevice("dark");
    expect(shownMode()).toBe(theme);
  });

  it("System still does when the choice couldn't be saved", async () => {
    const { setTheme, followDevice } = await openPage();
    followDevice();
    storageRefuses("setItem");
    setTheme("system");
    switchDevice("dark");
    expect(shownMode()).toBe("dark");
  });
});
