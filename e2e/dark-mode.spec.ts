import type { Locator, Page } from "@playwright/test";

import { expect, test } from "./fixtures";
import { resetToSampleData } from "./helpers";

test.beforeAll(resetToSampleData);

const PAGE = { light: "rgb(240, 244, 245)", dark: "rgb(4, 35, 46)" };
const PANEL = "rgb(11, 50, 64)";
const RAISED = "rgb(18, 67, 85)";
const MIDNIGHT = "rgb(7, 59, 76)";
const SEA_MIST = "rgb(205, 216, 219)";

const toDark = (page: Page) => page.getByRole("button", { name: "Switch to dark mode" });
const toLight = (page: Page) => page.getByRole("button", { name: "Switch to light mode" });

async function expectMode(page: Page, mode: "light" | "dark") {
  await expect(page.locator("body")).toHaveCSS("background-color", PAGE[mode]);
  await expect(mode === "dark" ? toLight(page) : toDark(page)).toBeVisible();
}

async function openInDark(page: Page, path: string) {
  await page.goto(path);
  await toDark(page).click();
  await expectMode(page, "dark");
}

/** The nearest background that isn't see-through, which is the one a reader sees. */
function backgroundOf(item: Locator) {
  return item.evaluate((element) => {
    for (let at: Element | null = element; at; at = at.parentElement) {
      const color = getComputedStyle(at).backgroundColor;
      if (color !== "rgba(0, 0, 0, 0)") return color;
    }
    return null;
  });
}

test("the app opens in light mode, even when the device prefers dark", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/");
  await expectMode(page, "light");
});

test("the button switches the mode, and each choice is remembered after a reload", async ({ page }) => {
  await openInDark(page, "/");
  await page.reload();
  await expectMode(page, "dark");

  await toLight(page).click();
  await expectMode(page, "light");
  await page.reload();
  await expectMode(page, "light");
});

test("a reload in dark mode is dark before the app's own code runs", async ({ page }) => {
  await openInDark(page, "/");
  await page.route("**/src/main.tsx*", (route) => route.fulfill({ contentType: "text/javascript", body: "" }));
  await page.reload();
  await expect(page.locator("#root")).toBeEmpty();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(page.locator("html")).toHaveCSS("color-scheme", "dark");
});

test("the button is on every page, and the mode holds between them", async ({ page }) => {
  await openInDark(page, "/");
  for (const section of ["Organizations", "Contacts", "Deals", "Pipeline"]) {
    await page.getByRole("navigation", { name: "Sections" }).getByRole("link", { name: section }).click();
    await expect(page.getByRole("heading", { level: 1, name: section })).toBeVisible();
    await expectMode(page, "dark");
  }
  for (const kind of ["organizations", "contacts", "deals"]) {
    const [record] = await (await page.request.get(`/api/${kind}`)).json();
    await page.goto(`/${kind}/${record.id}`);
    await expect(page.getByRole("heading", { level: 1, name: record.name })).toBeVisible();
    await expectMode(page, "dark");
  }
  await page.goto("/nowhere");
  await expect(page.getByRole("heading", { name: "This page no longer exists" })).toBeVisible();
  await expectMode(page, "dark");
});

test("switching keeps a table's search and sort", async ({ page }) => {
  await page.goto("/deals");
  await page.getByRole("searchbox").fill("a");
  await page.getByRole("button", { name: "Value" }).click();
  await expect(page).toHaveURL(/\?.*&/);
  const address = page.url();
  await toDark(page).click();
  await expectMode(page, "dark");
  expect(page.url()).toBe(address);
  await expect(page.getByRole("searchbox")).toHaveValue("a");
});

test("dialogs, picker lists and messages are dark in dark mode", async ({ page }) => {
  await openInDark(page, "/deals");
  await page.getByRole("button", { name: "Add deal" }).click();
  const form = page.getByRole("dialog", { name: "Add deal" });
  await expect(form).toHaveCSS("background-color", PANEL);
  await form.getByRole("combobox", { name: "Organization" }).click();
  expect(await backgroundOf(page.getByRole("listbox"))).toBe(RAISED);

  const [organization] = await (await page.request.get("/api/organizations")).json();
  await page.goto(`/organizations/${organization.id}`);
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  await page.getByRole("button", { name: "Save organization" }).click();
  const message = page.locator("[data-sonner-toast]", { hasText: "Organization saved." });
  await expect(message).toHaveCSS("background-color", RAISED);
  await expect(message).toHaveCSS("color", SEA_MIST);
});

test("charts are dark in dark mode, with wins in Sea Mist", async ({ page }) => {
  await openInDark(page, "/");
  const chart = page.getByRole("img", { name: /^Revenue won per month/ });
  await chart.hover();
  const tooltip = chart.locator(".recharts-tooltip-wrapper > div");
  await expect(tooltip).toHaveCSS("background-color", RAISED);

  const bars = page.getByRole("img", { name: /^Deals won per month/ }).locator(".recharts-bar-rectangle path");
  await expect(bars.first()).toHaveCSS("fill", SEA_MIST);

  await page.goto("/pipeline");
  const won = page.getByTestId("column-won").getByTestId("column-value");
  expect(await backgroundOf(won)).toBe(SEA_MIST);
  await expect(won).toHaveCSS("color", MIDNIGHT);
});

test("text on Sea Green stays Midnight in dark mode", async ({ page }) => {
  await openInDark(page, "/contacts");
  for (const item of [
    page.getByRole("link", { name: "Contacts", exact: true }),
    page.getByRole("button", { name: "Add contact" }),
    page.getByRole("group", { name: "Filter by status" }).getByRole("button", { pressed: true }),
  ]) {
    await expect(item).toHaveCSS("background-color", "rgb(6, 214, 160)");
    await expect(item).toHaveCSS("color", MIDNIGHT);
  }
});
