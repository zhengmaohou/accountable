import type { Locator, Page, Response } from "@playwright/test";

import { expect, test } from "./fixtures";
import { addInvoice, resetToSampleData } from "./helpers";

// How the company's documents look: the design, the accent color and the logo (B18 to B21), and
// what they do to an invoice's paper (IN13). Each test starts from the sample company, which has
// the Modern design, an indigo accent and a logo.

test.beforeEach(resetToSampleData);

const SAMPLE = { design: "modern", accent: "#3B4CCA" };
const FOREST = "#0B6E4F";
const TOO_LIGHT = "Choose a darker color. This one would be hard to read on white";

// A one-pixel PNG, and a text file that only says it's one.
const PIXEL = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
const A_PNG = { name: "mark.png", mimeType: "image/png", buffer: Buffer.from(PIXEL, "base64") };
const NOT_A_PNG = { name: "logo.png", mimeType: "image/png", buffer: Buffer.from("<script>alert(1)</script>") };

function documents(page: Page) {
  return page.getByRole("region", { name: "Documents" });
}

function samplePaper(page: Page) {
  return page.getByLabel("Sample invoice, page 1 of 1");
}

async function openSettings(page: Page) {
  await page.goto("/settings");
  await expect(page.getByLabel("Company name")).toHaveValue("Plainsong Systems");
  await expect(samplePaper(page)).toContainText("INV-0000");
}

/** Which design a paper is drawn in, told by what only it draws: Modern's band across the top, and Classic's ruled lines. */
function designOf(paper: Locator) {
  return paper.evaluate((svg) => {
    if (svg.querySelector('rect[y="0"][height="100"]')) return "modern";
    return svg.querySelector("line") ? "classic" : "minimal";
  });
}

/** How many of a paper's shapes and words are in a color. */
function drawnIn(paper: Locator, color: string) {
  return paper.locator(`[fill="${color}"], [stroke="${color}"]`).count();
}

/** What a paper says, word for word, wherever a design puts it. */
async function wordsOn(paper: Locator) {
  const words = await paper.locator("text").allTextContents();
  return words.sort();
}

function isSettingsSave(response: Response) {
  return response.request().method() === "PATCH" && new URL(response.url()).pathname === "/api/settings";
}

async function save(page: Page) {
  const saved = page.waitForResponse(isSettingsSave);
  await page.getByRole("button", { name: "Save settings" }).click();
  return saved;
}

test("the sample invoice follows each choice of design, color and logo before anything is saved", async ({
  page,
  request,
}) => {
  await openSettings(page);
  const paper = samplePaper(page);
  expect(await designOf(paper)).toBe("modern");
  expect(await drawnIn(paper, SAMPLE.accent)).toBeGreaterThan(0);

  for (const [name, design] of [
    ["Classic", "classic"],
    ["Minimal", "minimal"],
    ["Modern", "modern"],
  ]) {
    // Its name is clicked, as a person would: the radio button itself is only there for the keyboard.
    await documents(page).getByText(name, { exact: true }).click();
    await expect(documents(page).getByRole("radio", { name: new RegExp(`^${name}`) })).toBeChecked();
    await expect.poll(() => designOf(paper), name).toBe(design);
    expect(await drawnIn(paper, SAMPLE.accent), name).toBeGreaterThan(0);
  }

  // A picked color.
  await documents(page).getByLabel("Pick an accent color").fill(FOREST.toLowerCase());
  await expect(documents(page).getByLabel("Accent color", { exact: true })).toHaveValue(FOREST);
  await expect.poll(() => drawnIn(paper, FOREST)).toBeGreaterThan(0);
  expect(await drawnIn(paper, SAMPLE.accent)).toBe(0);

  // One too light to read on white is refused, and the sample keeps the last color that passed.
  await documents(page).getByLabel("Accent color", { exact: true }).fill("#FFE066");
  await expect(documents(page).getByText(TOO_LIGHT)).toBeVisible();
  expect(await drawnIn(paper, FOREST)).toBeGreaterThan(0);
  expect(await drawnIn(paper, "#FFE066")).toBe(0);
  await documents(page).getByLabel("Accent color", { exact: true }).fill(FOREST);
  await expect(documents(page).getByText(TOO_LIGHT)).toHaveCount(0);

  // A chosen logo, in the logo's box.
  const sampleLogo = await paper.locator("image").getAttribute("href");
  await documents(page).getByLabel("Choose file").setInputFiles(A_PNG);
  await expect(paper.locator("image")).toHaveAttribute("href", `data:image/png;base64,${PIXEL}`);
  await expect(documents(page).getByRole("img", { name: "The logo" })).toHaveAttribute(
    "src",
    `data:image/png;base64,${PIXEL}`,
  );
  expect(sampleLogo).not.toBe(`data:image/png;base64,${PIXEL}`);

  // Nothing has been saved yet.
  const settings = await (await request.get("/api/settings")).json();
  expect([settings.design, settings.accent_color]).toEqual([SAMPLE.design, SAMPLE.accent]);
});

test("a logo is saved and shown on the page and on an invoice, and Remove logo takes it off both", async ({
  page,
  request,
}) => {
  const { invoice } = await addInvoice(request, "With a logo", { issued: true });
  const before = (await (await request.get("/api/settings")).json()).logo;
  await openSettings(page);

  await documents(page).getByLabel("Choose file").setInputFiles(A_PNG);
  expect((await save(page)).ok()).toBe(true);
  await expect(page.getByText("Settings saved.")).toBeVisible();
  const after = (await (await request.get("/api/settings")).json()).logo;
  expect(after.type).toBe("image/png");
  expect(after.fingerprint).not.toBe(before.fingerprint);

  await page.reload();
  const shown = `data:image/png;base64,${PIXEL}`;
  await expect(documents(page).getByRole("img", { name: "The logo" })).toHaveAttribute("src", shown);
  await expect(samplePaper(page).locator("image")).toHaveAttribute("href", shown);
  await page.goto(`/invoices/${invoice.id}`);
  const paper = page.getByLabel(`Invoice ${invoice.number}, page 1 of 1`);
  await expect(paper.locator("image")).toHaveAttribute("href", shown);

  await page.goto("/settings");
  await documents(page).getByRole("button", { name: "Remove logo" }).click();
  await expect(documents(page).getByText("No logo")).toBeVisible();
  await expect(samplePaper(page).locator("image")).toHaveCount(0);
  expect((await save(page)).ok()).toBe(true);
  await expect(page.getByText("Settings saved.")).toBeVisible();
  expect((await (await request.get("/api/settings")).json()).logo).toBeNull();
  expect((await request.get("/api/settings/logo")).status()).toBe(404);

  await page.reload();
  await expect(documents(page).getByText("No logo")).toBeVisible();
  await expect(documents(page).getByRole("button", { name: "Remove logo" })).toHaveCount(0);
  await page.goto(`/invoices/${invoice.id}`);
  await expect(paper).toContainText("Plainsong Systems"); // The name stands where the logo was.
  await expect(paper.locator("image")).toHaveCount(0);
});

test("a text file renamed logo.png is refused, and nothing is saved", async ({ page, request, expectConsoleError }) => {
  expectConsoleError(/422 \(Unprocessable (Content|Entity)\).*\/api\/settings/);
  const before = await (await request.get("/api/settings")).json();
  await openSettings(page);
  await page.getByLabel("Phone").fill("(718) 555-0199");

  await documents(page).getByLabel("Choose file").setInputFiles(NOT_A_PNG);
  const refused = await save(page);

  expect(refused.status()).toBe(422);
  await expect(documents(page).getByText("Choose a PNG or JPEG image")).toBeVisible();
  await expect(page.getByText("Settings saved.")).toHaveCount(0);
  await expect(page.getByLabel("Phone")).toHaveValue("(718) 555-0199"); // What was typed stays.
  expect(await (await request.get("/api/settings")).json()).toEqual(before);
  const logo = await request.get("/api/settings/logo");
  expect(logo.headers()["content-type"]).toBe("image/png");
  expect((await logo.body()).subarray(1, 4).toString("latin1")).toBe("PNG");
});

test("a new look restyles an issued invoice, and what it says stays the same", async ({ page, request }) => {
  const { invoice } = await addInvoice(request, "Restyled", { issued: true });
  await page.goto(`/invoices/${invoice.id}`);
  const paper = page.getByLabel(`Invoice ${invoice.number}, page 1 of 1`);
  await expect(paper).toContainText(invoice.number!);
  expect(await designOf(paper)).toBe("modern");
  const said = await wordsOn(paper);
  for (const words of [invoice.number!, "Plainsong Systems", "Restyled Ltd", "Restyled work", "$1,088.75"]) {
    expect(said.join("\n")).toContain(words);
  }

  const restyled = await request.patch("/api/settings", { data: { design: "classic", accent_color: FOREST } });
  expect(restyled.ok()).toBe(true);
  await page.reload();

  await expect(paper).toContainText(invoice.number!);
  expect(await designOf(paper)).toBe("classic");
  expect(await drawnIn(paper, FOREST)).toBeGreaterThan(0);
  expect(await drawnIn(paper, SAMPLE.accent)).toBe(0);
  expect(await wordsOn(paper)).toEqual(said);
});
