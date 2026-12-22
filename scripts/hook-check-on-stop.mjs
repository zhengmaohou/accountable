// Runs npm run check:quick when the coding agent finishes a turn, and sends a failure back to it once.

import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { stripVTControlCharacters } from "node:util";

import { checkReport, readHookInput } from "./agent-hooks.mjs";
import { ROOT, runSync } from "./setup.mjs";

const BLOCK = 2;
const LOG_FILE = path.join(ROOT, "test-results", "check-quick.log");

function runQuickCheck() {
  const result = runSync("npm", ["run", "check:quick"], { stdio: "pipe", encoding: "utf8", maxBuffer: Infinity });
  const output = [result.stdout, result.stderr, result.error?.message].filter(Boolean).join("\n");
  return { passed: result.status === 0, output: stripVTControlCharacters(output) };
}

function sendBackFailure() {
  const { passed, output } = runQuickCheck();
  if (passed) return;
  mkdirSync(path.dirname(LOG_FILE), { recursive: true });
  writeFileSync(LOG_FILE, output);
  console.error(checkReport(output, LOG_FILE));
  process.exitCode = BLOCK;
}

// Set when a hook has already kept this turn going. Letting it end here is what prevents a loop.
if (!readHookInput().stop_hook_active) sendBackFailure();
