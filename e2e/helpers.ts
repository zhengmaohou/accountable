import { execFileSync, spawn, spawnSync, type ChildProcess } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import net from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { expect, type APIRequestContext, type Page } from "@playwright/test";

import { commandFor } from "../scripts/setup.mjs";
import { stackFor } from "../scripts/test-plan.mjs";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const ON_WINDOWS = process.platform === "win32";

/** This Playwright worker's own servers and database. */
export const stack = stackFor(Number(process.env.TEST_PARALLEL_INDEX ?? 0), process.env.ACCOUNTABLE_DB!);
const stackEnv = { ...process.env, ACCOUNTABLE_DB: stack.database };

export const API = "/api";

/** The made-up teammate that tests are signed in as, unless they say otherwise. */
export const DANA = "dana-brooks";

export function signInHeader(teammate = DANA) {
  return { Authorization: `Bearer ${teammate}` };
}

/** What the browser keeps for someone signed in, at every address this worker's tests open. */
export function savedSignIn(teammate: string) {
  const localStorage = [{ name: "accountable-teammate", value: teammate }];
  const addresses = [`http://127.0.0.1:${stack.webPort}`, COPY_URL, COPY_ADDRESS];
  return { cookies: [], origins: addresses.map((origin) => ({ origin, localStorage })) };
}

/** The button at the far right of the top bar. */
export function menuButton(page: Page) {
  return page.getByRole("banner").getByRole("button", { name: /^Your menu/ });
}

export async function chooseTheme(page: Page, theme: "Light" | "Dark" | "System") {
  await menuButton(page).click();
  await page.getByRole("menuitemradio", { name: theme }).click();
  await expect(page.getByRole("menuitemradio", { name: theme })).toBeChecked(); // It stays open.
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toHaveCount(0);
}

export async function signOut(page: Page) {
  await menuButton(page).click();
  await page.getByRole("menuitem", { name: "Sign out" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Sign in" })).toBeVisible();
}

// SQLAlchemy asks for the processor as it loads. On Windows, Python gets that from a
// system service that has crashed it on a busy computer, so this answers instead.
const RUN_MODULE = `
import os, platform, runpy, sys
if sys.platform == "win32":
    platform.machine = lambda: os.environ["PROCESSOR_ARCHITECTURE"]
runpy.run_module(sys.argv.pop(1), run_name="__main__", alter_sys=True)
`;

/** A failure here can come without a word, so the error says all it can about how it ended. */
function runPython(module: string, ...args: string[]) {
  const command = ["run", "--no-sync", "python", "-c", RUN_MODULE, module, ...args];
  const { status, signal, error, stdout, stderr } = spawnSync("uv", command, {
    cwd: ROOT,
    env: { ...stackEnv, PYTHONFAULTHANDLER: "1" }, // Python then says where it was if it crashes.
    encoding: "utf8",
  });
  if (status === 0) return;
  const ending = error?.message ?? signal ?? `exit code ${status}`;
  throw new Error(`python -m ${[module, ...args].join(" ")} failed with ${ending}. Its output:\n${stdout}${stderr}`);
}

function database(command: "seed" | "empty") {
  runPython("accountable.cli", command, "--yes");
}

/** Puts the test database back to the sample data. */
export function resetToSampleData() {
  database("seed");
}

export function emptyDatabase() {
  database("empty");
}

const TEAM_TIME_ZONE = "America/New_York";

/** Today where the team is, or a day before or after it, whatever zone this computer is in. */
export function isoDay(offsetDays = 0, now = new Date()) {
  // Swedish dates are written the way a plain date is, year first.
  const today = new Intl.DateTimeFormat("sv-SE", { timeZone: TEAM_TIME_ZONE }).format(now);
  const day = new Date(today);
  day.setUTCDate(day.getUTCDate() + offsetDays);
  return day.toISOString().slice(0, 10);
}

/** The moment it's this time where the team is. For times after 8am, clear of the clocks changing. */
export function teamTime(day: string, time: string) {
  const name = new Intl.DateTimeFormat("en-US", { timeZone: TEAM_TIME_ZONE, timeZoneName: "longOffset" });
  const offset = name.format(new Date(`${day}T${time}Z`)).split("GMT")[1];
  return new Date(`${day}T${time}${offset}`);
}

/** Writes a plain date in words, with no time zone to move it. */
export function inWords(day: string, options: Intl.DateTimeFormatOptions) {
  return new Date(day).toLocaleDateString("en-US", { ...options, timeZone: "UTC" });
}

async function post<T>(request: APIRequestContext, route: string, data: unknown): Promise<T> {
  const reply = await request.post(`${API}${route}`, { data });
  if (!reply.ok()) throw new Error(`POST ${route} failed: ${reply.status()} ${await reply.text()}`);
  return reply.json();
}

export function addOrganization(request: APIRequestContext, name: string, values: object = {}) {
  return post<{ id: number; name: string }>(request, "/organizations", { name, ...values });
}

export function addContact(request: APIRequestContext, name: string, organization_id: number, values: object = {}) {
  return post<{ id: number; name: string }>(request, "/contacts", { name, organization_id, ...values });
}

type DealFields = {
  organization_id: number;
  main_contact_id: number;
  stage?: string;
  value?: number;
  close_date?: string;
};

export function addDeal(request: APIRequestContext, name: string, fields: DealFields) {
  return post<{ id: number; name: string }>(request, "/deals", {
    name,
    value: 10000,
    stage: "new",
    close_date: isoDay(30),
    ...fields,
  });
}

export function addActivity(request: APIRequestContext, values: object) {
  return post<{ id: number }>(request, "/activities", values);
}

/** An organization, a contact and a deal, for tests that need one of each. */
export async function addLinkedDeal(request: APIRequestContext, name: string, deal: Partial<DealFields> = {}) {
  const organization = await addOrganization(request, `${name} Ltd`);
  const contact = await addContact(request, `${name} Contact`, organization.id);
  const added = await addDeal(request, name, {
    organization_id: organization.id,
    main_contact_id: contact.id,
    ...deal,
  });
  return { organization, contact, deal: added };
}

export async function chooseInPicker(page: Page, label: string, name: string) {
  await page.getByRole("combobox", { name: label }).click();
  await page
    .getByRole("dialog")
    .last()
    .getByPlaceholder(/^Search /)
    .fill(name);
  await page.getByRole("option", { name }).first().click();
}

export function column(page: Page, stage: string) {
  return page.getByTestId(`column-${stage}`);
}

export function card(page: Page, name: string) {
  return page.locator(`[data-deal="${name}"]`);
}

export async function cardOrder(page: Page, stage: string) {
  return column(page, stage)
    .locator("[data-deal]")
    .evaluateAll((cards) => cards.map((item) => item.getAttribute("data-deal")));
}

/** Waits for the server to have a column in this order, because the board shows a move before it's saved. */
export async function waitForSavedOrder(request: APIRequestContext, stage: string, names: (string | null)[]) {
  type SavedDeal = { name: string; stage: string; position: number };
  const savedOrder = async () => {
    const deals: SavedDeal[] = await (await request.get(`${API}/deals`)).json();
    const inColumn = deals.filter((deal) => deal.stage === stage).sort((a, b) => a.position - b.position);
    return inColumn.map((deal) => deal.name);
  };
  await expect.poll(savedOrder).toEqual(names);
}

type Spot = { x: number; y: number };

/** Drags with several small moves, because dnd-kit needs to see the pointer travel. */
export async function dragTo(page: Page, name: string, spot: Spot) {
  const box = (await card(page, name).boundingBox())!;
  const start = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(start.x + 8, start.y + 8, { steps: 3 });
  await page.mouse.move(spot.x, spot.y, { steps: 12 });
  await page.mouse.move(spot.x, spot.y + 1);
  await page.mouse.up();
}

/** Drops just above the named card. */
export async function dropAbove(page: Page, name: string, target: string) {
  const box = (await card(page, target).boundingBox())!;
  await dragTo(page, name, { x: box.x + box.width / 2, y: box.y + 4 });
}

/** Drops at the end of a column, scrolling it there first if it's long. */
export async function dropAtEnd(page: Page, name: string, stage: string) {
  await page.getByTestId(`cards-${stage}`).evaluate((list) => {
    list.scrollTop = list.scrollHeight;
  });
  const box = (await column(page, stage).boundingBox())!;
  await dragTo(page, name, { x: box.x + box.width / 2, y: box.y + box.height - 20 });
}

/** Presses keys at a person's pace, so the board has drawn each step before the next. */
export async function pressKeys(page: Page, ...keys: string[]) {
  for (const key of keys) {
    await page.keyboard.press(key);
    await page.waitForTimeout(80);
  }
}

export const COPY_WEB_PORT = stack.copyWebPort;
export const COPY_API_PORT = stack.copyApiPort;
export const COPY_URL = `http://127.0.0.1:${COPY_WEB_PORT}`;
/** The address the app prints. Tests use the number, so a slow name lookup can't stall them. */
export const COPY_ADDRESS = `http://localhost:${COPY_WEB_PORT}`;

/** A separate copy of the app, for tests that stop and restart it. */
export type AppCopy = {
  output: () => string;
  stop: (signal?: NodeJS.Signals) => Promise<number | null>;
};

export function makeCopyFolder() {
  const folder = mkdtempSync(path.join(tmpdir(), "accountable-copy-"));
  return {
    folder,
    database: path.join(folder, "copy.db"),
    // Windows can hold a stopped server's files for a moment longer.
    remove: () => rmSync(folder, { recursive: true, force: true, maxRetries: 10 }),
  };
}

export function copyEnv(database: string, extra: Record<string, string> = {}) {
  return {
    ...process.env,
    ACCOUNTABLE_DB: database,
    ACCOUNTABLE_WEB_PORT: String(COPY_WEB_PORT),
    ACCOUNTABLE_API_PORT: String(COPY_API_PORT),
    ACCOUNTABLE_VITE_CACHE: `${database}.vite`,
    ...extra,
  };
}

function trackedProcess(child: ChildProcess) {
  let output = "";
  child.stdout?.on("data", (chunk) => (output += chunk));
  child.stderr?.on("data", (chunk) => (output += chunk));
  const exited = new Promise<number | null>((resolve) => child.on("exit", (code) => resolve(code)));
  return { output: () => output, exited };
}

export function runDevScript(env: NodeJS.ProcessEnv) {
  const child = spawn(process.execPath, ["scripts/dev.mjs"], { cwd: ROOT, env, stdio: ["ignore", "pipe", "pipe"] });
  return { child, ...trackedProcess(child) };
}

function stopDevScript(child: ChildProcess, signal: NodeJS.Signals) {
  if (!ON_WINDOWS) {
    child.kill(signal);
  } else if (child.exitCode === null) {
    // Windows can't send a signal, and ending the script alone would leave its servers running.
    // It gives an error if one ends by itself first, as uv does once its server has gone, so
    // what counts is that the script exits, which stop waits for.
    spawnSync("taskkill", ["/pid", String(child.pid), "/T", "/F"], { stdio: "ignore" });
  }
}

export async function startCopy(database: string, extra: Record<string, string> = {}): Promise<AppCopy> {
  const { child, output, exited } = runDevScript(copyEnv(database, extra));
  const deadline = Date.now() + 60_000;
  while (!output().includes("Accountable is running at")) {
    if (Date.now() > deadline || child.exitCode !== null) throw new Error(`The copy didn't start:\n${output()}`);
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  return {
    output,
    stop: (signal = "SIGINT") => {
      stopDevScript(child, signal);
      return exited;
    },
  };
}

export function portIsOpen(port: number) {
  return new Promise<boolean>((resolve) => {
    const socket = net.connect(port, "127.0.0.1");
    socket.once("connect", () => {
      socket.destroy();
      resolve(true);
    });
    socket.once("error", () => resolve(false));
  });
}

export function dataCommand(database: string, command: "seed" | "empty", extra: string[] = [], input?: string) {
  const [program, args] = commandFor("npm", ["run", "--silent", command, "--", ...extra]);
  try {
    return execFileSync(program, args, {
      cwd: ROOT,
      env: copyEnv(database),
      input: input ?? "",
      stdio: ["pipe", "pipe", "pipe"],
      encoding: "utf8",
    });
  } catch (error) {
    return (error as { stdout?: string }).stdout ?? "";
  }
}

const HOLD_WRITES = `
import os, sqlite3, sys
connection = sqlite3.connect(os.environ["ACCOUNTABLE_DB"], isolation_level=None)
connection.execute("BEGIN IMMEDIATE")
print("locked", flush=True)
sys.stdin.read()
connection.execute("COMMIT")
`;

/**
 * Makes saves really slow, the way a running npm run seed does, with nothing faked
 * in the browser. Saves wait until the function this returns is called.
 */
export async function holdDatabaseWrites() {
  const child = spawn("uv", ["run", "--no-sync", "python", "-c", HOLD_WRITES], {
    cwd: ROOT,
    env: stackEnv,
    stdio: ["pipe", "pipe", "inherit"],
  });
  await new Promise<void>((resolve) => child.stdout!.once("data", () => resolve()));
  return () => child.stdin!.end();
}

export function fillToLimits() {
  runPython("backend.tests.limits_data");
}

/** Picks up a card and holds it over a spot, leaving the mouse button down. */
export async function holdOver(page: Page, name: string, spot: Spot) {
  const box = (await card(page, name).boundingBox())!;
  const start = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(start.x + 8, start.y + 8, { steps: 3 });
  await page.mouse.move(spot.x, spot.y, { steps: 12 });
  await page.mouse.move(spot.x, spot.y + 1);
}
