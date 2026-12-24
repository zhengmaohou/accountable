// First-run setup, and what the scripts that start things share.
// Node built-ins only: on the first run, no npm package is installed yet.

import { spawn, spawnSync } from "node:child_process";
import { existsSync, statSync } from "node:fs";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const MIN_NODE_MAJOR = 24;
export const TEAM_SETTINGS = ["DATABASE_URL", "SUPABASE_URL", "SUPABASE_PUBLISHABLE_KEY"];

// npm writes package-lock.json and the hidden lockfile within a millisecond of
// each other, so a straight "is it newer" check could reinstall for no reason,
// and a needless install is what would break an offline start.
export const LOCKFILE_MARGIN_MS = 2000;

const UV_HELP = "Install uv from https://docs.astral.sh/uv/getting-started/installation/ and try again.";
const NODE_HELP = "Install the current LTS from https://nodejs.org and try again.";

export function nodeProblem(version) {
  const major = Number(String(version).replace(/^v/, "").split(".")[0]);
  if (Number.isInteger(major) && major >= MIN_NODE_MAJOR) return null;
  return `Accountable needs Node ${MIN_NODE_MAJOR} or later, and this computer has ${version}. ${NODE_HELP}`;
}

export function uvProblem(uvFound) {
  return uvFound ? null : `Accountable needs uv, which isn't installed. ${UV_HELP}`;
}

// Times are in milliseconds. installedTime is null when the hidden lockfile is missing.
export function needsInstall({ hasNodeModules, lockTime, installedTime }) {
  if (!hasNodeModules || installedTime === null) return true;
  return lockTime - installedTime > LOCKFILE_MARGIN_MS;
}

// What to do when npm install fails. With packages already there, the app can
// probably still run, so a dropped connection shouldn't stop it.
export function afterFailedInstall(hasNodeModules) {
  if (hasNodeModules) {
    return { stop: false, message: "Couldn't update the packages, so carrying on with the ones already installed." };
  }
  return { stop: true, message: "Couldn't install the packages. The first run needs an internet connection." };
}

// Windows can't run npm.cmd directly with spawn, so every process starts here.
export function commandFor(name, args, platform = process.platform) {
  if (platform === "win32" && name === "npm") return ["cmd.exe", ["/d", "/s", "/c", "npm", ...args]];
  return [name, args];
}

/** The environment without the team's settings or local mode, so each script adds only what it means to. */
export function neutralEnv(env = process.env) {
  const decided = [...TEAM_SETTINGS, "ACCOUNTABLE_LOCAL"];
  return Object.fromEntries(Object.entries(env).filter(([name]) => !decided.includes(name.toUpperCase())));
}

// The backend ignores the team's settings in local mode. Leaving them out as well
// means that a mistake there still couldn't reach the team's data.
export function localEnv(env = process.env) {
  return { ...neutralEnv(env), ACCOUNTABLE_LOCAL: "1" };
}

export function start(name, args, options = {}) {
  const [command, commandArgs] = commandFor(name, args);
  return spawn(command, commandArgs, { cwd: ROOT, stdio: "inherit", ...options });
}

export function runSync(name, args, options = {}) {
  const [command, commandArgs] = commandFor(name, args);
  return spawnSync(command, commandArgs, { cwd: ROOT, stdio: "inherit", ...options });
}

function timeOf(file) {
  return existsSync(file) ? statSync(file).mtimeMs : null;
}

export function stop(message) {
  console.error(message);
  process.exit(1);
}

export function portIsFree(port, host) {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.once("error", (error) => resolve(error.code !== "EADDRINUSE"));
    server.listen(port, host, () => server.close(() => resolve(true)));
  });
}

// "localhost" can reach either address, so another app on ::1 would take the
// browser's requests even though 127.0.0.1 looks free.
export async function stopIfTaken(port) {
  const free = (await portIsFree(port, "127.0.0.1")) && (await portIsFree(port, "::1"));
  if (!free) stop(`Port ${port} is in use. Is Accountable already running?`);
}

/** The status a server replies with, or null if nothing replies. */
export async function statusOf(url) {
  try {
    return (await fetch(url, { signal: AbortSignal.timeout(1000) })).status;
  } catch {
    return null;
  }
}

// Every API route needs a sign-in, so a refusal shows that the backend is up.
export async function answers(url) {
  const status = await statusOf(url);
  return status === 200 || status === 401;
}

export function setup(env = process.env) {
  const nodeIssue = nodeProblem(process.versions.node);
  if (nodeIssue) stop(nodeIssue);

  const uvFound = runSync("uv", ["--version"], { env, stdio: "ignore" }).status === 0;
  const uvIssue = uvProblem(uvFound);
  if (uvIssue) stop(uvIssue);

  const nodeModules = path.join(ROOT, "node_modules");
  const hasNodeModules = existsSync(nodeModules);
  const install = needsInstall({
    hasNodeModules,
    lockTime: timeOf(path.join(ROOT, "package-lock.json")),
    installedTime: timeOf(path.join(nodeModules, ".package-lock.json")),
  });
  if (install) {
    console.log("Installing what Accountable needs. This only takes a while the first time.");
    if (runSync("npm", ["install", "--no-audit", "--no-fund", "--loglevel=error"], { env }).status !== 0) {
      const next = afterFailedInstall(hasNodeModules);
      if (next.stop) stop(next.message);
      console.warn(next.message);
    }
  }

  if (runSync("uv", ["sync", "--frozen", "--quiet"], { env }).status !== 0) {
    stop("Couldn't set up the backend. The first run needs an internet connection.");
  }
}
