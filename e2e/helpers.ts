import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import net from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import type { APIRequestContext, Page } from "@playwright/test";

import { runSync } from "../scripts/setup.mjs";
import { stackFor } from "../scripts/test-plan.mjs";
import { endProcessTree, pressCtrlC, spawnInOwnConsole } from "./windows-console";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

/** This Playwright worker's own servers and database. */
export const stack = stackFor(Number(process.env.TEST_PARALLEL_INDEX ?? 0), process.env.ACCOUNTABLE_DB!);
const stackEnv = { ...process.env, ACCOUNTABLE_DB: stack.database };

export const API = "/api";

function database(command: "seed" | "empty") {
  execFileSync("uv", ["run", "--no-sync", "python", "-m", "accountable.cli", command, "--yes"], {
    cwd: ROOT,
    env: stackEnv,
    stdio: "pipe",
  });
}

/** Puts the test database back to the sample data. */
export function resetToSampleData() {
  database("seed");
}

export function emptyDatabase() {
  database("empty");
}

export function isoDay(offsetDays = 0) {
  const day = new Date();
  day.setDate(day.getDate() + offsetDays);
  const month = String(day.getMonth() + 1).padStart(2, "0");
  const date = String(day.getDate()).padStart(2, "0");
  return `${day.getFullYear()}-${month}-${date}`;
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

const onWindows = process.platform === "win32";
const START_TIMEOUT_MS = 60_000;
const STOP_TIMEOUT_MS = 20_000;

/** A separate copy of the app, for tests that stop and restart it. */
export type AppCopy = {
  output: () => string;
  exited: Promise<number | null>;
  /** Presses Ctrl+C, then waits until the app has gone and its ports are free. */
  stop: () => Promise<void>;
};

export function makeCopyFolder() {
  const folder = mkdtempSync(path.join(tmpdir(), "accountable-copy-"));
  return {
    folder,
    database: path.join(folder, "copy.db"),
    // Windows can hold on to a file for a moment after the program using it has gone.
    remove: () => rmSync(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }),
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

const runningCopies = new Map<ChildProcess, AppCopy>();

/** For after each test, so one that fails halfway doesn't leave its servers running. */
export async function stopEveryCopy() {
  await Promise.all([...runningCopies.values()].map((copy) => copy.stop()));
}

// The last resort, when Playwright gives up on a test run before its clean-up.
process.on("exit", () => {
  for (const child of runningCopies.keys()) endNow(child);
});

function pressStop(child: ChildProcess) {
  if (onWindows) pressCtrlC(child.pid!);
  else child.kill("SIGINT");
}

function endNow(child: ChildProcess) {
  if (onWindows) endProcessTree(child.pid!);
  else child.kill("SIGINT");
}

function hasExited(child: ChildProcess) {
  return child.exitCode !== null || child.signalCode !== null;
}

async function copyIsGone(child: ChildProcess) {
  return hasExited(child) && !(await portIsOpen(COPY_WEB_PORT)) && !(await portIsOpen(COPY_API_PORT));
}

async function stopChild(child: ChildProcess, output: () => string) {
  if (!hasExited(child)) pressStop(child);
  const deadline = Date.now() + STOP_TIMEOUT_MS;
  while (!(await copyIsGone(child))) {
    if (Date.now() > deadline) {
      endNow(child);
      throw new Error(`The copy didn't stop after Ctrl+C:\n${output()}`);
    }
    await wait(100);
  }
}

function wait(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function runDevScript(env: NodeJS.ProcessEnv): AppCopy {
  const child = (onWindows ? spawnInOwnConsole : spawn)(process.execPath, ["scripts/dev.mjs"], {
    cwd: ROOT,
    env,
    stdio: ["ignore", "pipe", "pipe"],
  });
  let text = "";
  child.stdout?.on("data", (chunk) => (text += chunk));
  child.stderr?.on("data", (chunk) => (text += chunk));
  const output = () => text;

  const exited = new Promise<number | null>((resolve) =>
    child.on("exit", (code) => {
      runningCopies.delete(child);
      resolve(code);
    }),
  );
  const copy = { output, exited, stop: () => stopChild(child, output) };
  runningCopies.set(child, copy);
  return copy;
}

export async function startCopy(database: string, extra: Record<string, string> = {}): Promise<AppCopy> {
  const copy = runDevScript(copyEnv(database, extra));
  let problem = "";
  void copy.exited.then((code) => (problem = `it stopped with code ${code}`));

  const deadline = Date.now() + START_TIMEOUT_MS;
  while (!copy.output().includes("Accountable is running at")) {
    if (Date.now() > deadline) problem ||= `it wasn't ready after ${START_TIMEOUT_MS / 1000} seconds`;
    if (problem) throw new Error(`The copy didn't start, because ${problem}:\n${copy.output()}`);
    await wait(100);
  }
  return copy;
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

/** Runs npm run seed or npm run empty the way a person would, answering its question with the input. */
export function dataCommand(database: string, command: "seed" | "empty", extra: string[] = [], input = "") {
  const { error, status, stdout } = runSync("npm", ["run", "--silent", command, "--", ...extra], {
    env: copyEnv(database),
    input,
    stdio: ["pipe", "pipe", "inherit"],
    encoding: "utf8",
  });
  if (error) throw error;
  return { status, output: String(stdout) };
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
  execFileSync("uv", ["run", "--no-sync", "python", "backend/tests/limits_data.py"], {
    cwd: ROOT,
    env: stackEnv,
    stdio: "pipe",
  });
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
