import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useTheme } from "./theme";

const PAGE = readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "../../index.html"), "utf8");
const STARTUP_SCRIPT = /<script>([\s\S]*?)<\/script>/.exec(PAGE)![1];

/** Loads the page again: the choice is all that's kept, and the script in index.html applies it. */
function reload() {
  delete document.documentElement.dataset.theme;
  window.eval(STARTUP_SCRIPT);
  return renderHook(() => useTheme()).result;
}

const pageIsDark = () => document.documentElement.dataset.theme === "dark";

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
  delete document.documentElement.dataset.theme;
});

describe("the mode the app opens in", () => {
  it("is light until one is chosen, even if the device prefers dark", () => {
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    expect(reload().current.theme).toBe("light");
    expect(pageIsDark()).toBe(false);
  });

  it("is the one chosen last time", () => {
    const first = reload();
    act(() => first.current.switchTheme());
    expect(first.current.theme).toBe("dark");
    expect(pageIsDark()).toBe(true);

    const second = reload();
    expect(second.current.theme).toBe("dark");
    act(() => second.current.switchTheme());

    expect(reload().current.theme).toBe("light");
    expect(pageIsDark()).toBe(false);
  });

  it("is light if what was saved makes no sense", () => {
    const { current } = reload();
    act(() => current.switchTheme());
    const [name] = Object.keys(localStorage);
    localStorage.setItem(name, "purple");
    expect(reload().current.theme).toBe("light");
  });
});

describe("a browser that won't keep anything", () => {
  it("opens in light mode, and still switches", () => {
    const refuse = () => {
      throw new DOMException("Blocked", "SecurityError");
    };
    vi.stubGlobal("localStorage", { getItem: refuse, setItem: refuse, clear: () => undefined });
    const theme = reload();
    expect(theme.current.theme).toBe("light");
    act(() => theme.current.switchTheme());
    expect(theme.current.theme).toBe("dark");
    expect(pageIsDark()).toBe(true);
  });
});
