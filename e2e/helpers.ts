import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import net from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import type { APIRequestContext, Page } from "@playwright/test";

import { commandFor } from "../scripts/setup.mjs";
import { stackFor } from "../scripts/test-plan.mjs";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

/** This Playwright worker's own servers and database, in the ports this run holds. */
export const stack = stackFor({
  slot: Number(process.env.ACCOUNTABLE_TEST_SLOT),
  worker: Number(process.env.TEST_PARALLEL_INDEX ?? 0),
  database: process.env.ACCOUNTABLE_DB!,
});
const stackEnv = { ...process.env, ACCOUNTABLE_DB: stack.database };

export const API = "/api";

/** Where the local copy keeps its token in the browser. */
export const SESSION_KEY = "accountable-session";

/** The made-up teammate each test starts signed in as, unless it says otherwise. */
export const SIGNED_IN = { id: "teammate-alex-rivera", name: "Alex Rivera" };

/**
 * The top bar's sections, in its order. A later area adds its own here, and the tests that
 * walk, count or name the sections follow, so none of them holds a number to keep in step.
 */
export const SECTIONS = [
  { path: "/", name: "Dashboard" },
  { path: "/organizations", name: "Organizations" },
  { path: "/contacts", name: "Contacts" },
  { path: "/deals", name: "Deals" },
  { path: "/pipeline", name: "Pipeline" },
  { path: "/products", name: "Products" },
  { path: "/bills", name: "Bills" },
  { path: "/quotes", name: "Quotes" },
  { path: "/invoices", name: "Invoices" },
];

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

export type Teammate = { id: string; name: string; email: string; initials: string };

/** The local copy's made-up teammates. Listing them needs no token. */
export async function teammates(request: APIRequestContext): Promise<Teammate[]> {
  const reply = await request.get(`${API}/local/teammates`);
  if (!reply.ok()) throw new Error(`GET /local/teammates failed: ${reply.status()} ${await reply.text()}`);
  return reply.json();
}

/** A token for the teammate with this id or name, or this email for one with no display name. */
export async function tokenFor(request: APIRequestContext, teammate: string) {
  const found = (await teammates(request)).find((each) => [each.id, each.name, each.email].includes(teammate));
  if (!found) throw new Error(`The local copy has no teammate called ${teammate}`);
  const { token } = await post<{ token: string }>(request, "/local/sign-in", { user_id: found.id });
  return token;
}

/** Signs the page in as another teammate, as if they'd signed in earlier on this browser. Call it once the page is on the app. */
export async function signInAs(page: Page, teammate: string) {
  const token = await tokenFor(page.request, teammate);
  await page.evaluate(([key, value]) => localStorage.setItem(key, value), [SESSION_KEY, token]);
  await page.reload();
}

/** Signs in on the local copy's sign-in screen, by choosing a teammate. */
export async function chooseTeammate(page: Page, teammate: string) {
  await page.getByRole("button", { name: teammate }).click();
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

/** A product at $100.00 unless the values say otherwise. active: false archives it once it's added. */
export async function addProduct(request: APIRequestContext, name: string, values: { active?: boolean } & object = {}) {
  const { active = true, ...fields } = values;
  const product = await post<{ id: number; name: string }>(request, "/products", {
    name,
    unit_price_cents: 10000,
    ...fields,
  });
  if (!active) {
    const reply = await request.patch(`${API}/products/${product.id}`, { data: { active: false } });
    if (!reply.ok()) throw new Error(`Archiving ${name} failed: ${reply.status()} ${await reply.text()}`);
  }
  return product;
}

/**
 * A bill from this supplier for $100.00 with no tax, dated today, so due in 30 days, unless the
 * values say otherwise. paid: true marks it paid once it's added, since every bill is added unpaid.
 */
export async function addBill(
  request: APIRequestContext,
  organization_id: number,
  number: string,
  values: { paid?: boolean } & object = {},
) {
  const { paid = false, ...fields } = values;
  const bill = await post<{ id: number; number: string }>(request, "/bills", {
    organization_id,
    number,
    bill_date: isoDay(),
    amount_cents: 10000,
    category: "software",
    ...fields,
  });
  if (paid) await post(request, `/bills/${bill.id}/mark-paid`, {});
  return bill;
}

export type InvoiceLine = { product_id: number; description: string; quantity: number; unit_price_cents: number };
export type Invoice = {
  id: number;
  number: string | null;
  status: string;
  deal: { id: number; name: string };
  organization: { id: number; name: string } | null;
  total_cents: number;
  paid_cents: number;
  balance_cents: number | null;
};

/**
 * A won deal with an invoice: a draft unless it's to be issued, with one line of $1,000.00 unless
 * the lines are given. Issuing needs the company's name, which the sample settings have.
 */
export async function addInvoice(
  request: APIRequestContext,
  name: string,
  { issued = false, lines }: { issued?: boolean; lines?: InvoiceLine[] } = {},
) {
  const linked = await addLinkedDeal(request, name, { stage: "won", close_date: isoDay(0) });
  const product = lines ? undefined : await addProduct(request, `${name} work`, { unit_price_cents: 100000 });
  const draft = await post<Invoice>(request, "/invoices", {
    deal_id: linked.deal.id,
    bill_to: `${name} Ltd\nAccounts payable`,
    lines: lines ?? [{ product_id: product!.id, description: product!.name, quantity: 1, unit_price_cents: 100000 }],
  });
  const invoice = issued ? await post<Invoice>(request, `/invoices/${draft.id}/issue`, {}) : draft;
  return { ...linked, invoice };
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
  // Exact, or "Organization" would also find the top bar's search box.
  await page.getByRole("combobox", { name: label, exact: true }).click();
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

/**
 * Moves a card, by dragging or with the keys, then waits until the server has saved
 * that move. The board shows a move before it's saved, and waiting for the network
 * to go quiet returns at once on a page that has already loaded. Moves are saved one
 * at a time, in order, so this also means every earlier move is saved.
 */
export async function savedMove(page: Page, name: string, move: () => Promise<void>) {
  const id = await card(page, name).getAttribute("data-deal-id");
  const saved = page.waitForResponse(
    (response) =>
      response.request().method() === "POST" && new URL(response.url()).pathname === `/api/deals/${id}/move`,
  );
  await move();
  const reply = await saved;
  if (!reply.ok()) throw new Error(`Moving ${name} failed: ${reply.status()} ${await reply.text()}`);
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
  /** Stops it the way Ctrl+C does. */
  stop: () => Promise<number | null>;
};

export function makeCopyFolder() {
  const folder = mkdtempSync(path.join(tmpdir(), "accountable-copy-"));
  return {
    folder,
    database: path.join(folder, "copy.db"),
    // Windows keeps a file for as long as a process has it open, and a stopped copy's
    // processes take a moment to go, so this tries again for a few seconds.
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

function trackedProcess(child: ChildProcess) {
  let output = "";
  child.stdout?.on("data", (chunk) => (output += chunk));
  child.stderr?.on("data", (chunk) => (output += chunk));
  // "close" comes once everything it and the processes it started had to say has arrived.
  // "exit" can come before its last lines, such as why it stopped.
  const exited = new Promise<number | null>((resolve) => child.on("close", (code) => resolve(code)));
  return { output: () => output, exited };
}

const ON_WINDOWS = process.platform === "win32";

// Windows has no signal that works like Ctrl+C. There, Ctrl+C goes to every program in a
// console window at once, and stopping one process leaves the ones it started running.
// So on Windows this runs a command in a hidden console of its own, and presses Ctrl+C
// in it when its input closes, which the test's own process ending does too.
const IN_ITS_OWN_CONSOLE = `
import ctypes, subprocess, sys, threading

windows = ctypes.windll.kernel32
# A program started by one that ignores Ctrl+C ignores it too, so say this one doesn't.
windows.SetConsoleCtrlHandler(None, False)
hidden = subprocess.STARTUPINFO()
hidden.dwFlags |= subprocess.STARTF_USESHOWWINDOW
hidden.wShowWindow = subprocess.SW_HIDE
command = subprocess.Popen(
    sys.argv[1:],
    creationflags=subprocess.CREATE_NEW_CONSOLE,
    startupinfo=hidden,
    stdin=subprocess.DEVNULL,
    stdout=sys.stdout,
    stderr=sys.stderr,
)

def press_ctrl_c_when_input_closes():
    sys.stdin.read()
    windows.FreeConsole()
    windows.AttachConsole(command.pid)
    windows.SetConsoleCtrlHandler(None, True)
    windows.GenerateConsoleCtrlEvent(0, 0)

threading.Thread(target=press_ctrl_c_when_input_closes, daemon=True).start()
sys.exit(command.wait())
`;

export function runDevScript(env: NodeJS.ProcessEnv) {
  const devScript = [process.execPath, "scripts/dev.mjs"];
  const [command, ...args] = ON_WINDOWS
    ? ["uv", "run", "--no-sync", "python", "-c", IN_ITS_OWN_CONSOLE, ...devScript]
    : devScript;
  const child = spawn(command, args, { cwd: ROOT, env, stdio: [ON_WINDOWS ? "pipe" : "ignore", "pipe", "pipe"] });
  return { child, ...trackedProcess(child) };
}

function pressCtrlC(child: ChildProcess) {
  if (ON_WINDOWS) child.stdin!.end();
  else child.kill("SIGINT");
}

export async function startCopy(database: string, extra: Record<string, string> = {}): Promise<AppCopy> {
  const { child, output, exited } = runDevScript(copyEnv(database, extra));
  const deadline = Date.now() + 60_000;
  while (!output().includes("Accountable is running at")) {
    if (Date.now() > deadline || child.exitCode !== null) {
      // Stopped like Ctrl+C, so a slow start doesn't leave servers on this worker's copy ports.
      pressCtrlC(child);
      await exited;
      throw new Error(`The copy didn't start:\n${output()}`);
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  return {
    output,
    stop: () => {
      pressCtrlC(child);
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
  try {
    // npm is started the way each system needs: Windows can't run npm.cmd directly.
    return execFileSync(...commandFor("npm", ["run", "--silent", command, "--", ...extra]), {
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

/** Holds back the replies to writes to a route until the function it gives is called, so a test can type meanwhile. */
export async function holdBack(page: Page, method: "POST" | "PATCH", path: RegExp) {
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(
    (url) => path.test(url.pathname),
    async (route) => {
      if (route.request().method() !== method) return route.fallback();
      const response = await route.fetch();
      await held;
      await route.fulfill({ response });
    },
  );
  return release;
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
