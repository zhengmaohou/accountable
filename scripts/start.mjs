// npm start: setup, build and serve, against the team's data on Supabase.
// Render runs the halves apart: "start.mjs build" to deploy, "start.mjs serve" to start.

import { existsSync, readFileSync, realpathSync } from "node:fs";
import path from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";

import { ROOT, TEAM_SETTINGS, neutralEnv, setup, start, statusOf, stop, stopIfTaken } from "./setup.mjs";

const SETTINGS_FILE = path.join(ROOT, ".env");
const STILL_STARTING_MS = 15_000;
// The rest of a connection string is ordinary words, such as postgresql and the port.
const SHORTEST_HIDDEN_PART = 5;
const PUBLISHABLE = "sb_publishable_";

// On this computer only the file counts, so a DATABASE_URL left in the shell by
// another project can't be the database that gets migrated.
export function teamSettings(env, fileText) {
  const source = env.RENDER ? env : parseEnv(fileText);
  return Object.fromEntries(TEAM_SETTINGS.map((name) => [name, (source[name] ?? "").trim()]));
}

function missingProblem(settings, env) {
  const missing = TEAM_SETTINGS.filter((name) => !settings[name]).join(", ");
  if (!missing) return null;
  if (env.RENDER) return `Missing on Render: ${missing}. Add it under the service's Environment, then deploy again.`;
  return `Missing from the .env file: ${missing}. docs/STATUS.md says where to find it.`;
}

// The build puts this key in the page, where anyone can read it, so a secret one mustn't get that far.
function wrongKeyProblem({ SUPABASE_PUBLISHABLE_KEY }) {
  if (SUPABASE_PUBLISHABLE_KEY.startsWith(PUBLISHABLE)) return null;
  return `SUPABASE_PUBLISHABLE_KEY isn't the publishable key, which starts ${PUBLISHABLE}. Supabase lists it under API keys.`;
}

export function settingsProblem(settings, env) {
  return missingProblem(settings, env) ?? wrongKeyProblem(settings);
}

export function addressFor(env) {
  if (env.RENDER) return { host: "0.0.0.0", port: Number(env.PORT ?? 10000), url: env.RENDER_EXTERNAL_URL };
  return { host: "127.0.0.1", port: 8000, url: "http://localhost:8000" };
}

export function buildEnv(env, { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY }) {
  // Vite would count a build with NODE_ENV set to development as the dev server's.
  return { ...neutralEnv(env), NODE_ENV: "production", SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY };
}

export function serveEnv(env, settings) {
  return { ...neutralEnv(env), ...settings };
}

function decoded(text) {
  try {
    return decodeURIComponent(text);
  } catch {
    return text; // A password with a bare % in it.
  }
}

/** Everything a message mustn't show: each setting, and the password and host inside DATABASE_URL. */
export function hiddenIn(settings) {
  const databaseParts = settings.DATABASE_URL.split(/[:/@?#&=]+/).filter(
    (part) => part.length >= SHORTEST_HIDDEN_PART && !/^postgres(ql)?$/.test(part),
  );
  const values = [...Object.values(settings), ...databaseParts];
  return [...new Set([...values, ...values.map(decoded)])].sort((a, b) => b.length - a.length);
}

export function hide(line, hidden) {
  return hidden.reduce((text, value) => text.replaceAll(value, "[hidden]"), line);
}

// Another program's error can quote what it was given, so nothing is printed unchecked.
function startHiding(hidden, name, args, env) {
  const child = start(name, args, { env, stdio: ["ignore", "pipe", "pipe"] });
  createInterface({ input: child.stdout }).on("line", (line) => console.log(hide(line, hidden)));
  createInterface({ input: child.stderr }).on("line", (line) => console.error(hide(line, hidden)));
  const ended = new Promise((resolve) => {
    child.once("error", (error) => {
      console.error(hide(error.message, hidden));
      resolve(1);
    });
    child.once("close", resolve);
  });
  return { child, ended };
}

async function build(settings) {
  setup(neutralEnv());
  console.log("Building the app.");
  const vite = path.join(ROOT, "node_modules", "vite", "bin", "vite.js");
  const args = [vite, "build", "frontend", "--logLevel", "error"];
  const { ended } = startHiding(hiddenIn(settings), process.execPath, args, buildEnv(process.env, settings));
  if ((await ended) !== 0) stop("Couldn't build the app. The reason is above.");
}

async function sayWhenReady({ port, url }, isRunning) {
  let nextNote = Date.now() + STILL_STARTING_MS;
  while (isRunning()) {
    // Any reply will do: on Render, the backend refuses an address that isn't its own.
    if ((await statusOf(`http://127.0.0.1:${port}/`)) !== null) {
      console.log(`\nAccountable is running at ${url}`);
      if (!process.env.RENDER) {
        console.log("It's using the team's real data, so a change here is a change for everyone.");
        console.log("Keep this window open while you use it. Press Ctrl+C to stop.\n");
      }
      return;
    }
    if (Date.now() > nextNote) {
      console.log("Still starting. A new database is filled with the sample data first, which can take a few minutes.");
      nextNote += STILL_STARTING_MS;
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
}

async function serve(settings) {
  const address = addressFor(process.env);
  console.log("Starting Accountable, and bringing the database up to date.");

  // One worker, because uvicorn would otherwise take a number from WEB_CONCURRENCY,
  // which Render sets, and more than one would hide a failed start.
  const uvicorn = ["run", "--no-sync", "uvicorn", "accountable.main:app", "--workers", "1", "--log-level", "warning"];
  const args = [...uvicorn, "--host", address.host, "--port", String(address.port)];
  const { child, ended } = startHiding(hiddenIn(settings), "uv", args, serveEnv(process.env, settings));

  let running = true;
  let asked = false;
  // Render stops a service by signalling this process alone, so pass it on.
  for (const signal of ["SIGINT", "SIGTERM"]) {
    process.on(signal, () => {
      asked = true;
      child.kill(signal);
    });
  }
  ended.then(() => (running = false));
  sayWhenReady(address, () => running);

  await ended;
  if (asked) process.exit(0);
  stop("Accountable has stopped, because its backend stopped. Anything it said is above.");
}

async function main(half) {
  const fileText = !process.env.RENDER && existsSync(SETTINGS_FILE) ? readFileSync(SETTINGS_FILE, "utf8") : "";
  const settings = teamSettings(process.env, fileText);
  const problem = settingsProblem(settings, process.env);
  if (problem) stop(problem);

  if (half !== "build" && !process.env.RENDER) await stopIfTaken(addressFor(process.env).port);
  if (half !== "serve") await build(settings);
  if (half !== "build") await serve(settings);
}

// Not when the tests import it. Windows can spell a drive letter either way, so the paths are compared, not the text.
if (path.relative(realpathSync(process.argv[1]), fileURLToPath(import.meta.url)) === "") await main(process.argv[2]);
