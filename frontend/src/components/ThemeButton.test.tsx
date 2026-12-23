import { render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";

import { user } from "../test-utils";
import { ThemeButton } from "./ThemeButton";

afterEach(() => {
  localStorage.clear();
  delete document.documentElement.dataset.theme;
});

const button = () => screen.getByRole("button");

it("shows a moon in light mode and a sun in dark mode, and says what it does", async () => {
  render(<ThemeButton />);
  expect(button().getAttribute("aria-label")).toBe("Switch to dark mode");
  expect(button().querySelector(".lucide-moon")).toBeTruthy();

  await user().click(button());
  expect(button().getAttribute("aria-label")).toBe("Switch to light mode");
  expect(button().querySelector(".lucide-sun")).toBeTruthy();
});

it("switches with the keyboard", async () => {
  render(<ThemeButton />);
  const person = user();
  await person.tab();
  await person.keyboard("{Enter}");
  expect(document.documentElement.dataset.theme).toBe("dark");
  await person.keyboard(" ");
  expect(document.documentElement.dataset.theme).toBeUndefined();
});
