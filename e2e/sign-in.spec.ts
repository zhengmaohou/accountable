import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import type { Page } from "@playwright/test";

import { buildEnv } from "../scripts/start.mjs";
import { expect, test } from "./fixtures";
import { DANA, ROOT, addLinkedDeal, menuButton, savedSignIn, signOut } from "./helpers";

type Teammate = { id: string; email: string; name: string };
const TEAMMATES: Teammate[] = JSON.parse(readFileSync(path.join(ROOT, "shared", "teammates.json"), "utf8"));

const heading = (page: Page, name: string) => page.getByRole("heading", { level: 1, name, exact: true });

async function expectOnlySignIn(page: Page) {
  await expect(heading(page, "Sign in")).toBeVisible();
  await expect(page.getByRole("main").getByRole("button")).toHaveText(TEAMMATES.map(({ name }) => new RegExp(name)));
  await expect(page.getByRole("banner")).toHaveCount(0);
  await expect(page.getByRole("link")).toHaveCount(0);
}

async function signInAs(page: Page, name: string) {
  await page.getByRole("button", { name }).click();
}

/** Leaves this browser signed out, without the menu's Sign out. */
async function forgetSignIn(page: Page) {
  await page.evaluate(() => localStorage.clear());
}

test.describe("starting signed out", () => {
  test.use({ signedInAs: null });

  test("every address shows only the sign-in screen, and choosing a teammate opens that address", async ({
    page,
    request,
  }) => {
    const { deal, contact, organization } = await addLinkedDeal(request, "Behind the sign-in");
    const apiRequests: string[] = [];
    page.on("request", (sent) => {
      const { pathname } = new URL(sent.url());
      if (pathname.startsWith("/api/")) apiRequests.push(pathname);
    });

    for (const [address, title] of [
      ["/", "Dashboard"],
      ["/organizations", "Organizations"],
      ["/contacts", "Contacts"],
      ["/deals?q=Behind", "Deals"],
      ["/pipeline", "Pipeline"],
      [`/organizations/${organization.id}`, organization.name],
      [`/contacts/${contact.id}`, contact.name],
      [`/deals/${deal.id}`, deal.name],
      ["/nothing-here", "This page no longer exists"],
    ]) {
      await page.goto(address);
      await expectOnlySignIn(page);
      await page.waitForLoadState("networkidle");
      expect(apiRequests, `Asked for while signed out at ${address}`).toEqual([]);

      await signInAs(page, "Dana Brooks");
      await expect(heading(page, title), address).toBeVisible();
      await expect(page).toHaveURL(address);
      await page.waitForLoadState("networkidle");

      await forgetSignIn(page);
      apiRequests.length = 0;
    }
  });

  test("a sign-in lasts through a refresh and in a new tab", async ({ page }) => {
    await page.goto("/organizations");
    await signInAs(page, "Mei Sato");
    await expect(heading(page, "Organizations")).toBeVisible();

    await page.reload();
    await expect(heading(page, "Organizations")).toBeVisible();

    const tab = await page.context().newPage();
    await tab.goto("/contacts");
    await expect(heading(tab, "Contacts")).toBeVisible();
  });

  test("a record and an activity added by Theo say so to Dana", async ({ page }) => {
    await page.goto("/organizations");
    await signInAs(page, "Theo Grant");
    await page.getByRole("button", { name: "Add organization" }).first().click();
    await page.getByRole("dialog").getByLabel("Name").fill("Added by Theo Ltd");
    await page.getByRole("dialog").getByRole("button", { name: "Save organization" }).click();
    await page.getByRole("link", { name: "Added by Theo Ltd" }).click();
    await page.getByRole("button", { name: "Add contact" }).click();
    await page.getByRole("dialog").getByLabel("Name", { exact: true }).fill("Theo's Contact");
    await page.getByRole("dialog").getByRole("button", { name: "Save contact" }).click();
    await page.getByRole("link", { name: "Theo's Contact" }).click();
    await page.getByRole("button", { name: "Log activity" }).click();
    await page.getByRole("dialog").getByLabel("Description").fill("Theo rang them");
    await page.getByRole("dialog").getByRole("button", { name: "Save activity" }).click();
    const activity = page.getByTestId("timeline-entry").filter({ hasText: "Theo rang them" });
    await expect(activity).toBeVisible();

    await forgetSignIn(page);
    await page.reload();
    await signInAs(page, "Dana Brooks");

    await expect(heading(page, "Theo's Contact")).toBeVisible();
    await expect(page.getByRole("region", { name: "Details" })).toContainText(
      /Added by Theo Grant, [A-Z][a-z]{2} \d{1,2}, \d{4}/,
    );
    await expect(activity).toContainText("Added by Theo Grant");
  });
});

test("signing out ends it in every tab but not in another browser, and Back shows nothing", async ({
  page,
  browser,
  baseURL,
}) => {
  const tab = await page.context().newPage();
  await tab.goto("/pipeline");
  await expect(heading(tab, "Pipeline")).toBeVisible();
  const otherBrowser = await browser.newContext({ baseURL, storageState: savedSignIn(DANA) });
  const elsewhere = await otherBrowser.newPage();
  await elsewhere.goto("/deals");
  await expect(heading(elsewhere, "Deals")).toBeVisible();

  await page.goto("/organizations");
  await page.locator("tbody tr").first().getByRole("link").first().click();
  await expect(page).toHaveURL(/\/organizations\/\d+$/);
  await signOut(page);
  await expectOnlySignIn(page);
  await expect(page.getByRole("alert")).toHaveCount(0);

  await page.goBack();
  await expect(page).toHaveURL("/organizations");
  await expectOnlySignIn(page);
  await page.reload();
  await expectOnlySignIn(page);

  await expectOnlySignIn(tab);
  await expect(tab.getByRole("alert")).toHaveText("You've been signed out. Sign in again.");

  await elsewhere.reload();
  await expect(heading(elsewhere, "Deals")).toBeVisible();
  await expect(elsewhere.locator("tbody tr").first()).toBeVisible();
  await otherBrowser.close();
});

test("after one person signs out, the next to sign in sees their own menu", async ({ page }) => {
  await page.goto("/contacts");
  await menuButton(page).click();
  await expect(page.getByRole("menu")).toContainText("Dana Brooksdana@accountable.example");
  await page.keyboard.press("Escape");

  await signOut(page);
  await signInAs(page, "Theo Grant");

  await expect(heading(page, "Contacts")).toBeVisible();
  await expect(menuButton(page)).toHaveAccessibleName("Your menu, Theo Grant");
  await expect(menuButton(page)).toHaveText("TG");
});

test("a refused sign-in returns to the sign-in screen, which says so", async ({ page, expectConsoleError }) => {
  expectConsoleError(/401 \(Unauthorized\)/);
  await page.goto("/");
  await expect(heading(page, "Dashboard")).toBeVisible();

  // Someone the backend doesn't know, as a person removed from Supabase would be.
  await page.evaluate(() => localStorage.setItem("accountable-teammate", "no-longer-here"));
  await page.getByRole("link", { name: "Contacts" }).click();

  await expectOnlySignIn(page);
  await expect(page.getByRole("alert")).toHaveText("You've been signed out. Sign in again.");

  await signInAs(page, "Theo Grant");
  await expect(heading(page, "Contacts")).toBeVisible();
  await expect(page.locator("tbody tr").first()).toBeVisible();
});

test("the built app holds no teammate and no database setting", () => {
  test.slow();
  const settings = {
    SUPABASE_URL: "https://invented-project.example",
    SUPABASE_PUBLISHABLE_KEY: "invented-publishable-key",
  };
  const databaseWords = ["invented-user", "invented-password", "invented-host", "DATABASE_URL"];
  const [user, password, host] = databaseWords;
  const folder = mkdtempSync(path.join(tmpdir(), "accountable-build-"));
  try {
    const vite = path.join(ROOT, "node_modules", "vite", "bin", "vite.js");
    execFileSync(process.execPath, [vite, "build", "frontend", "--outDir", folder, "--logLevel", "error"], {
      cwd: ROOT,
      // npm start leaves the database's address out of the build. It's here to show that the build wouldn't use it.
      env: { ...buildEnv(process.env, settings), DATABASE_URL: `postgresql://${user}:${password}@${host}.example/db` },
      stdio: "pipe",
    });
    const built = readdirSync(folder, { recursive: true, encoding: "utf8" })
      .map((name) => path.join(folder, name))
      .filter((file) => statSync(file).isFile())
      .map((file) => readFileSync(file, "utf8"))
      .join("\n");

    // These two are meant to be in there, so finding them shows that the search works.
    for (const word of Object.values(settings)) expect(built.includes(word), word).toBe(true);
    const teammateWords = TEAMMATES.flatMap(({ id, email, name }) => [id, email, name]);
    for (const word of [...teammateWords, ...databaseWords]) expect(built.includes(word), word).toBe(false);
  } finally {
    rmSync(folder, { recursive: true, force: true, maxRetries: 10 });
  }
});
