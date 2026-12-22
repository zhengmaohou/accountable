// What the coding agent's hooks decide. .claude/settings.json runs them through hook-protect-env.mjs
// and hook-check-on-stop.mjs.

import { readFileSync } from "node:fs";

const MOST_OUTPUT_SENT = 4000;

// The name by itself, so .env.example, .envrc and process.env don't count.
const ENV_IN_COMMAND = /(?<![\w.$-])\.env(?![\w.-])/i;

/** Claude Code describes the event as JSON on stdin. */
export function readHookInput() {
  return JSON.parse(readFileSync(0, "utf8"));
}

/** A command can write a file in too many ways to list, so one that names .env at all counts. */
export function touchesEnv({ tool_input: input }) {
  if (input.command) return ENV_IN_COMMAND.test(input.command);
  const file = input.file_path ?? input.notebook_path ?? "";
  return file.split(/[\\/]/).at(-1).toLowerCase() === ".env";
}

/** The closing summary names what failed. A check that stopped early has none, so its last lines stand in. */
export function checkReport(output, logFile) {
  const summaryStart = output.lastIndexOf("\nSummary\n");
  const summary = summaryStart === -1 ? output : output.slice(summaryStart);
  return [
    "npm run check:quick failed. Fix what it found.",
    summary.trim().slice(-MOST_OUTPUT_SENT),
    `The full output is in ${logFile}.`,
  ].join("\n\n");
}
